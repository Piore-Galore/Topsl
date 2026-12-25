import { constants, watch, type FSWatcher } from "node:fs";
import { lstat, mkdir, open, readdir, rmdir, unlink } from "node:fs/promises";
import path from "node:path";
import { maxToolEvent } from "../applications/tool-plugins";

export interface ToolEvent {
  toolId: string;
  event: string;
  payload: Record<string, unknown>;
}
/** One event file: the tool, the event's name, and what the tool passed as JSON. */
export function parseToolEvent(text: string): ToolEvent | null {
  const [toolId, event, ...rest] = text.split("\n");
  if (!toolId || event === undefined) return null;
  let payload: unknown = {};
  try {
    payload = JSON.parse(rest.join("\n"));
  } catch {
    // The event's name alone still says something.
  }
  return {
    toolId,
    event,
    payload:
      payload && typeof payload === "object" && !Array.isArray(payload)
        ? (payload as Record<string, unknown>)
        : {},
  };
}

/** The two lines before the details, and the details that a hook passes on. */
export const maxEventFile = maxToolEvent + 1024;
/**
 * A plain file's text, or null for a link, anything else that is not a file,
 * and a file over the limit. The limit holds for what is read, because a tool
 * can still write the file, or put another in its place, after a look at it.
 */
export async function readEventFile(file: string): Promise<string | null> {
  // Windows has neither flag; there the look before this one finds a link.
  const flags =
    constants.O_RDONLY |
    (constants.O_NOFOLLOW ?? 0) |
    (constants.O_NONBLOCK ?? 0);
  const handle = await open(file, flags).catch(() => null);
  if (!handle) return null;
  try {
    if (!(await handle.stat()).isFile()) return null;
    const bytes = Buffer.alloc(maxEventFile + 1);
    let length = 0;
    while (length < bytes.length) {
      const { bytesRead } = await handle.read(
        bytes,
        length,
        bytes.length - length,
      );
      if (!bytesRead) return bytes.toString("utf8", 0, length);
      length += bytesRead;
    }
    return null;
  } catch {
    return null;
  } finally {
    await handle.close().catch(() => {});
  }
}

/**
 * One terminal's folder for events. Each file is read once and removed at
 * once. Only single files are ever removed, and the folder only when empty.
 */
export class ToolInbox {
  private watcher: FSWatcher | null = null;
  private reading: Promise<void> | null = null;
  private again = false;
  private closed = false;
  private constructor(
    readonly directory: string,
    private received: (event: ToolEvent) => void,
  ) {}
  static async open(
    root: string,
    id: string,
    received: (event: ToolEvent) => void,
  ): Promise<ToolInbox> {
    const directory = path.join(root, id);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const inbox = new ToolInbox(directory, received);
    inbox.watcher = watch(directory, () => void inbox.read());
    // A folder that disappears ends the events, not Topsl.
    inbox.watcher.on("error", () => {});
    return inbox;
  }
  /** Reads what has arrived, oldest first. */
  read(): Promise<void> {
    this.again = true;
    this.reading ??= (async () => {
      while (this.again) {
        this.again = false;
        await this.once();
      }
    })().finally(() => {
      this.reading = null;
    });
    return this.reading;
  }
  private async once(): Promise<void> {
    const names = await readdir(this.directory).catch(() => [] as string[]);
    const files = (
      await Promise.all(
        names
          .filter((name) => name.endsWith(".event"))
          .map(async (name) => {
            const file = path.join(this.directory, name),
              found = await lstat(file, { bigint: true }).catch(() => null);
            return found && { file, found };
          }),
      )
    )
      .filter((entry) => !!entry)
      .sort((a, b) =>
        a.found.mtimeNs < b.found.mtimeNs
          ? -1
          : a.found.mtimeNs > b.found.mtimeNs
            ? 1
            : 0,
      );
    for (const { file, found } of files) {
      // Only the hook's own plain files; a tool can write here too.
      const text = found.isFile() ? await readEventFile(file) : null;
      await unlink(file).catch(() => {});
      const event = text === null ? null : parseToolEvent(text);
      if (event && !this.closed) this.received(event);
    }
  }
  /** Stops listening, and removes the folder if nothing else was put there. */
  async close(): Promise<void> {
    this.watcher?.close();
    // The last event often says which session this was.
    await this.read();
    this.closed = true;
    await rmdir(this.directory).catch(() => {});
  }
}
