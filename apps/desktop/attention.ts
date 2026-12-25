import type {
  App,
  BrowserWindow,
  Notification as ElectronNotification,
  PowerSaveBlocker,
} from "electron";
import {
  allowedNotices,
  attentionSnapshot,
  changesTouchThreads,
  coalesceNotices,
  defaultAttentionSettings,
  diffAttention,
  threadsWorking,
  waitingCount,
  type AttentionNotice,
  type AttentionRun,
  type AttentionSettings,
  type AttentionSnapshot,
  type AttentionTool,
} from "../../packages/domain/attention";

/** What the controller needs from Electron and the main process. */
export interface AttentionHost {
  /** The projects to read, with the names notifications are titled by. */
  projects(): Array<{ id: string; name: string }>;
  /** The other agent tools that are open now. */
  tools?(): AttentionTool[];
  settings(): AttentionSettings;
  /** Sends one command to the control service. */
  command(command: Record<string, unknown>): Promise<unknown>;
  windowFocused(): boolean;
  /** Shows a notification; `onClick` runs when the owner clicks it. */
  notify(title: string, body: string, onClick: () => void): void;
  closeNotifications(): void;
  /** The number on the Dock or launcher icon; 0 clears it. */
  setBadge(count: number): void;
  /** Asks for attention where there is no numeric badge (Windows). */
  flash(): void;
  showWindow(): void;
  publish(event: unknown): void;
  /** Starts holding the computer awake and returns the hold's ID. */
  holdAwake(): number;
  releaseAwake(id: number): void;
  now(): number;
}

/** The most projects one `coordinator-threads` command accepts. */
const MAX_PROJECTS = 500;
const THREAD_LIMIT = 100;

/**
 * Watches what waits on the owner. It reads every project's threads after
 * the service reports changes (trailing, one read at a time, starts at
 * least `interval` apart), raises notifications for what is new while the
 * window is not focused, keeps the badge at the number waiting now, and
 * holds the computer awake while the setting is on and work runs.
 */
export class AttentionController {
  private snapshot: AttentionSnapshot | null = null;
  private awaitingApproval: AttentionRun[] | null = null;
  private serviceRunning = false;
  private dirty = false;
  private reading = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastStart = -Infinity;
  private awakeHold: number | null = null;
  private badge = 0;
  private disposed = false;

  constructor(
    private readonly host: AttentionHost,
    private readonly interval = 2000,
    private readonly settle = 250,
  ) {}

  /** Takes the baseline read; nothing is raised for what already waits. */
  start(): void {
    this.dirty = true;
    this.schedule(0);
  }

  /** One event from the control service, after the main process handled it. */
  serviceEvent(event: { type?: unknown; data?: any } | null | undefined): void {
    if (this.disposed || !event) return;
    if (event.type === "changes") {
      if (!changesTouchThreads(event.data)) return;
      this.dirty = true;
      this.schedule();
    } else if (event.type === "activity") {
      this.serviceRunning = event.data?.running === true;
      const runs: unknown = event.data?.awaitingApproval;
      if (Array.isArray(runs)) {
        this.awaitingApproval = runs.filter(
          (r): r is AttentionRun =>
            typeof r?.id === "string" && typeof r?.projectId === "string",
        );
        // Approvals need no thread read; before the baseline they wait for it.
        if (this.snapshot)
          this.apply({
            ...this.snapshot,
            awaitingApproval: this.awaitingApproval,
          });
      }
      this.updateAwake();
    } else if (event.type === "state") {
      // The settings, the project list or an open tool may have changed.
      if (this.snapshot)
        this.apply({ ...this.snapshot, tools: this.host.tools?.() });
    }
  }

  /** Clears the badge, releases the hold and stops reading. Safe to repeat. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.snapshot = null;
    this.releaseAwake();
    if (this.badge) this.host.setBadge(0);
    this.badge = 0;
    this.host.closeNotifications();
  }

  private schedule(settle = this.settle): void {
    if (this.disposed || this.timer || this.reading || !this.dirty) return;
    const wait = Math.max(
      settle,
      this.lastStart + this.interval - this.host.now(),
    );
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.read();
    }, wait);
  }

  private async read(): Promise<void> {
    if (this.disposed || this.reading) return;
    this.reading = true;
    this.dirty = false;
    this.lastStart = this.host.now();
    try {
      const projects = this.host.projects().slice(0, MAX_PROJECTS);
      const lists = projects.length
        ? await this.host.command({
            type: "coordinator-threads",
            projectIds: projects.map((p) => p.id),
            limit: THREAD_LIMIT,
          })
        : [];
      if (this.disposed) return;
      this.apply({
        ...attentionSnapshot(projects, lists, this.awaitingApproval),
        tools: this.host.tools?.(),
      });
      // The service reports runs only when they change. With no report by the
      // time the baseline is read nothing waits, so the first run that does is new.
      if (!this.awaitingApproval && this.snapshot) {
        this.awaitingApproval = [];
        this.snapshot = { ...this.snapshot, awaitingApproval: [] };
      }
    } catch {
      // A failed read keeps the last one; the next change tries again.
    } finally {
      this.reading = false;
      this.schedule();
    }
  }

  private apply(current: AttentionSnapshot): void {
    const settings = this.settings();
    const raised = allowedNotices(
      diffAttention(this.snapshot, current),
      settings,
    );
    this.snapshot = current;
    this.updateBadge();
    this.updateAwake();
    if (!raised.length || this.host.windowFocused()) return;
    if (raised.some((n) => n.kind === "needs-you")) this.host.flash();
    for (const notice of coalesceNotices(raised)) this.notify(notice);
  }

  private notify(notice: AttentionNotice): void {
    this.host.notify(notice.projectName, notice.label, () => {
      if (this.disposed) return;
      this.host.showWindow();
      if (notice.projectId)
        this.host.publish({
          type: "open-thread",
          data: { projectId: notice.projectId, threadId: notice.threadId },
        });
    });
  }

  private settings(): AttentionSettings {
    return this.host.settings() ?? defaultAttentionSettings;
  }

  private updateBadge(): void {
    if (this.disposed) return;
    const count = this.settings().needsYou ? waitingCount(this.snapshot) : 0;
    if (count === this.badge) return;
    this.badge = count;
    this.host.setBadge(count);
  }

  private updateAwake(): void {
    if (this.disposed) return;
    const wanted =
      this.settings().keepAwake &&
      (this.serviceRunning || threadsWorking(this.snapshot));
    if (wanted && this.awakeHold === null)
      this.awakeHold = this.host.holdAwake();
    else if (!wanted) this.releaseAwake();
  }

  private releaseAwake(): void {
    if (this.awakeHold === null) return;
    const hold = this.awakeHold;
    this.awakeHold = null;
    this.host.releaseAwake(hold);
  }
}

/** The most notifications kept alive at once; the oldest is closed first. */
const MAX_LIVE_NOTIFICATIONS = 20;

/**
 * The host over Electron. `inert` (the isolated test profile) shows no
 * notification, sets no badge and never holds the computer awake.
 */
export function electronAttentionHost(input: {
  app: App;
  Notification: typeof ElectronNotification;
  powerSaveBlocker: PowerSaveBlocker;
  platform: NodeJS.Platform;
  inert: boolean;
  window: () => BrowserWindow | null;
  projects: AttentionHost["projects"];
  tools?: AttentionHost["tools"];
  settings: AttentionHost["settings"];
  command: AttentionHost["command"];
  publish: AttentionHost["publish"];
}): AttentionHost {
  const { app, Notification, powerSaveBlocker, platform, inert } = input;
  // Referenced here so a notification is not collected before it is clicked.
  const live = new Set<ElectronNotification>();
  const usable = () => {
    const window = input.window();
    return window && !window.isDestroyed() ? window : null;
  };
  return {
    projects: input.projects,
    tools: input.tools,
    settings: input.settings,
    command: input.command,
    publish: input.publish,
    now: () => Date.now(),
    windowFocused: () => usable()?.isFocused() ?? false,
    notify(title, body, onClick) {
      if (inert || !Notification.isSupported()) return;
      if (live.size >= MAX_LIVE_NOTIFICATIONS) {
        const oldest = live.values().next().value;
        if (oldest) {
          live.delete(oldest);
          oldest.close();
        }
      }
      const notification = new Notification({ title, body });
      live.add(notification);
      notification.on("click", () => {
        live.delete(notification);
        onClick();
      });
      notification.on("close", () => live.delete(notification));
      notification.on("failed", () => live.delete(notification));
      notification.show();
    },
    closeNotifications() {
      for (const notification of live) notification.close();
      live.clear();
    },
    setBadge(count) {
      if (inert || platform === "win32") return;
      // Linux launchers without badge support refuse; that is not an error.
      app.setBadgeCount(count);
    },
    flash() {
      const window = usable();
      if (inert || platform !== "win32" || !window || window.isFocused())
        return;
      window.flashFrame(true);
      window.once("focus", () => {
        if (!window.isDestroyed()) window.flashFrame(false);
      });
    },
    showWindow() {
      const window = usable();
      if (!window) return;
      if (window.isMinimized()) window.restore();
      window.show();
      window.focus();
    },
    holdAwake: () =>
      inert ? -1 : powerSaveBlocker.start("prevent-app-suspension"),
    releaseAwake(id) {
      if (!inert && id >= 0 && powerSaveBlocker.isStarted(id))
        powerSaveBlocker.stop(id);
    },
  };
}
