import os from "node:os";
import path from "node:path";
import { mkdir } from "node:fs/promises";
import { exists, runFile } from "../platform/system";
import { gitProgram } from "./managed";

/**
 * Git worktrees that other agent tools work in (docs/Topsl_Design.md §5.14).
 * Creating one adds a branch and worktree metadata to the project's
 * repository and touches none of the project's files. A copy that holds work
 * Git would lose is not removed.
 */
const git = async (cwd: string, args: string[], timeout = 15_000) =>
  runFile(
    await gitProgram(),
    [
      // The repository's hooks and file monitor are programs of its own.
      "-c",
      `core.hooksPath=${os.devNull}`,
      "-c",
      "core.fsmonitor=false",
      // Git's own refusal to remove a worktree with new files goes by this.
      "-c",
      "status.showUntrackedFiles=normal",
      ...args,
    ],
    { cwd, timeout },
  );
const slug = (text: string, fallback: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32)
    .replace(/-+$/, "") || fallback;

export interface CopyPlan {
  root: string;
  /** The project's folder inside the worktree. */
  folder: string;
  branch: string;
  base: string;
}

/** Whether a folder is in a Git repository with a commit, so that it can be copied. */
export const canCopy = (project: string): Promise<boolean> =>
  git(project, ["rev-parse", "--verify", "HEAD^{commit}"]).then(
    () => true,
    () => false,
  );
/** Where a copy of the project would go; refused when Git has no commit to copy. */
export async function planToolCopy(input: {
  project: string;
  projectName: string;
  toolName: string;
  directory: string;
  id: string;
}): Promise<CopyPlan> {
  let base: string, prefix: string;
  try {
    // Git ends the folder with a slash, which a tool would see in its path.
    prefix = (await git(input.project, ["rev-parse", "--show-prefix"])).replace(
      /\/?\r?\n$/,
      "",
    );
  } catch {
    throw new Error(
      "A copy needs a Git repository, and this project folder is not in one. Open the tool in the project folder instead.",
    );
  }
  try {
    base = (
      await git(input.project, ["rev-parse", "--verify", "HEAD^{commit}"])
    ).trim();
  } catch {
    throw new Error(
      "A copy starts from the last commit, and this repository has none yet.",
    );
  }
  const suffix = input.id.replace(/[^a-z0-9]/gi, "").slice(0, 8),
    tool = slug(input.toolName, "tool"),
    root = path.join(
      input.directory,
      `${slug(input.projectName, "project")}-${tool}-${suffix}`,
    );
  return {
    root,
    folder: path.join(root, prefix),
    branch: `topsl/${tool}-${suffix}`,
    base,
  };
}

export async function addToolCopy(
  project: string,
  plan: CopyPlan,
): Promise<void> {
  await mkdir(path.dirname(plan.root), { recursive: true, mode: 0o700 });
  if (await exists(plan.root))
    throw new Error("The folder for this copy already exists.");
  await git(
    project,
    ["worktree", "add", "-b", plan.branch, "--", plan.root, plan.base],
    180_000,
  );
  if (!(await exists(plan.folder)))
    throw new Error(
      "The last commit does not contain this project folder. Commit it first, or open the tool in the project folder.",
    );
}

/** How many commits the copy's branch has of its own; none if it was deleted. */
export async function copyCommits(
  cwd: string,
  copy: Pick<CopyPlan, "branch" | "base">,
): Promise<number> {
  const ref = `refs/heads/${copy.branch}`;
  if (!(await git(cwd, ["for-each-ref", "--count=1", ref])).trim()) return 0;
  return Number(
    (await git(cwd, ["rev-list", "--count", `${copy.base}..${ref}`])).trim(),
  );
}

/** What the copy holds that Git would lose with it. */
export async function inspectToolCopy(
  copy: Pick<CopyPlan, "root">,
): Promise<{ uncommitted: number; unnamed: boolean }> {
  const [status, holders] = await Promise.all([
    git(copy.root, [
      "--no-optional-locks",
      "status",
      "--porcelain=v1",
      "-z",
      "--no-renames",
    ]),
    // A commit made on no branch would be lost with the worktree.
    git(copy.root, [
      "for-each-ref",
      "--count=1",
      "--contains",
      "HEAD",
      "refs/heads",
      "refs/remotes",
      "refs/tags",
    ]),
  ]);
  return {
    uncommitted: status.split("\0").filter(Boolean).length,
    unnamed: !holders.trim(),
  };
}

/**
 * Deletes the worktree, then its branch if that has no commits of its own.
 * Nothing is forced once a tool could work in the copy, so Git itself also
 * refuses changed or new files.
 */
export async function removeToolCopy(
  project: string,
  copy: Pick<CopyPlan, "root" | "branch" | "base">,
  /** Its creation was cut short, so no tool ever worked in it. */
  unfinished = false,
): Promise<void> {
  const present = await exists(copy.root);
  await git(
    project,
    [
      "worktree",
      "remove",
      // Once for its missing files, once for the lock Git holds while making it.
      ...(unfinished ? ["--force", "--force"] : []),
      "--",
      copy.root,
    ],
    180_000,
  ).catch((error) => {
    // With the folder gone, only Git's record of it was left to remove.
    if (present) throw error;
  });
  if (!(await copyCommits(project, copy)))
    // `-d` also keeps a branch that is in use elsewhere.
    await git(project, ["branch", "-d", "--", copy.branch]).catch(() => {});
}
