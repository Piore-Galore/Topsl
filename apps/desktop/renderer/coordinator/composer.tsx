import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
} from "react";
import {
  applyMention,
  droppedFilesText,
  insertText,
  mentionAt,
  noPathNote,
  outsideProjectNote,
  pastedImageNote,
  recallStep,
  type ProjectFilesResult,
  type TextEdit,
} from "../../../../packages/domain/composer";
import "../styles/composer.css";

const hasFiles = (e: DragEvent) =>
  Array.from(e.dataTransfer.types).includes("Files");
const plainKey = (e: {
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
}) => !e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey;

/**
 * The thread composer. Command/Ctrl+Enter sends and Enter makes a newline
 * (docs/Topsl_Design.md §20.8), so editing a long message never sends a
 * billable request by accident.
 *
 * With a `projectId`, "@" at the start of a word lists the project's tracked
 * files and the chosen path is inserted as text. Dropped or pasted files
 * become paths too. With a `history`, the arrow keys recall earlier messages
 * in an empty field. None of these ever sends.
 */
export function Composer({
  value,
  onChange,
  onSend,
  sendLabel = "Send",
  disabled = false,
  sending = false,
  loading = false,
  placeholder,
  note,
  children,
  projectId,
  projectPath,
  history,
  blockedReason,
  blockedAction,
}: {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  sendLabel?: string;
  disabled?: boolean;
  /** A submission is in flight: Send waits for it. */
  sending?: boolean;
  /** What the message would act on is not read yet: Send waits for it, typing does not. */
  loading?: boolean;
  placeholder?: string;
  note?: ReactNode;
  children?: ReactNode;
  /** The project whose files "@" mentions; without it "@" is plain text. */
  projectId?: string;
  /** The project folder, so a dropped file inside it becomes a relative path. */
  projectPath?: string;
  /** The owner's earlier messages here, newest last, for arrow-key recall. */
  history?: readonly string[];
  /** Why a message cannot be sent now. Typing still works; Send does not. */
  blockedReason?: string | null;
  /** What resolves the block, shown beside the reason. */
  blockedAction?: ReactNode;
}) {
  const ready =
    !disabled && !sending && !loading && !blockedReason && !!value.trim();
  const ids = useId();
  const listId = `${ids}-files`,
    noteId = `${ids}-note`,
    blockedId = `${ids}-blocked`;
  const field = useRef<HTMLTextAreaElement>(null);
  const pendingCaret = useRef<number | null>(null);
  const [caret, setCaret] = useState(0);
  const [focused, setFocused] = useState(false);
  const [recall, setRecall] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const [dropping, setDropping] = useState(false);
  /** The "@" the owner closed the list for with Escape. */
  const [dismissed, setDismissed] = useState<number | null>(null);
  const [active, setActive] = useState(0);
  const [found, setFound] = useState<{
    query: string;
    result: ProjectFilesResult | null;
    error: string;
  } | null>(null);

  const mention =
    projectId && !disabled && focused ? mentionAt(value, caret) : null;
  const open = !!mention && dismissed !== mention.start;
  const query = open ? mention.query : null;
  const options = (open && found?.result?.files) || [];
  // A list for an earlier query is shown while the next one is read, but is
  // not chosen from.
  const current = !!found && found.query === query;
  const activeIndex = Math.min(active, options.length - 1);

  useEffect(() => {
    if (query === null || !projectId) {
      setFound(null);
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      window.topsl
        .command({ type: "project-files-query", projectId, query, limit: 20 })
        .then((result: ProjectFilesResult) => {
          if (!live) return;
          setFound({ query, result, error: "" });
          setActive(0);
        })
        .catch((e: any) => {
          if (live)
            setFound({ query, result: null, error: e?.message ?? String(e) });
        });
    }, 80);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [projectId, query]);

  useEffect(() => {
    if (options.length)
      document
        .getElementById(`${listId}-${activeIndex}`)
        ?.scrollIntoView({ block: "nearest" });
  }, [listId, activeIndex, options.length]);

  // Grows with the text up to about 40% of the window, then scrolls.
  function fit() {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    const most = Math.max(72, Math.round(window.innerHeight * 0.4));
    el.style.height = `${Math.min(el.scrollHeight, most)}px`;
    el.style.overflowY = el.scrollHeight > most ? "auto" : "hidden";
  }
  useLayoutEffect(() => {
    fit();
    const el = field.current;
    if (el && pendingCaret.current !== null) {
      el.setSelectionRange(pendingCaret.current, pendingCaret.current);
      pendingCaret.current = null;
    }
    if (!value) setNotice("");
  }, [value]);
  useEffect(() => {
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  function apply(edit: TextEdit) {
    setRecall(null);
    pendingCaret.current = edit.caret;
    setCaret(edit.caret);
    onChange(edit.text);
  }

  /** Dropped or pasted files as paths at the caret. Returns whether any had one. */
  function addFiles(files: File[], pasted: boolean) {
    const paths = files.map((file) => window.topsl.pathForFile?.(file) ?? "");
    const { text, outside, missing } = droppedFilesText(paths, [projectPath]);
    const notes: string[] = [];
    if (text) {
      const el = field.current;
      apply(
        insertText(
          value,
          el?.selectionStart ?? value.length,
          el?.selectionEnd ?? value.length,
          text,
        ),
      );
      el?.focus();
    }
    if (outside) notes.push(outsideProjectNote(outside));
    if (missing)
      notes.push(
        pasted && files.every((file) => file.type.startsWith("image/"))
          ? pastedImageNote
          : noPathNote(missing),
      );
    setNotice(notes.join(" "));
  }

  const status = !open
    ? ""
    : !found
      ? "Looking for files…"
      : found.error
        ? `The project's files could not be listed: ${found.error}`
        : (found.result?.reason ??
          `${options.length} ${options.length === 1 ? "file" : "files"}. Enter or Tab adds the path.`);

  return (
    <div
      className={`thread-composer${dropping ? " composer-dropping" : ""}`}
      onDragOver={(e) => {
        // Text and links keep the field's own drop behaviour.
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = disabled ? "none" : "copy";
        setDropping(!disabled);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setDropping(false);
      }}
      onDrop={(e) => {
        setDropping(false);
        if (!hasFiles(e)) return;
        e.preventDefault();
        if (!disabled) addFiles(Array.from(e.dataTransfer.files), false);
      }}
    >
      <label className="composer-field">
        <span className="visually-hidden">Message</span>
        <textarea
          ref={field}
          aria-label="Message"
          aria-describedby={note ? noteId : undefined}
          aria-haspopup={projectId ? "listbox" : undefined}
          aria-autocomplete={projectId ? "list" : undefined}
          aria-controls={options.length ? listId : undefined}
          aria-activedescendant={
            options.length ? `${listId}-${activeIndex}` : undefined
          }
          rows={3}
          value={value}
          placeholder={placeholder}
          disabled={disabled}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
          onChange={(e) => {
            const at = e.target.selectionStart;
            setRecall(null);
            setCaret(at);
            if (!mentionAt(e.target.value, at)) setDismissed(null);
            onChange(e.target.value);
          }}
          onPaste={(e) => {
            const files = Array.from(e.clipboardData.files);
            if (!files.length) return;
            const onDisk = files.some((file) =>
              window.topsl.pathForFile?.(file),
            );
            // Text copied with a picture of itself pastes as text.
            if (!onDisk && e.clipboardData.getData("text/plain")) return;
            e.preventDefault();
            addFiles(files, true);
          }}
          onKeyDown={(e) => {
            // An input method's Enter commits its composition; it never sends
            // the uncommitted text (campaign 2026-11-04, W3-2).
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              if (ready) {
                e.preventDefault();
                onSend();
              }
              return;
            }
            if (open && mention) {
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                setDismissed(mention.start);
                return;
              }
              const picks =
                (e.key === "Enter" || e.key === "Tab") && plainKey(e);
              if (options.length && current) {
                if (
                  (e.key === "ArrowDown" || e.key === "ArrowUp") &&
                  plainKey(e)
                ) {
                  e.preventDefault();
                  const step = e.key === "ArrowDown" ? 1 : -1;
                  setActive(
                    (activeIndex + step + options.length) % options.length,
                  );
                  return;
                }
                if (picks) {
                  e.preventDefault();
                  apply(applyMention(value, mention, options[activeIndex]));
                  return;
                }
              } else if (picks && !(found && current)) {
                // The list is still being read: wait rather than add a
                // newline or leave the field.
                e.preventDefault();
                return;
              }
            }
            if (
              (e.key === "ArrowUp" || e.key === "ArrowDown") &&
              plainKey(e) &&
              history?.length
            ) {
              const el = e.currentTarget,
                back = e.key === "ArrowUp";
              const recalling = recall !== null && history[recall] === value;
              if (value && !recalling) return;
              if (recalling) {
                // Inside a recalled message the arrows move the caret until
                // it is on the first or last line.
                if (el.selectionStart !== el.selectionEnd) return;
                if (
                  back
                    ? el.selectionStart > 0 &&
                      value.lastIndexOf("\n", el.selectionStart - 1) >= 0
                    : value.indexOf("\n", el.selectionStart) >= 0
                )
                  return;
              }
              const step = recallStep(
                history,
                recalling ? recall : null,
                back ? "back" : "forward",
              );
              if (!step) return;
              e.preventDefault();
              pendingCaret.current = step.text.length;
              setCaret(step.text.length);
              setRecall(step.index);
              onChange(step.text);
            }
          }}
        />
      </label>
      {open && (
        <div className="composer-mentions">
          {options.length > 0 && (
            <ul
              role="listbox"
              id={listId}
              aria-label="Project files"
              aria-busy={!current}
            >
              {options.map((file, index) => {
                const slash = file.lastIndexOf("/");
                return (
                  <li
                    key={file}
                    id={`${listId}-${index}`}
                    role="option"
                    aria-selected={index === activeIndex}
                    // Keeps the caret in the field while the mouse chooses.
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() =>
                      mention && apply(applyMention(value, mention, file))
                    }
                  >
                    <span className="composer-mention-name">
                      {file.slice(slash + 1)}
                    </span>
                    {slash > 0 && (
                      <span className="composer-mention-folder">
                        {file.slice(0, slash)}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <p className="composer-mentions-status" role="status">
            {status}
          </p>
        </div>
      )}
      {notice && (
        <p className="composer-notice" role="status">
          {notice}
        </p>
      )}
      {note && (
        <p className="muted composer-note" id={noteId}>
          {note}
        </p>
      )}
      {blockedReason && (
        <p className="composer-blocked" role="status" id={blockedId}>
          <span>{blockedReason}</span>
          {blockedAction}
        </p>
      )}
      <div className="composer-bar">
        <div className="composer-options">{children}</div>
        <button
          type="button"
          className="primary"
          disabled={!ready}
          aria-describedby={blockedReason ? blockedId : undefined}
          onClick={onSend}
          title="Command/Ctrl+Enter"
        >
          {sendLabel}
        </button>
      </div>
    </div>
  );
}

/**
 * The thread's detail pane. The thread header's toggles choose what it
 * shows; at narrower widths it overlays the transcript (atlas.css). Opening
 * it moves focus to its heading, Escape closes it, and closing returns focus
 * to whatever opened it (W3-6).
 */
export function SidePane({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const opener = document.activeElement;
    heading.current?.focus();
    return () => {
      if (
        opener instanceof HTMLElement &&
        opener.isConnected &&
        // Only when focus would otherwise be lost, not after the owner moved on.
        (document.activeElement === document.body ||
          !document.activeElement?.isConnected)
      )
        opener.focus();
    };
  }, []);
  useEffect(() => {
    heading.current?.focus();
  }, [title]);
  return (
    <aside
      className="thread-pane"
      aria-label={`${title} details`}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !e.defaultPrevented) {
          e.preventDefault();
          onClose();
        }
      }}
    >
      <header className="thread-pane-header">
        <h2 ref={heading} tabIndex={-1}>
          {title}
        </h2>
        <button
          type="button"
          aria-label={`Close ${title.toLowerCase()} details`}
          onClick={onClose}
        >
          Close
        </button>
      </header>
      <div className="thread-pane-body">{children}</div>
    </aside>
  );
}

/** Header toggles for the thread's panes; one pane is open at a time. */
export function PaneToggles<P extends string>({
  panes,
  open,
  onOpen,
}: {
  panes: Array<{ id: P; title: string; count?: number }>;
  open: P | null;
  onOpen: (pane: P | null) => void;
}) {
  return (
    <div className="pane-toggles" role="group" aria-label="Thread panes">
      {panes.map((p) => (
        <button
          key={p.id}
          type="button"
          aria-pressed={open === p.id}
          onClick={() => onOpen(open === p.id ? null : p.id)}
        >
          {p.title}
          {p.count ? (
            <span className="count" aria-hidden="true">
              {p.count}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}
