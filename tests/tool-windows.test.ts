/**
 * What Topsl prepares for other agent tools on Windows, checked as text on any
 * system. Nothing here shows that Windows or a tool accepts it.
 */
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parse as parseToml } from "smol-toml";
import { afterEach, describe, expect, test } from "vitest";
import {
  addToolHooks,
  removeToolHooks,
  toolHookEnvironment,
  toolHookFiles,
  type ToolHookHome,
} from "../packages/applications/tool-integrations";
import {
  registryFolders,
  toolCommand,
  windowsEnvironment,
  windowsShell,
} from "../packages/applications/tool-launch";
import {
  toolEventsVariable,
  toolHookVariable,
  toolReaderVariable,
  windowsHookScript,
  writeToolHook,
} from "../packages/applications/tool-plugins";
import { toolFolder } from "../packages/applications/tool-settings";
import { toolsWithHooks } from "../packages/domain/tool-hook-events";
import { parseToolEvent } from "../packages/runtime/tool-inbox";

const folders: string[] = [];
afterEach(async () => {
  for (const folder of folders.splice(0))
    await rm(folder, { recursive: true, force: true });
});
async function prepare() {
  const root = await mkdtemp(path.join(os.tmpdir(), "topsl-test-windows-"));
  folders.push(root);
  const home = path.join(root, "home");
  await mkdir(home);
  // A user name that a command line would have to quote and encode.
  const where: ToolHookHome = {
    home,
    env: {},
    platform: "win32",
    data: path.join(root, "José & Ana (work)", "tool-hooks"),
  };
  return { root, home, where };
}
const cmd = "C:\\Windows\\System32\\cmd.exe";
const decoded = (command: string[]) =>
  Buffer.from(command.at(-1)!, "base64").toString("utf16le");

describe("starting a tool on Windows", () => {
  test("PowerShell reads the owner's profile, then runs the program in the folder", () => {
    const command = toolCommand(
      {
        file: "C:\\Users\\O'Neil\\npm\\gemini.cmd",
        args: ["--yolo", "a $x `b"],
        env: { MODE: "it's" },
        shell: "C:\\pwsh.exe",
        folder: "C:\\work\\it’s",
      },
      "win32",
    );
    expect(command.slice(0, 3)).toEqual([
      "C:\\pwsh.exe",
      "-NoLogo",
      "-EncodedCommand",
    ]);
    expect(command).not.toContain("-NoProfile");
    expect(decoded(command)).toBe(
      "Set-Location -LiteralPath 'C:\\work\\it’’s'; $env:MODE = 'it''s'; & 'C:\\Users\\O''Neil\\npm\\gemini.cmd' '--yolo' 'a $x `b'; exit $LASTEXITCODE",
    );
  });
  test("a command file without the shell goes through the command interpreter", () => {
    const start = (file: string, ...args: string[]) =>
      toolCommand({ file, args, shell: null, folder: "C:\\work" }, "win32");
    expect(start("C:\\a b\\agy.exe", "x&y")).toEqual([
      "C:\\a b\\agy.exe",
      "x&y",
    ]);
    expect(start("C:\\a b\\agy.cmd", "usage")).toEqual([
      expect.stringMatching(/\\System32\\cmd\.exe$/),
      "/d",
      "/c",
      "@",
      "C:\\a b\\agy.cmd",
      "usage",
    ]);
    for (const risky of ["a&b", "%PATH%", 'say "hi"', "a|b", "a\nb"])
      expect(() => start("C:\\agy.cmd", risky)).toThrow(/cannot start/);
  });
  test("other systems start tools as before", () => {
    const tool = { file: "/bin/tool", args: ["-a"], folder: "/work" };
    expect(toolCommand({ ...tool, shell: null }, "darwin")).toEqual([
      "/bin/tool",
      "-a",
    ]);
    expect(
      toolCommand({ ...tool, shell: "/bin/zsh", env: { A: "1" } }, "linux"),
    ).toEqual([
      "/bin/zsh",
      "-l",
      "-i",
      "-c",
      'builtin cd -- "$0" && exec "$@"',
      "/work",
      "/usr/bin/env",
      "A=1",
      "/bin/tool",
      "-a",
    ]);
  });
  test("PowerShell 7 comes before the one in Windows", () => {
    const env = { ProgramFiles: "C:\\Program Files", SystemRoot: "D:\\Win" };
    const seven = "C:\\Program Files\\PowerShell\\7\\pwsh.exe";
    expect(windowsShell(env, (file) => file === seven)).toBe(seven);
    expect(windowsShell(env, () => false)).toBe(
      "D:\\Win\\System32\\WindowsPowerShell\\v1.0\\powershell.exe",
    );
  });
  test("the owner's variables arrive, without the path twins and Topsl's own", () => {
    expect(
      windowsEnvironment({
        GEMINI_API_KEY: "k",
        Path: "a",
        PATH: "b",
        ELECTRON_RUN_AS_NODE: "1",
        TOPSL_TOOL_EVENTS: "x",
        NODE_OPTIONS: "y",
        EMPTY: undefined,
      }),
    ).toEqual({ GEMINI_API_KEY: "k" });
  });
  test("the registry's path gives the folders of tools installed since", () => {
    const printed = [
      "",
      "HKEY_CURRENT_USER\\Environment",
      '    Path    REG_EXPAND_SZ    %UserProfile%\\bin;"C:\\Program Files\\x";relative;%NONE%\\y;',
      "",
    ].join("\r\n");
    expect(registryFolders(printed, { USERPROFILE: "C:\\Users\\me" })).toEqual([
      "C:\\Users\\me\\bin",
      "C:\\Program Files\\x",
    ]);
    expect(registryFolders("ERROR: not found", {})).toEqual([]);
  });
});

describe("the status hook on Windows", () => {
  test("no tool's settings name a folder, and every hook comes out again", async () => {
    for (const id of toolsWithHooks) {
      const { home, where } = await prepare();
      if (id === "dsh")
        await mkdir(path.join(home, ".dsh"), { recursive: true });
      const files = await toolHookFiles(id, where);
      // MiMo Code loads its plugin from Topsl's own folder.
      expect(files.length > 0, id).toBe(id !== "mimo-code");
      if (id === "dsh") continue; // It first needs a package of its own.
      await addToolHooks(id, where);
      const text = async () =>
        Promise.all(
          files.map((file) => readFile(file, "utf8").catch(() => "")),
        );
      const first = await text();
      for (const content of first) {
        // Muse alone names a file, as a value that no command line reads.
        if (id !== "muse") expect(content, id).not.toContain("José");
        expect(content, id).not.toContain("/bin/sh");
        expect(content, id).not.toContain("topsl-tool-hook.sh");
      }
      await addToolHooks(id, where);
      expect(await text(), id).toEqual(first);
      await removeToolHooks(id, where);
      for (const content of await text())
        expect(content, id).not.toMatch(/TOPSL_TOOL|topsl-tool-hook/);
    }
  }, 60_000);

  test("each tool gets the form that its own shell reads", async () => {
    const { home, where } = await prepare();
    const saved = async (id: string, ...file: string[]) => {
      await addToolHooks(id, where);
      return readFile(path.join(home, ...file), "utf8");
    };
    const gemini = JSON.parse(
      await saved("gemini", ".gemini", "settings.json"),
    );
    expect(gemini.hooks.BeforeAgent[0].hooks[0].command).toBe(
      `${cmd} /d /v:off /c "if defined TOPSL_TOOL_HOOK (%TOPSL_TOOL_HOOK% gemini BeforeAgent ok 2>nul || echo {}) else (echo {})"`,
    );
    const qwen = JSON.parse(await saved("qwen-code", ".qwen", "settings.json"));
    expect(qwen.hooks.Stop[0].hooks[0]).toMatchObject({ shell: "powershell" });
    const buddy = JSON.parse(
      await saved("codebuddy", ".codebuddy", "settings.json"),
    );
    expect(buddy.hooks.Stop[0].hooks[0].command).toMatch(
      /^C:\/Windows\/System32\/cmd\.exe \/d\/v:off\/c "/,
    );
    expect(buddy.hooks.Stop[0].hooks[0]).not.toHaveProperty("shell");
    const cursor = JSON.parse(await saved("cursor", ".cursor", "hooks.json"));
    expect(cursor.hooks.beforeSubmitPrompt[0].command).toBe(
      'if defined TOPSL_TOOL_HOOK (%TOPSL_TOOL_HOOK% cursor beforeSubmitPrompt continue 2>nul || echo {"continue":true}) else (echo {"continue":true})',
    );
    const agy = JSON.parse(
      await saved("antigravity", ".gemini", "config", "hooks.json"),
    )["topsl-status"];
    expect(agy.Stop[0]).toEqual({
      type: "command",
      command: `${cmd} /d /v:off /c if defined TOPSL_TOOL_HOOK (%TOPSL_TOOL_HOOK% antigravity Stop decision once) else (echo {})`,
      timeout: 30,
    });
    // Any answer here would replace the tool's own review.
    expect(agy.PreToolUse[0].hooks[0].command).toMatch(/PreToolUse - once\)$/);
    const kimi = parseToml(await saved("kimi", ".kimi-code", "config.toml"));
    expect((kimi.hooks as any[])[1].command).toBe(
      "if defined TOPSL_TOOL_HOOK (%TOPSL_TOOL_HOOK% kimi UserPromptSubmit 2>nul || exit /b 0)",
    );
    const jcode = parseToml(await saved("jcode", ".jcode", "config.toml"));
    expect((jcode.hooks as any).turn_end).toBe(
      `'${cmd}' /d /v:off /c if defined TOPSL_TOOL_HOOK (%TOPSL_TOOL_HOOK% jcode turn_end - env)`,
    );
    const copilot = JSON.parse(
      await saved("copilot", ".copilot", "hooks", "topsl.json"),
    );
    expect(copilot.hooks.Stop[0]).toHaveProperty("powershell");
    expect(copilot.hooks.Stop[0]).not.toHaveProperty("bash");
    const muse = JSON.parse(
      await saved("muse", ".config", "muse", "settings.json"),
    );
    expect(muse.managed_hooks_env_vars).toEqual([
      toolEventsVariable,
      toolHookVariable,
      toolReaderVariable,
      "USERPROFILE",
    ]);
  });

  test("two tools keep their settings elsewhere", async () => {
    const { home, where } = await prepare();
    expect(toolFolder("devin", where)).toBe(
      path.join(home, "AppData/Roaming/devin"),
    );
    expect(toolFolder("hermes", where)).toBe(
      path.join(home, "AppData/Local/hermes"),
    );
    expect(toolFolder("devin", { ...where, platform: "linux" })).toBe(
      path.join(home, ".config/devin"),
    );
  });

  test("the script answers first, and stops outside Topsl before it reads", async () => {
    const lines = windowsHookScript.split("\r\n");
    expect(windowsHookScript).not.toMatch(/[^\r]\n/);
    expect(windowsHookScript).toMatch(/^[\x00-\x7f]*$/);
    const at = (part: string) => lines.findIndex((line) => line.includes(part));
    expect(lines[0]).toBe("@echo off");
    expect(at("echo {}")).toBeGreaterThan(0);
    expect(at("echo {}")).toBeLessThan(at("if not defined"));
    expect(at("if not defined")).toBeLessThan(at("%~dp0"));
    expect(lines.at(-2)).toBe("exit /b 0");
    const { where } = await prepare();
    const env = toolHookEnvironment("gemini", where, "/events");
    expect(env[toolHookVariable]).toBe(
      `"${path.join(where.data, "topsl-tool-hook.cmd")}"`,
    );
    expect(env[toolReaderVariable]).toBe(process.execPath);
    expect(
      toolHookEnvironment("gemini", { ...where, platform: "linux" }, "/e"),
    ).not.toHaveProperty(toolHookVariable);
  });

  /** Runs the reader as the script would, with Topsl's own program as Node. */
  async function read(
    args: string[],
    input: string,
    { close = true, env = {} }: { close?: boolean; env?: object } = {},
  ) {
    const { root, where } = await prepare();
    const events = path.join(root, "events");
    await mkdir(events);
    await writeToolHook(where.data, true);
    const began = Date.now();
    const child = spawn(
      process.execPath,
      [path.join(where.data, "topsl-tool-hook.cjs"), ...args],
      {
        env: {
          ...process.env,
          ELECTRON_RUN_AS_NODE: "1",
          [toolEventsVariable]: events,
          ...env,
        },
        stdio: ["pipe", "pipe", "pipe"],
      },
    );
    let printed = "";
    child.stdout.on("data", (data) => (printed += data));
    child.stdin.on("error", () => {});
    child.stdin.write(input);
    if (close) child.stdin.end();
    const code = await new Promise((resolve) => child.on("exit", resolve));
    const names = await readdir(events);
    expect(names).toEqual([expect.stringMatching(/\.event$/)]);
    expect(printed).toBe("");
    return {
      code,
      took: Date.now() - began,
      event: parseToolEvent(
        await readFile(path.join(events, names[0]), "utf8"),
      ),
    };
  }
  test("the reader leaves one event file", async () => {
    const payload = { session_id: "s1", message: 'naïve\n"x"' };
    expect(
      await read(["gemini", "BeforeAgent", ""], JSON.stringify(payload)),
    ).toMatchObject({
      code: 0,
      event: { toolId: "gemini", event: "BeforeAgent", payload },
    });
  });
  test("a tool that keeps the pipe open does not wait for the time limit", async () => {
    const { event, took } = await read(["grok", "Stop", "once"], '{"a":1}', {
      close: false,
    });
    expect(event?.payload).toEqual({ a: 1 });
    // Without the check for a complete answer it would take three seconds more.
    expect(took).toBeLessThan(20_000);
  });
  test("an unfinished message ends after three seconds, and still counts", async () => {
    const { event, took } = await read(["grok", "Stop", "once"], '{"a":', {
      close: false,
    });
    expect(event).toEqual({ toolId: "grok", event: "Stop", payload: {} });
    expect(took).toBeGreaterThanOrEqual(2_900);
  });
  test("Jcode's details arrive in a variable", async () => {
    const { event } = await read(["jcode", "turn_end", "env"], "", {
      env: { JCODE_HOOK_PAYLOAD: '{"b":2}' },
    });
    expect(event?.payload).toEqual({ b: 2 });
  });
});
