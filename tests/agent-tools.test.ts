import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import {
  appendFile,
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import { afterEach, describe, expect, test, vi } from "vitest";
import { Service } from "../apps/service/service";
import {
  agentToolFolders,
  findAgentTools,
} from "../packages/applications/agent-tools";
import {
  forgetToolFolder,
  readJson,
  trustToolFolder,
} from "../packages/applications/tool-settings";
import {
  agentToolCatalog,
  agentToolConfirmation,
  agentToolOpening,
  agentToolSummary,
  agentToolLaunch,
  foundToolId,
  type AgentTool,
  type AgentToolPermission,
  type AgentToolDefaults,
  type AgentToolReview,
  type AgentToolRun,
} from "../packages/domain/agent-tools";
import { commandSchema } from "../packages/domain/commands";
import { now } from "../packages/domain/invariants";
import type {
  Installation,
  Project,
  ServiceEvent,
} from "../packages/domain/types";
import { identity } from "../packages/platform/system";
import {
  toolEventsVariable,
  writeToolHook,
} from "../packages/applications/tool-plugins";
import {
  maxEventFile,
  parseToolEvent,
  readEventFile,
  ToolInbox,
  type ToolEvent,
} from "../packages/runtime/tool-inbox";
import { removeToolCopy } from "../packages/workspace/tool-copies";
import { fixture } from "./helpers";

describe("the agent tool catalog", () => {
  test("ids and command names are unique and safe to look up", () => {
    const ids = agentToolCatalog.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    const commands = agentToolCatalog.flatMap((entry) => entry.commands);
    expect(new Set(commands).size).toBe(commands.length);
    for (const command of commands) expect(command).toMatch(/^[a-z0-9-]+$/);
    // Codex and Claude Code are providers with permission modes of their own.
    expect(commands).not.toContain("codex");
    expect(commands).not.toContain("claude");
  });
  const listed = (entry: (typeof agentToolCatalog)[number]) =>
    ({
      id: foundToolId(entry.id),
      catalogId: entry.id,
      name: entry.name,
      path: "/x",
      args: [...(entry.args ?? [])],
      source: "found",
    }) satisfies AgentTool;
  test("nothing skips permissions or trusts a folder unless the owner chose it", () => {
    for (const entry of agentToolCatalog) {
      const launch = agentToolLaunch(listed(entry), "own");
      expect(launch.env, entry.name).toEqual({});
      expect(launch.args.join(" "), entry.name).not.toMatch(
        /yolo|trust|danger|skip|bypass|allow|approv|auto|permission|unrestricted/i,
      );
    }
  });
  test("a choice adds the tool's own argument or variable after its usual ones", () => {
    const launch = (id: string, permissions: AgentToolPermission) =>
      agentToolLaunch(
        listed(agentToolCatalog.find((entry) => entry.id === id)!),
        permissions,
      );
    expect(launch("kiro", "none").args).toEqual([
      "chat",
      "--tui",
      "--trust-all-tools",
    ]);
    expect(launch("cursor", "auto").args).toEqual(["--auto-review"]);
    expect(launch("goose", "none")).toEqual({
      args: [],
      env: { GOOSE_MODE: "auto" },
    });
    // A tool without such an argument is never opened as if it had one.
    expect(() => launch("opencode", "none")).toThrow("knows no argument");
    expect(() => launch("gemini", "auto")).toThrow("knows no argument");
  });
});

describe("the question before a tool opens", () => {
  const review: AgentToolReview = {
    name: "Gemini CLI",
    path: "/opt/homebrew/bin/gemini",
    realPath: "/opt/homebrew/lib/node_modules/gemini/index.js",
    args: [],
    env: {},
    permissions: "own",
    shell: null,
    files: [],
    digest: "x",
    source: "found",
    approved: false,
  };
  test("names the program, its real file and the folder, and says what Topsl does not do", () => {
    const text = agentToolConfirmation(review, "/work/app");
    expect(text.message).toBe("Open Gemini CLI outside Topsl's controls?");
    expect(text.detail).toContain("Program: /opt/homebrew/bin/gemini\n");
    expect(text.detail).toContain(
      "Actual file: /opt/homebrew/lib/node_modules/gemini/index.js\n",
    );
    expect(text.detail).toContain("Arguments: none\n");
    expect(text.detail).toContain("matched this program by its file name only");
    expect(text.detail).toContain("without Topsl's approval");
    expect(text.detail).toContain("Works in: /work/app\n");
    expect(text.detail).toContain("Topsl's own, without API keys");
  });
  test("says plainly when prompts are off or the shell's keys are used", () => {
    const text = agentToolConfirmation(
      {
        ...review,
        permissions: "none",
        env: { GOOSE_MODE: "auto" },
        shell: "zsh",
      },
      "/work/app",
    );
    expect(text.message).toBe("Open Gemini CLI without permission prompts?");
    expect(text.affirmative).toBe("Open without prompts");
    expect(text.detail).toContain("Permission prompts: OFF.");
    expect(text.detail).toContain("Variables: GOOSE_MODE=auto\n");
    expect(text.detail).toContain("your zsh login shell, with any API keys");
  });
  test("shows the arguments and drops an identical real path", () => {
    const text = agentToolConfirmation(
      { ...review, realPath: review.path, args: ["chat", "--tui"] },
      "/work/app",
    );
    expect(text.detail).not.toContain("Actual file");
    expect(text.detail).toContain("Arguments: chat --tui\n");
  });
});

const posix = describe.skipIf(process.platform === "win32");
const folders: string[] = [];
const services: Service[] = [];
afterEach(async () => {
  vi.unstubAllEnvs();
  for (const service of services.splice(0)) await service.close();
  for (const folder of folders.splice(0))
    await rm(folder, { recursive: true, force: true });
});
async function temporary() {
  const folder = await realpath(
    await mkdtemp(path.join(os.tmpdir(), "topsl-agent-tools-")),
  );
  folders.push(folder);
  return folder;
}
async function program(file: string, text = "#!/bin/sh\nexit 0\n") {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, text);
  await chmod(file, 0o700);
  return file;
}

posix("finding agent tools", () => {
  test("matches runnable files by name, the earlier folder and preferred name first", async () => {
    const root = await temporary();
    const first = path.join(root, "first"),
      second = path.join(root, "second");
    await program(path.join(second, "gemini"));
    await program(path.join(first, "opencode"));
    await program(path.join(second, "opencode"));
    // Qoder is found by its other name only when the preferred one is absent.
    await program(path.join(first, "qoder"));
    await program(path.join(second, "qodercli"));
    // Neither a file without permission to run nor a folder is a program.
    await writeFile(path.join(first, "aider"), "text", { mode: 0o600 });
    await mkdir(path.join(first, "goose"));
    const found = await findAgentTools([
      path.join(root, "missing"),
      first,
      second,
    ]);
    expect(found.map((tool) => [tool.id, tool.path])).toEqual([
      ["tool:gemini", path.join(second, "gemini")],
      ["tool:opencode", path.join(first, "opencode")],
      ["tool:qoder", path.join(second, "qodercli")],
    ]);
  });
  test("needs the programs a tool depends on", async () => {
    const root = await temporary();
    await program(path.join(root, "dsh-tui"));
    expect(await findAgentTools([root])).toEqual([]);
    await program(path.join(root, "dsh"));
    expect(await findAgentTools([root])).toMatchObject([
      { id: "tool:dsh", args: ["."] },
    ]);
  });
  test("searches PATH first, then installers' folders with the newest Node first", async () => {
    const home = await temporary();
    for (const version of ["v9.1.0", "v22.3.0"])
      await mkdir(path.join(home, ".nvm", "versions", "node", version), {
        recursive: true,
      });
    const searched = await agentToolFolders(
      home,
      `/usr/bin${path.delimiter}relative${path.delimiter}/bin`,
      "darwin",
    );
    expect(searched.slice(0, 4)).toEqual([
      "/usr/bin",
      "/bin",
      path.join(home, ".nvm/versions/node/v22.3.0/bin"),
      path.join(home, ".nvm/versions/node/v9.1.0/bin"),
    ]);
    expect(searched).toContain(path.join(home, ".opencode/bin"));
    expect(searched).not.toContain("relative");
  });
});

/** A program that shows how it was started, then waits for `q`. */
const standIn = `#!/bin/sh
printf 'args:%s;\\n' "$*"
printf 'folder:%s;\\n' "$PWD"
printf 'key:%s;\\n' "\${GEMINI_API_KEY-none}\${OPENAI_API_KEY-none}"
printf 'path:%s;\\n' "$PATH"
printf 'ready\\n'
while read -r line; do [ "$line" = q ] && exit 0; done
`;
/** The choices that ask before each program and change nothing else. */
const careful: AgentToolDefaults = {
  permissions: "own",
  environment: "topsl",
  place: "project",
  trustFolders: false,
  statusHooks: false,
  askEach: true,
  planLimits: false,
  geminiLimits: false,
};
async function setup(
  existing?: { directory: string; key: string } | null,
  defaults: Partial<AgentToolDefaults> = careful,
) {
  const base = existing ?? (await fixture());
  if (!existing) {
    (base as Awaited<ReturnType<typeof fixture>>).store.close();
    folders.push(base.directory);
  }
  const output = new Map<string, string>();
  const service = new Service(
    base.directory,
    base.key as any,
    (event: ServiceEvent) => {
      if (event.type === "terminal")
        output.set(
          event.data.id,
          (output.get(event.data.id) ?? "") + event.data.data,
        );
    },
    true,
  );
  services.push(service);
  const bin = path.join(base.directory, "bin");
  if (!existing) {
    await program(path.join(bin, "gemini"), standIn);
    await program(path.join(bin, "kiro-cli"), standIn);
    for (const id of ["p", "q"]) {
      const folder = path.join(base.directory, `project-${id}`);
      await mkdir(folder);
      service.store.put("project", {
        id,
        name: id,
        path: folder,
        realPath: await realpath(folder),
        trusted: true,
        createdAt: now(),
      } satisfies Project);
    }
  }
  // The search itself is tested above; this one looks only in the fixture.
  (service.agentTools as any).deps.folders = async () => [bin];
  if (!existing)
    service.store.put("preference", { ...defaults, id: "agent-tool-defaults" });
  await service.start();
  await service.agentTools.find();
  const until = async (what: string, ready: () => boolean) => {
    for (let attempt = 0; attempt < 400; attempt++) {
      if (ready()) return;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error(`Never happened: ${what}`);
  };
  /** Opens a tool the way the desktop does: review, ask if needed, open. */
  const open = async (toolId: string, projectId = "p", place?: string) => {
    const review = (await service.review(
      "agent-tool",
      toolId,
    )) as AgentToolReview;
    const { id } = await service.command(
      { type: "agent-tool-open", projectId, toolId, place },
      review.approved ? {} : { digest: review.digest },
    );
    return { id: id as string, asked: !review.approved };
  };
  const ready = (id: string) =>
    until("the tool is ready", () => /ready/.test(output.get(id) ?? ""));
  const quit = async (id: string) => {
    await service.command({ type: "terminal-input", id, data: "q\r" });
    await until("the tool exits", () => !service.agentTools.has(id));
  };
  const run = (id: string) =>
    service.store.get<AgentToolRun>("agent-tool-run", id)!;
  return { ...base, service, output, bin, until, open, ready, quit, run };
}

posix("agent tools through the service", () => {
  test("opens in the project folder with only the catalog's arguments and no API keys", async () => {
    vi.stubEnv("GEMINI_API_KEY", "synthetic-gemini");
    vi.stubEnv("OPENAI_API_KEY", "synthetic-openai");
    const f = await setup();
    const { id } = await f.open("tool:kiro");
    await f.ready(id);
    const text = f.output.get(id)!.replace(/\r\n/g, "\n");
    expect(text).toContain("args:chat --tui;");
    expect(text).toContain(
      `folder:${f.service.store.get<Project>("project", "p")!.realPath};`,
    );
    expect(text).toContain("key:nonenone;");
    expect(text).toMatch(new RegExp(`path:${f.bin}:`));
    expect(f.service.state().agentTools!.terminals).toEqual([
      {
        id,
        projectId: "p",
        toolId: "tool:kiro",
        name: "Kiro",
        state: "running",
        permissions: "own",
        copyId: null,
        activity: null,
        failed: false,
        message: null,
        unsentPrompt: null,
        notice: null,
      },
    ]);
    await f.quit(id);
    expect(f.output.get(id)).toContain("[Kiro exited: 0]");
    expect(f.run(id)).toMatchObject({ state: "ended", exitCode: 0 });
    expect(f.service.state().agentTools!.terminals).toEqual([]);
  });

  test("needs the owner's answer once per program, and again after it changes", async () => {
    const f = await setup();
    const command = {
      type: "agent-tool-open",
      projectId: "p",
      toolId: "tool:gemini",
    } as const;
    await expect(f.service.command(command)).rejects.toThrow(
      "needs your confirmation",
    );
    // A confirmation for another program is not one for this program.
    await expect(
      f.service.command(command, { digest: "other" }),
    ).rejects.toThrow("changed after you confirmed");
    expect(f.service.store.list("agent-tool-run")).toEqual([]);
    const first = await f.open("tool:gemini");
    expect(first.asked).toBe(true);
    await f.ready(first.id);
    await f.quit(first.id);
    const second = await f.open("tool:gemini", "q");
    expect(second.asked).toBe(false);
    await f.ready(second.id);
    await f.quit(second.id);
    await appendFile(path.join(f.bin, "gemini"), "# updated\n");
    await expect(f.service.command(command)).rejects.toThrow(
      "needs your confirmation",
    );
    const third = await f.open("tool:gemini");
    expect(third.asked).toBe(true);
    await f.ready(third.id);
    await f.quit(third.id);
  });

  test("holds its folder against other writers, and only its folder", async () => {
    const f = await setup();
    const gemini = await f.open("tool:gemini");
    await f.ready(gemini.id);
    await expect(f.open("tool:kiro")).rejects.toThrow("writer lease");
    const wrapper = await program(
      path.join(f.directory, "codex-stand-in"),
      standIn,
    );
    f.service.store.put("installation", {
      ...(await fixtureInstallation()),
      id: "codex",
      path: wrapper,
      ...(await identity(wrapper)),
    });
    const terminal = (projectId: string) =>
      f.service.command({
        type: "terminal-open",
        projectId,
        installationId: "codex",
        login: false,
        permissionMode: "provider-default",
      });
    await expect(terminal("p")).rejects.toThrow("writer lease");
    // It is no provider's turn, so Codex still has its capacity elsewhere.
    expect(f.service.coordinator.concurrency.snapshot().visibleAttempts).toBe(
      0,
    );
    const codex: string = await terminal("q");
    await expect(f.open("tool:kiro", "q")).rejects.toThrow("writer lease");
    await f.service.command({ type: "terminal-close", id: codex });
    await f.quit(gemini.id);
    // Released: another writer may now open here.
    const next = await f.open("tool:kiro");
    await f.ready(next.id);
    await f.service.command({ type: "terminal-close", id: next.id });
    await f.until("it closes", () => !f.service.agentTools.has(next.id));
  });

  test("leaves no provider run, conversation, usage or permission mode behind", async () => {
    const f = await setup();
    const { id } = await f.open("tool:gemini");
    await f.ready(id);
    await f.quit(id);
    for (const kind of ["run", "conversation", "usage", "attempt", "task"])
      expect(f.service.store.list(kind), kind).toEqual([]);
    expect(f.service.state().terminalModes).toEqual([]);
  });

  test("a tool open when Topsl stops keeps the folder until the owner confirms it ended", async () => {
    const f = await setup();
    const { id } = await f.open("tool:gemini");
    await f.ready(id);
    await f.service.close();
    services.splice(0);
    const g = await setup(f);
    expect(g.service.state().agentTools!.terminals).toMatchObject([
      { id, projectId: "p", name: "Gemini CLI", state: "uncertain" },
    ]);
    await expect(g.open("tool:gemini")).rejects.toThrow("uncertain");
    await expect(
      g.service.command({ type: "agent-tool-reconcile", id }),
    ).rejects.toThrow("Confirm in Topsl's own dialog");
    await g.service.command(
      { type: "agent-tool-reconcile", id },
      { approved: true },
    );
    expect(g.run(id)).toMatchObject({ state: "ended" });
    const next = await g.open("tool:gemini");
    expect(next.asked).toBe(false);
    await g.ready(next.id);
    await g.quit(next.id);
  });

  test("a crash leaves the same question as a normal stop", async () => {
    const f = await setup();
    const project = f.service.store.get<Project>("project", "p")!;
    // What a crash leaves behind: an opening still marked running, with its
    // lease held, that shutdown never saw. No process has the largest PID.
    f.service.coordinator.leaseForTool(project, "crashed");
    f.service.store.put("agent-tool-run", {
      id: "crashed",
      projectId: "p",
      toolId: "tool:gemini",
      name: "Gemini CLI",
      path: path.join(f.bin, "gemini"),
      realPath: path.join(f.bin, "gemini"),
      identity: "x",
      args: [],
      permissions: "own",
      environment: "topsl",
      copyId: null,
      state: "running",
      pid: 2 ** 31 - 2,
      exitCode: null,
      detail: null,
      createdAt: now(),
      endedAt: null,
    } satisfies AgentToolRun);
    await f.service.close();
    services.splice(0);
    const g = await setup(f);
    expect(g.run("crashed").state).toBe("uncertain");
    await expect(g.open("tool:gemini")).rejects.toThrow("uncertain");
    // Another project is not affected.
    const other = await g.open("tool:gemini", "q");
    await g.ready(other.id);
    await g.quit(other.id);
    await g.service.command(
      { type: "agent-tool-reconcile", id: "crashed" },
      { approved: true },
    );
    const next = await g.open("tool:gemini");
    await g.ready(next.id);
    await g.quit(next.id);
  });

  test("does not free the folder while the recorded process is alive", async () => {
    const f = await setup();
    f.service.store.put("agent-tool-run", {
      id: "left",
      projectId: "p",
      toolId: "tool:gemini",
      name: "Gemini CLI",
      path: path.join(f.bin, "gemini"),
      realPath: path.join(f.bin, "gemini"),
      identity: "x",
      args: [],
      permissions: "own",
      environment: "topsl",
      copyId: null,
      state: "uncertain",
      pid: process.pid,
      exitCode: null,
      detail: null,
      createdAt: now(),
      endedAt: null,
    } satisfies AgentToolRun);
    await expect(
      f.service.command(
        { type: "agent-tool-reconcile", id: "left" },
        { approved: true },
      ),
    ).rejects.toThrow(`still runs as process ${process.pid}`);
    expect(f.run("left").state).toBe("uncertain");
  });

  test("fewer prompts are confirmed once, and the tool's own settings need nothing new", async () => {
    const f = await setup();
    const set = (permissions: "own" | "none" | "auto") =>
      f.service.command({
        type: "agent-tool-set",
        id: "tool:gemini",
        permissions,
      });
    const once = async () => {
      const opened = await f.open("tool:gemini");
      await f.ready(opened.id);
      const args = /args:(.*?);/.exec(f.output.get(opened.id)!)![1];
      await f.quit(opened.id);
      return { asked: opened.asked, args };
    };
    expect(await once()).toEqual({ asked: true, args: "" });
    await expect(set("auto")).rejects.toThrow("knows no argument");
    // What the owner confirmed for its own settings does not cover this.
    const before = await f.service.review("agent-tool", "tool:gemini");
    await set("none");
    await expect(
      f.service.command(
        { type: "agent-tool-open", projectId: "p", toolId: "tool:gemini" },
        { digest: (before as AgentToolReview).digest },
      ),
    ).rejects.toThrow("changed after you confirmed");
    expect(await once()).toEqual({ asked: true, args: "--yolo" });
    expect(await once()).toEqual({ asked: false, args: "--yolo" });
    await set("own");
    expect(await once()).toEqual({ asked: false, args: "" });
    // The choice outlives a new search, and a new program needs a new answer.
    await set("none");
    await f.service.agentTools.find();
    expect(
      f.service.state().agentTools!.tools.find((t) => t.id === "tool:gemini"),
    ).toMatchObject({
      permissions: "none",
      permissionChoices: ["own", "none"],
    });
    await appendFile(path.join(f.bin, "gemini"), "# updated\n");
    expect((await once()).asked).toBe(true);
  });

  test.each([
    ["/bin/zsh", ".zshrc"],
    ["/bin/bash", ".bash_profile"],
  ])(
    "a tool started through %s gets its keys and still the right folder",
    async (shell, startup) => {
      if (!existsSync(shell)) return;
      const home = await temporary();
      await writeFile(
        path.join(home, startup),
        "export GEMINI_API_KEY=from-shell\ncd /\n",
      );
      vi.stubEnv("HOME", home);
      const f = await setup();
      (f.service.agentTools as any).deps.shell = () => shell;
      const first = await f.open("tool:kiro");
      await f.ready(first.id);
      expect(f.output.get(first.id)).toContain("key:nonenone;");
      await f.quit(first.id);
      await f.service.command({
        type: "agent-tool-set",
        id: "tool:kiro",
        environment: "shell",
      });
      const second = await f.open("tool:kiro");
      expect(second.asked).toBe(true);
      await f.ready(second.id);
      expect(f.output.get(second.id)).toContain("key:from-shellnone;");
      expect(f.output.get(second.id)).toContain("args:chat --tui;");
      const project = f.service.store.get<Project>("project", "p")!;
      expect(f.output.get(second.id)).toContain(`folder:${project.realPath};`);
      await f.quit(second.id);
      expect((await f.open("tool:kiro")).asked).toBe(false);
    },
  );

  test("a login shell Topsl cannot rely on is refused", async () => {
    const f = await setup();
    (f.service.agentTools as any).deps.shell = () => null;
    await expect(
      f.service.command({
        type: "agent-tool-set",
        id: "tool:kiro",
        environment: "shell",
      }),
    ).rejects.toThrow("your login shell is neither");
  });

  test("the owner can add any other program and remove it again", async () => {
    const f = await setup();
    await expect(f.service.command({ type: "agent-tool-add" })).rejects.toThrow(
      "own dialog",
    );
    const add = (selectedPath: string) =>
      f.service.command(
        { type: "agent-tool-add" },
        { selectedPath, approved: true },
      );
    await expect(add(f.directory)).rejects.toThrow("not a folder");
    const file = await program(path.join(f.directory, "my-agent"), standIn);
    const tool = await add(file);
    expect(tool).toMatchObject({
      name: "my-agent",
      source: "owner",
      args: [],
      catalogId: null,
    });
    expect((await add(file)).id).toBe(tool.id);
    // A known file name brings its arguments and choices, wherever it is.
    const kiro = await add(
      await program(path.join(f.directory, "kiro-cli"), standIn),
    );
    expect(kiro).toMatchObject({
      name: "kiro-cli",
      source: "owner",
      args: ["chat", "--tui"],
    });
    expect(
      f.service.state().agentTools!.tools.find((t) => t.id === kiro.id),
    ).toMatchObject({ permissionChoices: ["own", "none"] });
    await f.service.command({ type: "agent-tool-remove", id: kiro.id });
    // Looking again keeps it.
    await f.service.agentTools.find();
    const { id } = await f.open(tool.id);
    await f.ready(id);
    await expect(
      f.service.command({ type: "agent-tool-remove", id: tool.id }),
    ).rejects.toThrow("Close my-agent");
    await f.quit(id);
    await f.service.command({ type: "agent-tool-remove", id: tool.id });
    expect(
      f.service.state().agentTools!.tools.map((entry) => entry.name),
    ).toEqual(["Gemini CLI", "Kiro"]);
    await expect(
      f.service.command({ type: "agent-tool-remove", id: "tool:gemini" }),
    ).rejects.toThrow("because it is installed");
  });

  test("Codex and Claude Code cannot be added past their own entries", async () => {
    const f = await setup();
    const file = await program(path.join(f.directory, "codex"));
    f.service.store.put("installation", {
      ...(await fixtureInstallation()),
      path: file,
      ...(await identity(file)),
    });
    const link = path.join(f.directory, "renamed");
    await symlink(file, link);
    await expect(
      f.service.command(
        { type: "agent-tool-add" },
        { selectedPath: link, approved: true },
      ),
    ).rejects.toThrow("have their own entries");
  });

  test("a tool uninstalled since the last search is refused before any question", async () => {
    const f = await setup();
    await rm(path.join(f.bin, "gemini"));
    await expect(f.service.review("agent-tool", "tool:gemini")).rejects.toThrow(
      "no longer at",
    );
    await f.service.agentTools.find();
    expect(
      f.service.state().agentTools!.tools.map((entry) => entry.id),
    ).toEqual(["tool:kiro"]);
  });

  test("a folder that is not trusted opens nothing", async () => {
    const f = await setup();
    f.service.store.put("project", {
      ...f.service.store.get<Project>("project", "p")!,
      trusted: false,
    });
    await expect(f.open("tool:gemini")).rejects.toThrow(/trust/i);
    expect(f.service.store.list("agent-tool-run")).toEqual([]);
  });
});

const git = (cwd: string, ...args: string[]) =>
  execFileSync(
    "git",
    ["-c", "user.name=T", "-c", "user.email=t@example.test", ...args],
    { cwd, encoding: "utf8" },
  ).trim();
/** Project r is the `app` folder of a repository with one commit and a hook. */
async function repository(defaults?: Partial<AgentToolDefaults>) {
  const f = await setup(null, defaults);
  const root = path.join(f.directory, "repository"),
    app = path.join(root, "app");
  await mkdir(app, { recursive: true });
  git(root, "init", "-q", "-b", "main");
  await writeFile(path.join(root, ".gitignore"), "ignored\n");
  await writeFile(path.join(app, "file.txt"), "one\n");
  git(root, "add", ".");
  git(root, "commit", "-qm", "start");
  await program(
    path.join(root, ".git", "hooks", "post-checkout"),
    `#!/bin/sh\ntouch "${f.directory}/hook-ran"\n`,
  );
  f.service.store.put("project", {
    ...f.service.store.get<Project>("project", "q")!,
    id: "r",
    name: "Repository",
    path: app,
    realPath: await realpath(app),
  });
  const copies = () => f.service.state().agentTools!.copies;
  const remove = async (id: string) => {
    await f.service.review("agent-tool-copy", id);
    await f.service.command(
      { type: "agent-tool-copy-remove", projectId: "r", id },
      { approved: true },
    );
  };
  return { ...f, root, app, copies, remove };
}

posix("a tool's own copy of the project", () => {
  test("tools work side by side, each on a branch of its own", async () => {
    const f = await repository();
    // Uncommitted work stays in the project folder.
    await writeFile(path.join(f.app, "file.txt"), "unsaved\n");
    const here = await f.open("tool:gemini", "r");
    const one = await f.open("tool:gemini", "r", "new-copy");
    const two = await f.open("tool:kiro", "r", "new-copy");
    for (const { id } of [here, one, two]) await f.ready(id);
    const [first, second] = f.copies();
    expect(first.branch).toMatch(/^topsl\/gemini-cli-[a-f0-9]{8}$/);
    expect(second.branch).toMatch(/^topsl\/kiro-[a-f0-9]{8}$/);
    expect(f.output.get(one.id)).toContain(
      `folder:${await realpath(first.folder)};`,
    );
    expect(first.folder).toBe(path.join(first.root, "app"));
    expect(await readFile(path.join(first.folder, "file.txt"), "utf8")).toBe(
      "one\n",
    );
    expect(await readFile(path.join(f.app, "file.txt"), "utf8")).toBe(
      "unsaved\n",
    );
    expect(existsSync(path.join(f.directory, "hook-ran"))).toBe(false);
    expect(git(f.root, "branch", "--show-current")).toBe("main");
    // One tool at a time in each copy.
    await expect(f.open("tool:kiro", "r", first.id)).rejects.toThrow(
      "writer lease",
    );
    await expect(f.service.review("agent-tool-copy", first.id)).rejects.toThrow(
      "A tool is open in this copy",
    );
    for (const { id } of [here, one, two]) await f.quit(id);
    // Any tool can continue in a copy made before.
    const again = await f.open("tool:kiro", "r", first.id);
    await f.ready(again.id);
    expect(f.output.get(again.id)).toContain(
      `folder:${await realpath(first.folder)};`,
    );
    await f.quit(again.id);
    expect(f.copies()).toHaveLength(2);
    // Another project cannot name it.
    await expect(f.open("tool:kiro", "q", first.id)).rejects.toThrow(
      "no longer listed",
    );
  });

  test("a copy is not removed while it holds work that would be lost", async () => {
    const f = await repository();
    const { id } = await f.open("tool:gemini", "r", "new-copy");
    await f.ready(id);
    await f.quit(id);
    const [copy] = f.copies();
    await writeFile(path.join(copy.folder, "new.txt"), "work\n");
    await expect(f.remove(copy.id)).rejects.toThrow("1 uncommitted file.");
    git(copy.root, "add", ".");
    git(copy.root, "checkout", "-q", "--detach");
    git(copy.root, "commit", "-qm", "loose");
    await expect(f.remove(copy.id)).rejects.toThrow("no branch holds");
    git(copy.root, "checkout", "-q", "-B", copy.branch);
    expect(await f.service.review("agent-tool-copy", copy.id)).toMatchObject({
      commits: 1,
    });
    await expect(
      f.service.command({
        type: "agent-tool-copy-remove",
        projectId: "r",
        id: copy.id,
      }),
    ).rejects.toThrow("own dialog");
    await f.remove(copy.id);
    expect(existsSync(copy.root)).toBe(false);
    expect(f.copies()).toEqual([]);
    // Its commit is still there to merge.
    expect(git(f.root, "log", "-1", "--format=%s", copy.branch)).toBe("loose");
  });

  test("a copy without commits leaves no branch, also when its making was cut short", async () => {
    const f = await repository();
    const { id } = await f.open("tool:gemini", "r", "new-copy");
    await f.ready(id);
    await f.quit(id);
    const [copy] = f.copies();
    await rm(path.join(copy.folder, "file.txt"));
    git(f.root, "worktree", "lock", copy.root);
    f.service.store.put("agent-tool-copy", { ...copy, state: "creating" });
    await expect(f.open("tool:gemini", "r", copy.id)).rejects.toThrow(
      "not finished",
    );
    await f.remove(copy.id);
    expect(existsSync(copy.root)).toBe(false);
    expect(git(f.root, "branch", "--list", "topsl/*")).toBe("");
  });

  test("new files count as unsaved work even when Git is set to hide them", async () => {
    const f = await repository();
    git(f.root, "config", "status.showUntrackedFiles", "no");
    const { id } = await f.open("tool:gemini", "r", "new-copy");
    await f.ready(id);
    await f.quit(id);
    const [copy] = f.copies();
    const file = path.join(copy.folder, "new.txt");
    await writeFile(file, "work\n");
    await expect(f.remove(copy.id)).rejects.toThrow("1 uncommitted file.");
    expect(existsSync(file)).toBe(true);
    // Git's own refusal holds as well, should the check above ever miss one.
    await expect(removeToolCopy(f.root, copy)).rejects.toThrow("untracked");
    expect(existsSync(file)).toBe(true);
  });

  test("a branch with commits stays when its folder is gone or its work is merged", async () => {
    const f = await repository();
    const make = async () => {
      const { id } = await f.open("tool:gemini", "r", "new-copy");
      await f.ready(id);
      await f.quit(id);
      const copy = f.copies().at(-1)!;
      await writeFile(path.join(copy.folder, `${copy.branch.at(-1)}.txt`), id);
      git(copy.root, "add", ".");
      git(copy.root, "commit", "-qm", "work");
      return copy;
    };
    // The owner's own worktree, on a drive that is not there now.
    const own = path.join(f.directory, "own");
    git(f.root, "worktree", "add", "-q", own);
    await rm(own, { recursive: true });
    const gone = await make();
    await rm(gone.root, { recursive: true });
    expect(await f.service.review("agent-tool-copy", gone.id)).toMatchObject({
      commits: 1,
    });
    await f.remove(gone.id);
    expect(git(f.root, "branch", "--list", gone.branch)).toContain(gone.branch);
    const worktrees = git(f.root, "worktree", "list");
    expect(worktrees).toContain("[own]");
    expect(worktrees).not.toContain(gone.branch);
    const merged = await make();
    git(f.root, "merge", "-q", merged.branch);
    await f.remove(merged.id);
    expect(git(f.root, "branch", "--list", merged.branch)).toContain(
      merged.branch,
    );
    expect(f.copies()).toEqual([]);
  });

  test("a copy that cannot be finished leaves nothing behind", async () => {
    const f = await repository();
    const later = path.join(f.root, "later");
    await mkdir(later);
    f.service.store.put("project", {
      ...f.service.store.get<Project>("project", "r")!,
      id: "s",
      name: "Later",
      path: later,
      realPath: await realpath(later),
    });
    await expect(f.open("tool:gemini", "s", "new-copy")).rejects.toThrow(
      "does not contain this project folder",
    );
    expect(f.copies()).toEqual([]);
    expect(git(f.root, "branch", "--list", "topsl/*")).toBe("");
    expect(git(f.root, "worktree", "list").split("\n")).toHaveLength(1);
  });

  test("nothing is made without an answer, a repository or a commit", async () => {
    const f = await repository();
    await expect(
      f.service.command({
        type: "agent-tool-open",
        projectId: "r",
        toolId: "tool:gemini",
        place: "new-copy",
      }),
    ).rejects.toThrow("needs your confirmation");
    await expect(f.open("tool:gemini", "q", "new-copy")).rejects.toThrow(
      "is not in one",
    );
    git(f.service.store.get<Project>("project", "q")!.realPath, "init", "-q");
    await expect(f.open("tool:gemini", "q", "new-copy")).rejects.toThrow(
      "has none yet",
    );
    expect(f.copies()).toEqual([]);
    expect(git(f.root, "branch", "--list", "topsl/*")).toBe("");
  });

  test("a tool left open in a copy reserves the copy, not the project folder", async () => {
    const f = await repository();
    const { id } = await f.open("tool:gemini", "r", "new-copy");
    await f.ready(id);
    const [copy] = f.copies();
    await f.service.close();
    services.splice(0);
    const g = await setup(f);
    await expect(g.open("tool:gemini", "r", copy.id)).rejects.toThrow(
      "uncertain",
    );
    await expect(g.service.review("agent-tool-copy", copy.id)).rejects.toThrow(
      "was when Topsl stopped",
    );
    const here = await g.open("tool:gemini", "r");
    await g.ready(here.id);
    await g.quit(here.id);
    await g.service.command(
      { type: "agent-tool-reconcile", id },
      { approved: true },
    );
    const next = await g.open("tool:gemini", "r", copy.id);
    await g.ready(next.id);
    await g.quit(next.id);
  });
});

async function fixtureInstallation(): Promise<Installation> {
  const f = await fixture();
  f.store.close();
  folders.push(f.directory);
  return f.installation;
}

posix("the status hook and its inbox", () => {
  const prepare = async () => {
    const { directory, store } = await fixture();
    store.close();
    folders.push(directory);
    const root = path.join(directory, "with space");
    return { root, hook: await writeToolHook(path.join(root, "hooks")) };
  };
  const send = (
    hook: string,
    input: string,
    events: string | null,
    ...args: string[]
  ) =>
    spawnSync("/bin/sh", [hook, ...args], {
      input,
      encoding: "utf8",
      env: {
        PATH: "/usr/bin:/bin",
        ...(events === null ? {} : { [toolEventsVariable]: events }),
      },
    });
  test("events arrive in order, once, and leave nothing behind", async () => {
    const { root, hook } = await prepare(),
      got: ToolEvent[] = [];
    const inbox = await ToolInbox.open(root, "a", (event) => got.push(event));
    for (let n = 0; n < 5; n++)
      send(
        hook,
        JSON.stringify({ n, text: "zwei\nZeilen" }),
        inbox.directory,
        "gemini",
        "Before",
      );
    await vi.waitFor(() => expect(got).toHaveLength(5), { timeout: 5_000 });
    expect(got.map((event) => event.payload.n)).toEqual([0, 1, 2, 3, 4]);
    expect(got[0]).toEqual({
      toolId: "gemini",
      event: "Before",
      payload: { n: 0, text: "zwei\nZeilen" },
    });
    // One that arrives as the tool exits still counts.
    send(hook, '{"n":9}', inbox.directory, "gemini", "End");
    await inbox.close();
    expect(got.at(-1)?.payload.n).toBe(9);
    expect(existsSync(inbox.directory)).toBe(false);
  });
  test("it answers the tool everywhere and does nothing outside Topsl", async () => {
    const { root, hook } = await prepare(),
      large = JSON.stringify({ text: "x".repeat(1_000_000) });
    const answered = { status: 0, stdout: "{}\n", stderr: "" };
    expect(send(hook, large, null, "gemini", "Before", "{}")).toMatchObject(
      answered,
    );
    expect(
      send(hook, large, path.join(root, "gone"), "gemini", "Before"),
    ).toMatchObject({ status: 0, stdout: "", stderr: "" });
    // A folder it cannot write to is not the tool's problem.
    const closed = path.join(root, "closed");
    await mkdir(closed, { mode: 0o500 });
    expect(send(hook, large, closed, "gemini", "Before", "{}")).toMatchObject(
      answered,
    );
  });
  test("only plain files of a sensible size are read", async () => {
    const { root } = await prepare(),
      got: ToolEvent[] = [],
      other = path.join(root, "other");
    await writeFile(other, "gemini\nStop\n{}");
    const inbox = await ToolInbox.open(root, "b", (event) => got.push(event));
    await symlink(other, path.join(inbox.directory, "link.event"));
    // Moved in whole, as the hook does; the inbox reads what it sees at once.
    const large = path.join(root, "large");
    await writeFile(large, `gemini\nStop\n${"x".repeat(400_000)}`);
    await rename(large, path.join(inbox.directory, "large.event"));
    await inbox.read();
    expect(got).toEqual([]);
    expect(existsSync(other)).toBe(true);
    // What the hook did not write stays, and keeps the folder.
    await writeFile(path.join(inbox.directory, "notes.txt"), "mine");
    await inbox.close();
    expect(existsSync(path.join(inbox.directory, "notes.txt"))).toBe(true);
  });
  test("the limit holds for what is read, whatever a look before it found", async () => {
    const { root } = await prepare(),
      file = path.join(root, "an.event");
    await writeFile(file, "x".repeat(maxEventFile));
    expect(await readEventFile(file)).toHaveLength(maxEventFile);
    await appendFile(file, "x");
    expect(await readEventFile(file)).toBeNull();
    const link = path.join(root, "link.event"),
      pipe = path.join(root, "pipe.event");
    await writeFile(file, "gemini\nStop\n{}");
    await symlink(file, link);
    expect(await readEventFile(link)).toBeNull();
    // Nothing writes to it, so a plain read would wait for ever.
    execFileSync("mkfifo", [pipe]);
    expect(await readEventFile(pipe)).toBeNull();
    expect(await readEventFile(root)).toBeNull();
    expect(await readEventFile(path.join(root, "gone"))).toBeNull();
  });
  test("an event whose details cannot be read keeps its name", () => {
    expect(parseToolEvent("jcode\nturn_end\nnot json")).toEqual({
      toolId: "jcode",
      event: "turn_end",
      payload: {},
    });
    expect(parseToolEvent("jcode\nturn_end\n[1]")?.payload).toEqual({});
    expect(parseToolEvent("")).toBeNull();
  });
});

describe("folder trust in the tools' own settings", () => {
  const prepare = async () => {
    const { directory, store } = await fixture();
    store.close();
    folders.push(directory);
    const home = path.join(directory, "home");
    await mkdir(home);
    return {
      where: { home, env: {} as Record<string, string | undefined> },
      folder: path.join(directory, "My project"),
    };
  };
  const text = (file: string) => readFile(file, "utf8");
  test("a new entry leaves the owner's comments, order and other folders alone", async () => {
    const { where, folder } = await prepare(),
      file = path.join(where.home, ".copilot/config.json");
    await mkdir(path.dirname(file));
    await writeFile(
      file,
      '// Managed by hand.\n{\n    "model": "x", // mine\n    "trustedFolders": [\n        "/other", // work\n    ],\n}\n',
      { mode: 0o640 },
    );
    expect(await trustToolFolder("copilot", where, folder)).toBe(file);
    const after = await text(file);
    expect(after).toContain("// Managed by hand.\n");
    expect(after).toContain('"model": "x", // mine\n');
    expect(after).toContain("// work");
    expect(readJson(after).trustedFolders).toEqual(["/other", folder]);
    // Windows has no such permissions to keep.
    if (process.platform !== "win32")
      expect((await stat(file)).mode & 0o777).toBe(0o640);
    // Already trusted: nothing is written, and nothing is Topsl's to remove.
    expect(await trustToolFolder("copilot", where, folder)).toBeNull();
    expect(await text(file)).toBe(after);
    await forgetToolFolder("copilot", file, folder);
    expect(readJson(await text(file)).trustedFolders).toEqual(["/other"]);
  });
  test("each tool gets the file and shape it reads", async () => {
    const { where, folder } = await prepare();
    const added = Object.fromEntries(
      await Promise.all(
        ["qoder", "qoder-cn", "qwen-code", "antigravity", "cursor", "kimi"].map(
          async (id) => {
            const file = (await trustToolFolder(id, where, folder))!;
            return [
              id,
              [
                path.relative(where.home, file).replaceAll(path.sep, "/"),
                readJson(await text(file)),
              ],
            ] as const;
          },
        ),
      ),
    );
    const permissions = { permissions: { trustDirectories: [folder] } };
    expect(added.qoder).toEqual([".qoder/settings.json", permissions]);
    expect(added["qoder-cn"]).toEqual([".qoder-cn/settings.json", permissions]);
    expect(added["qwen-code"]).toEqual([".qwen/settings.json", permissions]);
    expect(added.antigravity).toEqual([
      ".gemini/antigravity-cli/settings.json",
      { trustedWorkspaces: [folder] },
    ]);
    const slug = folder.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-/, "");
    expect(added.cursor[0]).toBe(`.cursor/projects/${slug}/.workspace-trusted`);
    expect(added.cursor[1]).toMatchObject({ workspacePath: folder });
    expect(added.kimi[0]).toMatch(
      /^\.kimi-code\/workspace-trust\/wd_my-project_[0-9a-f]{12}$/,
    );
    expect(added.kimi[1]).toMatchObject({ root: folder });
    // Taken back when the folder is gone, and only then.
    const kimi = path.join(where.home, added.kimi[0]);
    await forgetToolFolder("kimi", kimi, "/another");
    expect(existsSync(kimi)).toBe(true);
    await forgetToolFolder("kimi", kimi, folder);
    expect(existsSync(kimi)).toBe(false);
  });
  test("a file Topsl cannot read as expected is left as it is", async () => {
    const { where, folder } = await prepare(),
      file = path.join(where.home, ".qwen/settings.json");
    await mkdir(path.dirname(file));
    for (const odd of [
      '{"permissions": ',
      "[1]",
      '{"permissions": "all"}',
      '{"permissions": {"trustDirectories": "all"}}',
    ]) {
      await writeFile(file, odd);
      await expect(
        trustToolFolder("qwen-code", where, folder),
        odd,
      ).rejects.toThrow("Topsl");
      expect(await text(file)).toBe(odd);
    }
  });
  test("neither the home folder nor one around it is ever trusted", async () => {
    const { where } = await prepare();
    for (const folder of [
      where.home,
      path.dirname(where.home),
      path.parse(where.home).root,
    ])
      expect(await trustToolFolder("qoder", where, folder)).toBeNull();
    expect(existsSync(path.join(where.home, ".qoder"))).toBe(false);
  });
  test("moved settings and linked files are followed", async () => {
    const { where, folder } = await prepare(),
      dotfiles = path.join(where.home, "dotfiles/copilot.json"),
      file = path.join(where.home, "moved/config.json");
    where.env.COPILOT_HOME = "~/moved";
    await mkdir(path.dirname(dotfiles));
    await mkdir(path.dirname(file));
    await writeFile(dotfiles, "{}");
    await symlink(dotfiles, file);
    expect(await trustToolFolder("copilot", where, folder)).toBe(file);
    expect((await lstat(file)).isSymbolicLink()).toBe(true);
    expect(readJson(await text(dotfiles)).trustedFolders).toEqual([folder]);
  });
  test("changes made at once all arrive", async () => {
    const { where } = await prepare();
    const many = Array.from({ length: 8 }, (_, n) => `/work/${n}`);
    await Promise.all(
      many.map((folder) => trustToolFolder("antigravity", where, folder)),
    );
    expect(
      readJson(
        await text(
          path.join(where.home, ".gemini/antigravity-cli/settings.json"),
        ),
      ).trustedWorkspaces.sort(),
    ).toEqual(many);
  });
});

/** A tool that takes pasted text, reports through Topsl's hook and shows what it got. */
const talkative = (directory: string) => `#!/bin/sh
printf 'args:%s;\\n' "$*"
printf 'folder:%s;\\n' "$PWD"
hook() { printf '%s' "$3" | /bin/sh "${directory}/tool-hooks/topsl-tool-hook.sh" "$1" "$2" '{}' >/dev/null; }
printf '\\033[?2004hready\\n'
while read -r line; do
  printf 'got:%s;\\n' "$line"
  case "$line" in
    q) exit 0 ;;
    work) hook gemini BeforeAgent '{"session_id":"s-1"}' ;;
    done) hook gemini AfterAgent '{"session_id":"s-1"}' ;;
    other) hook kiro Stop '{"session_id":"wrong"}' ;;
  esac
done
`;
posix("how tools open unless the owner chose otherwise", () => {
  const byDefault = async () => {
    const f = await repository({ environment: "topsl" });
    await program(path.join(f.bin, "gemini"), talkative(f.directory));
    await f.service.agentTools.find();
    const home = path.join(f.directory, "home");
    await mkdir(home);
    const state = () => f.service.state().agentTools!;
    const terminal = (id: string) => state().terminals.find((t) => t.id === id);
    const type = (id: string, data: string) =>
      f.service.command({ type: "terminal-input", id, data: `${data}\r` });
    const args = (id: string) => /args:(.*?);/s.exec(f.output.get(id)!)![1];
    return { ...f, home, state, terminal, type, args };
  };
  test("tools open at once, each in a copy and without prompts", async () => {
    const f = await byDefault();
    expect(await f.service.review("agent-tool", "tool:gemini")).toMatchObject({
      approved: true,
      permissions: "none",
      files: [path.join(f.home, ".gemini/settings.json")],
    });
    const { id } = await f.service.command({
      type: "agent-tool-open",
      projectId: "r",
      toolId: "tool:gemini",
    });
    await f.ready(id);
    expect(f.args(id)).toBe("--yolo");
    expect(f.terminal(id)!.copyId).toBe(f.copies()[0].id);
    const second = await f.open("tool:kiro", "r");
    expect(second.asked).toBe(false);
    await f.ready(second.id);
    expect(f.args(second.id)).toBe("chat --tui --trust-all-tools");
    expect(f.copies()).toHaveLength(2);
    // A project without Git opens in its own folder.
    const third = await f.open("tool:kiro", "p");
    await f.ready(third.id);
    expect(f.terminal(third.id)!.copyId).toBeNull();
    for (const open of [id, second.id, third.id]) await f.quit(open);
  });
  test("an owner who wants to be asked is asked for each program", async () => {
    const f = await byDefault();
    expect((await f.open("tool:gemini", "r")).asked).toBe(false);
    await f.service.command({ type: "agent-tool-defaults-set", askEach: true });
    // What opened unasked was never confirmed.
    expect((await f.open("tool:gemini", "r")).asked).toBe(true);
    expect((await f.open("tool:gemini", "r")).asked).toBe(false);
    expect((await f.open("tool:kiro", "r")).asked).toBe(true);
  });
  test("what opening means is written beside the button", () => {
    const text = agentToolOpening(
      { name: "Gemini CLI", permissions: "none", environment: "shell" },
      "zsh",
    );
    expect(text).toContain("Gemini CLI works without permission prompts");
    expect(text).toContain("your zsh shell's environment, with any API keys");
    expect(
      agentToolOpening(
        { name: "Gemini CLI", permissions: "own", environment: "topsl" },
        "zsh",
      ),
    ).toBe(agentToolSummary);
  });
  test("its hook says what it does, and its session opens again where it worked", async () => {
    const f = await byDefault();
    const { id } = await f.open("tool:gemini", "r");
    await f.ready(id);
    expect(f.terminal(id)).toMatchObject({ activity: null, notice: null });
    await f.type(id, "work");
    await f.until("it works", () => f.terminal(id)!.activity === "working");
    // Another tool's event in the same folder says nothing about this one.
    await f.type(id, "other");
    await f.type(id, "done");
    await f.until("it is done", () => f.terminal(id)!.activity === "ready");
    expect(f.run(id).session).toEqual({ id: "s-1" });
    expect(f.state().past).toEqual([]);
    await f.type(id, "work");
    await f.quit(id);
    const [past, ...more] = f.state().past;
    expect(more).toEqual([]);
    expect(past).toMatchObject({ id, projectId: "r", name: "Gemini CLI" });
    await expect(
      f.service.command({ type: "agent-tool-resume", projectId: "p", id }),
    ).rejects.toThrow("no longer listed");
    const again = await f.service.command({
      type: "agent-tool-resume",
      projectId: "r",
      id,
    });
    await f.ready(again.id);
    expect(f.args(again.id)).toBe("--resume s-1 --yolo");
    expect(f.terminal(again.id)!.copyId).toBe(past.copyId);
    // Open now, so no longer offered.
    expect(f.state().past).toEqual([]);
    await f.quit(again.id);
    expect(f.state().past).toHaveLength(1);
    expect(existsSync(path.join(f.directory, "tool-events", id))).toBe(false);
    // Without its copy there is nowhere to go on.
    await f.remove(past.copyId!);
    expect(f.state().past).toEqual([]);
  });
  test("a prompt goes to the tool as an argument or as pasted text, and is not recorded", async () => {
    const f = await byDefault();
    const own = path.join(f.directory, "own-tool");
    await program(own, talkative(f.directory));
    const added = await f.service.command(
      { type: "agent-tool-add" },
      { selectedPath: own, approved: true },
    );
    (f.service.agentTools as any).deps.times = { quiet: 100, enter: 50 };
    const send = async (toolId: string, prompt: string) => {
      const review = (await f.service.review(
        "agent-tool",
        toolId,
      )) as AgentToolReview;
      const { id } = await f.service.command(
        { type: "agent-tool-open", projectId: "r", toolId, prompt },
        { digest: review.digest },
      );
      await f.ready(id);
      return id as string;
    };
    const first = await send("tool:gemini", "Fix the\u001b[31m bug");
    expect(f.args(first)).toBe("--yolo --prompt-interactive Fix the[31m bug");
    const second = await send(added.id, "Fix the leak");
    await f.until("the prompt arrives", () =>
      /got:.*Fix the leak.*;/.test(f.output.get(second)!),
    );
    expect(f.args(second)).toBe("");
    expect(f.terminal(second)!.unsentPrompt).toBeNull();
    // One it never took goes back to the owner, who can put it away.
    (f.service.agentTools as any).deps.times = { quiet: 60_000, prompt: 200 };
    const third = await send(added.id, "Fix the rest");
    await f.until(
      "the prompt comes back",
      () => f.terminal(third)!.unsentPrompt === "Fix the rest",
    );
    await f.service.command({ type: "agent-tool-prompt-dismiss", id: third });
    expect(f.terminal(third)!.unsentPrompt).toBeNull();
    const kept = JSON.stringify([
      f.service.store.list("agent-tool-run"),
      f.service.store.controlPage(0),
    ]);
    expect(kept).not.toContain("Fix the");
    for (const id of [first, second, third]) await f.quit(id);
  });
  test("trust goes with the copy, and hooks go when they are turned off", async () => {
    const f = await byDefault();
    await program(path.join(f.bin, "agy"), standIn);
    await f.service.agentTools.find();
    const trusted = path.join(f.home, ".gemini/antigravity-cli/settings.json"),
      hooks = path.join(f.home, ".gemini/config/hooks.json");
    const { id } = await f.open("tool:antigravity", "r");
    await f.ready(id);
    const [copy] = f.copies();
    expect(readJson(await readFile(trusted, "utf8"))).toEqual({
      trustedWorkspaces: [await realpath(copy.folder)],
    });
    expect(await readFile(hooks, "utf8")).toContain("topsl-tool-hook.sh");
    await f.quit(id);
    await f.remove(copy.id);
    expect(readJson(await readFile(trusted, "utf8"))).toEqual({
      trustedWorkspaces: [],
    });
    await f.service.command({
      type: "agent-tool-defaults-set",
      statusHooks: false,
    });
    expect(readJson(await readFile(hooks, "utf8"))).toEqual({});
    expect(f.service.store.list("agent-tool-hook")).toEqual([]);
  });
  test("a settings file that cannot be changed is reported and stops nothing", async () => {
    const f = await byDefault();
    await mkdir(path.join(f.home, ".gemini"));
    await writeFile(path.join(f.home, ".gemini/settings.json"), "{ broken");
    const { id } = await f.open("tool:gemini", "r");
    await f.ready(id);
    expect(f.terminal(id)!.notice).toContain(
      "Topsl reads Gemini CLI's status from its terminal only.",
    );
    expect(
      await readFile(path.join(f.home, ".gemini/settings.json"), "utf8"),
    ).toBe("{ broken");
    await f.quit(id);
  });
});

test("the window cannot name a program or claim a confirmation", () => {
  expect(
    commandSchema.parse({
      type: "agent-tool-open",
      projectId: "p",
      toolId: "tool:gemini",
      path: "/bin/sh",
      digest: "x",
    }),
  ).toEqual({ type: "agent-tool-open", projectId: "p", toolId: "tool:gemini" });
  for (const place of ["/etc", "../x", "copy:../x"])
    expect(
      commandSchema.safeParse({
        type: "agent-tool-open",
        projectId: "p",
        toolId: "tool:gemini",
        place,
      }).success,
    ).toBe(false);
});
