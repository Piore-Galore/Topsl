import { useCallback, useEffect, useRef, useState } from "react";
import {
  agentToolTerminalLabel,
  type AgentToolTerminal,
} from "../../../../packages/domain/agent-tools";
import {
  closeTab,
  followTabs,
  layoutTabs,
  parsePaneTab,
  terminalTab,
  validLayout,
  type PaneLayout,
} from "../../../../packages/domain/pane-layout";
import {
  findTerminalMode,
  terminalModeText,
} from "../components/terminal-mode";
import type { AppState } from "../../../../packages/domain/types";

/** What the page knows of a terminal, also after its program has ended. */
export interface PaneTerminal {
  id: string;
  projectId: string;
  /** Short, for its tab. */
  name: string;
  /** The tool with its choices and its copy's branch; null for a provider's own. */
  tool: AgentToolTerminal | null;
  toolLabel: string | null;
  /** The permission mode Topsl asked a provider for. */
  mode: string | null;
  running: boolean;
}
export type ChangeLayout = (layout: PaneLayout) => PaneLayout;

const saveAfterMs = 400;

/**
 * Each project's panes. They are read from the encrypted store when a project
 * first needs them, and saved after a change. A terminal ends with Topsl, so
 * what comes back after a restart is the changes and the sizes around them.
 */
export function usePanes(state: AppState | null, projectId: string) {
  const [layouts, setLayouts] = useState<Record<string, PaneLayout>>({});
  const current = useRef(layouts);
  /** Changes asked for before a project's layout was read. */
  const waiting = useRef(new Map<string, ChangeLayout[]>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const terminals = useRef(new Map<string, PaneTerminal>());
  /** Terminals the service has listed, so one just opened is not taken for ended. */
  const listed = useRef(new Set<string>());
  /** Terminals the owner ended, whose tabs close once their programs have. */
  const ending = useRef(new Set<string>());

  const put = useCallback((id: string, layout: PaneLayout, save: boolean) => {
    if (current.current[id] === layout) return;
    current.current = { ...current.current, [id]: layout };
    setLayouts(current.current);
    if (!save) return;
    clearTimeout(timers.current.get(id));
    timers.current.set(
      id,
      setTimeout(() => {
        timers.current.delete(id);
        void window.topsl
          .command({
            type: "pane-layout-save",
            projectId: id,
            layout: current.current[id],
          })
          // A layout that is not saved is only arranged again.
          .catch(() => {});
      }, saveAfterMs),
    );
  }, []);
  const read = useCallback(
    (id: string) => {
      if (current.current[id] || waiting.current.has(id)) return;
      waiting.current.set(id, []);
      const ready = (value: unknown) => {
        const asked = waiting.current.get(id) ?? [];
        waiting.current.delete(id);
        const saved = validLayout(value);
        put(
          id,
          asked.reduce((layout, next) => next(layout), saved),
          asked.length > 0,
        );
      };
      void window.topsl
        .command({ type: "pane-layout-query", projectId: id })
        .then(ready, () => ready(null));
    },
    [put],
  );
  const change = useCallback(
    (id: string, next: ChangeLayout) => {
      const layout = current.current[id];
      if (layout) return put(id, next(layout), true);
      read(id);
      waiting.current.get(id)?.push(next);
    },
    [put, read],
  );

  /** Names a terminal that just opened, before the next state arrives. */
  const remember = useCallback(
    (
      terminal: { id: string; projectId: string },
      tool: AgentToolTerminal | null,
    ) => {
      if (!terminals.current.has(terminal.id))
        terminals.current.set(terminal.id, {
          id: terminal.id,
          projectId: terminal.projectId,
          name: tool?.name ?? "Native session",
          tool,
          toolLabel: tool ? agentToolTerminalLabel(tool, []) : null,
          mode: null,
          running: true,
        });
    },
    [],
  );
  if (state && !state.locked) {
    const now = new Map<string, PaneTerminal>();
    for (const open of state.terminals) {
      const app = state.installations.find(
          (found) => found.id === open.installationId,
        )?.appId,
        claude = !!app?.includes("claude"),
        mode = findTerminalMode(
          claude ? "claude" : "codex",
          open.permissionMode,
        );
      now.set(open.id, {
        id: open.id,
        projectId: open.projectId,
        name: claude ? "Claude Code" : "Codex",
        tool: null,
        toolLabel: null,
        mode: mode ? terminalModeText(mode) : null,
        running: true,
      });
    }
    for (const tool of state.agentTools?.terminals ?? [])
      if (tool.state === "running")
        now.set(tool.id, {
          id: tool.id,
          projectId: tool.projectId,
          name: tool.name,
          tool,
          toolLabel: agentToolTerminalLabel(
            tool,
            state.agentTools?.copies ?? [],
          ),
          mode: null,
          running: true,
        });
    for (const [id, terminal] of terminals.current)
      if (!now.has(id) && listed.current.has(id))
        // Its last output stays readable until its tab is closed.
        terminals.current.set(id, { ...terminal, running: false });
    for (const [id, terminal] of now) {
      listed.current.add(id);
      terminals.current.set(id, terminal);
    }
  }
  useEffect(() => {
    if (projectId && state && !state.locked) read(projectId);
  }, [projectId, state?.locked, read]);
  const layout = projectId ? (layouts[projectId] ?? null) : null;
  useEffect(() => {
    // Without the list of tools, nothing is known to be gone.
    if (!layout || !state || state.locked || !state.agentTools) return;
    const { copies } = state.agentTools;
    const next = followTabs(
      layout,
      (tab) => {
        const read = parsePaneTab(tab);
        const terminal =
          read?.kind === "terminal" && terminals.current.get(read.id);
        return terminal
          ? terminal.running || !ending.current.has(terminal.id)
          : read?.kind === "changes" &&
              (read.copyId === null ||
                copies.some((copy) => copy.id === read.copyId));
      },
      [...terminals.current.values()]
        .filter(
          (terminal) => terminal.projectId === projectId && terminal.running,
        )
        .map((terminal) => terminalTab(terminal.id)),
    );
    if (next !== layout) put(projectId, next, true);
    // An ended terminal whose tab was closed is forgotten.
    const shown = new Set(layoutTabs(next));
    for (const terminal of terminals.current.values())
      if (
        terminal.projectId === projectId &&
        !terminal.running &&
        !shown.has(terminalTab(terminal.id))
      ) {
        terminals.current.delete(terminal.id);
        ending.current.delete(terminal.id);
      }
  }, [layout, state, projectId, put]);
  /**
   * Ends a terminal's program. Its tab stays until the program has ended,
   * because a program may not follow the request.
   */
  const end = useCallback(
    (id: string, close: () => void) => {
      const terminal = terminals.current.get(id);
      if (!terminal) return;
      ending.current.add(id);
      close();
      if (!terminal.running || !listed.current.has(id)) {
        terminals.current.delete(id);
        change(terminal.projectId, (layout) =>
          closeTab(layout, terminalTab(id)),
        );
      }
    },
    [change],
  );
  return { layout, terminals: terminals.current, change, remember, end };
}
