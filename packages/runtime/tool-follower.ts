import {
  titleActivity,
  toolSignals,
  toolStatusReply,
  type AgentToolActivity,
} from "../domain/tool-signals";

export interface ToolFollowed {
  /** Null while the tool has said nothing about itself. */
  activity: AgentToolActivity | null;
  /** Its last turn ended in an error. */
  failed: boolean;
  /** Its own words for what it does or waits for. */
  message: string | null;
}
/** Who said it. A hook knows more than a status report, and that more than a title. */
const ranks = { title: 0, report: 1, hook: 2 } as const;

/** Times in milliseconds; tests shorten them. */
export const toolTimes = {
  /** A better source that said nothing for this long no longer outranks others. */
  stale: 120_000,
  /** No output for this long after Escape or Ctrl+C: the tool stopped. */
  interrupted: 3_000,
  /** No output for this long: the screen for typing is drawn. */
  quiet: 1_500,
  /** A screen that never rests gets the prompt after this long. */
  restless: 20_000,
  /** After this long the prompt goes back to the owner. */
  prompt: 60_000,
  /** Between the pasted text and Enter. */
  enter: 500,
  /** Before the second Enter, for tools that can miss the first. */
  again: 1_200,
};
/** Tools that can draw their prompt box before it takes Enter. */
const slowEnter = new Set(["qwen-code", "dsh"]);

/**
 * Follows one agent tool's terminal: what it says it does, and the starting
 * prompt it has not received yet. It only listens, apart from answering the
 * status protocol's question and typing that one prompt.
 */
export class ToolFollower {
  readonly now: ToolFollowed = { activity: null, failed: false, message: null };
  /** The prompt that could not be handed over. */
  unsent: string | null = null;
  private signals = toolSignals();
  private rank = -1;
  private heardAt = 0;
  private outputAt = Date.now();
  private takesPaste = false;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private quiet?: ReturnType<typeof setTimeout>;
  /** Since when the screen could have taken the prompt but never rested. */
  private restlessAt = Date.now();
  constructor(
    private deps: {
      catalogId: string | null;
      write: (data: string) => void;
      changed: () => void;
      times?: Partial<typeof toolTimes>;
    },
    /** A starting prompt to paste; for tools that take it as an argument, none. */
    private prompt: string | null = null,
  ) {
    if (!prompt) return;
    this.later(this.times.prompt, () => this.giveUp());
  }
  private get times() {
    return { ...toolTimes, ...this.deps.times };
  }
  private later(after: number, act: () => void) {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      act();
    }, after);
    this.timers.add(timer);
    return timer;
  }
  private set(source: keyof typeof ranks, next: Partial<ToolFollowed>): void {
    const at = Date.now();
    if (ranks[source] < this.rank && at - this.heardAt < this.times.stale)
      return;
    this.rank = ranks[source];
    this.heardAt = at;
    const after = { ...this.now, ...next };
    if (this.now.activity === "waiting") this.restlessAt = at;
    if (
      after.activity === this.now.activity &&
      after.failed === this.now.failed &&
      after.message === this.now.message
    )
      return;
    Object.assign(this.now, after);
    this.deps.changed();
    // A question of the tool's own was answered: its prompt box may be next.
    if (after.activity === "ready") this.rest();
  }
  output(data: string): void {
    this.outputAt = Date.now();
    for (const signal of this.signals(data))
      if (signal.type === "query") this.deps.write(toolStatusReply);
      else if (signal.type === "paste") this.takesPaste = signal.on;
      else if (signal.type === "status")
        this.set("report", {
          activity: signal.activity,
          failed: signal.failed,
          message: signal.message,
        });
      else {
        const activity = titleActivity(
          this.deps.catalogId,
          signal.title,
          this.now.activity,
        );
        if (activity)
          this.set("title", { activity, failed: false, message: null });
      }
    this.rest();
  }
  /** What the tool's hook said. */
  hook(next: ToolFollowed): void {
    this.set("hook", next);
  }
  /** What the owner typed. */
  input(data: string): void {
    // Whoever types has taken over, and a paste would land in their text.
    // What a terminal answers by itself starts with Escape too.
    if (this.prompt && !/^\x1b[[\]PO_]/.test(data)) this.giveUp();
    if ((data === "\x1b" || data === "\x03") && this.now.activity === "working")
      this.interrupted();
  }
  /** Tools rarely report that the owner stopped them, but their screens rest. */
  private interrupted(): void {
    const heard = this.heardAt;
    const check = () => {
      if (this.now.activity !== "working" || this.heardAt !== heard) return;
      const rested = Date.now() - this.outputAt;
      if (rested < this.times.interrupted) {
        if (Date.now() - heard < this.times.prompt)
          this.later(this.times.interrupted - rested, check);
        return;
      }
      this.rank = -1;
      this.set("title", { activity: "ready", failed: false, message: null });
    };
    this.later(this.times.interrupted, check);
  }
  private rest(): void {
    if (!this.prompt) return;
    if (this.quiet) {
      clearTimeout(this.quiet);
      this.timers.delete(this.quiet);
    }
    this.quiet = this.later(this.times.quiet, () => this.offer());
    if (Date.now() - this.restlessAt >= this.times.restless) this.offer();
  }
  /** Hands the prompt over if the tool can take it now. */
  private offer(): void {
    const { prompt } = this;
    // While it asks something, Enter would be the answer.
    if (!prompt || !this.takesPaste || this.now.activity === "waiting") return;
    this.prompt = null;
    this.deps.write(`\x1b[200~${prompt}\x1b[201~`);
    const enter = () => {
      if (this.now.activity !== "waiting") this.deps.write("\r");
    };
    this.later(this.times.enter, () => {
      enter();
      if (slowEnter.has(this.deps.catalogId ?? ""))
        this.later(this.times.again, () => {
          if (this.now.activity !== "working") enter();
        });
    });
  }
  private giveUp(): void {
    if (!this.prompt) return;
    this.unsent = this.prompt;
    this.prompt = null;
    this.deps.changed();
  }
  /** The owner has seen the prompt that was not handed over. */
  dismiss(): void {
    this.unsent = null;
    this.deps.changed();
  }
  close(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
  }
}
