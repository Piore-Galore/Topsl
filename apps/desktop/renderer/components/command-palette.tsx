import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  mergeItems,
  moveActive,
  navigationItems,
  olderSearchQuery,
  rankPalette,
  threadItem,
  type PaletteItem,
} from "../../../../packages/domain/palette";
import {
  shortcutById,
  shortcutKeys,
  type ShortcutId,
} from "../../../../packages/domain/shortcuts";
import type { ThreadSummary } from "../../../../packages/domain/threads";
import type { ProjectThreads } from "../state/threads";
import { Modal } from "./modal";
import { ShortcutList } from "./shortcut-list";
import "../styles/shell.css";

export interface PaletteAction {
  id: string;
  label: string;
  /** Why it is unavailable, or where it goes. */
  detail?: string;
  shortcut?: ShortcutId;
  keywords?: string;
  disabled?: boolean;
  run: () => void;
}
export type PaletteView = "search" | "shortcuts";

/** Sessions asked for per project when searching past the sidebar's lists. */
const OLDER_LIMIT = 20;
const SEARCH_DELAY_MS = 250;
const SHORTCUTS_ACTION = "action:keyboard-shortcuts";

const kindNames = {
  action: "Action",
  project: "Project",
  session: "Session",
} as const;

/**
 * The command palette: type to find an action, a project or a session, then
 * Enter to open it. Sessions waiting on the owner come first. Sessions older
 * than the sidebar's lists are found through `project-threads-page`.
 */
export function CommandPalette({
  projects,
  threads,
  actions,
  mac,
  view,
  setView,
  openProject,
  openThread,
  close,
}: {
  projects: Array<{ id: string; name: string }>;
  threads: Record<string, ProjectThreads>;
  actions: PaletteAction[];
  mac: boolean;
  view: PaletteView;
  setView: (view: PaletteView) => void;
  openProject: (id: string) => void;
  openThread: (threadId: string, projectId: string) => void;
  close: () => void;
}) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const [older, setOlder] = useState<PaletteItem[]>([]);
  const [search, setSearch] = useState<"idle" | "loading" | "error">("idle");
  const ticket = useRef(0);
  const body = useRef<HTMLDivElement>(null);
  const listId = useId();
  const projectKey = projects
    .map((project) => `${project.id}\t${project.name}`)
    .join("\n");

  useEffect(() => {
    const text = query.trim().slice(0, 500);
    const mine = ++ticket.current;
    if (text.length < 2 || !projects.length) {
      setOlder([]);
      setSearch("idle");
      return;
    }
    setSearch("loading");
    const timer = setTimeout(async () => {
      const pages = await Promise.allSettled(
        projects.map((project) =>
          window.topsl.command({
            type: "project-threads-page",
            projectId: project.id,
            // The service does not search project names, so the words
            // that match this project's name are not asked of it.
            query: olderSearchQuery(text, project.name),
            limit: OLDER_LIMIT,
          }),
        ),
      );
      // A later query, or a closed palette, has no use for this reply.
      if (mine !== ticket.current) return;
      setOlder(
        pages.flatMap((page, at) =>
          page.status === "fulfilled"
            ? (page.value?.threads ?? []).map((thread: ThreadSummary) =>
                threadItem(thread, projects[at].name),
              )
            : [],
        ),
      );
      setSearch(
        pages.some((page) => page.status === "rejected") ? "error" : "idle",
      );
    }, SEARCH_DELAY_MS);
    return () => {
      clearTimeout(timer);
      ticket.current++;
    };
  }, [query, projectKey]);

  const items = useMemo(
    () =>
      mergeItems(
        [
          ...actions.map((action): PaletteItem => ({
            id: action.id,
            kind: "action",
            label: action.label,
            detail: action.detail,
            shortcut: action.shortcut,
            keywords: action.keywords,
            disabled: action.disabled,
          })),
          {
            id: SHORTCUTS_ACTION,
            kind: "action",
            label: "Keyboard shortcuts",
            shortcut: "shortcut-list",
            keywords: "keys help",
          },
          ...navigationItems(projects, threads),
        ],
        older,
      ),
    [actions, projects, threads, older],
  );
  const results = useMemo(() => rankPalette(items, query), [items, query]);
  const active = results.length ? Math.min(index, results.length - 1) : -1;
  const optionId = (at: number) => `${listId}-option-${at}`;

  useEffect(() => {
    if (active >= 0)
      document.getElementById(optionId(active))?.scrollIntoView({
        block: "nearest",
      });
  }, [active, results]);
  useEffect(() => {
    body.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
  }, [view]);

  function choose(item: PaletteItem | undefined) {
    if (!item || item.disabled) return;
    if (item.id === SHORTCUTS_ACTION) return setView("shortcuts");
    close();
    if (item.kind === "action")
      actions.find((action) => action.id === item.id)?.run();
    else if (item.kind === "project") openProject(item.projectId!);
    else openThread(item.threadId!, item.projectId!);
  }

  return (
    <Modal
      title={view === "shortcuts" ? "Keyboard shortcuts" : "Command palette"}
      close={close}
    >
      <div className="command-palette" ref={body}>
        {view === "shortcuts" ? (
          <>
            <ShortcutList mac={mac} />
            <div className="actions">
              <button
                type="button"
                data-autofocus
                onClick={() => setView("search")}
              >
                Back to search
              </button>
            </div>
          </>
        ) : (
          <>
            <input
              type="text"
              role="combobox"
              data-autofocus
              aria-label="Search actions, projects and sessions"
              aria-expanded="true"
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={active >= 0 ? optionId(active) : undefined}
              autoComplete="off"
              spellCheck={false}
              maxLength={200}
              placeholder="Search actions, projects and sessions"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setIndex(0);
              }}
              onKeyDown={(event) => {
                // Keys that belong to an input method choosing a character.
                if (event.nativeEvent.isComposing || event.keyCode === 229)
                  return;
                if (
                  event.key === "ArrowDown" ||
                  event.key === "ArrowUp" ||
                  event.key === "Home" ||
                  event.key === "End"
                ) {
                  event.preventDefault();
                  setIndex(moveActive(active, event.key, results.length));
                } else if (event.key === "Enter") {
                  event.preventDefault();
                  choose(results[active]);
                }
              }}
            />
            <ul
              id={listId}
              className="command-palette-list"
              role="listbox"
              aria-label="Results"
              // Keeps the caret in the search field when a row is clicked.
              onMouseDown={(event) => event.preventDefault()}
            >
              {results.map((item, at) => (
                <li
                  key={item.id}
                  id={optionId(at)}
                  role="option"
                  aria-selected={at === active}
                  aria-disabled={item.disabled || undefined}
                  className={item.needsYou ? "needs-you" : undefined}
                  onMouseMove={() => at !== active && setIndex(at)}
                  onClick={() => choose(item)}
                >
                  <span className="command-palette-label">{item.label}</span>
                  <span className="command-palette-detail">
                    {item.detail ?? kindNames[item.kind]}
                  </span>
                  {item.needsYou && (
                    <span className="command-palette-attention">
                      {item.needsYou}
                    </span>
                  )}
                  {item.shortcut && (
                    <kbd>{shortcutKeys(shortcutById(item.shortcut), mac)}</kbd>
                  )}
                </li>
              ))}
            </ul>
            <p className="command-palette-status tiny muted" role="status">
              {search === "loading"
                ? "Searching older sessions…"
                : search === "error"
                  ? "Some older sessions could not be searched."
                  : !results.length
                    ? `Nothing matches “${query.trim()}”.`
                    : ""}
            </p>
          </>
        )}
      </div>
    </Modal>
  );
}
