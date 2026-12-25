import { useEffect, useRef, useState } from "react";
import { commitTargetText } from "../../../../packages/domain/goal-commit";
import "../styles/diff.css";

type Preview =
  | { state: "loading" }
  | { state: "error"; message: string }
  | { state: "ready"; review: any };

const short = (id: string) => id.slice(0, 10);

/** The recorded commit of a goal's applied files. */
export function CommitLine({ commit }: { commit: any }) {
  return (
    <p>
      Committed as <code title={commit.id}>{short(commit.id)}</code>
      {commit.branch ? ` on ${commit.branch}` : " on a detached HEAD"},{" "}
      {new Date(commit.at).toLocaleString()}. Nothing was pushed.
      {commit.interrupted &&
        " Git was stopped before it finished, for example while a commit hook was still running."}
    </p>
  );
}

/**
 * Offers a Git commit of the files Topsl applied for a goal. The form only
 * prepares the request: the app confirms the folder, branch, files and
 * message natively before anything is committed.
 */
export function GoalCommit({ goalId }: { goalId: string }) {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<Preview>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [done, setDone] = useState<any>(null);
  const inFlight = useRef(false);
  const edited = useRef(false);
  useEffect(() => {
    if (!open) return;
    let current = true;
    setPreview({ state: "loading" });
    window.topsl.command({ type: "goal-commit-preview", goalId }).then(
      (review: any) => {
        if (!current) return;
        setPreview({ state: "ready", review });
        if (!edited.current) setMessage(review.message ?? "");
      },
      (error: any) =>
        current &&
        setPreview({
          state: "error",
          message: error?.message ?? "Git could not be read.",
        }),
    );
    return () => {
      current = false;
    };
  }, [open, goalId, attempt]);
  if (done?.application?.commit)
    return <CommitLine commit={done.application.commit} />;
  if (!open)
    return (
      <p>
        <button type="button" onClick={() => setOpen(true)}>
          Commit these files…
        </button>
      </p>
    );
  const review = preview.state === "ready" ? preview.review : null;
  const problems: string[] = review?.problems ?? [];
  async function commit() {
    if (inFlight.current || !message.trim()) return;
    inFlight.current = true;
    setBusy(true);
    setFailure("");
    try {
      const result: any = await window.topsl.command({
        type: "goal-commit",
        goalId,
        message: message.trim(),
      });
      // Null means the confirmation was cancelled: nothing happened.
      if (result) setDone(result);
    } catch (error: any) {
      setFailure(error?.message ?? "Git did not commit.");
      // The folder may have changed; show its state again.
      setAttempt((n) => n + 1);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="decision commit-form" aria-label="Commit these files">
      <h3>Commit these files</h3>
      {preview.state === "loading" && (
        <p className="muted" role="status">
          Reading the folder's Git state…
        </p>
      )}
      {preview.state === "error" && <p role="alert">{preview.message}</p>}
      {review && (
        <>
          <dl>
            <dt>Folder</dt>
            <dd>
              <code>{review.root}</code>
            </dd>
            <dt>Commit to</dt>
            <dd>{commitTargetText(review)}</dd>
            <dt>Files</dt>
            <dd>
              {review.files.length
                ? `${review.files.length} applied ${review.files.length === 1 ? "file" : "files"}`
                : "None"}
            </dd>
          </dl>
          {review.files.length > 0 && (
            <details>
              <summary>Files in this commit</summary>
              <ul className="changed-files">
                {review.files.map((f: any) => (
                  <li key={f.path}>
                    {f.change}: <code>{f.path}</code>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {problems.length > 0 && (
            <div role="alert">
              <p>
                <strong>Topsl cannot commit yet.</strong>
              </p>
              <ul>
                {problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
      <label>
        Commit message
        <textarea
          rows={3}
          maxLength={10000}
          value={message}
          disabled={busy}
          onChange={(e) => {
            edited.current = true;
            setMessage(e.target.value);
          }}
        />
      </label>
      <p className="muted">
        Only the applied files are committed. The repository's own commit hooks
        run, and nothing is pushed. You confirm the details before the commit.
      </p>
      {failure && (
        <div role="alert">
          <p>
            <strong>Topsl could not finish the commit.</strong>
          </p>
          <pre className="commit-output">{failure}</pre>
        </div>
      )}
      <div className="actions">
        <button
          type="button"
          disabled={busy || !review || problems.length > 0 || !message.trim()}
          onClick={() => void commit()}
        >
          {busy ? "Committing…" : "Commit…"}
        </button>
        <button
          type="button"
          disabled={busy || preview.state === "loading"}
          onClick={() => setAttempt((n) => n + 1)}
        >
          Check again
        </button>
        <button type="button" disabled={busy} onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </section>
  );
}
