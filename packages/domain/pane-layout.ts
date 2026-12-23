import { z } from "zod";

/**
 * How a project's terminals and changes are laid out: panes that each hold
 * tabs, in splits that nest. Everything here is pure, and every operation
 * returns a layout that `validLayout` accepts, so the page only draws it.
 */
export type PaneTabId = string;
export type PaneDirection = "row" | "column";
export type PaneEdge = "left" | "right" | "top" | "bottom";

export interface PaneGroup {
  type: "group";
  id: string;
  tabs: PaneTabId[];
  /** The tab on screen; null in an empty pane. */
  active: PaneTabId | null;
}
export interface PaneSplit {
  type: "split";
  /** `row` puts the two beside each other, `column` one above the other. */
  direction: PaneDirection;
  /** The first one's share. */
  ratio: number;
  first: PaneNode;
  second: PaneNode;
}
export type PaneNode = PaneGroup | PaneSplit;
export interface PaneLayout {
  root: PaneNode;
  /** The pane that the next tab opens in. */
  focused: string;
  /** The panes take the whole page. */
  filled: boolean;
}

/** More could not be read, and a window holds few graphics contexts. */
export const maxPanes = 6;
export const maxPaneTabs = 60;
export const minPaneRatio = 0.15;

export const terminalTab = (id: string): PaneTabId => `terminal:${id}`;
/** The changes in a tool's copy, or in the project's folder without one. */
export const changesTab = (copyId: string | null): PaneTabId =>
  `changes:${copyId ?? "project"}`;
export function parsePaneTab(
  tab: PaneTabId,
):
  | { kind: "terminal"; id: string }
  | { kind: "changes"; copyId: string | null }
  | null {
  const at = tab.indexOf(":"),
    kind = tab.slice(0, at),
    id = tab.slice(at + 1);
  if (!id) return null;
  if (kind === "terminal") return { kind, id };
  if (kind === "changes") return { kind, copyId: id === "project" ? null : id };
  return null;
}

const group = (id: string, tabs: PaneTabId[] = []): PaneGroup => ({
  type: "group",
  id,
  tabs,
  active: tabs[0] ?? null,
});
export const emptyLayout = (): PaneLayout => ({
  root: group("pane-1"),
  focused: "pane-1",
  filled: false,
});

/** The panes from left to right and top to bottom. */
export function paneGroups(node: PaneNode): PaneGroup[] {
  return node.type === "group"
    ? [node]
    : [...paneGroups(node.first), ...paneGroups(node.second)];
}
export const paneOf = (
  layout: PaneLayout,
  tab: PaneTabId,
): PaneGroup | undefined =>
  paneGroups(layout.root).find((pane) => pane.tabs.includes(tab));
export const focusedPane = (layout: PaneLayout): PaneGroup => {
  const panes = paneGroups(layout.root);
  return panes.find((pane) => pane.id === layout.focused) ?? panes[0];
};
export const layoutTabs = (layout: PaneLayout): PaneTabId[] =>
  paneGroups(layout.root).flatMap((pane) => pane.tabs);

/** Replaces one pane; null takes it away, and its neighbour gets the room. */
function replace(
  node: PaneNode,
  id: string,
  next: (pane: PaneGroup) => PaneNode | null,
): PaneNode | null {
  if (node.type === "group") return node.id === id ? next(node) : node;
  const first = replace(node.first, id, next),
    second = replace(node.second, id, next);
  if (!first) return second;
  if (!second) return first;
  return first === node.first && second === node.second
    ? node
    : { ...node, first, second };
}
function change(
  layout: PaneLayout,
  id: string,
  next: (pane: PaneGroup) => PaneNode | null,
  focused = layout.focused,
): PaneLayout {
  const root = replace(layout.root, id, next) ?? group(id),
    panes = paneGroups(root);
  return {
    ...layout,
    root,
    focused: panes.some((pane) => pane.id === focused) ? focused : panes[0].id,
  };
}
const without = (pane: PaneGroup, tab: PaneTabId): PaneGroup => {
  const at = pane.tabs.indexOf(tab);
  if (at < 0) return pane;
  const tabs = pane.tabs.filter((other) => other !== tab);
  return {
    ...pane,
    tabs,
    // The next one takes its place, or the last.
    active:
      pane.active === tab
        ? (tabs[Math.min(at, tabs.length - 1)] ?? null)
        : pane.active,
  };
};
const withTab = (pane: PaneGroup, tab: PaneTabId, at?: number): PaneGroup => {
  const tabs = [...pane.tabs];
  const after = pane.active ? tabs.indexOf(pane.active) + 1 : tabs.length;
  tabs.splice(at ?? after, 0, tab);
  return { ...pane, tabs, active: tab };
};
/** The lowest free name, so that a layout saved twice reads the same. */
function freshPane(layout: PaneLayout): string {
  const used = new Set(paneGroups(layout.root).map((pane) => pane.id));
  let number = 1;
  while (used.has(`pane-${number}`)) number++;
  return `pane-${number}`;
}

export function focusPane(layout: PaneLayout, id: string): PaneLayout {
  return layout.focused === id ||
    !paneGroups(layout.root).some((pane) => pane.id === id)
    ? layout
    : { ...layout, focused: id };
}
/** Shows a tab where it is, or opens it in a pane, the focused one by default. */
export function openTab(
  layout: PaneLayout,
  tab: PaneTabId,
  pane = focusedPane(layout).id,
): PaneLayout {
  const there = paneOf(layout, tab);
  if (there)
    return change(
      layout,
      there.id,
      (found) => ({ ...found, active: tab }),
      there.id,
    );
  if (layoutTabs(layout).length >= maxPaneTabs) return layout;
  return change(layout, pane, (found) => withTab(found, tab), pane);
}
/** Closes a tab. A pane left empty goes, unless it is the only one. */
export function closeTab(layout: PaneLayout, tab: PaneTabId): PaneLayout {
  const pane = paneOf(layout, tab);
  if (!pane) return layout;
  const rest = without(pane, tab);
  return change(layout, pane.id, () => (rest.tabs.length ? rest : null));
}
/** Puts a tab in another pane, or in another place in its own. */
export function moveTab(
  layout: PaneLayout,
  tab: PaneTabId,
  pane: string,
  /** Counted before the tab leaves its place. */
  at?: number,
): PaneLayout {
  const from = paneOf(layout, tab),
    to = paneGroups(layout.root).find((other) => other.id === pane);
  if (!from || !to) return layout;
  if (from.id === to.id) {
    const old = from.tabs.indexOf(tab),
      tabs = from.tabs.filter((other) => other !== tab),
      place = at ?? tabs.length;
    tabs.splice(place > old ? place - 1 : place, 0, tab);
    return change(
      layout,
      pane,
      (found) => ({ ...found, tabs, active: tab }),
      pane,
    );
  }
  return change(
    closeTab(layout, tab),
    pane,
    (found) => withTab(found, tab, at),
    pane,
  );
}
/**
 * Splits a pane. The tab, if any, goes to the new side; without one the new
 * side is empty and waits for something to show.
 */
export function splitPane(
  layout: PaneLayout,
  pane: string,
  edge: PaneEdge,
  tab: PaneTabId | null = null,
): PaneLayout {
  const target = paneGroups(layout.root).find((other) => other.id === pane);
  if (!target) return layout;
  const from = tab ? paneOf(layout, tab) : undefined;
  // Its only tab cannot leave a pane to be beside it.
  if (from?.id === pane && from.tabs.length < 2) return layout;
  const emptied = from && from.tabs.length < 2 ? 1 : 0;
  if (paneGroups(layout.root).length - emptied >= maxPanes) return layout;
  if (tab && !from && layoutTabs(layout).length >= maxPaneTabs) return layout;
  const id = freshPane(layout),
    fresh = group(id, tab ? [tab] : []),
    base = tab ? closeTab(layout, tab) : layout;
  return change(
    base,
    pane,
    (found) => ({
      type: "split",
      direction: edge === "left" || edge === "right" ? "row" : "column",
      ratio: 0.5,
      ...(edge === "left" || edge === "top"
        ? { first: fresh, second: found }
        : { first: found, second: fresh }),
    }),
    id,
  );
}
/**
 * Shows a tab beside a pane, so that both are on screen: in the next pane if
 * there is one, else in a new one to its right.
 */
export function openBeside(
  layout: PaneLayout,
  tab: PaneTabId,
  pane: string,
): PaneLayout {
  if (paneOf(layout, tab)) return openTab(layout, tab);
  const panes = paneGroups(layout.root),
    at = panes.findIndex((other) => other.id === pane);
  return panes.length > 1
    ? openTab(layout, tab, panes[(at + 1) % panes.length].id)
    : splitPane(layout, panes[0].id, "right", tab);
}
/** Closes a pane; its tabs go to the one before it. */
export function closePane(layout: PaneLayout, pane: string): PaneLayout {
  const panes = paneGroups(layout.root),
    at = panes.findIndex((other) => other.id === pane);
  if (at < 0 || panes.length < 2) return layout;
  const heir = panes[at === 0 ? 1 : at - 1],
    { tabs } = panes[at];
  return change(
    change(layout, pane, () => null, heir.id),
    heir.id,
    (found) => ({
      ...found,
      tabs: [...found.tabs, ...tabs],
      active: found.active ?? tabs[0] ?? null,
    }),
  );
}

const clampRatio = (ratio: number) =>
  Number.isFinite(ratio)
    ? Math.min(1 - minPaneRatio, Math.max(minPaneRatio, ratio))
    : 0.5;
/** Moves the line of the split at a path such as `first.second`; the root is "". */
export function setRatio(
  layout: PaneLayout,
  path: string,
  ratio: number,
): PaneLayout {
  const steps = path ? path.split(".") : [];
  const at = (node: PaneNode, step: number): PaneNode => {
    if (node.type === "group") return node;
    if (step === steps.length) return { ...node, ratio: clampRatio(ratio) };
    const side = steps[step];
    return side === "first" || side === "second"
      ? { ...node, [side]: at(node[side], step + 1) }
      : node;
  };
  return { ...layout, root: at(layout.root, 0) };
}
/** The tab after (1) or before (-1) the one on screen in the focused pane. */
export function stepTab(layout: PaneLayout, by: 1 | -1): PaneLayout {
  const pane = focusedPane(layout);
  if (!pane.active || pane.tabs.length < 2) return layout;
  const at = pane.tabs.indexOf(pane.active) + by + pane.tabs.length;
  return openTab(layout, pane.tabs[at % pane.tabs.length]);
}
export function stepPane(layout: PaneLayout): PaneLayout {
  const panes = paneGroups(layout.root),
    at = panes.findIndex((pane) => pane.id === layout.focused);
  return focusPane(layout, panes[(at + 1) % panes.length].id);
}

/**
 * Brings a layout in line with what there is: tabs for things that are gone
 * close, and a terminal without a tab gets one behind the tab on screen.
 */
export function followTabs(
  layout: PaneLayout,
  exists: (tab: PaneTabId) => boolean,
  terminals: PaneTabId[],
): PaneLayout {
  let next = layout;
  for (const tab of layoutTabs(layout))
    if (!exists(tab)) next = closeTab(next, tab);
  const known = new Set(layoutTabs(next));
  for (const tab of terminals)
    if (!known.has(tab) && layoutTabs(next).length < maxPaneTabs)
      next = change(next, focusedPane(next).id, (pane) => ({
        ...pane,
        tabs: [...pane.tabs, tab],
        active: pane.active ?? tab,
      }));
  return next;
}

/** Where something is drawn, in shares of the whole area. */
export interface PaneBox {
  left: number;
  top: number;
  width: number;
  height: number;
}
export interface PaneLine {
  path: string;
  direction: PaneDirection;
  ratio: number;
  /** The split it divides. */
  box: PaneBox;
}
/**
 * Every pane's place, and the lines between them. The page draws the panes
 * from this as one flat list, so a terminal keeps running on screen when the
 * splits around it change.
 */
export function placePanes(root: PaneNode): {
  boxes: Map<string, PaneBox>;
  lines: PaneLine[];
} {
  const boxes = new Map<string, PaneBox>(),
    lines: PaneLine[] = [];
  const place = (node: PaneNode, box: PaneBox, path: string): void => {
    if (node.type === "group") return void boxes.set(node.id, box);
    const { direction, ratio } = node,
      row = direction === "row",
      join = (side: string) => (path ? `${path}.${side}` : side);
    lines.push({ path, direction, ratio, box });
    place(
      node.first,
      row
        ? { ...box, width: box.width * ratio }
        : { ...box, height: box.height * ratio },
      join("first"),
    );
    place(
      node.second,
      row
        ? {
            ...box,
            left: box.left + box.width * ratio,
            width: box.width * (1 - ratio),
          }
        : {
            ...box,
            top: box.top + box.height * ratio,
            height: box.height * (1 - ratio),
          },
      join("second"),
    );
  };
  place(root, { left: 0, top: 0, width: 1, height: 1 }, "");
  return { boxes, lines };
}

const paneId = z.string().regex(/^pane-[1-9][0-9]?$/),
  tabId = z
    .string()
    .max(240)
    .refine((tab) => !!parsePaneTab(tab));
const groupSchema = z.strictObject({
  type: z.literal("group"),
  id: paneId,
  tabs: z.array(tabId).max(maxPaneTabs),
  active: tabId.nullable(),
});
const splitSchema: z.ZodType<PaneSplit> = z.lazy(() =>
  z.strictObject({
    type: z.literal("split"),
    direction: z.enum(["row", "column"]),
    ratio: z
      .number()
      .min(minPaneRatio)
      .max(1 - minPaneRatio),
    first: nodeSchema,
    second: nodeSchema,
  }),
);
const nodeSchema: z.ZodType<PaneNode> = z.lazy(() =>
  z.union([groupSchema, splitSchema]),
);
/** Splits nest at most this deep with the panes there may be. */
function depth(value: unknown, left = maxPanes): boolean {
  if (!value || typeof value !== "object") return true;
  const { first, second } = value as { first?: unknown; second?: unknown };
  return left > 0
    ? depth(first, left - 1) && depth(second, left - 1)
    : first === undefined && second === undefined;
}
export const paneLayoutSchema = z
  // Checked first, so that a deep value is refused and not walked.
  .custom<unknown>((value) => depth((value as { root?: unknown } | null)?.root))
  .pipe(
    z.strictObject({
      root: nodeSchema,
      focused: paneId,
      filled: z.boolean(),
    }),
  )
  .refine((layout) => {
    const panes = paneGroups(layout.root),
      tabs = layoutTabs(layout),
      ids = panes.map((pane) => pane.id);
    return (
      panes.length <= maxPanes &&
      tabs.length <= maxPaneTabs &&
      new Set(ids).size === ids.length &&
      new Set(tabs).size === tabs.length &&
      ids.includes(layout.focused) &&
      panes.every((pane) =>
        pane.tabs.length
          ? pane.active !== null && pane.tabs.includes(pane.active)
          : pane.active === null,
      )
    );
  }, "This is not a layout of panes.");
/** A saved layout, or an empty one when it cannot be used. */
export function validLayout(value: unknown): PaneLayout {
  const read = paneLayoutSchema.safeParse(value);
  return read.success ? read.data : emptyLayout();
}

/** What differs from Git in a folder. */
export interface FolderChanges {
  /** The commit it is compared with. */
  base: string;
  files: Array<{ path: string; change: string }>;
  /** Files beyond the limit, which are counted only. */
  omitted: number;
}

const id = z.string().min(1).max(200);
export const paneCommands = [
  z.object({ type: z.literal("pane-layout-query"), projectId: id }),
  z.object({
    type: z.literal("pane-layout-save"),
    projectId: id,
    layout: paneLayoutSchema,
  }),
  /** What differs from Git in a tool's copy, or in the project's folder. */
  z.object({
    type: z.literal("folder-changes"),
    projectId: id,
    copyId: id.nullable(),
  }),
  z.object({
    type: z.literal("folder-change-diff"),
    projectId: id,
    copyId: id.nullable(),
    path: z.string().min(1).max(4096),
  }),
] as const;
