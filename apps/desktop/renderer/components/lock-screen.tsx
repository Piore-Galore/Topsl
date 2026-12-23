import { useId, useState, type FormEvent, type ReactNode } from "react";
import type { AppState } from "../../../../packages/domain/types";
import {
  createPassphraseProblem,
  lockMode,
  minimumPassphraseLength,
  retryExplanation,
} from "../../../../packages/domain/vault-lock";
import { Brand } from "./atlas";
import { DiagnosticsActions } from "./diagnostics-actions";
import "../styles/first-run.css";

const headings = {
  checking: "Your work stays local.",
  create: "Create your vault",
  unlock: "Unlock your vault",
  retry: "Your work stays local.",
} as const;

/**
 * The locked window. What it offers follows what the desktop read about the
 * vault file: create one with a confirmed passphrase, unlock a passphrase
 * vault, or try again when the OS credential store holds the key.
 */
export function LockScreen({
  state,
  unlock,
  error,
  footer = <DiagnosticsActions />,
}: {
  state: Pick<AppState, "lockReason" | "vault">;
  /** Resolves to the unlocked state, or nothing when it failed. */
  unlock: (request: {
    passphrase?: string;
    create?: boolean;
  }) => Promise<unknown>;
  /** The last failure the window reported, if it differs from the reason. */
  error?: string;
  /** Actions that work while locked; by default the diagnostics ones. */
  footer?: ReactNode;
}) {
  const mode = lockMode(state.vault);
  const [passphrase, setPassphrase] = useState("");
  const [repeated, setRepeated] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const problemId = useId(),
    warningId = useId();
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (mode === "create") {
      const found = createPassphraseProblem(passphrase, repeated);
      setProblem(found ?? "");
      if (found) return;
    }
    setBusy(true);
    try {
      const unlocked = await unlock(
        mode === "create"
          ? { passphrase, create: true }
          : mode === "unlock"
            ? { passphrase }
            : {},
      );
      if (unlocked) {
        setPassphrase("");
        setRepeated("");
      }
    } finally {
      setBusy(false);
    }
  }
  const mismatch =
    mode === "create" && !!repeated && passphrase !== repeated
      ? "The two passphrases do not match."
      : "";
  const shownProblem = problem || mismatch;
  return (
    <main className="lock-screen">
      <Brand large />
      <h1>{headings[mode]}</h1>
      {state.lockReason && <p role="status">{state.lockReason}</p>}
      <p className="muted">
        History and search use an encrypted database on this computer.
        {mode === "create" &&
          " This computer has no secure credential store, so a passphrase protects the database key."}
        {mode === "unlock" && " Your passphrase unlocks its key."}
      </p>
      {mode === "retry" && state.vault && (
        <p className="muted">{retryExplanation(state.vault)}</p>
      )}
      {mode !== "checking" && (
        <form onSubmit={submit} noValidate={mode === "create"}>
          {mode !== "retry" && (
            <label>
              {mode === "create" ? "New passphrase" : "Vault passphrase"}
              <input
                type="password"
                minLength={minimumPassphraseLength}
                autoComplete={
                  mode === "create" ? "new-password" : "current-password"
                }
                value={passphrase}
                onChange={(e) => {
                  setPassphrase(e.target.value);
                  setProblem("");
                }}
                required
                autoFocus
                placeholder={`At least ${minimumPassphraseLength} characters`}
                aria-describedby={mode === "create" ? warningId : undefined}
              />
            </label>
          )}
          {mode === "create" && (
            <>
              <label>
                Repeat the passphrase
                <input
                  type="password"
                  autoComplete="new-password"
                  value={repeated}
                  onChange={(e) => {
                    setRepeated(e.target.value);
                    setProblem("");
                  }}
                  required
                  aria-invalid={shownProblem ? true : undefined}
                  aria-describedby={shownProblem ? problemId : undefined}
                />
              </label>
              {shownProblem && (
                <p id={problemId} role="alert" className="lock-problem">
                  {shownProblem}
                </p>
              )}
              <p id={warningId} className="lock-warning">
                Topsl cannot recover a forgotten passphrase. Without it, the
                history on this computer stays locked for good, so keep it
                somewhere safe.
              </p>
            </>
          )}
          <button type="submit" className="primary" disabled={busy}>
            {busy
              ? "Opening…"
              : mode === "create"
                ? "Create vault"
                : mode === "unlock"
                  ? "Unlock"
                  : "Try again"}
          </button>
        </form>
      )}
      {error && error !== state.lockReason && <p role="alert">{error}</p>}
      {footer && <div className="lock-footer">{footer}</div>}
    </main>
  );
}
