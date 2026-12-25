import {
  Fragment,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type Ref,
} from "react";
import {
  agentToolActivityLabel,
  type AgentToolCopy,
} from "../../../../packages/domain/agent-tools";
import {
  changesTab,
  closePane,
  closeTab,
  focusPane,
  focusedPane,
  layoutTabs,
  maxPanes,
  moveTab,
  openBeside,
  openTab,
  paneGroups,
  parsePaneTab,
  placePanes,
  setRatio,
  splitPane,
  stepPane,
  stepTab,
  type PaneBox,
  type PaneEdge,
  type PaneGroup,
  type PaneLayout,
  type PaneLine,
  type PaneTabId,
} from "../../../../packages/domain/pane-layout";
import type { AppState } from "../../../../packages/domain/types";
import type { Command } from "../../../../packages/domain/commands";
import type { ChangeLayout, PaneTerminal } from "../state/panes";
import { ActionButton } from "./action-button";
import { AgentToolStatus } from "./agent-tools";
import { FolderChangesPane } from "./folder-changes";
import { TerminalPanel } from "./terminal-panel";
import "../styles/panes.css";

/** Something a pane can open: a tool, or a provider's own terminal. */
export interface PaneChoice {
  id: string;
  label: string;
  run: () => void;
}
/** What the keyboard and the command palette ask of the panes. */
export interface PaneControls {
  stepTab: (by: 1 | -1) => void;
  stepPane: () => void;
  split: (edge: "right" | "bottom") => void;
}
const dragType = "application/x-topsl-tab";
const percent = (share: number) => `${share * 100}%`;
const boxStyle = (box: PaneBox) =>
  ({
    "--pane-left": percent(box.left),
    "--pane-top": percent(box.top),
    "--pane-width": percent(box.width),
    "--pane-height": percent(box.height),
  }) as CSSProperties;
const branchName = (copy: AgentToolCopy) => copy.branch.replace(/^topsl\//, "");

export function PaneArea({
  layout,
  change,
  terminals,
  state,
  projectId,
  choices,
  shown,
  act,
  end,
  controls,
}: {
  layout: PaneLayout;
  change: (next: ChangeLayout) => void;
  terminals: Map<string, PaneTerminal>;
  state: AppState;
  projectId: string;
  choices: PaneChoice[];
  /** The page with the panes is on screen. */
  shown: boolean;
  act: (command: Command) => Promise<any>;
  /** Ends a terminal's program. */
  end: (terminalId: string) => void;
  controls: Ref<PaneControls>;
}) {
  const space = useRef<HTMLDivElement>(null);
  const [dragged, setDragged] = useState<PaneTabId | null>(null);
  /** The tab that takes the keyboard once it is drawn. */
  const wanted = useRef(false);
  const copies = (state.agentTools?.copies ?? []).filter(
    (copy) => copy.projectId === projectId,
  );
  const panes = paneGroups(layout.root),
    tabs = layoutTabs(layout),
    { boxes, lines } = placePanes(layout.root),
    focused = focusedPane(layout),
    nothing = !tabs.length && panes.length === 1;
  // Drawn from the first time it is on screen, then kept, so that a terminal
  // keeps its place in the text while another tab is in front.
  const drawn = useRef(new Set<PaneTabId>());
  if (shown)
    for (const pane of panes) if (pane.active) drawn.current.add(pane.active);
  for (const tab of drawn.current)
    if (!tabs.includes(tab)) drawn.current.delete(tab);

  const byKeyboard = (next: ChangeLayout) =>
    shown &&
    change((now) => {
      const after = next(now);
      wanted.current = after !== now;
      return after;
    });
  useImperativeHandle(controls, () => ({
    stepTab: (by) => byKeyboard((now) => stepTab(now, by)),
    stepPane: () => byKeyboard(stepPane),
    split: (edge) => change((now) => splitFocused(now, edge)),
  }));
  useEffect(() => {
    if (!wanted.current) return;
    wanted.current = false;
    const content = space.current?.querySelector<HTMLElement>(
      `[data-pane="${focused.id}"].pane-content:not([hidden])`,
    );
    (
      content?.querySelector<HTMLElement>(".xterm-helper-textarea") ?? content
    )?.focus();
  }, [layout]);

  const describe = (tab: PaneTabId) => {
    const read = parsePaneTab(tab);
    if (read?.kind === "changes") {
      const copy = copies.find((found) => found.id === read.copyId);
      return {
        label: "Changes",
        detail: copy ? branchName(copy) : "project folder",
        doing: null,
        activity: null,
        ended: false,
        closable: true,
      };
    }
    const terminal = read && terminals.get(read.id),
      copy = copies.find((found) => found.id === terminal?.tool?.copyId);
    return {
      label: terminal?.name ?? "Terminal",
      detail: copy ? branchName(copy) : null,
      doing:
        terminal?.running && terminal.tool
          ? agentToolActivityLabel(terminal.tool)
          : null,
      activity: terminal?.running ? (terminal.tool?.activity ?? null) : null,
      ended: !!terminal && !terminal.running,
      // A running program ends only through its own Close session.
      closable: !terminal?.running,
    };
  };
  const drop = (event: DragEvent, next: (tab: PaneTabId) => ChangeLayout) => {
    const tab = event.dataTransfer.getData(dragType);
    setDragged(null);
    if (!tab) return;
    event.preventDefault();
    change(next(tab));
  };
  const openItems = (pane: string): PaneChoice[] => [
    ...choices.map((choice) => ({
      ...choice,
      run: () => {
        change((now) => focusPane(now, pane));
        choice.run();
      },
    })),
    ...[null, ...copies].map((copy) => ({
      id: changesTab(copy?.id ?? null),
      label: `Changes in ${copy ? branchName(copy) : "the project folder"}`,
      run: () =>
        change((now) => openTab(now, changesTab(copy?.id ?? null), pane)),
    })),
  ];
  /** The last turn that ended in a folder, for its changes. */
  const turnIn = (copyId: string | null) =>
    (state.agentTools?.terminals ?? [])
      .filter((tool) => tool.projectId === projectId && tool.copyId === copyId)
      .map((tool) => `${tool.id}:${tool.activity === "working"}`)
      .join();

  const content = (pane: PaneGroup, tab: PaneTabId) => {
    const read = parsePaneTab(tab)!,
      onScreen = shown && pane.active === tab;
    if (read.kind === "changes")
      return (
        <FolderChangesPane
          projectId={projectId}
          copyId={read.copyId}
          branch={
            copies.find((copy) => copy.id === read.copyId)?.branch ?? null
          }
          shown={onScreen}
          turn={turnIn(read.copyId)}
        />
      );
    const terminal = terminals.get(read.id);
    return (
      <>
        <AgentToolStatus state={state} terminalId={read.id} act={act} />
        <TerminalPanel
          id={read.id}
          mode={terminal?.mode ?? null}
          tool={terminal?.toolLabel ?? undefined}
          inPane
          ended={!!terminal && !terminal.running}
          changes={
            // Codex and Claude Code work in the project's folder.
            terminal &&
            (() =>
              change((now) =>
                openBeside(
                  now,
                  changesTab(terminal.tool?.copyId ?? null),
                  pane.id,
                ),
              ))
          }
          close={() => end(read.id)}
        />
      </>
    );
  };
  return (
    <section
      className="pane-area"
      aria-label="Terminals and changes"
      data-filled={layout.filled && !nothing}
    >
      <div className="pane-bar">
        <h2>Terminals and changes</h2>
        {nothing ? (
          <>
            <span className="muted tiny">
              What you open appears here, in tabs you can put side by side.
            </span>
            <PaneMenu
              label="Open here"
              items={openItems(panes[0].id)}
              text="Open…"
            />
          </>
        ) : (
          <button
            type="button"
            aria-pressed={layout.filled}
            onClick={() => change((now) => ({ ...now, filled: !now.filled }))}
          >
            {layout.filled ? "Show the rest of the page" : "Fill the page"}
          </button>
        )}
      </div>
      {!nothing && (
        <div className="pane-space" ref={space}>
          {panes.map((pane) => (
            <Fragment key={`strip:${pane.id}`}>
              <div
                className="pane-strip"
                data-pane={pane.id}
                data-focused={pane.id === focused.id}
                style={boxStyle(boxes.get(pane.id)!)}
                onPointerDownCapture={() =>
                  change((now) => focusPane(now, pane.id))
                }
              >
                <PaneTabs
                  pane={pane}
                  describe={describe}
                  select={(tab, focus) => {
                    wanted.current = focus;
                    change((now) => openTab(now, tab));
                  }}
                  close={(tab) => change((now) => closeTab(now, tab))}
                  startDrag={(tab) =>
                    // The page must not change while the drag begins.
                    setTimeout(() => setDragged(tab))
                  }
                  endDrag={() => setDragged(null)}
                  drop={(event, at) =>
                    drop(
                      event,
                      (tab) => (now) => moveTab(now, tab, pane.id, at),
                    )
                  }
                />
                <PaneMenu
                  label={`Open in ${panes.length > 1 ? `pane ${panes.indexOf(pane) + 1}` : "a new tab"}`}
                  items={openItems(pane.id)}
                  text="+"
                />
                <span className="pane-tools">
                  <button
                    type="button"
                    aria-label="Split to the right"
                    title={
                      pane.tabs.length > 1
                        ? "Put this tab in a pane to the right"
                        : "Add a pane to the right"
                    }
                    disabled={panes.length >= maxPanes}
                    onClick={() =>
                      change((now) =>
                        splitFocused(focusPane(now, pane.id), "right"),
                      )
                    }
                  >
                    <SplitIcon direction="row" />
                  </button>
                  <button
                    type="button"
                    aria-label="Split downwards"
                    title={
                      pane.tabs.length > 1
                        ? "Put this tab in a pane below"
                        : "Add a pane below"
                    }
                    disabled={panes.length >= maxPanes}
                    onClick={() =>
                      change((now) =>
                        splitFocused(focusPane(now, pane.id), "bottom"),
                      )
                    }
                  >
                    <SplitIcon direction="column" />
                  </button>
                  {panes.length > 1 && (
                    <button
                      type="button"
                      aria-label={
                        pane.tabs.length
                          ? "Join this pane with its neighbour"
                          : "Close this empty pane"
                      }
                      title={
                        pane.tabs.length
                          ? "Join with the neighbouring pane; nothing is closed"
                          : "Close this empty pane"
                      }
                      onClick={() => change((now) => closePane(now, pane.id))}
                    >
                      ×
                    </button>
                  )}
                </span>
              </div>
              {!pane.tabs.length && (
                <div
                  className="pane-content pane-empty"
                  data-pane={pane.id}
                  tabIndex={-1}
                  style={boxStyle(boxes.get(pane.id)!)}
                  onPointerDownCapture={() =>
                    change((now) => focusPane(now, pane.id))
                  }
                >
                  <p>Drag a tab here, or open something:</p>
                  <ul>
                    {openItems(pane.id).map((item) => (
                      <li key={item.id}>
                        <ActionButton onClick={item.run}>
                          {item.label}
                        </ActionButton>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Fragment>
          ))}
          {/* One flat list by tab, so moving a tab to another pane keeps its
              terminal as it is instead of drawing it anew. */}
          {panes
            .flatMap((pane) => pane.tabs.map((tab) => ({ pane, tab })))
            .filter(({ tab }) => drawn.current.has(tab))
            .sort((a, b) => (a.tab < b.tab ? -1 : 1))
            .map(({ pane, tab }) => (
              <div
                key={`tab:${tab}`}
                id={`pane-content-${tab}`}
                className="pane-content"
                data-pane={pane.id}
                role="tabpanel"
                tabIndex={-1}
                aria-labelledby={`pane-tab-${tab}`}
                hidden={pane.active !== tab}
                style={boxStyle(boxes.get(pane.id)!)}
                onPointerDownCapture={() =>
                  change((now) => focusPane(now, pane.id))
                }
                onFocusCapture={() => change((now) => focusPane(now, pane.id))}
              >
                {content(pane, tab)}
              </div>
            ))}
          {lines.map((line) => (
            <PaneDivider
              key={`line:${line.path}`}
              line={line}
              space={space}
              move={(ratio) => change((now) => setRatio(now, line.path, ratio))}
            />
          ))}
          {dragged &&
            panes.map((pane) => (
              <DropZones
                key={`drop:${pane.id}`}
                box={boxes.get(pane.id)!}
                drop={(event, edge) =>
                  drop(
                    event,
                    (tab) => (now) =>
                      edge
                        ? splitPane(now, pane.id, edge, tab)
                        : moveTab(now, tab, pane.id),
                  )
                }
              />
            ))}
        </div>
      )}
      {!nothing && (
        <p className="muted tiny pane-hint">
          Drag a tab to the edge of a pane to split it. In a terminal, press
          Escape, then Tab to move on.
        </p>
      )}
    </section>
  );
}

/** Splits the focused pane: its tab moves over, unless it is the only one. */
function splitFocused(
  layout: PaneLayout,
  edge: "right" | "bottom",
): PaneLayout {
  const pane = focusedPane(layout);
  return splitPane(
    layout,
    pane.id,
    edge,
    pane.tabs.length > 1 ? pane.active : null,
  );
}

const SplitIcon = ({ direction }: { direction: "row" | "column" }) => (
  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
    <rect
      x="1.5"
      y="2.5"
      width="13"
      height="11"
      rx="1.5"
      fill="none"
      stroke="currentColor"
    />
    <path
      d={direction === "row" ? "M8 2.5v11" : "M1.5 8h13"}
      stroke="currentColor"
    />
  </svg>
);

interface TabText {
  label: string;
  detail: string | null;
  doing: string | null;
  activity: string | null;
  ended: boolean;
  closable: boolean;
}
function PaneTabs({
  pane,
  describe,
  select,
  close,
  startDrag,
  endDrag,
  drop,
}: {
  pane: PaneGroup;
  describe: (tab: PaneTabId) => TabText;
  select: (tab: PaneTabId, focus: boolean) => void;
  close: (tab: PaneTabId) => void;
  startDrag: (tab: PaneTabId) => void;
  endDrag: () => void;
  drop: (event: DragEvent, at: number) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [pane.active]);
  const place = (x: number) => {
    const at = [
      ...(list.current?.querySelectorAll(".pane-tab") ?? []),
    ].findIndex((tab) => {
      const { left, width } = tab.getBoundingClientRect();
      return x < left + width / 2;
    });
    return at < 0 ? pane.tabs.length : at;
  };
  const step = (from: number, by: number) => {
    const next = pane.tabs[(from + by + pane.tabs.length) % pane.tabs.length];
    select(next, false);
    document.getElementById(`pane-tab-${next}`)?.focus();
  };
  return (
    <div
      ref={list}
      className="pane-tabs"
      role="tablist"
      aria-label="Tabs in this pane"
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes(dragType)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
      }}
      onDrop={(event) => drop(event, place(event.clientX))}
    >
      {pane.tabs.map((tab, index) => {
        const text = describe(tab),
          selected = pane.active === tab;
        return (
          <span
            key={tab}
            className="pane-tab"
            role="presentation"
            draggable
            onDragStart={(event) => {
              event.dataTransfer.setData(dragType, tab);
              event.dataTransfer.effectAllowed = "move";
              startDrag(tab);
            }}
            onDragEnd={endDrag}
          >
            <button
              type="button"
              id={`pane-tab-${tab}`}
              role="tab"
              aria-selected={selected}
              aria-controls={selected ? `pane-content-${tab}` : undefined}
              tabIndex={selected ? 0 : -1}
              title={[text.label, text.detail, text.doing]
                .filter(Boolean)
                .join(" · ")}
              onClick={() => select(tab, true)}
              onKeyDown={(event) => {
                if (event.key === "ArrowRight") step(index, 1);
                else if (event.key === "ArrowLeft") step(index, -1);
                else if (event.key === "Delete" && text.closable) close(tab);
                else return;
                event.preventDefault();
              }}
            >
              {text.activity && (
                <span
                  className="pane-activity"
                  data-activity={text.activity}
                  aria-hidden="true"
                />
              )}
              <span className="pane-tab-name">{text.label}</span>
              {text.detail && (
                <span className="pane-tab-detail">{text.detail}</span>
              )}
              {text.doing && (
                <span className="visually-hidden">, {text.doing}</span>
              )}
              {text.ended && <span className="pane-tab-detail">ended</span>}
            </button>
            {text.closable && (
              <button
                type="button"
                className="pane-tab-close"
                tabIndex={-1}
                aria-label={`Close the tab ${text.label}`}
                onClick={() => close(tab)}
              >
                ×
              </button>
            )}
          </span>
        );
      })}
    </div>
  );
}

/** A button with a menu. Arrow keys move in it, and Escape closes it. */
function PaneMenu({
  label,
  text,
  items,
}: {
  label: string;
  text: string;
  items: PaneChoice[];
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null),
    button = useRef<HTMLButtonElement>(null);
  const buttons = () => [
    ...(box.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ??
      []),
  ];
  useEffect(() => {
    if (!open) return;
    buttons()[0]?.focus();
    const outside = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", outside);
    return () => document.removeEventListener("mousedown", outside);
  }, [open]);
  return (
    <span
      ref={box}
      className="pane-menu"
      onKeyDown={(event) => {
        if (!open) return;
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
          button.current?.focus();
        } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          const all = buttons(),
            at = all.indexOf(document.activeElement as HTMLButtonElement);
          all[
            (at + (event.key === "ArrowDown" ? 1 : -1) + all.length) %
              all.length
          ]?.focus();
        } else if (event.key === "Tab") setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        aria-label={text === "+" ? label : undefined}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {text}
      </button>
      {open && (
        <ul role="menu" aria-label={label}>
          {items.map((item) => (
            <li key={item.id} role="none">
              <ActionButton
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  item.run();
                }}
              >
                {item.label}
              </ActionButton>
            </li>
          ))}
        </ul>
      )}
    </span>
  );
}

/** The line between two panes: dragged, or moved with the arrow keys. */
function PaneDivider({
  line,
  space,
  move,
}: {
  line: PaneLine;
  space: { current: HTMLDivElement | null };
  move: (ratio: number) => void;
}) {
  const row = line.direction === "row";
  return (
    <div
      className="pane-divider"
      role="separator"
      tabIndex={0}
      aria-label={row ? "Width of the panes" : "Height of the panes"}
      aria-orientation={row ? "vertical" : "horizontal"}
      aria-valuemin={15}
      aria-valuemax={85}
      aria-valuenow={Math.round(line.ratio * 100)}
      title="Drag to resize, double-click for equal sizes"
      style={boxStyle(
        row
          ? {
              ...line.box,
              left: line.box.left + line.box.width * line.ratio,
              width: 0,
            }
          : {
              ...line.box,
              top: line.box.top + line.box.height * line.ratio,
              height: 0,
            },
      )}
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const area = space.current!.getBoundingClientRect();
        move(
          row
            ? ((event.clientX - area.left) / area.width - line.box.left) /
                line.box.width
            : ((event.clientY - area.top) / area.height - line.box.top) /
                line.box.height,
        );
      }}
      onDoubleClick={() => move(0.5)}
      onKeyDown={(event) => {
        const by =
          event.key === (row ? "ArrowRight" : "ArrowDown")
            ? 0.05
            : event.key === (row ? "ArrowLeft" : "ArrowUp")
              ? -0.05
              : 0;
        if (!by) return;
        event.preventDefault();
        move(line.ratio + by);
      }}
    />
  );
}

/** Where a dragged tab would go: beside the pane's tab, or among them. */
function DropZones({
  box,
  drop,
}: {
  box: PaneBox;
  drop: (event: DragEvent, edge: PaneEdge | null) => void;
}) {
  const [over, setOver] = useState<PaneEdge | "middle" | null>(null);
  const edgeAt = (event: DragEvent): PaneEdge | null => {
    const area = event.currentTarget.getBoundingClientRect(),
      x = (event.clientX - area.left) / area.width,
      y = (event.clientY - area.top) / area.height,
      nearest = Math.min(x, 1 - x, y, 1 - y);
    if (nearest > 0.25) return null;
    return nearest === x
      ? "left"
      : nearest === 1 - x
        ? "right"
        : nearest === y
          ? "top"
          : "bottom";
  };
  return (
    <div
      className="pane-content pane-drop"
      data-over={over ?? undefined}
      style={boxStyle(box)}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        setOver(edgeAt(event) ?? "middle");
      }}
      onDragLeave={() => setOver(null)}
      onDrop={(event) => drop(event, edgeAt(event))}
    />
  );
}
