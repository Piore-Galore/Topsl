import { useState } from "react";
import type { Command } from "../../../../packages/domain/commands";
import type { AppState } from "../../../../packages/domain/types";
import {
  agentToolActivityLabel,
  agentToolDefaults,
  agentToolOpening,
  agentToolPermissionLabels,
  agentToolPromptLimit,
  agentToolSummary,
  agentToolTerminalLabel,
  type AgentToolCopy,
  type AgentToolDefaults,
  type AgentToolPast,
  type AgentToolPermission,
  type AgentToolTerminal,
  type AgentToolUsage,
  type AgentToolView,
} from "../../../../packages/domain/agent-tools";
import {
  toolsWithLimits,
  type ToolLimitWindow,
} from "../../../../packages/domain/tool-limits";
import { ActionButton } from "./action-button";
import { Badge } from "./atlas";
import { copyText } from "../state/clipboard";
import "../styles/agent-tools.css";

type Act = (command: Command) => Promise<any>;

/** Opens a tool in a project; null when the owner declined or it failed. */
export async function openAgentTool(
  act: Act,
  projectId: string,
  toolId: string,
  /** `project`, `new-copy` or a copy's id; without one, the default place. */
  place?: string,
  /** What it starts to work on. */
  prompt?: string,
): Promise<AgentToolTerminal | null> {
  const opened = await act({
    type: "agent-tool-open",
    projectId,
    toolId,
    place,
    prompt: prompt?.trim() ? prompt : undefined,
  });
  return opened ?? null;
}

/** Tools left open when Topsl stopped, each holding its project's folder. */
export function UnresolvedAgentTools({
  terminals,
  act,
}: {
  terminals: AgentToolTerminal[];
  act: Act;
}) {
  return terminals
    .filter((terminal) => terminal.state === "uncertain")
    .map((terminal) => (
      <p key={terminal.id} className="agent-tool-left">
        {terminal.name} was open when Topsl stopped, so nothing else can work in{" "}
        {terminal.copyId ? "its copy" : "this folder"} yet.{" "}
        <ActionButton
          onClick={() =>
            void act({ type: "agent-tool-reconcile", id: terminal.id })
          }
        >
          Confirm {terminal.name} has ended…
        </ActionButton>
      </p>
    ));
}

/** Provider tools' row for opening another agent tool in this project. */
export function AgentToolLauncher({
  state,
  projectId,
  trusted,
  act,
  opened,
  changes,
  openProviders,
}: {
  state: AppState;
  projectId: string;
  trusted: boolean;
  act: Act;
  opened: (terminal: AgentToolTerminal) => void;
  /** Shows what changed in a copy. */
  changes: (copyId: string) => void;
  openProviders: () => void;
}) {
  const [choice, setChoice] = useState("");
  const [place, setPlace] = useState("default");
  const [prompt, setPrompt] = useState("");
  const tools = state.agentTools?.tools ?? [];
  const copyFirst = state.agentTools?.defaults.place === "new-copy";
  const copies = (state.agentTools?.copies ?? []).filter(
    (copy) => copy.projectId === projectId,
  );
  // A copy that was removed is no longer a place to open anything.
  const where =
    ["project", "new-copy"].includes(place) ||
    copies.some((copy) => copy.id === place)
      ? place
      : "default";
  const selected = tools.find((tool) => tool.id === choice);
  return (
    <section className="agent-tool-launcher" aria-label="Other agent tools">
      <div className="runtime-bar">
        <label>
          Other agent tool
          <select
            value={selected?.id ?? ""}
            disabled={!tools.length}
            onChange={(event) => setChoice(event.target.value)}
          >
            <option value="">
              {tools.length ? "Choose a tool" : "None found on this computer"}
            </option>
            {tools.map((tool) => (
              <option key={tool.id} value={tool.id}>
                {tool.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Works in
          <select
            value={where}
            disabled={!tools.length}
            onChange={(event) => setPlace(event.target.value)}
          >
            <option value="default">
              {copyFirst
                ? "A new copy if the project uses Git"
                : "The project folder"}
            </option>
            {copyFirst && <option value="project">The project folder</option>}
            <option value="new-copy">A new copy (Git worktree)</option>
            {copies.map((copy) => (
              <option key={copy.id} value={copy.id}>
                {copy.branch}
              </option>
            ))}
          </select>
        </label>
        <div className="actions wrap">
          <ActionButton
            disabled={!selected || !trusted}
            onClick={async () => {
              if (!selected) return;
              const terminal = await openAgentTool(
                act,
                projectId,
                selected.id,
                where === "default" ? undefined : where,
                prompt,
              );
              if (!terminal) return;
              opened(terminal);
              setPlace("default");
              setPrompt("");
            }}
          >
            {selected ? `Open ${selected.name}` : "Open tool"}
          </ActionButton>
          <ActionButton onClick={openProviders}>Manage tools</ActionButton>
        </div>
      </div>
      {selected && (
        <label className="agent-tool-prompt">
          Start with a prompt (optional)
          <textarea
            rows={2}
            maxLength={agentToolPromptLimit}
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
          />
        </label>
      )}
      <p className="muted tiny">
        {selected
          ? agentToolOpening(selected, state.agentTools?.shell ?? null)
          : agentToolSummary}
        {(where === "new-copy" || (where === "default" && copyFirst)) &&
          " A new copy starts from the last commit, on a branch of its own, so several tools can work at once. Uncommitted changes stay in the project folder."}
      </p>
      <AgentToolCopies copies={copies} act={act} changes={changes} />
      <EarlierSessions
        sessions={(state.agentTools?.past ?? []).filter(
          (past) => past.projectId === projectId,
        )}
        copies={copies}
        disabled={!trusted}
        act={act}
        opened={opened}
      />
      <UnresolvedAgentTools
        terminals={(state.agentTools?.terminals ?? []).filter(
          (terminal) => terminal.projectId === projectId,
        )}
        act={act}
      />
    </section>
  );
}

/** The copies tools work in, each with its branch to merge from. */
function AgentToolCopies({
  copies,
  act,
  changes,
}: {
  copies: AgentToolCopy[];
  act: Act;
  changes: (copyId: string) => void;
}) {
  const [copied, setCopied] = useState("");
  if (!copies.length) return null;
  return (
    <details className="agent-tool-copies">
      <summary>
        {copies.length === 1 ? "1 copy" : `${copies.length} copies`} for tools
      </summary>
      <p className="tiny">
        Topsl never merges them: commit in the copy, then merge its branch with
        Git.
      </p>
      <ul className="agent-tool-list" aria-label="Copies for tools">
        {copies.map((copy) => (
          <li key={copy.id}>
            <div>
              <strong>{copy.branch}</strong>
              {copy.state === "creating" && <Badge>Not finished</Badge>}
              <code className="path">{copy.folder}</code>
            </div>
            <div className="actions wrap">
              {copy.state === "ready" && (
                <ActionButton
                  aria-label={`Show changes in ${copy.branch}`}
                  onClick={() => changes(copy.id)}
                >
                  Show changes
                </ActionButton>
              )}
              <ActionButton
                aria-label={`Copy the folder path of ${copy.branch}`}
                onClick={async () =>
                  setCopied((await copyText(copy.folder)) ? copy.id : "")
                }
              >
                {copied === copy.id ? "Copied" : "Copy path"}
              </ActionButton>
              <ActionButton
                aria-label={`Remove the copy ${copy.branch}`}
                onClick={() =>
                  void act({
                    type: "agent-tool-copy-remove",
                    projectId: copy.projectId,
                    id: copy.id,
                  })
                }
              >
                Remove…
              </ActionButton>
            </div>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Sessions that ended, to go on with where they worked. */
function EarlierSessions({
  sessions,
  copies,
  disabled,
  act,
  opened,
}: {
  sessions: AgentToolPast[];
  copies: AgentToolCopy[];
  disabled: boolean;
  act: Act;
  opened: (terminal: AgentToolTerminal) => void;
}) {
  if (!sessions.length) return null;
  return (
    <details className="agent-tool-copies">
      <summary>
        {sessions.length === 1
          ? "1 earlier session"
          : `${sessions.length} earlier sessions`}{" "}
        in tools
      </summary>
      <ul className="agent-tool-list" aria-label="Earlier sessions in tools">
        {sessions.map((past) => {
          const ended = new Date(past.endedAt).toLocaleString();
          return (
            <li key={past.id}>
              <div>
                <strong>{past.name}</strong>{" "}
                <span className="muted tiny">
                  ended {ended} ·{" "}
                  {copies.find((copy) => copy.id === past.copyId)?.branch ??
                    "project folder"}
                </span>
              </div>
              <ActionButton
                disabled={disabled}
                aria-label={`Go on with the ${past.name} session that ended ${ended}`}
                onClick={async () => {
                  const terminal = await act({
                    type: "agent-tool-resume",
                    projectId: past.projectId,
                    id: past.id,
                  });
                  if (terminal) opened(terminal);
                }}
              >
                Open again
              </ActionButton>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

/** What the tool on screen says it does, and what Topsl could not do for it. */
export function AgentToolStatus({
  state,
  terminalId,
  act,
}: {
  state: AppState;
  terminalId: string;
  act: Act;
}) {
  const [copied, setCopied] = useState("");
  const terminal = state.agentTools?.terminals.find(
    (open) => open.id === terminalId && open.state === "running",
  );
  if (!terminal) return null;
  const doing = agentToolActivityLabel(terminal);
  const { unsentPrompt, message, notice } = terminal;
  return (
    <div className="agent-tool-status">
      <p role="status" data-activity={terminal.activity ?? "unknown"}>
        {doing && (
          <>
            <strong>{doing}</strong>
            {message && <span className="muted"> · {message}</span>}
          </>
        )}
      </p>
      {notice && <p className="muted tiny">{notice}</p>}
      {unsentPrompt && (
        <div className="agent-tool-unsent" role="alert">
          <p>
            {terminal.name} didn't take your prompt. Copy it and paste it once
            the tool is ready.
          </p>
          <pre>{unsentPrompt}</pre>
          <div className="actions wrap">
            <ActionButton
              onClick={async () =>
                setCopied((await copyText(unsentPrompt)) ? unsentPrompt : "")
              }
            >
              {copied === unsentPrompt ? "Copied" : "Copy prompt"}
            </ActionButton>
            <ActionButton
              onClick={() =>
                void act({ type: "agent-tool-prompt-dismiss", id: terminal.id })
              }
            >
              Dismiss
            </ActionButton>
          </div>
        </div>
      )}
    </div>
  );
}

/** How a tool starts: what it asks, and which environment it gets. */
function AgentToolChoices({
  tool,
  shell,
  act,
}: {
  tool: AgentToolView;
  shell: string | null;
  act: Act;
}) {
  return (
    <div className="agent-tool-choices">
      <label>
        Permission prompts
        <select
          aria-label={`Permission prompts for ${tool.name}`}
          value={tool.permissions}
          disabled={tool.permissionChoices.length < 2}
          title={
            tool.permissionChoices.length < 2
              ? "Topsl knows no argument that changes this tool's prompts"
              : undefined
          }
          onChange={(event) =>
            void act({
              type: "agent-tool-set",
              id: tool.id,
              permissions: event.target.value as AgentToolPermission,
            })
          }
        >
          {tool.permissionChoices.map((choice) => (
            <option key={choice} value={choice}>
              {agentToolPermissionLabels[choice]}
            </option>
          ))}
        </select>
      </label>
      {(shell || tool.environment === "shell") && (
        <label>
          Environment
          <select
            aria-label={`Environment for ${tool.name}`}
            value={tool.environment}
            onChange={(event) =>
              void act({
                type: "agent-tool-set",
                id: tool.id,
                environment: event.target.value as "topsl" | "shell",
              })
            }
          >
            <option value="topsl">Topsl's, without API keys</option>
            <option value="shell">
              My {shell ?? "login"} shell's, with its API keys
            </option>
          </select>
        </label>
      )}
    </div>
  );
}

/** How every tool opens that has no choice of its own. */
function AgentToolDefaultChoices({
  state,
  act,
}: {
  state: AppState;
  act: Act;
}) {
  const defaults = state.agentTools?.defaults ?? agentToolDefaults,
    shell = state.agentTools?.shell ?? null;
  const set = (change: Partial<AgentToolDefaults>) =>
    void act({ type: "agent-tool-defaults-set", ...change });
  const check = (
    key: "trustFolders" | "statusHooks" | "askEach",
    label: string,
    detail: string,
  ) => (
    <div>
      <label className="checkbox">
        <input
          type="checkbox"
          checked={defaults[key]}
          aria-describedby={`agent-tool-${key}`}
          onChange={(event) => set({ [key]: event.target.checked })}
        />{" "}
        {label}
      </label>
      <p className="muted tiny" id={`agent-tool-${key}`}>
        {detail}
      </p>
    </div>
  );
  return (
    <fieldset className="agent-tool-defaults">
      <legend>How tools open</legend>
      <div className="agent-tool-choices">
        <label>
          Permission prompts
          <select
            value={defaults.permissions}
            onChange={(event) =>
              set({ permissions: event.target.value as "own" | "none" })
            }
          >
            <option value="none">No prompts, where a tool can</option>
            <option value="own">As each tool is set up</option>
          </select>
        </label>
        <label>
          Works in
          <select
            value={defaults.place}
            onChange={(event) =>
              set({ place: event.target.value as "project" | "new-copy" })
            }
          >
            <option value="new-copy">
              A new copy, if the project uses Git
            </option>
            <option value="project">The project folder</option>
          </select>
        </label>
        {shell && (
          <label>
            Environment
            <select
              value={defaults.environment}
              onChange={(event) =>
                set({ environment: event.target.value as "topsl" | "shell" })
              }
            >
              <option value="shell">
                My {shell} shell's, with its API keys
              </option>
              <option value="topsl">Topsl's, without API keys</option>
            </select>
          </label>
        )}
      </div>
      {check(
        "trustFolders",
        "Mark the folder as trusted in the tool's own settings",
        "Tools with such a list then don't ask when they open there. Topsl removes the entry when it removes a copy.",
      )}
      {check(
        "statusHooks",
        "Add Topsl's status hook to the tools' own settings",
        "It tells Topsl when a tool works, waits for you or is done, and which session to open again. It does nothing outside Topsl. Turning this off removes it.",
      )}
      {check(
        "askEach",
        "Ask before each program opens for the first time",
        "Topsl shows the program and how it will work, and asks again when either changes. Otherwise tools open at once.",
      )}
    </fieldset>
  );
}

const limitText = ({ label, usedPercent, resetsAt }: ToolLimitWindow) =>
  [
    `${label}: ${usedPercent}% used`,
    ...(resetsAt ? [`resets ${new Date(resetsAt).toLocaleString()}`] : []),
  ].join(", ");
/** How much of the tools' plans is used, as their services say. */
function AgentToolPlanLimits({ state, act }: { state: AppState; act: Act }) {
  const defaults = state.agentTools?.defaults ?? agentToolDefaults,
    limits = state.agentTools?.limits ?? [],
    listed = (state.agentTools?.tools ?? []).filter(
      ({ catalogId }) => catalogId && toolsWithLimits.includes(catalogId),
    ),
    gemini = listed.some(({ catalogId }) => catalogId === "gemini");
  const [asked, setAsked] = useState(false);
  if (!listed.length) return null;
  const check = (
    key: "planLimits" | "geminiLimits",
    label: string,
    detail: string,
  ) => (
    <div>
      <label className="checkbox">
        <input
          type="checkbox"
          checked={defaults[key]}
          aria-describedby={`agent-tool-${key}`}
          onChange={(event) =>
            void act({
              type: "agent-tool-defaults-set",
              [key]: event.target.checked,
            })
          }
        />{" "}
        {label}
      </label>
      <p className="muted tiny" id={`agent-tool-${key}`}>
        {detail}
      </p>
    </div>
  );
  return (
    <div className="agent-tool-usage">
      <ActionButton
        onClick={async () => {
          await act({ type: "agent-tools-limits" });
          setAsked(true);
        }}
      >
        Read plan limits
      </ActionButton>
      <p className="muted tiny">
        Topsl asks each tool's own command, or its service with the sign-in the
        tool stored or an API key from your shell. A sign-in goes only to its
        own service. Topsl doesn't keep or change it. Your system may ask
        whether Topsl can use its keychain.
      </p>
      {check(
        "planLimits",
        "Keep plan limits up to date",
        "Topsl reads them every 15 minutes while it is open, without the keychain. The sidebar shows a limit once 80% is used.",
      )}
      {gemini &&
        check(
          "geminiLimits",
          "Include Gemini CLI, against Google's terms",
          "Google says that using Gemini CLI's sign-in from other software violates its terms, and that it may suspend or close the account.",
        )}
      <div role="status">
        {limits.length ? (
          <table>
            <caption>Plan limits, as each service reports them</caption>
            <thead>
              <tr>
                {["Tool", "Plan", "Used", "Read"].map((name) => (
                  <th key={name} scope="col">
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {limits.map((tool) => (
                <tr key={tool.catalogId}>
                  <th scope="row">{tool.name}</th>
                  <td>{tool.plan ?? "Not reported"}</td>
                  <td>
                    {tool.windows.map((window) => (
                      <div key={window.label}>{limitText(window)}</div>
                    ))}
                    {tool.balance && <div>{tool.balance} left</div>}
                    {tool.problem && (
                      <div className="muted">{tool.problem}</div>
                    )}
                    {!tool.problem && !tool.windows.length && !tool.balance && (
                      <div>No limit reported</div>
                    )}
                  </td>
                  <td>
                    {tool.readAt
                      ? new Date(tool.readAt).toLocaleTimeString()
                      : "Not yet"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          asked && <p className="muted">There was nothing to read.</p>
        )}
      </div>
    </div>
  );
}

/** What OpenCode and Muse recorded about their own usage, read on request. */
function AgentToolUsageReport({ act }: { act: Act }) {
  const [usage, setUsage] = useState<AgentToolUsage[] | null>(null);
  const count = (value: number) => value.toLocaleString();
  return (
    <div className="agent-tool-usage">
      <ActionButton
        onClick={async () =>
          setUsage((await act({ type: "agent-tools-usage" })) ?? null)
        }
      >
        Read recorded usage
      </ActionButton>
      <span className="muted tiny">
        {" "}
        OpenCode and Muse keep a record on this computer. Topsl reads only that.
      </span>
      {usage && (
        <div role="status">
          {usage.length ? (
            <table>
              <caption>Sessions used in the last 30 days</caption>
              <thead>
                <tr>
                  {[
                    "Tool",
                    "Sessions",
                    "Input tokens",
                    "Output tokens",
                    "Cost",
                  ].map((name) => (
                    <th key={name} scope="col">
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {usage.map((tool) => (
                  <tr key={tool.catalogId}>
                    <th scope="row">{tool.name}</th>
                    {tool.problem ? (
                      <td colSpan={4}>Not readable: {tool.problem}</td>
                    ) : (
                      <>
                        <td>{count(tool.sessions)}</td>
                        <td>{count(tool.input)}</td>
                        <td>{count(tool.output)}</td>
                        <td>
                          {tool.cost === null
                            ? "Not recorded"
                            : `$${tool.cost.toFixed(2)}`}
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted">
              Neither tool has recorded any in the last 30 days.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** Providers' list of the other agent tools Topsl can open. */
export function AgentToolsSection({
  state,
  act,
}: {
  state: AppState;
  act: Act;
}) {
  const tools = state.agentTools?.tools ?? [];
  return (
    <section className="agent-tools" aria-labelledby="agent-tools-heading">
      <div className="section-heading">
        <h2 id="agent-tools-heading">Other agent tools</h2>
        <div className="actions">
          <ActionButton
            disabled={state.testProfile}
            onClick={() => void act({ type: "agent-tools-find" })}
          >
            Look again
          </ActionButton>
          <ActionButton onClick={() => void act({ type: "agent-tool-add" })}>
            Add a program…
          </ActionButton>
        </div>
      </div>
      <p className="muted">
        {agentToolSummary} They don't join sessions, teams or loops, and their
        usage doesn't count towards Topsl's records or budgets. Open one from a
        project's card, its Provider tools page or the command palette. They
        open at once, in the way set here.
      </p>
      <AgentToolDefaultChoices state={state} act={act} />
      {tools.length ? (
        <ul className="agent-tool-list" aria-label="Agent tools Topsl can open">
          {tools.map((tool) => (
            <li key={tool.id}>
              <div>
                <strong>{tool.name}</strong>{" "}
                <Badge>
                  {tool.source === "found" ? "Matched by name" : "Added by you"}
                </Badge>
                <code className="path">
                  {[tool.path, ...tool.args].join(" ")}
                </code>
              </div>
              <AgentToolChoices
                tool={tool}
                shell={state.agentTools?.shell ?? null}
                act={act}
              />
              {tool.source === "owner" && (
                <ActionButton
                  aria-label={`Remove ${tool.name} from the list`}
                  onClick={() =>
                    void act({ type: "agent-tool-remove", id: tool.id })
                  }
                >
                  Remove from list
                </ActionButton>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty-row">
          {state.testProfile
            ? "Topsl doesn't search in a test profile. You can still add a program."
            : "None found. Install one, then look again, or add its program."}
        </div>
      )}
      <AgentToolPlanLimits state={state} act={act} />
      <AgentToolUsageReport act={act} />
    </section>
  );
}
