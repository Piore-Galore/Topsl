import { expect, test } from "vitest";
import {
  fileDiffSummary,
  hunkHeader,
  lineDiff,
  omittedText,
  splitLines,
} from "../packages/domain/line-diff";

const lines = (count: number, prefix = "line ") =>
  Array.from({ length: count }, (_, i) => `${prefix}${i + 1}`);

/** Replays a diff's rows over the old text to rebuild the new text. */
function signs(diff: ReturnType<typeof lineDiff>) {
  return diff.hunks.map((h) =>
    h.rows
      .map(
        (r) =>
          `${r.kind === "add" ? "+" : r.kind === "remove" ? "-" : " "}${r.text}`,
      )
      .join("\n"),
  );
}

test("a one-line change shows three context lines each side with both line numbers", () => {
  const before = lines(20);
  const after = [...before];
  after[9] = "changed";
  const diff = lineDiff(before, after);
  expect(diff).toMatchObject({
    added: 1,
    removed: 1,
    omittedLines: 0,
    approximate: false,
  });
  expect(diff.hunks).toHaveLength(1);
  expect(hunkHeader(diff.hunks[0])).toBe("@@ -7,7 +7,7 @@");
  expect(signs(diff)[0]).toBe(
    [
      " line 7",
      " line 8",
      " line 9",
      "-line 10",
      "+changed",
      " line 11",
      " line 12",
      " line 13",
    ].join("\n"),
  );
  const rows = diff.hunks[0].rows;
  expect(rows[3]).toMatchObject({ kind: "remove", old: 10, new: null });
  expect(rows[4]).toMatchObject({ kind: "add", old: null, new: 10 });
  expect(rows[5]).toMatchObject({ kind: "context", old: 11, new: 11 });
});

test("distant changes make separate hunks and close ones share a hunk; numbers follow insertions", () => {
  const before = lines(40);
  const after = [...before];
  after.splice(2, 0, "inserted a", "inserted b");
  after[32] = "late change"; // old line 31
  const diff = lineDiff(before, after);
  expect(diff.hunks.map(hunkHeader)).toEqual([
    "@@ -1,5 +1,7 @@",
    "@@ -28,7 +30,7 @@",
  ]);
  expect(diff.hunks[1].rows.find((r) => r.kind === "add")).toMatchObject({
    new: 33,
    text: "late change",
  });
  // Two changes six lines apart meet in the middle: one hunk.
  const near = [...before];
  near[10] = "a";
  near[17] = "b";
  expect(lineDiff(before, near).hunks).toHaveLength(1);
  near[18] = "line 19";
  near[17] = "line 18";
  near[18] = "b"; // now eight lines apart: context no longer touches
  expect(lineDiff(before, near).hunks).toHaveLength(2);
});

test("added, emptied and identical texts", () => {
  const added = lineDiff([], ["a", "b"]);
  expect(hunkHeader(added.hunks[0])).toBe("@@ -0,0 +1,2 @@");
  expect(added).toMatchObject({ added: 2, removed: 0 });
  const removed = lineDiff(["a", "b"], []);
  expect(hunkHeader(removed.hunks[0])).toBe("@@ -1,2 +0,0 @@");
  expect(lineDiff(["a"], ["a"])).toMatchObject({
    hunks: [],
    added: 0,
    removed: 0,
  });
  expect(splitLines("a\nb\n")).toEqual(["a", "b"]);
  expect(splitLines("a\nb")).toEqual(["a", "b"]);
  expect(splitLines("")).toEqual([]);
  expect(splitLines("\n")).toEqual([""]);
});

test("the diff is minimal for interleaved edits, not a block replace", () => {
  const before = ["a", "b", "c", "d", "e", "f"];
  const after = ["a", "x", "c", "d", "y", "f", "g"];
  const diff = lineDiff(before, after, { context: 0 });
  expect(diff).toMatchObject({ added: 3, removed: 2 });
  expect(signs(diff)).toEqual(["-b\n+x", "-e\n+y", "+g"]);
});

test("output is bounded and says how many lines it left out; counts stay complete", () => {
  const before = lines(50);
  const after = lines(900, "new ");
  const diff = lineDiff(before, after, { maxRows: 100 });
  expect(diff.added).toBe(900);
  expect(diff.removed).toBe(50);
  const shown = diff.hunks.reduce((n, h) => n + h.rows.length, 0);
  expect(shown).toBe(100);
  expect(diff.omittedLines).toBe(850);
  expect(omittedText(diff.omittedLines)).toBe("850 more lines not shown");
  expect(omittedText(1)).toBe("1 more line not shown");
  expect(omittedText(0)).toBe("");
  // A very long line is cut and marked, not passed through whole.
  const long = lineDiff(["short"], ["y".repeat(5000)], { maxLineLength: 100 });
  expect(long.hunks[0].rows[1]).toMatchObject({ clipped: true });
  expect(long.hunks[0].rows[1].text).toHaveLength(100);
});

test("texts too different to compare within the limit are shown as a block and marked approximate", () => {
  const before = lines(300, "old ");
  const after = lines(300, "new ");
  const diff = lineDiff(before, after, { maxDistance: 50 });
  expect(diff).toMatchObject({ approximate: true, added: 300, removed: 300 });
  // Within the limit the same comparison is exact.
  expect(lineDiff(before, after).approximate).toBe(false);
});

test("a large file with scattered edits is compared exactly and quickly", () => {
  const before = lines(20_000);
  const after = [...before];
  for (let i = 100; i < 20_000; i += 500) after[i] = `edit ${i}`;
  const started = Date.now();
  const diff = lineDiff(before, after);
  expect(Date.now() - started).toBeLessThan(5000);
  expect(diff).toMatchObject({ added: 40, removed: 40, approximate: false });
  expect(diff.hunks).toHaveLength(40);
});

test("each kind of change says what it is", () => {
  const base = {
    previousPath: null,
    unavailable: null,
    contentChanged: true,
    added: 1,
    removed: 1,
    approximate: false,
  } as const;
  expect(fileDiffSummary({ ...base, kind: "added" })).toBe("New file.");
  expect(fileDiffSummary({ ...base, kind: "deleted" })).toBe("Deleted file.");
  expect(
    fileDiffSummary({ ...base, kind: "modified", unavailable: "binary" }),
  ).toBe("Changed file. Binary file: its lines cannot be shown.");
  expect(
    fileDiffSummary({ ...base, kind: "modified", unavailable: "too-large" }),
  ).toBe("Changed file. Too large to show line by line.");
  expect(
    fileDiffSummary({
      ...base,
      kind: "renamed",
      previousPath: "a.ts",
      contentChanged: false,
      added: 0,
      removed: 0,
    }),
  ).toBe("Renamed from a.ts with no change to its content.");
  expect(
    fileDiffSummary({
      ...base,
      kind: "mode-only",
      mode: "executable",
      contentChanged: false,
      added: 0,
      removed: 0,
    }),
  ).toBe("Only the file mode changed: it is now executable.");
  expect(
    fileDiffSummary({ ...base, kind: "modified", added: 0, removed: 0 }),
  ).toBe("Changed file. Only the final line ending changed.");
});
