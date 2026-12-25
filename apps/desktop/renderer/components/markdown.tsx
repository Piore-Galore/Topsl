import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  externalUrl,
  markdownInlineText,
  parseMarkdown,
  quoteIntoDraft,
  quoteSource,
  type MarkdownAlert,
  type MarkdownBlock,
  type MarkdownInline,
} from "../../../../packages/domain/markdown";
import { copyText } from "../state/clipboard";
import { drafts } from "../state/drafts";
import "../styles/markdown.css";

function CopyButton({
  text,
  label,
  name,
}: {
  text: string;
  label: string;
  /** The accessible name, when the visible label alone is ambiguous. */
  name?: string;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return (
    <>
      <button
        type="button"
        className="md-action"
        aria-label={state === "idle" ? name : undefined}
        onClick={() => {
          void copyText(text).then((copied) => {
            setState(copied ? "copied" : "failed");
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(
              () => setState("idle"),
              copied ? 2000 : 6000,
            );
          });
        }}
      >
        {state === "copied" ? "Copied" : label}
      </button>
      <span
        role="status"
        className={state === "failed" ? "md-note error" : "visually-hidden"}
      >
        {state === "copied"
          ? "Copied"
          : state === "failed"
            ? "Could not copy. Select the text and copy it yourself."
            : ""}
      </span>
    </>
  );
}

function Link({ href, children }: { href: string; children: ReactNode }) {
  const url = externalUrl(href);
  const [failed, setFailed] = useState<string | null>(null);
  if (!url) return <>{children}</>;
  return (
    <>
      <button
        type="button"
        className="md-link"
        onClick={() => {
          setFailed(null);
          // Main checks the address again and asks the owner before opening it.
          window.topsl
            .command({ type: "open-external", url })
            .catch((error: unknown) =>
              setFailed(
                error instanceof Error && error.message
                  ? error.message
                  : "Could not open this link.",
              ),
            );
        }}
      >
        {children}
        <span className="md-address"> {url}</span>
      </button>
      {failed && (
        <span role="status" className="md-note error">
          {" "}
          {failed}
        </span>
      )}
    </>
  );
}

function inline(nodes: MarkdownInline[], inLink = false): ReactNode[] {
  return nodes.map((node, key) => {
    switch (node.type) {
      case "text":
        return node.text;
      case "code":
        return <code key={key}>{node.text}</code>;
      case "break":
        return <br key={key} />;
      case "strong":
        return <strong key={key}>{inline(node.children, inLink)}</strong>;
      case "em":
        return <em key={key}>{inline(node.children, inLink)}</em>;
      case "strike":
        return <del key={key}>{inline(node.children, inLink)}</del>;
      case "link": {
        const label = inline(node.children, true);
        // Only http and https links can be opened; any other address is shown
        // beside its text so nothing is hidden behind a label.
        if (inLink || !externalUrl(node.href))
          return (
            <span key={key}>
              {label}
              {!inLink && markdownInlineText(node.children) !== node.href && (
                <span className="md-plain-address"> ({node.href})</span>
              )}
            </span>
          );
        return (
          <Link key={key} href={node.href}>
            {label}
          </Link>
        );
      }
    }
  });
}

const alertTitle: Record<MarkdownAlert, string> = {
  note: "Note",
  tip: "Tip",
  important: "Important",
  warning: "Warning",
  caution: "Caution",
};

function CodeBlock({ language, text }: { language: string; text: string }) {
  return (
    <div className="md-code">
      <div className="md-code-bar">
        <span className="md-code-language">{language || "Code"}</span>
        <CopyButton text={text} label="Copy" name="Copy code" />
      </div>
      <pre tabIndex={0} aria-label={`${language || "Code"} block`}>
        <code>{text}</code>
      </pre>
    </div>
  );
}

function blocks(list: MarkdownBlock[]): ReactNode[] {
  return list.map((block, key) => {
    switch (block.type) {
      case "heading": {
        // Thread turns sit under the screen's own headings, so start at h3.
        const Tag = `h${Math.min(6, block.level + 2)}` as "h3";
        return (
          <Tag key={key} className={`md-heading md-h${block.level}`}>
            {inline(block.children)}
          </Tag>
        );
      }
      case "paragraph":
        return <p key={key}>{inline(block.children)}</p>;
      case "code":
        return (
          <CodeBlock key={key} language={block.language} text={block.text} />
        );
      case "rule":
        return <hr key={key} />;
      case "quote":
        return (
          <blockquote
            key={key}
            className={block.alert ? `md-alert md-alert-${block.alert}` : ""}
          >
            {block.alert && (
              <p className="md-alert-title">{alertTitle[block.alert]}</p>
            )}
            {blocks(block.children)}
          </blockquote>
        );
      case "list": {
        const items = block.items.map((item, index) => (
          <li key={index} className={item.checked === null ? "" : "md-task"}>
            {item.checked !== null && (
              <input
                type="checkbox"
                checked={item.checked}
                disabled
                readOnly
                aria-label={item.checked ? "Done" : "Not done"}
              />
            )}
            {blocks(item.children)}
          </li>
        ));
        return block.ordered ? (
          <ol key={key} start={block.start}>
            {items}
          </ol>
        ) : (
          <ul key={key}>{items}</ul>
        );
      }
      case "table":
        return (
          <div
            key={key}
            className="md-table"
            role="region"
            aria-label="Table"
            tabIndex={0}
          >
            <table>
              <thead>
                <tr>
                  {block.head.map((cell, c) => (
                    <th
                      key={c}
                      scope="col"
                      style={{ textAlign: block.align[c] ?? undefined }}
                    >
                      {inline(cell)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, r) => (
                  <tr key={r}>
                    {row.map((cell, c) => (
                      <td
                        key={c}
                        style={{ textAlign: block.align[c] ?? undefined }}
                      >
                        {inline(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
    }
  });
}

/**
 * Model text shown as Markdown. Everything becomes React elements, so text is
 * always escaped; parsing is redone only when the text changes.
 */
export const Markdown = memo(function Markdown({ text }: { text: string }) {
  const tree = useMemo(() => parseMarkdown(text), [text]);
  return <>{blocks(tree)}</>;
});

/**
 * A stable handler that adds quoted text to a thread's draft and moves focus
 * to that thread's composer.
 */
export function useQuoteIntoDraft(
  key: string,
  setDraft: (value: string) => void,
) {
  const latest = useRef({ key, setDraft });
  latest.current = { key, setDraft };
  return useCallback((text: string, from: HTMLElement) => {
    const { key, setDraft } = latest.current;
    setDraft(quoteIntoDraft(drafts.get(key), text));
    const field = from
      .closest(".thread-main")
      ?.querySelector<HTMLTextAreaElement>(".thread-composer textarea");
    if (!field) return;
    // After the draft has rendered, so the caret lands under the quote.
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(field.value.length, field.value.length);
      field.scrollTop = field.scrollHeight;
    });
  }, []);
}

/** One model turn: its Markdown, with Copy message and Quote under it. */
export const ModelTurn = memo(function ModelTurn({
  text,
  onQuote,
}: {
  text: string;
  onQuote: (text: string, from: HTMLElement) => void;
}) {
  const body = useRef<HTMLDivElement>(null);
  const [note, setNote] = useState("");
  return (
    <>
      <div className="turn-text markdown" ref={body}>
        <Markdown text={text} />
      </div>
      <div className="md-actions" role="group" aria-label="Message actions">
        <CopyButton text={text} label="Copy message" />
        <button
          type="button"
          className="md-action"
          title="Quote the selected text, or the whole message if it is short"
          // Keeps the selection that is about to be quoted.
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            const selection = window.getSelection();
            const inside =
              !!selection &&
              !selection.isCollapsed &&
              !!body.current &&
              body.current.contains(selection.anchorNode) &&
              body.current.contains(selection.focusNode);
            const source = quoteSource(
              inside ? selection.toString() : "",
              text,
            );
            if (source === null) {
              setNote("Select the part to quote first.");
              return;
            }
            setNote("");
            onQuote(source, e.currentTarget);
          }}
        >
          Quote
        </button>
        <span role="status" className="md-note">
          {note}
        </span>
      </div>
    </>
  );
});
