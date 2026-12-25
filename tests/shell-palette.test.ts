import { describe, expect, test } from "vitest";
import {
  adjacentThread,
  fuzzyScore,
  mergeItems,
  moveActive,
  navigationItems,
  olderSearchQuery,
  openThreadTarget,
  rankPalette,
  sidebarOrder,
  threadItem,
  threadMatchesQuery,
  type PaletteItem,
} from "../packages/domain/palette";
import {
  isMacPlatform,
  matchShortcut,
  shortcutById,
  shortcutKeys,
  shortcuts,
  type KeyPress,
  type ShortcutContext,
} from "../packages/domain/shortcuts";
import {
  ALLOWANCE_STALE_AFTER_MS,
  tightestWindow,
  tightestWindowText,
  type AllowanceSnapshot,
  type ObservedWindow,
} from "../packages/domain/allowance";
import type { ThreadSummary } from "../packages/domain/threads";

const thread = (
  projectId: string,
  id: string,
  title: string,
  extra: Partial<ThreadSummary> = {},
): ThreadSummary => ({
  threadId: `session:${id}`,
  kind: "session",
  projectId,
  conversationId: id,
  runId: null,
  title,
  state: "idle",
  needsYou: null,
  updatedAt: "2026-12-01T10:00:00.000Z",
  ...extra,
});
const action = (label: string, extra: Partial<PaletteItem> = {}) => ({
  id: `action:${label}`,
  kind: "action" as const,
  label,
  ...extra,
});

describe("palette ranking", () => {
  test("a word scores by where it matches, and not at all when it does not", () => {
    const exact = fuzzyScore("settings", "Settings")!,
      prefix = fuzzyScore("set", "Settings")!,
      word = fuzzyScore("ses", "New session")!,
      inside = fuzzyScore("ttin", "Settings")!,
      letters = fuzzyScore("nwses", "New session")!;
    expect(exact).toBeGreaterThan(prefix);
    expect(prefix).toBeGreaterThan(word);
    expect(word).toBeGreaterThan(inside);
    expect(inside).toBeGreaterThan(letters);
    expect(letters).toBeGreaterThan(0);
    expect(fuzzyScore("xyz", "Settings")).toBeNull();
    // Letters out of order do not match.
    expect(fuzzyScore("sten", "Settings")).toBeNull();
  });

  test("an empty query lists sessions waiting on the owner first, newest first", () => {
    const projects = [
      { id: "p1", name: "Atlas" },
      { id: "p2", name: "Harbor" },
    ];
    const items = [
      action("Settings"),
      ...navigationItems(projects, {
        p1: {
          threads: [
            thread("p1", "a", "Refactor parser"),
            thread("p1", "b", "Fix login", {
              needsYou: "Choose",
              updatedAt: "2026-12-02T10:00:00.000Z",
            }),
          ],
        },
        p2: {
          threads: [
            thread("p2", "c", "Ship release", {
              needsYou: "Approve",
              updatedAt: "2026-12-03T10:00:00.000Z",
            }),
          ],
        },
      }),
    ];
    expect(rankPalette(items, "  ").map((item) => item.label)).toEqual([
      "Ship release",
      "Fix login",
      "Settings",
      "Atlas",
      "Harbor",
      "Refactor parser",
    ]);
    const waiting = rankPalette(items, "")[0];
    expect(waiting.detail).toBe("Harbor");
    expect(waiting.needsYou).toBe("Approve");
  });

  test("an older session is found when a query word matches its project's name or its kind", () => {
    const projects = [
      { id: "p1", name: "Atlas" },
      { id: "p2", name: "Harbor" },
    ];
    const stored: Record<string, ThreadSummary[]> = {
      p1: [
        thread("p1", "a", "Fix login"),
        thread("p1", "b", "Nightly tidy", {
          threadId: "loop:b",
          kind: "goal-loop",
          state: "running",
        }),
      ],
      p2: [thread("p2", "c", "Fix login page")],
    };
    // What the palette does: one page per project, then its own ranking.
    const find = (query: string) =>
      rankPalette(
        projects.flatMap((project) =>
          stored[project.id]
            .filter((t) =>
              threadMatchesQuery(t, olderSearchQuery(query, project.name)),
            )
            .map((t) => threadItem(t, project.name)),
        ),
        query,
      ).map((item) => `${item.detail}: ${item.label}`);

    expect(olderSearchQuery(" atlas  login ", "Atlas")).toBe("login");
    expect(olderSearchQuery("atlas login", "Harbor")).toBe("atlas login");
    // The service alone finds no "atlas" in a title.
    expect(threadMatchesQuery(stored.p1[0], "atlas login")).toBe(false);
    expect(find("atlas login")).toEqual(["Atlas: Fix login"]);
    expect(find("login")).toEqual([
      "Atlas: Fix login",
      "Harbor: Fix login page",
    ]);
    // The kind is found as the palette shows it and as the service stores it.
    expect(find("goal loop")).toEqual(["Atlas: Nightly tidy"]);
    expect(find("goal-loop running")).toEqual(["Atlas: Nightly tidy"]);
    expect(find("atlas goal loop tidy")).toEqual(["Atlas: Nightly tidy"]);
    expect(threadMatchesQuery(stored.p1[1], "endless")).toBe(false);
    expect(threadMatchesQuery(stored.p1[1], "")).toBe(true);
  });

  test("a query ranks the best match first and drops rows that do not match", () => {
    const items = [
      action("Project settings"),
      action("Settings"),
      action("Add project"),
      threadItem(thread("p1", "a", "Reset settings cache"), "Atlas"),
    ];
    expect(rankPalette(items, "settings").map((item) => item.label)).toEqual([
      "Settings",
      // A word start nearer the front of the title ranks higher.
      "Reset settings cache",
      "Project settings",
    ]);
    expect(rankPalette(items, "zzz")).toEqual([]);
    // Every word must match; the project name and the state count too.
    expect(rankPalette(items, "atlas reset").map((i) => i.label)).toEqual([
      "Reset settings cache",
    ]);
    expect(rankPalette(items, "idle").map((i) => i.label)).toEqual([
      "Reset settings cache",
    ]);
  });

  test("equal matches keep a waiting session ahead, and the limit holds", () => {
    const items = [
      threadItem(thread("p1", "a", "Fix login"), "Atlas"),
      threadItem(thread("p2", "b", "Fix login", { needsYou: "Choose" }), "Bay"),
    ];
    expect(rankPalette(items, "fix").map((item) => item.detail)).toEqual([
      "Bay",
      "Atlas",
    ]);
    expect(rankPalette(items, "fix", 1)).toHaveLength(1);
  });

  test("search results merge without repeating a listed session", () => {
    const listed = threadItem(thread("p1", "a", "Fix login"), "Atlas");
    const merged = mergeItems(
      [listed],
      [
        threadItem(thread("p1", "a", "Fix login"), "Atlas"),
        threadItem(thread("p1", "old", "Fix logout"), "Atlas"),
        threadItem(thread("p1", "old", "Fix logout"), "Atlas"),
      ],
    );
    expect(merged.map((item) => item.label)).toEqual([
      "Fix login",
      "Fix logout",
    ]);
    // The same session ID in another project is a different row.
    expect(
      mergeItems([listed], [threadItem(thread("p2", "a", "Fix login"), "Bay")]),
    ).toHaveLength(2);
  });

  test("list keys move the highlight and wrap", () => {
    expect(moveActive(0, "ArrowDown", 3)).toBe(1);
    expect(moveActive(2, "ArrowDown", 3)).toBe(0);
    expect(moveActive(0, "ArrowUp", 3)).toBe(2);
    expect(moveActive(1, "Home", 3)).toBe(0);
    expect(moveActive(1, "End", 3)).toBe(2);
    expect(moveActive(-1, "ArrowUp", 3)).toBe(2);
    expect(moveActive(0, "ArrowDown", 0)).toBe(-1);
  });
});

describe("session order and open-thread requests", () => {
  const projects = [{ id: "p1" }, { id: "p2" }, { id: "p3" }];
  const order = sidebarOrder(projects, {
    p1: { threads: [thread("p1", "a", "A"), thread("p1", "b", "B")] },
    p3: { threads: [thread("p3", "c", "C")] },
  });

  test("previous and next follow the sidebar across projects and wrap", () => {
    expect(order.map((entry) => entry.threadId)).toEqual([
      "session:a",
      "session:b",
      "session:c",
    ]);
    const at = (threadId: string | null, projectId = "p1") => ({
      projectId,
      threadId,
    });
    expect(adjacentThread(order, at("session:b"), 1)).toEqual({
      projectId: "p3",
      threadId: "session:c",
    });
    expect(adjacentThread(order, at("session:c", "p3"), 1)?.threadId).toBe(
      "session:a",
    );
    expect(adjacentThread(order, at("session:a"), -1)?.threadId).toBe(
      "session:c",
    );
    // With no session open: next is the first, previous the last.
    expect(adjacentThread(order, at(null), 1)?.threadId).toBe("session:a");
    expect(adjacentThread(order, null, -1)?.threadId).toBe("session:c");
    expect(adjacentThread([], null, 1)).toBeNull();
    expect(adjacentThread([order[0]], at("session:a"), 1)).toBeNull();
  });

  test("an open-thread request must name a listed project and a thread ID", () => {
    const ids = ["p1", "p2"];
    expect(
      openThreadTarget({ projectId: "p1", threadId: "session:a" }, ids),
    ).toEqual({ projectId: "p1", threadId: "session:a" });
    expect(openThreadTarget({ projectId: "p2", threadId: null }, ids)).toEqual({
      projectId: "p2",
      threadId: null,
    });
    expect(openThreadTarget({ projectId: "p2" }, ids)?.threadId).toBeNull();
    expect(
      openThreadTarget({ projectId: "gone", threadId: null }, ids),
    ).toBeNull();
    expect(
      openThreadTarget({ projectId: "p1", threadId: "javascript:x" }, ids),
    ).toBeNull();
    expect(openThreadTarget({ projectId: "p1", threadId: 7 }, ids)).toBeNull();
    expect(openThreadTarget("p1", ids)).toBeNull();
    expect(openThreadTarget(null, ids)).toBeNull();
  });
});

describe("shortcuts", () => {
  const press = (key: string, extra: Partial<KeyPress> = {}): KeyPress => ({
    key,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    ...extra,
  });
  const cmd = (key: string, extra: Partial<KeyPress> = {}) =>
    press(key, { metaKey: true, ...extra });
  const ctrl = (key: string, extra: Partial<KeyPress> = {}) =>
    press(key, { ctrlKey: true, ...extra });
  const context = (extra: Partial<ShortcutContext> = {}): ShortcutContext => ({
    mac: true,
    terminalFocused: false,
    dialogOpen: false,
    paletteOpen: false,
    ...extra,
  });

  test("the table has one entry per shortcut and no repeated keys", () => {
    expect(new Set(shortcuts.map((s) => s.id)).size).toBe(shortcuts.length);
    expect(new Set(shortcuts.map((s) => s.mac)).size).toBe(shortcuts.length);
    expect(new Set(shortcuts.map((s) => s.other)).size).toBe(shortcuts.length);
    // None is an accelerator of the application menu's stock roles.
    for (const taken of ["Q", "W", "M", "R", "C", "V", "X", "Z", "A", "0"])
      expect(shortcuts.map((s) => s.mac)).not.toContain(`Cmd+${taken}`);
  });

  test("each shortcut matches its keys on macOS and elsewhere", () => {
    const mac = context(),
      other = context({ mac: false });
    expect(matchShortcut(cmd("k"), mac)).toBe("palette");
    expect(matchShortcut(cmd("K"), mac)).toBe("palette");
    expect(matchShortcut(cmd("n"), mac)).toBe("new-session");
    expect(matchShortcut(cmd("l"), mac)).toBe("focus-composer");
    expect(matchShortcut(cmd(","), mac)).toBe("settings");
    expect(matchShortcut(cmd("/"), mac)).toBe("shortcut-list");
    expect(matchShortcut(cmd("2"), mac)).toBe("pane-2");
    expect(
      matchShortcut(cmd("{", { shiftKey: true, code: "BracketLeft" }), mac),
    ).toBe("previous-session");
    expect(matchShortcut(cmd("}", { shiftKey: true }), mac)).toBe(
      "next-session",
    );
    expect(matchShortcut(ctrl("k"), other)).toBe("palette");
    expect(matchShortcut(ctrl("n"), other)).toBe("new-session");
    expect(matchShortcut(ctrl("3"), other)).toBe("pane-3");
    expect(
      matchShortcut(ctrl("]", { shiftKey: true, code: "BracketRight" }), other),
    ).toBe("next-session");
    expect(matchShortcut(ctrl("K", { shiftKey: true }), other)).toBe("palette");
  });

  test("the wrong modifiers match nothing", () => {
    expect(matchShortcut(press("k"), context())).toBeNull();
    // Ctrl on macOS and Cmd elsewhere are not Topsl's.
    expect(matchShortcut(ctrl("k"), context())).toBeNull();
    expect(matchShortcut(cmd("k"), context({ mac: false }))).toBeNull();
    expect(matchShortcut(cmd("k", { shiftKey: true }), context())).toBeNull();
    expect(matchShortcut(cmd("k", { altKey: true }), context())).toBeNull();
    expect(matchShortcut(cmd("k", { ctrlKey: true }), context())).toBeNull();
    // Cmd+[ alone is not a session shortcut.
    expect(matchShortcut(cmd("["), context())).toBeNull();
    expect(matchShortcut(cmd("4"), context())).toBeNull();
  });

  test("nothing matches during IME composition", () => {
    expect(
      matchShortcut(cmd("k", { isComposing: true }), context()),
    ).toBeNull();
    expect(matchShortcut(cmd("k", { keyCode: 229 }), context())).toBeNull();
  });

  test("tabs and panes have keys that also work inside a terminal", () => {
    const mac = context({ terminalFocused: true }),
      other = context({ mac: false, terminalFocused: true });
    const option = { altKey: true };
    expect(matchShortcut(cmd("ArrowRight", option), mac)).toBe("next-tab");
    expect(matchShortcut(cmd("ArrowLeft", option), mac)).toBe("previous-tab");
    expect(matchShortcut(cmd("ArrowDown", option), mac)).toBe("next-pane");
    // Without Option these move the cursor.
    expect(matchShortcut(cmd("ArrowRight"), mac)).toBeNull();
    expect(matchShortcut(ctrl("PageDown"), other)).toBe("next-tab");
    expect(matchShortcut(ctrl("PageUp"), other)).toBe("previous-tab");
    expect(matchShortcut(ctrl("PageDown", { shiftKey: true }), other)).toBe(
      "next-pane",
    );
    expect(matchShortcut(press("PageDown"), other)).toBeNull();
    expect(shortcutKeys(shortcutById("next-tab"), true)).toBe("⌥⌘→");
    expect(shortcutKeys(shortcutById("next-tab"), false)).toBe("Ctrl+PageDown");
  });
  test("in a terminal, Cmd shortcuts work on macOS and only Ctrl+Shift+K elsewhere", () => {
    const macTerminal = context({ terminalFocused: true });
    expect(matchShortcut(cmd("k"), macTerminal)).toBe("palette");
    expect(matchShortcut(cmd("n"), macTerminal)).toBe("new-session");
    // Ctrl keys stay the shell's on macOS too.
    expect(matchShortcut(ctrl("l"), macTerminal)).toBeNull();
    const terminal = context({ mac: false, terminalFocused: true });
    for (const key of ["k", "l", "n", ",", "/", "1"])
      expect(matchShortcut(ctrl(key), terminal)).toBeNull();
    expect(matchShortcut(ctrl("]", { shiftKey: true }), terminal)).toBeNull();
    expect(matchShortcut(ctrl("K", { shiftKey: true }), terminal)).toBe(
      "palette",
    );
  });

  test("with a dialog open, only the palette's shortcut works, to close the palette", () => {
    const dialog = context({ dialogOpen: true });
    expect(matchShortcut(cmd("k"), dialog)).toBeNull();
    expect(matchShortcut(cmd("n"), dialog)).toBeNull();
    const palette = context({ dialogOpen: true, paletteOpen: true });
    expect(matchShortcut(cmd("k"), palette)).toBe("palette");
    expect(matchShortcut(cmd("n"), palette)).toBeNull();
    expect(matchShortcut(cmd(","), palette)).toBeNull();
    expect(
      matchShortcut(
        ctrl("K", { shiftKey: true }),
        context({ mac: false, dialogOpen: true }),
      ),
    ).toBeNull();
  });

  test("keys read as the platform writes them", () => {
    expect(shortcutKeys(shortcutById("palette"), true)).toBe("⌘K");
    expect(shortcutKeys(shortcutById("previous-session"), true)).toBe("⇧⌘[");
    expect(shortcutKeys(shortcutById("previous-session"), false)).toBe(
      "Ctrl+Shift+[",
    );
    expect(isMacPlatform("darwin")).toBe(true);
    expect(isMacPlatform("MacIntel")).toBe(true);
    expect(isMacPlatform("win32")).toBe(false);
    expect(isMacPlatform(undefined)).toBe(false);
  });
});

describe("tightest allowance window", () => {
  const now = Date.parse("2026-12-22T12:00:00.000Z");
  const window = (
    usedPercent: number,
    extra: Partial<ObservedWindow> = {},
  ): ObservedWindow => ({
    usedPercent,
    windowMinutes: 300,
    resetsAtSeconds: (now + 3_600_000) / 1000,
    observedAt: new Date(now - 60_000).toISOString(),
    source: "read",
    ...extra,
  });
  const snapshot = (
    provider: "codex" | "claude",
    primary: ObservedWindow | null,
    secondary: ObservedWindow | null = null,
    limitReached: string | null = null,
  ): AllowanceSnapshot => ({
    id: `${provider}:account`,
    provider,
    accountKey: "account",
    installationId: "i1",
    runtimeVersion: null,
    interface: "test",
    readAt: null,
    observedAt: new Date(now - 60_000).toISOString(),
    ordinaryUsageAllowed: null,
    buckets: [
      {
        id: "b",
        name: null,
        primary,
        secondary,
        credits: null,
        planType: null,
        limitReached,
      },
    ],
    lastError: null,
  });
  const stale = new Date(now - ALLOWANCE_STALE_AFTER_MS - 1000).toISOString();

  test("nothing is shown until a provider reports a window", () => {
    expect(tightestWindow([], now)).toEqual([]);
    expect(tightestWindow([snapshot("codex", null)], now)).toEqual([]);
  });

  test("the fullest fresh window of each provider, tightest first", () => {
    const result = tightestWindow(
      [
        snapshot("claude", window(40)),
        snapshot("codex", window(30), window(82, { windowMinutes: 10080 })),
      ],
      now,
    );
    expect(result.map(tightestWindowText)).toEqual([
      "Codex 82% used",
      "Claude 40% used",
    ]);
    expect(result[0]).toMatchObject({
      state: "warning",
      label: "Weekly window",
    });
    expect(result[1].state).toBe("ok");
  });

  test("it warns from 80% and not below", () => {
    expect(
      tightestWindow([snapshot("codex", window(79.4))], now)[0].state,
    ).toBe("ok");
    expect(tightestWindow([snapshot("codex", window(80))], now)[0].state).toBe(
      "warning",
    );
  });

  test("a reported limit reads as limit reached", () => {
    const [codex] = tightestWindow(
      [snapshot("codex", window(100), null, "rate_limit_reached")],
      now,
    );
    expect(codex.state).toBe("limit");
    expect(tightestWindowText(codex)).toBe("Codex limit reached");
  });

  test("a stale or reset window is unknown and never a warning", () => {
    const [old] = tightestWindow(
      [snapshot("codex", window(95, { observedAt: stale }))],
      now,
    );
    expect(old).toMatchObject({ state: "unknown", usedPercent: null });
    expect(tightestWindowText(old)).toBe("Codex usage unknown");
    const [reset] = tightestWindow(
      [
        snapshot(
          "claude",
          window(99, { resetsAtSeconds: (now - 1000) / 1000 }),
          null,
          "rate_limit_reached",
        ),
      ],
      now,
    );
    expect(reset.state).toBe("unknown");
    expect(tightestWindowText(reset)).toBe("Claude usage unknown");
    // A fresh window still counts when another one is stale.
    const [mixed] = tightestWindow(
      [snapshot("codex", window(95, { observedAt: stale }), window(20))],
      now,
    );
    expect(mixed).toMatchObject({ state: "ok", usedPercent: 20 });
  });
});
