import { readdir, readFile, unlink } from "node:fs/promises";
import path from "node:path";
import { parse as parseToml } from "smol-toml";
import { isMap, isSeq, parseDocument, type Document } from "yaml";
import {
  ampPlugin,
  hermesPlugin,
  hermesPluginManifest,
  hermesPluginName,
  openCodePlugin,
  piPlugin,
  toolEventsVariable,
  toolHookFile,
  toolHookVariable,
  toolPluginMarker,
  toolReaderVariable,
  windowsAnswers,
  windowsHookFile,
  writeToolHook,
} from "./tool-plugins";
import { windowsCommand } from "./tool-launch";
import {
  editToolFile,
  onWindows,
  readJson,
  setJson,
  toolFolder,
  type ToolHome,
} from "./tool-settings";

/**
 * Adds Topsl's status hook to the other agent tools' own settings, and takes
 * it out again. The owner's own hooks and settings stay as they are. The
 * files, shapes and event names were taken from Orca on 22 December 2026 (MIT,
 * see THIRD_PARTY_NOTICES.md).
 */
export interface ToolHookHome extends ToolHome {
  /** Topsl's own folder for the hook and what only Topsl reads. */
  data: string;
}
interface Change {
  file: string;
  /** Returns the new text; null to leave the file. */
  edit: (text: string | null, on: boolean) => string | null;
  /** The whole file is Topsl's, so it goes away with the hook. */
  own?: boolean;
}
const quoted = (value: string) => `'${value.replaceAll("'", `'\\''`)}'`;
interface Call {
  answer?: string;
  mode?: "once" | "env";
}
/**
 * What reads a tool's hook command on Windows, as far as Orca's source says.
 * `any` is right for the command interpreter and for PowerShell, `bash` for
 * Git Bash and PowerShell, and `split` for a tool that cuts the text into
 * words itself.
 */
const windowsReaders: Record<string, "cmd" | "bash" | "split"> = {
  droid: "cmd",
  cursor: "cmd",
  kimi: "cmd",
  kiro: "cmd",
  codebuddy: "bash",
  grok: "bash",
  openclaude: "bash",
  antigravity: "split",
  jcode: "split",
};
/**
 * The command on Windows. It names the script only through a variable that
 * Topsl's terminals have: a folder's name could hold a space or an accent that
 * one of these readers would break. Without the variable it only answers.
 */
function windowsHook(
  id: string,
  event: string,
  { answer = "", mode }: Call,
): string {
  const word = Object.entries(windowsAnswers).find(
      ([, text]) => text === answer,
    )?.[0],
    call = [
      `%${toolHookVariable}%`,
      id,
      event,
      ...(word || mode ? [word ?? "-"] : []),
      ...(mode ? [mode] : []),
    ].join(" "),
    reader = windowsReaders[id] ?? "any",
    program = windowsCommand();
  // Inside other quotes, no answer can have quotes of its own.
  const outside = reader === "cmd" ? answer : answer && "{}";
  if (reader === "split")
    return `${id === "jcode" ? quoted(program) : program} /d /v:off /c if defined ${toolHookVariable} (${call})${outside ? ` else (echo ${outside})` : ""}`;
  const text = `if defined ${toolHookVariable} (${call} 2>nul || ${outside ? `echo ${outside}` : "exit /b 0"})${outside ? ` else (echo ${outside})` : ""}`;
  return reader === "cmd"
    ? text
    : reader === "bash"
      ? // Git Bash would turn a flag that stands alone into a folder.
        `${program.replaceAll("\\", "/")} /d/v:off/c "${text}"`
      : `${program} /d /v:off /c "${text}"`;
}
/** The command a tool runs. If Topsl's folder is gone, it only answers. */
function command(
  script: string,
  id: string,
  event: string,
  call: Call = {},
): string {
  if (script.endsWith(windowsHookFile)) return windowsHook(id, event, call);
  const { answer = "", mode } = call;
  const given = [id, event, ...(answer || mode ? [answer || "-"] : [])]
    .concat(mode ?? [])
    .map(quoted)
    .join(" ");
  const otherwise = [
    ...(answer ? [`printf '%s\\n' ${quoted(answer)}`] : []),
    ...(mode ? [] : ["cat >/dev/null 2>&1"]),
  ].join("; ");
  return `if [ -f ${quoted(script)} ]; then /bin/sh ${quoted(script)} ${given}; else ${otherwise || ":"}; fi`;
}
const words = (names: string) => names.split(" ");
const claudeEvents =
  "SessionStart UserPromptSubmit PreToolUse PostToolUse PostToolUseFailure PermissionRequest Stop StopFailure";

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
const isHook = (text: string) =>
  text.includes(toolHookFile) || text.includes(toolHookVariable);
/** An entry whose every command is Topsl's hook. */
function isTopsl(entry: any): boolean {
  const commands: unknown[] = Array.isArray(entry?.hooks)
    ? entry.hooks.map((hook: any) => hook?.command)
    : [entry?.command];
  return (
    commands.length > 0 &&
    commands.every((each) => typeof each === "string" && isHook(each))
  );
}
/** Puts one entry for each event into a map of lists, and removes Topsl's from any other. */
function syncHooks(
  text: string | null,
  at: string[],
  wanted: Record<string, unknown>,
): string | null {
  let known: any = readJson(text);
  for (const key of at) known = known?.[key];
  known ??= {};
  if (typeof known !== "object" || Array.isArray(known))
    throw new Error(`"${at.join(".")}" is not what Topsl expects.`);
  let next = text;
  for (const event of new Set([
    ...Object.keys(known),
    ...Object.keys(wanted),
  ])) {
    const list = known[event],
      entry = wanted[event];
    if (list !== undefined && !Array.isArray(list)) {
      if (entry)
        throw new Error(
          `"${[...at, event].join(".")}" is not what Topsl expects.`,
        );
      continue;
    }
    const mine = (list ?? []).flatMap((each: unknown, index: number) =>
      isTopsl(each) ? [index] : [],
    );
    if (entry && mine.length === 1 && same(list[mine[0]], entry)) continue;
    const others = (list?.length ?? 0) - mine.length;
    if (!entry && mine.length && !others) {
      next = setJson(next, [...at, event], undefined);
      continue;
    }
    for (const index of mine.reverse())
      next = setJson(next, [...at, event, index], undefined);
    if (entry)
      next = list
        ? setJson(next, [...at, event, others], entry, true)
        : setJson(next, [...at, event], [entry]);
  }
  return next === text ? null : next;
}

const start = (comment: string) => `# >>> Topsl status hook (${comment}) >>>`;
const tomlStart = start("managed by Topsl; do not edit");
const tomlEnd = "# <<< Topsl status hook <<<";
/** A text without Topsl's marked block. */
function withoutBlock(text: string): string {
  const from = text.indexOf(tomlStart),
    to = text.indexOf(tomlEnd, from);
  if (from < 0) return text;
  if (to < 0) throw new Error("Topsl's block in this file has lost its end.");
  return (
    text.slice(0, from) + text.slice(to + tomlEnd.length).replace(/^\r?\n/, "")
  );
}
const block = (lines: string[]) =>
  `${[tomlStart, ...lines, tomlEnd].join("\n")}\n`;
/** Topsl never leaves a file that the tool could no longer read. */
function checkedToml(text: string): string {
  parseToml(text);
  return text;
}
const endLine = (text: string) =>
  !text || text.endsWith("\n") ? text : `${text}\n`;

/** Changes a YAML file and keeps its comments, order and list style. */
function editYaml(
  text: string | null,
  change: (document: Document) => boolean,
): string | null {
  const document = parseDocument(text ?? "");
  if (document.errors.length)
    throw new Error("The file is not YAML that Topsl can read.");
  if (!change(document)) return null;
  return document.toString({
    lineWidth: 0,
    indentSeq: !/^( *)[\w.-]+:[ \t]*\n\1- /m.test(text ?? ""),
  });
}
/** Adds a name to a list or takes it out; returns whether anything changed. */
function listed(
  document: Document,
  at: [string, string],
  name: string,
  on: boolean,
): boolean {
  const [parent, key] = at;
  if (document.contents === null)
    document.contents = document.createNode({}) as any;
  if (!isMap(document.contents))
    throw new Error("The file is not what Topsl expects.");
  const section = document.get(parent);
  if (section === undefined || section === null) {
    if (on) document.set(parent, document.createNode({ [key]: [name] }));
    return on;
  }
  if (!isMap(section))
    throw new Error(`"${parent}" is not what Topsl expects.`);
  const list = section.get(key);
  if (list === undefined || list === null) {
    if (on) section.set(key, document.createNode([name]));
    return on;
  }
  if (!isSeq(list))
    throw new Error(`"${at.join(".")}" is not what Topsl expects.`);
  const index = (list.toJSON() as unknown[]).indexOf(name);
  if (on === index >= 0) return false;
  if (on) list.add(document.createNode(name));
  else list.delete(index);
  return true;
}

const own = (file: string, content: string): Change => ({
  file,
  own: true,
  edit: (text) => {
    if (text !== null && !text.includes(toolPluginMarker) && !isHook(text))
      throw new Error("The file exists and is not Topsl's.");
    return content;
  },
});
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
/** One entry for each event, as `{matcher?, hooks: [{type, command, timeout}]}`. */
const grouped = (
  script: string,
  id: string,
  events: string,
  {
    matcher = {},
    timeout = 10,
    shell,
    ...call
  }: Call & {
    matcher?: Record<string, string>;
    timeout?: number;
    shell?: string;
  } = {},
) =>
  Object.fromEntries(
    words(events).map((event) => [
      event,
      {
        ...(matcher[event] ? { matcher: matcher[event] } : {}),
        hooks: [
          {
            type: "command",
            command: command(script, id, event, call),
            ...(shell ? { shell } : {}),
            timeout,
          },
        ],
      },
    ]),
  );
const forTools = (matcher: string) => ({
  PreToolUse: matcher,
  PostToolUse: matcher,
  PostToolUseFailure: matcher,
});
const inSettings = (
  file: string,
  wanted: Record<string, unknown>,
  at = ["hooks"],
): Change => ({
  file,
  edit: (text, on) => syncHooks(text, at, on ? wanted : {}),
});

/** Every change one tool needs; empty for a tool that takes no hook. */
async function changes(id: string, where: ToolHookHome): Promise<Change[]> {
  const windows = onWindows(where),
    script = path.join(where.data, windows ? windowsHookFile : toolHookFile);
  /** For tools that let a hook name its shell. */
  const powershell = windows ? { shell: "powershell" } : {};
  const at = (...names: string[]) => path.join(toolFolder(id, where), ...names);
  const settings = (
    events: string,
    options?: Parameters<typeof grouped>[3],
  ) => [inSettings(at("settings.json"), grouped(script, id, events, options))];
  const session = `SessionEnd Notification ${claudeEvents}`;
  const inSh = (text: string) =>
    windows ? text : `/bin/sh -c ${quoted(text)}`;
  switch (id) {
    case "gemini":
      return settings("BeforeAgent AfterAgent BeforeTool AfterTool", {
        answer: "{}",
        timeout: 10_000,
      });
    case "qwen-code":
      return settings(claudeEvents, { answer: "{}", ...powershell });
    case "qoder":
    case "qoder-cn":
      return settings(`${session} PostCompact`, {
        answer: "{}",
        ...powershell,
      });
    case "codebuddy":
      return settings(session, { answer: "{}" });
    case "openclaude":
      return settings(`${claudeEvents} PostCompact`, {
        answer: "{}",
        matcher: { ...forTools("*"), PermissionRequest: "*" },
      });
    case "command-code":
      return settings("PreToolUse PostToolUse Stop", {
        matcher: forTools(".*"),
      });
    case "devin":
      return [
        inSettings(
          at("config.json"),
          grouped(
            script,
            id,
            "SessionStart UserPromptSubmit Stop PostCompaction SessionEnd PreToolUse PostToolUse PermissionRequest",
          ),
        ),
      ];
    case "droid": {
      const wanted = Object.entries(
        grouped(
          script,
          id,
          "SessionStart UserPromptSubmit Stop PreToolUse PostToolUse Notification",
          { matcher: forTools("*") },
        ),
      );
      // An event in hooks.json replaces the same one in settings.json.
      const file = at("hooks.json"),
        text = await readFile(file, "utf8").catch(() => null),
        apart = readJson(text);
      const there = (inFile: boolean) =>
        Object.fromEntries(
          wanted.filter(([event]) => event in apart === inFile),
        );
      return [
        inSettings(at("settings.json"), there(false)),
        ...(text === null ? [] : [inSettings(file, there(true), [])]),
      ];
    }
    case "cursor":
      return [
        {
          file: at("hooks.json"),
          edit: (text, on) => {
            const next = syncHooks(
              text,
              ["hooks"],
              on
                ? Object.fromEntries(
                    words(
                      "beforeSubmitPrompt stop preToolUse postToolUse postToolUseFailure beforeShellExecution beforeMCPExecution",
                    ).map((event) => [
                      event,
                      {
                        // It runs commands in the login shell, which may not be sh.
                        command: inSh(
                          command(script, id, event, {
                            answer:
                              event === "beforeSubmitPrompt"
                                ? '{"continue":true}'
                                : "{}",
                          }),
                        ),
                        timeout: 10,
                      },
                    ]),
                  )
                : {},
            );
            return next && on && readJson(next).version === undefined
              ? setJson(next, ["version"], 1)
              : next;
          },
        },
      ];
    case "copilot":
      return [
        own(
          at("hooks", "topsl.json"),
          json({
            version: 1,
            hooks: Object.fromEntries(
              words(
                "SessionStart SessionEnd UserPromptSubmit PreToolUse PostToolUse PostToolUseFailure Stop ErrorOccurred PermissionRequest Notification",
              ).map((event) => [
                event,
                [
                  {
                    type: "command",
                    [windows ? "powershell" : "bash"]: command(
                      script,
                      id,
                      event,
                      { answer: "{}" },
                    ),
                    timeoutSec: 5,
                  },
                ],
              ]),
            ),
          }),
        ),
      ];
    case "grok":
      return [
        own(
          at("hooks", "topsl.json"),
          json({
            hooks: Object.fromEntries(
              Object.entries(
                grouped(
                  script,
                  id,
                  "SessionStart UserPromptSubmit Stop StopCancelled StopFailure SessionEnd PreToolUse PostToolUse PostToolUseFailure Notification",
                  { matcher: forTools(".*"), mode: "once" },
                ),
              ).map(([event, entry]) => [event, [entry]]),
            ),
          }),
        ),
      ];
    case "kiro":
      return [
        own(
          at("hooks", "topsl.json"),
          json({
            version: "v1",
            hooks: words(
              "SessionStart UserPromptSubmit PreToolUse PostToolUse Stop SessionEnd",
            ).map((event) => ({
              name: `topsl-status-${event}`,
              trigger: event,
              ...(event.endsWith("ToolUse") ? { matcher: "*" } : {}),
              action: { type: "command", command: command(script, id, event) },
              timeout: 10,
            })),
          }),
        ),
      ];
    case "muse": {
      const hooks = path.join(where.data, "muse-hooks.json");
      return [
        own(
          hooks,
          json({
            hooks: Object.fromEntries(
              Object.entries(
                grouped(script, id, `Notification SessionEnd ${claudeEvents}`),
              ).map(([event, entry]) => [event, [entry]]),
            ),
          }),
        ),
        {
          file: at("settings.json"),
          edit: (text, on) => {
            const known = readJson(text),
              mine = known.managed_hooks_path === hooks;
            if (!on)
              return mine
                ? setJson(
                    setJson(text, ["managed_hooks_path"], undefined),
                    ["managed_hooks_env_vars"],
                    undefined,
                  )
                : null;
            if (known.managed_hooks_path !== undefined)
              return mine
                ? null
                : ((): never => {
                    throw new Error("Muse already has managed hooks.");
                  })();
            let next = text;
            if (known.schema_version === undefined)
              next = setJson(next, ["schema_version"], 1);
            next = setJson(next, ["managed_hooks_path"], hooks);
            // Muse hides every other variable from these hooks.
            return setJson(
              next,
              ["managed_hooks_env_vars"],
              [
                toolEventsVariable,
                ...(windows
                  ? [toolHookVariable, toolReaderVariable, "USERPROFILE"]
                  : []),
              ],
            );
          },
        },
      ];
    }
    case "zcode":
      return [
        {
          file: at("cli", "config.json"),
          edit: (text, on) => {
            const hooks = readJson(text).hooks ?? {},
              others = Object.values(hooks.events ?? {}).some(
                (list) =>
                  Array.isArray(list) && list.some((each) => !isTopsl(each)),
              );
            // Turning hooks on would start the owner's own, which are off.
            if (on && hooks.enabled !== true && (others || "enabled" in hooks))
              throw new Error("Hooks are turned off in ZCode.");
            const next = syncHooks(
              text,
              ["hooks", "events"],
              on
                ? grouped(script, id, claudeEvents.replace(" StopFailure", ""))
                : {},
            );
            return next && on && hooks.enabled !== true
              ? setJson(next, ["hooks", "enabled"], true)
              : next;
          },
        },
      ];
    case "antigravity":
      return [
        {
          file: path.join(where.home, ".gemini", "config", "hooks.json"),
          edit: (text, on) => {
            const known = readJson(text)["topsl-status"];
            if (!on)
              return known === undefined
                ? null
                : setJson(text, ["topsl-status"], undefined);
            const call = (event: string) => ({
              type: "command",
              command: inSh(
                command(script, id, event, {
                  mode: "once",
                  // Any answer before a tool would replace its own review.
                  answer:
                    event === "Stop"
                      ? '{"decision":""}'
                      : event === "PreToolUse"
                        ? ""
                        : "{}",
                }),
              ),
              timeout: windows ? 30 : 10,
            });
            const wanted = {
              PreInvocation: [call("PreInvocation")],
              PostInvocation: [call("PostInvocation")],
              Stop: [call("Stop")],
              PreToolUse: [{ matcher: "*", hooks: [call("PreToolUse")] }],
              PostToolUse: [{ matcher: "*", hooks: [call("PostToolUse")] }],
            };
            return same(known, wanted)
              ? null
              : setJson(text, ["topsl-status"], wanted);
          },
        },
      ];
    case "kimi":
      return [
        {
          file: at("config.toml"),
          edit: (text, on) => {
            const rest = withoutBlock(text ?? "");
            if (!on) return rest === text ? null : rest;
            const lines = words(`${claudeEvents} Interrupt`).flatMap(
              (event) => [
                "[[hooks]]",
                `event = "${event}"`,
                ...(event === "SessionStart" ? ['matcher = "^resume$"'] : []),
                `command = ${JSON.stringify(command(script, id, event))}`,
                "timeout = 10",
              ],
            );
            return checkedToml(endLine(rest) + block(lines));
          },
        },
      ];
    case "jcode":
      return [
        {
          file: at("config.toml"),
          edit: (text, on) => {
            const rest = withoutBlock(text ?? "");
            if (!on) return rest === text ? null : rest;
            const known = (parseToml(rest).hooks ?? {}) as Record<string, any>;
            // Jcode runs the file itself, without a shell. A hook of the owner's stays.
            const lines = words(
              "session_start turn_start pre_tool post_tool turn_end session_end",
            )
              .filter((event) => known[event] === undefined)
              .map(
                (event) =>
                  `${event} = ${JSON.stringify(
                    windows
                      ? command(script, id, event, { mode: "env" })
                      : `/bin/sh ${quoted(script)} jcode ${event} - env`,
                  )}`,
              );
            const header = /^[ \t]*\[hooks\][^\n]*(\n|$)/m.exec(rest);
            if (!header)
              return checkedToml(endLine(rest) + block(["[hooks]", ...lines]));
            const after = header.index + header[0].length;
            return checkedToml(
              endLine(rest.slice(0, after)) + block(lines) + rest.slice(after),
            );
          },
        },
      ];
    case "dsh": {
      const profiles = at("profiles"),
        names = await readdir(profiles).catch(() => [] as string[]);
      const ready = await Promise.all(
        names.map((name) =>
          readFile(
            path.join(
              profiles,
              name,
              "node_modules/@deepseek-ai/dsh-hooks-claude-code/package.json",
            ),
          ).then(
            () => true,
            () => false,
          ),
        ),
      );
      const hooks = path.join(where.data, "dsh-hooks.json"),
        row = "topsl-status";
      return [
        own(
          hooks,
          json({
            hooks: Object.fromEntries(
              Object.entries(
                grouped(
                  script,
                  id,
                  "SessionStart UserPromptSubmit PreToolUse PostToolUse Stop",
                ),
              ).map(([event, entry]) => [event, [entry]]),
            ),
          }),
        ),
        {
          file: at("cordis.patch.yml"),
          edit: (text, on) => {
            if (on && !(ready.length && ready.every(Boolean)))
              throw new Error(
                "DeepSeek Harness needs the package @deepseek-ai/dsh-hooks-claude-code in each of its profiles first.",
              );
            return editYaml(text, (document) => {
              if (document.contents === null)
                document.contents = document.createNode([]) as any;
              const list = document.contents;
              if (!isSeq(list))
                throw new Error("The file is not what Topsl expects.");
              const index = (list.toJSON() as any[]).findIndex(
                (item) => item?.insert?.[0]?.id === row,
              );
              if (on === index >= 0) return false;
              if (on)
                list.add(
                  document.createNode({
                    insert: [
                      {
                        id: row,
                        name: "@deepseek-ai/dsh-hooks-claude-code",
                        config: { configPath: hooks },
                      },
                    ],
                  }),
                );
              else list.delete(index);
              return true;
            });
          },
        },
      ];
    }
    case "hermes": {
      const root = toolFolder(id, where),
        profiles = await readdir(path.join(root, "profiles"), {
          withFileTypes: true,
        }).catch(() => []);
      // Each profile is a home of its own.
      return [
        root,
        ...profiles
          .filter((entry) => entry.isDirectory())
          .map((entry) => path.join(root, "profiles", entry.name)),
      ].flatMap((home): Change[] => [
        own(
          path.join(home, "plugins", hermesPluginName, "plugin.yaml"),
          hermesPluginManifest,
        ),
        own(
          path.join(home, "plugins", hermesPluginName, "__init__.py"),
          hermesPlugin,
        ),
        {
          file: path.join(home, "config.yaml"),
          edit: (text, on) =>
            text === null && !on
              ? null
              : editYaml(text, (document) => {
                  const plugins = document.get("plugins");
                  const off = isMap(plugins) && plugins.get("disabled");
                  // Whoever disabled it there meant it.
                  if (
                    on &&
                    isSeq(off) &&
                    (off.toJSON() as unknown[]).includes(hermesPluginName)
                  )
                    return false;
                  const enabled = listed(
                      document,
                      ["plugins", "enabled"],
                      hermesPluginName,
                      on,
                    ),
                    passed = listed(
                      document,
                      ["terminal", "client_env_passthrough"],
                      toolEventsVariable,
                      on,
                    );
                  return enabled || passed;
                }),
        },
      ]);
    }
    case "amp":
      return [own(at("plugins", "topsl-status.ts"), ampPlugin)];
    case "opencode":
    case "opencode2":
      return [own(at("plugins", `topsl-${id}-status.js`), openCodePlugin(id))];
    case "mimo-code":
      return [
        own(
          path.join(where.data, id, "plugins", "topsl-status.js"),
          openCodePlugin(id),
        ),
      ];
    case "pi":
    case "omp":
    case "prime-agent":
      return [own(at("extensions", "topsl-status.ts"), piPlugin(id))];
    default:
      return [];
  }
}

/** The tool's own files that its hook changes or adds; empty if it takes none. */
export async function toolHookFiles(
  id: string,
  where: ToolHookHome,
): Promise<string[]> {
  return (await changes(id, where).catch(() => []))
    .map(({ file }) => file)
    .filter((file) => path.relative(where.data, file).startsWith(".."));
}
/** Adds the hook, or brings it up to date. Throws with the reason if a file does not allow it. */
export async function addToolHooks(
  id: string,
  where: ToolHookHome,
): Promise<void> {
  const list = await changes(id, where);
  if (list.length) await writeToolHook(where.data, onWindows(where));
  for (const { file, edit } of list)
    try {
      await editToolFile(file, (text) => edit(text, true));
    } catch (error) {
      throw new Error(
        `${file}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
}
/** Takes the hook out again. Every file is tried, also when one fails. */
export async function removeToolHooks(
  id: string,
  where: ToolHookHome,
): Promise<void> {
  const failed: string[] = [];
  for (const { file, edit, own } of await changes(id, where))
    try {
      if (!own) {
        await editToolFile(file, (text) =>
          text === null ? null : edit(text, false),
        );
        continue;
      }
      const text = await readFile(file, "utf8").catch(() => null);
      if (text && (text.includes(toolPluginMarker) || isHook(text)))
        await unlink(file);
    } catch (error) {
      failed.push(
        `${file}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  if (failed.length) throw new Error(failed.join("\n"));
}
/** The variables that a tool's hook or plugin needs in its terminal. */
export function toolHookEnvironment(
  id: string,
  where: ToolHookHome,
  events: string,
): Record<string, string> {
  return {
    [toolEventsVariable]: events,
    TOPSL_TOOL_ID: id,
    ...(onWindows(where)
      ? {
          [toolHookVariable]: `"${path.join(where.data, windowsHookFile)}"`,
          [toolReaderVariable]: process.execPath,
        }
      : {}),
    // An extra settings folder, unless the owner already uses it for one.
    ...(id === "mimo-code" && !where.env.MIMOCODE_CONFIG_DIR
      ? { MIMOCODE_CONFIG_DIR: path.join(where.data, id) }
      : {}),
  };
}
