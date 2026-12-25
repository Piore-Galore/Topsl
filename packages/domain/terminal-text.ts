/** Lines of terminal history kept on screen. */
export const terminalScrollback = 10_000;
/**
 * Characters of a terminal's output kept for a panel shown later: about
 * 100 characters for each line of scrollback.
 */
export const terminalReplayLimit = 1_048_576;
/** The replay text is cut back to the limit only once it passes this, so busy output is not copied on every chunk. */
const replaySlack = 262_144;
/** How many lines "Copy last 200 lines" takes. */
export const terminalCopyLines = 200;

/**
 * Adds output to a terminal's replay text. The result never exceeds the limit
 * plus the slack, and a cut starts on a new line where one is near, so replay
 * does not begin inside an escape sequence.
 */
export function appendReplay(
  current: string,
  data: string,
  limit = terminalReplayLimit,
  slack = replaySlack,
): string {
  const next = current + data;
  if (next.length <= limit + slack) return next;
  const cut = next.length - limit;
  const line = next.indexOf("\n", cut);
  return next.slice(line !== -1 && line - cut < 4096 ? line + 1 : cut);
}

/**
 * The last `count` lines of a terminal buffer as text. Rows that only
 * continue a wrapped line join it, and the empty rows under the last output
 * are left out.
 */
export function bufferTail(
  rows: ReadonlyArray<{ text: string; wrapped: boolean }>,
  count = terminalCopyLines,
): string {
  let end = rows.length;
  while (end > 0 && !rows[end - 1].text.trim()) end--;
  const lines: string[] = [];
  for (const row of rows.slice(0, end)) {
    if (row.wrapped && lines.length) lines[lines.length - 1] += row.text;
    else lines.push(row.text);
  }
  return lines
    .slice(-count)
    .map((line) => line.trimEnd())
    .join("\n");
}

type Key = {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  isComposing?: boolean;
  keyCode?: number;
};

/** Whether a key press is part of text composition (an input method), which shortcuts must ignore. */
export const composing = (event: Key): boolean =>
  !!event.isComposing || event.keyCode === 229;

/**
 * Whether a key press opens the terminal's find bar: Cmd+F on macOS and
 * Ctrl+Shift+F elsewhere. Plain Ctrl+F belongs to the program in the terminal.
 */
export function isFindShortcut(event: Key, mac: boolean): boolean {
  if (composing(event) || event.altKey || event.key.toLowerCase() !== "f")
    return false;
  return mac
    ? event.metaKey && !event.ctrlKey && !event.shiftKey
    : event.ctrlKey && event.shiftKey && !event.metaKey;
}

/** The find bar's count, as shown and announced. */
export function matchCountLabel(
  term: string,
  results: { resultIndex: number; resultCount: number } | null,
): string {
  if (!term) return "";
  if (!results || results.resultCount === 0) return "No matches";
  // The search stops counting at its highlight limit.
  const total =
    results.resultCount >= 1000 ? "1000+" : String(results.resultCount);
  return results.resultIndex < 0
    ? `${total} ${results.resultCount === 1 ? "match" : "matches"}`
    : `${results.resultIndex + 1} of ${total}`;
}

/** Whether a WebGL renderer's name means the processor does the drawing, so nothing is gained. */
export const softwareGraphics = (renderer: string): boolean =>
  /swiftshader|llvmpipe|softpipe|software|basic render|virgl|svga3d|remote display|\bwarp\b/i.test(
    renderer,
  );
