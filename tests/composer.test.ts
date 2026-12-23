import { describe, expect, test } from "vitest";
import {
  applyMention,
  droppedFilesText,
  droppedPath,
  insertText,
  mentionAt,
  pathText,
  recallHistory,
  recallStep,
  sendGate,
} from "../packages/domain/composer";
import { commandSchema } from "../packages/domain/commands";

describe("composer file mentions", () => {
  test("an @ at a word start is a mention up to the caret", () => {
    expect(mentionAt("@", 1)).toEqual({ start: 0, end: 1, query: "" });
    expect(mentionAt("see @src/ma", 11)).toEqual({
      start: 4,
      end: 11,
      query: "src/ma",
    });
    expect(mentionAt("line\n@read", 10)?.query).toBe("read");
    expect(mentionAt("(@pack", 6)?.query).toBe("pack");
    // The caret is in the middle of the token: only the part before it.
    expect(mentionAt("@readme.md", 5)?.query).toBe("read");
  });
  test("an @ inside a word or an e-mail address is plain text", () => {
    expect(mentionAt("mail me@example.com", 19)).toBeNull();
    expect(mentionAt("a@b", 3)).toBeNull();
    expect(mentionAt("@a@b", 4)).toBeNull();
    expect(mentionAt("@file done", 10)).toBeNull();
    expect(mentionAt("@file ", 6)).toBeNull();
    expect(mentionAt("no mention", 5)).toBeNull();
    expect(mentionAt("@x", 0)).toBeNull();
    expect(mentionAt("@x", 9)).toBeNull();
  });
  test("choosing replaces the token with the path as text", () => {
    const text = "fix @comp please";
    const edit = applyMention(text, mentionAt(text, 9)!, "src/composer.tsx");
    expect(edit.text).toBe("fix src/composer.tsx please");
    expect(edit.caret).toBe("fix src/composer.tsx".length);
    // Nothing follows: a space is added so typing continues, and the
    // inserted path does not reopen the list.
    const end = applyMention("@re", mentionAt("@re", 3)!, "README.md");
    expect(end).toEqual({ text: "README.md ", caret: 10 });
    expect(mentionAt(end.text, end.caret)).toBeNull();
  });
  test("a path with spaces goes in backticks", () => {
    expect(pathText("docs/My Notes.md")).toBe("`docs/My Notes.md`");
    expect(pathText("docs/notes.md")).toBe("docs/notes.md");
    expect(
      applyMention("@my", mentionAt("@my", 3)!, "docs/My Notes.md").text,
    ).toBe("`docs/My Notes.md` ");
  });
  test("project-files-query is a bounded read command", () => {
    const ok = commandSchema.parse({
      type: "project-files-query",
      projectId: "p",
      query: "",
    });
    expect(ok).toMatchObject({ limit: 20 });
    for (const bad of [
      { query: "x".repeat(257) },
      { limit: 0 },
      { limit: 21 },
      { projectId: "" },
    ])
      expect(
        commandSchema.safeParse({
          type: "project-files-query",
          projectId: "p",
          query: "",
          limit: 5,
          ...bad,
        }).success,
      ).toBe(false);
  });
});

describe("dropped and pasted files", () => {
  test("a file inside the project becomes a project-relative path", () => {
    expect(droppedPath("/work/app/src/a.ts", ["/work/app"])).toEqual({
      path: "src/a.ts",
      outside: false,
    });
    expect(droppedPath("/work/app/src/a.ts", ["/work/app/"]).path).toBe(
      "src/a.ts",
    );
    expect(droppedPath("/work/app", ["/work/app"]).path).toBe(".");
    expect(droppedPath("C:\\Work\\App\\src\\a.ts", ["c:\\work\\app"])).toEqual({
      path: "src/a.ts",
      outside: false,
    });
    // The second root is the resolved folder.
    expect(
      droppedPath("/private/tmp/app/a.ts", ["/tmp/app", "/private/tmp/app"])
        .path,
    ).toBe("a.ts");
  });
  test("a file outside the project keeps its absolute path and is marked", () => {
    for (const [file, roots] of [
      ["/work/application/a.ts", ["/work/app"]],
      ["/work/app/../secret.txt", ["/work/app"]],
      ["/work/App/a.ts", ["/work/app"]],
      ["/elsewhere/a.ts", [undefined, null, ""]],
      ["C:\\other\\a.ts", ["/work/app"]],
    ] as const)
      expect(droppedPath(file, [...roots])).toEqual({
        path: file,
        outside: true,
      });
  });
  test("several files become one line; pathless ones are counted", () => {
    expect(
      droppedFilesText(
        ["/work/app/a.ts", "", "/work/app/my file.md", "/tmp/out.png"],
        ["/work/app"],
      ),
    ).toEqual({
      text: "a.ts `my file.md` /tmp/out.png",
      outside: 1,
      missing: 1,
    });
    expect(droppedFilesText([""], ["/work/app"])).toEqual({
      text: "",
      outside: 0,
      missing: 1,
    });
  });
  test("inserted text is spaced from its neighbours and replaces the selection", () => {
    expect(insertText("", 0, 0, "a.ts")).toEqual({ text: "a.ts ", caret: 5 });
    expect(insertText("see", 3, 3, "a.ts").text).toBe("see a.ts ");
    expect(insertText("see this now", 4, 8, "a.ts")).toEqual({
      text: "see a.ts now",
      caret: 8,
    });
  });
});

describe("prompt recall", () => {
  const history = ["first", "second", "third"];
  test("back walks to the oldest message and stops there", () => {
    expect(recallStep(history, null, "back")).toEqual({
      index: 2,
      text: "third",
    });
    expect(recallStep(history, 2, "back")).toEqual({
      index: 1,
      text: "second",
    });
    expect(recallStep(history, 0, "back")).toBeNull();
  });
  test("forward returns to an empty composer after the newest", () => {
    expect(recallStep(history, 0, "forward")).toEqual({
      index: 1,
      text: "second",
    });
    expect(recallStep(history, 2, "forward")).toEqual({
      index: null,
      text: "",
    });
    expect(recallStep(history, null, "forward")).toBeNull();
  });
  test("nothing to recall leaves the keys alone", () => {
    expect(recallStep([], null, "back")).toBeNull();
  });
  test("history drops empty messages and immediate repeats", () => {
    expect(recallHistory(["a", " ", "a", "b ", "a"])).toEqual(["a", "b", "a"]);
  });
});

describe("New session Send gate", () => {
  test("an empty ready list blocks only after it was read again", () => {
    expect(sendGate({ loaded: false, readyRoutes: 0, rechecked: false })).toBe(
      "ready",
    );
    expect(sendGate({ loaded: true, readyRoutes: 0, rechecked: false })).toBe(
      "checking",
    );
    expect(sendGate({ loaded: true, readyRoutes: 0, rechecked: true })).toBe(
      "blocked",
    );
    expect(sendGate({ loaded: true, readyRoutes: 1, rechecked: true })).toBe(
      "ready",
    );
  });
});
