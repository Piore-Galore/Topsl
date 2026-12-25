/**
 * The workbench's keyboard shortcuts: one fixed table, shown in the command
 * palette and in Settings → Keyboard, and one matcher the shell uses. None of
 * them shadows an accelerator of the application menu (copy, paste, reload,
 * zoom, close, minimise, quit).
 */
export type ShortcutId =
  | "palette"
  | "new-session"
  | "focus-composer"
  | "settings"
  | "previous-session"
  | "next-session"
  | "pane-1"
  | "pane-2"
  | "pane-3"
  | "previous-tab"
  | "next-tab"
  | "next-pane"
  | "shortcut-list";

export interface Shortcut {
  id: ShortcutId;
  label: string;
  /** The keys on macOS, such as `Cmd+Shift+[`. */
  mac: string;
  /** The keys on Windows and Linux. */
  other: string;
}

export const shortcuts: readonly Shortcut[] = [
  { id: "palette", label: "Command palette", mac: "Cmd+K", other: "Ctrl+K" },
  {
    id: "new-session",
    label: "New session in this project",
    mac: "Cmd+N",
    other: "Ctrl+N",
  },
  {
    id: "focus-composer",
    label: "Focus the message box",
    mac: "Cmd+L",
    other: "Ctrl+L",
  },
  { id: "settings", label: "Settings", mac: "Cmd+,", other: "Ctrl+," },
  {
    id: "previous-session",
    label: "Previous session",
    mac: "Cmd+Shift+[",
    other: "Ctrl+Shift+[",
  },
  {
    id: "next-session",
    label: "Next session",
    mac: "Cmd+Shift+]",
    other: "Ctrl+Shift+]",
  },
  {
    id: "pane-1",
    label: "Show or hide the first session pane",
    mac: "Cmd+1",
    other: "Ctrl+1",
  },
  {
    id: "pane-2",
    label: "Show or hide the second session pane",
    mac: "Cmd+2",
    other: "Ctrl+2",
  },
  {
    id: "pane-3",
    label: "Show or hide the third session pane",
    mac: "Cmd+3",
    other: "Ctrl+3",
  },
  {
    id: "previous-tab",
    label: "Previous terminal or changes tab",
    mac: "Cmd+Option+ArrowLeft",
    other: "Ctrl+PageUp",
  },
  {
    id: "next-tab",
    label: "Next terminal or changes tab",
    mac: "Cmd+Option+ArrowRight",
    other: "Ctrl+PageDown",
  },
  {
    id: "next-pane",
    label: "Next split pane",
    mac: "Cmd+Option+ArrowDown",
    other: "Ctrl+Shift+PageDown",
  },
  {
    id: "shortcut-list",
    label: "Keyboard shortcuts",
    mac: "Cmd+/",
    other: "Ctrl+/",
  },
];

/**
 * Ctrl+K, Ctrl+L and Ctrl+N belong to the shell on Windows and Linux, so in a
 * terminal there the palette opens with this instead. It works everywhere on
 * those systems.
 */
export const TERMINAL_PALETTE_KEYS = "Ctrl+Shift+K";
/**
 * These move between terminals, so they also work inside one on Windows and
 * Linux, where terminals use the same keys for their own tabs.
 */
const terminalTabShortcuts: readonly ShortcutId[] = [
  "previous-tab",
  "next-tab",
  "next-pane",
];

/** The part of a keyboard event the matcher reads. */
export interface KeyPress {
  key: string;
  /** The physical key, which stays `BracketLeft` when Shift turns `[` into `{`. */
  code?: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  isComposing?: boolean;
  keyCode?: number;
}

export interface ShortcutContext {
  mac: boolean;
  /** Focus is inside a terminal (`.xterm`). */
  terminalFocused: boolean;
  /** Any dialog is open, the palette included. */
  dialogOpen: boolean;
  paletteOpen: boolean;
}

const codes: Record<string, string> = {
  "[": "BracketLeft",
  "]": "BracketRight",
};
/** What Shift turns a key into on a US layout, when `code` is not reported. */
const shifted: Record<string, string> = { "[": "{", "]": "}" };

function pressed(keys: string, event: KeyPress): boolean {
  const parts = keys.split("+");
  const key = parts[parts.length - 1];
  const shift = parts.includes("Shift");
  // Some layouts type "/" with Shift, so there Shift is part of the character.
  const character = key === "/" || key === ",";
  if (
    event.metaKey !== parts.includes("Cmd") ||
    event.ctrlKey !== parts.includes("Ctrl") ||
    (event.shiftKey !== shift && !(key === "/" && event.key === "/")) ||
    event.altKey !== parts.includes("Option")
  )
    return false;
  // Named keys are the same on every layout.
  if (key.length > 1) return event.key === key;
  if (/^[A-Z]$/.test(key)) return event.key.toLowerCase() === key.toLowerCase();
  // French layouts type digits with Shift, so the physical key counts too.
  if (/^[0-9]$/.test(key))
    return event.key === key || event.code === `Digit${key}`;
  // The typed character decides for these: on a German keyboard the physical
  // Slash key is "-", and Cmd+- must stay Zoom out.
  if (character) return event.key === key;
  // A reported physical key decides, so Ctrl+Shift+, is never Ctrl+Shift+[.
  if (event.code) return event.code === codes[key];
  return event.key === key || (shift && event.key === shifted[key]);
}

/**
 * The shortcut a key press asks for, or null. Nothing matches during IME
 * composition. With a dialog open only the palette's own shortcut matches,
 * and only to close the palette. In a terminal, Cmd shortcuts work on macOS;
 * on Windows and Linux only Ctrl+Shift+K and the ones for tabs do.
 */
export function matchShortcut(
  event: KeyPress,
  context: ShortcutContext,
): ShortcutId | null {
  if (event.isComposing || event.keyCode === 229) return null;
  const allowed = (id: ShortcutId) =>
    !context.dialogOpen || (context.paletteOpen && id === "palette");
  if (!context.mac && pressed(TERMINAL_PALETTE_KEYS, event))
    return allowed("palette") ? "palette" : null;
  for (const shortcut of shortcuts)
    if (
      (context.mac ||
        !context.terminalFocused ||
        terminalTabShortcuts.includes(shortcut.id)) &&
      pressed(context.mac ? shortcut.mac : shortcut.other, event)
    )
      return allowed(shortcut.id) ? shortcut.id : null;
  return null;
}

const macSymbols: Record<string, string> = {
  Option: "⌥",
  Shift: "⇧",
  Cmd: "⌘",
};
const keySymbols: Record<string, string> = {
  ArrowLeft: "←",
  ArrowRight: "→",
  ArrowDown: "↓",
};

/** A shortcut's keys as shown to the owner: `⇧⌘[` on macOS, `Ctrl+Shift+[` elsewhere. */
export function shortcutKeys(shortcut: Shortcut, mac: boolean): string {
  if (!mac) return shortcut.other;
  const parts = shortcut.mac.split("+");
  const key = parts.pop()!;
  // macOS lists Option, then Shift, before Command.
  const order = Object.keys(macSymbols);
  return `${parts
    .sort((a, b) => order.indexOf(a) - order.indexOf(b))
    .map((part) => macSymbols[part] ?? part)
    .join("")}${keySymbols[key] ?? key}`;
}

export const shortcutById = (id: ShortcutId): Shortcut =>
  shortcuts.find((shortcut) => shortcut.id === id)!;

/** Whether a platform string (`darwin-arm64`, `MacIntel`) is macOS. */
export const isMacPlatform = (platform: string | null | undefined) =>
  /^(darwin|mac)/i.test(platform ?? "");
