import type { AppState, Installation, Project } from "./types";

/**
 * The first-run steps, in the order Topsl needs them. Each is computed from
 * recorded facts only; nothing here runs a step or infers one it cannot see.
 */
export const setupStepIds = [
  "cli-found",
  "cli-trusted",
  "cli-connected",
  "project-added",
  "project-trusted",
  "engine-ready",
  "first-session",
] as const;
export type SetupStepId = (typeof setupStepIds)[number];

/** What the owner chooses to complete a step. Commands keep their own native confirmation. */
export type SetupAction =
  | {
      kind: "command";
      label: string;
      command:
        | { type: "trust-installation"; id: string }
        | { type: "project-trust"; id: string };
    }
  | { kind: "open-providers"; label: string }
  | { kind: "add-project"; label: string }
  | { kind: "new-session"; label: string; projectId: string };

export interface SetupStep {
  id: SetupStepId;
  title: string;
  status: "done" | "current" | "waiting";
  sentence: string;
  /** Null once the step is done. */
  action: SetupAction | null;
}

export interface SetupFacts {
  installations: Array<
    Pick<Installation, "id" | "appId" | "trusted" | "compatibility">
  >;
  /** Whether the owner turned on Claude Code's structured route. */
  claudeRouteEnabled: boolean;
  projects: Array<Pick<Project, "id" | "name" | "trusted">>;
  /** The project the page is about, if any. */
  selectedProjectId: string | null;
  /**
   * Whether a provider can coordinate sessions. Readiness is not part of the
   * app state, so it is null whenever the page could not read it.
   */
  engineReady: boolean | null;
  /** Topsl sessions across the listed projects; null when not read. */
  sessions: number | null;
}

const cliNames: Record<string, string> = {
  "openai.codex-cli": "Codex CLI",
  "anthropic.claude-code-cli": "Claude Code",
};

/** The facts the app state itself holds; readiness and sessions come from the page. */
export function setupFacts(
  state: Pick<AppState, "installations" | "projects" | "claudeStructuredRoute">,
  page: Pick<SetupFacts, "selectedProjectId" | "engineReady" | "sessions">,
): SetupFacts {
  return {
    installations: state.installations,
    claudeRouteEnabled: !!state.claudeStructuredRoute?.enabled,
    projects: state.projects,
    ...page,
  };
}

export function setupSteps(facts: SetupFacts): SetupStep[] {
  // Codex first: it connects without a further setting.
  const clis = facts.installations
    .filter((i) => i.appId in cliNames)
    .sort((a, b) => b.appId.localeCompare(a.appId));
  const names = [...new Set(clis.map((i) => cliNames[i.appId]))];
  const trusted = clis.filter((i) => i.trusted);
  const connected = trusted.some((i) => i.compatibility === "compatible");
  const untrusted = clis.find((i) => !i.trusted);
  const onlyClaudeRouteOff =
    trusted.length > 0 &&
    !facts.claudeRouteEnabled &&
    trusted.every((i) => i.appId === "anthropic.claude-code-cli");
  const selected = facts.projects.find((p) => p.id === facts.selectedProjectId);
  const project = selected ?? facts.projects[0];
  const projectTrusted = selected
    ? selected.trusted
    : facts.projects.some((p) => p.trusted);
  const sessionProject =
    selected ?? facts.projects.find((p) => p.trusted) ?? project;
  const providers = {
    kind: "open-providers",
    label: "Go to Providers",
  } as const;

  const rows: Array<Omit<SetupStep, "status"> & { done: boolean }> = [
    {
      id: "cli-found",
      title: "Find a CLI",
      done: clis.length > 0,
      sentence: clis.length
        ? `Topsl found ${names.join(" and ")}.`
        : "Topsl has not found Codex CLI or Claude Code on this computer. Install one, then search again in Providers.",
      action: providers,
    },
    {
      id: "cli-trusted",
      title: "Trust the executable",
      done: trusted.length > 0,
      sentence: trusted.length
        ? "You trusted an executable, so Topsl may run it."
        : untrusted
          ? `Trust the ${cliNames[untrusted.appId]} executable so Topsl may run it. Topsl asks you to confirm first.`
          : "Trust the CLI's executable so Topsl may run it.",
      action: untrusted
        ? {
            kind: "command",
            label: `Trust ${cliNames[untrusted.appId]}…`,
            command: { type: "trust-installation", id: untrusted.id },
          }
        : providers,
    },
    {
      id: "cli-connected",
      title: "Connect under your sign-in",
      done: connected,
      sentence: connected
        ? "A CLI is connected under your own sign-in."
        : onlyClaudeRouteOff
          ? "Claude Code's structured route is off. Turn it on in Providers, then choose Connect / test."
          : "Choose Connect / test in Providers. It checks the CLI under your own sign-in and sends no model request. If the CLI is signed out, sign in there first.",
      action: providers,
    },
    {
      id: "project-added",
      title: "Add a project",
      done: facts.projects.length > 0,
      sentence: facts.projects.length
        ? facts.projects.length === 1
          ? "You added a project folder."
          : `You added ${facts.projects.length} project folders.`
        : "Add the folder you want to work in. Topsl does not change it by adding it.",
      action: { kind: "add-project", label: "Add folder…" },
    },
    {
      id: "project-trusted",
      title: "Trust the project",
      done: projectTrusted,
      sentence: projectTrusted
        ? selected
          ? `You trusted ${selected.name}.`
          : "You trusted a project folder."
        : project
          ? `Trust ${project.name} so sessions may run in its folder. Topsl asks you to confirm first.`
          : "Trust the project's folder so sessions may run in it.",
      action: project
        ? {
            kind: "command",
            label: "Trust this project…",
            command: { type: "project-trust", id: project.id },
          }
        : { kind: "add-project", label: "Add folder…" },
    },
    {
      id: "engine-ready",
      title: "Qualify a model to coordinate",
      done: facts.engineReady === true,
      sentence:
        facts.engineReady === true
          ? "A provider is ready to coordinate sessions."
          : facts.engineReady === null
            ? "Topsl could not read from here whether a provider is ready to coordinate. Check in Providers."
            : "Qualify a model in Providers. Qualification runs a few live turns that you review first, and it spends a little of your plan's usage.",
      action: providers,
    },
    {
      id: "first-session",
      title: "Start your first session",
      done: (facts.sessions ?? 0) > 0,
      sentence:
        (facts.sessions ?? 0) > 0
          ? "You started a session."
          : facts.sessions === null
            ? "Topsl could not read your sessions from here. Start one on a project's New session page."
            : sessionProject
              ? `Open ${sessionProject.name} and send your first message on its New session page.`
              : "Send your first message on a project's New session page.",
      action: sessionProject
        ? {
            kind: "new-session",
            label: "Open New session",
            projectId: sessionProject.id,
          }
        : { kind: "add-project", label: "Add folder…" },
    },
  ];
  let currentTaken = false;
  return rows.map(({ done, ...row }) => {
    const status = done ? "done" : currentTaken ? "waiting" : "current";
    if (!done) currentTaken = true;
    return { ...row, status, action: done ? null : row.action };
  });
}

export const setupComplete = (steps: SetupStep[]) =>
  steps.every((step) => step.status === "done");

/** Shown while a step remains, unless the owner dismissed it. */
export const setupShown = (steps: SetupStep[], dismissed: boolean) =>
  !dismissed && !setupComplete(steps);

/** "2 of 7 done", for the collapsed heading. */
export const setupProgress = (steps: SetupStep[]) =>
  `${steps.filter((step) => step.status === "done").length} of ${steps.length} done`;

export const setupStatusText: Record<SetupStep["status"], string> = {
  done: "Done",
  current: "Next",
  waiting: "Waiting",
};

/** The stored preference behind `setup-dismiss`. */
export const setupDismissedPreferenceId = "setup-dismissed";
