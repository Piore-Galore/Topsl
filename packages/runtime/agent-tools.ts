import os from "node:os";
import path from "node:path";
import { spawn as spawnPty, type IPty } from "node-pty";
import {
  agentToolFolders,
  findAgentTools,
  runnable,
} from "../applications/agent-tools";
import {
  agentToolCanResume,
  agentToolCatalog,
  agentToolLaunch,
  agentToolPermissionChoices,
  agentToolPermissionLabels,
  agentToolPrompt,
  agentToolPromptIsPasted,
  readAgentToolDefaults,
  type AgentTool,
  type AgentToolCopy,
  type AgentToolCopyReview,
  type AgentToolDefaults,
  type AgentToolPast,
  type AgentToolPermission,
  type AgentToolReview,
  type AgentToolRun,
  type AgentToolSession,
  type AgentToolSetting,
  type AgentToolTerminal,
  type AgentToolsState,
} from "../domain/agent-tools";
import { hash, now, safeError, stable, uid } from "../domain/invariants";
import { toolHookMeaning } from "../domain/tool-hook-events";
import type { Installation, Project, ServiceEvent } from "../domain/types";
import type { Evidence } from "../domain/workflow";
import type { Store } from "../persistence/store";
import {
  affectedProcesses,
  exists,
  identity,
  nativeEnvironment,
} from "../platform/system";
import { canonicalWorkspaceIdentity } from "../workspace/ownership";
import {
  addToolCopy,
  canCopy,
  copyCommits,
  inspectToolCopy,
  planToolCopy,
  removeToolCopy,
} from "../workspace/tool-copies";
import type { Coordinator } from "./coordinator";
import { processGroupPresent } from "./process-lifecycle";
import { recordedProcessMayRemain } from "./recorded-process";
import {
  toolCommand,
  windowsEnvironment,
  windowsShell,
} from "../applications/tool-launch";
import { ToolFollower, type toolTimes } from "./tool-follower";
import type { ToolEvent, ToolInbox } from "./tool-inbox";
import type { ToolIntegration } from "./tool-integration";

/** The program the owner allowed for a tool, by its content, and how it may work. */
interface Approval {
  id: string;
  identity: string;
  /**
   * Choices beyond the tool's own settings that the owner confirmed. Absent in
   * approvals from before there were any.
   */
  permissions?: AgentToolPermission[];
  shell?: boolean;
  files?: boolean;
  approvedAt: string;
}
export const agentToolDefaultsId = "agent-tool-defaults";
/** The most earlier sessions listed for one project. */
const pastLimit = 20;
/**
 * The shell a tool can start through, so that it gets what the owner's own
 * terminals get: PowerShell on Windows, and elsewhere the login shell. Others
 * exist, but Topsl only uses those whose handling of `exec "$@"` it can rely on.
 */
export function loginShell(): string | null {
  if (process.platform === "win32") return windowsShell();
  try {
    const shell = os.userInfo().shell ?? "";
    return path.isAbsolute(shell) &&
      ["zsh", "bash"].includes(path.basename(shell))
      ? shell
      : null;
  } catch {
    return null;
  }
}
const observed = (source: string, detail: string): Evidence => ({
  level: "source-observation",
  source,
  observedAt: now(),
  detail,
});

interface Opening {
  process: IPty;
  run: AgentToolRun;
  follower: ToolFollower;
  inbox: ToolInbox | null;
  /** What Topsl could not set up for it. */
  notice: string | null;
}
const terminalOf = (run: AgentToolRun, open?: Opening): AgentToolTerminal => ({
  id: run.id,
  projectId: run.projectId,
  toolId: run.toolId,
  name: run.name,
  state: run.state === "uncertain" ? "uncertain" : "running",
  permissions: run.permissions,
  copyId: run.copyId,
  ...(open?.follower.now ?? { activity: null, failed: false, message: null }),
  unsentPrompt: open?.follower.unsent ?? null,
  notice: open?.notice ?? null,
});
/**
 * Terminals of other agent tools (docs/Topsl_Design.md §5.14). A tool is not a
 * provider, so an opening is a record of its own instead of a run: it counts
 * towards no usage, budget or turn capacity. It does hold the folder's writer
 * lease, like any terminal that can change the project.
 */
export class AgentToolTerminals {
  private open = new Map<string, Opening>();
  /** Inboxes of terminals that have exited, while their last events are read. */
  private draining = new Set<Promise<void>>();
  /** Worked out again only when an opening, a tool or a copy changes. */
  private earlier: AgentToolPast[] | null = null;
  /** What is being opened or removed: a project's folder or a copy, and its project. */
  private opening = new Map<string, string>();
  private closing = false;
  constructor(
    private deps: {
      store: Store;
      coordinator: Coordinator;
      emit: (event: ServiceEvent) => void;
      changed: () => void;
      /** Reserves the folder against other writers while one opens; returns the release. */
      reserve: (project: Project) => () => void;
      /** Why another writer holds the project without a lease, if one does. */
      held: (projectId: string) => string | null;
      /** Where copies of projects are made. */
      copies: string;
      /** What Topsl changes in the tools' own settings. */
      integration: ToolIntegration;
      times?: Partial<typeof toolTimes>;
      folders?: () => Promise<string[]>;
      shell?: () => string | null;
      /** How long shutdown waits for a closed terminal to exit. */
      closeGraceMs?: number;
    },
  ) {}
  /** Tools left open by a Topsl that stopped: their outcome is unknown. */
  recover(): void {
    const { store } = this.deps;
    this.deps.integration.recover();
    store.transaction(() => {
      for (const run of store.list<AgentToolRun>("agent-tool-run"))
        if (run.state === "running")
          store.save("agent-tool-run", {
            ...run,
            state: "uncertain",
            detail: "Topsl stopped while this tool was open.",
          } satisfies AgentToolRun);
    });
  }
  tools(): AgentTool[] {
    return this.deps.store.list<AgentTool>("agent-tool");
  }
  private tool(id: string): AgentTool {
    const tool = this.deps.store.get<AgentTool>("agent-tool", id);
    if (!tool)
      throw new Error("This tool is no longer listed. Look for tools again.");
    return tool;
  }
  defaults(): AgentToolDefaults {
    return readAgentToolDefaults(
      this.deps.store.get("preference", agentToolDefaultsId),
    );
  }
  /** The owner's choices for one tool, and the defaults for the rest. */
  private setting(tool: AgentTool): Required<AgentToolSetting> {
    const own = this.deps.store.get<AgentToolSetting>(
        "agent-tool-setting",
        tool.id,
      ),
      defaults = this.defaults();
    return {
      id: tool.id,
      permissions:
        own?.permissions ??
        (agentToolPermissionChoices(tool).includes(defaults.permissions)
          ? defaults.permissions
          : "own"),
      environment:
        own?.environment ??
        (defaults.environment === "shell" && this.shell() ? "shell" : "topsl"),
    };
  }
  private shell(): string | null {
    return (this.deps.shell ?? loginShell)();
  }
  copy(id: string, projectId: string): AgentToolCopy {
    const copy = this.deps.store.get<AgentToolCopy>("agent-tool-copy", id);
    if (!copy || copy.projectId !== projectId)
      throw new Error("This copy is no longer listed.");
    return copy;
  }
  state(): Omit<AgentToolsState, "limits"> {
    const shell = this.shell();
    return {
      shell: shell && path.basename(shell, ".exe"),
      copies: this.deps.store
        .list<AgentToolCopy>("agent-tool-copy")
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
      tools: this.tools()
        .sort((a, b) => a.name.localeCompare(b.name, "en"))
        .map((tool) => {
          const { permissions, environment } = this.setting(tool);
          return {
            ...tool,
            permissions,
            environment,
            permissionChoices: agentToolPermissionChoices(tool),
          };
        }),
      terminals: [
        ...[...this.open.values()].map((open) => terminalOf(open.run, open)),
        ...this.uncertain().map((run) => terminalOf(run)),
      ],
      past: (this.earlier ??= this.past()),
      defaults: this.defaults(),
    };
  }
  /** Sessions that ended and that their tool can open again, newest first. */
  private past(): AgentToolPast[] {
    const { store } = this.deps,
      tools = new Map(this.tools().map((tool) => [tool.id, tool])),
      copies = new Set(
        store.list<AgentToolCopy>("agent-tool-copy").map((copy) => copy.id),
      ),
      runs = store.list<AgentToolRun>("agent-tool-run");
    const key = (run: AgentToolRun) => `${run.toolId} ${run.session?.id}`,
      listed = new Set(runs.filter((run) => run.state !== "ended").map(key)),
      counts = new Map<string, number>();
    return runs
      .filter((run) => run.state === "ended" && run.endedAt)
      .sort((a, b) => b.endedAt!.localeCompare(a.endedAt!))
      .flatMap((run) => {
        const tool = tools.get(run.toolId),
          count = counts.get(run.projectId) ?? 0;
        if (
          !tool ||
          !agentToolCanResume(tool.catalogId, run.session ?? null) ||
          (run.copyId && !copies.has(run.copyId)) ||
          listed.has(key(run)) ||
          count >= pastLimit
        )
          return [];
        listed.add(key(run));
        counts.set(run.projectId, count + 1);
        return [
          {
            id: run.id,
            projectId: run.projectId,
            toolId: run.toolId,
            name: run.name,
            copyId: run.copyId,
            endedAt: run.endedAt!,
          },
        ];
      });
  }
  /** Publishes the state after an opening, a tool or a copy changed. */
  private listChanged(): void {
    this.earlier = null;
    this.deps.changed();
  }
  private uncertain(): AgentToolRun[] {
    return this.deps.store
      .list<AgentToolRun>("agent-tool-run")
      .filter((run) => run.state === "uncertain");
  }
  has(id: string): boolean {
    return this.open.has(id);
  }
  hasOpen(): boolean {
    return !!(this.open.size || this.opening.size);
  }
  /** Whether a tool works, or is opening, in the project's own folder. */
  isProjectBusy(projectId: string): boolean {
    return (
      this.opening.has(projectId) ||
      [...this.open.values()].some(
        ({ run }) => run.projectId === projectId && !run.copyId,
      )
    );
  }
  /** Whether a tool works, or is opening, in the project's folder or any copy of it. */
  hasOpenIn(projectId: string): boolean {
    return (
      [...this.opening.values()].includes(projectId) ||
      [...this.open.values()].some(({ run }) => run.projectId === projectId)
    );
  }
  hasUncertain(projectId: string): boolean {
    return this.uncertain().some((run) => run.projectId === projectId);
  }
  /** Looks for the catalog's tools again. Programs the owner added stay. */
  async find(): Promise<AgentTool[]> {
    const { store } = this.deps;
    const found = await findAgentTools(
      await (this.deps.folders ?? agentToolFolders)(),
    );
    if (this.closing) return found;
    const before = this.tools().filter((tool) => tool.source === "found");
    if (JSON.stringify(before) !== JSON.stringify(found)) {
      store.transaction(() => {
        // Replaced as a whole, so the stored order is the catalog's.
        for (const tool of before) store.remove("agent-tool", tool.id);
        for (const tool of found) store.put("agent-tool", tool);
      });
      this.listChanged();
    }
    return found;
  }
  /** Adds a program the owner chose in Topsl's own dialog. */
  async add(file: string): Promise<AgentTool> {
    const { store } = this.deps;
    if (!path.isAbsolute(file) || !(await runnable(file)))
      throw new Error(
        "Choose a command-line program that you can run, not a folder or an application bundle.",
      );
    const { realPath } = await identity(file);
    if (
      store
        .list<Installation>("installation")
        .some((i) => i.realPath === realPath)
    )
      throw new Error(
        "Codex and Claude Code have their own entries under Providers, where Topsl controls their permission modes.",
      );
    const known = this.tools().find((tool) => tool.path === file);
    if (known) return known;
    const command = path.basename(file, path.extname(file)),
      // As in a search, a known file name says how the program is started.
      entry = agentToolCatalog.find((known) =>
        known.commands.includes(command),
      );
    const tool: AgentTool = {
      id: `own:${uid()}`,
      catalogId: entry?.id ?? null,
      name: command.slice(0, 60),
      path: file,
      args: [...(entry?.args ?? [])],
      source: "owner",
    };
    store.save("agent-tool", tool);
    this.listChanged();
    return tool;
  }
  remove(id: string): void {
    const { store } = this.deps;
    const tool = this.tool(id);
    if (tool.source !== "owner")
      throw new Error(
        "Topsl lists this tool because it is installed. Uninstall it to remove it from the list.",
      );
    if ([...this.open.values()].some(({ run }) => run.toolId === id))
      throw new Error(`Close ${tool.name} before removing it from the list.`);
    store.transaction(() => {
      store.remove("agent-tool", id);
      store.remove("agent-tool-approval", id);
      store.remove("agent-tool-setting", id);
      store.event("agent-tool.removed", { id, path: tool.path });
    });
    this.listChanged();
  }
  /** Changes how a tool starts next time. A choice left out stays as it is. */
  set(
    id: string,
    change: Partial<Pick<AgentToolSetting, "permissions" | "environment">>,
  ): void {
    const tool = this.tool(id),
      setting: AgentToolSetting = {
        ...this.deps.store.get<AgentToolSetting>("agent-tool-setting", id),
        id,
      };
    if (change.permissions) {
      if (!agentToolPermissionChoices(tool).includes(change.permissions))
        throw new Error(
          `Topsl knows no argument for "${agentToolPermissionLabels[change.permissions]}" in ${tool.name}.`,
        );
      setting.permissions = change.permissions;
    }
    if (change.environment) {
      if (change.environment === "shell" && !this.shell())
        throw new Error(
          "Topsl can start tools through zsh or bash, and your login shell is neither.",
        );
      setting.environment = change.environment;
    }
    this.deps.store.save("agent-tool-setting", setting);
    this.listChanged();
  }
  /** Changes how tools open that have no choice of their own. */
  async setDefaults(change: Partial<AgentToolDefaults>): Promise<void> {
    if (change.environment === "shell" && !this.shell())
      throw new Error(
        "Topsl can start tools through zsh or bash, and your login shell is neither.",
      );
    const before = this.defaults(),
      next = readAgentToolDefaults({
        ...before,
        ...Object.fromEntries(
          Object.entries(change).filter(([, value]) => value !== undefined),
        ),
      });
    this.deps.store.save("preference", { ...next, id: agentToolDefaultsId });
    this.deps.changed();
    if (before.statusHooks && !next.statusHooks)
      await this.deps.integration.removeHooks();
  }
  /** What the owner confirms, read again from the program on disk. */
  async review(toolId: string): Promise<AgentToolReview> {
    return (await this.inspect(toolId)).review;
  }
  private async inspect(toolId: string): Promise<{
    review: AgentToolReview;
    /** The program's content. */
    identity: string;
    shell: string | null;
    launch: ReturnType<typeof agentToolLaunch>;
  }> {
    const tool = this.tool(toolId);
    if (!(await runnable(tool.path)))
      throw new Error(
        `${tool.name} is no longer at ${tool.path}. Look for tools again.`,
      );
    const program = await identity(tool.path),
      defaults = this.defaults(),
      files = await this.deps.integration.files(tool, defaults),
      { permissions, environment } = this.setting(tool),
      shell = environment === "shell" ? this.shell() : null;
    if (environment === "shell" && !shell)
      throw new Error(
        "Your login shell is no longer zsh or bash. Choose Topsl's environment for this tool under Providers.",
      );
    const launch = agentToolLaunch(tool, permissions),
      approval = this.approval(toolId, program.identity);
    const review: AgentToolReview = {
      name: tool.name,
      path: tool.path,
      realPath: program.realPath,
      args: launch.args,
      env: launch.env,
      permissions,
      shell: shell && path.basename(shell, ".exe"),
      files,
      source: tool.source,
      digest: hash(
        stable([
          program.identity,
          tool.path,
          launch,
          permissions,
          shell,
          files,
          defaults.askEach,
        ]),
      ),
      approved:
        !defaults.askEach ||
        (!!approval &&
          (permissions === "own" ||
            !!approval.permissions?.includes(permissions)) &&
          (!shell || !!approval.shell) &&
          (!files.length || !!approval.files)),
    };
    return { review, identity: program.identity, shell, launch };
  }
  /** The approval for a tool, if it was given for this content. */
  private approval(toolId: string, programIdentity: string) {
    const approval = this.deps.store.get<Approval>(
      "agent-tool-approval",
      toolId,
    );
    return approval?.identity === programIdentity ? approval : undefined;
  }
  /** Records what the owner just confirmed, on top of what they allowed before. */
  private allow(toolId: string, identity: string, review: AgentToolReview) {
    const { store } = this.deps,
      { permissions, shell, files } = review;
    const earlier = this.approval(toolId, identity);
    store.save("agent-tool-approval", {
      id: toolId,
      identity,
      permissions: [...new Set([...(earlier?.permissions ?? []), permissions])],
      shell: !!shell || !!earlier?.shell,
      files: !!files.length || !!earlier?.files,
      approvedAt: now(),
    } satisfies Approval);
  }
  /** Claims a folder while something opens or is removed there; returns the release. */
  private claim(key: string, projectId: string): () => void {
    if (this.opening.has(key))
      throw new Error("Another tool is opening in this folder.");
    this.opening.set(key, projectId);
    return () => void this.opening.delete(key);
  }
  /**
   * Opens a tool in the project's folder, in a new copy or in one made
   * before. If the owner wants to be asked, `confirmed` is what they allowed
   * in Topsl's own dialog; without it, only a program allowed before,
   * unchanged since and allowed to work this way opens.
   */
  async start(input: {
    toolId: string;
    project: Project;
    /** `project`, `new-copy` or a copy's id; without one, the default place. */
    place?: string;
    confirmed?: string;
    /** What it starts to work on. */
    prompt?: string;
    /** The session to open again. */
    session?: AgentToolSession | null;
  }): Promise<AgentToolTerminal> {
    const { store, coordinator, integration } = this.deps,
      { toolId, project, confirmed, session } = input,
      prompt = agentToolPrompt(input.prompt ?? "");
    coordinator.ownership.assertOwner();
    if (this.closing) throw new Error("Topsl is closing.");
    const defaults = this.defaults(),
      place =
        input.place ??
        (defaults.place === "new-copy" && (await canCopy(project.realPath))
          ? "new-copy"
          : "project");
    const releases: Array<() => void> = [];
    if (place === "project") {
      const held = this.deps.held(project.id);
      if (held) throw new Error(held);
      releases.push(this.deps.reserve(project));
    }
    try {
      const copyId = place === "new-copy" ? `copy:${uid()}` : place;
      releases.push(
        this.claim(place === "project" ? project.id : copyId, project.id),
      );
      const tool = this.tool(toolId);
      const {
        review,
        identity: programIdentity,
        shell,
      } = await this.inspect(toolId);
      if (!review.approved && confirmed !== review.digest)
        throw new Error(
          confirmed
            ? `${tool.name} or its settings changed after you confirmed it. Open it again to review them.`
            : `${tool.name} needs your confirmation in Topsl's own dialog first.`,
        );
      // On Windows, a program can read a long or quoted argument differently.
      const pasted =
        !!prompt &&
        (!!session ||
          process.platform === "win32" ||
          agentToolPromptIsPasted(tool));
      // The prompt is left out of what Topsl records.
      const recorded = agentToolLaunch(tool, review.permissions, { session }),
        launch = agentToolLaunch(tool, review.permissions, {
          session,
          prompt: pasted ? undefined : prompt,
        });
      const folders = await (this.deps.folders ?? agentToolFolders)();
      const copy =
        place === "project"
          ? null
          : place === "new-copy"
            ? await this.makeCopy(copyId, tool, project)
            : this.copy(copyId, project.id);
      if (copy && copy.state !== "ready")
        throw new Error(
          "This copy was not finished. Remove it and make another.",
        );
      if (copy && !(await exists(copy.folder)))
        throw new Error(
          `The copy's folder is gone: ${copy.folder}. Remove it from the list.`,
        );
      if (this.closing) throw new Error("Topsl is closing.");
      // Making a copy takes time in which the program could be replaced.
      if ((await identity(tool.path)).identity !== programIdentity)
        throw new Error(
          `${tool.name} changed while it was opening. Open it again to review it.`,
        );
      const run: AgentToolRun = {
        id: uid(),
        projectId: project.id,
        toolId,
        name: tool.name,
        path: tool.path,
        realPath: review.realPath,
        identity: programIdentity,
        args: recorded.args,
        permissions: review.permissions,
        environment: shell ? "shell" : "topsl",
        copyId: copy?.id ?? null,
        session: session ?? null,
        state: "running",
        pid: null,
        exitCode: null,
        detail: null,
        createdAt: now(),
        endedAt: null,
      };
      const lease = store.transaction(() => {
        if (!review.approved) this.allow(toolId, programIdentity, review);
        const lease = coordinator.leaseForTool(
          project,
          run.id,
          copy ?? undefined,
        );
        store.save("agent-tool-run", run, "agent-tool.start-requested");
        return lease;
      });
      const base = nativeEnvironment(
          shell && process.platform === "win32" ? windowsEnvironment() : {},
        ),
        folder = copy?.folder ?? project.realPath;
      let terminal: IPty,
        notice: string | null = null,
        listening: Awaited<ReturnType<ToolIntegration["listen"]>> = null;
      try {
        notice = await integration.prepare(tool, folder, run.copyId, defaults);
        listening = await integration.listen(tool, run.id, defaults, (event) =>
          this.received(run, event),
        );
        if (this.closing) throw new Error("Topsl is closing.");
        const [file, ...args] = toolCommand({
          file: tool.path,
          args: launch.args,
          env: launch.env,
          shell,
          folder,
        });
        terminal = spawnPty(file, args, {
          cwd: folder,
          env: {
            ...base,
            ...listening?.env,
            ...launch.env,
            TERM: "xterm-256color",
            // A script finds its own interpreter beside it, and the tool finds
            // the programs a login shell would.
            PATH: [
              ...new Set([
                path.dirname(tool.path),
                ...base.PATH.split(path.delimiter),
                ...folders,
              ]),
            ].join(path.delimiter),
          },
          cols: 100,
          rows: 24,
          name: "xterm-256color",
        });
      } catch (error) {
        await listening?.inbox.close();
        this.end(run, lease.generation, {
          state: "failed",
          detail: safeError(error),
        });
        throw error;
      }
      run.pid = terminal.pid;
      store.save("agent-tool-run", run);
      const follower = new ToolFollower(
        {
          catalogId: tool.catalogId,
          write: (data) => terminal.write(data),
          changed: () => this.deps.changed(),
          times: this.deps.times,
        },
        pasted ? prompt : null,
      );
      const opening: Opening = {
        process: terminal,
        run,
        follower,
        inbox: listening?.inbox ?? null,
        notice,
      };
      this.open.set(run.id, opening);
      store.event("agent-tool.opened", {
        id: run.id,
        projectId: project.id,
        toolId,
        path: tool.path,
        args: recorded.args,
        permissions: run.permissions,
        environment: run.environment,
        copyId: run.copyId,
      });
      terminal.onData((data) => {
        this.deps.emit({ type: "terminal", data: { id: run.id, data } });
        follower.output(data);
      });
      terminal.onExit(({ exitCode }) => {
        this.open.delete(run.id);
        follower.close();
        this.drain(opening);
        // Shutdown has already recorded the outcome as unknown.
        if (this.closing) return;
        this.end(run, lease.generation, { state: "ended", exitCode });
        this.deps.emit({
          type: "terminal",
          data: {
            id: run.id,
            data: `\r\n[${tool.name} exited: ${exitCode}]\r\n`,
            exited: true,
          },
        });
      });
      this.listChanged();
      return terminalOf(run, opening);
    } finally {
      for (const release of releases) release();
    }
  }
  /** Opens the session of an earlier opening again, where it worked. */
  async resume(input: {
    id: string;
    project: Project;
    confirmed?: string;
  }): Promise<AgentToolTerminal> {
    const run = this.deps.store.get<AgentToolRun>("agent-tool-run", input.id);
    if (
      !run?.session ||
      run.state !== "ended" ||
      run.projectId !== input.project.id
    )
      throw new Error("This session is no longer listed.");
    return this.start({
      ...input,
      toolId: run.toolId,
      place: run.copyId ?? "project",
      session: run.session,
    });
  }
  /** What the tool's own hook said. */
  private received(run: AgentToolRun, event: ToolEvent): void {
    const said = toolHookMeaning(event.toolId, event.event, event.payload);
    if (!said) return;
    const { session, activity, failed, message } = said;
    if (
      session &&
      (session.id !== run.session?.id || session.file !== run.session?.file)
    ) {
      run.session = session;
      this.deps.store.save("agent-tool-run", run);
      this.earlier = null;
      if (run.state !== "running") this.deps.changed();
    }
    if (activity)
      this.open.get(run.id)?.follower.hook({ activity, failed, message });
  }
  /** Reads what a tool said last; that is often its session. */
  private drain({ inbox }: Opening): void {
    if (!inbox) return;
    const done = inbox
      .close()
      .catch(() => {})
      .finally(() => this.draining.delete(done));
    this.draining.add(done);
  }
  /** Makes a copy from the project's last commit. The record comes first, so a crash leaves it listed. */
  private async makeCopy(
    id: string,
    tool: AgentTool,
    project: Project,
  ): Promise<AgentToolCopy> {
    const { store } = this.deps;
    const plan = await planToolCopy({
      project: project.realPath,
      projectName: project.name,
      toolName: tool.name,
      directory: this.deps.copies,
      id: id.replace("copy:", ""),
    });
    const copy: AgentToolCopy = {
      id,
      projectId: project.id,
      toolId: tool.id,
      name: tool.name,
      ...plan,
      filesystemIdentity: null,
      state: "creating",
      createdAt: now(),
    };
    store.save("agent-tool-copy", copy, "agent-tool.copy-requested");
    try {
      await addToolCopy(project.realPath, plan);
    } catch (error) {
      // No tool worked in it yet. What cannot be removed stays listed.
      await removeToolCopy(project.realPath, plan, true).catch(() => {});
      if (!(await exists(plan.root))) store.remove("agent-tool-copy", id);
      this.listChanged();
      throw error;
    }
    copy.filesystemIdentity = canonicalWorkspaceIdentity(
      plan.root,
    ).filesystemIdentity;
    copy.state = "ready";
    store.save("agent-tool-copy", copy, "agent-tool.copy-made");
    this.listChanged();
    return copy;
  }
  /** What removing a copy keeps; refused while it would lose work. */
  async reviewCopy(id: string): Promise<AgentToolCopyReview> {
    const copy = this.deps.store.get<AgentToolCopy>("agent-tool-copy", id);
    if (!copy) throw new Error("This copy is no longer listed.");
    if (
      [
        ...[...this.open.values()].map(({ run }) => run),
        ...this.uncertain(),
      ].some((run) => run.copyId === id)
    )
      throw new Error(
        "A tool is open in this copy, or was when Topsl stopped. Close it, or confirm that it has ended, first.",
      );
    const project = this.deps.store.get<Project>("project", copy.projectId);
    if (!project) throw new Error("This copy's project is no longer listed.");
    if (copy.state === "ready" && (await exists(copy.root))) {
      const found = await inspectToolCopy(copy);
      if (found.uncommitted)
        throw new Error(
          `This copy has ${found.uncommitted} uncommitted ${found.uncommitted === 1 ? "file" : "files"}. Commit or discard the work in ${copy.root}, then remove it.`,
        );
      if (found.unnamed)
        throw new Error(
          `This copy has commits that no branch holds. Create a branch for them in ${copy.root}, then remove it.`,
        );
    }
    return {
      name: copy.name,
      root: copy.root,
      branch: copy.branch,
      commits: await copyCommits(project.realPath, copy),
    };
  }
  async removeCopy(id: string, project: Project): Promise<void> {
    const { store } = this.deps,
      release = this.claim(id, project.id);
    try {
      const copy = this.copy(id, project.id);
      // Checked again: the copy may have changed since the owner confirmed.
      await this.reviewCopy(id);
      await removeToolCopy(project.realPath, copy, copy.state === "creating");
      await this.deps.integration.forget(id);
      store.transaction(() => {
        store.remove("agent-tool-copy", id);
        store.event("agent-tool.copy-removed", {
          id,
          projectId: project.id,
          root: copy.root,
          branch: copy.branch,
        });
      });
      this.listChanged();
    } finally {
      release();
    }
  }
  private end(
    run: AgentToolRun,
    generation: number,
    outcome: Pick<AgentToolRun, "state"> & Partial<AgentToolRun>,
  ): void {
    const { store, coordinator } = this.deps;
    store.transaction(() => {
      Object.assign(run, outcome, { endedAt: now() });
      store.save("agent-tool-run", run);
      coordinator.ownership.release(
        run.id,
        generation,
        observed(
          "agent-tool-exit",
          outcome.state === "failed"
            ? "The tool failed before a process was created."
            : "The tool's terminal process exited.",
        ),
      );
    });
    this.listChanged();
  }
  input(id: string, data: string): void {
    const open = this.open.get(id);
    open?.follower.input(data);
    open?.process.write(data);
  }
  /** The owner has dealt with a starting prompt that was not handed over. */
  dismissPrompt(id: string): void {
    this.open.get(id)?.follower.dismiss();
  }
  resize(id: string, cols: number, rows: number): void {
    this.open.get(id)?.process.resize(cols, rows);
  }
  close(id: string): void {
    this.open.get(id)?.process.kill();
  }
  /** Frees the folder after the owner confirmed that a tool left open has ended. */
  async reconcile(id: string): Promise<void> {
    const { store, coordinator } = this.deps;
    const run = store.get<AgentToolRun>("agent-tool-run", id);
    if (!run || run.state !== "uncertain")
      throw new Error("This tool has nothing left to confirm.");
    if (run.pid === null) {
      const processes = await affectedProcesses([run.realPath]);
      if (processes === null || processes.length)
        throw new Error(
          `Topsl did not record which process ${run.name} had. Close every ${run.name} window, then confirm again.`,
        );
    } else if (this.alive(run.pid)) {
      if (
        await recordedProcessMayRemain({
          pid: run.pid,
          createdAt: run.createdAt,
          // The shell that starts a tool has a name of its own until it hands over.
          realPath: run.environment === "shell" ? null : run.realPath,
        })
      )
        throw new Error(
          `${run.name} still runs as process ${run.pid}. Close it, then confirm again.`,
        );
    }
    store.transaction(() => {
      store.save("agent-tool-run", {
        ...run,
        state: "ended",
        endedAt: now(),
        detail:
          "Topsl stopped while this tool was open. You confirmed that it had ended, and its process was gone.",
      } satisfies AgentToolRun);
      const lease = coordinator.ownership.forAttempt(run.id);
      if (lease)
        coordinator.ownership.release(
          run.id,
          lease.generation,
          {
            ...observed(
              "agent-tool-reconciliation",
              "The owner confirmed that the tool ended, and its process was absent.",
            ),
            level: "user-confirmation",
          },
          lease.ownerId,
        );
    });
    this.listChanged();
  }
  /** Whether the process, or another in the group it led, is still there. */
  private alive(pid: number): boolean {
    if (processGroupPresent(pid)) return true;
    try {
      process.kill(pid, 0);
      return true;
    } catch (error: any) {
      return error.code !== "ESRCH";
    }
  }
  /** Stops every open tool. As for provider terminals, what a tool left running is unknown. */
  async shutdown(): Promise<void> {
    this.closing = true;
    const { store, coordinator } = this.deps;
    await Promise.all(
      [...this.open.values()].map(({ process: terminal, run, follower }) => {
        const detail = "Topsl closed while this tool was open.";
        follower.close();
        store.transaction(() => {
          Object.assign(run, { state: "uncertain", detail });
          store.save("agent-tool-run", run);
          coordinator.ownership.markUncertain(run.id, detail);
        });
        return new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, this.deps.closeGraceMs ?? 6_000);
          terminal.onExit(() => {
            clearTimeout(timer);
            resolve();
          });
          terminal.kill();
        });
      }),
    );
    // A tool that has not exited by now keeps its inbox; nobody reads it again.
    for (const open of this.open.values()) this.drain(open);
    await Promise.all(this.draining);
  }
}
