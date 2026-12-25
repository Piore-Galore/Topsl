import { execFileSync } from "node:child_process";
import {
  chmod,
  mkdir,
  mkdtemp,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  folderChangeDiff,
  folderChanges,
  maxChangedFiles,
} from "../packages/workspace/folder-changes";

const posix = process.platform !== "win32";
let home: string, repo: string;
const git = (...args: string[]) =>
  execFileSync(
    "git",
    [
      "-c",
      "user.name=T",
      "-c",
      "user.email=t@example.test",
      "-c",
      "commit.gpgsign=false",
      "-c",
      "core.autocrlf=false",
      ...args,
    ],
    { cwd: repo, encoding: "utf8" },
  ).trim();
const put = async (name: string, text: string | Buffer) => {
  await mkdir(path.dirname(path.join(repo, name)), { recursive: true });
  await writeFile(path.join(repo, name), text);
};
const listed = async (base: string | null = null, folder = repo) =>
  (await folderChanges(folder, base)).files.map(
    (file) => `${file.change} ${file.path}`,
  );

beforeEach(async () => {
  home = await realpath(
    await mkdtemp(path.join(os.tmpdir(), "topsl-changes-")),
  );
  repo = path.join(home, "repo");
  await mkdir(repo);
  git("init", "-q");
  await put("kept.txt", "one\ntwo\nthree\n");
  await put("gone.txt", "bye\n");
  await put("sub/inner.txt", "inner\n");
  await put(".gitignore", "ignored/\n");
  git("add", "-A");
  git("commit", "-q", "-m", "first");
});
afterEach(() => rm(home, { recursive: true, force: true }));

describe("what differs in a folder", () => {
  test("commits, open work and new files since the copy started", async () => {
    const base = git("rev-parse", "HEAD");
    await put("committed.txt", "in a commit\n");
    git("add", "-A");
    git("commit", "-q", "-m", "second");
    await put("kept.txt", "one\n2\nthree\n");
    await rm(path.join(repo, "gone.txt"));
    await put("ünicode name.txt", "new\n");
    await put("ignored/secret.txt", "x\n");
    await put("staged.txt", "staged\n");
    git("add", "staged.txt");
    expect(await folderChanges(repo, base)).toEqual({
      base,
      omitted: 0,
      files: [
        { path: "committed.txt", change: "added" },
        { path: "gone.txt", change: "deleted" },
        { path: "kept.txt", change: "modified" },
        { path: "staged.txt", change: "added" },
        { path: "ünicode name.txt", change: "added" },
      ],
    });
    // Without a commit given, only what the last one does not hold.
    expect(await listed()).not.toContain("added committed.txt");
    const diff = await folderChangeDiff(repo, base, "kept.txt");
    expect(diff).toMatchObject({ kind: "modified", added: 1, removed: 1 });
    expect(
      diff.hunks[0].rows
        .filter((row) => row.kind !== "context")
        .map((row) => `${row.kind} ${row.text}`),
    ).toEqual(["remove two", "add 2"]);
    expect(await folderChangeDiff(repo, base, "gone.txt")).toMatchObject({
      kind: "deleted",
      removed: 1,
    });
    expect(
      await folderChangeDiff(repo, base, "ünicode name.txt"),
    ).toMatchObject({ kind: "added", added: 1, summary: "New file." });
  });
  test("a project inside a repository shows only its own folder", async () => {
    await put("kept.txt", "changed\n");
    await put("sub/inner.txt", "changed\n");
    await put("sub/new.txt", "new\n");
    const sub = path.join(repo, "sub");
    expect(await listed(null, sub)).toEqual([
      "modified inner.txt",
      "added new.txt",
    ]);
    expect(await folderChangeDiff(sub, null, "inner.txt")).toMatchObject({
      added: 1,
      removed: 1,
    });
    await expect(folderChangeDiff(sub, null, "../kept.txt")).rejects.toThrow();
  });
  test("binary, large and mode-only changes say what they are", async () => {
    await put("image.bin", Buffer.from([1, 0, 2]));
    await put("large.txt", "x".repeat(600_000));
    expect(await folderChangeDiff(repo, null, "image.bin")).toMatchObject({
      unavailable: "binary",
    });
    expect(await folderChangeDiff(repo, null, "large.txt")).toMatchObject({
      unavailable: "too-large",
    });
    if (!posix) return;
    await chmod(path.join(repo, "kept.txt"), 0o755);
    expect(await folderChangeDiff(repo, null, "kept.txt")).toMatchObject({
      kind: "mode-only",
      summary: "Only the file mode changed: it is now executable.",
    });
  });
  test.skipIf(!posix)(
    "a link is shown as a link and not followed",
    async () => {
      const secret = path.join(home, "secret.txt");
      await writeFile(secret, "do not show\n");
      await symlink(secret, path.join(repo, "link.txt"));
      const diff = await folderChangeDiff(repo, null, "link.txt");
      expect(diff.hunks[0].rows.map((row) => row.text)).toEqual([secret]);
      // A folder that became a link does not lead out either.
      await rm(path.join(repo, "sub"), { recursive: true });
      const outside = path.join(home, "outside");
      await mkdir(outside);
      await writeFile(path.join(outside, "inner.txt"), "do not show\n");
      await symlink(outside, path.join(repo, "sub"));
      const all = JSON.stringify(
        await folderChangeDiff(repo, null, "sub/inner.txt").catch(
          (error) => error.message,
        ),
      );
      expect(all).not.toContain("do not show");
    },
  );
  test("a file taken out of Git's index but still there is compared", async () => {
    git("rm", "-q", "--cached", "kept.txt");
    await put("kept.txt", "one\ntwo\nthree\nfour\n");
    expect(await listed()).toEqual(["modified kept.txt"]);
    expect(await folderChangeDiff(repo, null, "kept.txt")).toMatchObject({
      added: 1,
      removed: 0,
    });
  });
  test.skipIf(!posix)("starts none of the repository's programs", async () => {
    const mark = path.join(home, "ran");
    const program = path.join(home, "program.sh");
    await writeFile(program, `#!/bin/sh\ntouch "${mark}"\n`, { mode: 0o755 });
    git("config", "diff.external", program);
    git("config", "core.fsmonitor", program);
    git("config", "diff.shown.textconv", program);
    await put(".gitattributes", "*.txt diff=shown\n");
    await put("kept.txt", "changed\n");
    expect(await listed()).toContain("modified kept.txt");
    await folderChangeDiff(repo, null, "kept.txt");
    await expect(realpath(mark)).rejects.toThrow();
  });
  test("a long list ends with how many more there are", async () => {
    for (let i = 0; i < maxChangedFiles + 3; i++)
      await writeFile(path.join(repo, `n${i}.txt`), "x\n");
    const found = await folderChanges(repo, null);
    expect(found.files).toHaveLength(maxChangedFiles);
    expect(found.omitted).toBe(3);
  });
  test("a folder without Git, a commit or that commit says so", async () => {
    const plain = path.join(home, "plain");
    await mkdir(plain);
    await expect(folderChanges(plain, null)).rejects.toThrow("last commit");
    await expect(folderChanges(repo, "0".repeat(40))).rejects.toThrow(
      "no longer in the repository",
    );
    await expect(folderChanges(repo, "--output=x")).rejects.toThrow(
      "not known",
    );
    await expect(folderChangeDiff(repo, null, "kept.txt")).rejects.toThrow(
      "no longer differs",
    );
  });
});
