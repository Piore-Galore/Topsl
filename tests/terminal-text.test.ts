import { expect, test } from "vitest";
import {
  appendReplay,
  bufferTail,
  isFindShortcut,
  matchCountLabel,
  terminalReplayLimit,
  terminalScrollback,
  softwareGraphics,
} from "../packages/domain/terminal-text";

const key = (
  key: string,
  modifiers: Partial<Record<string, boolean>> = {},
) => ({
  key,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...modifiers,
});

test("scrollback is 10,000 lines with a replay buffer in proportion", () => {
  expect(terminalScrollback).toBe(10_000);
  expect(terminalReplayLimit).toBeGreaterThanOrEqual(3 * 262_144);
  expect(terminalReplayLimit).toBeLessThanOrEqual(2 * 1_048_576);
});

test("replay text stays bounded and is cut at a line start", () => {
  expect(appendReplay("ab", "cd", 10, 4)).toBe("abcd");
  // Within the slack nothing is copied or cut.
  expect(appendReplay("0123456789", "abcd", 10, 4)).toHaveLength(14);
  const cut = appendReplay("line one\nline two\n", "line three\n", 12, 2);
  expect(cut).toBe("line three\n");
  expect(appendReplay("x".repeat(20), "y".repeat(5), 10, 2)).toBe(
    "x".repeat(5) + "y".repeat(5),
  );
  let text = "";
  for (let i = 0; i < 2000; i++)
    text = appendReplay(text, "0123456789\n", 500, 100);
  expect(text.length).toBeLessThanOrEqual(600);
  expect(text.startsWith("0123456789\n")).toBe(true);
});

test("the copied tail joins wrapped rows and drops the empty rows below", () => {
  const rows = [
    { text: "one", wrapped: false },
    { text: "a long li", wrapped: false },
    { text: "ne", wrapped: true },
    { text: "three   ", wrapped: false },
    { text: "", wrapped: false },
    { text: "   ", wrapped: false },
  ];
  expect(bufferTail(rows, 200)).toBe("one\na long line\nthree");
  expect(bufferTail(rows, 2)).toBe("a long line\nthree");
  expect(bufferTail([], 200)).toBe("");
  const many = Array.from({ length: 500 }, (_, i) => ({
    text: `row ${i}`,
    wrapped: false,
  }));
  const tail = bufferTail(many).split("\n");
  expect(tail).toHaveLength(200);
  expect(tail[0]).toBe("row 300");
});

test("find opens with Cmd+F on macOS and Ctrl+Shift+F elsewhere", () => {
  expect(isFindShortcut(key("f", { metaKey: true }), true)).toBe(true);
  expect(
    isFindShortcut(key("F", { ctrlKey: true, shiftKey: true }), false),
  ).toBe(true);
  // Plain Ctrl+F belongs to the program in the terminal, on every system.
  expect(isFindShortcut(key("f", { ctrlKey: true }), false)).toBe(false);
  expect(isFindShortcut(key("f", { ctrlKey: true }), true)).toBe(false);
  expect(isFindShortcut(key("f", { metaKey: true }), false)).toBe(false);
  expect(isFindShortcut(key("f"), true)).toBe(false);
  expect(isFindShortcut(key("g", { metaKey: true }), true)).toBe(false);
  expect(isFindShortcut(key("f", { metaKey: true, altKey: true }), true)).toBe(
    false,
  );
  // Keys pressed while composing text are left alone.
  expect(
    isFindShortcut({ ...key("f", { metaKey: true }), isComposing: true }, true),
  ).toBe(false);
  expect(
    isFindShortcut({ ...key("f", { metaKey: true }), keyCode: 229 }, true),
  ).toBe(false);
});

test("the match count reads clearly in every state", () => {
  expect(matchCountLabel("", null)).toBe("");
  expect(matchCountLabel("x", null)).toBe("No matches");
  expect(matchCountLabel("x", { resultIndex: -1, resultCount: 0 })).toBe(
    "No matches",
  );
  expect(matchCountLabel("x", { resultIndex: 0, resultCount: 3 })).toBe(
    "1 of 3",
  );
  expect(matchCountLabel("x", { resultIndex: -1, resultCount: 1 })).toBe(
    "1 match",
  );
  expect(matchCountLabel("x", { resultIndex: -1, resultCount: 1000 })).toBe(
    "1000+ matches",
  );
});

test("only a real graphics card draws terminals", () => {
  for (const name of [
    "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)",
    "ANGLE (Mesa, llvmpipe (LLVM 15.0.7, 256 bits), OpenGL 4.5)",
    "ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11)",
    "Apple Software Renderer",
  ])
    expect(softwareGraphics(name), name).toBe(true);
  for (const name of [
    "ANGLE (Apple, ANGLE Metal Renderer: Apple M5, Unspecified Version)",
    "ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11 vs_5_0 ps_5_0, D3D11)",
    "ANGLE (Intel, Mesa Intel(R) UHD Graphics 620 (KBL GT2), OpenGL 4.6)",
  ])
    expect(softwareGraphics(name), name).toBe(false);
});
