import { closeSync, openSync, readSync } from "node:fs";
import os from "node:os";
import { affectedProcesses } from "../platform/system";

/**
 * Whether the live process holding a recorded PID may be the process that was
 * recorded. A PID is reused after a restart, so liveness alone would block
 * reconciliation forever. Anything that cannot be established counts as the
 * recorded process.
 */
export async function recordedProcessMayRemain(recorded: {
  pid: number;
  createdAt: string;
  /** The program's real path, or null when it is no longer known. */
  realPath: string | null;
}): Promise<boolean> {
  // No process alive now started before this computer booted. The margin
  // covers the imprecision of the reported uptime.
  const booted = Date.now() - os.uptime() * 1000;
  if (Date.parse(recorded.createdAt) < booted - 60_000) return false;
  // The record holds no process identity, so the live process's executable
  // is compared with the program's real path.
  if (!recorded.realPath || !reportsOwnExecutable(recorded.realPath))
    return true;
  const processes = await affectedProcesses([recorded.realPath]);
  return processes === null || processes.includes(recorded.pid);
}

/**
 * Whether a process started from this file reports the file as its
 * executable. A script or a command shim runs under its interpreter, so its
 * path cannot tell that process from an unrelated one.
 */
function reportsOwnExecutable(file: string): boolean {
  if (process.platform === "win32") return /\.exe$/i.test(file);
  try {
    const descriptor = openSync(file, "r");
    try {
      const head = Buffer.alloc(2);
      return (
        readSync(descriptor, head, 0, 2, 0) === 2 && head.toString() !== "#!"
      );
    } finally {
      closeSync(descriptor);
    }
  } catch {
    return false;
  }
}
