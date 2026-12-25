/**
 * The attention signal: what waits on the owner now, what newly waits and
 * what just finished, derived from thread summaries and legacy runs. The
 * main process (apps/desktop/attention.ts) turns it into notifications, the
 * badge and the keep-awake hold. Labels are Topsl's own fixed words, for
 * another agent tool with the name it is listed under; no message, prompt or
 * file text ever enters a notice.
 */
import type { AgentToolActivity } from "./tool-signals";

export interface AttentionSettings {
  /** Notify when a session newly waits on the owner, and show the badge. */
  needsYou: boolean;
  /** Notify when running work finishes. */
  finished: boolean;
  /** Keep the computer from idle sleep while work runs. */
  keepAwake: boolean;
}

export const attentionPreferenceId = "attention";

export const defaultAttentionSettings: AttentionSettings = {
  needsYou: true,
  finished: true,
  keepAwake: false,
};

/** The stored settings, with the default for anything missing or malformed. */
export function readAttentionSettings(value: unknown): AttentionSettings {
  const stored =
    value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};
  const pick = (key: keyof AttentionSettings) =>
    typeof stored[key] === "boolean"
      ? (stored[key] as boolean)
      : defaultAttentionSettings[key];
  return {
    needsYou: pick("needsYou"),
    finished: pick("finished"),
    keepAwake: pick("keepAwake"),
  };
}

export interface AttentionThread {
  threadId: string;
  state: string;
  needsYou: string | null;
}

export interface AttentionProject {
  projectId: string;
  projectName: string;
  /** Every thread of the project that waits, including ones not listed. */
  needsYou: number;
  threads: AttentionThread[];
}

export interface AttentionRun {
  id: string;
  projectId: string;
}

/** An open terminal of another agent tool, with what the tool says it does. */
export interface AttentionTool {
  id: string;
  projectId: string;
  name: string;
  activity: AgentToolActivity | null;
  failed: boolean;
}

export interface AttentionSnapshot {
  projects: AttentionProject[];
  /** Absent while nothing is known of them. */
  tools?: AttentionTool[];
  /** Legacy runs awaiting approval; null while the service has not said. */
  awaitingApproval: AttentionRun[] | null;
}

export type AttentionKind = "needs-you" | "finished";

export interface AttentionNotice {
  /** Null only for a summary that spans several projects. */
  projectId: string | null;
  projectName: string;
  threadId: string | null;
  kind: AttentionKind;
  label: string;
}

/** Thread states in which Topsl is doing work on its own. */
const workingStates = new Set([
  "planning",
  "running",
  "reviewing",
  "active",
  "stopping",
]);
/** A loop between wake-ups: it resumes by itself, so it also holds the computer awake. */
const scheduledStates = new Set(["monitoring"]);
const finishedLabels: Record<string, string> = {
  completed: "Finished",
  accepted: "Finished",
  // A session whose queued work ended falls back to plain discussion.
  discussion: "Finished",
  stopped: "Stopped",
  cancelled: "Stopped",
  failed: "Failed",
};
export const approvalLabel = "Approve";

/**
 * The notices one read raises over the read before it. With no earlier read
 * (the first after unlock) nothing is raised, and a project or the run list
 * seen for the first time is likewise only a baseline. A wait is raised when
 * its label appears or changes, so the same wait is never raised twice and
 * one that clears and returns is raised again.
 */
export function diffAttention(
  previous: AttentionSnapshot | null,
  current: AttentionSnapshot,
): AttentionNotice[] {
  if (!previous) return [];
  const notices: AttentionNotice[] = [];
  const earlier = new Map(previous.projects.map((p) => [p.projectId, p]));
  const names = new Map(
    current.projects.map((p) => [p.projectId, p.projectName]),
  );
  for (const project of current.projects) {
    const before = earlier.get(project.projectId);
    if (!before) continue;
    const threads = new Map(before.threads.map((t) => [t.threadId, t]));
    for (const thread of project.threads) {
      const was = threads.get(thread.threadId);
      const base = {
        projectId: project.projectId,
        projectName: project.projectName,
        threadId: thread.threadId,
      };
      if (thread.needsYou) {
        if (was?.needsYou !== thread.needsYou)
          notices.push({
            ...base,
            kind: "needs-you",
            label: thread.needsYou,
          });
      } else if (
        was &&
        !was.needsYou &&
        workingStates.has(was.state) &&
        finishedLabels[thread.state]
      )
        notices.push({
          ...base,
          kind: "finished",
          label: finishedLabels[thread.state],
        });
    }
  }
  if (previous.awaitingApproval && current.awaitingApproval) {
    const known = new Set(previous.awaitingApproval.map((r) => r.id));
    for (const run of current.awaitingApproval)
      if (!known.has(run.id) && names.has(run.projectId))
        notices.push({
          projectId: run.projectId,
          projectName: names.get(run.projectId)!,
          threadId: null,
          kind: "needs-you",
          label: approvalLabel,
        });
  }
  if (previous.tools) {
    const known = new Map(previous.tools.map((t) => [t.id, t.activity]));
    for (const tool of current.tools ?? []) {
      const before = known.get(tool.id),
        projectName = names.get(tool.projectId);
      if (before === tool.activity || !projectName) continue;
      const base = {
        projectId: tool.projectId,
        projectName,
        threadId: null,
      };
      if (tool.activity === "waiting")
        notices.push({
          ...base,
          kind: "needs-you",
          label: `${tool.name} is waiting for you`,
        });
      else if (tool.activity === "ready" && before === "working")
        notices.push({
          ...base,
          kind: "finished",
          label: tool.failed
            ? `${tool.name} stopped with an error`
            : `${tool.name} is done`,
        });
    }
  }
  return notices;
}

/** How many sessions, approvals and tools wait on the owner now: the badge number. */
export function waitingCount(snapshot: AttentionSnapshot | null): number {
  if (!snapshot) return 0;
  return (
    snapshot.projects.reduce((sum, p) => sum + p.needsYou, 0) +
    (snapshot.awaitingApproval?.length ?? 0) +
    (snapshot.tools?.filter((t) => t.activity === "waiting").length ?? 0)
  );
}

/** Whether any listed thread or tool is working, or will resume by itself. */
export function threadsWorking(snapshot: AttentionSnapshot | null): boolean {
  return (
    !!snapshot &&
    (!!snapshot.tools?.some((t) => t.activity === "working") ||
      snapshot.projects.some((p) =>
        p.threads.some(
          (t) =>
            !t.needsYou &&
            (workingStates.has(t.state) || scheduledStates.has(t.state)),
        ),
      ))
  );
}

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

/**
 * At most `limit` notices as they are; more become one summary, which names
 * a project only when every notice belongs to it.
 */
export function coalesceNotices(
  notices: AttentionNotice[],
  limit = 3,
): AttentionNotice[] {
  if (notices.length <= limit) return notices;
  const waiting = notices.filter((n) => n.kind === "needs-you").length;
  const finished = notices.length - waiting;
  const projects = new Set(notices.map((n) => n.projectId));
  const single = projects.size === 1 ? notices[0] : null;
  return [
    {
      projectId: single?.projectId ?? null,
      projectName: single?.projectName ?? "Topsl",
      threadId: null,
      kind: waiting ? "needs-you" : "finished",
      label: [
        waiting
          ? plural(waiting, "session needs you", "sessions need you")
          : "",
        finished ? `${finished} finished` : "",
      ]
        .filter(Boolean)
        .join(", "),
    },
  ];
}

/** The notices the owner's settings let through. */
export function allowedNotices(
  notices: AttentionNotice[],
  settings: AttentionSettings,
): AttentionNotice[] {
  return notices.filter((n) =>
    n.kind === "needs-you" ? settings.needsYou : settings.finished,
  );
}

/** Record kinds whose change can alter a thread's state or what it waits on. */
const threadKinds = new Set([
  "orch-conversation",
  "orch-session",
  "goal",
  "loop-run",
  "project",
]);

/**
 * Whether a `changes` page can have altered the thread lists. A page whose
 * shape is not understood counts, so a read is never wrongly skipped.
 */
export function changesTouchThreads(page: unknown): boolean {
  const events = (page as { events?: unknown } | null)?.events;
  if (!Array.isArray(events)) return true;
  return events.some(
    (e) => typeof e?.kind !== "string" || threadKinds.has(e.kind),
  );
}

/** The snapshot a `coordinator-threads` reply describes. */
export function attentionSnapshot(
  projects: Array<{ id: string; name: string }>,
  lists: unknown,
  awaitingApproval: AttentionRun[] | null,
): AttentionSnapshot {
  const names = new Map(projects.map((p) => [p.id, p.name]));
  const read: AttentionProject[] = [];
  for (const list of Array.isArray(lists) ? lists : []) {
    if (typeof list?.projectId !== "string" || !names.has(list.projectId))
      continue;
    const threads: AttentionThread[] = (
      Array.isArray(list.threads) ? list.threads : []
    )
      .filter((t: any) => typeof t?.threadId === "string")
      .map((t: any) => ({
        threadId: t.threadId,
        state: typeof t.state === "string" ? t.state : "",
        needsYou:
          typeof t.needsYou === "string" && t.needsYou ? t.needsYou : null,
      }));
    read.push({
      projectId: list.projectId,
      projectName: names.get(list.projectId)!,
      needsYou:
        typeof list.needsYou === "number"
          ? list.needsYou
          : threads.filter((t) => t.needsYou).length,
      threads,
    });
  }
  return { projects: read, awaitingApproval };
}
