/**
 * What another agent tool says about itself in its own terminal: the Program
 * Status Protocol (OSC 7501), its window title, and whether it takes pasted
 * text. The protocol's grammar and the tools' title marks were taken from
 * Orca on 22 December 2026 (MIT, see THIRD_PARTY_NOTICES.md).
 *
 * All of it is the tool's own claim. It is shown to the owner and starts
 * nothing.
 */

/** `ready`: it takes the next prompt, whether or not it has worked yet. */
export type AgentToolActivity = "working" | "waiting" | "ready";
export const agentToolActivityLabels: Record<AgentToolActivity, string> = {
  working: "Working",
  waiting: "Waiting for you",
  ready: "Ready",
};

export type ToolSignal =
  /** It asks whether this terminal reads the protocol. */
  | { type: "query" }
  | {
      type: "status";
      activity: AgentToolActivity | null;
      failed: boolean;
      message: string | null;
    }
  | { type: "title"; title: string }
  /** Pasted text now arrives as one piece, so a screen for typing is open; or no longer. */
  | { type: "paste"; on: boolean };

const states = ["idle", "working", "done", "blocked", "error"];
/** The one answer to the protocol's question: the states and reasons understood here. */
export const toolStatusReply = `\x1b]7501;?:states=${states.join(",")}:kinds=permission,question,auth\x1b\\`;

/** The protocol's limit for one sequence, which also bounds what is held back. */
const maxSequence = 4096;
/** Direction marks and invisible characters could make a message read as something else. */
const invisible =
  /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
export function toolText(value: unknown, limit = 200): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(invisible, " ").replace(/\s+/g, " ").trim();
  return text.length > limit
    ? `${text.slice(0, limit - 1).trimEnd()}…`
    : text || null;
}

function decoded(value: string): string | null {
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(value)) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(
      Uint8Array.from(atob(value), (c) => c.charCodeAt(0)),
    );
  } catch {
    return null;
  }
}
/** One report's body. Null for anything malformed or about a part of the tool's work. */
function status(body: string): ToolSignal | null {
  if (body.trim() === "?") return { type: "query" };
  const pairs = new Map<string, string>();
  for (const pair of body.split(":")) {
    const at = pair.indexOf("=");
    if (at > 0) pairs.set(pair.slice(0, at).trim(), pair.slice(at + 1).trim());
  }
  // A record with an id is a subagent's; the tool's own has none.
  if (pairs.has("id")) return null;
  const state = pairs.get("state");
  if (state === "clear")
    return { type: "status", activity: null, failed: false, message: null };
  if (!state || !states.includes(state)) return null;
  return {
    type: "status",
    activity:
      state === "working"
        ? "working"
        : state === "blocked"
          ? "waiting"
          : "ready",
    failed: state === "error",
    message: toolText(decoded(pairs.get("msg") ?? "")),
  };
}

/** Reads a terminal's output in whatever pieces it arrives. Changes nothing in it. */
export function toolSignals(): (data: string) => ToolSignal[] {
  let held = "";
  return (data) => {
    const text = held + data;
    held = "";
    const found: ToolSignal[] = [];
    let at = 0;
    while ((at = text.indexOf("\x1b", at)) !== -1) {
      const rest = text.length - at;
      if (rest < 2) break;
      const kind = text[at + 1];
      if (kind === "[") {
        const mode = /^\x1b\[\?([\d;]*)([hl])?/.exec(text.slice(at, at + 40));
        if (mode?.[2]) {
          if (mode[1].split(";").includes("2004"))
            found.push({ type: "paste", on: mode[2] === "h" });
        } else if (rest < 40 && /^\x1b\[(\?[\d;]*)?$/.test(text.slice(at)))
          break;
        at += 2;
        continue;
      }
      if (kind !== "]") {
        at += 1;
        continue;
      }
      const end = /\x07|\x1b\\|\x1b(?=[^\\])|[\x18\x1a]/.exec(
        text.slice(at + 2, at + maxSequence),
      );
      if (!end) {
        if (rest < maxSequence) break;
        at += 2;
        continue;
      }
      const body = text.slice(at + 2, at + 2 + end.index),
        split = body.indexOf(";"),
        code = body.slice(0, split);
      if (split > 0 && !/[\x18\x1a]/.test(end[0])) {
        const value = body.slice(split + 1);
        if (code === "7501") {
          const report = status(value);
          if (report) found.push(report);
        } else if (code === "0" || code === "2")
          found.push({ type: "title", title: value });
      }
      at += 2 + end.index + (end[0] === "\x1b" ? 0 : end[0].length);
    }
    // An unfinished sequence waits for the rest of it.
    if (at !== -1) held = text.slice(at);
    return found;
  };
}

const marks = (
  title: string,
  pattern: RegExp,
  activities: Record<string, AgentToolActivity>,
): AgentToolActivity | null => {
  const mark = pattern.exec(title)?.[1];
  return mark && Object.hasOwn(activities, mark) ? activities[mark] : null;
};
const spinner = /[\u2800-\u28ff\u25d0-\u25d3]/;
const pi = (title: string) =>
  marks(title, /(?:^|[\s|])(?:π|Pi|OMP)[ \t]+([:!>])(?=\s|$)/u, {
    ":": "working",
    "!": "waiting",
    ">": "ready",
  });
const glyphs = (title: string) =>
  marks(title.trimStart(), /^([✦⏲◇✋▲])/u, {
    "✦": "working",
    "⏲": "working",
    "◇": "ready",
    "✋": "waiting",
    "▲": "waiting",
  });
/** Tools whose titles say more than that something moves. */
const titles: Record<string, (title: string) => AgentToolActivity | null> = {
  cursor: (title) =>
    marks(
      title,
      /\s-\s([\u{23F3}\u{2328}\u{1F9ED}\u{1F4CB}\u{2753}\u{1F510}\u{2705}])\u{FE0F}? \S/u,
      {
        "\u{23F3}": "working",
        "\u{2328}": "working",
        "\u{1F9ED}": "working",
        "\u{1F4CB}": "working",
        "\u{2753}": "waiting",
        "\u{1F510}": "waiting",
        "\u{2705}": "ready",
      },
    ),
  gemini: glyphs,
  qoder: glyphs,
  "qoder-cn": glyphs,
  "minimax-code": (title) => {
    const parts = title.trim().split(" | ");
    return parts.length > 2 && parts.at(-1) === "MCode"
      ? marks(parts[0], /^(.*)$/, {
          Working: "working",
          "Needs approval": "waiting",
          "Needs input": "waiting",
          "Needs login": "waiting",
          Ready: "ready",
          Done: "ready",
          Failed: "ready",
          Stopped: "ready",
          Error: "ready",
        })
      : null;
  },
  grok: (title) =>
    /action required/i.test(title) && /grok\s*$/i.test(title)
      ? "waiting"
      : null,
  opencode: (title) => (/(?:^|\s)OC \|/.test(title) ? "ready" : null),
  opencode2: (title) => (/(?:^|\s)OC \|/.test(title) ? "ready" : null),
  pi,
  omp: pi,
  "prime-agent": pi,
};
/**
 * What a window title says about its tool. A moving mark means work in every
 * tool; a title without one says something only for tools that have others, or
 * after work that the title showed.
 */
export function titleActivity(
  catalogId: string | null,
  title: string,
  before: AgentToolActivity | null,
): AgentToolActivity | null {
  const known = catalogId ? titles[catalogId]?.(title) : null;
  if (known === "waiting") return known;
  if (spinner.test(title)) return "working";
  return known ?? (before === "working" ? "ready" : null);
}
