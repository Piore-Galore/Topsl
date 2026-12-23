import {
  appendFileSync,
  chmodSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
} from "node:fs";
import path from "node:path";
import { safeError } from "../../packages/domain/invariants";

/**
 * Topsl's local crash log (G73): one JSON line per abnormal event, kept in
 * plain text under the profile's `logs` folder so it can be read when the
 * vault will not open. It is never sent anywhere. Only the time, the source,
 * a code, the app version and a sanitised message are stored: no prompts, no
 * provider output and no process output.
 */
export type CrashSource =
  | "main-exception"
  | "main-rejection"
  | "renderer-gone"
  | "child-gone"
  | "service-exit"
  | "proxy-exit";

export interface CrashEntry {
  time: string;
  source: CrashSource;
  code: string | number | null;
  version: string;
  message: string;
}

export const crashLogFile = "topsl.log";
export const crashLogPrevious = "topsl.1.log";
/** Each of the two files stays under this, so the folder stays under twice it. */
export const crashLogMaxBytes = 256 * 1024;
const messageLimit = 400;

/**
 * An error as one short line that is safe to keep in plain text: credentials
 * removed (safeError), the home folder shown as `~`, no line breaks or
 * control characters. Only the name and message are used, never the stack.
 */
export function sanitiseMessage(error: unknown, home: string): string {
  let text = safeError(error);
  if (error instanceof Error && error.name && error.name !== "Error")
    text = `${error.name}: ${text}`;
  for (const form of new Set([
    home,
    home.replaceAll("\\", "/"),
    home.replaceAll("\\", "\\\\"),
  ]))
    if (form.length > 1) text = text.split(form).join("~");
  return text
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ")
    .trim()
    .slice(0, messageLimit);
}

export interface CrashLog {
  /** The folder holding the log files. */
  readonly directory: string;
  /** Writes one event. Never throws; returns whether the line was written. */
  record(
    source: CrashSource,
    code: string | number | null,
    error?: unknown,
  ): boolean;
  /** The newest lines, oldest first, across both files. Never throws. */
  recent(limit?: number): string[];
}

export function createCrashLog(options: {
  directory: string;
  version: string;
  home: string;
  maxBytes?: number;
  now?: () => Date;
}): CrashLog {
  const { directory, version, home } = options;
  const maxBytes = options.maxBytes ?? crashLogMaxBytes;
  const current = path.join(directory, crashLogFile);
  const previous = path.join(directory, crashLogPrevious);
  const size = (file: string): number => {
    try {
      return statSync(file).size;
    } catch {
      return 0;
    }
  };
  return {
    directory,
    record(source, code, error) {
      try {
        const entry: CrashEntry = {
          time: (options.now?.() ?? new Date()).toISOString(),
          source,
          code:
            typeof code === "number"
              ? code
              : code === null
                ? null
                : sanitiseMessage(code, home).slice(0, 64),
          version,
          message: error === undefined ? "" : sanitiseMessage(error, home),
        };
        const line = JSON.stringify(entry) + "\n";
        mkdirSync(directory, { recursive: true, mode: 0o700 });
        // An existing folder or file keeps its old mode unless it is set again.
        chmodSync(directory, 0o700);
        if (size(current) + Buffer.byteLength(line) > maxBytes)
          renameSync(current, previous);
        // Synchronous, so the line is on disk before a failing process ends.
        appendFileSync(current, line, { mode: 0o600 });
        chmodSync(current, 0o600);
        return true;
      } catch {
        return false;
      }
    },
    recent(limit = 50) {
      const lines: string[] = [];
      for (const file of [previous, current]) {
        try {
          lines.push(
            ...readFileSync(file, "utf8")
              .split("\n")
              .filter((line) => line.trim()),
          );
        } catch {
          // A missing or unreadable file has no lines to show.
        }
      }
      return limit > 0 ? lines.slice(-limit) : [];
    },
  };
}

type Listener = (...args: any[]) => void;
type Emitter = { on(event: any, listener: Listener): unknown };

/**
 * Records main-process failures and lost processes. The main-process
 * listeners only observe: `uncaughtExceptionMonitor` leaves Electron's own
 * error dialog in place, and an unhandled rejection is still printed as a
 * warning, as it was before this log existed.
 */
export function attachCrashLog(
  log: CrashLog,
  sources: { process: Emitter; app: Emitter; warn?: (text: string) => void },
): void {
  const warn = sources.warn ?? ((text: string) => console.error(text));
  sources.process.on(
    "uncaughtExceptionMonitor",
    (error: unknown, origin: unknown) => {
      // A rejection raised as an exception is recorded by the listener below.
      if (origin !== "unhandledRejection")
        log.record("main-exception", errorCode(error), error);
    },
  );
  sources.process.on("unhandledRejection", (reason: unknown) => {
    log.record("main-rejection", errorCode(reason), reason);
    try {
      warn(
        `Unhandled promise rejection in the main process: ${
          reason instanceof Error
            ? (reason.stack ?? reason.message)
            : String(reason)
        }`,
      );
    } catch {
      // Reporting must not turn a rejection into a second failure.
    }
  });
  sources.app.on(
    "render-process-gone",
    (_event: unknown, _contents: unknown, details: any) => {
      if (details?.reason === "clean-exit") return;
      log.record("renderer-gone", exitCode(details), String(details?.reason));
    },
  );
  sources.app.on("child-process-gone", (_event: unknown, details: any) => {
    if (details?.reason === "clean-exit") return;
    log.record(
      "child-gone",
      exitCode(details),
      [details?.type, details?.reason, details?.serviceName ?? details?.name]
        .filter((part) => typeof part === "string" && part)
        .join(" · "),
    );
  });
}

const exitCode = (details: any): number | null =>
  typeof details?.exitCode === "number" ? details.exitCode : null;
const errorCode = (error: unknown): string | null => {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" || typeof code === "number"
    ? String(code)
    : null;
};

export interface DiagnosticsInput {
  generatedAt: string;
  topsl: string;
  electron: string;
  chrome: string;
  node: string;
  os: string;
  /** Null while the vault is locked: the CLIs are not known then. */
  clis: Array<{
    name: string;
    version: string | null;
    trusted: boolean;
  }> | null;
  logLines: string[];
}

/**
 * The diagnostics report as plain text. The owner sees exactly this text
 * before it is saved. It holds versions, each CLI's version and trust state
 * (no executable paths) and the recent log lines, which were sanitised when
 * they were written.
 */
export function diagnosticsText(input: DiagnosticsInput): string {
  const clean = (value: string) =>
    value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").trim();
  const lines = [
    "Topsl diagnostics",
    `Generated: ${clean(input.generatedAt)}`,
    "",
    "Versions",
    `  Topsl: ${clean(input.topsl)}`,
    `  Electron: ${clean(input.electron)}`,
    `  Chrome: ${clean(input.chrome)}`,
    `  Node: ${clean(input.node)}`,
    `  Operating system: ${clean(input.os)}`,
    "",
    "Command-line tools",
  ];
  if (input.clis === null)
    lines.push("  Not available: the vault is not open.");
  else if (!input.clis.length) lines.push("  None found.");
  else
    for (const cli of input.clis)
      lines.push(
        `  ${clean(cli.name)}: ${cli.version ? clean(cli.version) : "version unknown"}, ${cli.trusted ? "trusted" : "not trusted"}`,
      );
  lines.push("", `Recent log lines (${input.logLines.length})`);
  if (!input.logLines.length) lines.push("  None.");
  else for (const line of input.logLines) lines.push(`  ${clean(line)}`);
  lines.push(
    "",
    "This report holds no prompts, provider output or process output. Your home folder is shown as ~.",
    "",
  );
  return lines.join("\n");
}
