import { app, dialog, shell, type BrowserWindow } from "electron";
import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { AppState } from "../../packages/domain/types";
import {
  externalLink,
  externalLinkConfirmation,
} from "../../packages/domain/external-links";
import { createCrashLog, diagnosticsText, type CrashLog } from "./crash-log";

/** The crash log under this profile's `logs` folder. */
export function profileCrashLog(): CrashLog {
  return createCrashLog({
    directory: path.join(app.getPath("userData"), "logs"),
    version: app.getVersion(),
    home: os.homedir(),
  });
}

/** Opens the log folder in the file manager, creating it if nothing was logged yet. */
export async function revealLogs(log: CrashLog): Promise<void> {
  await mkdir(log.directory, { recursive: true, mode: 0o700 });
  const failure = await shell.openPath(log.directory);
  if (failure) throw new Error("The log folder could not be opened.");
}

/** The report text, built from what the main process knows now. */
export function diagnosticsReport(log: CrashLog, state: AppState): string {
  return diagnosticsText({
    generatedAt: new Date().toISOString(),
    topsl: app.getVersion(),
    electron: process.versions.electron ?? "unknown",
    chrome: process.versions.chrome ?? "unknown",
    node: process.versions.node,
    os: `${process.platform} ${process.getSystemVersion()} (${process.arch})`,
    clis: state.locked
      ? null
      : state.installations.map((installation) => ({
          name:
            state.applications.find((a) => a.id === installation.appId)?.name ??
            installation.appId,
          version: installation.version,
          trusted: installation.trusted,
        })),
    logLines: log.recent(50),
  });
}

/**
 * Saves a report the owner has already been shown, to a file they choose.
 * Returns false when they cancel.
 */
export async function saveDiagnostics(
  window: BrowserWindow | null,
  text: string,
): Promise<boolean> {
  const options = {
    title: "Export diagnostics",
    defaultPath: `Topsl-diagnostics-${new Date().toISOString().slice(0, 10)}.txt`,
    filters: [{ name: "Text", extensions: ["txt"] }],
  };
  const chosen = await (window
    ? dialog.showSaveDialog(window, options)
    : dialog.showSaveDialog(options));
  if (chosen.canceled || !chosen.filePath) return false;
  await writeFile(chosen.filePath, text, { encoding: "utf8", mode: 0o600 });
  return true;
}

/**
 * Opens a web address from a terminal or a message in the system browser,
 * only after the address passes the checks and the owner confirms the full
 * address in Topsl's own dialog.
 */
export async function openExternalLink(
  raw: string,
  confirm: (
    title: string,
    detail: string,
    affirmative: string,
  ) => Promise<boolean>,
): Promise<boolean> {
  const link = externalLink(raw);
  if (!link.ok) throw new Error(link.reason);
  const text = externalLinkConfirmation(link);
  if (!(await confirm(text.title, text.detail, text.affirmative))) return false;
  await shell.openExternal(link.url);
  return true;
}
