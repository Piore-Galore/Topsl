import { rmSync } from "node:fs";
import { realpath } from "node:fs/promises";
import path from "node:path";
import {
  addToolHooks,
  removeToolHooks,
  toolHookEnvironment,
  toolHookFiles,
  type ToolHookHome,
} from "../applications/tool-integrations";
import {
  forgetToolFolder,
  onWindows,
  toolTrustPlace,
  trustToolFolder,
  type ToolHome,
} from "../applications/tool-settings";
import type { AgentTool, AgentToolDefaults } from "../domain/agent-tools";
import { now, safeError, uid } from "../domain/invariants";
import { toolsWithHooks } from "../domain/tool-hook-events";
import type { Store } from "../persistence/store";
import { ToolInbox, type ToolEvent } from "./tool-inbox";

/** A trust entry that Topsl added for a copy, to take back with it. */
interface TrustRecord {
  id: string;
  copyId: string;
  toolId: string;
  file: string;
  folder: string;
}
/** A tool whose settings have Topsl's hook. */
interface HookRecord {
  id: string;
  addedAt: string;
}

/**
 * What Topsl changes in the other agent tools' own settings, and what comes
 * back: folder trust, the status hook and its events. Everything here is
 * optional for a tool to open, so a file that does not allow it is reported
 * and left alone.
 */
export class ToolIntegration {
  private where: ToolHookHome;
  constructor(
    private deps: {
      store: Store;
      home: ToolHome;
      /** Topsl's own folder for the hook. */
      hooks: string;
      /** Where the open tools' events arrive. */
      events: string;
    },
  ) {
    this.where = { ...deps.home, data: deps.hooks };
  }
  /** Removes events that a Topsl which stopped has not read. Nobody else writes there. */
  recover(): void {
    rmSync(this.deps.events, { recursive: true, force: true });
  }
  /** The tool's own files that opening it can change. */
  async files(
    tool: AgentTool,
    { trustFolders, statusHooks }: AgentToolDefaults,
  ): Promise<string[]> {
    if (!tool.catalogId) return [];
    const trust = trustFolders && toolTrustPlace(tool.catalogId, this.where);
    return [
      ...new Set([
        ...(trust ? [trust] : []),
        ...(statusHooks ? await toolHookFiles(tool.catalogId, this.where) : []),
      ]),
    ];
  }
  /** Makes the changes for one opening; returns what did not work. */
  async prepare(
    tool: AgentTool,
    folder: string,
    copyId: string | null,
    { trustFolders, statusHooks }: AgentToolDefaults,
  ): Promise<string | null> {
    const { store } = this.deps,
      id = tool.catalogId,
      problems: string[] = [];
    if (!id) return null;
    if (trustFolders)
      try {
        // The tools compare the folder's real path; Kimi, on Windows, the one it starts in.
        const real =
          id === "kimi" && onWindows(this.where)
            ? path.resolve(folder)
            : await realpath(folder);
        const file = await trustToolFolder(id, this.where, real);
        if (file && copyId)
          store.save("agent-tool-trust", {
            id: uid(),
            copyId,
            toolId: id,
            file,
            folder: real,
          } satisfies TrustRecord);
        if (file)
          store.event("agent-tool.folder-trusted", { toolId: id, file });
      } catch (error) {
        problems.push(
          `${tool.name} may ask whether you trust this folder. ${safeError(error)}`,
        );
      }
    if (statusHooks && toolsWithHooks.includes(id))
      try {
        // Recorded first, so that turning hooks off finds a half-made change too.
        if (!store.get("agent-tool-hook", id))
          store.save(
            "agent-tool-hook",
            { id, addedAt: now() } satisfies HookRecord,
            "agent-tool.hook-added",
          );
        await addToolHooks(id, this.where);
      } catch (error) {
        problems.push(
          `Topsl reads ${tool.name}'s status from its terminal only. ${safeError(error)}`,
        );
      }
    return problems.join(" ") || null;
  }
  /** Takes back the trust that Topsl added for a copy that is gone. */
  async forget(copyId: string): Promise<void> {
    const { store } = this.deps;
    for (const record of store
      .list<TrustRecord>("agent-tool-trust")
      .filter((record) => record.copyId === copyId)) {
      // The folder is gone, so an entry that stays behind trusts nothing.
      await forgetToolFolder(record.toolId, record.file, record.folder).catch(
        () => {},
      );
      store.remove("agent-tool-trust", record.id);
    }
  }
  /** Takes Topsl's hook out of every tool's settings. Throws with the files it could not change. */
  async removeHooks(): Promise<void> {
    const { store } = this.deps,
      failed: string[] = [];
    for (const { id } of store.list<HookRecord>("agent-tool-hook"))
      try {
        await removeToolHooks(id, this.where);
        store.transaction(() => {
          store.remove("agent-tool-hook", id);
          store.event("agent-tool.hook-removed", { toolId: id });
        });
      } catch (error) {
        failed.push(safeError(error));
      }
    if (failed.length)
      throw new Error(
        `Topsl's hook is still in these files. It does nothing outside Topsl, and you can remove its entries yourself:\n${failed.join("\n")}`,
      );
  }
  /** Listens to one opening's events; null for a tool that has none. */
  async listen(
    tool: AgentTool,
    openingId: string,
    { statusHooks }: AgentToolDefaults,
    received: (event: ToolEvent) => void,
  ): Promise<{ inbox: ToolInbox; env: Record<string, string> } | null> {
    const id = tool.catalogId;
    if (!id || !statusHooks || !toolsWithHooks.includes(id)) return null;
    // Another tool started from this one inherits the folder's name.
    const inbox = await ToolInbox.open(this.deps.events, openingId, (event) => {
      if (event.toolId === id) received(event);
    });
    return { inbox, env: toolHookEnvironment(id, this.where, inbox.directory) };
  }
}
