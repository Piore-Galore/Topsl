import { ActionButton } from "./action-button";
import "../styles/shell.css";

/**
 * What the shell is doing and what failed, in one fixed corner instead of
 * above every page. Pending lines are read politely; each error interrupts
 * once and stays until dismissed.
 */
export function StatusRegion({
  errors,
  pending,
  dismiss,
}: {
  /** Operation key and message. */
  errors: Array<[string, string]>;
  /** Operation key and what it is doing, in plain words. */
  pending: Array<[string, string]>;
  dismiss: (key: string) => void;
}) {
  return (
    <section className="status-region" aria-label="Status">
      {errors.map(([key, message]) => (
        <p key={key} className="status-error" role="alert">
          <span>{message}</span>
          <ActionButton
            aria-label={`Dismiss ${key} error`}
            onClick={() => dismiss(key)}
          >
            Dismiss
          </ActionButton>
        </p>
      ))}
      {/* Always present, so a line added to it is announced. */}
      <div className="status-pending" aria-live="polite">
        {pending.map(([key, label]) => (
          <p key={key}>{label}…</p>
        ))}
      </div>
    </section>
  );
}
