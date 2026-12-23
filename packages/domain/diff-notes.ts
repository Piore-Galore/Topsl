/**
 * The owner's notes on lines of a goal's diff. They are unsent drafts kept
 * in the window, never engine state: "Add notes to message" turns them into
 * ordinary message text that the owner reviews and sends.
 */

export interface DiffNote {
  id: string;
  /** The candidate whose diff the note was written on. */
  candidateId: string;
  path: string;
  /** Line number in that candidate's version of the file. */
  line: number;
  /** The line's text when the note was written. */
  quote: string;
  note: string;
}

export const DIFF_NOTE_LIMITS = { notes: 200, note: 4000, quote: 400 } as const;

/** The draft-store key for one goal's notes. */
export const diffNotesKey = (projectId: string, goalId: string) =>
  `${projectId}:goal-notes:${goalId}`;

/**
 * The draft-store key for the unsaved text of one note field. A new note is
 * keyed by its file and line; an edit by the note it changes. Lines belong
 * to one candidate's version of the file, so the candidate is part of the key.
 */
export const diffNoteDraftKey = (
  candidateId: string,
  path: string,
  line: number,
  noteId?: string,
) =>
  JSON.stringify(["diff-note-draft", candidateId, path, line, noteId ?? null]);

/**
 * The lines of a file that hold unsaved text for a new note, so their fields
 * are shown again when the file's diff is reopened.
 */
export function linesWithNoteDrafts(
  draft: (key: string) => string,
  candidateId: string,
  path: string,
  lines: Iterable<number>,
): number[] {
  return [...lines].filter(
    (line) => !!draft(diffNoteDraftKey(candidateId, path, line)),
  );
}

/** Shown on a note field whose note the full list did not take. */
export const DIFF_NOTE_LIMIT_MESSAGE = `This note was not saved: a goal holds at most ${DIFF_NOTE_LIMITS.notes} notes. Remove a note, or add the notes to the message, then save it again.`;

/** Reads stored notes; anything malformed is dropped rather than trusted. */
export function parseDiffNotes(stored: string): DiffNote[] {
  if (!stored) return [];
  let value: unknown;
  try {
    value = JSON.parse(stored);
  } catch {
    return [];
  }
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (n): n is DiffNote =>
        !!n &&
        typeof n === "object" &&
        typeof n.id === "string" &&
        typeof n.candidateId === "string" &&
        typeof n.path === "string" &&
        Number.isSafeInteger(n.line) &&
        n.line > 0 &&
        typeof n.quote === "string" &&
        typeof n.note === "string" &&
        n.note.trim().length > 0,
    )
    .slice(0, DIFF_NOTE_LIMITS.notes);
}

export const serializeDiffNotes = (notes: DiffNote[]) =>
  notes.length ? JSON.stringify(notes) : "";

/** Adds a note, or replaces the text of the note with the same id. */
export function saveDiffNote(notes: DiffNote[], note: DiffNote): DiffNote[] {
  const text = note.note.trim().slice(0, DIFF_NOTE_LIMITS.note);
  if (!text) return removeDiffNote(notes, note.id);
  const next = {
    ...note,
    note: text,
    quote: note.quote.slice(0, DIFF_NOTE_LIMITS.quote),
  };
  if (notes.some((n) => n.id === note.id))
    return notes.map((n) => (n.id === note.id ? next : n));
  if (notes.length >= DIFF_NOTE_LIMITS.notes) return notes;
  return [...notes, next];
}

export const removeDiffNote = (notes: DiffNote[], id: string) =>
  notes.filter((n) => n.id !== id);

/** Notes written on the candidate now shown, in file and line order. */
export function currentDiffNotes(
  notes: DiffNote[],
  candidateId: string | null | undefined,
): DiffNote[] {
  return notes
    .filter((n) => n.candidateId === candidateId)
    .sort(
      (a, b) =>
        a.path.localeCompare(b.path) ||
        a.line - b.line ||
        a.id.localeCompare(b.id),
    );
}

/** Notes written on an earlier candidate: their line numbers may have moved. */
export const earlierDiffNotes = (
  notes: DiffNote[],
  candidateId: string | null | undefined,
) => notes.filter((n) => n.candidateId !== candidateId);

/**
 * One plain message from the notes: where, the quoted line, then the note.
 * Model and file text is quoted as text only; nothing here is an instruction
 * to Topsl.
 */
export function composeDiffNotes(notes: DiffNote[]): string {
  if (!notes.length) return "";
  const parts = notes.map((n) => {
    const quote = n.quote.replace(/\s+$/, "");
    return `${n.path}:${n.line}\n> ${quote.replace(/[\r\n]+/g, " ")}\n${n.note.trim()}`;
  });
  return `${notes.length === 1 ? "A note" : "Notes"} on the changes:\n\n${parts.join("\n\n")}`;
}

/** Appends composed notes to whatever the composer already holds. */
export function appendToDraft(draft: string, addition: string): string {
  if (!addition) return draft;
  const existing = draft.replace(/\s+$/, "");
  return existing ? `${existing}\n\n${addition}` : addition;
}
