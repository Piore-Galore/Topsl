import { execFile } from "node:child_process";
import { lstat, open, readlink, realpath } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { nativeEnvironment } from "../platform/system";
import {
  fileDiffSummary,
  lineDiff,
  splitLines,
  type FileDiff,
} from "../domain/line-diff";
import type { FolderChanges } from "../domain/pane-layout";
import { FILE_DIFF_MAX_BYTES } from "../workflows/candidate-diff";
import { gitProgram } from "./managed";

/**
 * What differs from Git in a folder that a tool works in: committed there,
 * not yet committed, and new. It only reads. The repository's own programs
 * for comparing files are not started.
 */
export const maxChangedFiles = 500;

interface Entry {
  path: string;
  status: "added" | "deleted" | "modified";
  oldMode: string | null;
  newMode: string | null;
  oldBlob: string | null;
}

async function git(cwd: string, args: string[]): Promise<Buffer> {
  const program = await gitProgram();
  return new Promise((resolve, reject) =>
    execFile(
      program,
      [
        "-c",
        `core.hooksPath=${os.devNull}`,
        "-c",
        "core.fsmonitor=false",
        "-c",
        "core.quotePath=false",
        // It must not wait for, or disturb, a tool that uses Git here.
        "--no-optional-locks",
        "--literal-pathspecs",
        ...args,
      ],
      {
        cwd,
        timeout: 30_000,
        maxBuffer: 16_000_000,
        windowsHide: true,
        env: nativeEnvironment(),
        encoding: "buffer",
        shell: false,
      },
      (error, stdout, stderr) =>
        error
          ? reject(
              new Error(
                `Git could not compare this folder: ${stderr.toString("utf8").trim().slice(0, 400) || error.message}`,
              ),
            )
          : resolve(stdout),
    ),
  );
}

/** The commit a folder is compared with: the one given, or its last. */
async function baseOf(folder: string, base: string | null): Promise<string> {
  const read = (revision: string) =>
    git(folder, ["rev-parse", "--verify", "--quiet", `${revision}^{commit}`]);
  if (base !== null && !/^[0-9a-f]{40,64}$/.test(base))
    throw new Error("The commit to compare with is not known.");
  try {
    return (await read(base ?? "HEAD")).toString("utf8").trim();
  } catch {
    throw new Error(
      base
        ? "The commit this copy started from is no longer in the repository."
        : "Changes are compared with Git's last commit, and this folder has none.",
    );
  }
}
async function entries(
  folder: string,
  base: string,
  only?: string,
): Promise<Entry[]> {
  const paths = only === undefined ? [] : [only];
  const [tracked, fresh] = await Promise.all([
    git(folder, [
      "diff",
      "--raw",
      "-z",
      "--no-abbrev",
      "--no-renames",
      "--no-ext-diff",
      "--no-textconv",
      "--ignore-submodules=all",
      "--relative",
      base,
      "--",
      ...paths,
    ]),
    git(folder, [
      "ls-files",
      "--others",
      "--exclude-standard",
      "-z",
      "--",
      ...paths,
    ]),
  ]);
  const found = new Map<string, Entry>(),
    parts = tracked.toString("utf8").split("\0");
  for (let at = 0; at + 1 < parts.length; at += 2) {
    const read = /^:(\d+) (\d+) ([0-9a-f]+) [0-9a-f]+ ([A-Z])/.exec(parts[at]);
    if (!read) continue;
    const [, oldMode, newMode, oldBlob, letter] = read,
      name = parts[at + 1];
    found.set(name, {
      path: name,
      status:
        letter === "A" ? "added" : letter === "D" ? "deleted" : "modified",
      oldMode: letter === "A" ? null : oldMode,
      newMode: letter === "D" ? null : newMode,
      oldBlob: letter === "A" ? null : oldBlob,
    });
  }
  for (const name of fresh.toString("utf8").split("\0").filter(Boolean)) {
    // Git lists a repository inside this one as a folder.
    if (name.endsWith("/")) continue;
    const before = found.get(name);
    // Taken out of Git's index but still there, such as by `git rm --cached`.
    found.set(
      name,
      before
        ? { ...before, status: "modified", newMode: before.oldMode }
        : {
            path: name,
            status: "added",
            oldMode: null,
            newMode: null,
            oldBlob: null,
          },
    );
  }
  return [...found.values()].sort((a, b) => (a.path < b.path ? -1 : 1));
}

export async function folderChanges(
  folder: string,
  base: string | null,
): Promise<FolderChanges> {
  const commit = await baseOf(folder, base),
    all = await entries(folder, commit);
  return {
    base: commit,
    files: all
      .slice(0, maxChangedFiles)
      .map((entry) => ({ path: entry.path, change: entry.status })),
    omitted: Math.max(0, all.length - maxChangedFiles),
  };
}

type Content = string[] | "binary" | "too-large";
function lines(bytes: Buffer): Content {
  if (bytes.includes(0)) return "binary";
  try {
    return splitLines(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return "binary";
  }
}
async function stored(folder: string, blob: string | null): Promise<Content> {
  if (!blob) return [];
  const size = Number(
    (await git(folder, ["cat-file", "-s", blob])).toString("utf8"),
  );
  return size > FILE_DIFF_MAX_BYTES
    ? "too-large"
    : lines(await git(folder, ["cat-file", "blob", blob]));
}
/** The file as it is now. A link is its target's name, as Git keeps it, and is not followed. */
async function present(folder: string, name: string): Promise<Content> {
  const file = path.join(folder, name),
    root = await realpath(folder),
    parent = path.relative(root, await realpath(path.dirname(file)));
  if (
    parent === ".." ||
    parent.startsWith(`..${path.sep}`) ||
    path.isAbsolute(parent)
  )
    throw new Error("This file is outside the folder that is compared.");
  const found = await lstat(file);
  if (found.isSymbolicLink()) return splitLines(await readlink(file));
  if (!found.isFile()) return "binary";
  if (found.size > FILE_DIFF_MAX_BYTES) return "too-large";
  const handle = await open(file, "r");
  try {
    // It may grow while a tool writes it.
    const bytes = Buffer.alloc(FILE_DIFF_MAX_BYTES + 1);
    let length = 0;
    for (;;) {
      const { bytesRead } = await handle.read(
        bytes,
        length,
        bytes.length - length,
      );
      if (!bytesRead) break;
      length += bytesRead;
      if (length === bytes.length) return "too-large";
    }
    return lines(bytes.subarray(0, length));
  } finally {
    await handle.close();
  }
}

export async function folderChangeDiff(
  folder: string,
  base: string | null,
  name: string,
): Promise<FileDiff> {
  const commit = await baseOf(folder, base),
    entry = (await entries(folder, commit, name)).find(
      (found) => found.path === name,
    );
  if (!entry)
    throw new Error("This file no longer differs. Refresh the changes.");
  const [before, now] = await Promise.all([
    stored(folder, entry.oldBlob),
    entry.status === "deleted"
      ? Promise.resolve<Content>([])
      : present(folder, name),
  ]);
  const unavailable =
    before === "binary" || now === "binary"
      ? ("binary" as const)
      : before === "too-large" || now === "too-large"
        ? ("too-large" as const)
        : null;
  // Git on Windows may keep a file with other line endings than it stores.
  const bare = (text: string[]) =>
    process.platform === "win32" &&
    Array.isArray(before) &&
    !before.some((line) => line.endsWith("\r"))
      ? text.map((line) => line.replace(/\r$/, ""))
      : text;
  const diff = lineDiff(
    unavailable ? [] : (before as string[]),
    unavailable ? [] : bare(now as string[]),
  );
  const executable = (mode: string | null) => mode === "100755",
    mode =
      entry.oldMode &&
      entry.newMode &&
      executable(entry.oldMode) !== executable(entry.newMode)
        ? executable(entry.newMode)
          ? ("executable" as const)
          : ("not-executable" as const)
        : null,
    // Git listed it, so without other lines only its mode may differ.
    kind =
      entry.status === "modified" &&
      mode &&
      !unavailable &&
      !diff.added &&
      !diff.removed
        ? ("mode-only" as const)
        : entry.status;
  return {
    ...diff,
    path: name,
    kind,
    previousPath: null,
    unavailable,
    summary: fileDiffSummary({
      kind,
      previousPath: null,
      unavailable,
      mode,
      contentChanged: kind !== "mode-only",
      added: diff.added,
      removed: diff.removed,
      approximate: diff.approximate,
    }),
  };
}
