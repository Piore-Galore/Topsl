import { watch, type FSWatcher } from "node:fs";
import {
  lstat,
  mkdir,
  readFile,
  readdir,
  rmdir,
  unlink,
} from "node:fs/promises";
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
      const text =
        found.isFile() && found.size <= maxToolEvent + 1024
          ? await readFile(file, "utf8").catch(() => null)
          : null;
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
