import { afterAll, afterEach, expect, test } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import {
  chmod,
  mkdir,
  mkdtemp,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { hash } from "../packages/domain/invariants";
import {
  GitCommitError,
  commitAppliedFiles,
  commitMessageFrom,
  commitPreview,
  type AppliedFile,
} from "../packages/workspace/git-commit";

// The machine's own Git configuration must not decide these results. Git for
// Windows refuses the null device here, and it may find that the temporary
// folder belongs to another account.
const settings = mkdtempSync(path.join(os.tmpdir(), "topsl-commit-config-"));
const env = {
  GIT_CONFIG_GLOBAL: path.join(settings, "gitconfig"),
  GIT_CONFIG_NOSYSTEM: "1",
};
writeFileSync(env.GIT_CONFIG_GLOBAL, "[safe]\n\tdirectory = *\n");
afterAll(() => rmSync(settings, { recursive: true, force: true }));
const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0))
    await rm(root, { recursive: true, force: true });
});

function git(root: string, ...args: string[]) {
  return execFileSync("git", args, {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

/** A repository with one commit holding keep.txt, old.txt and other.txt. */
async function repository(identity = true) {
  const root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), "topsl-commit-")),
  );
  roots.push(root);
  git(root, "init", "-q", "-b", "main");
  git(root, "config", "commit.gpgsign", "false");
  git(root, "config", "user.name", "Test Owner");
  git(root, "config", "user.email", "owner@example.test");
  await writeFile(path.join(root, "keep.txt"), "one\n");
  await writeFile(path.join(root, "old.txt"), "to be deleted\n");
  await writeFile(path.join(root, "other.txt"), "unrelated\n");
  git(root, "add", ".");
  git(root, "commit", "-q", "-m", "start");
  if (!identity) {
    git(root, "config", "--unset", "user.name");
    git(root, "config", "--unset", "user.email");
  }
  return root;
}

/** Writes what Topsl would have applied and returns its record. */
async function applied(root: string): Promise<AppliedFile[]> {
  await writeFile(path.join(root, "keep.txt"), "one\ntwo\n");
  await mkdir(path.join(root, "src"), { recursive: true });
  await writeFile(path.join(root, "src", "new[X]file.txt"), "new\n");
  await rm(path.join(root, "old.txt"));
  return [
    { path: "keep.txt", change: "modified", hash: hash("one\ntwo\n") },
    { path: "src/new[X]file.txt", change: "added", hash: hash("new\n") },
    { path: "old.txt", change: "deleted", hash: null },
  ];
}

test("commits only the applied files and leaves other staged and unstaged work alone", async () => {
  const root = await repository();
  const files = await applied(root);
  // The owner's own work: one staged change, one new staged file, one
  // untracked file whose name the applied path would match as a glob.
  await writeFile(path.join(root, "other.txt"), "staged by the owner\n");
  await writeFile(path.join(root, "mine.txt"), "mine\n");
  git(root, "add", "other.txt", "mine.txt");
  await writeFile(path.join(root, "src", "newXfile.txt"), "not Topsl's\n");

  const preview = await commitPreview({ root, files, env });
  expect(preview.problems).toEqual([]);
  expect(preview).toMatchObject({ branch: "main", detached: false });
  expect(preview.files.map((f) => f.path).sort()).toEqual([
    "keep.txt",
    "old.txt",
    "src/new[X]file.txt",
  ]);
  const before = git(root, "rev-parse", "HEAD");
  // The preview changed nothing.
  expect(git(root, "status", "--porcelain")).toContain("?? src/");

  const result = await commitAppliedFiles({
    root,
    files,
    env,
    message: "Apply the goal",
  });
  expect(result.commit).toBe(git(root, "rev-parse", "HEAD"));
  expect(result.commit).not.toBe(before);
  expect(result.files.sort()).toEqual([
    "keep.txt",
    "old.txt",
    "src/new[X]file.txt",
  ]);
  expect(git(root, "log", "-1", "--format=%s")).toBe("Apply the goal");
  expect(git(root, "rev-parse", "HEAD~1")).toBe(before);
  // The owner's staged work is still staged and their untracked file untouched.
  expect(git(root, "status", "--porcelain").split("\n").sort()).toEqual([
    "?? src/newXfile.txt",
    "A  mine.txt",
    "M  other.txt",
  ]);
  // A second commit has nothing to do and says so.
  await expect(
    commitAppliedFiles({ root, files, env, message: "again" }),
  ).rejects.toThrow(/nothing to commit/i);
});

test("refuses when an applied file changed or a deleted file came back", async () => {
  const root = await repository();
  const files = await applied(root);
  await writeFile(path.join(root, "keep.txt"), "one\ntwo\nedited later\n");
  await writeFile(path.join(root, "old.txt"), "back again\n");
  const before = git(root, "rev-parse", "HEAD");
  const preview = await commitPreview({ root, files, env });
  expect(preview.problems.join(" ")).toMatch(
    /changed after Topsl applied them \(keep\.txt, old\.txt\)/,
  );
  await expect(
    commitAppliedFiles({ root, files, env, message: "no" }),
  ).rejects.toThrow(/changed after Topsl applied/);
  expect(git(root, "rev-parse", "HEAD")).toBe(before);
  expect(git(root, "diff", "--cached", "--name-only")).toBe("");
});

test("a failing hook stops the commit, reports its output and restores the index", async () => {
  const root = await repository();
  const files = await applied(root);
  if (process.platform === "win32") return;
  const hook = path.join(root, ".git", "hooks", "pre-commit");
  await writeFile(
    hook,
    "#!/bin/sh\necho 'lint: two problems found' >&2\nexit 1\n",
  );
  await chmod(hook, 0o755);
  const before = git(root, "rev-parse", "HEAD");
  const failure = await commitAppliedFiles({
    root,
    files,
    env,
    message: "blocked",
  }).then(
    () => null,
    (error) => error,
  );
  expect(failure).toBeInstanceOf(GitCommitError);
  expect(failure.message).toMatch(/Git did not commit/);
  expect(failure.output).toContain("lint: two problems found");
  expect(git(root, "rev-parse", "HEAD")).toBe(before);
  // The new file Topsl had to add for the commit is untracked again.
  expect(git(root, "diff", "--cached", "--name-only")).toBe("");
  expect(git(root, "status", "--porcelain")).toContain("?? src/");
});

test("refuses during a merge, with no identity, outside Git and below a repository's top", async () => {
  const merging = await repository();
  const files = await applied(merging);
  await writeFile(
    path.join(merging, ".git", "MERGE_HEAD"),
    `${git(merging, "rev-parse", "HEAD")}\n`,
  );
  expect((await commitPreview({ root: merging, files, env })).problems).toEqual(
    [expect.stringMatching(/merge is in progress/)],
  );

  const anonymous = await repository(false);
  const anonymousFiles = await applied(anonymous);
  expect(
    (await commitPreview({ root: anonymous, files: anonymousFiles, env }))
      .problems,
  ).toEqual([expect.stringMatching(/no author name or email/)]);
  await expect(
    commitAppliedFiles({
      root: anonymous,
      files: anonymousFiles,
      env,
      message: "x",
    }),
  ).rejects.toThrow(/no author name or email/);

  const plain = await realpath(
    await mkdtemp(path.join(os.tmpdir(), "topsl-plain-")),
  );
  roots.push(plain);
  expect(
    (await commitPreview({ root: plain, files: [], env })).problems,
  ).toEqual(["The project folder is not a Git repository."]);

  const nested = await repository();
  await mkdir(path.join(nested, "inner"));
  expect(
    (await commitPreview({ root: path.join(nested, "inner"), files: [], env }))
      .problems[0],
  ).toMatch(/inside a larger Git repository/);
});

test("reports a detached HEAD and commits there without moving any branch", async () => {
  const root = await repository();
  git(root, "checkout", "-q", "--detach");
  const files = await applied(root);
  const preview = await commitPreview({ root, files, env });
  expect(preview).toMatchObject({ branch: null, detached: true, problems: [] });
  const main = git(root, "rev-parse", "main");
  const result = await commitAppliedFiles({ root, files, env, message: "d" });
  expect(result.branch).toBeNull();
  expect(git(root, "rev-parse", "main")).toBe(main);
});

test("the suggested message is the objective's first line, kept short", () => {
  expect(commitMessageFrom("\n  Add a parser test \nMore detail")).toBe(
    "Add a parser test",
  );
  const long = commitMessageFrom("x".repeat(200));
  expect(long.length).toBe(72);
  expect(long.endsWith("…")).toBe(true);
});

test.skipIf(process.platform === "win32")(
  "a commit that Git made before it was stopped is reported as made, and its files stay committed",
  async () => {
    const root = await repository();
    const files = await applied(root);
    const hook = path.join(root, ".git", "hooks", "post-commit");
    await mkdir(path.dirname(hook), { recursive: true });
    await writeFile(hook, "#!/bin/sh\nexec sleep 20\n");
    await chmod(hook, 0o755);
    const before = git(root, "rev-parse", "HEAD");
    const result = await commitAppliedFiles({
      root,
      files,
      env,
      message: "Apply the goal",
      timeoutMs: 4000,
    });
    expect(result.interrupted).toBe(true);
    expect(result.commit).toBe(git(root, "rev-parse", "HEAD"));
    expect(git(root, "rev-parse", "HEAD~1")).toBe(before);
    // Undoing the index here would have staged the new file for deletion.
    expect(git(root, "status", "--porcelain")).toBe("");
  },
);
