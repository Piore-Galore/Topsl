import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  allowedNotices,
  attentionSnapshot,
  changesTouchThreads,
  coalesceNotices,
  defaultAttentionSettings,
  diffAttention,
  readAttentionSettings,
  threadsWorking,
  waitingCount,
  type AttentionSettings,
  type AttentionSnapshot,
  type AttentionThread,
} from "../packages/domain/attention";
import {
  AttentionController,
  electronAttentionHost,
  type AttentionHost,
} from "../apps/desktop/attention";
import { commandSchema } from "../packages/domain/commands";

const thread = (
  threadId: string,
  state: string,
  needsYou: string | null = null,
): AttentionThread => ({ threadId, state, needsYou });
const snapshot = (
  threads: AttentionThread[],
  awaitingApproval: AttentionSnapshot["awaitingApproval"] = [],
  projectId = "p1",
): AttentionSnapshot => ({
  projects: [
    {
      projectId,
      projectName: `Project ${projectId}`,
      needsYou: threads.filter((t) => t.needsYou).length,
      threads,
    },
  ],
  awaitingApproval,
});

describe("diffAttention", () => {
  it("raises nothing for the first read", () => {
    expect(
      diffAttention(null, snapshot([thread("session:a", "blocked", "Decide")])),
    ).toEqual([]);
  });
  it("raises a wait once, and again only after it cleared", () => {
    const running = snapshot([thread("session:a", "running")]);
    const waiting = snapshot([
      thread("session:a", "awaiting-acceptance", "Accept"),
    ]);
    expect(diffAttention(running, waiting)).toEqual([
      {
        projectId: "p1",
        projectName: "Project p1",
        threadId: "session:a",
        kind: "needs-you",
        label: "Accept",
      },
    ]);
    expect(diffAttention(waiting, waiting)).toEqual([]);
    expect(diffAttention(waiting, running)).toEqual([]);
    expect(diffAttention(running, waiting)).toHaveLength(1);
  });
  it("raises a changed wait as a new one", () => {
    const notices = diffAttention(
      snapshot([thread("session:a", "blocked", "Decide")]),
      snapshot([thread("session:a", "awaiting-acceptance", "Accept")]),
    );
    expect(notices.map((n) => n.label)).toEqual(["Accept"]);
  });
  it("raises finished only for work that was running and now waits on nobody", () => {
    const before = snapshot([
      thread("session:a", "running"),
      thread("loop:b", "active"),
      thread("session:c", "paused"),
      thread("session:d", "running"),
    ]);
    const after = snapshot([
      thread("session:a", "completed"),
      thread("loop:b", "stopped"),
      thread("session:c", "completed"),
      thread("session:d", "accepted", "Apply"),
    ]);
    expect(
      diffAttention(before, after).map((n) => [n.threadId, n.kind, n.label]),
    ).toEqual([
      ["session:a", "finished", "Finished"],
      ["loop:b", "finished", "Stopped"],
      ["session:d", "needs-you", "Apply"],
    ]);
    expect(diffAttention(after, after)).toEqual([]);
  });
  it("treats a project seen for the first time as a baseline", () => {
    const first = snapshot([thread("session:a", "running")]);
    const both: AttentionSnapshot = {
      projects: [
        ...first.projects,
        ...snapshot([thread("session:z", "blocked", "Decide")], [], "p2")
          .projects,
      ],
      awaitingApproval: [],
    };
    expect(diffAttention(first, both)).toEqual([]);
  });
  it("raises a run that newly awaits approval, after the run list is known", () => {
    const run = { id: "r1", projectId: "p1" };
    expect(diffAttention(snapshot([], null), snapshot([], [run]))).toEqual([]);
    expect(diffAttention(snapshot([], []), snapshot([], [run]))).toEqual([
      {
        projectId: "p1",
        projectName: "Project p1",
        threadId: null,
        kind: "needs-you",
        label: "Approve",
      },
    ]);
    expect(diffAttention(snapshot([], [run]), snapshot([], [run]))).toEqual([]);
  });
});

describe("other agent tools", () => {
  const tool = (
    activity: "working" | "waiting" | "ready" | null,
    failed = false,
    id = "t",
  ) => ({ id, projectId: "p1", name: "Gemini CLI", activity, failed });
  const open = (...tools: ReturnType<typeof tool>[]) => ({
    ...snapshot([]),
    tools,
  });
  const raised = (before: AttentionSnapshot, after: AttentionSnapshot) =>
    diffAttention(before, after).map((n) => [n.kind, n.label]);
  it("raises a tool that waits, and one that finished its work", () => {
    expect(raised(open(tool("working")), open(tool("waiting")))).toEqual([
      ["needs-you", "Gemini CLI is waiting for you"],
    ]);
    expect(raised(open(tool("working")), open(tool("ready")))).toEqual([
      ["finished", "Gemini CLI is done"],
    ]);
    expect(raised(open(tool("working")), open(tool("ready", true)))).toEqual([
      ["finished", "Gemini CLI stopped with an error"],
    ]);
    // One that opens with a question, such as a sign-in.
    expect(raised(open(), open(tool("waiting")))).toHaveLength(1);
  });
  it("stays silent for the first read, an unchanged wait and a tool that never worked", () => {
    expect(raised(snapshot([]), open(tool("waiting")))).toEqual([]);
    expect(raised(open(tool("waiting")), open(tool("waiting")))).toEqual([]);
    expect(raised(open(tool(null)), open(tool("ready")))).toEqual([]);
    expect(raised(open(tool("waiting")), open(tool("ready")))).toEqual([]);
    expect(raised(open(tool("working")), open())).toEqual([]);
  });
  it("counts waiting tools and holds the computer awake for working ones", () => {
    expect(waitingCount(open(tool("waiting"), tool("working")))).toBe(1);
    expect(threadsWorking(open(tool("working")))).toBe(true);
    expect(threadsWorking(open(tool("waiting"), tool("ready")))).toBe(false);
  });
});

describe("attention counts and settings", () => {
  it("counts every waiting thread and approval", () => {
    const current = snapshot(
      [thread("session:a", "blocked", "Decide")],
      [{ id: "r1", projectId: "p1" }],
    );
    current.projects[0].needsYou = 4; // waiting threads beyond the listed ones
    expect(waitingCount(current)).toBe(5);
    expect(waitingCount(null)).toBe(0);
  });
  it("counts work as running only when it does not wait on the owner", () => {
    expect(threadsWorking(snapshot([thread("s", "running")]))).toBe(true);
    expect(threadsWorking(snapshot([thread("s", "monitoring")]))).toBe(true);
    expect(threadsWorking(snapshot([thread("s", "running", "Choose")]))).toBe(
      false,
    );
    expect(
      threadsWorking(
        snapshot(
          [thread("s", "awaiting-acceptance", "Accept")],
          [{ id: "r", projectId: "p1" }],
        ),
      ),
    ).toBe(false);
    expect(threadsWorking(snapshot([thread("s", "waiting")]))).toBe(false);
  });
  it("coalesces more than three notices into one summary", () => {
    const notice = (i: number, projectId = "p1") => ({
      projectId,
      projectName: `Project ${projectId}`,
      threadId: `session:${i}`,
      kind: (i % 2 ? "needs-you" : "finished") as "needs-you" | "finished",
      label: i % 2 ? "Accept" : "Finished",
    });
    const three = [1, 2, 3].map((i) => notice(i));
    expect(coalesceNotices(three)).toBe(three);
    expect(coalesceNotices([1, 2, 3, 4].map((i) => notice(i)))).toEqual([
      {
        projectId: "p1",
        projectName: "Project p1",
        threadId: null,
        kind: "needs-you",
        label: "2 sessions need you, 2 finished",
      },
    ]);
    expect(
      coalesceNotices([notice(1), notice(3), notice(5), notice(7, "p2")]),
    ).toEqual([
      {
        projectId: null,
        projectName: "Topsl",
        threadId: null,
        kind: "needs-you",
        label: "4 sessions need you",
      },
    ]);
  });
  it("defaults to notify on, keep awake off, and filters by setting", () => {
    expect(readAttentionSettings(undefined)).toEqual({
      needsYou: true,
      finished: true,
      keepAwake: false,
    });
    expect(
      readAttentionSettings({ needsYou: false, keepAwake: "yes" }),
    ).toEqual({ needsYou: false, finished: true, keepAwake: false });
    const notices = diffAttention(
      snapshot([thread("a", "running"), thread("b", "running")]),
      snapshot([thread("a", "completed"), thread("b", "blocked", "Decide")]),
    );
    expect(
      allowedNotices(notices, {
        ...defaultAttentionSettings,
        finished: false,
      }).map((n) => n.kind),
    ).toEqual(["needs-you"]);
  });
  it("accepts the settings command and refuses a partial one", () => {
    expect(
      commandSchema.safeParse({
        type: "attention-settings-set",
        needsYou: true,
        finished: false,
        keepAwake: true,
      }).success,
    ).toBe(true);
    expect(
      commandSchema.safeParse({
        type: "attention-settings-set",
        needsYou: true,
      }).success,
    ).toBe(false);
  });
  it("skips change pages that cannot alter a thread", () => {
    expect(changesTouchThreads({ events: [{ kind: "message" }] })).toBe(false);
    expect(changesTouchThreads({ events: [{ kind: "goal" }] })).toBe(true);
    expect(changesTouchThreads({})).toBe(true);
  });
  it("reads a coordinator-threads reply without trusting its shape", () => {
    expect(
      attentionSnapshot(
        [{ id: "p1", name: "Atlas" }],
        [
          {
            projectId: "p1",
            needsYou: 2,
            threads: [
              { threadId: "session:a", state: "blocked", needsYou: "Decide" },
              { state: "running" },
            ],
          },
          { projectId: "gone", threads: [] },
        ],
        null,
      ),
    ).toEqual({
      projects: [
        {
          projectId: "p1",
          projectName: "Atlas",
          needsYou: 2,
          threads: [
            { threadId: "session:a", state: "blocked", needsYou: "Decide" },
          ],
        },
      ],
      awaitingApproval: null,
    });
  });
});

describe("AttentionController", () => {
  let lists: any[];
  let settings: AttentionSettings;
  let focused: boolean;
  let calls: string[];
  let clicks: Array<() => void>;
  let commands: number;
  let pendingRead: (() => void) | null;
  let holdReads: boolean;
  let host: AttentionHost;
  const list = (...threads: AttentionThread[]) => [
    {
      projectId: "p1",
      needsYou: threads.filter((t) => t.needsYou).length,
      threads,
    },
  ];
  beforeEach(() => {
    vi.useFakeTimers();
    lists = list(thread("session:a", "running"));
    settings = { ...defaultAttentionSettings };
    focused = false;
    calls = [];
    clicks = [];
    commands = 0;
    pendingRead = null;
    holdReads = false;
    let holds = 0;
    host = {
      projects: () => [{ id: "p1", name: "Atlas" }],
      settings: () => settings,
      command: (command) => {
        commands++;
        expect(command).toMatchObject({
          type: "coordinator-threads",
          projectIds: ["p1"],
        });
        const reply = lists;
        return holdReads
          ? new Promise((resolve) => (pendingRead = () => resolve(reply)))
          : Promise.resolve(reply);
      },
      windowFocused: () => focused,
      notify: (title, body, onClick) => {
        calls.push(`notify:${title}:${body}`);
        clicks.push(onClick);
      },
      closeNotifications: () => calls.push("close-notifications"),
      setBadge: (count) => calls.push(`badge:${count}`),
      flash: () => calls.push("flash"),
      showWindow: () => calls.push("show"),
      publish: (event) => calls.push(`publish:${JSON.stringify(event)}`),
      holdAwake: () => {
        calls.push("hold");
        return ++holds;
      },
      releaseAwake: (id) => calls.push(`release:${id}`),
      now: () => Date.now(),
    };
  });
  afterEach(() => vi.useRealTimers());
  const changed = (controller: AttentionController) =>
    controller.serviceEvent({
      type: "changes",
      data: { events: [{ kind: "goal", projectId: "p1" }] },
    });
  const baseline = async () => {
    const controller = new AttentionController(host);
    controller.start();
    await vi.advanceTimersByTimeAsync(0);
    return controller;
  };

  it("raises the first approval after unlock although the service had reported no runs before", async () => {
    const controller = await baseline();
    controller.serviceEvent({
      type: "activity",
      data: {
        running: true,
        awaitingApproval: [{ id: "r1", projectId: "p1" }],
      },
    });
    expect(calls.filter((c) => c.startsWith("notify"))).toEqual([
      "notify:Atlas:Approve",
    ]);
  });

  it("notifies once for a new wait, with only the label, and opens it on click", async () => {
    lists = list(thread("session:a", "blocked", "Decide"));
    const controller = await baseline();
    // The baseline raises nothing but does set the badge.
    expect(calls).toEqual(["badge:1"]);
    lists = list(
      thread("session:a", "blocked", "Decide"),
      thread("session:b", "awaiting-acceptance", "Accept"),
    );
    changed(controller);
    await vi.advanceTimersByTimeAsync(2000);
    expect(calls).toEqual([
      "badge:1",
      "badge:2",
      "flash",
      "notify:Atlas:Accept",
    ]);
    changed(controller);
    await vi.advanceTimersByTimeAsync(2000);
    expect(calls.filter((c) => c.startsWith("notify"))).toHaveLength(1);
    clicks[0]();
    expect(calls.slice(-2)).toEqual([
      "show",
      'publish:{"type":"open-thread","data":{"projectId":"p1","threadId":"session:b"}}',
    ]);
  });
  it("stays quiet while the window is focused but keeps the badge current", async () => {
    const controller = await baseline();
    focused = true;
    lists = list(thread("session:a", "blocked", "Decide"));
    changed(controller);
    await vi.advanceTimersByTimeAsync(2000);
    expect(calls).toEqual(["badge:1"]);
  });
  it("reads at most once per interval, one at a time, and reads again after a burst", async () => {
    const controller = await baseline();
    expect(commands).toBe(1);
    for (let i = 0; i < 20; i++) {
      changed(controller);
      await vi.advanceTimersByTimeAsync(50);
    }
    expect(commands).toBe(1);
    holdReads = true;
    await vi.advanceTimersByTimeAsync(1000);
    expect(commands).toBe(2);
    changed(controller);
    await vi.advanceTimersByTimeAsync(5000);
    // The second read has not answered, so no third starts.
    expect(commands).toBe(2);
    holdReads = false;
    pendingRead!();
    await vi.advanceTimersByTimeAsync(250);
    expect(commands).toBe(3);
    controller.serviceEvent({
      type: "changes",
      data: { events: [{ kind: "message", projectId: "p1" }] },
    });
    await vi.advanceTimersByTimeAsync(5000);
    expect(commands).toBe(3);
  });
  it("summarises a burst of more than three notices", async () => {
    const controller = await baseline();
    lists = list(
      ...["a", "b", "c", "d"].map((id) =>
        thread(`session:${id}`, "blocked", "Decide"),
      ),
    );
    changed(controller);
    await vi.advanceTimersByTimeAsync(2000);
    expect(calls.filter((c) => c.startsWith("notify"))).toEqual([
      "notify:Atlas:4 sessions need you",
    ]);
    clicks[0]();
    expect(calls.at(-1)).toBe(
      'publish:{"type":"open-thread","data":{"projectId":"p1","threadId":null}}',
    );
  });
  it("respects the notification settings and hides the badge when off", async () => {
    settings = { needsYou: false, finished: false, keepAwake: false };
    const controller = await baseline();
    lists = list(thread("session:a", "blocked", "Decide"));
    changed(controller);
    await vi.advanceTimersByTimeAsync(2000);
    lists = list(thread("session:a", "running"));
    changed(controller);
    await vi.advanceTimersByTimeAsync(2000);
    lists = list(thread("session:a", "completed"));
    changed(controller);
    await vi.advanceTimersByTimeAsync(2000);
    expect(calls).toEqual([]);
  });
  it("notifies for a run that newly awaits approval", async () => {
    const controller = await baseline();
    controller.serviceEvent({
      type: "activity",
      data: { active: false, running: false, awaitingApproval: [] },
    });
    controller.serviceEvent({
      type: "activity",
      data: {
        active: true,
        running: false,
        awaitingApproval: [{ id: "r1", projectId: "p1" }],
      },
    });
    expect(calls).toEqual(["badge:1", "flash", "notify:Atlas:Approve"]);
  });
  it("holds the computer awake only while on and running, and releases once", async () => {
    lists = list(thread("session:a", "discussion"));
    const controller = await baseline();
    const activity = (running: boolean, awaiting = 0) =>
      controller.serviceEvent({
        type: "activity",
        data: {
          active: running || awaiting > 0,
          running,
          awaitingApproval: Array.from({ length: awaiting }, (_, i) => ({
            id: `r${i}`,
            projectId: "p1",
          })),
        },
      });
    focused = true;
    activity(true);
    expect(calls).toEqual([]); // the setting is off
    settings = { ...settings, keepAwake: true };
    controller.serviceEvent({ type: "state" });
    controller.serviceEvent({ type: "state" });
    expect(calls).toEqual(["hold"]);
    // Only an approval is pending: not running.
    activity(false, 1);
    expect(calls).toEqual(["hold", "badge:1", "release:1"]);
    activity(false, 1);
    activity(true);
    expect(calls.slice(3)).toEqual(["badge:0", "hold"]);
    settings = { ...settings, keepAwake: false };
    controller.serviceEvent({ type: "state" });
    controller.serviceEvent({ type: "state" });
    expect(calls.slice(5)).toEqual(["release:2"]);
    settings = { ...settings, keepAwake: true };
    controller.serviceEvent({ type: "state" });
    controller.dispose();
    controller.dispose();
    expect(calls.slice(6)).toEqual([
      "hold",
      "release:3",
      "close-notifications",
    ]);
  });
  it("clears the badge and stops reading when disposed", async () => {
    lists = list(thread("session:a", "blocked", "Decide"));
    const controller = await baseline();
    changed(controller);
    controller.dispose();
    await vi.advanceTimersByTimeAsync(5000);
    changed(controller);
    await vi.advanceTimersByTimeAsync(5000);
    expect(commands).toBe(1);
    expect(calls).toEqual(["badge:1", "badge:0", "close-notifications"]);
  });
  it("keeps the last read when a read fails", async () => {
    const controller = await baseline();
    const command = host.command;
    host.command = () => Promise.reject(new Error("stopped"));
    changed(controller);
    await vi.advanceTimersByTimeAsync(2000);
    host.command = command;
    lists = list(thread("session:a", "completed"));
    changed(controller);
    await vi.advanceTimersByTimeAsync(2000);
    expect(calls).toEqual(["notify:Atlas:Finished"]);
  });
});

describe("electronAttentionHost", () => {
  const electron = (inert: boolean, platform: NodeJS.Platform = "darwin") => {
    const calls: string[] = [];
    const shown: any[] = [];
    class FakeNotification {
      static isSupported = () => true;
      handlers: Record<string, () => void> = {};
      constructor(public options: { title: string; body: string }) {}
      on(name: string, handler: () => void) {
        this.handlers[name] = handler;
        return this;
      }
      show() {
        calls.push(`show:${this.options.title}:${this.options.body}`);
        shown.push(this);
      }
      close() {
        calls.push("close");
      }
    }
    const window = {
      isDestroyed: () => false,
      isFocused: () => false,
      isMinimized: () => false,
      show: () => calls.push("window-show"),
      focus: () => calls.push("window-focus"),
      flashFrame: (on: boolean) => calls.push(`flash:${on}`),
      once: () => {},
    };
    let started = false;
    const host = electronAttentionHost({
      app: { setBadgeCount: (n: number) => calls.push(`badge:${n}`) } as any,
      Notification: FakeNotification as any,
      powerSaveBlocker: {
        start: (kind: string) => {
          calls.push(`start:${kind}`);
          started = true;
          return 7;
        },
        isStarted: () => started,
        stop: () => {
          calls.push("stop");
          started = false;
        },
      } as any,
      platform,
      inert,
      window: () => window as any,
      projects: () => [],
      settings: () => defaultAttentionSettings,
      command: async () => [],
      publish: () => {},
    });
    return { host, calls, shown };
  };
  it("does nothing visible in the isolated test profile", () => {
    const { host, calls } = electron(true);
    host.notify("Atlas", "Accept", () => {});
    host.setBadge(3);
    host.flash();
    host.releaseAwake(host.holdAwake());
    expect(calls).toEqual([]);
  });
  it("keeps a notification until it is clicked or closed", () => {
    const { host, calls, shown } = electron(false);
    let clicked = 0;
    host.notify("Atlas", "Accept", () => clicked++);
    host.notify("Atlas", "Finished", () => {});
    shown[0].handlers.click();
    expect(clicked).toBe(1);
    host.closeNotifications();
    // Only the one still live is closed.
    expect(calls).toEqual([
      "show:Atlas:Accept",
      "show:Atlas:Finished",
      "close",
    ]);
  });
  it("uses the badge on macOS and Linux and the taskbar flash on Windows", () => {
    const mac = electron(false);
    mac.host.setBadge(2);
    mac.host.flash();
    expect(mac.calls).toEqual(["badge:2"]);
    const windows = electron(false, "win32");
    windows.host.setBadge(2);
    windows.host.flash();
    expect(windows.calls).toEqual(["flash:true"]);
  });
  it("stops the blocker only while it is started", () => {
    const { host, calls } = electron(false);
    const id = host.holdAwake();
    host.releaseAwake(id);
    host.releaseAwake(id);
    expect(calls).toEqual(["start:prevent-app-suspension", "stop"]);
  });
});
