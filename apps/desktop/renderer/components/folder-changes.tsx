import { useEffect, useRef, useState } from "react";
import type { FolderChanges } from "../../../../packages/domain/pane-layout";
import { DiffFileList } from "./diff-view";

/**
 * What a tool changed in its copy, or what differs in the project's folder.
 * It is read when it comes on screen, when a tool there finishes a turn, and
 * on request.
 */
export function FolderChangesPane({
  projectId,
  copyId,
  branch,
  shown,
  turn,
}: {
  projectId: string;
  copyId: string | null;
  branch: string | null;
  /** It is on screen. */
  shown: boolean;
  /** Changes when a tool that works here says it is done. */
  turn: string;
}) {
  const [changes, setChanges] = useState<FolderChanges | null>(null);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const [read, setRead] = useState(0);
  const asked = useRef(0);
  const refresh = async () => {
    const ticket = ++asked.current;
    setReading(true);
    try {
      const found = await window.topsl.command({
        type: "folder-changes",
        projectId,
        copyId,
      });
      if (ticket !== asked.current) return;
      setChanges(found);
      setError("");
      setRead(ticket);
    } catch (reason) {
      if (ticket !== asked.current) return;
      setChanges(null);
      setError(
        reason instanceof Error
          ? reason.message
          : "The changes could not be read.",
      );
    }
    setReading(false);
  };
  useEffect(() => {
    if (shown) void refresh();
  }, [shown, turn, projectId, copyId]);
  const count = changes ? changes.files.length + changes.omitted : 0;
  return (
    <div className="folder-changes">
      <div className="folder-changes-heading">
        <p>
          <strong>{branch ?? "Project folder"}</strong>{" "}
          <span role="status">
            {changes
              ? count
                ? `${count} ${count === 1 ? "file differs" : "files differ"} from `
                : "Nothing differs from "
              : reading
                ? "Reading the changes…"
                : ""}
            {changes && (
              <>
                {branch ? "where the copy started, " : "the last commit, "}
                <code>{changes.base.slice(0, 8)}</code>.
              </>
            )}
          </span>
        </p>
        <button type="button" disabled={reading} onClick={() => void refresh()}>
          Refresh
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {changes && changes.files.length > 0 && (
        <DiffFileList
          files={changes.files}
          sourceKey={`${copyId ?? "project"}:${read}`}
          load={(path) =>
            window.topsl.command({
              type: "folder-change-diff",
              projectId,
              copyId,
              path,
            })
          }
        />
      )}
      {changes && changes.omitted > 0 && (
        <p className="muted tiny">
          {changes.omitted} more {changes.omitted === 1 ? "file" : "files"} not
          listed. Use Git to see them all.
        </p>
      )}
    </div>
  );
}
