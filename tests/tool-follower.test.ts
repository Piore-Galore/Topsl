import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ToolFollower } from "../packages/runtime/tool-follower";
import { toolStatusReply } from "../packages/domain/tool-signals";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function follow(catalogId: string | null = null, prompt: string | null = null) {
  const written: string[] = [],
    changed = vi.fn();
  const tool = new ToolFollower(
    { catalogId, write: (data) => written.push(data), changed },
    prompt,
  );
  return { tool, written, changed };
}
const report = (state: string) => `\x1b]7501;state=${state}\x07`;
const pasted = (text: string) => `\x1b[200~${text}\x1b[201~`;

describe("what a tool does", () => {
  test("the best source speaks, until it has long been silent", () => {
    const { tool, changed } = follow("gemini");
    tool.output("\x1b]0;✦  Working… (app)\x07");
    expect(tool.now.activity).toBe("working");
    tool.output(report("blocked"));
    expect(tool.now.activity).toBe("waiting");
    // A title no longer counts, and neither does a report once a hook speaks.
    tool.output("\x1b]0;◇  Ready (app)\x07");
    expect(tool.now.activity).toBe("waiting");
    tool.hook({ activity: "working", failed: false, message: "Edit" });
    tool.output(report("done"));
    expect(tool.now).toEqual({
      activity: "working",
      failed: false,
      message: "Edit",
    });
    expect(changed).toHaveBeenCalledTimes(3);
    vi.advanceTimersByTime(121_000);
    tool.output(report("done"));
    expect(tool.now.activity).toBe("ready");
  });
  test("the protocol's question gets its one answer", () => {
    const { tool, written } = follow();
    tool.output("\x1b]7501;?\x1b\\");
    expect(written).toEqual([toolStatusReply]);
  });
  test("work the owner interrupts ends once the screen rests", () => {
    const { tool } = follow("gemini");
    tool.hook({ activity: "working", failed: false, message: null });
    tool.input("\x1b");
    vi.advanceTimersByTime(2_000);
    tool.output("still drawing");
    vi.advanceTimersByTime(2_000);
    expect(tool.now.activity).toBe("working");
    vi.advanceTimersByTime(1_500);
    expect(tool.now.activity).toBe("ready");
    // An arrow key is not an interruption.
    tool.hook({ activity: "working", failed: false, message: null });
    tool.input("\x1b[A");
    vi.advanceTimersByTime(10_000);
    expect(tool.now.activity).toBe("working");
  });
  test("a tool that goes on after Escape stays at work", () => {
    const { tool } = follow("gemini");
    tool.hook({ activity: "working", failed: false, message: null });
    tool.input("\x1b");
    vi.advanceTimersByTime(1_000);
    tool.hook({ activity: "working", failed: false, message: "Shell" });
    vi.advanceTimersByTime(20_000);
    expect(tool.now.activity).toBe("working");
  });
});

describe("a pasted starting prompt", () => {
  test("waits for a screen that takes pasted text and rests, then presses Enter once", () => {
    const { tool, written } = follow("aider", "Fix it\nplease");
    vi.advanceTimersByTime(5_000);
    tool.output("starting");
    vi.advanceTimersByTime(5_000);
    expect(written).toEqual([]);
    tool.output("\x1b[?2004h");
    vi.advanceTimersByTime(1_000);
    tool.output("> ");
    vi.advanceTimersByTime(1_400);
    expect(written).toEqual([]);
    vi.advanceTimersByTime(100);
    expect(written).toEqual([pasted("Fix it\nplease")]);
    vi.advanceTimersByTime(500);
    expect(written).toEqual([pasted("Fix it\nplease"), "\r"]);
    vi.advanceTimersByTime(120_000);
    expect(written).toHaveLength(2);
    expect(tool.unsent).toBeNull();
  });
  test("never answers a question of the tool's own", () => {
    const { tool, written } = follow("kiro", "Fix it");
    tool.output(`\x1b[?2004h${report("blocked")}Trust this folder?`);
    vi.advanceTimersByTime(30_000);
    expect(written).toEqual([]);
    tool.output(report("idle"));
    vi.advanceTimersByTime(1_500);
    expect(written).toEqual([pasted("Fix it")]);
    // One that asks between the text and Enter gets no Enter.
    tool.output(report("blocked"));
    vi.advanceTimersByTime(5_000);
    expect(written).toHaveLength(1);
  });
  test("a screen that never rests gets it after a while", () => {
    const { tool, written } = follow("crush", "Fix it");
    tool.output("\x1b[?2004h");
    for (let n = 0; n < 25; n++) {
      vi.advanceTimersByTime(1_000);
      tool.output("tick");
    }
    expect(written[0]).toBe(pasted("Fix it"));
  });
  test("goes back to the owner when the tool never takes it, or the owner types first", () => {
    const never = follow("amp", "Fix it");
    never.tool.output("no such screen");
    vi.advanceTimersByTime(60_000);
    expect(never.written).toEqual([]);
    expect(never.tool.unsent).toBe("Fix it");
    never.tool.dismiss();
    expect(never.tool.unsent).toBeNull();
    const typed = follow("amp", "Fix it");
    typed.tool.output("\x1b[?2004h");
    // The terminal's own answer to the tool is not the owner typing.
    typed.tool.input("\x1b[?62;22c");
    expect(typed.tool.unsent).toBeNull();
    typed.tool.input("y");
    vi.advanceTimersByTime(60_000);
    expect(typed.written).toEqual([]);
    expect(typed.tool.unsent).toBe("Fix it");
  });
  test("a second Enter goes only to tools that can miss the first, and only if nothing started", () => {
    const idle = follow("qwen-code", "Fix it");
    idle.tool.output("\x1b[?2004h");
    vi.advanceTimersByTime(4_000);
    expect(idle.written).toEqual([pasted("Fix it"), "\r", "\r"]);
    const busy = follow("qwen-code", "Fix it");
    busy.tool.output("\x1b[?2004h");
    vi.advanceTimersByTime(2_000);
    busy.tool.hook({ activity: "working", failed: false, message: null });
    vi.advanceTimersByTime(4_000);
    expect(busy.written).toEqual([pasted("Fix it"), "\r"]);
  });
  test("a closed terminal gets nothing more", () => {
    const { tool, written } = follow("amp", "Fix it");
    tool.output("\x1b[?2004h");
    tool.close();
    vi.advanceTimersByTime(60_000);
    expect(written).toEqual([]);
  });
});
