import { useEffect, useRef, useState } from "react";
import type { AppState } from "../../../../packages/domain/types";
import type { Command } from "../../../../packages/domain/commands";
import {
  setupFacts,
  setupProgress,
  setupShown,
  setupStatusText,
  setupSteps,
  type SetupAction,
} from "../../../../packages/domain/setup-steps";
import { ActionButton } from "./action-button";
import "../styles/first-run.css";

type Act = (command: Command) => Promise<any>;

/** The app state a page was given, or the window's own copy of it. */
function useAppState(given: AppState | undefined): AppState | null {
  const [own, setOwn] = useState<AppState | null>(null);
  useEffect(() => {
    if (given) return;
    let live = true;
    window.topsl
      .command({ type: "state" })
      .then((value: AppState) => live && setOwn(value))
      .catch(() => {});
    const unsubscribe = window.topsl.subscribe((event) => {
      if (event.type === "state" && event.data) setOwn(event.data);
    });
    return () => {
      live = false;
      unsubscribe?.();
    };
  }, [!given]);
  return given ?? own;
}

interface Readings {
  /** The key the readings were taken for. */
  key: string;
  engineReady: boolean | null;
  sessions: number | null;
}

/**
 * The two facts the app state does not hold: whether a connected CLI has a
 * current qualification, and how many Topsl sessions exist. Both are plain
 * reads. A failed read is reported as unknown, never as done or not done.
 */
function useReadings(
  state: AppState | null,
  engineGiven: boolean | null | undefined,
  active: boolean,
): Readings | null {
  const [readings, setReadings] = useState<Readings | null>(null);
  const [tick, setTick] = useState(0);
  const connected = (state?.installations ?? [])
    .filter((i) => i.trusted && i.compatibility === "compatible")
    .map((i) => i.id);
  const projects = (state?.projects ?? []).map((p) => p.id);
  const key = JSON.stringify([connected, projects, engineGiven]);
  const ticket = useRef(0);
  useEffect(() => {
    if (!state || state.locked || !active) return;
    const mine = ++ticket.current;
    void (async () => {
      let engineReady: boolean | null = engineGiven ?? false;
      if (engineGiven === undefined && connected.length)
        try {
          const statuses = await Promise.all(
            connected.map((id) =>
              window.topsl.command({ type: "runtime-qualification-query", id }),
            ),
          );
          engineReady = statuses.some((s: any) => s?.state === "current");
        } catch {
          engineReady = null;
        }
      let sessions: number | null = 0;
      if (projects.length)
        try {
          const lists: Array<{ total: number }> = await window.topsl.command({
            type: "coordinator-threads",
            projectIds: projects.slice(0, 500),
            limit: 1,
          });
          sessions = lists.reduce((sum, list) => sum + (list.total ?? 0), 0);
        } catch {
          sessions = null;
        }
      if (mine === ticket.current) setReadings({ key, engineReady, sessions });
    })();
  }, [key, tick, active, !state || state.locked]);
  useEffect(() => {
    if (!active) return;
    // A qualification or a first session changes neither list above, so
    // read again shortly after the service reports any change.
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = window.topsl.subscribe((event) => {
      if ((event.type !== "state" && event.type !== "changes") || timer) return;
      timer = setTimeout(() => {
        timer = null;
        setTick((value) => value + 1);
      }, 2000);
    });
    return () => {
      if (timer) clearTimeout(timer);
      unsubscribe?.();
    };
  }, [active]);
  return readings;
}

/**
 * The first-run steps in order, each with its state, one sentence and the
 * control that completes it. It runs nothing by itself: trusting an
 * executable or a folder still asks in Topsl's own dialog. Shown while a
 * step remains; the owner can collapse it or hide it, and Settings brings
 * it back.
 */
export function SetupChecklist({
  state: given,
  act,
  projectId = null,
  engineReady,
  openProviders,
  addProject,
  openProject,
  compact = false,
}: {
  /** Absent on a page that holds no app state; the checklist then reads it. */
  state?: AppState;
  act?: Act;
  /** The project this page is about. */
  projectId?: string | null;
  /**
   * From a page that read the project's coordinating routes: true, false, or
   * null while it has not. Absent: the checklist reads each connected CLI's
   * qualification instead.
   */
  engineReady?: boolean | null;
  openProviders?: (() => void) | null;
  addProject?: () => void;
  /** Opens a project's New session page. */
  openProject?: (id: string) => void;
  /**
   * Starts collapsed to its progress and next step, for a page whose own
   * content comes first, such as New session's message box.
   */
  compact?: boolean;
}) {
  const state = useAppState(given);
  const dismissed = state?.setup?.dismissed ?? true;
  const [error, setError] = useState("");
  const [finished, setFinished] = useState(false);
  const readings = useReadings(
    state,
    engineReady,
    !!state && !state.locked && !dismissed && !finished,
  );
  const steps =
    state && readings
      ? setupSteps(
          setupFacts(state, {
            selectedProjectId: projectId,
            engineReady: readings.engineReady,
            sessions: readings.sessions,
          }),
        )
      : null;
  const complete = !!steps && steps.every((step) => step.status === "done");
  useEffect(() => {
    // Once every step is done the readings stop, so a finished owner pays
    // for no further queries on these pages.
    if (complete) setFinished(true);
  }, [complete]);
  if (!state || state.locked || !steps || !setupShown(steps, dismissed))
    return null;
  async function run(command: Command) {
    setError("");
    if (act) return void (await act(command));
    try {
      await window.topsl.command(command);
    } catch (e: any) {
      setError(e?.message ?? String(e));
    }
  }
  function control(action: SetupAction) {
    if (action.kind === "command")
      return (
        <ActionButton
          className="primary"
          onClick={() => void run(action.command)}
        >
          {action.label}
        </ActionButton>
      );
    const handler =
      action.kind === "open-providers"
        ? openProviders
        : action.kind === "add-project"
          ? addProject
          : openProject && action.projectId !== projectId
            ? () => openProject(action.projectId)
            : null;
    return handler ? (
      <button type="button" className="primary" onClick={() => handler()}>
        {action.label}
      </button>
    ) : null;
  }
  const next = steps.find((step) => step.status === "current");
  return (
    <details className="setup-checklist" open={!compact}>
      <summary>
        <span className="setup-title">Set up Topsl</span>
        <span className="muted">
          {setupProgress(steps)}
          {compact && next && ` · Next: ${next.title}`}
        </span>
      </summary>
      <ol aria-label="Setup steps">
        {steps.map((step) => (
          <li
            key={step.id}
            className={`setup-step ${step.status}`}
            aria-current={step.status === "current" ? "step" : undefined}
          >
            <span className="setup-status">{setupStatusText[step.status]}</span>
            <div>
              <strong>{step.title}</strong>
              <p>{step.sentence}</p>
              {step.status === "current" && step.action && (
                <div className="actions">{control(step.action)}</div>
              )}
            </div>
          </li>
        ))}
      </ol>
      {error && <p role="alert">{error}</p>}
      <div className="actions setup-footer">
        <span className="muted">
          Topsl runs none of these steps by itself. You can bring this list back
          from Settings.
        </span>
        <ActionButton
          onClick={() => void run({ type: "setup-dismiss", dismissed: true })}
        >
          Hide setup steps
        </ActionButton>
      </div>
    </details>
  );
}

/** Settings: brings the dismissed checklist back. */
export function SetupStepsSetting({
  state,
  act,
}: {
  state: AppState;
  act: Act;
}) {
  const dismissed = !!state.setup?.dismissed;
  return (
    <section className="settings-card" id="setup-steps">
      <h2>Setup steps</h2>
      <p>
        {dismissed
          ? "The setup steps are hidden."
          : "The setup steps show on Projects and on New session until every step is done."}
      </p>
      <div className="actions">
        <ActionButton
          disabled={!dismissed}
          onClick={() => void act({ type: "setup-dismiss", dismissed: false })}
        >
          Show setup steps
        </ActionButton>
      </div>
    </section>
  );
}
