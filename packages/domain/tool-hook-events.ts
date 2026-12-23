import { agentToolSession, type AgentToolSession } from "./agent-tools";
import { toolText, type AgentToolActivity } from "./tool-signals";

/**
 * What the events of the tools' own hooks mean. Each tool names and times its
 * events differently; the rules were taken from Orca on 22 December 2026 (MIT,
 * see THIRD_PARTY_NOTICES.md).
 */
export interface ToolHookMeaning {
  /** What the tool does now; null when the event does not say. */
  activity: AgentToolActivity | null;
  failed: boolean;
  /** The tool or question it names, as plain text. */
  message: string | null;
  /** The session it belongs to, if the tool can reopen it. */
  session: AgentToolSession | null;
}
type Payload = Record<string, unknown>;
const text = (payload: Payload, ...keys: string[]): string => {
  for (const key of keys)
    if (typeof payload[key] === "string" && payload[key])
      return payload[key] as string;
  return "";
};
const plain = (name: string) => name.replace(/[^a-z0-9]/gi, "").toLowerCase();
const asks = (name: string) =>
  ["askuserquestion", "requestuserinput", "askuser"].includes(plain(name));
const toolName = (payload: Payload) =>
  text(payload, "tool_name", "toolName", "name");
const noticeType = (payload: Payload) =>
  text(payload, "notification_type", "notificationType");

const sessionKeys: Record<string, [id: string[], file?: string[]]> = {
  antigravity: [["conversationId", "conversation_id"]],
  cursor: [["conversation_id"]],
  omp: [["session_id"], ["session_file"]],
  pi: [["session_id"], ["session_file"]],
  "prime-agent": [["session_id"], ["session_file"]],
  opencode: [["sessionID"]],
  opencode2: [["sessionID"]],
  "mimo-code": [["sessionID"]],
};
/** Work a tool hands to a helper of its own, which is not the owner's session. */
const fromHelper = (toolId: string, payload: Payload): boolean =>
  toolId === "hermes"
    ? payload.platform === "subagent"
    : toolId === "muse"
      ? !!payload.turn_id && payload.turn_id === payload.session_id
      : !!text(
          payload,
          "agent_id",
          "agentId",
          "parent_agent_id",
          "parentAgentId",
          "subagentType",
          "subagent_type",
        );

type State = AgentToolActivity | null;
/** Claude Code's events, which many tools copied. */
function claudeLike(event: string, payload: Payload): State {
  switch (event) {
    case "SessionStart":
      return ["startup", "resume", "clear", "new", "fork"].includes(
        text(payload, "source"),
      )
        ? "ready"
        : null;
    case "UserPromptSubmit":
    case "PostToolUse":
    case "PostToolUseFailure":
      return "working";
    case "PreToolUse":
      return asks(toolName(payload)) ? "waiting" : "working";
    case "PermissionRequest":
      return "waiting";
    case "Stop":
    case "StopFailure":
    case "SessionEnd":
      return "ready";
    case "PostCompact":
      return payload.trigger === "manual" ? "ready" : null;
    case "Notification":
      return ["permission_prompt", "elicitation_dialog"].includes(
        noticeType(payload),
      )
        ? "waiting"
        : noticeType(payload) === "idle_prompt"
          ? "ready"
          : null;
    default:
      return null;
  }
}
const among = (
  event: string,
  states: Partial<Record<AgentToolActivity, string>>,
): State =>
  (Object.entries(states).find(([, names]) =>
    names.split(" ").includes(event),
  )?.[0] as AgentToolActivity | undefined) ?? null;

const states: Record<string, (event: string, payload: Payload) => State> = {
  amp: (event) =>
    among(event, {
      working: "agent.start tool.call tool.result",
      ready: "agent.end",
    }),
  antigravity: (event, payload) =>
    event === "Stop"
      ? payload.fullyIdle === false || payload.fully_idle === false
        ? "working"
        : "ready"
      : event === "PreToolUse" &&
          ["askquestion", "askpermission"].includes(plain(toolName(payload)))
        ? "waiting"
        : among(event, {
            working: "PreInvocation PostInvocation PreToolUse PostToolUse",
          }),
  // Its session starts after the first prompt, and it reports a permission
  // request before its own review; a real question arrives as a notice.
  codebuddy: (event, payload) =>
    event === "SessionStart" || event === "PermissionRequest"
      ? null
      : event === "PreToolUse"
        ? "working"
        : claudeLike(event, payload),
  "command-code": (event) =>
    among(event, { working: "PreToolUse PostToolUse", ready: "Stop" }),
  copilot: (event, payload) =>
    event === "ErrorOccurred"
      ? payload.recoverable === true
        ? "working"
        : "ready"
      : event === "Notification"
        ? ["permission_prompt", "elicitation_dialog"].includes(
            noticeType(payload),
          )
          ? "waiting"
          : null
        : event === "PreToolUse" || event === "PermissionRequest"
          ? // It asks for permission before it decides whether to ask the owner.
            asks(toolName(payload))
            ? "waiting"
            : "working"
          : among(event, {
              working: "UserPromptSubmit PostToolUse PostToolUseFailure",
              ready: "SessionStart Stop SessionEnd",
            }),
  cursor: (event) =>
    among(event, {
      working:
        "beforeSubmitPrompt preToolUse postToolUse postToolUseFailure beforeShellExecution beforeMCPExecution",
      ready: "stop",
    }),
  devin: (event, payload) =>
    event === "SessionStart"
      ? null
      : event === "PostCompaction"
        ? "working"
        : claudeLike(event, payload),
  droid: (event, payload) => {
    if (event === "SessionStart" || event === "SubagentStop") return null;
    if (event === "Notification") {
      const message = text(payload, "message").toLowerCase();
      return /permission|approv/.test(message)
        ? "waiting"
        : /waiting for (your )?input/.test(message)
          ? "ready"
          : null;
    }
    const input = (payload.tool_input ?? {}) as Payload;
    return event === "PreToolUse" &&
      [payload, input].some(
        (from) => text(from, "riskLevel", "risk_level") === "high",
      )
      ? "waiting"
      : claudeLike(event, payload);
  },
  dsh: (event, payload) =>
    event === "SessionStart" ? "ready" : claudeLike(event, payload),
  gemini: (event) =>
    among(event, {
      working: "BeforeAgent BeforeTool AfterTool",
      ready: "AfterAgent",
    }),
  grok: (event, payload) => {
    if (event === "SessionStart") return null;
    if (event === "StopCancelled") return "ready";
    if (event !== "Notification") return claudeLike(event, payload);
    const type = text(payload, "notificationType", "notification_type", "type"),
      message = text(payload, "message").toLowerCase();
    if (type === "idle_prompt") return "ready";
    // It says this before every tool, also when it does not ask.
    if (type === "task_complete" || message === "tool permission requested")
      return null;
    return /permission|approv|allow|confirm|needs your|requires your|feedback|clarif/.test(
      message,
    )
      ? "waiting"
      : null;
  },
  hermes: (event, payload) =>
    payload.surface === "smart"
      ? null
      : among(event, {
          working:
            "pre_llm_call pre_tool_call post_tool_call post_approval_response",
          waiting: "pre_approval_request",
          ready:
            "post_llm_call on_session_start on_session_reset on_session_end",
        }),
  jcode: (event, payload) =>
    event === "pre_tool" && payload.tool_name === "request_permission"
      ? "waiting"
      : among(event, {
          working: "turn_start pre_tool post_tool",
          ready: "turn_end session_end",
        }),
  kimi: (event, payload) =>
    event === "SessionStart"
      ? payload.source === "resume"
        ? "ready"
        : null
      : event === "Interrupt"
        ? "ready"
        : claudeLike(event, payload),
  // Its approvals raise no event; they stay "working" here and in Orca.
  kiro: (event) =>
    among(event, {
      working: "UserPromptSubmit PreToolUse PostToolUse",
      ready: "Stop SessionEnd",
    }),
  // It announces every permission check; only a notice means that it asks.
  muse: (event, payload) =>
    ["SessionStart", "SessionEnd", "PermissionRequest"].includes(event)
      ? null
      : event === "Notification"
        ? noticeType(payload) === "permission_prompt"
          ? "waiting"
          : null
        : claudeLike(event, payload),
  "qwen-code": (event, payload) =>
    event === "SessionEnd" || event === "Notification"
      ? null
      : claudeLike(event, payload),
  zcode: claudeLike,
  openclaude: claudeLike,
  qoder: claudeLike,
  "qoder-cn": claudeLike,
};
const openCode = (event: string): State =>
  among(event, {
    working: "SessionBusy",
    waiting: "PermissionRequest AskUserQuestion",
    ready: "SessionIdle SessionError",
  });
const pi = (event: string, payload: Payload): State =>
  event === "tool_execution_start" &&
  (asks(toolName(payload)) || plain(toolName(payload)) === "ask")
    ? "waiting"
    : among(event, {
        working:
          "before_agent_start agent_start tool_execution_start tool_execution_end ui_prompt_end tool_approval_resolved plan_review_resolved",
        waiting:
          "ui_prompt_start tool_approval_requested plan_review_requested",
        ready: "agent_end",
      });
for (const id of ["opencode", "opencode2", "mimo-code"]) states[id] = openCode;
for (const id of ["pi", "omp", "prime-agent"]) states[id] = pi;

const errors = (event: string, payload: Payload): boolean =>
  ["StopFailure", "ErrorOccurred"].includes(event) ||
  (event === "SessionError" && payload.error !== "MessageAbortedError") ||
  // "error" ends the turn; "aborted" and "cancelled" are the owner's doing.
  payload.status === "error" ||
  text(payload, "terminationReason", "termination_reason") === "error";

/** The tools whose events Topsl understands. */
export const toolsWithHooks: readonly string[] = Object.keys(states);
/** What one event says, or null if it says nothing that Topsl shows or keeps. */
export function toolHookMeaning(
  toolId: string,
  event: string,
  payload: Payload,
): ToolHookMeaning | null {
  if (!states[toolId] || fromHelper(toolId, payload)) return null;
  const activity = states[toolId](event, payload);
  const [ids, files = []] = sessionKeys[toolId] ?? [
    ["session_id", "sessionId"],
  ];
  const session = agentToolSession(
    text(payload, ...ids),
    text(payload, ...files),
  );
  if (!activity && !session) return null;
  return {
    activity,
    failed: activity === "ready" && errors(event, payload),
    message:
      activity === "ready"
        ? null
        : toolText(
            (activity === "waiting" && text(payload, "message")) ||
              toolName(payload) ||
              text(payload, "command"),
          ),
    session,
  };
}
