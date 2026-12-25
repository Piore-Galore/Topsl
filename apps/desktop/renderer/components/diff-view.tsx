import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  hunkHeader,
  omittedText,
  type DiffRow,
  type FileDiff,
} from "../../../../packages/domain/line-diff";
import {
  DIFF_NOTE_LIMIT_MESSAGE,
  DIFF_NOTE_LIMITS,
  diffNoteDraftKey,
  linesWithNoteDrafts,
  type DiffNote,
} from "../../../../packages/domain/diff-notes";
import { drafts } from "../state/drafts";
import "../styles/diff.css";

/** The owner's notes for the version being shown, and how to change them. */
export interface DiffNoteControls {
  candidateId: string;
  notes: DiffNote[];
  onSave: (note: DiffNote) => void;
  onRemove: (id: string) => void;
}

const sign = { add: "+", remove: "-", context: " " } as const;
const signName = { add: "Added", remove: "Removed", context: "Unchanged" };
const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const noteId = () =>
  `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/**
 * A note's text field. Command/Ctrl+Enter saves and Escape cancels. What is
 * typed is kept in the draft store under `draftKey` until the note is saved
 * or cancelled, so opening another field or collapsing the file loses none.
 */
function NoteEditor({
  label,
  initial,
  draftKey,
  error,
  onSave,
  onCancel,
}: {
  label: string;
  initial: string;
  draftKey: string;
  /** Why the last save did not take, shown while the field stays open. */
  error?: string | null;
  onSave: (text: string) => void;
  onCancel: () => void;
}) {
  const [text, setTextState] = useState(() => drafts.get(draftKey) || initial);
  const setText = (next: string) => {
    setTextState(next);
    drafts.set(draftKey, next === initial ? "" : next);
  };
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => field.current?.focus(), []);
  return (
    <form
      className="diff-note-editor"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onSave(text);
      }}
    >
      <textarea
        ref={field}
        aria-label={label}
        rows={2}
        maxLength={DIFF_NOTE_LIMITS.note}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          // An input method's keys belong to its composition.
          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
          if (e.key === "Escape") {
            // Closes the field only, not the pane around it.
            e.preventDefault();
            e.stopPropagation();
            onCancel();
          } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            if (text.trim()) onSave(text);
          }
        }}
      />
      <div className="diff-note-actions">
        <button type="submit" disabled={!text.trim()}>
          Save note
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

/** One saved note with its edit and remove controls. */
export function NoteItem({
  note,
  where,
  onSave,
  onRemove,
}: {
  note: DiffNote;
  /** Shown before the note when it is not listed under its own line. */
  where?: string;
  onSave?: (note: DiffNote) => void;
  onRemove: (id: string) => void;
}) {
  const draftKey = diffNoteDraftKey(
    note.candidateId,
    note.path,
    note.line,
    note.id,
  );
  // An edit left unsaved is open again when the note is shown again.
  const [editing, setEditing] = useState(() => !!drafts.get(draftKey));
  const stop = () => {
    drafts.set(draftKey, "");
    setEditing(false);
  };
  if (editing && onSave)
    return (
      <NoteEditor
        label={`Edit note on line ${note.line}`}
        initial={note.note}
        draftKey={draftKey}
        onSave={(text) => {
          onSave({ ...note, note: text });
          stop();
        }}
        onCancel={stop}
      />
    );
  return (
    <div className="diff-note">
      {where && (
        <p className="diff-note-where">
          <code>{where}</code>
          {note.quote && <span className="muted"> {note.quote}</span>}
        </p>
      )}
      <p className="diff-note-text">{note.note}</p>
      <div className="diff-note-actions">
        {onSave && (
          <button
            type="button"
            className="link"
            aria-label={`Edit note on line ${note.line}`}
            onClick={() => setEditing(true)}
          >
            Edit
          </button>
        )}
        <button
          type="button"
          className="link"
          aria-label={`Remove note on line ${note.line}`}
          onClick={() => onRemove(note.id)}
        >
          Remove
        </button>
      </div>
    </div>
  );
}

function DiffTable({
  file,
  notes,
}: {
  file: FileDiff;
  notes?: DiffNoteControls;
}) {
  const candidateId = notes?.candidateId ?? "";
  const draftKey = (line: number) =>
    diffNoteDraftKey(candidateId, file.path, line);
  // Every line with an open note field; lines with unsaved text start open.
  const [adding, setAdding] = useState<ReadonlySet<number>>(
    () =>
      new Set(
        notes
          ? linesWithNoteDrafts(
              (key) => drafts.get(key),
              candidateId,
              file.path,
              file.hunks.flatMap((h) =>
                h.rows.flatMap((r) => (r.new === null ? [] : [r.new])),
              ),
            )
          : [],
      ),
  );
  const open = (line: number, on: boolean) =>
    setAdding((lines) => {
      const next = new Set(lines);
      if (on) next.add(line);
      else next.delete(line);
      return next;
    });
  // The note just handed to onSave, and the line whose note was not taken.
  const [saving, setSaving] = useState<{ line: number; id: string } | null>(
    null,
  );
  const [refused, setRefused] = useState<number | null>(null);
  const saved = !!saving && !!notes?.notes.some((n) => n.id === saving.id);
  // onSave updates the notes in the same turn, so by this render a saved
  // note is listed. One that is not was refused: the list is full. Its field
  // stays open with its text and says so.
  useLayoutEffect(() => {
    if (!saving) return;
    if (saved) {
      drafts.set(draftKey(saving.line), "");
      open(saving.line, false);
    } else setRefused(saving.line);
    setSaving(null);
  }, [saving]);
  // One "Add note" button is in the tab order; arrow keys move between them.
  const [active, setActive] = useState<number | null>(null);
  const mine = (notes?.notes ?? []).filter((n) => n.path === file.path);
  const shown = new Set<number>();
  for (const hunk of file.hunks)
    for (const row of hunk.rows) if (row.new !== null) shown.add(row.new);
  const elsewhere = mine.filter((n) => !shown.has(n.line));
  const firstLine = file.hunks
    .flatMap((h) => h.rows)
    .find((r) => r.new !== null)?.new;
  const tabStop = active !== null && shown.has(active) ? active : firstLine;
  const columns = notes ? 5 : 4;
  const noteRows = (row: DiffRow) => {
    if (!notes || row.new === null) return null;
    const line = row.new;
    const here = mine.filter((n) => n.line === line);
    if (!here.length && !adding.has(line)) return null;
    return (
      <tr className="diff-note-row">
        <td colSpan={columns}>
          {here.map((n) => (
            <NoteItem
              key={n.id}
              note={n}
              onSave={notes.onSave}
              onRemove={notes.onRemove}
            />
          ))}
          {adding.has(line) && !(saved && saving?.line === line) && (
            <NoteEditor
              label={`Note on line ${line}`}
              initial=""
              draftKey={draftKey(line)}
              error={refused === line ? DIFF_NOTE_LIMIT_MESSAGE : null}
              onSave={(text) => {
                const id = noteId();
                setRefused(null);
                setSaving({ line, id });
                notes.onSave({
                  id,
                  candidateId: notes.candidateId,
                  path: file.path,
                  line,
                  quote: row.text,
                  note: text,
                });
              }}
              onCancel={() => {
                drafts.set(draftKey(line), "");
                if (refused === line) setRefused(null);
                open(line, false);
              }}
            />
          )}
        </td>
      </tr>
    );
  };
  return (
    <>
      <div className="diff-scroll">
        <table
          className="diff-table"
          onKeyDown={(e) => {
            if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
            const target = e.target as HTMLElement;
            if (!target.classList?.contains("diff-add-note")) return;
            const buttons = [
              ...e.currentTarget.querySelectorAll<HTMLButtonElement>(
                "button.diff-add-note",
              ),
            ];
            const next =
              buttons[
                buttons.indexOf(target as HTMLButtonElement) +
                  (e.key === "ArrowDown" ? 1 : -1)
              ];
            if (next) {
              e.preventDefault();
              next.focus();
            }
          }}
        >
          <caption className="visually-hidden">
            Changes to {file.path}: old line number, new line number, whether
            the line was added or removed, and the line.
          </caption>
          {file.hunks.map((hunk) => (
            <tbody key={`${hunk.oldStart}:${hunk.newStart}`}>
              <tr className="diff-hunk">
                <th colSpan={columns} scope="rowgroup">
                  {hunkHeader(hunk)}
                </th>
              </tr>
              {hunk.rows.map((row) => (
                <Fragment key={`${row.kind}:${row.old}:${row.new}`}>
                  <tr className={`diff-row ${row.kind}`}>
                    <td className="diff-number">{row.old ?? ""}</td>
                    <td className="diff-number">{row.new ?? ""}</td>
                    <td className="diff-sign">
                      <span aria-hidden="true">{sign[row.kind]}</span>
                      <span className="visually-hidden">
                        {signName[row.kind]}
                      </span>
                    </td>
                    <td className="diff-text">
                      {row.text}
                      {row.clipped && (
                        <span className="muted"> … (line cut short)</span>
                      )}
                    </td>
                    {notes && (
                      <td className="diff-note-cell">
                        {row.new !== null && (
                          <button
                            type="button"
                            className="diff-add-note link"
                            tabIndex={tabStop === row.new ? 0 : -1}
                            aria-label={`Add note on line ${row.new}`}
                            onFocus={() => setActive(row.new)}
                            onClick={() => open(row.new!, true)}
                          >
                            Add note
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                  {noteRows(row)}
                </Fragment>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      {file.omittedLines > 0 && (
        <p className="muted diff-omitted">{omittedText(file.omittedLines)}.</p>
      )}
      {notes && elsewhere.length > 0 && (
        <section aria-label="Notes on lines not shown" className="diff-notes">
          <h4>Notes on lines not shown</h4>
          {elsewhere.map((n) => (
            <NoteItem
              key={n.id}
              note={n}
              where={`line ${n.line}`}
              onSave={notes.onSave}
              onRemove={notes.onRemove}
            />
          ))}
        </section>
      )}
    </>
  );
}

type Loaded =
  | { state: "loading" }
  | { state: "error"; message: string }
  | { state: "ready"; file: FileDiff };

/** One changed file: its name, counts once known, and its diff when open. */
function DiffFile({
  path,
  change,
  sourceKey,
  load,
  notes,
}: {
  path: string;
  change: string;
  sourceKey: string;
  load: (path: string) => Promise<FileDiff>;
  notes?: DiffNoteControls;
}) {
  const [open, setOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  const latest = useRef(load);
  latest.current = load;
  useEffect(() => {
    if (!open) return;
    // A diff of an earlier version is never left on screen as if current.
    let current = true;
    setLoaded({ state: "loading" });
    latest.current(path).then(
      (file) => current && setLoaded({ state: "ready", file }),
      (error) =>
        current &&
        setLoaded({
          state: "error",
          message: error?.message ?? "The diff could not be read.",
        }),
    );
    return () => {
      current = false;
    };
  }, [open, path, sourceKey, attempt]);
  const file = loaded.state === "ready" ? loaded.file : null;
  const noteCount = (notes?.notes ?? []).filter((n) => n.path === path).length;
  const region = `diff-${sourceKey}-${path}`.replace(/[^A-Za-z0-9_-]/g, "_");
  return (
    <li className="diff-file">
      <button
        type="button"
        className="diff-file-toggle"
        aria-expanded={open}
        aria-controls={region}
        onClick={() => setOpen(!open)}
      >
        <span className="diff-chevron" aria-hidden="true">
          {open ? "▾" : "▸"}
        </span>
        <code>{path}</code>
        <span className="muted tiny">{change}</span>
        {open && file && !file.unavailable && (
          <span className="diff-counts">
            <span className="diff-added" aria-hidden="true">
              +{file.added}
            </span>
            <span className="diff-removed" aria-hidden="true">
              -{file.removed}
            </span>
            <span className="visually-hidden">
              {count(file.added, "line")} added, {count(file.removed, "line")}{" "}
              removed
            </span>
          </span>
        )}
        {noteCount > 0 && (
          <span className="muted tiny">{count(noteCount, "note")}</span>
        )}
      </button>
      {open && (
        <div id={region} className="diff-body">
          {loaded.state === "loading" && (
            <p className="muted" role="status">
              Loading diff…
            </p>
          )}
          {loaded.state === "error" && (
            <p role="alert">
              {loaded.message}{" "}
              <button type="button" onClick={() => setAttempt(attempt + 1)}>
                Try again
              </button>
            </p>
          )}
          {file && (
            <>
              <p className="muted diff-summary">{file.summary}</p>
              {file.hunks.length > 0 && <DiffTable file={file} notes={notes} />}
            </>
          )}
        </div>
      )}
    </li>
  );
}

/**
 * The changed files of one comparison. Each expands to its line diff, which
 * the service computes from stored content; nothing here reads the folder.
 */
export function DiffFileList({
  files,
  sourceKey,
  load,
  notes,
}: {
  files: Array<{ path: string; change: string }>;
  /** Changes when the compared versions change, so open diffs reload. */
  sourceKey: string;
  load: (path: string) => Promise<FileDiff>;
  notes?: DiffNoteControls;
}) {
  return (
    <ul className="diff-files">
      {files.map((f) => (
        <DiffFile
          key={f.path}
          path={f.path}
          change={f.change}
          sourceKey={sourceKey}
          load={load}
          notes={notes}
        />
      ))}
    </ul>
  );
}
