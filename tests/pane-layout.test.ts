import { describe, expect, test } from "vitest";
import {
  changesTab,
  closePane,
  closeTab,
  emptyLayout,
  focusPane,
  followTabs,
  layoutTabs,
  maxPanes,
  maxPaneTabs,
  moveTab,
  openBeside,
  openTab,
  paneGroups,
  paneLayoutSchema,
  parsePaneTab,
  placePanes,
  setRatio,
  splitPane,
  stepPane,
  stepTab,
  terminalTab,
  validLayout,
  type PaneLayout,
} from "../packages/domain/pane-layout";
import { commandSchema } from "../packages/domain/commands";

const [a, b, c, d] = ["a", "b", "c", "d"].map(terminalTab);
const open = (...tabs: string[]) =>
  tabs.reduce((layout, tab) => openTab(layout, tab), emptyLayout());
/** Each pane as its tabs, with the one on screen in capitals. */
const read = (layout: PaneLayout) =>
  paneGroups(layout.root).map((pane) =>
    pane.tabs
      .map((tab) => tab.replace("terminal:", ""))
      .map((name, at) =>
        pane.tabs[at] === pane.active ? name.toUpperCase() : name,
      )
      .join(" "),
  );
const focused = (layout: PaneLayout) =>
  paneGroups(layout.root).findIndex((pane) => pane.id === layout.focused);

describe("tabs", () => {
  test("a new tab opens beside the one on screen, and an open one is shown", () => {
    let layout = open(a, b, c);
    expect(read(layout)).toEqual(["a b C"]);
    layout = openTab(openTab(layout, a), d);
    expect(read(layout)).toEqual(["a D b c"]);
    expect(read(openTab(layout, c))).toEqual(["a d b C"]);
  });
  test("closing shows the next tab, or the last", () => {
    const layout = openTab(open(a, b, c), b);
    expect(read(closeTab(layout, b))).toEqual(["a C"]);
    expect(read(closeTab(openTab(layout, c), c))).toEqual(["a B"]);
    expect(read(closeTab(layout, a))).toEqual(["B c"]);
    expect(read(closeTab(open(a), a))).toEqual([""]);
    expect(closeTab(layout, d)).toBe(layout);
  });
  test("a tab moves within its pane to where it is dropped", () => {
    const layout = open(a, b, c);
    const pane = layout.focused;
    // Places are counted as they are on screen, with the tab still there.
    expect(read(moveTab(layout, a, pane, 2))).toEqual(["b A c"]);
    expect(read(moveTab(layout, a, pane, 3))).toEqual(["b c A"]);
    expect(read(moveTab(layout, c, pane, 0))).toEqual(["C a b"]);
    expect(read(moveTab(layout, b, pane, 1))).toEqual(["a B c"]);
    expect(read(moveTab(layout, b, pane, 2))).toEqual(["a B c"]);
  });
  test("the keys go round the tabs and the panes", () => {
    const layout = open(a, b);
    expect(read(stepTab(layout, 1))).toEqual(["A b"]);
    expect(read(stepTab(layout, -1))).toEqual(["A b"]);
    expect(stepTab(open(a), 1)).toEqual(open(a));
    const split = splitPane(layout, layout.focused, "right", b);
    expect(focused(split)).toBe(1);
    expect(focused(stepPane(split))).toBe(0);
    expect(focused(stepPane(stepPane(split)))).toBe(1);
  });
});

describe("panes", () => {
  test("a tab dropped at an edge gets its own pane there", () => {
    const layout = open(a, b);
    for (const [edge, order, direction] of [
      ["right", ["A", "B"], "row"],
      ["left", ["B", "A"], "row"],
      ["bottom", ["A", "B"], "column"],
      ["top", ["B", "A"], "column"],
    ] as const) {
      const split = splitPane(layout, layout.focused, edge, b);
      expect(read(split)).toEqual(order);
      expect(split.root).toMatchObject({ type: "split", direction });
      expect(read(split)[focused(split)]).toBe("B");
    }
  });
  test("a pane keeps its only tab, and splits into an empty one instead", () => {
    const layout = open(a);
    expect(splitPane(layout, layout.focused, "right", a)).toBe(layout);
    const split = splitPane(layout, layout.focused, "right");
    expect(read(split)).toEqual(["A", ""]);
    // The next tab opens in the new pane.
    expect(read(openTab(split, b))).toEqual(["A", "B"]);
  });
  test("a pane goes with its last tab, and its neighbour gets the room", () => {
    let layout = open(a, b, c);
    layout = splitPane(layout, "pane-1", "right", c);
    layout = splitPane(layout, "pane-1", "bottom", b);
    expect(read(layout)).toEqual(["A", "B", "C"]);
    layout = closeTab(layout, b);
    expect(read(layout)).toEqual(["A", "C"]);
    expect(layout.root).toMatchObject({
      direction: "row",
      first: { type: "group" },
    });
    // Moving the last tab out does the same.
    layout = moveTab(layout, c, "pane-1");
    expect(read(layout)).toEqual(["a C"]);
    expect(layout.root.type).toBe("group");
  });
  test("joining a pane closes none of its tabs", () => {
    const layout = splitPane(open(a, b, c), "pane-1", "right", c);
    expect(read(closePane(layout, layout.focused))).toEqual(["a B c"]);
    expect(read(closePane(layout, "pane-1"))).toEqual(["C a b"]);
    const one = open(a);
    expect(closePane(one, one.focused)).toBe(one);
  });
  test("changes open beside the terminal they belong to", () => {
    const changes = changesTab("copy-1");
    const layout = openBeside(open(a), changes, "pane-1");
    expect(layoutTabs(layout)).toEqual([a, changes]);
    expect(paneGroups(layout.root)).toHaveLength(2);
    // The second time they are only shown, and others use the same pane.
    expect(openBeside(layout, changes, "pane-1").root).toEqual(layout.root);
    const more = openBeside(layout, changesTab(null), "pane-1");
    expect(paneGroups(more.root)[1].tabs).toEqual([changes, changesTab(null)]);
  });
  test("there are never more panes or tabs than allowed", () => {
    let layout = open(a);
    for (let i = 0; i < 10; i++)
      layout = splitPane(layout, layout.focused, i % 2 ? "right" : "bottom");
    expect(paneGroups(layout.root)).toHaveLength(maxPanes);
    expect(paneLayoutSchema.safeParse(layout).success).toBe(true);
    let full = emptyLayout();
    for (let i = 0; i < maxPaneTabs + 5; i++)
      full = openTab(full, terminalTab(`t${i}`));
    expect(layoutTabs(full)).toHaveLength(maxPaneTabs);
  });
  test("the places add up to the whole area", () => {
    let layout = splitPane(open(a, b, c), "pane-1", "right", c);
    layout = splitPane(layout, layout.focused, "bottom");
    layout = setRatio(layout, "", 0.6);
    layout = setRatio(layout, "second", 0.25);
    const { boxes, lines } = placePanes(layout.root);
    const near = (left: number, top: number, width: number, height: number) =>
      Object.fromEntries(
        Object.entries({ left, top, width, height }).map(([key, value]) => [
          key,
          expect.closeTo(value, 6),
        ]),
      );
    expect([...boxes.values()]).toEqual([
      near(0, 0, 0.6, 1),
      near(0.6, 0, 0.4, 0.25),
      near(0.6, 0.25, 0.4, 0.75),
    ]);
    expect(lines.map((line) => [line.path, line.direction])).toEqual([
      ["", "row"],
      ["second", "column"],
    ]);
    // A line stops before a pane becomes too small to use.
    expect(setRatio(layout, "", 0).root).toMatchObject({ ratio: 0.15 });
    expect(setRatio(layout, "", 2).root).toMatchObject({ ratio: 0.85 });
    expect(setRatio(layout, "", Number.NaN).root).toMatchObject({ ratio: 0.5 });
    expect(setRatio(layout, "first.second", 0.3)).toEqual(layout);
  });
});

describe("following what is open", () => {
  test("gone tabs close, and a terminal without a tab waits behind", () => {
    const layout = splitPane(open(a, b), "pane-1", "right", b);
    const next = followTabs(layout, (tab) => tab !== b, [a, c]);
    expect(read(next)).toEqual(["A c"]);
    // The owner's tab stays in front, and nothing changes the second time.
    expect(followTabs(next, () => true, [a, c])).toBe(next);
    expect(read(followTabs(emptyLayout(), () => true, [c]))).toEqual(["C"]);
  });
});

describe("a saved layout", () => {
  const good = splitPane(open(a, b), "pane-1", "right", b);
  const change = (edit: (copy: any) => void) => {
    const copy = structuredClone(good) as any;
    edit(copy);
    return copy;
  };
  test("comes back as it was", () => {
    expect(validLayout(JSON.parse(JSON.stringify(good)))).toEqual(good);
    expect(focusPane(good, "pane-9")).toBe(good);
  });
  test("is not used when anything in it is wrong", () => {
    const deep = { root: {} as any, focused: "pane-1", filled: false };
    let node = deep.root;
    for (let i = 0; i < 50_000; i++) node = node.first = {};
    for (const wrong of [
      null,
      "x",
      deep,
      change((x) => (x.root.ratio = 0)),
      change((x) => (x.root.first.active = null)),
      change((x) => (x.root.first.active = c)),
      change((x) => (x.root.second.tabs = [a])),
      change((x) => (x.root.second.id = "pane-1")),
      change((x) => (x.root.first.tabs = ["other:x"])),
      change((x) => (x.focused = "pane-7")),
      change((x) => (x.more = true)),
    ])
      expect(validLayout(wrong)).toEqual(emptyLayout());
  });
  test("a command takes only a layout that can be drawn", () => {
    const save = (layout: unknown) =>
      commandSchema.safeParse({
        type: "pane-layout-save",
        projectId: "p",
        layout,
      }).success;
    expect(save(good)).toBe(true);
    expect(save(change((x) => (x.focused = "pane-7")))).toBe(false);
  });
  test("a tab names a terminal, a copy or the project's folder", () => {
    expect(parsePaneTab(a)).toEqual({ kind: "terminal", id: "a" });
    expect(parsePaneTab(changesTab("x"))).toEqual({
      kind: "changes",
      copyId: "x",
    });
    expect(parsePaneTab(changesTab(null))).toEqual({
      kind: "changes",
      copyId: null,
    });
    for (const wrong of ["", "terminal:", "x", "file:/etc/passwd"])
      expect(parsePaneTab(wrong)).toBeNull();
  });
});
