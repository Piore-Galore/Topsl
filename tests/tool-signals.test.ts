import { describe, expect, test } from "vitest";
import {
  titleActivity,
  toolSignals,
  toolText,
  type ToolSignal,
} from "../packages/domain/tool-signals";

const b64 = (text: string) => Buffer.from(text, "utf8").toString("base64");
const read = (...chunks: string[]) => {
  const signals = toolSignals();
  return chunks.flatMap((chunk) => signals(chunk));
};

describe("a tool's status reports", () => {
  test("each state and its message is read among ordinary output", () => {
    expect(
      read(
        `hello\x1b[31mred\x1b[0m\x1b]7501;app=grok-build:state=blocked:kind=permission:msg=${b64("approve Write: ä.ts")}\x1b\\tail`,
      ),
    ).toEqual([
      {
        type: "status",
        activity: "waiting",
        failed: false,
        message: "approve Write: ä.ts",
      },
    ]);
    const activity = (state: string) =>
      (read(`\x1b]7501;state=${state}\x07`)[0] as any)?.activity;
    expect(
      ["working", "idle", "done", "error", "clear", "other"].map(activity),
    ).toEqual(["working", "ready", "ready", "ready", null, undefined]);
  });
  test("a report cut anywhere by the terminal's chunks reads the same", () => {
    const whole = `x\x1b]0;title one\x07\x1b[?2004h\x1b]7501;state=working:msg=${b64("Editing")}\x1b\\\x1b]7501;?\x1b\\y`;
    const expected: ToolSignal[] = [
      { type: "title", title: "title one" },
      { type: "paste", on: true },
      {
        type: "status",
        activity: "working",
        failed: false,
        message: "Editing",
      },
      { type: "query" },
    ];
    expect(read(whole)).toEqual(expected);
    for (let cut = 1; cut < whole.length; cut++)
      expect(read(whole.slice(0, cut), whole.slice(cut)), `${cut}`).toEqual(
        expected,
      );
    expect(read(...whole)).toEqual(expected);
  });
  test("subagents, malformed reports and endless sequences say nothing", () => {
    expect(read("\x1b]7501;id=a/b:state=working\x07")).toEqual([]);
    expect(read("\x1b]7501;state=\x07\x1b]7501;nonsense\x07")).toEqual([]);
    const signals = toolSignals();
    signals("\x1b]7501;state=working:msg=");
    for (let i = 0; i < 50; i++) signals("A".repeat(1000));
    // The oversized report was dropped, and reading goes on after it.
    expect(signals("\x07\x1b]7501;state=done\x07")).toEqual([
      { type: "status", activity: "ready", failed: false, message: null },
    ]);
  });
  test("a message cannot carry control or direction marks", () => {
    expect(toolText("a\u202eb\x1b[2Jc\n d")).toBe("a b [2Jc d");
    expect(toolText("x".repeat(300))).toHaveLength(200);
    expect(toolText("  ")).toBeNull();
    expect(toolText(7)).toBeNull();
  });
});

test("paste mode is read alone and together with other modes", () => {
  expect(read("\x1b[?2004h", "\x1b[?1049;2004l", "\x1b[?25h")).toEqual([
    { type: "paste", on: true },
    { type: "paste", on: false },
  ]);
});

test("window titles say what their tool means by them", () => {
  const cases: Array<
    [string | null, string, ReturnType<typeof titleActivity>]
  > = [
    ["cursor", "Fix login - ⏳ Working ...", "working"],
    ["cursor", "Fix login - 🔐 Waiting for confirmation", "waiting"],
    ["cursor", "Fix login - ✅ Ready (topsl)", "ready"],
    ["cursor", "Cursor Agent", null],
    ["gemini", "✦  Working… (app)", "working"],
    ["gemini", "✋  Action Required (app)", "waiting"],
    ["gemini", "◇  Ready (app)", "ready"],
    ["qoder", "▲ Rename it | Approve", "waiting"],
    ["minimax-code", "Needs approval | app | MCode", "waiting"],
    ["minimax-code", "constructor | app | MCode", null],
    ["grok", "⚠ Action required - ⠋ - fix - grok", "waiting"],
    ["grok", "⠋ - fix - grok", "working"],
    ["opencode", "⠋ OC | Fix", "working"],
    ["opencode", "OC | Fix", "ready"],
    ["pi", "π ! app", "waiting"],
    ["omp", "OMP : app", "working"],
    [null, "⠙ building", "working"],
    ["aider", "zsh", null],
  ];
  for (const [tool, title, activity] of cases)
    expect(titleActivity(tool, title, null), `${tool}: ${title}`).toBe(
      activity,
    );
  // Work that the title showed ends when its mark goes.
  expect(titleActivity("aider", "aider", "working")).toBe("ready");
});
