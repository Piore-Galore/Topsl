import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * What Topsl adds to other tools so that they say when they work, wait or are
 * done: a hook command, or a plugin for tools that load one instead. Either
 * leaves one small file for each event
 * in the folder that Topsl named, and does nothing outside Topsl. The plugin
 * interfaces were taken from Orca on 22 December 2026 (MIT, see
 * THIRD_PARTY_NOTICES.md); the plugins themselves are Topsl's.
 */
export const toolPluginMarker =
  "Managed by Topsl. Changes may be overwritten. Turn it off in Topsl under Providers, Other agent tools.";

/** The variable that names the folder; only terminals that Topsl opened have it. */
export const toolEventsVariable = "TOPSL_TOOL_EVENTS";
export const toolHookFile = "topsl-tool-hook.sh";
/** On Windows, the variable that names the hook script, in quotes. */
export const toolHookVariable = "TOPSL_TOOL_HOOK";
/** On Windows, the variable that names the program which reads the details. */
export const toolReaderVariable = "TOPSL_TOOL_READER";
export const windowsHookFile = "topsl-tool-hook.cmd";
const windowsReaderFile = "topsl-tool-hook.cjs";
/** More than any event needs; the rest of a longer one is dropped. */
export const maxToolEvent = 262_144;

/**
 * The hook command. It first prints what the tool expects as an answer. No
 * server, port or token is involved, and it cannot fail or hold up the tool.
 */
export const toolHookScript = `#!/bin/sh
# ${toolPluginMarker}
# It tells Topsl when a tool that Topsl opened works, waits or is done.
# Arguments: the tool, the event, what the tool expects as an answer or "-",
# and how the details arrive: "once" from tools that keep the pipe open, "env" from
# Jcode, and otherwise until the end of the input.
exec 2>/dev/null
[ "\${3:--}" = - ] || printf '%s\\n' "$3"
details() {
  case "$4" in
    env) printf '%s' "$JCODE_HOOK_PAYLOAD" ;;
    once)
      # Whatever comes in one go, and no longer than three seconds.
      dd bs=${maxToolEvent} count=1 <&3 &
      reader=$!
      (sleep 3; kill "$reader") >/dev/null 3<&- &
      watch=$!
      wait "$reader"
      kill "$watch"
      ;;
    *) head -c ${maxToolEvent} ;;
  esac
}
exec 3<&0
if [ -n "$${toolEventsVariable}" ] && [ -d "$${toolEventsVariable}" ]; then
  umask 077
  event="$${toolEventsVariable}/$$-$(date +%s)"
  { printf '%s\\n%s\\n' "$1" "$2"; details "$@"; } >"$event.part" &&
    mv "$event.part" "$event.event"
fi
[ -n "$4" ] || cat >/dev/null
exit 0
`;
/** The answers a tool can expect, as words that pass through any shell. */
export const windowsAnswers = {
  ok: "{}",
  continue: '{"continue":true}',
  decision: '{"decision":""}',
} as const;
/**
 * The same hook for Windows. Its command interpreter cannot copy its input
 * into a file, so Topsl's own program does, as Node. Outside Topsl it ends
 * before it touches the input, which nobody may ever close there.
 */
export const windowsHookScript = [
  "@echo off",
  `rem ${toolPluginMarker}`,
  "rem Arguments: the tool, the event, the answer it expects, and how the details arrive.",
  "setlocal DisableDelayedExpansion",
  ...Object.entries(windowsAnswers).map(
    ([word, answer]) => `if "%~3"=="${word}" echo ${answer}`,
  ),
  `if not defined ${toolEventsVariable} exit /b 0`,
  `if not defined ${toolReaderVariable} exit /b 0`,
  'set "ELECTRON_RUN_AS_NODE=1"',
  `"%${toolReaderVariable}%" "%~dp0${windowsReaderFile}" "%~1" "%~2" "%~4" >nul 2>nul`,
  "exit /b 0",
  "",
].join("\r\n");
/** Reads until the details are complete, the input ends, or three seconds have passed. */
export const windowsHookReader = `// ${toolPluginMarker}
"use strict";
const { renameSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const [toolId, event, how] = process.argv.slice(2);
let details = Buffer.alloc(0);
function finish() {
  try {
    const file = join(process.env.${toolEventsVariable}, process.pid + "-" + Date.now());
    writeFileSync(file + ".part", toolId + "\\n" + event + "\\n" + details.subarray(0, ${maxToolEvent}).toString("utf8"));
    renameSync(file + ".part", file + ".event");
  } catch {}
  process.exit(0);
}
function complete() {
  try {
    JSON.parse(details.toString("utf8"));
    return true;
  } catch {
    return false;
  }
}
if (how === "env") {
  details = Buffer.from(process.env.JCODE_HOOK_PAYLOAD || "");
  finish();
} else {
  setTimeout(finish, 3000);
  process.stdin.on("data", (part) => {
    details = Buffer.concat([details, part]);
    if (details.length >= ${maxToolEvent} || complete()) finish();
  });
  process.stdin.on("end", finish);
  process.stdin.on("error", finish);
}
`;
/** Writes the hook where the tools' settings point to; returns its path. */
export async function writeToolHook(
  directory: string,
  windows = process.platform === "win32",
): Promise<string> {
  const files = windows
    ? {
        [windowsReaderFile]: windowsHookReader,
        [windowsHookFile]: windowsHookScript,
      }
    : { [toolHookFile]: toolHookScript };
  let file = "";
  for (const [name, content] of Object.entries(files)) {
    file = path.join(directory, name);
    if ((await readFile(file, "utf8").catch(() => null)) !== content) {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      await writeFile(file, content, { mode: 0o700 });
    }
    await chmod(file, 0o700);
  }
  return file;
}

/** Leaves one event. It never throws: a status is not worth an error in the tool. */
const send = (
  toolId: string,
) => `import { renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const folder = process.env.${toolEventsVariable};
let count = 0;
function send(event, payload) {
  try {
    const file = join(folder, process.pid + "-" + Date.now() + "-" + count++);
    writeFileSync(file + ".part", ${JSON.stringify(toolId)} + "\\n" + event + "\\n" + JSON.stringify(payload), { mode: 0o600 });
    renameSync(file + ".part", file + ".event");
  } catch {}
}
`;

/** For Amp, as TypeScript that is also plain JavaScript. */
export const ampPlugin = `// ${toolPluginMarker}
${send("amp")}
export default function (amp) {
  if (!folder) return;
  amp.on("agent.start", () => send("agent.start", {}));
  amp.on("tool.call", (event) => {
    send("tool.call", { tool_name: event?.tool });
    return { action: "allow" };
  });
  amp.on("tool.result", () => send("tool.result", {}));
  amp.on("agent.end", (event) => send("agent.end", { status: event?.status }));
}
`;

/** For Pi, OMP and Prime Agent, which share one extension interface. */
export const piPlugin = (toolId: string) => `// ${toolPluginMarker}
${send(toolId)}
export default function (pi) {
  if (!folder) return;
  const follow = (name, more = () => ({})) =>
    pi.on(name, (event, ctx) => {
      let session = {};
      try {
        session = {
          session_id: ctx?.sessionManager?.getSessionId?.(),
          session_file: ctx?.sessionManager?.getSessionFile?.(),
        };
      } catch {}
      send(name, { ...session, ...more(event) });
    });
  const tool = (event) => ({ tool_name: event?.toolName });
  follow("before_agent_start");
  follow("agent_start");
  follow("tool_execution_start", tool);
  follow("tool_execution_end", tool);
  follow("agent_end", (event) => ({ interrupted: event?.interrupted }));
${
  toolId === "omp"
    ? `  follow("tool_approval_requested", tool);
  follow("tool_approval_resolved");
  follow("plan_review_requested");
  follow("plan_review_resolved");
`
    : `  follow("ui_prompt_start");
  follow("ui_prompt_end", () => ({}));
`
}}
`;

/**
 * For OpenCode, OpenCode 2 and MiMo Code. The first two load plugins from the
 * same folder, so each plugin has an id of its own and checks which tool Topsl
 * opened. A session started by another one speaks only through it.
 */
export const openCodePlugin = (toolId: string) => `// ${toolPluginMarker}
${send(toolId)}
const mine = !!folder && process.env.TOPSL_TOOL_ID === ${JSON.stringify(toolId)};
const children = new Set();
const busy = new Set([
  "session.next.step.started",
  "session.next.tool.called",
  "session.next.tool.progress",
  "session.next.retried",
  "session.execution.started",
]);
const idle = new Set([
  "session.idle",
  "session.execution.succeeded",
  "session.execution.failed",
  "session.execution.interrupted",
]);
function follow(name, data) {
  if (typeof name !== "string") return;
  const properties = data ?? {}, type = name.replace(".v2.", ".");
  if (type === "session.created" || type === "session.updated") {
    const info = properties.info ?? { ...properties, id: properties.sessionID };
    if (info.id && info.parentID) children.add(info.id);
    return;
  }
  const id = properties.sessionID ?? properties.form?.sessionID,
    child = children.has(id),
    // A child's question stops its parent too, but the child is no session to reopen.
    session = child ? {} : { sessionID: id };
  const state = type === "session.status" ? properties.status?.type : undefined;
  if (type === "permission.asked")
    send("PermissionRequest", { ...session, tool_name: properties.permission ?? properties.action });
  else if (type === "question.asked" || type === "form.created") send("AskUserQuestion", session);
  else if (/^(permission|question|form)\\.(replied|rejected|cancelled)$/.test(type)) send("SessionBusy", session);
  else if (child) return;
  else if (type === "session.error") send("SessionError", { ...session, error: properties.error?.name });
  else if (busy.has(type) || state === "busy" || state === "retry") send("SessionBusy", session);
  else if (idle.has(type) || state === "idle") send("SessionIdle", session);
}
// The context can be missing, so it is not taken apart here.
const server = async () =>
  mine ? { event: async ({ event }) => follow(event?.type, event?.properties) } : {};
async function setup(ctx) {
  if (!mine || typeof ctx?.event?.subscribe !== "function") return;
  const stop = new AbortController();
  void (async () => {
    for await (const event of ctx.event.subscribe({ signal: stop.signal })) follow(event?.type, event?.data);
  })().catch(() => {});
  return () => stop.abort();
}
export default { id: ${JSON.stringify(`topsl-${toolId}-status`)}, server${toolId === "opencode2" ? ", setup" : ""} };
`;

export const hermesPluginName = "topsl-status";
export const hermesPluginManifest = `# ${toolPluginMarker}
name: ${hermesPluginName}
version: 1.0.0
description: "Tells Topsl when Hermes works, waits or is done."
author: "Topsl"
kind: standalone
provides_hooks:
  - on_session_start
  - on_session_reset
  - pre_llm_call
  - post_llm_call
  - pre_tool_call
  - post_tool_call
  - pre_approval_request
  - post_approval_response
  - on_session_end
`;
export const hermesPlugin = `# ${toolPluginMarker}
import itertools
import json
import os
import time

try:
    from agent.session_client_env import bound_client_env
except ImportError:
    # Older versions run each session in a process of its own.
    bound_client_env = None

EVENTS = (
    "on_session_start",
    "on_session_reset",
    "pre_llm_call",
    "post_llm_call",
    "pre_tool_call",
    "post_tool_call",
    "pre_approval_request",
    "post_approval_response",
    "on_session_end",
)
FIELDS = ("session_id", "platform", "tool_name", "surface")
_count = itertools.count()


def _folder():
    # A shared gateway serves several terminals; its own environment names none.
    env = os.environ if bound_client_env is None else bound_client_env()
    return (env or {}).get("${toolEventsVariable}")


def _hook(event):
    def hook(**given):
        try:
            folder = _folder()
            if not folder or not os.path.isdir(folder):
                return
            payload = {k: given[k] for k in FIELDS if isinstance(given.get(k), str)}
            name = "%d-%d-%d" % (os.getpid(), time.time_ns(), next(_count))
            part = os.path.join(folder, name + ".part")
            with open(os.open(part, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w", encoding="utf-8") as file:
                file.write("hermes\\n" + event + "\\n" + json.dumps(payload))
            os.replace(part, os.path.join(folder, name + ".event"))
        except Exception:
            pass  # A status is not worth an error in the tool.

    return hook


def register(ctx):
    for event in EVENTS:
        ctx.register_hook(event, _hook(event))
`;
