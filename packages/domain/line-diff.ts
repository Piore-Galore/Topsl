/**
 * A bounded line diff for showing what a candidate changed. It is pure, so
 * the service computes it over the full stored text and the window only
 * renders the result.
 */

export interface DiffRow {
  kind: "context" | "add" | "remove";
  /** Line number in the old text; null on an added line. */
  old: number | null;
  /** Line number in the new text; null on a removed line. */
  new: number | null;
  text: string;
  /** The line was longer than the limit and `text` is its beginning. */
  clipped?: boolean;
}

export interface DiffHunk {
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  rows: DiffRow[];
}

export interface LineDiff {
  hunks: DiffHunk[];
  /** Counted over the whole comparison, including lines not shown. */
  added: number;
  removed: number;
  /** Diff lines (changed and context) left out by the output limit. */
  omittedLines: number;
  /**
   * The texts differ too much for an exact comparison within the limit, so
   * the differing region is shown as removed then added.
   */
  approximate: boolean;
}

export interface LineDiffOptions {
  context?: number;
  /** Most rows returned across all hunks. */
  maxRows?: number;
  /** Longest line text returned, in UTF-16 units. */
  maxLineLength?: number;
  /** Largest edit distance compared exactly. */
  maxDistance?: number;
}

export const lineDiffDefaults = {
  context: 3,
  maxRows: 600,
  maxLineLength: 2000,
  maxDistance: 1500,
} as const;

/** Splits text into lines; a final newline does not make an empty last line. */
export function splitLines(text: string): string[] {
  if (text === "") return [];
  const lines = text.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

type Edit = "equal" | "add" | "remove";

/**
 * Myers' shortest edit script between two id sequences, or null when the
 * distance passes `limit`. Memory is bounded by the limit, not the input.
 */
function editScript(
  a: Int32Array,
  b: Int32Array,
  limit: number,
): Edit[] | null {
  const n = a.length,
    m = b.length;
  if (!n) return new Array<Edit>(m).fill("add");
  if (!m) return new Array<Edit>(n).fill("remove");
  const max = Math.min(n + m, limit);
  const trace: Int32Array[] = [];
  // v[k + offset] is the furthest x reached on diagonal k.
  const offset = max + 1;
  let v = new Int32Array(2 * max + 3);
  let found = -1;
  for (let d = 0; d <= max && found < 0; d++) {
    trace.push(v.slice(offset - d - 1, offset + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x =
        k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])
          ? v[offset + k + 1]
          : v[offset + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) {
        found = d;
        break;
      }
    }
  }
  if (found < 0) return null;
  const edits: Edit[] = [];
  let x = n,
    y = m;
  for (let d = found; d > 0; d--) {
    // trace[d] holds diagonals -d-1..d+1 as they stood before round d.
    const row = trace[d];
    const at = (k: number) => row[k + d + 1];
    const k = x - y;
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1));
    const prevK = down ? k + 1 : k - 1;
    const prevX = at(prevK);
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) {
      edits.push("equal");
      x--;
      y--;
    }
    edits.push(down ? "add" : "remove");
    if (down) y--;
    else x--;
  }
  while (x > 0 && y > 0) {
    edits.push("equal");
    x--;
    y--;
  }
  return edits.reverse();
}

/** Compares two texts line by line and returns hunks with context. */
export function lineDiff(
  oldLines: string[],
  newLines: string[],
  options: LineDiffOptions = {},
): LineDiff {
  const context = options.context ?? lineDiffDefaults.context,
    maxRows = options.maxRows ?? lineDiffDefaults.maxRows,
    maxLineLength = options.maxLineLength ?? lineDiffDefaults.maxLineLength,
    maxDistance = options.maxDistance ?? lineDiffDefaults.maxDistance;
  let prefix = 0;
  while (
    prefix < oldLines.length &&
    prefix < newLines.length &&
    oldLines[prefix] === newLines[prefix]
  )
    prefix++;
  let suffix = 0;
  while (
    suffix < oldLines.length - prefix &&
    suffix < newLines.length - prefix &&
    oldLines[oldLines.length - 1 - suffix] ===
      newLines[newLines.length - 1 - suffix]
  )
    suffix++;
  const oldEnd = oldLines.length - suffix,
    newEnd = newLines.length - suffix;
  // Lines become small integers so the comparison never rehashes long text.
  const ids = new Map<string, number>();
  const idOf = (line: string) => {
    let value = ids.get(line);
    if (value === undefined) ids.set(line, (value = ids.size));
    return value;
  };
  const a = new Int32Array(oldEnd - prefix),
    b = new Int32Array(newEnd - prefix);
  for (let i = prefix; i < oldEnd; i++) a[i - prefix] = idOf(oldLines[i]);
  for (let i = prefix; i < newEnd; i++) b[i - prefix] = idOf(newLines[i]);
  let middle = editScript(a, b, maxDistance);
  const approximate = middle === null;
  if (!middle)
    middle = [
      ...new Array<Edit>(a.length).fill("remove"),
      ...new Array<Edit>(b.length).fill("add"),
    ];

  const added = middle.filter((e) => e === "add").length,
    removed = middle.filter((e) => e === "remove").length;
  const hunks: DiffHunk[] = [];
  let rows = 0,
    omittedLines = 0;
  const clip = (text: string) =>
    text.length > maxLineLength
      ? { text: text.slice(0, maxLineLength), clipped: true }
      : { text };
  let current: DiffHunk | null = null;
  let oldAt = 0,
    newAt = 0,
    lastShown = -2;
  const push = (index: number, kind: DiffRow["kind"], text: string) => {
    const adjacent = index === lastShown + 1;
    lastShown = index;
    if (rows >= maxRows) {
      omittedLines++;
      return;
    }
    // Rows that do not follow one another belong to separate hunks.
    if (!current || !adjacent) {
      current = {
        oldStart: oldAt,
        oldLines: 0,
        newStart: newAt,
        newLines: 0,
        rows: [],
      };
      hunks.push(current);
    }
    const row: DiffRow = {
      kind,
      old: kind === "add" ? null : oldAt + 1,
      new: kind === "remove" ? null : newAt + 1,
      ...clip(text),
    };
    if (row.old !== null && !current.oldLines++) current.oldStart = row.old;
    if (row.new !== null && !current.newLines++) current.newStart = row.new;
    current.rows.push(row);
    rows++;
  };
  // Walk the whole script: equal prefix, the compared middle, equal suffix.
  const script = middle;
  const total = prefix + script.length + suffix;
  const changes: number[] = [];
  for (let i = 0; i < script.length; i++)
    if (script[i] !== "equal") changes.push(prefix + i);
  let next = 0,
    last = -Infinity;
  for (let index = 0; index < total; index++) {
    const edit: Edit =
      index < prefix || index >= prefix + script.length
        ? "equal"
        : script[index - prefix];
    if (edit === "equal") {
      while (next < changes.length && changes[next] < index) next++;
      const ahead = next < changes.length ? changes[next] - index : Infinity;
      const behind = index - last;
      if (ahead <= context || behind <= context)
        push(index, "context", oldLines[oldAt]);
      oldAt++;
      newAt++;
      // The rest is unchanged: nothing more can be shown.
      if (ahead === Infinity && behind >= context) break;
    } else if (edit === "remove") {
      push(index, "remove", oldLines[oldAt]);
      oldAt++;
      last = index;
    } else {
      push(index, "add", newLines[newAt]);
      newAt++;
      last = index;
    }
  }
  return { hunks, added, removed, omittedLines, approximate };
}

/** `@@ -a,b +c,d @@`, as unified diffs write a hunk's range. */
export function hunkHeader(hunk: DiffHunk): string {
  const side = (start: number, count: number) =>
    count === 1 ? `${start}` : `${start},${count}`;
  return `@@ -${side(hunk.oldStart, hunk.oldLines)} +${side(hunk.newStart, hunk.newLines)} @@`;
}

export type FileDiffKind =
  "added" | "deleted" | "modified" | "renamed" | "mode-only" | "unchanged";

/** One changed file, ready to render. `hunks` is empty when no text is shown. */
export interface FileDiff extends LineDiff {
  path: string;
  kind: FileDiffKind;
  /** The path this file had before, for a rename. */
  previousPath: string | null;
  /** Why no line diff is shown, when there is none. */
  unavailable: "binary" | "too-large" | null;
  /** One plain sentence saying what this change is. */
  summary: string;
}

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

/** "12 more lines not shown", or an empty string. */
export const omittedText = (count: number) =>
  count > 0 ? `${plural(count, "more line")} not shown` : "";

/** The sentence that says what a file change is. */
export function fileDiffSummary(input: {
  kind: FileDiffKind;
  previousPath: string | null;
  unavailable: "binary" | "too-large" | null;
  mode?: "executable" | "not-executable" | null;
  contentChanged: boolean;
  added: number;
  removed: number;
  approximate: boolean;
}): string {
  const what =
    input.kind === "added"
      ? "New file."
      : input.kind === "deleted"
        ? "Deleted file."
        : input.kind === "renamed"
          ? `Renamed from ${input.previousPath}${input.contentChanged ? " and changed." : " with no change to its content."}`
          : input.kind === "mode-only"
            ? `Only the file mode changed: ${input.mode === "executable" ? "it is now executable" : "it is no longer executable"}.`
            : input.kind === "unchanged"
              ? "This file is the same in both versions."
              : "Changed file.";
  const extra: string[] = [];
  if (input.kind !== "mode-only" && input.mode)
    extra.push(
      input.mode === "executable"
        ? "It is now executable."
        : "It is no longer executable.",
    );
  if (input.unavailable === "binary")
    extra.push("Binary file: its lines cannot be shown.");
  else if (input.unavailable === "too-large")
    extra.push("Too large to show line by line.");
  else if (
    input.contentChanged &&
    !input.added &&
    !input.removed &&
    input.kind !== "mode-only"
  )
    extra.push("Only the final line ending changed.");
  if (input.approximate)
    extra.push(
      "The versions differ too much to match line by line, so the changed part is shown as removed then added.",
    );
  return [what, ...extra].join(" ");
}
