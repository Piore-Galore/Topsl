import { afterEach, expect, test } from "vitest";
import { chmod, mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fixture } from "./helpers";
import { captureCandidate } from "../packages/workflows/candidates";
import { candidateFileDiff } from "../packages/workflows/candidate-diff";
import {
  goalFileDiff,
  loopCheckpointDiff,
} from "../packages/orchestration/goal-changes";
import {
  appendToDraft,
  composeDiffNotes,
  currentDiffNotes,
  DIFF_NOTE_LIMIT_MESSAGE,
  DIFF_NOTE_LIMITS,
  diffNoteDraftKey,
  diffNotesKey,
  earlierDiffNotes,
  linesWithNoteDrafts,
  parseDiffNotes,
  removeDiffNote,
  saveDiffNote,
  serializeDiffNotes,
  type DiffNote,
} from "../packages/domain/diff-notes";
import {
  commitConfirmationText,
  commitReviewId,
} from "../packages/domain/goal-commit";

const opened: Awaited<ReturnType<typeof fixture>>[] = [];
afterEach(async () => {
  for (const f of opened.splice(0)) {
    f.store.close();
    await rm(f.directory, { recursive: true, force: true });
  }
});

/** A baseline and a candidate of one folder, captured under two workflow ids. */
async function versions() {
  const f = await fixture();
  opened.push(f);
  const root = path.join(f.directory, "work");
  await mkdir(root);
  const file = (name: string) => path.join(root, name);
  const numbered = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`);
  await writeFile(file("module.ts"), `${numbered.join("\n")}\n`);
  await writeFile(file("gone.ts"), "bye\n");
  await writeFile(file("moved.ts"), "same content\n");
  await writeFile(file("tool.sh"), "#!/bin/sh\n");
  await writeFile(file("image.png"), Buffer.from([137, 80, 78, 71, 0, 1]));
  await writeFile(file("large.txt"), "x".repeat(500_001));
  await writeFile(file("ending.txt"), "no newline");
  const names = [
    "module.ts",
    "gone.ts",
    "moved.ts",
    "tool.sh",
    "image.png",
    "large.txt",
    "ending.txt",
  ];
  // The baseline belongs to an earlier goal, as a follow-on goal's does.
  const baseline = await captureCandidate(f.store, {
    root,
    projectId: "p",
    workflowId: "earlier-goal",
    selectedPaths: names,
  });
  numbered[14] = "line fifteen, changed";
  await writeFile(file("module.ts"), `${numbered.join("\n")}\n`);
  await rm(file("gone.ts"));
  await rename(file("moved.ts"), file("renamed.ts"));
  await writeFile(file("new.ts"), "one\ntwo\n");
  await writeFile(file("image.png"), Buffer.from([137, 80, 78, 71, 0, 2]));
  await writeFile(file("large.txt"), "y".repeat(500_001));
  await writeFile(file("ending.txt"), "no newline\n");
  if (process.platform !== "win32") await chmod(file("tool.sh"), 0o755);
  const candidate = await captureCandidate(f.store, {
    root,
    projectId: "p",
    workflowId: "this-goal",
    selectedPaths: [
      ...names.filter((n) => n !== "gone.ts" && n !== "moved.ts"),
      "renamed.ts",
      "new.ts",
    ],
  });
  // Later edits in the folder are never what the diff shows.
  await writeFile(file("module.ts"), "live editor bytes\n");
  return { f, baseline, candidate };
}

test("a goal's diff compares its stored baseline and candidate, even when the baseline came from an earlier goal", async () => {
  const { f, baseline, candidate } = await versions();
  f.store.put("project", { id: "p", realPath: f.directory });
  f.store.put("goal", {
    id: "g",
    projectId: "p",
    baselineCandidateId: baseline.id,
    candidateId: candidate.id,
  });
  expect(baseline.workflowId).not.toBe(candidate.workflowId);
  const result = goalFileDiff(f.store, "g", "module.ts");
  expect(result).toMatchObject({
    goalId: "g",
    baseCandidateId: baseline.id,
    candidateId: candidate.id,
    file: { kind: "modified", added: 1, removed: 1, omittedLines: 0 },
  });
  const rows = result.file.hunks[0].rows;
  expect(rows).toHaveLength(8);
  expect(rows[0]).toMatchObject({ kind: "context", old: 12, new: 12 });
  expect(rows[3]).toMatchObject({ kind: "remove", old: 15, text: "line 15" });
  expect(rows[4]).toMatchObject({
    kind: "add",
    new: 15,
    text: "line fifteen, changed",
  });

  // Ownership is the goal's project, checked for every record on the way.
  expect(() => goalFileDiff(f.store, "missing", "module.ts")).toThrow(
    /goal no longer exists/,
  );
  f.store.put("goal", { id: "no-candidate", projectId: "p" });
  expect(() => goalFileDiff(f.store, "no-candidate", "module.ts")).toThrow(
    /no changes to show yet/,
  );
  f.store.put("goal", {
    id: "orphan",
    projectId: "deleted-project",
    baselineCandidateId: baseline.id,
    candidateId: candidate.id,
  });
  expect(() => goalFileDiff(f.store, "orphan", "module.ts")).toThrow(
    /project no longer exists/,
  );
  f.store.put("project", { id: "q", realPath: f.directory });
  f.store.put("goal", {
    id: "foreign",
    projectId: "q",
    baselineCandidateId: baseline.id,
    candidateId: candidate.id,
  });
  expect(() => goalFileDiff(f.store, "foreign", "module.ts")).toThrow(
    /belongs to another project/,
  );
  expect(() => goalFileDiff(f.store, "g", "../outside")).toThrow();
  expect(() => goalFileDiff(f.store, "g", "tool.txt")).toThrow(
    /not part of this change/,
  );
});

test("each kind of file change says what it is", async () => {
  const { f, baseline, candidate } = await versions();
  const diff = (name: string) =>
    candidateFileDiff(f.store, baseline, candidate, name);
  expect(diff("new.ts")).toMatchObject({
    kind: "added",
    added: 2,
    removed: 0,
    summary: "New file.",
  });
  expect(diff("gone.ts")).toMatchObject({
    kind: "deleted",
    added: 0,
    removed: 1,
    summary: "Deleted file.",
  });
  expect(diff("renamed.ts")).toMatchObject({
    kind: "renamed",
    previousPath: "moved.ts",
    hunks: [],
    summary: "Renamed from moved.ts with no change to its content.",
  });
  expect(diff("moved.ts").summary).toMatch(/^Renamed to renamed\.ts/);
  expect(diff("image.png")).toMatchObject({
    kind: "modified",
    unavailable: "binary",
    hunks: [],
    summary: "Changed file. Binary file: its lines cannot be shown.",
  });
  expect(diff("large.txt")).toMatchObject({
    unavailable: "too-large",
    hunks: [],
    summary: "Changed file. Too large to show line by line.",
  });
  expect(diff("ending.txt")).toMatchObject({
    kind: "modified",
    hunks: [],
    summary: "Changed file. Only the final line ending changed.",
  });
  if (process.platform !== "win32")
    expect(diff("tool.sh")).toMatchObject({
      kind: "mode-only",
      hunks: [],
      summary: "Only the file mode changed: it is now executable.",
    });
});

test("a loop's diff uses only that run's own checkpoints", async () => {
  const { f, baseline, candidate } = await versions();
  f.store.put("project", { id: "p", realPath: f.directory });
  const checkpoint = (id: string, runId: string, candidateId: string) =>
    f.store.put("loop-checkpoint", { id, runId, projectId: "p", candidateId });
  checkpoint("c0", "run", baseline.id);
  checkpoint("c1", "run", candidate.id);
  checkpoint("x1", "other-run", candidate.id);
  const run = {
    id: "run",
    projectId: "p",
    publicationBaseCheckpointId: "c0",
    acceptedCheckpointId: "c1",
  };
  f.store.put("loop-run", run);
  expect(loopCheckpointDiff(f.store, "run", "new.ts").file).toMatchObject({
    kind: "added",
    added: 2,
  });
  f.store.put("loop-run", { ...run, acceptedCheckpointId: "x1" });
  expect(() => loopCheckpointDiff(f.store, "run", "new.ts")).toThrow(
    /belongs to another loop/,
  );
  f.store.put("loop-run", { ...run, acceptedCheckpointId: null });
  expect(() => loopCheckpointDiff(f.store, "run", "new.ts")).toThrow(
    /no accepted changes/,
  );
});

const note = (over: Partial<DiffNote>): DiffNote => ({
  id: "n1",
  candidateId: "cand-2",
  path: "src/b.ts",
  line: 7,
  quote: "  return total;",
  note: "Round this to two places.",
  ...over,
});

test("notes are kept per goal, edited and removed, and survive a round trip through the draft store", () => {
  expect(diffNotesKey("p", "g")).toBe("p:goal-notes:g");
  let notes = saveDiffNote([], note({}));
  notes = saveDiffNote(notes, note({ id: "n2", path: "src/a.ts", line: 3 }));
  notes = saveDiffNote(notes, note({ id: "n1", note: "  Round to two.  " }));
  expect(notes.map((n) => [n.id, n.note])).toEqual([
    ["n1", "Round to two."],
    ["n2", "Round this to two places."],
  ]);
  expect(parseDiffNotes(serializeDiffNotes(notes))).toEqual(notes);
  // Saving an emptied note removes it; an empty list stores nothing.
  expect(saveDiffNote(notes, note({ id: "n2", note: "  " }))).toHaveLength(1);
  expect(
    serializeDiffNotes(removeDiffNote(removeDiffNote(notes, "n1"), "n2")),
  ).toBe("");
  // Stored text is untrusted: malformed entries are dropped.
  expect(parseDiffNotes("not json")).toEqual([]);
  expect(parseDiffNotes('{"id":"x"}')).toEqual([]);
  expect(
    parseDiffNotes(
      JSON.stringify([note({}), { id: 1 }, note({ id: "bad", line: 0 }), null]),
    ),
  ).toEqual([note({})]);
});

test("unsaved note text is kept per candidate, file and line, and a full list refuses a new note", () => {
  const store = new Map<string, string>();
  const draft = (key: string) => store.get(key) ?? "";
  const key = diffNoteDraftKey("cand-2", "src/b.ts", 10);
  // Two fields open at once keep separate text, as do other files,
  // candidates and an edit of a saved note on the same line.
  const others = [
    diffNoteDraftKey("cand-2", "src/b.ts", 12),
    diffNoteDraftKey("cand-2", "src/a.ts", 10),
    diffNoteDraftKey("cand-1", "src/b.ts", 10),
    diffNoteDraftKey("cand-2", "src/b.ts", 10, "n1"),
    diffNoteDraftKey("cand-2:src", "b.ts", 10),
  ];
  expect(new Set([key, ...others]).size).toBe(6);
  expect(key).not.toBe(diffNotesKey("cand-2", "src/b.ts"));
  store.set(key, "A long note on line 10");
  store.set(others[0], "And one on line 12");
  store.set(others[2], "On an earlier version");
  // Reopening the file shows the fields that still hold text.
  expect(
    linesWithNoteDrafts(draft, "cand-2", "src/b.ts", [9, 10, 11, 12]),
  ).toEqual([10, 12]);
  expect(linesWithNoteDrafts(draft, "cand-2", "src/a.ts", [10, 12])).toEqual(
    [],
  );

  // At the limit a new note is not added, and the caller can tell: the list
  // is the same one. An existing note can still be edited.
  let full: DiffNote[] = [];
  for (let i = 0; i < DIFF_NOTE_LIMITS.notes; i++)
    full = saveDiffNote(full, note({ id: `n${i}`, line: i + 1 }));
  expect(full).toHaveLength(DIFF_NOTE_LIMITS.notes);
  const refused = saveDiffNote(full, note({ id: "extra" }));
  expect(refused).toBe(full);
  expect(refused.some((n) => n.id === "extra")).toBe(false);
  expect(saveDiffNote(full, note({ id: "n0", note: "Edited" }))[0].note).toBe(
    "Edited",
  );
  expect(DIFF_NOTE_LIMIT_MESSAGE).toContain(String(DIFF_NOTE_LIMITS.notes));
});

test("only notes on the current candidate go into the message; older ones are set apart", () => {
  const notes = [
    note({ id: "old", candidateId: "cand-1", line: 2 }),
    note({ id: "b" }),
    note({
      id: "a",
      path: "src/a.ts",
      line: 12,
      quote: "const x = 1;\n",
      note: "Name this.\nIt is unclear.",
    }),
  ];
  const current = currentDiffNotes(notes, "cand-2");
  expect(current.map((n) => n.id)).toEqual(["a", "b"]);
  expect(earlierDiffNotes(notes, "cand-2").map((n) => n.id)).toEqual(["old"]);
  const message = composeDiffNotes(current);
  expect(message).toBe(
    [
      "Notes on the changes:",
      "",
      "src/a.ts:12",
      "> const x = 1;",
      "Name this.",
      "It is unclear.",
      "",
      "src/b.ts:7",
      ">   return total;",
      "Round this to two places.",
    ].join("\n"),
  );
  expect(composeDiffNotes([current[1]])).toMatch(/^A note on the changes:/);
  expect(composeDiffNotes([])).toBe("");
  // Appending keeps what the owner already typed and never replaces it.
  expect(appendToDraft("", message)).toBe(message);
  expect(appendToDraft("Please also add a test.\n\n", message)).toBe(
    `Please also add a test.\n\n${message}`,
  );
  expect(appendToDraft("typed", "")).toBe("typed");
});

test("the commit confirmation names the folder, branch, files, message, hooks and that nothing is pushed", () => {
  const text = commitConfirmationText({
    root: "/work/project",
    branch: "main",
    detached: false,
    head: "abc1234",
    files: [
      { path: "src/a.ts", change: "modified" },
      { path: "old.ts", change: "deleted" },
    ],
    message: "Add the parser test",
  });
  expect(text).toContain("Folder: /work/project");
  expect(text).toContain("Commit to: branch main (now at abc1234)");
  expect(text).toContain("2 files will be committed:");
  expect(text).toContain("modified: src/a.ts\ndeleted: old.ts");
  expect(text).toContain("Message:\nAdd the parser test");
  expect(text).toMatch(/commit hooks will run/);
  expect(text).toMatch(/Nothing is pushed\.$/);
  expect(
    commitConfirmationText({
      root: "/w",
      branch: null,
      detached: true,
      head: "abc1234",
      files: [{ path: "a", change: "added" }],
      message: "m",
    }),
  ).toContain("detached HEAD at abc1234");
  // The message travels in the review id and comes back unchanged.
  const id = commitReviewId("goal-1", "Fix: ünïcode\nsecond line");
  const at = id.lastIndexOf(":");
  expect(id.slice(0, at)).toBe("goal-1");
  expect(Buffer.from(id.slice(at + 1), "base64url").toString("utf8")).toBe(
    "Fix: ünïcode\nsecond line",
  );
});
