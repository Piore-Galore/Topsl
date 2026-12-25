import { useEffect, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { SearchAddon, type ISearchOptions } from "@xterm/addon-search";
import { WebLinksAddon } from "@xterm/addon-web-links";
import "@xterm/xterm/css/xterm.css";
import "../styles/terminal.css";
import { ActionButton } from "./action-button";
import { copyText } from "../state/clipboard";
import { followTerminalRenderer } from "../state/terminal-renderer";
import { externalLink } from "../../../../packages/domain/external-links";
import {
  appendReplay,
  bufferTail,
  composing,
  isFindShortcut,
  matchCountLabel,
  terminalCopyLines,
  terminalScrollback,
} from "../../../../packages/domain/terminal-text";

/** Each native terminal's output so far, so a panel shown later starts with it. */
const outputs = new Map<string, string>();
/** Keeps a terminal's output; the window records every terminal event here. */
export function recordTerminalOutput(id: string, data: string): void {
  outputs.set(id, appendReplay(outputs.get(id) ?? "", data));
}
const terminalOutput = (id: string): string => outputs.get(id) ?? "";
/** How long after Escape a Tab leaves the terminal instead of reaching it. */
const leaveWindowMs = 1500;

function terminalTheme() {
  const style = getComputedStyle(document.documentElement);
  const color = (name: string) => style.getPropertyValue(name).trim();
  return {
    background: color("--terminal-bg"),
    foreground: color("--terminal-fg"),
    cursor: color("--terminal-cursor"),
    selectionBackground: "#668d9a66",
    black: "#9db0b8",
    red: "#ffaba0",
    green: "#b4d6ae",
    yellow: "#e3ca8a",
    blue: "#9dc7eb",
    magenta: "#d7b4dc",
    cyan: "#a1d9d8",
    white: "#eee5d5",
    brightBlack: "#a3b7be",
    brightRed: "#ffc1b8",
    brightGreen: "#c3e8bd",
    brightYellow: "#f7dea0",
    brightBlue: "#b7dbfa",
    brightMagenta: "#ecd0f0",
    brightCyan: "#bcebea",
    brightWhite: "#fff9ed",
  };
}

/** Find highlights drawn as outlines, so the matched text keeps its contrast. */
function findOptions(): ISearchOptions {
  const style = getComputedStyle(document.documentElement);
  // The search addon accepts only #RRGGBB.
  const hex = (name: string): string | undefined => {
    const value = style.getPropertyValue(name).trim();
    return /^#[0-9a-f]{6}$/i.test(value) ? value : undefined;
  };
  const active = hex("--terminal-cursor") ?? hex("--terminal-fg") ?? "#808080";
  const other = hex("--sidebar-line") ?? active;
  return {
    decorations: {
      matchBorder: other,
      matchOverviewRuler: other,
      activeMatchBorder: active,
      activeMatchBackground: hex("--sidebar-selected"),
      activeMatchColorOverviewRuler: active,
    },
  };
}

const mac = /Mac/i.test(navigator.platform);
const findKeys = mac ? "⌘F" : "Ctrl+Shift+F";

export function TerminalPanel({
  id,
  mode,
  tool,
  inPane = false,
  ended = false,
  changes,
  close,
}: {
  id: string;
  /** The permission mode Topsl asked for, if any. */
  mode: string | null;
  /** The name of another agent tool, which Topsl only opens. */
  tool?: string;
  /** It fills a pane, whose area says once how to leave a terminal. */
  inPane?: boolean;
  /** Its program has ended, and its last output is still here to read. */
  ended?: boolean;
  /** Shows what changed in the folder it works in. */
  changes?: () => void;
  close: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const live = useRef<{ terminal: Terminal; search: SearchAddon } | null>(null);
  const findInput = useRef<HTMLInputElement>(null);
  const [findOpen, setFindOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<{
    resultIndex: number;
    resultCount: number;
  } | null>(null);
  const [notice, setNotice] = useState("");
  const openLink = (address: string) => {
    const link = externalLink(address);
    if (!link.ok) {
      setNotice(`Link not opened. ${link.reason}`);
      return;
    }
    setNotice("");
    // The main process checks the address again and asks before opening it.
    void window.topsl
      .command({ type: "open-external", url: link.url })
      .catch((error) =>
        setNotice(
          `Link not opened. ${error instanceof Error ? error.message : ""}`.trim(),
        ),
      );
  };
  const openLinkRef = useRef(openLink);
  openLinkRef.current = openLink;
  const find = (text: string, direction: "next" | "previous" | "typed") => {
    const search = live.current?.search;
    if (!search) return;
    if (!text) {
      search.clearDecorations();
      setResults(null);
      return;
    }
    let found: boolean;
    try {
      found =
        direction === "previous"
          ? search.findPrevious(text, findOptions())
          : search.findNext(text, {
              ...findOptions(),
              incremental: direction === "typed",
            });
    } catch {
      found = false;
    }
    // No results event follows a search that finds nothing new to report.
    if (!found) setResults({ resultIndex: -1, resultCount: 0 });
  };
  const closeFind = () => {
    setFindOpen(false);
    live.current?.search.clearDecorations();
    setResults(null);
    live.current?.terminal.focus();
  };
  const copyLast = async () => {
    const buffer = live.current?.terminal.buffer.active;
    if (!buffer) return;
    const rows: Array<{ text: string; wrapped: boolean }> = [];
    for (let index = 0; index < buffer.length; index++) {
      const line = buffer.getLine(index);
      if (line)
        rows.push({
          text: line.translateToString(true),
          wrapped: line.isWrapped,
        });
    }
    const text = bufferTail(rows, terminalCopyLines);
    if (!text) {
      setNotice("Nothing to copy yet.");
      return;
    }
    const count = text.split("\n").length;
    setNotice(
      (await copyText(text))
        ? `Copied ${count} ${count === 1 ? "line" : "lines"}.`
        : "The lines could not be copied.",
    );
  };
  useEffect(() => {
    if (!findOpen) return;
    findInput.current?.focus();
    findInput.current?.select();
  }, [findOpen]);
  useEffect(() => {
    setFindOpen(false);
    setTerm("");
    setResults(null);
    setNotice("");
    const terminal = new Terminal({
      fontFamily: "Menlo, Consolas, monospace",
      fontSize: 13,
      cursorBlink: true,
      scrollback: terminalScrollback,
      theme: terminalTheme(),
      // The find highlights are decorations, which xterm.js still marks as proposed.
      allowProposedApi: true,
      // OSC 8 links take the same checked, confirmed path as plain addresses.
      linkHandler: {
        activate: (_event, address) => openLinkRef.current(address),
      },
    });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    const search = new SearchAddon();
    terminal.loadAddon(search);
    terminal.loadAddon(
      new WebLinksAddon((_event, address) => openLinkRef.current(address)),
    );
    const searchResults = search.onDidChangeResults((event) =>
      setResults({
        resultIndex: event.resultIndex,
        resultCount: event.resultCount,
      }),
    );
    live.current = { terminal, search };
    const box = ref.current!;
    terminal.open(box);
    fit.fit();
    const stopDrawing = followTerminalRenderer(terminal, (by) => {
      box.dataset.drawnBy = by;
    });
    const repaint = () => {
      terminal.options.theme = terminalTheme();
    };
    const appearance = matchMedia("(prefers-color-scheme: dark)");
    appearance.addEventListener("change", repaint);
    const themeChanges = new MutationObserver(repaint);
    themeChanges.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    // The output so far, read just before subscribing below, so output that
    // arrived after the panel rendered is not lost.
    terminal.write(terminalOutput(id));
    terminal.parser.registerOscHandler(52, () => true); // Native output cannot write the system clipboard.
    // Tab belongs to the program in the terminal, so focus would never leave
    // it. Escape (still sent to the program) then Tab or Shift+Tab within
    // 1.5 s is left to the browser, which moves focus out (W3-1).
    let escapedAt = 0;
    terminal.attachCustomKeyEventHandler((event) => {
      if (event.type !== "keydown") return true;
      // Pressing Shift for Shift+Tab is a keydown of its own.
      if (["Shift", "Control", "Alt", "Meta"].includes(event.key)) return true;
      if (isFindShortcut(event, mac)) {
        event.preventDefault();
        setFindOpen(true);
        // Already open: the shortcut returns to the find box.
        findInput.current?.focus();
        findInput.current?.select();
        return false;
      }
      if (event.key === "Escape") {
        escapedAt = Date.now();
        return true;
      }
      if (
        event.key === "Tab" &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        Date.now() - escapedAt < leaveWindowMs
      ) {
        escapedAt = 0;
        return false;
      }
      escapedAt = 0;
      return true;
    });
    const input = terminal.onData((data) => {
      void window.topsl
        .command({ type: "terminal-input", id, data })
        .catch(() => {});
    });
    const resize = new ResizeObserver(() => {
      if (!ref.current?.clientWidth || !ref.current?.clientHeight) return;
      fit.fit();
      void window.topsl
        .command({
          type: "terminal-resize",
          id,
          cols: Math.max(20, terminal.cols),
          rows: Math.max(5, terminal.rows),
        })
        .catch(() => {});
    });
    resize.observe(ref.current!);
    const unsubscribe = window.topsl.subscribe((e) => {
      if (e.type === "terminal" && e.data.id === id)
        terminal.write(e.data.data);
    });
    return () => {
      unsubscribe();
      resize.disconnect();
      themeChanges.disconnect();
      appearance.removeEventListener("change", repaint);
      input.dispose();
      searchResults.dispose();
      live.current = null;
      stopDrawing();
      terminal.dispose();
    };
  }, [id]);
  return (
    <section className="terminal-panel" data-session-id={id}>
      <div className="terminal-heading">
        <span>
          {tool
            ? `${tool} · its own settings and billing · outside Topsl's approvals`
            : `Native session${mode ? ` · ${mode}` : ""} · native permissions and billing`}{" "}
          · {ended ? "it has ended" : "output stays in memory"}
        </span>
        <span className="terminal-actions">
          {changes && (
            <button type="button" onClick={changes}>
              Show changes
            </button>
          )}
          <button
            type="button"
            aria-expanded={findOpen}
            title={`Find in terminal (${findKeys})`}
            onClick={() => (findOpen ? closeFind() : setFindOpen(true))}
          >
            Find
          </button>
          <button type="button" onClick={() => void copyLast()}>
            Copy last {terminalCopyLines} lines
          </button>
          <ActionButton onClick={close}>Close session</ActionButton>
        </span>
      </div>
      {findOpen && (
        <div
          className="terminal-find"
          role="search"
          aria-label="Find in terminal"
        >
          <input
            ref={findInput}
            type="text"
            aria-label="Find in terminal output"
            placeholder="Find"
            spellCheck={false}
            autoComplete="off"
            value={term}
            onChange={(event) => {
              setTerm(event.target.value);
              find(event.target.value, "typed");
            }}
            onKeyDown={(event) => {
              if (composing(event.nativeEvent)) return;
              if (event.key === "Enter") {
                event.preventDefault();
                find(term, event.shiftKey ? "previous" : "next");
              } else if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                closeFind();
              } else if (isFindShortcut(event.nativeEvent, mac)) {
                event.preventDefault();
                event.currentTarget.select();
              }
            }}
          />
          <span className="terminal-find-count" role="status">
            {matchCountLabel(term, results)}
          </span>
          <button
            type="button"
            disabled={!term}
            title="Previous match (Shift+Enter)"
            onClick={() => find(term, "previous")}
          >
            Previous
          </button>
          <button
            type="button"
            disabled={!term}
            title="Next match (Enter)"
            onClick={() => find(term, "next")}
          >
            Next
          </button>
          <button type="button" title="Close find (Escape)" onClick={closeFind}>
            Close find
          </button>
        </div>
      )}
      <div
        className="terminal"
        ref={ref}
        role="region"
        aria-label="Native terminal"
        aria-describedby={`${id}-leave`}
      />
      <p
        className={inPane ? "visually-hidden" : "muted tiny terminal-leave"}
        id={`${id}-leave`}
      >
        To move focus out of the terminal, press Escape, then Tab or Shift+Tab.
        To find text, press {findKeys}. Clicking a web address asks before it
        opens in your browser.
      </p>
      <p className="muted tiny terminal-notice" role="status">
        {notice}
      </p>
    </section>
  );
}
