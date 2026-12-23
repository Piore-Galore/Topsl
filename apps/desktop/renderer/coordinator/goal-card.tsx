import { useState } from "react";
import { DiffFileList, NoteItem } from "../components/diff-view";
import { CommitLine, GoalCommit } from "../components/goal-commit";
import { drafts, useDraft } from "../state/drafts";
import {
  appendToDraft,
  composeDiffNotes,
  currentDiffNotes,
  diffNotesKey,
  earlierDiffNotes,
  parseDiffNotes,
  removeDiffNote,
  saveDiffNote,
  serializeDiffNotes,
  type DiffNote,
} from "../../../../packages/domain/diff-notes";
import { MemberCard, RoleEditor, teamLine } from "./role-editor";
import {
  CheckFields,
  checksFrom,
  emptyCheck,
  endedGoal,
  label,
  newCommandId,
  stateTone,
  type CheckDraft,
  type Run,
} from "./shared";

export type GoalPane = "team" | "plan" | "review" | "checks" | "changes";

/** Roles shown on a goal's team line: the built-in three and any that ran. */
const shownRoles = (view: any) =>
  view.groups.filter(
    (x: any) =>
      view.rounds.some((r: any) => r.roleId === x.roleId) ||
      ["coordinator", "reviewer", "implementer"].includes(x.roleId),
  );

/** Undecided findings in the goal's review rounds. */
export const openFindings = (view: any) =>
  view.rounds
    .filter((r: any) => r.kind === "review")
    .flatMap((r: any) => r.findings)
    .filter((f: any) => f.disposition === "open").length;

/** Goal controls: pause or resume, and stop, while the goal has not ended. */
export function GoalControls({
  view,
  projectId,
  run,
}: {
  view: any;
  projectId: string;
  run: Run;
}) {
  const g = view.goal;
  if (endedGoal(g.state)) return null;
  const control = (action: "pause" | "resume" | "stop") =>
    void run(`${action}-${g.id}`, {
      type: "orchestration-control",
      projectId,
      goalId: g.id,
      action,
      commandId: newCommandId(),
    });
  return (
    <div
      className="actions goal-controls"
      role="group"
      aria-label="Goal controls"
    >
      {g.state === "paused" ? (
        <button type="button" onClick={() => control("resume")}>
          Resume
        </button>
      ) : (
        <button type="button" onClick={() => control("pause")}>
          Pause
        </button>
      )}
      <button type="button" onClick={() => control("stop")}>
        Stop goal
      </button>
    </div>
  );
}

/**
 * One goal as the coordinators' turn in the thread: its state, a one-line
 * team summary, the coordinators' answer, and only the decisions that wait
 * on the owner (docs/UX_Cleanup_Plan.md §1). Its controls, plan, team and
 * results live in the session's Work, Team and Results panes.
 */
export function GoalCard({
  view,
  run,
  onPane,
}: {
  view: any;
  run: Run;
  onPane: (pane: GoalPane, goalId: string) => void;
}) {
  const g = view.goal;
  const [checkPlans, setCheckPlans] = useState<any[]>([]);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const current = view.rounds.filter((r: any) => r.active).at(-1);
  const awaiting = view.rounds.filter((r: any) => r.stage === "awaiting-user");
  const stuck = view.rounds.filter((r: any) => r.stage === "blocked");
  const findings = openFindings(view);
  return (
    <article
      className="goal-card turn coordinators"
      aria-label={`Goal ${g.objective}`}
    >
      <header className="turn-header">
        <span className="turn-author">Coordinators</span>
        <strong className={`badge ${stateTone[g.state] ?? ""}`}>
          {label(g.state)}
        </strong>
        <span className="muted">{g.detail}</span>
      </header>
      <p className="team-line">
        {shownRoles(view)
          .map((x: any) => `${x.title}: ${teamLine(x.group, x.assignments)}`)
          .join(" · ")}{" "}
        <button
          type="button"
          className="link"
          onClick={() => onPane("team", g.id)}
        >
          Team
        </button>
      </p>
      {shownRoles(view)
        .filter((x: any) => x.group.conflicts.length > 0)
        .map((x: any) => (
          <p key={x.roleId} role="status">
            {x.title}: {x.group.conflicts.join(" ")}
          </p>
        ))}
      {current && (
        <p className="round-progress">
          {label(current.roleId)} · {label(current.kind)}
          {current.taskKey ? ` · ${current.taskKey}` : ""}: {current.progress}{" "}
          <button
            type="button"
            className="link"
            onClick={() => onPane("plan", g.id)}
          >
            Work
          </button>
        </p>
      )}
      {view.rounds
        .filter((r: any) => r.active)
        .flatMap((r: any) => r.members)
        .filter((m: any) => m.uncertainRunId)
        .map((m: any) => (
          <p key={m.memberId} className="session-attention">
            <span>
              {m.memberId}: its turn's outcome is unknown (Topsl may have
              restarted while it ran). The goal waits until you inspect and
              reconcile it.
            </span>
            <button
              type="button"
              onClick={() =>
                void run(`reconcile-${m.uncertainRunId}`, {
                  type: "run-reconcile",
                  id: m.uncertainRunId,
                })
              }
            >
              Inspect & reconcile
            </button>
          </p>
        ))}
      {g.synthesis && <div className="synthesis">{g.synthesis}</div>}

      {awaiting.map((r: any) => (
        <section key={r.id} className="decision" aria-label="Choose a proposal">
          <h3>Needs you: choose a proposal</h3>
          <p>
            The coordinators did not agree. Choose one attributed proposal to
            continue; the others and any dissent stay recorded.
          </p>
          <div className="actions wrap">
            {r.contributions
              .filter(
                (c: any) =>
                  c.validation.state === "valid" && c.phase !== "endorsement",
              )
              .map((c: any) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() =>
                    void run(`branch-${c.id}`, {
                      type: "orchestration-branch-choose",
                      goalId: g.id,
                      roundId: r.id,
                      contributionId: c.id,
                      commandId: newCommandId(),
                    })
                  }
                >
                  Use {c.memberId}'s {c.phase} proposal:{" "}
                  {c.summary?.slice(0, 120)}
                </button>
              ))}
          </div>
        </section>
      ))}
      {[...awaiting, ...stuck].map((r: any) => (
        <p key={`restart-${r.id}`} className="decision-inline">
          {label(r.roleId)} {label(r.kind)} round is{" "}
          {label(r.stage).toLowerCase()}
          {r.detail ? `: ${r.detail}` : "."}{" "}
          <button
            type="button"
            onClick={() =>
              void run(`restart-${r.id}`, {
                type: "orchestration-round-restart",
                goalId: g.id,
                roundId: r.id,
                commandId: newCommandId(),
              })
            }
          >
            Restart this round
          </button>
        </p>
      ))}

      {g.state === "blocked" && view.conflicts.length > 0 && (
        <section className="decision" aria-label="Integration conflicts">
          <h3>Needs you: integration conflicts ({view.conflicts.length})</h3>
          <p className="muted">
            These files were changed differently by more than one member. Choose
            one member's whole version of each file; no text is merged. The
            result is integrated again and the review group and required checks
            cover it anew.
          </p>
          <ul>
            {view.conflicts.map((c: any) => (
              <li key={c.path}>
                <fieldset>
                  <legend>{c.path}</legend>
                  {c.options.map((o: any) => (
                    <label key={o.candidateId}>
                      <input
                        type="radio"
                        name={`${g.id}:${c.path}`}
                        checked={choices[c.path] === o.candidateId}
                        onChange={() =>
                          setChoices((current) => ({
                            ...current,
                            [c.path]: o.candidateId,
                          }))
                        }
                      />{" "}
                      {o.memberId}'s version
                      {o.taskKey ? ` (task ${o.taskKey})` : ""}
                    </label>
                  ))}
                </fieldset>
              </li>
            ))}
          </ul>
          <button
            type="button"
            disabled={
              !Object.keys(choices).some((path) =>
                view.conflicts.some((c: any) => c.path === path),
              )
            }
            onClick={() =>
              void run(`resolve-${g.id}`, {
                type: "orchestration-conflict-resolve",
                goalId: g.id,
                resolutions: Object.entries(choices)
                  .filter(([path]) =>
                    view.conflicts.some((c: any) => c.path === path),
                  )
                  .map(([path, candidateId]) => ({ path, candidateId })),
                commandId: newCommandId(),
              })
            }
          >
            Use the chosen versions
          </button>
        </section>
      )}

      {view.review?.result === "blocked" && (
        <section className="decision" aria-label="Review findings">
          <h3>Needs you: the review group found problems</h3>
          <p>
            {findings} {findings === 1 ? "finding is" : "findings are"} open.
            Decide each one in the review pane, or start a bounded repair.
          </p>
          <div className="actions">
            <button type="button" onClick={() => onPane("review", g.id)}>
              Open findings
            </button>
            <button
              type="button"
              onClick={() =>
                void run(`repair-${g.id}`, {
                  type: "orchestration-repair",
                  goalId: g.id,
                  commandId: newCommandId(),
                })
              }
            >
              Start a bounded repair
            </button>
          </div>
        </section>
      )}

      {g.state === "checking" && (
        <section className="decision" aria-label="Run required checks">
          <h3>
            {failedChecks(view).length
              ? "Needs you: a required check failed"
              : "Needs you: run the required checks"}
          </h3>
          <p>{view.checks.detail}</p>
          {failedChecks(view).length > 0 && <p>{checkFailureAdvice}</p>}
          <div className="actions wrap">
            <button
              type="button"
              onClick={async () => {
                const plans: any = await run(`checks-${g.id}`, {
                  type: "orchestration-checks-preview",
                  goalId: g.id,
                });
                if (plans) setCheckPlans(plans);
              }}
            >
              Prepare checks for this candidate
            </button>
            {checkPlans
              .filter((p: any) => p.candidateId === g.candidateId)
              .map((p: any) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={async () => {
                    const applied = await run(`check-${p.id}`, {
                      type: "orchestration-check-apply",
                      id: p.id,
                    });
                    // A failed or declined run keeps its button for another try.
                    if (!applied) return;
                    setCheckPlans((current) =>
                      current.filter((x: any) => x.id !== p.id),
                    );
                  }}
                >
                  Run {p.definition.label}…
                </button>
              ))}
          </div>
        </section>
      )}

      {g.state === "awaiting-acceptance" && (
        <section className="decision" aria-label="Accept the candidate">
          <h3>Needs you: accept the candidate</h3>
          <p>
            The review group is satisfied
            {view.checks.required.length ? " and the required checks pass" : ""}
            . Accepting records your decision; the project folder is not
            changed.
          </p>
          <div className="actions">
            <button
              type="button"
              className="primary"
              onClick={() =>
                void run(`accept-${g.id}`, {
                  type: "orchestration-accept",
                  goalId: g.id,
                  commandId: newCommandId(),
                })
              }
            >
              Accept candidate…
            </button>
            <button type="button" onClick={() => onPane("changes", g.id)}>
              Review changes
            </button>
          </div>
        </section>
      )}

      {g.state === "accepted" &&
        g.baselineCandidateId &&
        (!view.application || view.application.state === "refused") && (
          <section
            className="decision"
            aria-label="Apply to the project folder"
          >
            <h3>Accepted. Apply it to the project folder?</h3>
            <p className="muted">
              Topsl writes the accepted files only when the folder has no
              uncommitted or untracked changes and still matches the goal's
              starting point. Applying commits nothing; you can commit the
              applied files afterwards.
            </p>
            <button
              type="button"
              onClick={() =>
                void run(`apply-${g.id}`, {
                  type: "orchestration-apply",
                  goalId: g.id,
                  commandId: newCommandId(),
                })
              }
            >
              Apply to project folder…
            </button>
          </section>
        )}
      {view.application && (
        <p role="status">
          <strong>Project folder: {label(view.application.state)}</strong> ·{" "}
          {view.application.detail}
        </p>
      )}
      {view.application?.state === "applied" &&
        (view.application.commit ? (
          <CommitLine commit={view.application.commit} />
        ) : (
          <GoalCommit goalId={g.id} />
        ))}
    </article>
  );
}

/** The goal's team: every role's members, with the editor for one role. */
export function TeamPane({
  view,
  snapshot,
  projectId,
  run,
  editing,
  onEdit,
}: {
  view: any;
  snapshot: any;
  projectId: string;
  run: Run;
  editing: string | null;
  onEdit: (roleId: string | null) => void;
}) {
  const g = view.goal;
  const role =
    editing && snapshot.roles.find((r: any) => r.role.id === editing);
  const group =
    editing && view.groups.find((x: any) => x.roleId === editing)?.group;
  return (
    <div className="pane-section">
      <ul className="team-summary">
        {view.groups.map((x: any) => (
          <li key={x.roleId}>
            <strong>{x.title}:</strong> {teamLine(x.group, x.assignments)}{" "}
            <button type="button" onClick={() => onEdit(x.roleId)}>
              Edit
            </button>
          </li>
        ))}
      </ul>
      {role && group && (
        <RoleEditor
          key={`${g.id}:${editing}`}
          projectId={projectId}
          goalId={g.id}
          role={role.role}
          group={group}
          routes={snapshot.routes}
          policyLimit={snapshot.policy.maxMembersPerRole}
          run={run}
          onClose={() => onEdit(null)}
        />
      )}
    </div>
  );
}

/** The plan and the rounds that produced and worked it. */
/** An agent job's state, in the owner's words. */
const jobStateWords: Record<string, string> = {
  requested: "waiting for the plan to be agreed",
  admitted: "in the plan",
  completed: "completed",
  blocked: "blocked",
  cancelled: "cancelled",
};

export function PlanPane({ view }: { view: any }) {
  const rounds = view.rounds
    .filter(
      (r: any) => r.active || r.stage === "blocked" || r.kind === "review",
    )
    .slice(-6);
  return (
    <div className="pane-section">
      {view.plan ? (
        <section aria-label="Plan">
          <h3>
            Plan revision {view.plan.revision}:{" "}
            {view.actions.filter((a: any) => a.state === "completed").length} of{" "}
            {view.actions.length} tasks completed
          </h3>
          <ul>
            {view.plan.tasks.map((t: any) => {
              const a = view.actions.find((x: any) => x.taskKey === t.key);
              return (
                <li key={t.key}>
                  {t.title} · {t.roleId} · {a?.state ?? "unknown"}
                  {t.dependencies.length
                    ? ` · after ${t.dependencies.join(", ")}`
                    : ""}
                  {a?.detail && <div className="muted">{a.detail}</div>}
                </li>
              );
            })}
          </ul>
        </section>
      ) : (
        <p className="muted">No plan is agreed yet.</p>
      )}
      {view.agentJobs?.length > 0 && (
        <section aria-label="Agent jobs">
          <h3>Agent jobs</h3>
          <ul>
            {view.agentJobs.map((j: any) => (
              <li key={j.id}>
                {j.title} · {label(j.kind)} for {j.roleId} ·{" "}
                {jobStateWords[j.state] ?? j.state}
                <div className="muted">
                  Requested by {j.parentMemberId}
                  {j.state === "requested" ? "" : ` · task ${j.taskKey}`}
                  {j.detail ? ` · ${j.detail}` : ""}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {rounds.map((r: any) => (
        <section key={r.id} aria-label={`${r.roleId} round`}>
          <h3>
            {label(r.roleId)} · {label(r.kind)}
            {r.taskKey ? ` · ${r.taskKey}` : ""}
          </h3>
          <p>{r.progress}</p>
          {r.kind === "coordination" && (
            <p className="muted">
              Decision rule: {r.threshold} of {r.electorate} endorsements.
            </p>
          )}
          <ul className="member-cards">
            {r.members.map((m: any) => (
              <MemberCard key={m.memberId} member={m} />
            ))}
          </ul>
          {r.endorsements.length > 0 && (
            <p>
              Endorsements:{" "}
              {r.endorsements
                .map(
                  (e: any) =>
                    `${e.memberId} ${e.stance}${e.implied ? " (by matching proposal)" : ""}`,
                )
                .join("; ")}
            </p>
          )}
        </section>
      ))}
    </div>
  );
}

/** Review findings, each decided with its own rationale. */
export function ReviewPane({ view, run }: { view: any; run: Run }) {
  const g = view.goal;
  const [rationale, setRationale] = useState<Record<string, string>>({});
  const reviews = view.rounds.filter((r: any) => r.kind === "review");
  if (!reviews.length)
    return (
      <p className="muted">
        The review group has not reviewed a candidate yet.
      </p>
    );
  return (
    <div className="pane-section">
      {view.review && (
        <p role="status">Review: {label(view.review.result ?? "pending")}</p>
      )}
      {reviews.map((r: any) => (
        <section key={r.id} aria-label={`Review round ${r.id}`}>
          <h3>Review · {r.progress}</h3>
          {!r.findings.length && <p className="muted">No findings.</p>}
          <ul className="findings">
            {r.findings.map((f: any) => (
              <li key={f.key}>
                <strong>{f.severity}</strong> {f.file}:{f.line} {f.title} ·{" "}
                {f.disposition}
                <div className="muted">
                  Reported by{" "}
                  {f.observations.map((o: any) => o.memberId).join(", ")}
                  {f.silentMemberIds.length
                    ? `; not mentioned by ${f.silentMemberIds.join(", ")} (omission is not resolution)`
                    : ""}
                </div>
                <label>
                  Rationale for {f.title}{" "}
                  <input
                    value={rationale[f.key] ?? ""}
                    onChange={(e) =>
                      setRationale((current) => ({
                        ...current,
                        [f.key]: e.target.value,
                      }))
                    }
                  />
                </label>
                <div className="actions wrap">
                  {["substantiated", "duplicate", "unsupported", "waived"].map(
                    (d) => (
                      <button
                        key={d}
                        type="button"
                        disabled={!rationale[f.key]?.trim()}
                        onClick={() =>
                          void run(`finding-${f.key}`, {
                            type: "orchestration-finding-decide",
                            goalId: g.id,
                            findingKey: f.key,
                            disposition: d as any,
                            rationale: rationale[f.key],
                            commandId: newCommandId(),
                          })
                        }
                      >
                        {label(d)}
                      </button>
                    ),
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Required checks: their results, and the definition until work starts. */
export function ChecksPane({ view, run }: { view: any; run: Run }) {
  const g = view.goal;
  const [draft, setDraft] = useState<CheckDraft>(emptyCheck);
  const editable =
    g.kind === "code" &&
    !view.rounds.some((r: any) => r.kind === "work") &&
    !endedGoal(g.state);
  if (g.kind !== "code")
    return <p className="muted">Information goals have no required checks.</p>;
  return (
    <section className="pane-section" aria-label="Required checks">
      {view.checks.required.length ? (
        <>
          <p>{view.checks.detail}</p>
          <ul>
            {view.checks.results.map((c: any) => (
              <li key={c.definitionId}>
                {c.label} · {c.result ?? "not run"} on the current candidate
              </li>
            ))}
          </ul>
          {failedChecks(view).length > 0 && (
            <p role="note">{checkFailureAdvice}</p>
          )}
        </>
      ) : (
        <p className="muted">
          No required checks; acceptance rests on the review group.
        </p>
      )}
      {editable && (
        <details>
          <summary>Set this goal's required check</summary>
          <p className="muted">
            Checks are fixed once implementation starts. Leave the executable
            empty to remove them.
          </p>
          <CheckFields draft={draft} setDraft={setDraft} />
          <button
            type="button"
            onClick={() =>
              void run(`checks-set-${g.id}`, {
                type: "orchestration-checks-set",
                goalId: g.id,
                checks: checksFrom(draft),
                commandId: newCommandId(),
              })
            }
          >
            Save required check
          </button>
        </details>
      )}
    </section>
  );
}

/** Required checks that ran on the current candidate and did not pass. */
const failedChecks = (view: any): any[] =>
  (view.checks?.results ?? []).filter(
    (c: any) => c.result && c.result !== "passed",
  );
/**
 * What the owner can do about a failed required check (W3-10). A session
 * goal is not repaired from a failing check yet (docs/Topsl_Design.md §18),
 * so this says how to move on rather than leave the goal waiting.
 */
const checkFailureAdvice =
  "This candidate cannot be accepted while a required check fails. Running the check again re-runs the same candidate. To change the code, stop this goal and send a Work message that says what to fix; a new goal starts from the latest accepted result.";

/**
 * The owner's notes on the diff, kept with the window's other drafts. They
 * become message text only when the owner adds them to the composer, and are
 * sent only when the owner sends that message.
 */
function useGoalNotes(g: any) {
  const [stored, setStored] = useDraft(diffNotesKey(g.projectId, g.id));
  const [status, setStatus] = useState("");
  const notes = parseDiffNotes(stored);
  const update = (next: DiffNote[]) => setStored(serializeDiffNotes(next));
  const current = currentDiffNotes(notes, g.candidateId);
  return {
    current,
    earlier: earlierDiffNotes(notes, g.candidateId),
    status,
    save: (note: DiffNote) => {
      setStatus("");
      update(saveDiffNote(notes, note));
    },
    remove: (id: string) => {
      setStatus("");
      update(removeDiffNote(notes, id));
    },
    addToMessage: () => {
      if (!current.length) return;
      // The session's composer draft; a goal's conversation is its session.
      const composer = `${g.projectId}:session:${g.conversationId}`;
      drafts.set(
        composer,
        appendToDraft(drafts.get(composer), composeDiffNotes(current)),
      );
      update(earlierDiffNotes(notes, g.candidateId));
      setStatus(
        `${current.length} ${current.length === 1 ? "note" : "notes"} added to the message. Review it, then send it yourself.`,
      );
      requestAnimationFrame(() => {
        const field = document.querySelector<HTMLTextAreaElement>(
          ".thread-composer textarea",
        );
        if (!field) return;
        field.focus();
        field.setSelectionRange(field.value.length, field.value.length);
      });
    },
  };
}

/** What the goal changed: its candidate, choices made, and the folder outcome. */
export function ChangesPane({ view }: { view: any }) {
  const g = view.goal;
  const notes = useGoalNotes(g);
  return (
    <div className="pane-section">
      {g.kind === "information" ? (
        <p className="muted">
          Information goals produce the coordinators' answer, not file changes.
        </p>
      ) : g.candidateId ? (
        <>
          <p>
            Integrated candidate <code>{g.candidateId}</code>
            {g.acceptance
              ? `, accepted ${new Date(g.acceptance.at).toLocaleString()}`
              : ""}
            .
          </p>
          {view.candidateChanges && (
            <section aria-label="Changed files">
              <h3>
                {view.candidateChanges.length
                  ? `Changed files (${view.candidateChanges.length})`
                  : "No files changed"}
              </h3>
              {view.candidateChanges.length > 0 && (
                <>
                  <p className="muted">
                    Open a file to see its lines. Notes you add stay here until
                    you add them to a message.
                  </p>
                  <DiffFileList
                    files={view.candidateChanges}
                    sourceKey={`${g.baselineCandidateId}:${g.candidateId}`}
                    load={(path) =>
                      window.topsl
                        .command({
                          type: "orchestration-candidate-diff",
                          goalId: g.id,
                          path,
                        })
                        .then((result: any) => result.file)
                    }
                    notes={{
                      candidateId: g.candidateId,
                      notes: notes.current,
                      onSave: notes.save,
                      onRemove: notes.remove,
                    }}
                  />
                  {notes.current.length > 0 && (
                    <div className="diff-notes-bar">
                      <button type="button" onClick={notes.addToMessage}>
                        Add {notes.current.length}{" "}
                        {notes.current.length === 1 ? "note" : "notes"} to
                        message
                      </button>
                      <span className="muted">
                        Nothing is sent until you send the message.
                      </span>
                    </div>
                  )}
                  {notes.status && <p role="status">{notes.status}</p>}
                </>
              )}
              {notes.earlier.length > 0 && (
                <section
                  className="diff-notes"
                  aria-label="Notes on an earlier version"
                >
                  <h4>Notes on an earlier version ({notes.earlier.length})</h4>
                  <p className="muted">
                    The files changed since these were written, so their line
                    numbers may no longer match. They are not added to a
                    message.
                  </p>
                  {notes.earlier.map((n) => (
                    <NoteItem
                      key={n.id}
                      note={n}
                      where={`${n.path}:${n.line}`}
                      onRemove={notes.remove}
                    />
                  ))}
                </section>
              )}
            </section>
          )}
        </>
      ) : (
        <p className="muted">No integrated candidate yet.</p>
      )}
      {view.resolutions.length > 0 && (
        <section aria-label="Conflict choices">
          <h3>Your conflict choices</h3>
          <ul>
            {view.resolutions.map((r: any) => (
              <li key={r.path}>
                {r.path} · {r.candidateId}
              </li>
            ))}
          </ul>
        </section>
      )}
      {view.application && (
        <section aria-label="Project folder">
          <h3>Project folder: {label(view.application.state)}</h3>
          <p className="muted">{view.application.detail}</p>
          {view.application.commit && (
            <CommitLine commit={view.application.commit} />
          )}
          <ul>
            {view.application.files.map((f: any) => (
              <li key={f.path}>
                {f.change}: {f.path}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
