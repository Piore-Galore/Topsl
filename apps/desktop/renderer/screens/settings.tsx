import type { Dispatch, SetStateAction } from "react";
import type {
  AppState,
  Provider,
  ConfigurationPlan,
} from "../../../../packages/domain/types";
import type { Command } from "../../../../packages/domain/commands";
import { autoAcceptOptions } from "../../../../packages/domain/auto-accept";
import { claudeTranscriptOptions } from "../../../../packages/domain/claude-steps";
import { claudeRouteOptions } from "../../../../packages/domain/claude-route";
import { ActionButton } from "../components/action-button";
import { Badge } from "../components/atlas";
import { DiagnosticsActions } from "../components/diagnostics-actions";
import { ImportsSection } from "./imports";
import { ShortcutList } from "../components/shortcut-list";
import { PagePurpose } from "../components/page-purpose";
import { SetupStepsSetting } from "../components/setup-checklist";
import { isMacPlatform } from "../../../../packages/domain/shortcuts";
import { AttentionSection } from "./attention-settings";
type Configuration = {
  path: string;
  text: string;
  hash: string;
  ownership: string;
};
type Props = {
  state: AppState;
  act: (command: Command) => Promise<any>;
  provider: Provider;
  setProvider: Dispatch<SetStateAction<Provider>>;
  configuration: Configuration | null;
  setConfiguration: Dispatch<SetStateAction<Configuration | null>>;
  projectId: string;
  project: AppState["projects"][number] | undefined;
  setConfigPlan: (plan: ConfigurationPlan | null) => void;
  /** Opens New session in the project with this import attached. */
  continueImport: (projectId: string, referenceId: string) => void;
};
export function SettingsScreen({
  state,
  act,
  provider,
  setProvider,
  configuration,
  setConfiguration,
  projectId,
  project,
  setConfigPlan,
  continueImport,
}: Props) {
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Settings</h1>
          <PagePurpose view="settings" />
        </div>
      </div>
      <section className="settings-card" id="appearance">
        <h2>Appearance</h2>
        <p>System follows the computer’s light or dark appearance.</p>
        <div className="actions theme-choices">
          {(["paper", "night", "system"] as const).map((theme) => (
            <ActionButton
              key={theme}
              className={state.theme === theme ? "primary" : ""}
              aria-pressed={state.theme === theme}
              onClick={() => void act({ type: "theme", theme })}
            >
              {theme[0].toUpperCase() + theme.slice(1)}
            </ActionButton>
          ))}
        </div>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={state.terminalGpu !== false}
            onChange={(event) =>
              void act({
                type: "terminal-gpu-set",
                enabled: event.target.checked,
              })
            }
          />{" "}
          Draw terminals with the graphics card
        </label>
        <p className="tiny">
          Uses less of the processor while a tool redraws its screen. Turn it
          off if terminal text looks wrong.
        </p>
      </section>
      <section className="settings-card" id="keyboard" aria-label="Keyboard">
        <h2>Keyboard</h2>
        <p>These shortcuts are fixed. The command palette lists them too.</p>
        <ShortcutList mac={isMacPlatform(state.platform)} />
      </section>
      <SetupStepsSetting state={state} act={act} />
      <ImportsSection
        state={state}
        projectId={projectId}
        onContinue={continueImport}
      />
      <h2 className="settings-group-title" id="agent-behavior">
        Agent behavior
      </h2>
      <section className="settings-card" aria-label="Auto-accept">
        <h2>Auto-accept</h2>
        <p>
          Who answers when Codex or Claude Code would ask for permission in a
          session Topsl starts for editing. Reviews stay read-only, and managed
          settings can override either provider.
        </p>
        <div className="actions">
          {autoAcceptOptions.map((option) => (
            <ActionButton
              key={option.level}
              className={state.autoAccept === option.level ? "primary" : ""}
              aria-pressed={state.autoAccept === option.level}
              onClick={() =>
                void act({
                  type: "auto-accept-set",
                  level: option.level,
                })
              }
            >
              {option.label}
            </ActionButton>
          ))}
        </div>
        <p className="tiny" role="note">
          {
            autoAcceptOptions.find(
              (option) => option.level === state.autoAccept,
            )!.effect
          }
        </p>
      </section>
      <section className="settings-card" aria-label="Claude Code transcripts">
        <h2>Claude Code transcripts</h2>
        <p>
          Whether Topsl may take Claude's final reply from a workflow step's
          session transcript, which Claude Code keeps in its own folder, instead
          of your paste.
        </p>
        <div className="actions">
          {claudeTranscriptOptions.map((option) => (
            <ActionButton
              key={option.label}
              className={
                state.claudeTranscriptRead === option.enabled ? "primary" : ""
              }
              aria-pressed={state.claudeTranscriptRead === option.enabled}
              onClick={() =>
                void act({
                  type: "claude-transcript-read-set",
                  enabled: option.enabled,
                })
              }
            >
              {option.label}
            </ActionButton>
          ))}
        </div>
        <p className="tiny" role="note">
          {
            claudeTranscriptOptions.find(
              (option) => option.enabled === state.claudeTranscriptRead,
            )!.effect
          }
        </p>
      </section>
      <section
        className="settings-card"
        aria-label="Claude Code structured route"
      >
        <h2>Claude Code structured route</h2>
        <p>
          Whether Topsl may start Claude Code itself, with no terminal open, for
          coordinator, loop and review work. It runs under your Claude Code
          login and usage. Claude Code's permission lists are not
          operating-system filesystem isolation.
        </p>
        <div className="actions">
          {claudeRouteOptions.map((option) => (
            <ActionButton
              key={option.label}
              className={
                state.claudeStructuredRoute?.enabled === option.enabled
                  ? "primary"
                  : ""
              }
              aria-pressed={
                state.claudeStructuredRoute?.enabled === option.enabled
              }
              onClick={() =>
                void act({
                  type: "claude-structured-route-set",
                  enabled: option.enabled,
                })
              }
            >
              {option.label}
            </ActionButton>
          ))}
        </div>
        <p className="tiny" role="note">
          {
            claudeRouteOptions.find(
              (option) =>
                option.enabled === !!state.claudeStructuredRoute?.enabled,
            )!.effect
          }
          {state.claudeStructuredRoute?.decidedAt
            ? ` Last changed ${new Date(state.claudeStructuredRoute.decidedAt).toLocaleString()}.`
            : ""}
        </p>
      </section>
      <AttentionSection state={state} act={act} />
      <section className="settings-card" aria-label="Agent jobs">
        <h2>Agent jobs</h2>
        <p>
          Whether a coordinator may ask Topsl for child work while it plans:
          Claude through Claude Code or a model through Topsl, whichever the
          child's role resolves to. Each job becomes a task of its goal, within
          the goal's grant, and is reviewed and integrated with it. It gives no
          member more permissions.
        </p>
        <div className="actions">
          {[
            { label: "Off", enabled: false },
            { label: "On", enabled: true },
          ].map((option) => (
            <ActionButton
              key={option.label}
              className={
                !!state.agentJobs?.enabled === option.enabled ? "primary" : ""
              }
              aria-pressed={!!state.agentJobs?.enabled === option.enabled}
              onClick={() =>
                void act({ type: "agent-jobs-set", enabled: option.enabled })
              }
            >
              {option.label}
            </ActionButton>
          ))}
        </div>
        <p className="tiny" role="note">
          {state.agentJobs?.enabled
            ? "Coordinators' planning turns are offered start_agent_job, get_agent_job and cancel_agent_job."
            : "No turn is offered agent-job tools."}
        </p>
      </section>
      <details className="settings-card">
        <summary>Native capabilities</summary>
        <div className="capabilities">
          {state.capabilities.map((c) => (
            <div key={c.id}>
              <strong>{c.name}</strong>
              <Badge>{c.route}</Badge>
              <p>{c.description}</p>
            </div>
          ))}
        </div>
      </details>
      <section className="settings-card">
        <h2 id="configuration">Configuration & instructions</h2>
        <div className="runtime-bar">
          <label>
            Provider
            <select
              value={provider}
              onChange={(e) => {
                setProvider(e.target.value as Provider);
                setConfiguration(null);
              }}
            >
              <option value="codex">Codex</option>
              <option value="claude">Claude Code</option>
            </select>
          </label>
          <div className="actions wrap">
            <ActionButton
              onClick={async () => {
                const result = await act({
                  type: "configuration-read",
                  provider,
                  projectId: null,
                  kind: "native",
                });
                if (result) setConfiguration(result);
              }}
            >
              Global settings
            </ActionButton>
            <ActionButton
              disabled={!projectId}
              onClick={async () => {
                const result = await act({
                  type: "configuration-read",
                  provider,
                  projectId,
                  kind: "native",
                });
                if (result) setConfiguration(result);
              }}
            >
              Project settings
            </ActionButton>
            <ActionButton
              disabled={!projectId}
              onClick={async () => {
                const result = await act({
                  type: "configuration-read",
                  provider,
                  projectId,
                  kind: "instructions",
                });
                if (result) setConfiguration(result);
              }}
            >
              Project instructions
            </ActionButton>
          </div>
        </div>
        {configuration && (
          <>
            <p className="path">{configuration.path}</p>
            <p className="muted tiny">{configuration.ownership}</p>
            <textarea
              className="config-editor"
              aria-label="Native configuration text"
              value={configuration.text}
              onChange={(e) =>
                setConfiguration({
                  ...configuration,
                  text: e.target.value,
                })
              }
            />
            <ActionButton
              onClick={async () => {
                const result = await act({
                  type: "configuration-preview",
                  path: configuration.path,
                  expectedHash: configuration.hash,
                  text: configuration.text,
                });
                if (result) setConfigPlan(result);
              }}
            >
              Preview changes
            </ActionButton>
          </>
        )}
      </section>
      <section className="settings-card">
        <h2>Recent configuration writes</h2>
        {state.configurationWrites.length ? (
          state.configurationWrites.map((write) => (
            <div className="history-row" key={write.id}>
              <code className="path">{write.path}</code>
              <Badge>{write.state}</Badge>
            </div>
          ))
        ) : (
          <p>No native files have been changed through Topsl.</p>
        )}
      </section>
      <section className="settings-card" id="diagnostics">
        <h2>Diagnostics</h2>
        <p>
          Topsl keeps a small log on this computer of crashes and of its own
          processes stopping unexpectedly. It is plain text outside the
          encrypted store, holds no prompts or provider output, and is never
          sent anywhere.
        </p>
        <DiagnosticsActions />
      </section>
    </>
  );
}
