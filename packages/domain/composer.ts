import { z } from "zod";

/**
 * The composer's text logic: file mentions, dropped paths, prompt recall and
 * the New session Send gate. Pure, so it is tested without a browser.
 */

const id = z.string().min(1).max(256);

/** Read-only: Git-tracked file paths of one trusted project, for mentions. */
export const composerCommands = [
  z.object({
    type: z.literal("project-files-query"),
    projectId: id,
    query: z.string().max(256),
    limit: z.number().int().min(1).max(20).default(20),
  }),
] as const;

/** What `project-files-query` answers. Paths are project-relative with "/". */
export interface ProjectFilesResult {
  files: string[];
  /** Why the list is empty or incomplete, in words for the owner. */
  reason: string | null;
  /** The listing stopped at its cap, so some files cannot be found. */
  truncated: boolean;
  source: "git" | "folder" | "none";
}

/** An "@" token the caret is at the end of. */
export interface Mention {
  /** Index of the "@". */
  start: number;
  /** Index just past the token: the caret. */
  end: number;
  query: string;
}

/**
 * The mention being typed at the caret: an "@" at the start of the text or
 * after whitespace or an opening bracket or quote, followed by path
 * characters up to the caret. An "@" inside a word or an e-mail address is
 * not one.
 */
export function mentionAt(text: string, caret: number): Mention | null {
  if (caret < 1 || caret > text.length) return null;
  let start = caret - 1;
  while (start >= 0 && !/[\s@]/.test(text[start])) start--;
  if (start < 0 || text[start] !== "@") return null;
  if (start > 0 && !/[\s([{"'`]/.test(text[start - 1])) return null;
  const query = text.slice(start + 1, caret);
  if (query.length > 256) return null;
  return { start, end: caret, query };
}

/** A path as message text; one with spaces goes in backticks. */
export function pathText(path: string): string {
  return /\s/.test(path) ? `\`${path}\`` : path;
}

export interface TextEdit {
  text: string;
  caret: number;
}

/**
 * Replaces `start..end` with `insertion`, separated from the neighbouring
 * text by one space where there is none.
 */
export function insertText(
  text: string,
  start: number,
  end: number,
  insertion: string,
): TextEdit {
  const before = text.slice(0, start),
    after = text.slice(end);
  const lead = before && !/\s$/.test(before) ? " " : "";
  const trail = /^\s/.test(after) ? "" : " ";
  const inserted = `${lead}${insertion}${trail}`;
  return {
    text: `${before}${inserted}${after}`,
    caret: before.length + inserted.length,
  };
}

/** The chosen file's path in place of the "@token". */
export function applyMention(
  text: string,
  mention: Mention,
  path: string,
): TextEdit {
  return insertText(text, mention.start, mention.end, pathText(path));
}

const windowsPath = (p: string) => /^[a-zA-Z]:[\\/]/.test(p) || /^\\\\/.test(p);
const segments = (p: string) =>
  p
    .replace(/\\/g, "/")
    .split("/")
    .filter((s) => s && s !== ".");

/**
 * A dropped file's absolute path as the path a session can use: relative to
 * the project folder when it is inside one of `roots` (the folder as chosen
 * and as resolved), otherwise unchanged and marked outside. The project
 * folder itself is ".".
 */
export function droppedPath(
  absolute: string,
  roots: Array<string | null | undefined>,
): { path: string; outside: boolean } {
  const fold = (s: string) => (windowsPath(absolute) ? s.toLowerCase() : s);
  const file = segments(absolute);
  if (!file.includes(".."))
    for (const root of roots) {
      if (!root || windowsPath(root) !== windowsPath(absolute)) continue;
      const base = segments(root);
      if (
        !base.length ||
        base.length > file.length ||
        base.some((s, i) => fold(s) !== fold(file[i]))
      )
        continue;
      return { path: file.slice(base.length).join("/") || ".", outside: false };
    }
  return { path: absolute, outside: true };
}

/**
 * The text for several dropped or pasted files and how many of them lie
 * outside the project. Files without a path on disk are counted, not added.
 */
export function droppedFilesText(
  absolutePaths: string[],
  roots: Array<string | null | undefined>,
): { text: string; outside: number; missing: number } {
  const parts: string[] = [];
  // Without a known project folder nothing can be called outside it.
  const known = roots.some(Boolean);
  let outside = 0,
    missing = 0;
  for (const absolute of absolutePaths) {
    if (!absolute) {
      missing++;
      continue;
    }
    const dropped = droppedPath(absolute, roots);
    if (dropped.outside && known) outside++;
    const text = pathText(dropped.path);
    if (!parts.includes(text)) parts.push(text);
  }
  return { text: parts.join(" "), outside, missing };
}

export const outsideProjectNote = (count: number) =>
  `${count === 1 ? "That file is" : `${count} of those files are`} outside the project folder. Sessions work in their own copy of the project and may not be able to read ${count === 1 ? "it" : "them"}.`;

export const noPathNote = (count: number) =>
  count === 1
    ? "That item has no file on disk, so it was not added."
    : `${count} items have no file on disk, so they were not added.`;

export const pastedImageNote =
  "A pasted image cannot be attached. Save it in the project and add its path instead.";

/**
 * One step through earlier messages (`history`, newest last). `index` is the
 * message shown now, or null when none is. Stepping back stops at the
 * oldest; stepping forward past the newest returns to an empty composer.
 * Null means there is nowhere to go, so the key keeps its usual meaning.
 */
export function recallStep(
  history: readonly string[],
  index: number | null,
  direction: "back" | "forward",
): { index: number | null; text: string } | null {
  if (!history.length) return null;
  if (direction === "back") {
    const next = index === null ? history.length - 1 : index - 1;
    if (next < 0 || next >= history.length) return null;
    return { index: next, text: history[next] };
  }
  if (index === null) return null;
  const next = index + 1;
  return next >= history.length
    ? { index: null, text: "" }
    : { index: next, text: history[next] };
}

/** Earlier messages worth recalling: non-empty, without immediate repeats. */
export function recallHistory(messages: readonly string[]): string[] {
  const history: string[] = [];
  for (const message of messages) {
    const text = message.trim();
    if (text && history[history.length - 1] !== text) history.push(text);
  }
  return history;
}

/**
 * Whether the New session page lets a message be sent. Readiness reaches the
 * page up to two seconds late, so an empty list only blocks after it has
 * been read again.
 */
export function sendGate(input: {
  loaded: boolean;
  readyRoutes: number;
  rechecked: boolean;
}): "ready" | "checking" | "blocked" {
  if (!input.loaded || input.readyRoutes > 0) return "ready";
  return input.rechecked ? "blocked" : "checking";
}

export const noCoordinatorReason =
  "No provider can coordinate yet. Qualify Codex or Claude Code under Providers, then start the session. Your message stays here.";
