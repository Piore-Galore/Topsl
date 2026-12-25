import { describe, expect, test } from "vitest";
import {
  matchShortcut,
  type KeyPress,
  type ShortcutContext,
} from "../packages/domain/shortcuts";
import { droppedFilesText } from "../packages/domain/composer";

const context: ShortcutContext = {
  mac: true,
  terminalFocused: false,
  dialogOpen: false,
  paletteOpen: false,
};
const cmd = (key: string, code: string, shiftKey = false): KeyPress => ({
  key,
  code,
  metaKey: true,
  ctrlKey: false,
  shiftKey,
  altKey: false,
});

describe("shortcuts on keyboards other than US", () => {
  test("German Cmd+- stays Zoom out although it is on the US Slash key", () => {
    expect(matchShortcut(cmd("-", "Slash"), context)).toBeNull();
  });
  test("German Cmd+Shift+7 types / and lists the shortcuts", () => {
    expect(matchShortcut(cmd("/", "Digit7", true), context)).toBe(
      "shortcut-list",
    );
  });
  test("French Cmd+, opens Settings from its own key, and Cmd+; does not", () => {
    expect(matchShortcut(cmd(",", "KeyM"), context)).toBe("settings");
    expect(matchShortcut(cmd(";", "Comma"), context)).toBeNull();
  });
  test("French digits work unshifted", () => {
    expect(matchShortcut(cmd("&", "Digit1"), context)).toBe("pane-1");
  });
  test("Shift turns [ into { without losing the session shortcut", () => {
    expect(matchShortcut(cmd("{", "BracketLeft", true), context)).toBe(
      "previous-session",
    );
  });
});

describe("dropped files", () => {
  test("nothing is called outside a project whose folder is not known", () => {
    expect(droppedFilesText(["/work/app/a.ts"], [undefined]).outside).toBe(0);
    expect(droppedFilesText(["/work/app/a.ts"], ["/work/app"])).toMatchObject({
      text: "a.ts",
      outside: 0,
    });
    expect(droppedFilesText(["/else/a.ts"], ["/work/app"]).outside).toBe(1);
  });
});
