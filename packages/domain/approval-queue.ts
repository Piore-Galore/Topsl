/**
 * Where focus is when an approval request arrives. `text`: a text field,
 * an editable region or a terminal, where a moved focus would swallow what
 * the owner is typing. `queue`: already on an approval card.
 */
export type FocusPlace = "free" | "text" | "queue";

const textInputTypes = new Set([
  "",
  "text",
  "search",
  "url",
  "tel",
  "email",
  "password",
  "number",
  "date",
  "datetime-local",
  "month",
  "time",
  "week",
]);

/** The parts of the focused element that decide its place; null when nothing has focus. */
export interface FocusedElement {
  tagName: string;
  type?: string | null;
  isContentEditable?: boolean;
  role?: string | null;
  inTerminal?: boolean;
  inQueue?: boolean;
}

export function focusPlace(element: FocusedElement | null): FocusPlace {
  if (!element) return "free";
  const tag = element.tagName.toUpperCase();
  if (
    element.inTerminal ||
    element.isContentEditable ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    element.role === "textbox" ||
    element.role === "combobox" ||
    (tag === "INPUT" && textInputTypes.has((element.type ?? "").toLowerCase()))
  )
    return "text";
  return element.inQueue ? "queue" : "free";
}

export interface ApprovalArrival {
  /** Read by a polite live region; empty when nothing is new. */
  announcement: string;
  /** The card to focus, or null to leave focus where it is. */
  focusId: string | null;
}

/**
 * What to do when the waiting requests change. A new request is always
 * announced. Focus moves to it only from a place where that interrupts
 * nothing, and never on the first render of a page. After the owner decided
 * one, focus moves to the next waiting request.
 */
export function approvalArrival(input: {
  /** The ids shown before; null on the first render. */
  previous: string[] | null;
  current: Array<{ id: string; title: string }>;
  focus: FocusPlace;
  /** The id the owner just decided here, if it has now left the list. */
  decided: string | null;
}): ApprovalArrival {
  const { previous, current, focus, decided } = input;
  const added = current.filter((a) => !previous?.includes(a.id));
  const count = current.length;
  const announcement = added.length
    ? `Approval requested: ${added[0].title}. ${
        count === 1 ? "1 request waits" : `${count} requests wait`
      } for you.`
    : "";
  if (focus === "text") return { announcement, focusId: null };
  if (
    decided &&
    previous?.includes(decided) &&
    !current.some((a) => a.id === decided)
  )
    return { announcement, focusId: current[0]?.id ?? null };
  if (previous && added.length && focus === "free")
    return { announcement, focusId: added[0].id };
  return { announcement, focusId: null };
}

/** "1 of 3"; empty when only one request waits. */
export const approvalPosition = (index: number, total: number) =>
  total > 1 ? `${index + 1} of ${total}` : "";
