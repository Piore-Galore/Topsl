import { useEffect, useId, useRef, type ReactNode } from "react";
import { ActionButton, actionOpener } from "./action-button";
import "../styles/shell.css";

/**
 * A modal dialog named by its heading. Opening it focuses the heading, or the
 * control inside marked `data-autofocus`, so Enter never lands on Close.
 * Closing it returns focus to the control that opened it.
 */
export function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  useEffect(() => {
    // The opener; a button disabled while its command ran has lost focus.
    const trigger =
      document.activeElement && document.activeElement !== document.body
        ? document.activeElement
        : actionOpener();
    ref.current?.showModal();
    (
      ref.current?.querySelector<HTMLElement>("[data-autofocus]") ??
      heading.current
    )?.focus();
    return () => {
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus();
    };
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={headingId} onCancel={close}>
      <div className="modal-heading">
        <h2 id={headingId} ref={heading} tabIndex={-1}>
          {title}
        </h2>
        <ActionButton aria-label="Close dialog" onClick={close}>
          ×
        </ActionButton>
      </div>
      {children}
    </dialog>
  );
}
