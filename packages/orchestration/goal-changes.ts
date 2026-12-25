import { hash, now, stable } from "../domain/invariants";
import type { LoopCheckpoint, LoopRun } from "../domain/recursive-loops";
import type { Goal, GoalCommit } from "../domain/role-groups";
import type { Project } from "../domain/types";
import type { Store } from "../persistence/store";
import { candidateFileDiff } from "../workflows/candidate-diff";
import type { CandidateSnapshot } from "../workflows/candidates";
import {
  commitAppliedFiles,
  commitMessageFrom,
  commitPreview,
  type AppliedFile,
} from "../workspace/git-commit";

/**
 * Owner-facing reads and the one Git write around a goal's changes: the line
 * diff of its candidate, and the commit of files Topsl applied.
 */

function required<T>(store: Store, kind: string, id: string, what: string): T {
  const value = store.get<T>(kind, id);
  if (!value) throw new Error(`That ${what} no longer exists.`);
  return value;
}

/** A goal that belongs to a project that still exists. */
function ownedGoal(store: Store, goalId: string) {
  const goal = required<Goal>(store, "goal", goalId, "goal");
  const project = required<Project>(
    store,
    "project",
    goal.projectId,
    "project",
  );
  return { goal, project };
}

/** A candidate, only when it is stored under the given project. */
function candidateOf(store: Store, projectId: string, candidateId: string) {
  const candidate = required<CandidateSnapshot>(
    store,
    "candidate",
    candidateId,
    "version of the files",
  );
  if (candidate.projectId !== projectId)
    throw new Error("That change belongs to another project.");
  return candidate;
}

/**
 * One file's diff between a goal's baseline and its current candidate. The
 * baseline can be an earlier goal's accepted result, so ownership is checked
 * through the goal's project rather than a shared workflow id.
 */
export function goalFileDiff(store: Store, goalId: string, filePath: string) {
  const { goal } = ownedGoal(store, goalId);
  if (!goal.candidateId || !goal.baselineCandidateId)
    throw new Error("This goal has no changes to show yet.");
  const baseline = candidateOf(store, goal.projectId, goal.baselineCandidateId),
    candidate = candidateOf(store, goal.projectId, goal.candidateId);
  return {
    goalId: goal.id,
    projectId: goal.projectId,
    baseCandidateId: baseline.id,
    candidateId: candidate.id,
    file: candidateFileDiff(store, baseline, candidate, filePath),
  };
}

/**
 * One file's diff between the content a loop started from and its accepted
 * checkpoint. Both checkpoints must be this run's own.
 */
export function loopCheckpointDiff(
  store: Store,
  runId: string,
  filePath: string,
) {
  const run = required<LoopRun>(store, "loop-run", runId, "loop");
  required<Project>(store, "project", run.projectId, "project");
  if (!run.acceptedCheckpointId || !run.publicationBaseCheckpointId)
    throw new Error("This loop has no accepted changes to show yet.");
  const checkpoint = (id: string) => {
    const value = required<LoopCheckpoint>(
      store,
      "loop-checkpoint",
      id,
      "checkpoint",
    );
    if (value.runId !== run.id || value.projectId !== run.projectId)
      throw new Error("That checkpoint belongs to another loop.");
    return value;
  };
  const base = checkpoint(run.publicationBaseCheckpointId),
    head = checkpoint(run.acceptedCheckpointId);
  const baseline = candidateOf(store, run.projectId, base.candidateId),
    candidate = candidateOf(store, run.projectId, head.candidateId);
  return {
    runId: run.id,
    projectId: run.projectId,
    baseCandidateId: baseline.id,
    candidateId: candidate.id,
    file: candidateFileDiff(store, baseline, candidate, filePath),
  };
}

export interface GoalCommitReview {
  goalId: string;
  projectId: string;
  objective: string;
  candidateId: string;
  root: string;
  branch: string | null;
  detached: boolean;
  head: string | null;
  files: Array<{ path: string; change: "added" | "modified" | "deleted" }>;
  /** The message to confirm; the suggestion when none was given. */
  message: string;
  problems: string[];
  /** Covers everything above except `problems`. */
  digest: string;
}

export interface GoalCommitOptions {
  gitExecutable?: string;
  env?: Record<string, string>;
}

/**
 * What committing a goal's applied files would do. It reads the folder and
 * Git and changes nothing. The applied files are those the application
 * recorded, each with the hash of the candidate Topsl wrote.
 */
export async function goalCommitReview(
  store: Store,
  goalId: string,
  message: string | null,
  options: GoalCommitOptions = {},
): Promise<GoalCommitReview & { applied: AppliedFile[] }> {
  const { goal, project } = ownedGoal(store, goalId);
  const application = goal.application;
  if (!application || application.state !== "applied")
    throw new Error(
      "Only a result that was applied to the project folder can be committed.",
    );
  const problems: string[] = [];
  if (application.commit)
    problems.push(
      `These files were already committed from Topsl as ${application.commit.id.slice(0, 12)}.`,
    );
  if (application.root !== project.realPath)
    problems.push(
      "The project was relinked to another folder after this result was applied.",
    );
  const candidate = candidateOf(store, goal.projectId, application.candidateId);
  const hashes = new Map(candidate.files.map((f) => [f.path, f.hash]));
  const applied: AppliedFile[] = application.files.map((f) => ({
    path: f.path,
    change: f.change,
    hash: f.change === "deleted" ? null : (hashes.get(f.path) ?? null),
  }));
  const unknown = applied.filter((f) => f.change !== "deleted" && !f.hash);
  if (unknown.length)
    problems.push(
      `Topsl has no record of what it wrote for ${unknown.map((f) => f.path).join(", ")}.`,
    );
  const preview = await commitPreview({
    root: application.root,
    files: applied,
    ...options,
  });
  const body = {
    goalId: goal.id,
    projectId: goal.projectId,
    objective: goal.objective,
    candidateId: application.candidateId,
    root: preview.root,
    branch: preview.branch,
    detached: preview.detached,
    head: preview.head,
    files: preview.files,
    message: (message ?? commitMessageFrom(goal.objective)).trim(),
  };
  return {
    ...body,
    problems: [...problems, ...preview.problems],
    digest: hash(stable(body)),
    applied,
  };
}

/**
 * Makes the commit the owner confirmed. The folder, branch, commit, files
 * and message are checked against the confirmed digest first, so anything
 * that changed since the dialog refuses instead of committing something
 * else.
 */
export async function commitGoal(
  store: Store,
  input: { goalId: string; message: string; digest: string },
  options: GoalCommitOptions = {},
): Promise<GoalCommit> {
  const review = await goalCommitReview(
    store,
    input.goalId,
    input.message,
    options,
  );
  if (review.problems.length) throw new Error(review.problems.join(" "));
  if (review.digest !== input.digest)
    throw new Error(
      "The commit confirmation is stale. Review the files and message again.",
    );
  const result = await commitAppliedFiles({
    root: review.root,
    files: review.applied,
    message: review.message,
    ...options,
  });
  return {
    id: result.commit,
    branch: result.branch,
    message: review.message,
    files: result.files,
    ...(result.interrupted ? { interrupted: true } : {}),
    by: "local-user",
    at: now(),
  };
}
