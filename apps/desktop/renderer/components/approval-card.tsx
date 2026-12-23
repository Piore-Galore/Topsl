import { Fragment, useEffect, useRef, useState } from "react";
import type { Approval } from "../../../../packages/domain/types";
import {
  approvalArrival,
  approvalPosition,
  focusPlace,
} from "../../../../packages/domain/approval-queue";
import { ActionButton } from "./action-button";
import "../styles/approvals.css";

const fallbackTitle = "Native approval requested";

/** A native approval request: what allowing does in words, then the request
 * as the runtime sent it. Deny comes first, and allowing still goes through
 * Topsl's trusted confirmation. The card binds no keys: Escape and Enter do
 * nothing on it, so neither can decide a request by accident. */
export function ApprovalCard({
  approval,
  decide,
  position = "",
}: {
  approval: Approval;
  decide: (allow: boolean) => unknown;
  /** "1 of 3" when several requests wait. */
  position?: string;
}) {
  const summary = approval.summary;
  const title = summary?.title ?? fallbackTitle;
  return (
    <div
      className="approval"
      role="group"
      aria-label={position ? `${title}, request ${position}` : title}
      data-approval={approval.id}
      // Focusable by script only, so a new request can take focus without
      // putting it on a button that Enter would press.
      tabIndex={-1}
    >
      <strong>{title}</strong>
      {position && <span className="approval-position">{position}</span>}
      {summary ? (
        <>
          <dl className="approval-details">
            {summary.details.map((detail, index) => (
              <Fragment key={index}>
                <dt>{detail.label}</dt>
                <dd>
                  <pre>{detail.value}</pre>
                </dd>
              </Fragment>
            ))}
          </dl>
          <ul className="approval-effects">
            {summary.effects.map((effect, index) => (
              <li key={index}>{effect}</li>
            ))}
          </ul>
          <details>
            <summary>Request as sent</summary>
            <pre>{approval.description}</pre>
          </details>
        </>
      ) : (
        <pre>{approval.description}</pre>
      )}
      <div className="actions">
        <ActionButton onClick={() => void decide(false)}>Deny</ActionButton>
        <ActionButton className="primary" onClick={() => void decide(true)}>
          Review & allow once
        </ActionButton>
      </div>
    </div>
  );
}

/** Where focus is now, as the queue's rules need it. */
function currentFocus(queue: HTMLElement | null) {
  const element = document.activeElement;
  if (!(element instanceof HTMLElement) || element === document.body)
    return focusPlace(null);
  return focusPlace({
    tagName: element.tagName,
    type: element.getAttribute("type"),
    isContentEditable: element.isContentEditable,
    role: element.getAttribute("role"),
    inTerminal: !!element.closest(".xterm, .terminal-panel"),
    inQueue: !!queue?.contains(element),
  });
}

/**
 * The requests waiting in one place, in the order they arrived. A new one is
 * announced politely and takes focus only when that interrupts no typing;
 * after a decision, focus moves to the next one.
 */
export function ApprovalQueue({
  approvals,
  decide,
}: {
  approvals: Approval[];
  decide: (id: string, allow: boolean) => unknown;
}) {
  const queue = useRef<HTMLDivElement>(null);
  const previous = useRef<string[] | null>(null);
  const decided = useRef<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const ids = approvals.map((a) => a.id).join("\n");
  useEffect(() => {
    const arrival = approvalArrival({
      previous: previous.current,
      current: approvals.map((a) => ({
        id: a.id,
        title: a.summary?.title ?? fallbackTitle,
      })),
      focus: currentFocus(queue.current),
      decided: decided.current,
    });
    const afterDecision = decided.current !== null;
    previous.current = approvals.map((a) => a.id);
    decided.current = null;
    if (arrival.announcement) setAnnouncement(arrival.announcement);
    // An unchanged live region is not read again, so the sentence is cleared
    // once it is out of date: a later identical one is then a change.
    else if (afterDecision || !approvals.length) setAnnouncement("");
    if (arrival.focusId)
      [...(queue.current?.querySelectorAll<HTMLElement>(".approval") ?? [])]
        .find((card) => card.dataset.approval === arrival.focusId)
        ?.focus();
  }, [ids]);
  return (
    <div className="approval-queue" ref={queue}>
      {/* Always present, so a request added later is announced. */}
      <p className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </p>
      {approvals.map((approval, index) => (
        <ApprovalCard
          key={approval.id}
          approval={approval}
          position={approvalPosition(index, approvals.length)}
          decide={(allow) => {
            decided.current = approval.id;
            return decide(approval.id, allow);
          }}
        />
      ))}
    </div>
  );
}
