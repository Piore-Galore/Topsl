import { useId, useRef, useState } from "react";
import "../styles/terminal.css";

type Step =
  | { kind: "idle" }
  | { kind: "working"; label: string }
  | { kind: "preview"; text: string; saving: boolean };

const reason = (error: unknown): string =>
  error instanceof Error && error.message
    ? error.message
    : "Something went wrong.";

/**
 * "Show log folder" and "Export diagnostics…". Both are answered by the main
 * process alone, so they work on the lock screen as well as in Settings. The
 * export shows the whole report first; saving writes that same text to a
 * file the owner picks.
 */
export function DiagnosticsActions() {
  const [step, setStep] = useState<Step>({ kind: "idle" });
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const exportButton = useRef<HTMLButtonElement>(null);
  const heading = useId();
  const report = (text: string, isError = false) => {
    setMessage(text);
    setFailed(isError);
  };
  const reveal = async () => {
    setStep({ kind: "working", label: "Opening the log folder…" });
    try {
      await window.topsl.command({ type: "diagnostics-reveal" });
      report("The log folder is open in your file manager.");
    } catch (error) {
      report(`The log folder could not be opened. ${reason(error)}`, true);
    }
    setStep({ kind: "idle" });
  };
  const preview = async () => {
    setStep({ kind: "working", label: "Preparing the report…" });
    report("");
    try {
      const result = await window.topsl.command({
        type: "diagnostics-export",
        step: "preview",
      });
      setStep({
        kind: "preview",
        text: String(result?.text ?? ""),
        saving: false,
      });
    } catch (error) {
      report(`The report could not be prepared. ${reason(error)}`, true);
      setStep({ kind: "idle" });
    }
  };
  const closePreview = () => {
    setStep({ kind: "idle" });
    queueMicrotask(() => exportButton.current?.focus());
  };
  const save = async (text: string) => {
    setStep({ kind: "preview", text, saving: true });
    try {
      const result = await window.topsl.command({
        type: "diagnostics-export",
        step: "save",
      });
      if (result?.saved) {
        report("The diagnostics report was saved.");
        closePreview();
      } else setStep({ kind: "preview", text, saving: false });
    } catch (error) {
      report(`The report was not saved. ${reason(error)}`, true);
      setStep({ kind: "preview", text, saving: false });
    }
  };
  const busy = step.kind === "working";
  return (
    <div className="diagnostics-actions">
      <div className="actions">
        <button type="button" disabled={busy} onClick={() => void reveal()}>
          Show log folder
        </button>
        <button
          type="button"
          ref={exportButton}
          disabled={busy || step.kind === "preview"}
          onClick={() => void preview()}
        >
          Export diagnostics…
        </button>
      </div>
      {step.kind === "preview" && (
        <div
          className="diagnostics-preview"
          role="group"
          aria-labelledby={heading}
          onKeyDown={(event) => {
            if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
            event.stopPropagation();
            closePreview();
          }}
        >
          <p id={heading}>
            This is everything the file will contain. Nothing is sent anywhere.
          </p>
          <textarea
            readOnly
            autoFocus
            aria-label="Diagnostics report"
            value={step.text}
          />
          <div className="actions">
            <button
              type="button"
              className="primary"
              disabled={step.saving}
              onClick={() => void save(step.text)}
            >
              Save report…
            </button>
            <button type="button" disabled={step.saving} onClick={closePreview}>
              Cancel
            </button>
          </div>
        </div>
      )}
      <p
        className={`muted tiny${failed ? " diagnostics-error" : ""}`}
        role="status"
      >
        {busy ? step.label : message}
      </p>
    </div>
  );
}
