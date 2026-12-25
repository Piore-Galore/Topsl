import { execFile } from "node:child_process";
import path from "node:path";
import {
  LimitProblem,
  readToolLimits,
  type LimitSource,
} from "../applications/tool-limits";
import { runnable } from "../applications/agent-tools";
import { toolCommand } from "../applications/tool-launch";
import type { ToolHome } from "../applications/tool-settings";
import type { AgentTool, AgentToolDefaults } from "../domain/agent-tools";
import { now } from "../domain/invariants";
import { toolsWithLimits, type AgentToolLimits } from "../domain/tool-limits";
import { nativeEnvironment } from "../platform/system";

/** How often limits are read again while the owner wants them up to date. */
export const toolLimitsEvery = 15 * 60_000;

/** Runs a program without a terminal. It never rejects: a failure is an exit code. */
export const runTool =
  (
    folders: () => Promise<string[]>,
    /** Ends the program too, such as one that waits for the owner's answer. */
    signal?: AbortSignal,
  ): LimitSource["run"] =>
  async (file, args, { timeout, env, input }) => {
    const base = nativeEnvironment(),
      search = [
        path.dirname(file),
        ...base.PATH.split(path.delimiter),
        ...(await folders()),
      ];
    return new Promise((resolve) => {
      const [program, ...rest] = toolCommand({
        file,
        args,
        shell: null,
        folder: base.HOME,
      });
      const child = execFile(
        program,
        rest,
        {
          cwd: base.HOME ?? base.USERPROFILE,
          timeout,
          signal,
          maxBuffer: 512 * 1024,
          windowsHide: true,
          env: {
            ...base,
            ...env,
            PATH: [...new Set(search)].join(path.delimiter),
          },
          encoding: "utf8",
        },
        (error, stdout, stderr) =>
          resolve({
            code: error
              ? typeof error.code === "number"
                ? error.code
                : null
              : 0,
            stdout,
            stderr,
          }),
      );
      child.stdin?.on("error", () => {});
      child.stdin?.end(input);
    });
  };

/** One variable as the owner's zsh or bash sets it, for a key that Topsl was not started with. */
async function shellVariable(
  shell: string,
  name: string,
  run: LimitSource["run"],
): Promise<string | null> {
  const mark = "topsl-value:";
  const { stdout } = await run(
    shell,
    // The shell's own files can print something of their own first.
    ["-l", "-i", "-c", `printf '\\n${mark}%s\\n' "$${name}"`],
    { timeout: 10_000 },
  );
  return (
    stdout
      .split("\n")
      .findLast((line) => line.startsWith(mark))
      ?.slice(mark.length) || null
  );
}

/**
 * The plan limits of the listed agent tools. They are kept in memory only and
 * read when the owner asks, or every 15 minutes if the owner wants that.
 */
export class ToolLimits {
  private known = new Map<string, AgentToolLimits>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private reading: Promise<unknown> = Promise.resolve();
  private waiting = false;
  private ending = new AbortController();
  private get closed(): boolean {
    return this.ending.signal.aborted;
  }
  constructor(
    private deps: {
      home: ToolHome;
      tools: () => AgentTool[];
      defaults: () => AgentToolDefaults;
      folders: () => Promise<string[]>;
      /** A login shell that may be asked for an API key; null if none. */
      shell: () => string | null;
      changed: () => void;
      /** Whether the system's keychain may be used at all. */
      keychain: boolean;
      fetch?: typeof fetch;
      run?: LimitSource["run"];
    },
  ) {}
  /** The tools to read, one of each kind. */
  private wanted(): Map<string, AgentTool> {
    const { geminiLimits } = this.deps.defaults(),
      tools = new Map<string, AgentTool>();
    for (const tool of this.deps.tools())
      if (
        tool.catalogId &&
        toolsWithLimits.includes(tool.catalogId) &&
        (tool.catalogId !== "gemini" || geminiLimits) &&
        !tools.has(tool.catalogId)
      )
        tools.set(tool.catalogId, tool);
    return tools;
  }
  state(): AgentToolLimits[] {
    if (!this.known.size) return [];
    const wanted = this.wanted();
    return [...this.known.values()]
      .filter(({ catalogId }) => wanted.has(catalogId))
      .sort((a, b) => a.name.localeCompare(b.name, "en"));
  }
  /** Follows the owner's choice: reads now and then again, or stops. */
  follow(): void {
    if (this.closed) return;
    if (!this.deps.defaults().planLimits) {
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
      return;
    }
    if (this.timer) return;
    this.timer = setInterval(() => void this.read(false), toolLimitsEvery);
    this.timer.unref?.();
    void this.read(false);
  }
  /** Reads every tool's limits, one reading at a time. */
  async read(asked: boolean): Promise<AgentToolLimits[]> {
    // One more on its own is enough; the owner's own request always runs.
    if (!asked && this.waiting) return this.state();
    this.waiting = true;
    const next = this.reading.then(async () => {
      this.waiting = false;
      if (!this.closed) await this.once(asked);
    });
    this.reading = next.catch(() => {});
    await next;
    return this.state();
  }
  private async once(asked: boolean): Promise<void> {
    const { home, folders, shell } = this.deps,
      run = this.deps.run ?? runTool(folders, this.ending.signal);
    await Promise.all(
      [...this.wanted()].map(async ([catalogId, tool]) => {
        const before = this.known.get(catalogId);
        let next: AgentToolLimits;
        try {
          next = {
            catalogId,
            name: tool.name,
            ...(await readToolLimits({
              tool,
              where: home,
              asked: asked && this.deps.keychain,
              fetch: this.deps.fetch ?? fetch,
              run,
              key: async (name) => {
                const set = home.env[name],
                  owner = shell();
                return (
                  set || (owner ? await shellVariable(owner, name, run) : null)
                );
              },
              find: async (command) => {
                const names =
                  process.platform === "win32"
                    ? [`${command}.exe`, `${command}.cmd`]
                    : [command];
                for (const folder of await folders())
                  for (const name of names)
                    if (await runnable(path.join(folder, name)))
                      return path.join(folder, name);
                return null;
              },
            })),
            problem: null,
            readAt: now(),
          };
        } catch (error) {
          next = {
            plan: null,
            windows: [],
            balance: null,
            readAt: null,
            ...before,
            catalogId,
            name: tool.name,
            problem:
              error instanceof LimitProblem
                ? error.message
                : "Topsl could not read it.",
          };
        }
        if (this.closed) return;
        this.known.set(catalogId, next);
        this.deps.changed();
      }),
    );
  }
  close(): void {
    this.ending.abort();
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
