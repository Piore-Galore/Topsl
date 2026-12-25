import { execFile } from "node:child_process";
import { readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { hash } from "../domain/invariants";
import { exists, isWithin, nativeEnvironment } from "../platform/system";

/**
 * Topsl's only Git write: one commit of files Topsl itself applied. Git runs
 * with argument arrays and no shell, never prompts, and is stopped after a
 * timeout. The repository's own hooks run; nothing here skips them, pushes,
 * or touches a path outside the applied list.
 */

export interface AppliedFile {
  path: string;
  change: "added" | "modified" | "deleted";
  /** The content hash Topsl wrote; null for a deleted file. */
  hash: string | null;
}

export interface CommitPreview {
  root: string;
  /** The checked-out branch, or null on a detached HEAD. */
  branch: string | null;
  detached: boolean;
  /** Short id of the current commit; null before the first commit. */
  head: string | null;
  /** The applied files that differ from the last commit. */
  files: Array<{ path: string; change: AppliedFile["change"] }>;
  problems: string[];
}

export interface GitCommitOptions {
  root: string;
  files: AppliedFile[];
  gitExecutable?: string;
  /** Extra environment for Git, used by tests to isolate configuration. */
  env?: Record<string, string>;
  timeoutMs?: number;
}

/** Git refused or failed; `output` is what Git and its hooks printed. */
export class GitCommitError extends Error {
  constructor(
    message: string,
    readonly output: string,
  ) {
    super(message);
    this.name = "GitCommitError";
  }
}

// Errors reach the window through a 1,500-character limit.
const OUTPUT_LIMIT = 1200;

async function program(executable?: string): Promise<string> {
  return (
    executable ??
    (process.platform === "darwin" && (await exists("/opt/homebrew/bin/git"))
      ? "/opt/homebrew/bin/git"
      : "git")
  );
}

interface GitResult {
  ok: boolean;
  stdout: string;
  output: string;
  timedOut: boolean;
}

function git(
  executable: string,
  args: string[],
  options: {
    cwd: string;
    env?: Record<string, string>;
    timeoutMs?: number;
    input?: string;
  },
): Promise<GitResult> {
  return new Promise((resolve) => {
    const child = execFile(
      executable,
      args,
      {
        cwd: options.cwd,
        timeout: options.timeoutMs ?? 15_000,
        maxBuffer: 8_000_000,
        windowsHide: true,
        shell: false,
        encoding: "utf8",
        env: nativeEnvironment({
          GIT_TERMINAL_PROMPT: "0",
          // Paths are names, never patterns.
          GIT_LITERAL_PATHSPECS: "1",
          ...options.env,
        }),
      },
      (error, stdout, stderr) => {
        const text = [String(stderr), String(stdout)]
          .map((part) => part.trim())
          .filter(Boolean)
          .join("\n");
        resolve({
          ok: !error,
          stdout: String(stdout),
          // The end of the output is where a failing hook says why.
          output:
            text.length > OUTPUT_LIMIT
              ? `(${text.length - OUTPUT_LIMIT} earlier characters not shown) …${text.slice(-OUTPUT_LIMIT)}`
              : text,
          timedOut: !!error && (error as { killed?: boolean }).killed === true,
        });
      },
    );
    child.stdin?.on("error", () => {});
    child.stdin?.end(options.input ?? "");
  });
}

/** `git status --porcelain=v1 -z` as a map from path to its two status letters. */
function parseStatus(output: string): Map<string, string> {
  const fields = output.split("\0");
  const entries = new Map<string, string>();
  for (let index = 0; index < fields.length; index++) {
    const entry = fields[index];
    if (entry.length <= 3) continue;
    const code = entry.slice(0, 2);
    entries.set(entry.slice(3), code);
    // A rename or copy is followed by the path it came from.
    if (/[RC]/.test(code)) {
      const origin = fields[++index];
      if (origin) entries.set(origin, "D ");
    }
  }
  return entries;
}

const list = (paths: string[], limit = 8) =>
  `${paths.slice(0, limit).join(", ")}${paths.length > limit ? `, and ${paths.length - limit} more` : ""}`;

interface Inspection extends CommitPreview {
  /** Applied paths Git does not track yet. */
  untracked: string[];
}

async function inspect(options: GitCommitOptions): Promise<Inspection> {
  const executable = await program(options.gitExecutable);
  const run = (args: string[]) =>
    git(executable, args, { cwd: options.root, env: options.env });
  const result: Inspection = {
    root: options.root,
    branch: null,
    detached: false,
    head: null,
    files: [],
    problems: [],
    untracked: [],
  };
  const top = await run(["rev-parse", "--show-toplevel"]);
  if (!top.ok) {
    result.problems.push("The project folder is not a Git repository.");
    return result;
  }
  const same = async (a: string, b: string) =>
    (await realpath(a).catch(() => a)) === (await realpath(b).catch(() => b));
  if (!(await same(top.stdout.trim(), options.root))) {
    result.problems.push(
      "The project folder is inside a larger Git repository. Topsl commits only when the folder is the top of its repository.",
    );
    return result;
  }
  const branch = await run(["symbolic-ref", "--quiet", "--short", "HEAD"]);
  result.branch = branch.ok ? branch.stdout.trim() || null : null;
  result.detached = !result.branch;
  const head = await run([
    "rev-parse",
    "--verify",
    "--quiet",
    "--short",
    "HEAD",
  ]);
  result.head = head.ok ? head.stdout.trim() || null : null;

  const gitDir = (await run(["rev-parse", "--absolute-git-dir"])).stdout.trim();
  const inProgress: Array<[string, string]> = [
    ["MERGE_HEAD", "A merge is in progress."],
    ["rebase-merge", "A rebase is in progress."],
    ["rebase-apply", "A rebase is in progress."],
    ["CHERRY_PICK_HEAD", "A cherry-pick is in progress."],
    ["REVERT_HEAD", "A revert is in progress."],
  ];
  for (const [marker, text] of inProgress)
    if (gitDir && (await exists(path.join(gitDir, marker)))) {
      result.problems.push(`${text} Finish or abort it in Git, then commit.`);
      break;
    }

  const name = await run(["config", "--get", "user.name"]),
    email = await run(["config", "--get", "user.email"]);
  if (!name.stdout.trim() || !email.stdout.trim())
    result.problems.push(
      "Git has no author name or email for this folder. Set user.name and user.email in Git, then commit.",
    );

  const changed: string[] = [];
  for (const file of options.files) {
    const target = path.resolve(options.root, file.path);
    if (target === options.root || !isWithin(options.root, target)) {
      changed.push(file.path);
      continue;
    }
    if (file.change === "deleted" || file.hash === null) {
      if (
        await stat(target).then(
          () => true,
          () => false,
        )
      )
        changed.push(file.path);
      continue;
    }
    const bytes = await readFile(target).catch(() => null);
    if (!bytes || hash(bytes) !== file.hash) changed.push(file.path);
  }
  if (changed.length)
    result.problems.push(
      `${changed.length === 1 ? "A file" : "Some files"} changed after Topsl applied ${changed.length === 1 ? "it" : "them"} (${list(changed)}). Topsl commits only what it wrote; commit in Git instead.`,
    );

  const status = await run([
    "status",
    "--porcelain=v1",
    "-z",
    "--untracked-files=all",
    "--ignored=matching",
  ]);
  if (!status.ok) {
    result.problems.push(
      `Git could not report the folder's state: ${status.output}`,
    );
    return result;
  }
  const entries = parseStatus(status.stdout);
  const ignoredRoots = [...entries]
    .filter(([, code]) => code === "!!")
    .map(([p]) => p);
  const ignored: string[] = [];
  for (const file of options.files) {
    const code = entries.get(file.path);
    if (code && code !== "!!") {
      result.files.push({ path: file.path, change: file.change });
      if (code === "??") result.untracked.push(file.path);
    } else if (
      file.change !== "deleted" &&
      ignoredRoots.some(
        (root) =>
          root === file.path ||
          (root.endsWith("/") && file.path.startsWith(root)),
      )
    )
      ignored.push(file.path);
  }
  if (ignored.length)
    result.problems.push(
      `Git ignores ${list(ignored)}, so Topsl cannot commit ${ignored.length === 1 ? "it" : "them"}.`,
    );
  if (!result.files.length && !ignored.length)
    result.problems.push(
      "There is nothing to commit: the applied files already match the last commit.",
    );
  return result;
}

/** What a commit of the applied files would contain. It changes nothing. */
export async function commitPreview(
  options: GitCommitOptions,
): Promise<CommitPreview> {
  const { untracked: _, ...preview } = await inspect(options);
  return preview;
}

/**
 * Commits exactly the applied files that are still as Topsl wrote them.
 * Anything else staged or changed in the folder is left as it was. Hooks run
 * as the repository configured them; when one fails its output is reported
 * and nothing is retried.
 */
export async function commitAppliedFiles(
  options: GitCommitOptions & { message: string },
): Promise<{
  commit: string;
  branch: string | null;
  files: string[];
  output: string;
  /** Git made the commit but was stopped before it finished. */
  interrupted: boolean;
}> {
  const message = options.message.trim();
  if (!message) throw new Error("A commit needs a message.");
  const state = await inspect(options);
  if (state.problems.length) throw new Error(state.problems.join(" "));
  const executable = await program(options.gitExecutable);
  const pathspec = (paths: string[]) => paths.map((p) => `${p}\0`).join("");
  const fromStdin = ["--pathspec-from-file=-", "--pathspec-file-nul"];
  const run = (args: string[], input?: string, timeoutMs?: number) =>
    git(executable, args, {
      cwd: options.root,
      env: options.env,
      input,
      timeoutMs,
    });
  // `commit --only` needs a path to be known to Git, so new files are added
  // first; that touches the index for these paths alone.
  if (state.untracked.length) {
    const added = await run(["add", ...fromStdin], pathspec(state.untracked));
    if (!added.ok)
      throw new GitCommitError(
        `Git could not add the new files. ${added.output}`,
        added.output,
      );
  }
  const head = async () => {
    const read = await run(["rev-parse", "--verify", "--quiet", "HEAD"]);
    return read.ok ? read.stdout.trim() || null : null;
  };
  const before = await head();
  const committed = await run(
    ["commit", "--only", "-m", message, ...fromStdin],
    pathspec(state.files.map((f) => f.path)),
    options.timeoutMs ?? 120_000,
  );
  // Git can be stopped after it made the commit, while a post-commit hook or
  // its own housekeeping still runs. Undoing the index then would stage the
  // files just committed for deletion, so HEAD decides what happened.
  const made = committed.ok || (await head()) !== before;
  if (!made) {
    // Put the index back as it was for the files this call added.
    if (state.untracked.length)
      await run(
        ["rm", "--cached", "--quiet", ...fromStdin],
        pathspec(state.untracked),
      );
    throw new GitCommitError(
      committed.timedOut
        ? `Git did not finish in time and was stopped. Nothing was committed.${committed.output ? `\n${committed.output}` : ""}`
        : `Git did not commit. ${committed.output || "It gave no reason."}`,
      committed.output,
    );
  }
  const id = await run(["rev-parse", "HEAD"]);
  if (!id.ok || !id.stdout.trim())
    throw new GitCommitError(
      "Git committed, but the new commit could not be read back.",
      id.output,
    );
  const names = await run([
    "diff-tree",
    "--root",
    "--no-commit-id",
    "--name-only",
    "-r",
    "-z",
    "HEAD",
  ]);
  return {
    commit: id.stdout.trim(),
    branch: state.branch,
    files: names.stdout.split("\0").filter(Boolean),
    output: committed.output,
    interrupted: !committed.ok,
  };
}

/** A one-line commit subject from a goal's objective. */
export function commitMessageFrom(objective: string): string {
  const line =
    objective
      .split("\n")
      .map((l) => l.trim())
      .find(Boolean) ?? "";
  return line.length > 72 ? `${line.slice(0, 71).trimEnd()}…` : line;
}
