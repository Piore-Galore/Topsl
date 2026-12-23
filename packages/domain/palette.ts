import type { ShortcutId } from "./shortcuts";
import { parseThreadId, type ThreadSummary } from "./threads";

/**
 * The command palette's rows and their ranking. Everything here is pure, so
 * the palette's behaviour is tested without a browser.
 */
export type PaletteKind = "action" | "project" | "session";

export interface PaletteItem {
  /** Unique among the rows: `action:…`, `project:<id>` or `thread:<project>:<thread>`. */
  id: string;
  kind: PaletteKind;
  label: string;
  /** The project a session belongs to, shown on its row. */
  detail?: string | null;
  /** What the owner needs to do next in a session, shown on its row. */
  needsYou?: string | null;
  shortcut?: ShortcutId;
  /** Words that find the row without being shown, such as a session's state. */
  keywords?: string;
  disabled?: boolean;
  projectId?: string;
  threadId?: string;
  updatedAt?: string;
}

const kindOrder: Record<PaletteKind, number> = {
  action: 0,
  project: 1,
  session: 2,
};
const kindNames = {
  session: "session",
  "goal-loop": "goal loop",
  endless: "endless loop",
} as const;

const wordStart = (text: string, index: number) =>
  index === 0 || !/[\p{L}\p{N}]/u.test(text[index - 1]);

/**
 * How well one word matches a text, or null when it does not. A whole match
 * beats a prefix, a prefix a word start, a word start any other substring,
 * and a substring letters merely in order ("nwses" for "New session").
 */
export function fuzzyScore(word: string, text: string): number | null {
  const needle = word.toLowerCase(),
    hay = text.toLowerCase();
  if (!needle) return 0;
  if (hay === needle) return 1000;
  const at = hay.indexOf(needle);
  if (at === 0) return 900 - Math.min(hay.length, 200) / 10;
  if (at > 0) {
    for (let i = at; i >= 0; i = hay.indexOf(needle, i + 1))
      if (wordStart(hay, i)) return 700 - Math.min(i, 200) / 10;
    return 500 - Math.min(at, 200) / 10;
  }
  // Letters in order: closer together and nearer word starts rank higher.
  let from = 0,
    gaps = 0,
    starts = 0,
    last = -1;
  for (const letter of needle) {
    const found = hay.indexOf(letter, from);
    if (found < 0) return null;
    if (last >= 0) gaps += found - last - 1;
    if (wordStart(hay, found)) starts++;
    last = found;
    from = found + 1;
  }
  return Math.max(1, 300 + starts * 20 - gaps * 4);
}

/** A row's score for a whole query: every word must match its label, project or keywords. */
export function paletteScore(item: PaletteItem, query: string): number | null {
  const words = query.trim().split(/\s+/).filter(Boolean);
  let total = 0;
  for (const word of words) {
    const label = fuzzyScore(word, item.label);
    // A match on the project name or a hidden keyword counts for less.
    const context = [item.detail, item.needsYou, item.keywords]
      .filter((text): text is string => !!text)
      .map((text) => fuzzyScore(word, text))
      .filter((score): score is number => score != null)
      .map((score) => score / 2);
    const best = Math.max(label ?? -1, ...context);
    if (best < 0) return null;
    total += best;
  }
  return words.length ? total / words.length : 0;
}

const newest = (a: PaletteItem, b: PaletteItem) =>
  (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "");

/**
 * The rows to show for a query. With no query: sessions waiting on the owner
 * (newest first), then everything else in the order given. With a query: the
 * best match first; equal matches keep waiting sessions ahead.
 */
export function rankPalette(
  items: PaletteItem[],
  query: string,
  limit = 60,
): PaletteItem[] {
  if (!query.trim()) {
    const waiting = items.filter((item) => item.needsYou).sort(newest);
    return [...waiting, ...items.filter((item) => !item.needsYou)].slice(
      0,
      limit,
    );
  }
  return items
    .map((item, index) => ({ item, index, score: paletteScore(item, query) }))
    .filter((entry) => entry.score != null)
    .sort(
      (a, b) =>
        b.score! - a.score! ||
        Number(!!b.item.needsYou) - Number(!!a.item.needsYou) ||
        kindOrder[a.item.kind] - kindOrder[b.item.kind] ||
        a.index - b.index,
    )
    .slice(0, limit)
    .map((entry) => entry.item);
}

export const threadItemId = (projectId: string, threadId: string) =>
  `thread:${projectId}:${threadId}`;

/**
 * The words that find a session besides its title: its kind as stored and as
 * shown ("goal-loop" and "goal loop"), and its state. The palette's rows and
 * the service's `project-threads-page` search both use this, so they agree.
 */
export const threadKeywords = (
  thread: Pick<ThreadSummary, "kind" | "state">,
): string => `${thread.kind} ${kindNames[thread.kind] ?? ""} ${thread.state}`;

/**
 * The service's session search: every word of the query must appear in the
 * session's title or its keywords. The project name is not searched here;
 * a caller that also matches on it leaves those words out (`olderSearchQuery`).
 */
export function threadMatchesQuery(
  thread: Pick<ThreadSummary, "title" | "kind" | "state">,
  query: string,
): boolean {
  const text = `${thread.title} ${threadKeywords(thread)}`.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => text.includes(word));
}

/**
 * The query to send for one project when searching past the sidebar's lists:
 * the words the palette would match on that project's name are left out,
 * because the service searches titles, kinds and states only. The palette
 * still ranks what comes back against the whole query.
 */
export function olderSearchQuery(query: string, projectName: string): string {
  return query
    .trim()
    .split(/\s+/)
    .filter((word) => word && fuzzyScore(word, projectName) == null)
    .join(" ");
}

export function threadItem(
  thread: ThreadSummary,
  projectName: string,
): PaletteItem {
  return {
    id: threadItemId(thread.projectId, thread.threadId),
    kind: "session",
    label: thread.title,
    detail: projectName,
    needsYou: thread.needsYou,
    keywords: threadKeywords(thread),
    projectId: thread.projectId,
    threadId: thread.threadId,
    updatedAt: thread.updatedAt,
  };
}

/** Project rows, then the sidebar's sessions and loops in sidebar order. */
export function navigationItems(
  projects: Array<{ id: string; name: string }>,
  threads: Record<string, { threads: ThreadSummary[] } | undefined>,
): PaletteItem[] {
  return [
    ...projects.map((project): PaletteItem => ({
      id: `project:${project.id}`,
      kind: "project",
      label: project.name,
      detail: "Project",
      projectId: project.id,
    })),
    ...projects.flatMap((project) =>
      (threads[project.id]?.threads ?? []).map((thread) =>
        threadItem(thread, project.name),
      ),
    ),
  ];
}

/** Adds rows found by a search, skipping any already listed. */
export function mergeItems(
  items: PaletteItem[],
  more: PaletteItem[],
): PaletteItem[] {
  const seen = new Set(items.map((item) => item.id));
  return [
    ...items,
    ...more.filter((item) => !seen.has(item.id) && seen.add(item.id)),
  ];
}

/** The highlighted row after a list key; the list wraps at both ends. */
export function moveActive(
  index: number,
  key: "ArrowDown" | "ArrowUp" | "Home" | "End",
  count: number,
): number {
  if (count <= 0) return -1;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  if (index < 0) return key === "ArrowDown" ? 0 : count - 1;
  return (index + (key === "ArrowDown" ? 1 : -1) + count) % count;
}

export interface ThreadPosition {
  projectId: string;
  threadId: string;
}

/** Every listed session and loop, in the sidebar's order. */
export function sidebarOrder(
  projects: Array<{ id: string }>,
  threads: Record<string, { threads: ThreadSummary[] } | undefined>,
): ThreadPosition[] {
  return projects.flatMap((project) =>
    (threads[project.id]?.threads ?? []).map((thread) => ({
      projectId: project.id,
      threadId: thread.threadId,
    })),
  );
}

/**
 * The session before or after the open one in sidebar order, wrapping at the
 * ends. With none open, next is the first and previous the last. Null when
 * there is nowhere else to go.
 */
export function adjacentThread(
  order: ThreadPosition[],
  current: { projectId: string; threadId: string | null } | null,
  step: 1 | -1,
): ThreadPosition | null {
  if (!order.length) return null;
  const at = current
    ? order.findIndex(
        (entry) =>
          entry.projectId === current.projectId &&
          entry.threadId === current.threadId,
      )
    : -1;
  if (at < 0) return step === 1 ? order[0] : order[order.length - 1];
  if (order.length === 1) return null;
  return order[(at + step + order.length) % order.length];
}

/**
 * Checks an `open-thread` event from the main process: the project must be
 * one Topsl lists, and the thread, when given, must be a thread ID. Null for
 * anything else, which the shell ignores.
 */
export function openThreadTarget(
  data: unknown,
  projectIds: string[],
): { projectId: string; threadId: string | null } | null {
  if (!data || typeof data !== "object") return null;
  const { projectId, threadId } = data as Record<string, unknown>;
  if (typeof projectId !== "string" || !projectIds.includes(projectId))
    return null;
  if (threadId == null) return { projectId, threadId: null };
  return parseThreadId(threadId)
    ? { projectId, threadId: threadId as string }
    : null;
}
