import { afterEach, describe, expect, test } from "vitest";
import path from "node:path";
import { execFileSync } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import {
  ProjectFiles,
  gitTrackedFiles,
  rankProjectFiles,
  walkProjectFiles,
} from "../packages/workspace/project-files";
import type { Project } from "../packages/domain/types";
import { gitExecutable } from "./helpers";
import { randomBytes } from "node:crypto";
import { Service } from "../apps/service/service";

const directories: string[] = [];
async function folder() {
  const directory = await realpath(
    await mkdtemp(path.join(os.tmpdir(), "topsl-test-files-")),
  );
  directories.push(directory);
  return directory;
}
async function write(root: string, name: string) {
  await mkdir(path.dirname(path.join(root, name)), { recursive: true });
  await writeFile(path.join(root, name), "x");
}
const git = (root: string, ...args: string[]) =>
  execFileSync(gitExecutable, args, { cwd: root, stdio: "ignore" });
const project = (root: string, extra: Partial<Project> = {}): Project => ({
  id: "p1",
  name: "fixture",
  path: root,
  realPath: root,
  trusted: true,
  createdAt: "2026-01-01T00:00:00.000Z",
  ...extra,
});
afterEach(async () => {
  for (const d of directories.splice(0))
    await rm(d, { recursive: true, force: true });
});

describe("ranking project files", () => {
  const files = [
    "docs/composer-notes.md",
    "apps/renderer/composer.tsx",
    "apps/renderer/composer.css",
    "packages/domain/composer.ts",
    "packages/compose/readme.md",
    "tests/decompose.test.ts",
    "src/c/o/m/p.ts",
  ];
  test("the file name counts before its folders", () => {
    expect(rankProjectFiles(files, "composer", 20)).toEqual([
      // Exact names (without extension), shortest path first.
      "apps/renderer/composer.css",
      "apps/renderer/composer.tsx",
      "packages/domain/composer.ts",
      // The name starts with the query.
      "docs/composer-notes.md",
      // Only the letters in order, across the path.
      "packages/compose/readme.md",
    ]);
    expect(rankProjectFiles(files, "compose", 3)).toHaveLength(3);
    expect(rankProjectFiles(files, "COMPOSE", 20).slice(-2)).toEqual([
      "tests/decompose.test.ts",
      "packages/compose/readme.md",
    ]);
  });
  test("a query with a slash matches the path; letters in order match last", () => {
    expect(rankProjectFiles(files, "domain/comp", 20)).toEqual([
      "packages/domain/composer.ts",
    ]);
    expect(rankProjectFiles(files, "comp.ts", 20)).toEqual([
      // Letters in order in the name, shortest path first; then in the path.
      "tests/decompose.test.ts",
      "apps/renderer/composer.tsx",
      "packages/domain/composer.ts",
      "src/c/o/m/p.ts",
    ]);
    expect(rankProjectFiles(files, "zzz", 20)).toEqual([]);
  });
  test("an empty query lists the shallowest paths, capped", () => {
    expect(rankProjectFiles(["b/c/d.ts", "z.ts", "a/b.ts"], " ", 2)).toEqual([
      "z.ts",
      "a/b.ts",
    ]);
  });
});

describe("listing project files", () => {
  test("a Git project lists tracked files only, project-relative", async () => {
    const root = await folder();
    git(root, "init", "-q");
    await write(root, "src/main.ts");
    await write(root, "docs/My Notes.md");
    await write(root, "untracked.txt");
    await write(root, "node_modules/pkg/index.js");
    git(root, "add", "src/main.ts", "docs/My Notes.md");
    const listed = await gitTrackedFiles(root, gitExecutable);
    expect(listed).toEqual({
      files: ["docs/My Notes.md", "src/main.ts"],
      truncated: false,
    });
    const files = new ProjectFiles();
    expect(await files.query(project(root), "", 20)).toEqual({
      files: ["src/main.ts", "docs/My Notes.md"],
      reason: null,
      truncated: false,
      source: "git",
    });
    expect((await files.query(project(root), "untracked", 20)).files).toEqual(
      [],
    );
    expect((await files.query(project(root), "nothing-here", 20)).reason).toBe(
      "No file matches.",
    );
  });
  test("a huge listing stops at the cap and says so", async () => {
    const root = await folder();
    git(root, "init", "-q");
    for (const name of ["a.ts", "b.ts", "c.ts", "d.ts"])
      await write(root, name);
    git(root, "add", ".");
    expect(await gitTrackedFiles(root, gitExecutable, 2)).toEqual({
      files: ["a.ts", "b.ts"],
      truncated: true,
    });
    const capped = await new ProjectFiles(Date.now, 2).query(
      project(root),
      "d",
      20,
    );
    expect(capped).toMatchObject({ files: [], truncated: true });
    expect(capped.reason).toBe("No match in the first 2 files.");
  });
  test("without Git the folder is walked, skipping .git and node_modules and links", async () => {
    const root = await folder(),
      outside = await folder();
    await write(root, "a.txt");
    await write(root, "src/deep/b.txt");
    await write(root, "node_modules/pkg/index.js");
    await write(root, ".git/config");
    await write(outside, "secret.txt");
    await symlink(outside, path.join(root, "link"));
    expect(await gitTrackedFiles(root, gitExecutable)).toBeNull();
    expect(await walkProjectFiles(root)).toEqual({
      files: ["a.txt", "src/deep/b.txt"],
      truncated: false,
    });
    expect(await walkProjectFiles(root, 1)).toEqual({
      files: ["a.txt"],
      truncated: true,
    });
    expect(await new ProjectFiles().query(project(root), "b", 20)).toEqual({
      files: ["src/deep/b.txt"],
      reason: null,
      truncated: false,
      source: "folder",
    });
  });
  test("an untrusted, missing or moved folder answers empty with a reason", async () => {
    const root = await folder();
    await write(root, "a.txt");
    const files = new ProjectFiles();
    const none = { files: [], truncated: false, source: "none" };
    expect(await files.query(undefined, "", 20)).toEqual({
      ...none,
      reason: "This project no longer exists.",
    });
    expect(
      await files.query(project(root, { trusted: false }), "", 20),
    ).toEqual({
      ...none,
      reason: "Trust this project in Projects to mention its files.",
    });
    expect(
      await files.query(
        project(path.join(root, "gone"), { realPath: path.join(root, "gone") }),
        "",
        20,
      ),
    ).toEqual({
      ...none,
      reason: "The project folder is unavailable. Relink it in Projects.",
    });
    const alias = path.join(await folder(), "alias");
    await symlink(root, alias);
    // The folder now resolves somewhere other than what was approved.
    expect(
      (await files.query(project(alias, { realPath: alias }), "", 20)).reason,
    ).toBe("The project path changed. Relink and approve it in Projects.");
  });
  test("a listing is reused for a short time, then read again", async () => {
    const root = await folder();
    await write(root, "a.txt");
    let at = 1_000;
    const files = new ProjectFiles(() => at);
    expect((await files.query(project(root), "", 20)).files).toEqual(["a.txt"]);
    await write(root, "b.txt");
    at += 5_000;
    expect((await files.query(project(root), "", 20)).files).toEqual(["a.txt"]);
    at += 15_000;
    expect((await files.query(project(root), "", 20)).files).toEqual([
      "a.txt",
      "b.txt",
    ]);
  });
});

describe("project-files-query in the service", () => {
  test("answers from the trusted folder without publishing state", async () => {
    const root = await folder(),
      profile = await folder();
    await write(root, "src/main.ts");
    const events: unknown[] = [];
    const service = new Service(
      profile,
      randomBytes(32).toString("hex"),
      (event) => events.push(event),
      true,
    );
    try {
      service.store.put("project", project(root, { trusted: false }));
      const query = {
        type: "project-files-query",
        projectId: "p1",
        query: "main",
        limit: 5,
      } as const;
      expect(await service.command(query)).toMatchObject({
        files: [],
        source: "none",
        reason: "Trust this project in Projects to mention its files.",
      });
      service.store.put("project", project(root));
      events.length = 0;
      expect(await service.command(query)).toMatchObject({
        files: ["src/main.ts"],
        reason: null,
      });
      expect(
        await service.command({ ...query, projectId: "missing" }),
      ).toMatchObject({ files: [], source: "none" });
      // A read per keystroke must not re-publish the app state.
      expect(events).toEqual([]);
    } finally {
      await service.close();
    }
  });
});
