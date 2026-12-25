import { describe, expect, test } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  approvalArrival,
  approvalPosition,
  focusPlace,
} from "../packages/domain/approval-queue";
import { ApprovalQueue } from "../apps/desktop/renderer/components/approval-card";
import type { Approval } from "../packages/domain/types";

const a = { id: "a", title: "Run a command" };
const b = { id: "b", title: "Change files" };
const c = { id: "c", title: "Run a command" };

describe("where focus is", () => {
  test("text fields, editable regions and terminals are places where typing happens", () => {
    expect(focusPlace({ tagName: "TEXTAREA" })).toBe("text");
    expect(focusPlace({ tagName: "INPUT", type: "text" })).toBe("text");
    expect(focusPlace({ tagName: "INPUT", type: null })).toBe("text");
    expect(focusPlace({ tagName: "INPUT", type: "password" })).toBe("text");
    expect(focusPlace({ tagName: "DIV", isContentEditable: true })).toBe(
      "text",
    );
    expect(focusPlace({ tagName: "DIV", role: "textbox" })).toBe("text");
    // xterm's hidden textarea, and anything else inside a terminal.
    expect(focusPlace({ tagName: "DIV", inTerminal: true })).toBe("text");
  });

  test("buttons, checkboxes and nothing at all are free; a card is the queue", () => {
    expect(focusPlace(null)).toBe("free");
    expect(focusPlace({ tagName: "BUTTON" })).toBe("free");
    expect(focusPlace({ tagName: "INPUT", type: "checkbox" })).toBe("free");
    expect(focusPlace({ tagName: "BUTTON", inQueue: true })).toBe("queue");
  });
});

describe("a request arrives", () => {
  test("it is announced and takes focus when nothing is being typed", () => {
    expect(
      approvalArrival({
        previous: [],
        current: [a],
        focus: "free",
        decided: null,
      }),
    ).toEqual({
      announcement:
        "Approval requested: Run a command. 1 request waits for you.",
      focusId: "a",
    });
  });

  test("while the owner types it is announced and focus stays put", () => {
    const arrival = approvalArrival({
      previous: [],
      current: [a],
      focus: "text",
      decided: null,
    });
    expect(arrival.focusId).toBeNull();
    expect(arrival.announcement).toContain("Approval requested");
  });

  test("a second request does not pull focus off the card being read", () => {
    expect(
      approvalArrival({
        previous: ["a"],
        current: [a, b],
        focus: "queue",
        decided: null,
      }),
    ).toEqual({
      announcement:
        "Approval requested: Change files. 2 requests wait for you.",
      focusId: null,
    });
  });

  test("requests already waiting when a page opens are announced without moving focus", () => {
    const arrival = approvalArrival({
      previous: null,
      current: [a, b],
      focus: "free",
      decided: null,
    });
    expect(arrival.focusId).toBeNull();
    expect(arrival.announcement).toContain("2 requests wait");
  });

  test("nothing new, nothing said", () => {
    expect(
      approvalArrival({
        previous: ["a"],
        current: [a],
        focus: "free",
        decided: null,
      }),
    ).toEqual({ announcement: "", focusId: null });
  });
});

describe("after a decision", () => {
  test("focus moves to the next waiting request", () => {
    expect(
      approvalArrival({
        previous: ["a", "b", "c"],
        current: [b, c],
        focus: "free",
        decided: "a",
      }),
    ).toEqual({ announcement: "", focusId: "b" });
  });

  test("the last decision leaves nothing to focus", () => {
    expect(
      approvalArrival({
        previous: ["a"],
        current: [],
        focus: "free",
        decided: "a",
      }).focusId,
    ).toBeNull();
  });

  test("a confirmation the owner cancelled keeps the card and moves nothing", () => {
    expect(
      approvalArrival({
        previous: ["a", "b"],
        current: [a, b],
        focus: "queue",
        decided: "a",
      }).focusId,
    ).toBeNull();
  });

  test("the owner who went on to type is not interrupted", () => {
    expect(
      approvalArrival({
        previous: ["a", "b"],
        current: [b],
        focus: "text",
        decided: "a",
      }).focusId,
    ).toBeNull();
  });
});

describe("the queue as rendered", () => {
  const approval = (id: string): Approval =>
    ({
      id,
      runId: "run",
      description: `request ${id}`,
      summary: { title: "Run a command", details: [], effects: [] },
    }) as unknown as Approval;
  const html = (ids: string[]) =>
    renderToStaticMarkup(
      createElement(ApprovalQueue, {
        approvals: ids.map(approval),
        decide: () => {},
      }),
    );

  test("several requests are numbered and one is not", () => {
    expect(approvalPosition(0, 1)).toBe("");
    expect(approvalPosition(1, 3)).toBe("2 of 3");
    const many = html(["a", "b", "c"]);
    expect(many).toContain("1 of 3");
    expect(many).toContain("3 of 3");
    expect(many).toContain('aria-label="Run a command, request 2 of 3"');
    expect(html(["a"])).not.toContain("1 of 1");
  });

  test("Deny stays first, and the card itself takes focus rather than a button", () => {
    const one = html(["a"]);
    expect(one.indexOf(">Deny<")).toBeGreaterThan(0);
    expect(one.indexOf(">Deny<")).toBeLessThan(one.indexOf("allow once"));
    expect(one).toContain('tabindex="-1"');
    expect(one).not.toContain("autofocus");
  });

  test("the polite live region exists before any request does", () => {
    const none = html([]);
    expect(none).toContain('aria-live="polite"');
    expect(none).not.toContain('class="approval"');
  });
});
