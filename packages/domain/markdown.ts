/**
 * A small Markdown reader for model replies. It turns text into a typed tree
 * and never produces HTML: anything it does not recognise, raw HTML included,
 * stays literal text.
 *
 * Model text is untrusted, so every pass is a single forward scan with
 * constant or amortised-constant work per character, no regular expression
 * runs over input of unbounded length, and nesting is capped.
 */

export type MarkdownInline =
  | { type: "text"; text: string }
  | { type: "code"; text: string }
  | { type: "break" }
  | { type: "strong" | "em" | "strike"; children: MarkdownInline[] }
  | { type: "link"; href: string; children: MarkdownInline[] };

export type MarkdownAlert =
  "note" | "tip" | "important" | "warning" | "caution";
export type MarkdownAlign = "left" | "center" | "right" | null;

export interface MarkdownListItem {
  /** `true`/`false` for a task item, `null` for an ordinary one. */
  checked: boolean | null;
  children: MarkdownBlock[];
}

export type MarkdownBlock =
  | {
      type: "heading";
      level: 1 | 2 | 3 | 4 | 5 | 6;
      children: MarkdownInline[];
    }
  | { type: "paragraph"; children: MarkdownInline[] }
  | { type: "code"; language: string; text: string; closed: boolean }
  | {
      type: "list";
      ordered: boolean;
      start: number;
      items: MarkdownListItem[];
    }
  | { type: "quote"; alert: MarkdownAlert | null; children: MarkdownBlock[] }
  | {
      type: "table";
      align: MarkdownAlign[];
      head: MarkdownInline[][];
      rows: MarkdownInline[][][];
    }
  | { type: "rule" };

/** Quotes and lists nested deeper than this are kept as paragraph text. */
export const MARKDOWN_MAX_BLOCK_DEPTH = 10;
/** Emphasis and links nested deeper than this are kept as literal text. */
export const MARKDOWN_MAX_INLINE_DEPTH = 8;
const MAX_URL = 2048;
const MAX_COLUMNS = 64;
const ALERTS: readonly MarkdownAlert[] = [
  "note",
  "tip",
  "important",
  "warning",
  "caution",
];

export function parseMarkdown(text: string): MarkdownBlock[] {
  return parseBlocks(text.replace(/\r\n?/g, "\n").split("\n"), 0);
}

// ---------------------------------------------------------------- blocks ---

function indentOf(line: string) {
  let i = 0;
  while (i < line.length && line.charCodeAt(i) === 32) i++;
  return i;
}

function isBlank(line: string) {
  for (let i = 0; i < line.length; i++) {
    const c = line.charCodeAt(i);
    if (c !== 32 && c !== 9) return false;
  }
  return true;
}

interface Fence {
  char: string;
  size: number;
  indent: number;
  info: string;
}

function fenceOpen(line: string): Fence | null {
  const indent = indentOf(line);
  if (indent > 3) return null;
  const char = line[indent];
  if (char !== "`" && char !== "~") return null;
  let end = indent;
  while (end < line.length && line[end] === char) end++;
  const size = end - indent;
  if (size < 3) return null;
  const info = line.slice(end).trim();
  if (char === "`" && info.includes("`")) return null;
  return { char, size, indent, info };
}

function fenceCloses(line: string, fence: Fence) {
  const indent = indentOf(line);
  if (indent > 3) return false;
  let end = indent;
  while (end < line.length && line[end] === fence.char) end++;
  return end - indent >= fence.size && isBlank(line.slice(end));
}

/** The first word of a fence's info string, kept only if it looks like a language name. */
function languageOf(info: string) {
  let end = 0;
  while (end < info.length && end < 32 && /[A-Za-z0-9_+#.-]/.test(info[end]))
    end++;
  const next = info[end];
  return end > 0 && (next === undefined || next === " " || next === "\t")
    ? info.slice(0, end).toLowerCase()
    : "";
}

function headingOf(line: string): { level: number; text: string } | null {
  const indent = indentOf(line);
  if (indent > 3) return null;
  let end = indent;
  while (end < line.length && line[end] === "#") end++;
  const level = end - indent;
  if (level < 1 || level > 6) return null;
  if (end < line.length && line[end] !== " " && line[end] !== "\t") return null;
  let text = line.slice(end).trim();
  // A closing run of "#" is decoration when a space comes before it.
  let tail = text.length;
  while (tail > 0 && text[tail - 1] === "#") tail--;
  if (tail === 0) text = "";
  else if (tail < text.length && text[tail - 1] === " ")
    text = text.slice(0, tail).trim();
  return { level, text };
}

function isRule(line: string) {
  const indent = indentOf(line);
  if (indent > 3) return false;
  const char = line[indent];
  if (char !== "-" && char !== "*" && char !== "_") return false;
  let count = 0;
  for (let i = indent; i < line.length; i++) {
    const c = line[i];
    if (c === char) count++;
    else if (c !== " " && c !== "\t") return false;
  }
  return count >= 3;
}

function isQuote(line: string) {
  const indent = indentOf(line);
  return indent <= 3 && line[indent] === ">";
}

interface Marker {
  ordered: boolean;
  /** Spaces before the marker. */
  indent: number;
  /** The column the item's text starts at. */
  content: number;
  start: number;
  empty: boolean;
}

function markerOf(line: string): Marker | null {
  const indent = indentOf(line);
  let end = indent;
  let ordered = false;
  let start = 1;
  const char = line[indent];
  if (char === "-" || char === "*" || char === "+") end = indent + 1;
  else {
    while (end < line.length && end - indent < 9 && isDigit(line[end])) end++;
    if (end === indent || (line[end] !== "." && line[end] !== ")")) return null;
    start = Number(line.slice(indent, end));
    ordered = true;
    end++;
  }
  if (end < line.length && line[end] !== " " && line[end] !== "\t") return null;
  const empty = isBlank(line.slice(end));
  return { ordered, indent, content: end + 1, start, empty };
}

function isDigit(c: string | undefined) {
  return c !== undefined && c >= "0" && c <= "9";
}

/** Splits a table line into cells on unescaped pipes. */
function cellsOf(line: string): string[] {
  const text = line.trim();
  const cells: string[] = [];
  let cell = "";
  let i = text[0] === "|" ? 1 : 0;
  for (; i < text.length; i++) {
    const c = text[i];
    if (c === "\\" && text[i + 1] === "|") {
      cell += "|";
      i++;
    } else if (c === "|") {
      cells.push(cell.trim());
      cell = "";
    } else cell += c;
  }
  if (cell.trim() || text[text.length - 1] !== "|") cells.push(cell.trim());
  return cells;
}

function delimiterOf(line: string): MarkdownAlign[] | null {
  if (!line.includes("-") || line.length > MAX_COLUMNS * 64) return null;
  const cells = cellsOf(line);
  if (!cells.length || cells.length > MAX_COLUMNS) return null;
  const align: MarkdownAlign[] = [];
  for (const cell of cells) {
    const left = cell[0] === ":";
    const right = cell.length > 1 && cell[cell.length - 1] === ":";
    const from = left ? 1 : 0;
    const to = right ? cell.length - 1 : cell.length;
    if (to <= from) return null;
    for (let i = from; i < to; i++) if (cell[i] !== "-") return null;
    align.push(
      left && right ? "center" : right ? "right" : left ? "left" : null,
    );
  }
  return align;
}

function tableAt(lines: string[], i: number): MarkdownAlign[] | null {
  if (i + 1 >= lines.length || !lines[i].includes("|")) return null;
  if (!lines[i + 1].includes("|") && !lines[i].trim().startsWith("|"))
    return null;
  const align = delimiterOf(lines[i + 1]);
  if (!align) return null;
  // Counting pipes first keeps a line of thousands of pipes from being split.
  let pipes = 0;
  for (let c = 0; c < lines[i].length && pipes <= MAX_COLUMNS + 1; c++)
    if (lines[i][c] === "|") pipes++;
  if (pipes > MAX_COLUMNS + 1) return null;
  return cellsOf(lines[i]).length === align.length ? align : null;
}

/** Whether a line ends the paragraph before it. */
function interruptsParagraph(lines: string[], i: number) {
  const line = lines[i];
  if (fenceOpen(line) || headingOf(line) || isRule(line) || isQuote(line))
    return true;
  const marker = markerOf(line);
  if (marker && !marker.empty && marker.indent <= 3)
    return !marker.ordered || marker.start === 1;
  return !!tableAt(lines, i);
}

function paragraph(lines: string[]): MarkdownBlock {
  return {
    type: "paragraph",
    children: parseMarkdownInline(lines.map((l) => l.trim()).join("\n")),
  };
}

function parseBlocks(lines: string[], depth: number): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (isBlank(line)) {
      i++;
      continue;
    }
    const fence = fenceOpen(line);
    if (fence) {
      const body: string[] = [];
      let closed = false;
      for (i++; i < lines.length; i++) {
        if (fenceCloses(lines[i], fence)) {
          closed = true;
          i++;
          break;
        }
        const strip = Math.min(indentOf(lines[i]), fence.indent);
        body.push(strip ? lines[i].slice(strip) : lines[i]);
      }
      blocks.push({
        type: "code",
        language: languageOf(fence.info),
        text: body.join("\n"),
        closed,
      });
      continue;
    }
    const heading = headingOf(line);
    if (heading) {
      blocks.push({
        type: "heading",
        level: heading.level as 1 | 2 | 3 | 4 | 5 | 6,
        children: parseMarkdownInline(heading.text),
      });
      i++;
      continue;
    }
    if (isRule(line)) {
      blocks.push({ type: "rule" });
      i++;
      continue;
    }
    if (isQuote(line) && depth < MARKDOWN_MAX_BLOCK_DEPTH) {
      const inner: string[] = [];
      for (; i < lines.length && isQuote(lines[i]); i++) {
        const at = indentOf(lines[i]) + 1;
        inner.push(lines[i].slice(lines[i][at] === " " ? at + 1 : at));
      }
      let alert: MarkdownAlert | null = null;
      const first = inner[0].trim().toLowerCase();
      if (first.startsWith("[!") && first.endsWith("]") && first.length < 16) {
        const name = first.slice(2, -1) as MarkdownAlert;
        if (ALERTS.includes(name)) {
          alert = name;
          inner.shift();
        }
      }
      blocks.push({
        type: "quote",
        alert,
        children: parseBlocks(inner, depth + 1),
      });
      continue;
    }
    const marker = markerOf(line);
    if (marker && marker.indent <= 3 && depth < MARKDOWN_MAX_BLOCK_DEPTH) {
      const list = readList(lines, i, marker, depth);
      blocks.push(list.block);
      i = list.next;
      continue;
    }
    const align = tableAt(lines, i);
    if (align) {
      const head = cellsOf(line).map((c) => parseMarkdownInline(c));
      const rows: MarkdownInline[][][] = [];
      for (i += 2; i < lines.length; i++) {
        if (isBlank(lines[i]) || !lines[i].includes("|")) break;
        const cells = cellsOf(lines[i]).slice(0, align.length);
        while (cells.length < align.length) cells.push("");
        rows.push(cells.map((c) => parseMarkdownInline(c)));
      }
      blocks.push({ type: "table", align, head, rows });
      continue;
    }
    const start = i;
    for (i++; i < lines.length; i++)
      if (isBlank(lines[i]) || interruptsParagraph(lines, i)) break;
    blocks.push(paragraph(lines.slice(start, i)));
  }
  return blocks;
}

function readList(
  lines: string[],
  from: number,
  first: Marker,
  depth: number,
): { block: MarkdownBlock; next: number } {
  const items: MarkdownListItem[] = [];
  let i = from;
  let marker: Marker | null = first;
  while (marker) {
    // Text indented two past the marker belongs to the item, so the common
    // two-space nesting under "1." works as well as the strict three.
    const belongs = Math.min(marker.content, marker.indent + 2);
    const body: string[] = [lines[i].slice(marker.content)];
    let lazy = !marker.empty;
    i++;
    while (i < lines.length) {
      const line = lines[i];
      if (isBlank(line)) {
        let after = i + 1;
        while (after < lines.length && isBlank(lines[after])) after++;
        if (after >= lines.length || indentOf(lines[after]) < belongs) break;
        for (; i < after; i++) body.push("");
        lazy = false;
        continue;
      }
      const indent = indentOf(line);
      if (indent >= belongs) {
        body.push(line.slice(Math.min(indent, marker.content)));
        lazy = true;
      } else if (lazy && !markerOf(line) && !interruptsParagraph(lines, i))
        body.push(line.slice(indent));
      else break;
      i++;
    }
    let checked: boolean | null = null;
    const head = body[0];
    if (
      head[0] === "[" &&
      head[2] === "]" &&
      (head.length === 3 || head[3] === " ") &&
      (head[1] === " " || head[1] === "x" || head[1] === "X")
    ) {
      checked = head[1] !== " ";
      body[0] = head.slice(4);
    }
    items.push({ checked, children: parseBlocks(body, depth + 1) });
    // Blank lines between items do not end the list.
    let next = i;
    while (next < lines.length && isBlank(lines[next])) next++;
    const sibling: Marker | null =
      next < lines.length && !isRule(lines[next])
        ? markerOf(lines[next])
        : null;
    if (
      sibling &&
      sibling.ordered === first.ordered &&
      sibling.indent < belongs &&
      sibling.indent <= 3
    ) {
      marker = sibling;
      i = next;
    } else marker = null;
  }
  return {
    block: {
      type: "list",
      ordered: first.ordered,
      start: first.ordered ? first.start : 1,
      items,
    },
    next: i,
  };
}

// ---------------------------------------------------------------- inline ---

const ESCAPABLE = "*_`[]()#!|~<>{}+-.";
const PUNCTUATION = "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~";
const URL_TRAILING = ".,;:!?'\"*_~";

function isSpace(c: string | undefined) {
  return c === undefined || c === " " || c === "\n" || c === "\t";
}

function isPunctuation(c: string | undefined) {
  return c !== undefined && PUNCTUATION.includes(c);
}

function isWordChar(c: string | undefined) {
  return (
    c !== undefined &&
    ((c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || isDigit(c))
  );
}

/** Reads a link address that starts just after "(" and returns it with the index after ")". */
function destinationAt(text: string, from: number) {
  let depth = 0;
  const limit = Math.min(text.length, from + MAX_URL);
  for (let i = from; i < limit; i++) {
    const c = text[i];
    if (c === ")") {
      if (depth === 0)
        return i > from ? { href: text.slice(from, i), end: i + 1 } : null;
      depth--;
    } else if (c === "(") {
      if (++depth > 1) return null;
    } else if (c === " " || c === "\n" || c === "\t" || c === "<" || c === ">")
      return null;
  }
  return null;
}

/** The end of a bare http(s) address that starts at `from`, or -1. */
function bareUrlEnd(text: string, from: number) {
  const scheme = text.startsWith("https://", from)
    ? 8
    : text.startsWith("http://", from)
      ? 7
      : 0;
  if (!scheme) return -1;
  const limit = Math.min(text.length, from + MAX_URL);
  let end = from + scheme;
  let opened = 0;
  while (end < limit) {
    const c = text[end];
    if (isSpace(c) || c === "<" || c === ">" || c === "`" || c === "|") break;
    if (c === "(") opened++;
    end++;
  }
  // Sentence punctuation after an address is not part of it.
  while (end > from + scheme) {
    const c = text[end - 1];
    if (URL_TRAILING.includes(c)) end--;
    else if (c === ")" && opened === 0) end--;
    else break;
  }
  return end > from + scheme ? end : -1;
}

interface Opener {
  kind: "*" | "_" | "~";
  /** Index of the placeholder text node that still holds the unused markers. */
  node: number;
  count: number;
}

export function parseMarkdownInline(text: string): MarkdownInline[] {
  const nodes: MarkdownInline[] = [];
  // Depth of the tree under each top-level node, so nesting can be capped.
  const depths: number[] = [];
  const openers: Opener[] = [];
  const open = { "*": 0, _: 0, "~": 0 };
  const brackets: number[] = [];
  let pending = "";

  const flush = () => {
    if (!pending) return;
    nodes.push({ type: "text", text: pending });
    depths.push(0);
    pending = "";
  };
  const push = (node: MarkdownInline, depth = 0) => {
    flush();
    nodes.push(node);
    depths.push(depth);
  };
  /** Replaces everything after node `from` with one node that holds it. */
  const wrap = (
    from: number,
    make: (c: MarkdownInline[]) => MarkdownInline,
  ) => {
    let depth = 0;
    for (let d = from + 1; d < depths.length; d++)
      if (depths[d] > depth) depth = depths[d];
    if (depth + 1 > MARKDOWN_MAX_INLINE_DEPTH) {
      // Anything opened earlier would hold this content too and fail the same
      // way, so it all stays literal; that also keeps the scan linear.
      openers.length = 0;
      open["*"] = open._ = open["~"] = 0;
      brackets.length = 0;
      return false;
    }
    const children = nodes.splice(from + 1);
    depths.length = from + 1;
    nodes.push(make(mergeText(children)));
    depths.push(depth + 1);
    return true;
  };

  // Where each run of backticks is, by length, so a code span finds its
  // closing run without rescanning the text.
  const runs = new Map<number, number[]>();
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== "`") continue;
    const start = i;
    while (i < text.length && text[i] === "`") i++;
    const list = runs.get(i - start);
    if (list) list.push(start);
    else runs.set(i - start, [start]);
  }
  const cursor = new Map<number, number>();

  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (
      c === "\\" &&
      i + 1 < text.length &&
      ESCAPABLE.includes(text[i + 1]) &&
      // "dir\*.txt" is a Windows path, not an escaped star.
      !(
        text[i + 1] === "*" &&
        isWordChar(text[i - 1]) &&
        (text[i + 2] === "." || isWordChar(text[i + 2]))
      )
    ) {
      pending += text[i + 1];
      i += 2;
      continue;
    }
    if (c === "\n") {
      // A trailing backslash or spaces are the other ways to write a break.
      let keep = pending.length;
      while (
        keep > 0 &&
        (pending[keep - 1] === " " || pending[keep - 1] === "\t")
      )
        keep--;
      if (pending[keep - 1] === "\\") keep--;
      if (keep < pending.length) pending = pending.slice(0, keep);
      push({ type: "break" });
      i++;
      continue;
    }
    if (c === "`") {
      let end = i;
      while (end < text.length && text[end] === "`") end++;
      const size = end - i;
      const list = runs.get(size)!;
      let at = cursor.get(size) ?? 0;
      while (at < list.length && list[at] < end) at++;
      cursor.set(size, at);
      if (at < list.length) {
        let code = text.slice(end, list[at]).replace(/\n/g, " ");
        if (
          code.length > 1 &&
          code[0] === " " &&
          code[code.length - 1] === " " &&
          code.trim()
        )
          code = code.slice(1, -1);
        push({ type: "code", text: code });
        i = list[at] + size;
      } else {
        pending += text.slice(i, end);
        i = end;
      }
      continue;
    }
    if (c === "[" || (c === "!" && text[i + 1] === "[")) {
      flush();
      brackets.push(nodes.length);
      // An image is shown as a link to it, so "!" is kept only if no link forms.
      nodes.push({ type: "text", text: c === "!" ? "![" : "[" });
      depths.push(0);
      i += c === "!" ? 2 : 1;
      continue;
    }
    if (c === "]" && brackets.length) {
      const destination =
        text[i + 1] === "(" ? destinationAt(text, i + 2) : null;
      const from = brackets.pop()!;
      if (destination) {
        flush();
        const made = wrap(from, (children) => ({
          type: "link",
          href: destination.href,
          children,
        }));
        if (made) {
          // The link replaces its "[" placeholder and whatever was open inside it.
          nodes.splice(from, 1);
          depths.splice(from, 1);
          while (openers.length && openers[openers.length - 1].node > from)
            open[openers.pop()!.kind]--;
          // Links do not nest, so earlier "[" stay literal.
          brackets.length = 0;
          i = destination.end;
          continue;
        }
      }
      pending += "]";
      i++;
      continue;
    }
    if (c === "<") {
      const end = bareUrlEnd(text, i + 1);
      if (end > 0 && text[end] === ">") {
        const href = text.slice(i + 1, end);
        push(
          { type: "link", href, children: [{ type: "text", text: href }] },
          1,
        );
        i = end + 1;
        continue;
      }
    }
    if (c === "h" && !isWordChar(text[i - 1])) {
      const end = bareUrlEnd(text, i);
      if (end > 0) {
        const href = text.slice(i, end);
        push(
          { type: "link", href, children: [{ type: "text", text: href }] },
          1,
        );
        i = end;
        continue;
      }
    }
    if (c === "*" || c === "_" || c === "~") {
      let end = i;
      while (end < text.length && text[end] === c) end++;
      let count = end - i;
      const before = i > 0 ? text[i - 1] : undefined;
      const after = text[end];
      const left =
        !isSpace(after) &&
        (!isPunctuation(after) || isSpace(before) || isPunctuation(before));
      const right =
        !isSpace(before) &&
        (!isPunctuation(before) || isSpace(after) || isPunctuation(after));
      let canOpen = left;
      let canClose = right;
      const path = (x: string | undefined) => x === "/" || x === "\\";
      if (c === "_") {
        // Underscores inside a word or a file name are part of it:
        // snake_case, __init__.py, dir/_private/.
        canOpen =
          left &&
          (!right || isPunctuation(before)) &&
          !path(before) &&
          before !== ".";
        canClose =
          right &&
          (!left || isPunctuation(after)) &&
          !path(after) &&
          !(after === "." && isWordChar(text[end + 1]));
      } else if (c === "*") {
        // Stars next to a path separator or before an extension are globs.
        if (path(before) || path(after)) canOpen = canClose = false;
        else if (after === ".") canOpen = false;
      } else if (count !== 2) canOpen = canClose = false;
      while (canClose && count > 0 && open[c] > 0) {
        let top = openers[openers.length - 1];
        while (top.kind !== c) {
          open[openers.pop()!.kind]--;
          top = openers[openers.length - 1];
        }
        const use = c === "~" || (count >= 2 && top.count >= 2) ? 2 : 1;
        flush();
        const type = c === "~" ? "strike" : use === 2 ? "strong" : "em";
        const made = wrap(top.node, (children) => ({ type, children }));
        if (!made) break;
        while (brackets.length && brackets[brackets.length - 1] > top.node)
          brackets.pop();
        count -= use;
        top.count -= use;
        const holder = nodes[top.node] as { type: "text"; text: string };
        holder.text = holder.text.slice(0, top.count);
        if (top.count === 0) {
          openers.pop();
          open[c]--;
        }
      }
      if (count > 0) {
        if (canOpen) {
          flush();
          openers.push({ kind: c, node: nodes.length, count });
          open[c]++;
          nodes.push({ type: "text", text: c.repeat(count) });
          depths.push(0);
        } else pending += c.repeat(count);
      }
      i = end;
      continue;
    }
    // Plain text: take the whole stretch up to the next character that matters.
    let end = i + 1;
    while (end < text.length && !"\\\n`[]!<h*_~".includes(text[end])) end++;
    pending += text.slice(i, end);
    i = end;
  }
  flush();
  return mergeText(nodes);
}

/** Joins neighbouring text nodes and drops the empty ones left by used markers. */
function mergeText(nodes: MarkdownInline[]): MarkdownInline[] {
  const out: MarkdownInline[] = [];
  for (const node of nodes) {
    const last = out[out.length - 1];
    if (node.type === "text") {
      if (!node.text) continue;
      if (last?.type === "text") {
        out[out.length - 1] = { type: "text", text: last.text + node.text };
        continue;
      }
    }
    out.push(node);
  }
  return out;
}

// --------------------------------------------------------------- helpers ---

/** The readable text of inline nodes, without markers. */
export function markdownInlineText(nodes: MarkdownInline[]): string {
  let out = "";
  // An explicit stack, so text extraction cannot overflow on any tree.
  const stack: MarkdownInline[] = [...nodes].reverse();
  while (stack.length) {
    const node = stack.pop()!;
    if (node.type === "text" || node.type === "code") out += node.text;
    else if (node.type === "break") out += "\n";
    else
      for (let i = node.children.length - 1; i >= 0; i--)
        stack.push(node.children[i]);
  }
  return out;
}

/**
 * The address to hand to the owner-confirmed "open-external" command, or null
 * when a link is not a plain http or https address and so is shown as text.
 */
export function externalUrl(href: string): string | null {
  if (href.length > MAX_URL || !/^https?:\/\//i.test(href)) return null;
  try {
    const url = new URL(href);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

/** A whole turn this short is quoted when nothing in it is selected. */
export const QUOTE_WHOLE_TURN_LIMIT = 1200;

/** Adds `text` to a draft as a block quote, ready for the reply under it. */
export function quoteIntoDraft(draft: string, text: string): string {
  const body = text.replace(/\r\n?/g, "\n").trim();
  if (!body) return draft;
  const quoted = body
    .split("\n")
    .map((line) => (line ? `> ${line}` : ">"))
    .join("\n");
  const before = draft.trimEnd();
  return `${before ? `${before}\n\n` : ""}${quoted}\n\n`;
}

/**
 * What the Quote control quotes: the selection made inside the turn, else the
 * whole turn when it is short. Null means the owner has to select a part.
 */
export function quoteSource(selection: string, turn: string): string | null {
  if (selection.trim()) return selection;
  return turn.trim() && turn.length <= QUOTE_WHOLE_TURN_LIMIT ? turn : null;
}
