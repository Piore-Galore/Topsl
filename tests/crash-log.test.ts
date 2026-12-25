import { EventEmitter } from "node:events";
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import {
  attachCrashLog,
  crashLogFile,
  crashLogPrevious,
  createCrashLog,
  diagnosticsText,
  sanitiseMessage,
} from "../apps/desktop/crash-log";

const home = path.join(path.sep, "Users", "owner");
const folder = () =>
  path.join(mkdtempSync(path.join(os.tmpdir(), "topsl-log-")), "logs");
const make = (directory: string, maxBytes?: number) =>
  createCrashLog({
    directory,
    version: "1.2.3",
    home,
    maxBytes,
    now: () => new Date("2026-12-22T10:00:00.000Z"),
  });

test("a message is one sanitised line with the home folder as ~", () => {
  const error = new TypeError(
    `Cannot read ${path.join(home, "repos", "x", "a.ts")}\nBearer abcdefghijklmnop sk-abcdefghijklmnop\u001b[31m`,
  );
  const message = sanitiseMessage(error, home);
  expect(message).toContain(`~${path.sep}repos`);
  expect(message.startsWith("TypeError: ")).toBe(true);
  expect(message).not.toContain(home);
  expect(message).not.toContain("abcdefghijklmnop");
  expect(message).not.toMatch(/[\u0000-\u001f]/);
  expect(sanitiseMessage("x".repeat(5000), home).length).toBeLessThanOrEqual(
    400,
  );
  // The stack is never part of the message.
  expect(message).not.toContain("at ");
});

test("each event is one JSON line with only the agreed fields", () => {
  const directory = folder();
  const log = make(directory);
  expect(log.record("service-exit", 3)).toBe(true);
  expect(
    log.record("main-exception", "ENOENT", new Error(`no ${home}/file`)),
  ).toBe(true);
  const lines = readFileSync(path.join(directory, crashLogFile), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  expect(lines).toEqual([
    {
      time: "2026-12-22T10:00:00.000Z",
      source: "service-exit",
      code: 3,
      version: "1.2.3",
      message: "",
    },
    {
      time: "2026-12-22T10:00:00.000Z",
      source: "main-exception",
      code: "ENOENT",
      version: "1.2.3",
      message: "no ~/file",
    },
  ]);
  expect(log.recent(1)).toHaveLength(1);
  expect(JSON.parse(log.recent(1)[0]).source).toBe("main-exception");
});

test.skipIf(process.platform === "win32")(
  "the folder and files are readable by the owner only",
  () => {
    const directory = folder();
    const log = make(directory);
    log.record("proxy-exit", 1);
    expect(statSync(directory).mode & 0o777).toBe(0o700);
    expect(statSync(path.join(directory, crashLogFile)).mode & 0o777).toBe(
      0o600,
    );
  },
);

test("the log rotates into two capped files", () => {
  const directory = folder();
  const log = make(directory, 600);
  for (let i = 0; i < 200; i++) log.record("service-exit", i);
  expect(readdirSync(directory).sort()).toEqual(
    [crashLogFile, crashLogPrevious].sort(),
  );
  for (const file of readdirSync(directory))
    expect(statSync(path.join(directory, file)).size).toBeLessThanOrEqual(600);
  const recent = log.recent(5).map((line) => JSON.parse(line).code);
  expect(recent).toEqual([195, 196, 197, 198, 199]);
});

test("a log that cannot be written never throws", () => {
  const parent = mkdtempSync(path.join(os.tmpdir(), "topsl-log-"));
  const blocked = path.join(parent, "logs");
  writeFileSync(blocked, "a file where the folder should be");
  const log = make(blocked);
  expect(log.record("main-exception", null, new Error("x"))).toBe(false);
  expect(log.recent()).toEqual([]);
  const circular: Record<string, unknown> = {};
  circular.self = circular;
  expect(() =>
    make(folder()).record("main-rejection", null, circular),
  ).not.toThrow();
});

test("process and app events are recorded; clean exits are not", () => {
  const directory = folder();
  const log = make(directory);
  const proc = new EventEmitter();
  const app = new EventEmitter();
  const warnings: string[] = [];
  attachCrashLog(log, {
    process: proc,
    app,
    warn: (text) => warnings.push(text),
  });
  // Observing only: Electron's own `uncaughtException` handling is untouched.
  expect(proc.listenerCount("uncaughtException")).toBe(0);
  proc.emit("uncaughtExceptionMonitor", new Error("boom"), "uncaughtException");
  proc.emit(
    "uncaughtExceptionMonitor",
    new Error("twice"),
    "unhandledRejection",
  );
  proc.emit("unhandledRejection", new Error("twice"));
  app.emit("render-process-gone", {}, {}, { reason: "crashed", exitCode: 139 });
  app.emit(
    "render-process-gone",
    {},
    {},
    { reason: "clean-exit", exitCode: 0 },
  );
  app.emit(
    "child-process-gone",
    {},
    {
      type: "Utility",
      reason: "oom",
      exitCode: 9,
      serviceName: "Topsl local proxy",
    },
  );
  app.emit("child-process-gone", {}, { type: "GPU", reason: "clean-exit" });
  const entries = log.recent().map((line) => JSON.parse(line));
  expect(entries.map((e) => [e.source, e.code, e.message])).toEqual([
    ["main-exception", null, "boom"],
    ["main-rejection", null, "twice"],
    ["renderer-gone", 139, "crashed"],
    ["child-gone", 9, "Utility · oom · Topsl local proxy"],
  ]);
  expect(warnings).toHaveLength(1);
  expect(warnings[0]).toContain("twice");
});

test("the diagnostics report lists versions, CLIs without paths, and log lines", () => {
  const text = diagnosticsText({
    generatedAt: "2026-12-22T10:00:00.000Z",
    topsl: "1.2.3",
    electron: "44.0.0",
    chrome: "150.0.0.0",
    node: "24.0.0",
    os: "darwin 27.0.0 (arm64)",
    clis: [
      { name: "Codex CLI", version: "0.9.0", trusted: true },
      { name: "Claude Code", version: null, trusted: false },
    ],
    logLines: ['{"source":"service-exit","code":1}'],
  });
  for (const part of [
    "Topsl: 1.2.3",
    "Electron: 44.0.0",
    "Chrome: 150.0.0.0",
    "Operating system: darwin 27.0.0 (arm64)",
    "Codex CLI: 0.9.0, trusted",
    "Claude Code: version unknown, not trusted",
    "Recent log lines (1)",
    '{"source":"service-exit","code":1}',
  ])
    expect(text).toContain(part);
  const locked = diagnosticsText({
    generatedAt: "t",
    topsl: "1",
    electron: "1",
    chrome: "1",
    node: "1",
    os: "x",
    clis: null,
    logLines: [],
  });
  expect(locked).toContain("Not available: the vault is not open.");
  expect(locked).toContain("None.");
});
