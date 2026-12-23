import { spawn } from "node:child_process";
import { readdir } from "node:fs/promises";
import path from "node:path";
import type { ProjectFilesResult } from "../domain/composer";
import type { Project } from "../domain/types";
import { candidatePaths, exists, nativeEnvironment } from "../platform/system";
import { requireProjectFolder } from "./projects";

/** Listings stop here; a larger repository is searched only this far. */
export const projectFilesCap = 50_000;
const cacheMs = 15_000,
  listTimeoutMs = 10_000,
  walkBudgetMs = 2_000,
  walkDepth = 12;
const skipped = new Set([".git", "node_modules"]);

export interface ProjectFileListing {
  files: string[];
  truncated: boolean;
  source: "git" | "folder";
}

const lower = (s: string) => s.toLowerCase();
const baseName = (p: string) => p.slice(p.lastIndexOf("/") + 1);

/** Whether every character of `needle` appears in `text` in order. */
function subsequence(text: string, needle: string): boolean {
  let at = 0;
  for (const ch of needle) {
    at = text.indexOf(ch, at);
    if (at < 0) return false;
    at++;
  }
  return true;
}

/**
 * How well a path answers a query; lower is better and null is no match.
 * The file name counts before its folders: an exact name, then a name that
 * starts with the query, then one that contains it, then the path, then the
 * query's letters in order.
 */
function score(file: string, query: string): number | null {
  const whole = lower(file),
    name = baseName(whole);
  // A query with a folder separator is about the path, not the name.
  if (!query.includes("/")) {
    const stem = name.includes(".")
      ? name.slice(0, name.lastIndexOf("."))
      : name;
    if (name === query || stem === query) return 0;
    if (name.startsWith(query)) return 1;
    if (name.includes(query)) return 2;
  }
  if (whole.startsWith(query)) return 3;
  if (whole.includes(query)) return 4;
  if (subsequence(name, query)) return 5;
  if (subsequence(whole, query)) return 6;
  return null;
}

/**
 * The best `limit` paths for a query. An empty query lists the shallowest
 * paths first, which is what "@" alone shows.
 */
export function rankProjectFiles(
  files: readonly string[],
  query: string,
  limit: number,
): string[] {
  const wanted = lower(query.trim().replace(/\\/g, "/"));
  const ranked: Array<{ file: string; score: number; depth: number }> = [];
  for (const file of files) {
    const s = wanted ? score(file, wanted) : 0;
    if (s === null) continue;
    ranked.push({ file, score: s, depth: file.split("/").length });
  }
  ranked.sort(
    (a, b) =>
      a.score - b.score ||
      (wanted ? 0 : a.depth - b.depth) ||
      a.file.length - b.file.length ||
      (a.file < b.file ? -1 : a.file > b.file ? 1 : 0),
  );
  return ranked.slice(0, limit).map((r) => r.file);
}

// The same lookup the managed workspaces use (packages/workspace/managed.ts).
async function gitProgram(): Promise<string | null> {
  if (process.platform === "darwin" && (await exists("/opt/homebrew/bin/git")))
    return "/opt/homebrew/bin/git";
  return (
    (await candidatePaths("git")).find((p) => !/\.(cmd|bat)$/i.test(p)) ?? null
  );
}

/**
 * `git ls-files -z` in `root`, read as a stream so a huge repository stops
 * at the cap instead of overflowing a buffer. Null when the folder is not a
 * Git checkout or Git cannot be run. Nothing in the checkout is changed.
 */
export async function gitTrackedFiles(
  root: string,
  executable: string,
  cap = projectFilesCap,
): Promise<{ files: string[]; truncated: boolean } | null> {
  return new Promise((resolve) => {
    const files: string[] = [];
    let rest = "",
      truncated = false,
      settled = false;
    const finish = (
      value: { files: string[]; truncated: boolean } | null,
    ): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const child = spawn(
      executable,
      // A repository's own fsmonitor hook must not run for a file list.
      ["-c", "core.fsmonitor=false", "ls-files", "-z"],
      {
        cwd: root,
        shell: false,
        windowsHide: true,
        stdio: ["ignore", "pipe", "ignore"],
        env: { ...nativeEnvironment(), GIT_OPTIONAL_LOCKS: "0" },
      },
    );
    const timer = setTimeout(() => {
      child.kill();
      finish(files.length ? { files, truncated: true } : null);
    }, listTimeoutMs);
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      if (truncated) return;
      const parts = (rest + chunk).split("\0");
      rest = parts.pop() ?? "";
      for (const part of parts) {
        if (!part) continue;
        if (files.length >= cap) {
          truncated = true;
          child.kill();
          finish({ files, truncated });
          return;
        }
        files.push(part);
      }
    });
    child.on("error", () => finish(null));
    child.on("close", (code) =>
      finish(truncated || code === 0 ? { files, truncated } : null),
    );
  });
}

/**
 * Files under `root` when it is not a Git checkout: breadth first, without
 * following links, skipping .git and node_modules, bounded in count, depth
 * and time.
 */
export async function walkProjectFiles(
  root: string,
  cap = projectFilesCap,
  budgetMs = walkBudgetMs,
): Promise<{ files: string[]; truncated: boolean }> {
  const files: string[] = [],
    started = Date.now();
  let level = [""],
    truncated = false;
  for (let depth = 0; level.length && !truncated; depth++) {
    const next: string[] = [];
    for (const relative of level) {
      if (Date.now() - started > budgetMs) {
        truncated = true;
        break;
      }
      let entries;
      try {
        entries = await readdir(path.join(root, relative), {
          withFileTypes: true,
        });
      } catch {
        continue;
      }
      entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
      for (const entry of entries) {
        const child = relative ? `${relative}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          if (skipped.has(entry.name)) continue;
          if (depth + 1 >= walkDepth) truncated = true;
          else next.push(child);
        } else if (entry.isFile()) {
          if (files.length >= cap) {
            truncated = true;
            break;
          }
          files.push(child);
        }
      }
      if (truncated && files.length >= cap) break;
    }
    if (files.length >= cap) {
      // Folders not read yet may hold more.
      if (next.length) truncated = true;
      break;
    }
    level = next;
  }
  return { files, truncated };
}

/**
 * File paths of trusted projects for the composer's "@" mentions. Git-tracked
 * files only, which is what a session's own copy of the project is seeded
 * from. Each project's listing is kept for a few seconds so typing does not
 * run Git per keystroke.
 */
export class ProjectFiles {
  private cache = new Map<
    string,
    { root: string; at: number; listing: Promise<ProjectFileListing> }
  >();
  constructor(
    private readonly clock: () => number = Date.now,
    private readonly cap = projectFilesCap,
  ) {}

  private async list(root: string): Promise<ProjectFileListing> {
    const git = await gitProgram().catch(() => null);
    const tracked = git ? await gitTrackedFiles(root, git, this.cap) : null;
    if (tracked) return { ...tracked, source: "git" };
    return { ...(await walkProjectFiles(root, this.cap)), source: "folder" };
  }

  /** The project's listing, read at most once per cache period. */
  listing(projectId: string, root: string): Promise<ProjectFileListing> {
    const cached = this.cache.get(projectId),
      at = this.clock();
    if (cached && cached.root === root && at - cached.at < cacheMs)
      return cached.listing;
    const listing = this.list(root);
    this.cache.set(projectId, { root, at, listing });
    listing.catch(() => {
      if (this.cache.get(projectId)?.listing === listing)
        this.cache.delete(projectId);
    });
    return listing;
  }

  /**
   * Ranked project-relative paths. A project that is missing, untrusted or
   * whose folder moved answers with no files and the reason, never an error:
   * the composer keeps working as a plain text field.
   */
  async query(
    project: Project | null | undefined,
    query: string,
    limit: number,
  ): Promise<ProjectFilesResult> {
    const none = (reason: string): ProjectFilesResult => ({
      files: [],
      reason,
      truncated: false,
      source: "none",
    });
    if (!project) return none("This project no longer exists.");
    if (!project.trusted)
      return none("Trust this project in Projects to mention its files.");
    try {
      await requireProjectFolder(project);
    } catch (error) {
      this.cache.delete(project.id);
      return none(error instanceof Error ? error.message : String(error));
    }
    let listing: ProjectFileListing;
    try {
      listing = await this.listing(project.id, project.realPath);
    } catch {
      return none("The project's files could not be listed.");
    }
    const files = rankProjectFiles(listing.files, query, limit);
    return {
      files,
      reason: files.length
        ? listing.truncated
          ? `Only the first ${listing.files.length.toLocaleString("en-US")} files are searched.`
          : null
        : !listing.files.length
          ? listing.source === "git"
            ? "Git tracks no files in this project yet."
            : "This project folder has no files."
          : listing.truncated
            ? `No match in the first ${listing.files.length.toLocaleString("en-US")} files.`
            : "No file matches.",
      truncated: listing.truncated,
      source: listing.source,
    };
  }
}
