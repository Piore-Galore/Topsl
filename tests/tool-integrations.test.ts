import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parse as parseToml } from "smol-toml";
import { parse as parseYaml } from "yaml";
import { afterEach, describe, expect, test } from "vitest";
import {
  addToolHooks,
  removeToolHooks,
  toolHookEnvironment,
  toolHookFiles,
  type ToolHookHome,
} from "../packages/applications/tool-integrations";
import { toolEventsVariable } from "../packages/applications/tool-plugins";
import { readJson } from "../packages/applications/tool-settings";
import {
  toolHookMeaning,
  toolsWithHooks,
} from "../packages/domain/tool-hook-events";
import { parseToolEvent } from "../packages/runtime/tool-inbox";

const posix = describe.skipIf(process.platform === "win32");
const folders: string[] = [];
afterEach(async () => {
  for (const folder of folders.splice(0))
    await rm(folder, { recursive: true, force: true });
});
async function prepare() {
  const root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), "topsl-test-hooks-")),
  );
  folders.push(root);
  const home = path.join(root, "home"),
    events = path.join(root, "events");
  await mkdir(home);
  await mkdir(events);
  // What a profile's folder can look like, quotes included.
  const where: ToolHookHome = {
    home,
    env: {},
    data: path.join(root, "Application Support", "it's Topsl"),
  };
  const text = (...names: string[]) =>
    readFile(path.join(home, ...names), "utf8");
  const put = async (name: string, content: string) => {
    await mkdir(path.dirname(path.join(home, name)), { recursive: true });
    await writeFile(path.join(home, name), content);
  };
  /** Reads and removes what arrived, as the inbox would. */
  const received = async () => {
    const names = (await readdir(events)).sort();
    const list = [];
    for (const name of names) {
      expect(name).toMatch(/\.event$/);
      list.push(
        parseToolEvent(await readFile(path.join(events, name), "utf8"))!,
      );
      await rm(path.join(events, name));
    }
    return list;
  };
  /** Runs a hook command the way a tool does. */
  const run = (command: string, payload: unknown, inside = true) =>
    spawnSync("/bin/sh", ["-c", command], {
      input: JSON.stringify(payload),
      encoding: "utf8",
      env: {
        PATH: "/usr/bin:/bin",
        JCODE_HOOK_PAYLOAD: JSON.stringify(payload),
        ...(inside ? { [toolEventsVariable]: events } : {}),
      },
    });
  return { where, events, text, put, received, run };
}
/** Every command in a settings file, with the event it is for. */
function commands(value: any, event = ""): Array<[string, string]> {
  if (Array.isArray(value))
    return value.flatMap((each) =>
      commands(each, each?.trigger ?? each?.event ?? event),
    );
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, each]) =>
    typeof each === "string"
      ? ["command", "bash"].includes(key)
        ? ([[event, each]] as Array<[string, string]>)
        : []
      : commands(
          each,
          ["hooks", "events", "action", "topsl-status"].includes(key)
            ? event
            : Array.isArray(value)
              ? event
              : key,
        ),
  );
}
/** Tools that run a command, and the file that names it. */
const commandTools: Record<string, string> = {
  antigravity: ".gemini/config/hooks.json",
  codebuddy: ".codebuddy/settings.json",
  "command-code": ".commandcode/settings.json",
  copilot: ".copilot/hooks/topsl.json",
  cursor: ".cursor/hooks.json",
  devin: ".config/devin/config.json",
  droid: ".factory/settings.json",
  gemini: ".gemini/settings.json",
  grok: ".grok/hooks/topsl.json",
  kiro: ".kiro/hooks/topsl.json",
  openclaude: ".openclaude/settings.json",
  qoder: ".qoder/settings.json",
  "qoder-cn": ".qoder-cn/settings.json",
  "qwen-code": ".qwen/settings.json",
  zcode: ".zcode/cli/config.json",
};
const plugins = [
  "amp",
  "hermes",
  "mimo-code",
  "omp",
  "opencode",
  "opencode2",
  "pi",
  "prime-agent",
];
const others = ["dsh", "jcode", "kimi", "muse"];

posix("hooks in the tools' own settings", () => {
  test("every tool with events has a place for its hook", () => {
    expect([...toolsWithHooks].sort()).toEqual(
      [...Object.keys(commandTools), ...plugins, ...others].sort(),
    );
  });
  test.each(Object.entries(commandTools))(
    "%s runs what was installed, and Topsl understands it",
    async (id, name) => {
      const { where, text, received, run } = await prepare(),
        file = path.join(where.home, name);
      expect(await toolHookFiles(id, where)).toEqual([file]);
      await addToolHooks(id, where);
      const installed = commands(readJson(await text(name)));
      expect(installed.length).toBeGreaterThan(2);
      const seen = new Set<string | null>();
      for (const [event, command] of installed) {
        const payload = { session_id: "s-1", conversation_id: "s-1" };
        const ran = run(command, payload);
        expect(ran, command).toMatchObject({ status: 0, stderr: "" });
        if (ran.stdout) JSON.parse(ran.stdout);
        const [arrived, ...more] = await received();
        expect(more).toEqual([]);
        expect(arrived).toEqual({ toolId: id, event, payload });
        const meaning = toolHookMeaning(id, event, payload);
        if (meaning?.activity) seen.add(meaning.activity);
        // Outside Topsl it gives the same answer and leaves nothing.
        const outside = run(command, payload, false);
        expect(outside).toMatchObject({ status: 0, stdout: ran.stdout });
        expect(await received()).toEqual([]);
      }
      expect([...seen]).toEqual(expect.arrayContaining(["working", "ready"]));
      // It still answers when Topsl's folder is gone.
      const [, first] = installed[0],
        answer = run(first, {}, false).stdout;
      await rm(where.data, { recursive: true });
      expect(run(first, {})).toMatchObject({
        status: 0,
        stdout: answer,
        stderr: "",
      });
    },
    30_000,
  );
  test("the owner's hooks, comments and order stay, and removing leaves the file as it was", async () => {
    const { where, text, put } = await prepare();
    const owner = `{
  // Mine
  "model": "x",
  "hooks": {
    "BeforeTool": [
      { "hooks": [{ "type": "command", "command": "mine.sh" }] } // keep
    ],
    "Other": "odd"
  },
  "theme": "dark"
}
`;
    await put(".gemini/settings.json", owner);
    await addToolHooks("gemini", where);
    const after = await text(".gemini/settings.json");
    const { hooks, ...rest } = readJson(after);
    expect(rest).toEqual({ model: "x", theme: "dark" });
    expect(hooks.BeforeTool).toHaveLength(2);
    expect(hooks.BeforeTool[0].hooks[0].command).toBe("mine.sh");
    expect(after).toContain("// Mine");
    expect(after).toContain("// keep");
    // Once more changes nothing; a moved profile replaces the entry.
    await addToolHooks("gemini", where);
    expect(await text(".gemini/settings.json")).toBe(after);
    await addToolHooks("gemini", { ...where, data: `${where.data} 2` });
    const moved = readJson(await text(".gemini/settings.json")).hooks;
    expect(moved.BeforeTool).toHaveLength(2);
    expect(moved.BeforeTool[1].hooks[0].command).toContain("Topsl 2/");
    await removeToolHooks("gemini", where);
    const left = await text(".gemini/settings.json");
    expect(readJson(left)).toEqual(readJson(owner));
    // The list with an entry of the owner's is exactly as it was.
    expect(left).toContain(
      '{ "hooks": [{ "type": "command", "command": "mine.sh" }] } // keep',
    );
  });
  test("a Droid event in hooks.json is added there, because it replaces the other file's", async () => {
    const { where, text, put } = await prepare();
    await put(
      ".factory/hooks.json",
      JSON.stringify({ Stop: [{ hooks: [{ command: "mine.sh" }] }] }),
    );
    await addToolHooks("droid", where);
    const apart = readJson(await text(".factory/hooks.json")),
      settings = readJson(await text(".factory/settings.json"));
    expect(Object.keys(apart)).toEqual(["Stop"]);
    expect(apart.Stop).toHaveLength(2);
    expect(settings.hooks.Stop).toBeUndefined();
    expect(settings.hooks.PreToolUse[0].matcher).toBe("*");
    await removeToolHooks("droid", where);
    expect(readJson(await text(".factory/hooks.json")).Stop).toHaveLength(1);
    expect(readJson(await text(".factory/settings.json"))).toEqual({
      hooks: {},
    });
  });
  test("Kimi and Jcode keep the rest of their TOML files byte for byte", async () => {
    const { where, text, put, received, run } = await prepare();
    const kimi =
      '# mine\nmodel = "k"\n\n[[hooks]]\nevent = "Stop"\ncommand = "mine.sh"';
    await put(".kimi-code/config.toml", kimi);
    await addToolHooks("kimi", where);
    const written = await text(".kimi-code/config.toml");
    expect(written.startsWith(`${kimi}\n`)).toBe(true);
    const list = parseToml(written).hooks as any[];
    expect(list[0]).toEqual({ event: "Stop", command: "mine.sh" });
    expect(list.find((hook) => hook.matcher)).toMatchObject({
      event: "SessionStart",
      matcher: "^resume$",
    });
    expect(run(list.at(-1).command, { session_id: "s" }).status).toBe(0);
    expect(await received()).toEqual([
      { toolId: "kimi", event: "Interrupt", payload: { session_id: "s" } },
    ]);
    await addToolHooks("kimi", where);
    expect(await text(".kimi-code/config.toml")).toBe(written);
    await removeToolHooks("kimi", where);
    expect(await text(".kimi-code/config.toml")).toBe(`${kimi}\n`);

    const jcode =
      '[hooks]\nturn_end = "mine.sh"\npre_tool_timeout_ms = 5\n\n[ui]\nx = 1\n';
    await put(".jcode/config.toml", jcode);
    await addToolHooks("jcode", where);
    const both = parseToml(await text(".jcode/config.toml")) as any;
    expect(both.ui).toEqual({ x: 1 });
    expect(both.hooks.turn_end).toBe("mine.sh");
    expect(run(both.hooks.pre_tool, { tool_name: "bash" }).stderr).toBe("");
    expect(await received()).toEqual([
      { toolId: "jcode", event: "pre_tool", payload: { tool_name: "bash" } },
    ]);
    await removeToolHooks("jcode", where);
    expect(await text(".jcode/config.toml")).toBe(jcode);
    await rm(path.join(where.home, ".jcode/config.toml"));
    await addToolHooks("jcode", where);
    expect(
      Object.keys((parseToml(await text(".jcode/config.toml")) as any).hooks),
    ).toHaveLength(6);
  });
  test("Muse and DeepSeek Harness read their hooks from Topsl's folder", async () => {
    const { where, text, put } = await prepare();
    await addToolHooks("muse", where);
    const muse = readJson(await text(".config/muse/settings.json"));
    expect(muse).toMatchObject({
      schema_version: 1,
      managed_hooks_env_vars: [toolEventsVariable],
    });
    expect(
      commands(readJson(await readFile(muse.managed_hooks_path, "utf8"))),
    ).toHaveLength(10);
    await removeToolHooks("muse", where);
    expect(readJson(await text(".config/muse/settings.json"))).toEqual({
      schema_version: 1,
    });
    expect(existsSync(muse.managed_hooks_path)).toBe(false);

    await expect(addToolHooks("dsh", where)).rejects.toThrow("package");
    expect(existsSync(path.join(where.home, ".dsh/cordis.patch.yml"))).toBe(
      false,
    );
    await put(
      ".dsh/profiles/a/node_modules/@deepseek-ai/dsh-hooks-claude-code/package.json",
      "{}",
    );
    const patch = "# mine\n- insert:\n    - id: other\n      name: x\n";
    await put(".dsh/cordis.patch.yml", patch);
    await addToolHooks("dsh", where);
    const rows = parseYaml(await text(".dsh/cordis.patch.yml"));
    expect(rows).toHaveLength(2);
    expect(existsSync(rows[1].insert[0].config.configPath)).toBe(true);
    await removeToolHooks("dsh", where);
    expect(await text(".dsh/cordis.patch.yml")).toBe(patch);
  });
  test("what a file does not allow is refused with the reason, and the file stays", async () => {
    const { where, text, put } = await prepare();
    const cases: Array<[string, string, string, string]> = [
      ["gemini", ".gemini/settings.json", '{"hooks": ', "JSON"],
      ["gemini", ".gemini/settings.json", '{"hooks": []}', "expects"],
      ["qoder", ".qoder/settings.json", '{"hooks":{"Stop":1}}', "expects"],
      [
        "zcode",
        ".zcode/cli/config.json",
        '{"hooks":{"enabled":false}}',
        "turned off",
      ],
      [
        "zcode",
        ".zcode/cli/config.json",
        '{"hooks":{"events":{"Stop":[{"hooks":[{"command":"mine.sh"}]}]}}}',
        "turned off",
      ],
      [
        "muse",
        ".config/muse/settings.json",
        '{"managed_hooks_path":"/other"}',
        "already",
      ],
      ["kimi", ".kimi-code/config.toml", 'hooks = ["x"]\n', "config.toml"],
      ["copilot", ".copilot/hooks/topsl.json", "{}", "not Topsl's"],
      ["amp", ".config/amp/plugins/topsl-status.ts", "// mine", "not Topsl's"],
      ["hermes", ".hermes/config.yaml", "plugins: [\n", "YAML"],
      ["hermes", ".hermes/config.yaml", "plugins:\n  enabled: x\n", "expects"],
    ];
    for (const [id, name, content, reason] of cases) {
      await put(name, content);
      await expect(addToolHooks(id, where), name).rejects.toThrow(reason);
      expect(await text(name)).toBe(content);
      // Removing never touches what is not Topsl's either.
      await removeToolHooks(id, where).catch(() => {});
      expect(await text(name)).toBe(content);
    }
  });
});

posix("status plugins", () => {
  /** Loads a plugin in a program of its own, as the tool would. */
  const load = (
    file: string,
    env: Record<string, string>,
    use: string,
  ): string => {
    const ran = spawnSync(
      process.execPath,
      [
        "--no-warnings",
        "--input-type=module",
        "-e",
        `const { default: plugin } = await import(${JSON.stringify(pathToFileURL(file).href)});
const on = {}, host = { on: (name, act) => (on[name] = act) };
${use}`,
      ],
      {
        encoding: "utf8",
        timeout: 60_000,
        // The suite runs in Electron, which would open as an application.
        env: { PATH: process.env.PATH!, ELECTRON_RUN_AS_NODE: "1", ...env },
      },
    );
    expect(ran.stderr).toBe("");
    return ran.stdout;
  };
  test("Pi, OMP and Prime Agent say what they do and which session it is", async () => {
    const { where, events, received } = await prepare();
    for (const id of ["pi", "omp", "prime-agent"]) {
      await addToolHooks(id, where);
      const [file] = await toolHookFiles(id, where);
      const use = `plugin(host);
const ctx = { sessionManager: { getSessionId: () => "s-1", getSessionFile: () => "/s/1.jsonl" } };
for (const [name, act] of Object.entries(on)) act({ toolName: "bash" }, ctx);
console.log(Object.keys(on).length);`;
      expect(Number(load(file, {}, use))).toBe(0);
      load(file, { [toolEventsVariable]: events }, use);
      const arrived = await received();
      const meanings = arrived.map(({ toolId, event, payload }) =>
        toolHookMeaning(toolId, event, payload),
      );
      expect(new Set(meanings.map((each) => each?.activity))).toEqual(
        new Set(["working", "waiting", "ready"]),
      );
      expect(meanings[0]?.session).toEqual({ id: "s-1", file: "/s/1.jsonl" });
    }
  });
  test("Amp's tools are always allowed to go on", async () => {
    const { where, events, received } = await prepare();
    await addToolHooks("amp", where);
    const [file] = await toolHookFiles("amp", where);
    const out = load(
      file,
      { [toolEventsVariable]: events },
      `plugin(host);
on["agent.start"]({});
console.log(JSON.stringify(on["tool.call"]({ tool: "Bash" })));
on["agent.end"]({ status: "error" });`,
    );
    expect(JSON.parse(out)).toEqual({ action: "allow" });
    expect(
      (await received()).map(({ toolId, event, payload }) =>
        toolHookMeaning(toolId, event, payload),
      ),
    ).toMatchObject([
      { activity: "working" },
      { activity: "working", message: "Bash" },
      { activity: "ready", failed: true },
    ]);
  });
  test("OpenCode's sessions speak, their helpers only when they ask", async () => {
    const { where, events, received } = await prepare();
    for (const id of ["opencode", "opencode2", "mimo-code"])
      await addToolHooks(id, where);
    const [file] = await toolHookFiles("opencode", where),
      [second] = await toolHookFiles("opencode2", where);
    expect(path.dirname(file)).toBe(path.dirname(second));
    const use = `const hooks = await plugin.server();
const tell = (type, properties) => hooks.event?.({ event: { type, properties } });
await tell("session.created", { info: { id: "root" } });
await tell("session.created", { info: { id: "child", parentID: "root" } });
await tell("session.status", { sessionID: "root", status: { type: "busy" } });
await tell("session.status", { sessionID: "child", status: { type: "idle" } });
await tell("message.part.updated", { sessionID: "root", part: {} });
await tell("permission.asked", { sessionID: "child", permission: "bash" });
await tell("permission.replied", { sessionID: "child" });
await tell("session.error", { sessionID: "root", error: { name: "MessageAbortedError" } });
await tell("session.idle", { sessionID: "root" });
await hooks.event?.({});`;
    const env = toolHookEnvironment("opencode", where, events);
    load(second, env, use);
    expect(await received()).toEqual([]);
    load(file, env, use);
    expect(
      (await received()).map(({ toolId, event, payload }) => {
        const said = toolHookMeaning(toolId, event, payload)!;
        return [said.activity, said.session?.id, said.message, said.failed];
      }),
    ).toEqual([
      ["working", "root", null, false],
      ["waiting", undefined, "bash", false],
      ["working", undefined, null, false],
      ["ready", "root", null, false],
      ["ready", "root", null, false],
    ]);
    // OpenCode 2 sends the same through a subscription.
    load(
      second,
      toolHookEnvironment("opencode2", where, events),
      `const stop = await plugin.setup({ event: { async *subscribe() {
  yield { type: "session.execution.started", data: { sessionID: "r" } };
  yield { type: "form.created", data: { form: { sessionID: "r" } } };
  yield { type: "form.replied", data: { sessionID: "r" } };
  yield { type: "session.execution.succeeded", data: { sessionID: "r" } };
} } });
await new Promise((done) => setTimeout(done, 50));
stop();`,
    );
    expect(
      (await received()).map(
        ({ toolId, event, payload }) =>
          toolHookMeaning(toolId, event, payload)?.activity,
      ),
    ).toEqual(["working", "waiting", "working", "ready"]);
    // MiMo Code gets a settings folder of Topsl's, so its own stays untouched.
    const extra = toolHookEnvironment("mimo-code", where, events);
    expect(
      await readdir(path.join(extra.MIMOCODE_CONFIG_DIR, "plugins")),
    ).toEqual(["topsl-status.js"]);
    expect(await toolHookFiles("mimo-code", where)).toEqual([]);
    where.env.MIMOCODE_CONFIG_DIR = "/mine";
    expect(
      toolHookEnvironment("mimo-code", where, events).MIMOCODE_CONFIG_DIR,
    ).toBeUndefined();
  });
  test("Hermes gets a plugin in each profile, and its settings keep their style", async () => {
    const { where, events, text, put, received } = await prepare();
    const config =
      "# mine\nmodel: x\nplugins:\n  enabled:\n  - other # keep\nterminal:\n  cwd: .\n";
    await put(".hermes/config.yaml", config);
    await put(
      ".hermes/profiles/work/config.yaml",
      "plugins:\n  disabled:\n    - topsl-status\n",
    );
    await addToolHooks("hermes", where);
    const after = await text(".hermes/config.yaml");
    expect(after).toBe(
      `# mine\nmodel: x\nplugins:\n  enabled:\n  - other # keep\n  - topsl-status\nterminal:\n  cwd: .\n  client_env_passthrough:\n  - ${toolEventsVariable}\n`,
    );
    // Whoever disabled the plugin in a profile meant it.
    expect(await text(".hermes/profiles/work/config.yaml")).toBe(
      "plugins:\n  disabled:\n    - topsl-status\n",
    );
    const plugin = path.join(where.home, ".hermes/plugins/topsl-status");
    expect((await stat(path.join(plugin, "plugin.yaml"))).mode & 0o777).toBe(
      0o600,
    );
    expect(
      parseYaml(await readFile(path.join(plugin, "plugin.yaml"), "utf8")),
    ).toMatchObject({ name: "topsl-status", kind: "standalone" });
    const ran = spawnSync(
      "/usr/bin/env",
      [
        "python3",
        "-I",
        "-c",
        `import importlib.util, sys
spec = importlib.util.spec_from_file_location("p", sys.argv[1]); p = importlib.util.module_from_spec(spec); spec.loader.exec_module(p)
hooks = {}
class Ctx:
    def register_hook(self, name, act): hooks[name] = act
p.register(Ctx())
hooks["on_session_start"](session_id="s-1", platform="cli", model=object())
hooks["pre_tool_call"](session_id="s-1", tool_name="bash", args={"x": 1})
hooks["pre_approval_request"](surface="cli", command="rm")
hooks["pre_tool_call"](session_id="s-2", platform="subagent", tool_name="x")
hooks["post_llm_call"](session_id="s-1")
print(len(hooks))`,
        path.join(plugin, "__init__.py"),
      ],
      {
        encoding: "utf8",
        env: { PATH: process.env.PATH!, [toolEventsVariable]: events },
      },
    );
    expect(ran).toMatchObject({ status: 0, stderr: "", stdout: "9\n" });
    expect(
      (await received()).map(({ toolId, event, payload }) => {
        const said = toolHookMeaning(toolId, event, payload);
        return said && [said.activity, said.session?.id];
      }),
    ).toEqual([
      ["ready", "s-1"],
      ["working", "s-1"],
      ["waiting", undefined],
      null,
      ["ready", "s-1"],
    ]);
    await removeToolHooks("hermes", where);
    expect(await text(".hermes/config.yaml")).toBe(
      config + "  client_env_passthrough: []\n",
    );
    expect(await readdir(plugin)).not.toContain("plugin.yaml");
  });
});

describe("what events mean", () => {
  const say = (id: string, event: string, payload = {}) =>
    toolHookMeaning(id, event, payload)?.activity ?? null;
  test("tools that only copied the names are not misread", () => {
    expect(say("qoder", "PermissionRequest")).toBe("waiting");
    // CodeBuddy and Muse announce checks that ask nobody.
    expect(say("codebuddy", "PermissionRequest")).toBeNull();
    expect(say("muse", "PermissionRequest")).toBeNull();
    const asks = { notification_type: "permission_prompt" };
    expect(say("codebuddy", "Notification", asks)).toBe("waiting");
    expect(say("muse", "Notification", asks)).toBe("waiting");
    expect(say("copilot", "PermissionRequest", { toolName: "bash" })).toBe(
      "working",
    );
    expect(
      say("grok", "Notification", { message: "Tool permission requested" }),
    ).toBeNull();
    expect(
      say("grok", "Notification", { message: "Needs your approval" }),
    ).toBe("waiting");
    expect(say("antigravity", "Stop", { fullyIdle: false })).toBe("working");
    expect(say("droid", "PreToolUse", { riskLevel: "high" })).toBe("waiting");
  });
  test("questions wait, errors show, and helpers of the tool stay silent", () => {
    expect(
      say("qwen-code", "PreToolUse", { tool_name: "AskUserQuestion" }),
    ).toBe("waiting");
    expect(toolHookMeaning("qoder", "StopFailure", {})).toMatchObject({
      activity: "ready",
      failed: true,
    });
    expect(
      toolHookMeaning("cursor", "stop", { status: "aborted" })?.failed,
    ).toBe(false);
    expect(say("qoder", "Stop", { agent_id: "a" })).toBeNull();
    expect(say("copilot", "Stop", { parentAgentId: "a" })).toBeNull();
    expect(toolHookMeaning("unknown", "Stop", {})).toBeNull();
  });
  test("a session id that could be read as an option is dropped", () => {
    expect(
      toolHookMeaning("gemini", "AfterAgent", { session_id: "--yolo" })
        ?.session,
    ).toBeNull();
    expect(
      toolHookMeaning("gemini", "AfterAgent", { session_id: "a-b" })?.session,
    ).toEqual({ id: "a-b" });
  });
});
