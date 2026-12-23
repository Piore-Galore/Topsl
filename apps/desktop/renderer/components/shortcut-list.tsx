import {
  shortcutKeys,
  shortcuts,
  TERMINAL_PALETTE_KEYS,
} from "../../../../packages/domain/shortcuts";
import "../styles/shell.css";

/** Every workbench shortcut with its keys on this computer. */
export function ShortcutList({ mac }: { mac: boolean }) {
  return (
    <>
      <dl className="shortcut-list">
        {shortcuts.map((shortcut) => (
          <div key={shortcut.id}>
            <dt>{shortcut.label}</dt>
            <dd>
              <kbd>{shortcutKeys(shortcut, mac)}</kbd>
              {shortcut.id === "palette" && !mac && (
                <>
                  {" or "}
                  <kbd>{TERMINAL_PALETTE_KEYS}</kbd>
                </>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <p className="tiny muted">
        {mac
          ? "These also work while a terminal has focus."
          : `While a terminal has focus, only ${TERMINAL_PALETTE_KEYS} works; the other keys go to the shell.`}{" "}
        They are off while a dialog is open.
      </p>
    </>
  );
}
