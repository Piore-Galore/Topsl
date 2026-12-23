import {
  projectSection,
  projectView as validProjectView,
} from "../../packages/domain/navigation";
import { parseThreadId, summarizeThreads } from "../../packages/domain/threads";
import { threadMatchesQuery } from "../../packages/domain/palette";
import os from "node:os";
import path from "node:path";
import { writeFile, mkdir } from "node:fs/promises";
import { Store } from "../../packages/persistence/store";
import { AssistedWorkflows } from "../../packages/workflows/assisted";
import {
  capabilitySatisfies,
  evaluateStepReadiness,
  type RuntimeSelection,
} from "../../packages/providers/readiness";
import { WorkflowDrafts } from "../../packages/workflows/drafts";
import { SyncRepository } from "../../packages/sync/reconciler";
import { RevisionRepository } from "../../packages/context/revisions";
import type {
  AppId,
  AppState,
  Approval,
  ConfigurationPlan,
  ContextSnapshot,
  Conversation,
  Installation,
  LifecycleJob,
  LifecyclePlan,
  Message,
  Project,
  ProjectOpenResult,
  ServiceEvent,
  Run,
  TerminalModePreference,
  UsageFact,
} from "../../packages/domain/types";
import type { Command } from "../../packages/domain/commands";
import { NativeService } from "./native";
import {
  budgetPeriodStart,
  providerBudgetId,
  providerBudgetStatus,
  type AllowanceSnapshot,
  type ProviderBudget,
} from "../../packages/domain/allowance";
import {
  handoffTerminalMode,
  isBypassMode,
  terminalMode,
  type TerminalModeId,
} from "../../packages/domain/terminal-modes";
import {
  autoAcceptPreferenceId,
  autoAcceptTerminalMode,
  type AutoAcceptLevel,
} from "../../packages/domain/auto-accept";
import {
  claudeStepMode,
  claudeTranscriptPreferenceId,
  type ClaudeStep,
  type ClaudeStepReplySource,
} from "../../packages/domain/claude-steps";
import {
  claudeConfigDirectory,
  readClaudeStepReply,
} from "../../packages/history/claude-transcript";
import type { Observed } from "../../packages/domain/read-model";
import { round2Features } from "../../packages/domain/round2-features";
import { catalog, capabilities } from "../../packages/domain/catalog";
import {
  hash,
  now,
  safeError,
  stable,
  uid,
} from "../../packages/domain/invariants";
import {
  discover,
  describeInstallation,
  probeVersion,
} from "../../packages/applications/discovery";
import { Lifecycle } from "../../packages/applications/lifecycle";
import { RuntimeManager } from "../../packages/runtime/manager";
import { Coordinator } from "../../packages/runtime/coordinator";
import { claudeRoutePreferenceId } from "../../packages/domain/claude-route";
import type {
  ProviderAdapter,
  ToolBinding,
} from "../../packages/providers/contract";
import { candidateTools } from "../../packages/context/candidate-tools";
import {
  BuilderReviewerWorkflow,
  claudeStepHolding,
} from "../../packages/workflows/builder-reviewer";
import type {
  BuilderReviewerState,
  WorkflowFinding,
} from "../../packages/workflows/builder-reviewer";
import type { CandidateSnapshot } from "../../packages/workflows/candidates";
import {
  reuseCheckAuthorization,
  type CheckPlan,
} from "../../packages/workflows/verification";
import { CheckExecutions } from "../../packages/workflows/check-executions";
import {
  detectEnvironments,
  environmentSelection,
  PreparedEnvironments,
} from "../../packages/workflows/environments";
import { findingDecisions } from "../../packages/workflows/finding-decisions";
import { candidateDiff } from "../../packages/workflows/candidate-diff";
import {
  folderChangeDiff,
  folderChanges,
} from "../../packages/workspace/folder-changes";
import { validLayout } from "../../packages/domain/pane-layout";
import {
  commitGoal,
  goalCommitReview,
  goalFileDiff,
  loopCheckpointDiff,
} from "../../packages/orchestration/goal-changes";
import {
  applyCandidateReview,
  candidateBinaryPreview,
  previewCandidateReview,
} from "../../packages/workflows/candidate-reviews";
import {
  ManagedWorkspaces,
  type WorkspacePlan,
} from "../../packages/workspace/managed";
import {
  ParallelSpecialists,
  type IntegrationPlan,
  candidateChanges,
} from "../../packages/workflows/parallel-specialists";
import { AdvancedCollaboration } from "../../packages/workflows/advanced";
import { LocalReplication } from "../../packages/replication/local";
import type {
  ExecutionAttempt,
  Task,
  Workspace,
} from "../../packages/domain/workflow";
import { Configuration } from "../../packages/workspace/configuration";
import { previewHandoff } from "../../packages/workspace/history";
import { ContextServer } from "../../packages/workspace/context";
import { HistoryImports } from "../../packages/workspace/imports";
import { ProjectFiles } from "../../packages/workspace/project-files";
import {
  AgentToolTerminals,
  loginShell,
} from "../../packages/runtime/agent-tools";
import { ToolIntegration } from "../../packages/runtime/tool-integration";
import type { ToolHome } from "../../packages/applications/tool-settings";
import { readToolUsage } from "../../packages/applications/tool-usage";
import { agentToolFolders } from "../../packages/applications/agent-tools";
import { ToolLimits } from "../../packages/runtime/tool-limits";
import {
  ProjectCatalog,
  requireProjectFolder,
} from "../../packages/workspace/projects";
import { retireNativeIntegration } from "../../packages/persistence/migrations/native-retirement";
import { Orchestrator } from "../../packages/orchestration/engine";
import {
  agentJobsEnabled,
  agentJobsPreferenceId,
} from "../../packages/orchestration/agent-jobs";
import { RuntimeOrchestrationDriver } from "../../packages/orchestration/runtime-driver";
import { setupDismissedPreferenceId } from "../../packages/domain/setup-steps";
import {
  attentionPreferenceId,
  readAttentionSettings,
} from "../../packages/domain/attention";
import { SessionSupervisor } from "../../packages/orchestration/session-engine";
import { LoopSupervisor } from "../../packages/orchestration/loop-engine";
import {
  RuntimeLoopDriver,
  nativeAllowanceLimits,
  type ProviderLimit,
} from "../../packages/orchestration/loop-checkpoints";
import type { NativeRouteBinding } from "../../packages/domain/role-groups";
import { LOOP_FEATURE_FLAG } from "../../packages/domain/recursive-loops";

export interface TrustedInput {
  selectedPath?: string;
  selectedAppId?: AppId;
  digest?: string;
  approved?: boolean;
  /** The owner chose the tools' own prompts in the dialog that offers none. */
  /** Set only after the owner confirms a bypass mode in Topsl's own dialog. */
  confirmedTerminalMode?: TerminalModeId;
  /** Set only after the owner confirms turning auto-accept on at this level. */
  confirmedAutoAccept?: AutoAcceptLevel;
  /** Set only after the owner confirms turning on the transcript read. */
  confirmedTranscriptRead?: boolean;
  /** Set only after the owner confirms turning on Claude Code's structured route. */
  confirmedClaudeRoute?: boolean;
}
const paneLayoutId = (projectId: string) => `pane-layout:${projectId}`;

export class Service {
  readonly store: Store;
  readonly synchronization: SyncRepository;
  readonly revisions: RevisionRepository;
  readonly lifecycle: Lifecycle;
  readonly runtime: RuntimeManager;
  /** Terminals of other agent tools, outside Topsl's runtimes (docs/Topsl_Design.md §5.14). */
  readonly agentTools: AgentToolTerminals;
  /** Where the other agent tools keep their own files. */
  private readonly toolHome: ToolHome;
  private readonly toolLimits: ToolLimits;
  readonly assisted: AssistedWorkflows;
  readonly coordinator: Coordinator;
  readonly checks: CheckExecutions;
  readonly workflows: BuilderReviewerWorkflow;
  readonly managedWorkspaces: ManagedWorkspaces;
  readonly parallel: ParallelSpecialists;
  readonly advanced: AdvancedCollaboration;
  readonly replication: LocalReplication;
  readonly configuration: Configuration;
  readonly context: ContextServer;
  /** Why the context socket could not listen at start, if it could not. */
  private contextFailure: string | null = null;
  /** The local project catalog (docs/UX_Cleanup_Plan.md §2). */
  readonly projects: ProjectCatalog;
  /** Tracked file paths for the composer's "@" mentions; read-only. */
  private readonly projectFiles = new ProjectFiles();
  /** The coordinator feature: goals, role groups and rounds (docs/Coordinator_Teams.md). */
  readonly orchestration: Orchestrator;
  /** Recursive Looping (experimental): the loop supervisor above the coordinator engine. */
  readonly loops: LoopSupervisor;
  readonly sessions: SessionSupervisor;
  /** Explicit export imports (docs/UX_Cleanup_Plan.md §3). */
  readonly imports: HistoryImports;
  /** The native harness (docs/Native_Harness_Plan.md). */
  readonly native: NativeService;
  private timer?: ReturnType<typeof setInterval>;
  private ownershipTimer?: ReturnType<typeof setInterval>;
  private workflowTimer?: ReturnType<typeof setInterval>;
  private notificationTimer?: ReturnType<typeof setTimeout>;
  private discovery?: Promise<Installation[]>;
  private closing = false;
  private closePromise?: Promise<void>;
  private operations = new Set<Promise<unknown>>();
  private lastDiscoveryAt = 0;
  private publishedSequence = 0;
  /** Each goal candidate's changed files; snapshots never change, so the
   * list is kept by baseline and candidate. */
  private goalChangeCache = new Map<
    string,
    Array<{ path: string; change: "added" | "modified" | "deleted" }>
  >();
  /** Goals with a Git commit in flight, so a second request cannot overlap it. */
  private committingGoals = new Set<string>();
  private publishedActivity: boolean | undefined;
  /** The last published attention facts: what really runs and which runs await approval. */
  private publishedAttention = "";
  private catalogDirty = true;
  /** The provider terminals in the last published state. */
  private publishedTerminals = "";
  /** Reader tools installed for review attempts that have not dispatched yet. */
  private readers = new Map<string, ToolBinding>();
  /** Claude Code steps whose terminal Topsl is opening now. */
  private openingSteps = new Set<string>();
  constructor(
    readonly directory: string,
    key: string,
    private emit: (event: ServiceEvent) => void,
    private isolatedTest = false,
    fixtureProviders?: Partial<Record<"codex" | "claude", ProviderAdapter>>,
    /** Test profiles only: where runtime qualifications run, outside the
     * temporary directory that holds the profile. */
    private qualificationDirectory?: string,
  ) {
    this.store = new Store(path.join(directory, "history.sqlite"), key);
    // Before any recovery or background service can resume retired work.
    retireNativeIntegration(this.store);
    this.assisted = new AssistedWorkflows(this.store);
    this.native = new NativeService(this.store, directory, (event) =>
      this.emit(event),
    );
    this.synchronization = new SyncRepository(this.store);
    this.revisions = new RevisionRepository(this.store);
    try {
      this.coordinator = new Coordinator(this.store, "local-profile");
    } catch (error) {
      this.store.close();
      throw error;
    }
    if (fixtureProviders && !isolatedTest) {
      this.coordinator.close();
      this.store.close();
      throw new Error(
        "Fixture provider injection is available only to the isolated local test constructor.",
      );
    }
    if (qualificationDirectory && !isolatedTest) {
      this.coordinator.close();
      this.store.close();
      throw new Error(
        "A separate qualification folder is available only to isolated test profiles.",
      );
    }
    this.checks = CheckExecutions.for(this.store);
    this.checks.recover();
    this.runtime = new RuntimeManager(
      this.store,
      emit,
      () => this.changed(),
      undefined,
      this.coordinator,
      // The manager's own Claude adapter starts Claude Code only while the
      // owner's structured-route setting is on.
      { ...fixtureProviders },
      !!(isolatedTest && fixtureProviders),
    );
    // A test profile never reads or changes the tools' real files.
    this.toolHome = isolatedTest
      ? { home: path.join(directory, "home"), env: {} }
      : { home: os.homedir(), env: process.env };
    this.agentTools = new AgentToolTerminals({
      store: this.store,
      coordinator: this.coordinator,
      emit,
      changed: () => this.changed(true),
      copies: path.join(directory, "tool-copies"),
      integration: new ToolIntegration({
        store: this.store,
        home: this.toolHome,
        hooks: path.join(directory, "tool-hooks"),
        events: path.join(directory, "tool-events"),
      }),
      reserve: (project) => this.runtime.reserveFolder(project),
      held: (projectId) =>
        this.externallyHeld(projectId) ||
        claudeStepHolding(this.store, projectId)
          ? "Another tool or a workflow's Claude Code step holds this project folder. Finish it before opening another."
          : null,
    });
    this.toolLimits = new ToolLimits({
      home: this.toolHome,
      tools: () => this.agentTools.tools(),
      defaults: () => this.agentTools.defaults(),
      folders: () => agentToolFolders(),
      // On Windows, keys are in Topsl's own environment.
      shell: () =>
        isolatedTest || process.platform === "win32" ? null : loginShell(),
      changed: () => this.changed(true),
      keychain: !isolatedTest,
    });
    this.configuration = new Configuration(
      this.store,
      () => this.runtime.hasActive() || this.agentTools.hasOpen(),
    );
    this.context = new ContextServer(this.store, directory);
    this.replication = new LocalReplication(this.store, {
      enabled:
        this.store.get<{ enabled: boolean }>(
          "preference",
          "optional-multi-device",
        )?.enabled ?? false,
    });
    this.workflows = new BuilderReviewerWorkflow(
      this.coordinator.repository,
      {
        capacity: (assignment, workflowId) =>
          this.coordinator.concurrency.available(
            assignment.provider,
            workflowId,
          ),
        capabilities: (assignment, installation, role = "implementer") => {
          const readiness = this.runtime.readiness(
            installation,
            assignment,
            role,
          );
          return {
            supported: readiness.ready,
            detail: readiness.ready
              ? "Selected role is ready under the current qualified runtime binding."
              : `Selected role is gated. ${readiness.blockers.map((b) => `${b.code}: ${b.detail}`).join(" ")}`,
          };
        },
        installCandidateReader: async ({ attempt, grant, candidate }) => {
          // Builders and repairs read their own workspace; only a reviewer's
          // fresh session gets the reader.
          if (this.store.get<Task>("task", attempt.taskId)?.role !== "reviewer")
            throw new Error(
              "Topsl installs the candidate reader only for review attempts.",
            );
          this.readers.set(
            attempt.id,
            candidateTools({
              context: this.context,
              grant,
              attempt,
              candidate,
            }),
          );
        },
        dispatch: async ({
          attempt,
          task,
          installation,
          project,
          context,
          mode,
        }) => {
          const tools = this.readers.get(attempt.id);
          this.readers.delete(attempt.id);
          this.replication.assertLocalOwner(project.id);
          const conversation: Conversation = {
            id: uid(),
            projectId: project.id,
            title: task.title,
            nativeSessions: {},
            createdAt: now(),
          };
          this.store.save("conversation", conversation);
          await this.runtime.start(
            installation,
            conversation,
            project,
            context.content,
            attempt.requestedModel!,
            mode,
            {
              attemptId: attempt.id,
              freshSession: true,
              ...(tools ? { tools } : {}),
            },
          );
        },
        interrupt: async (attempt) => {
          if (attempt.legacyRunId)
            await this.runtime.interrupt(attempt.legacyRunId);
        },
      },
      this.context,
      () => this.changed(),
    );
    this.managedWorkspaces = new ManagedWorkspaces(this.coordinator, directory);
    this.parallel = new ParallelSpecialists(
      this.coordinator,
      this.managedWorkspaces,
      {
        capabilities: (installation) => this.runtime.capabilities(installation),
        readiness: (installation, selection, role, required) =>
          this.runtime.readiness(installation, selection, role, required),
        dispatch: async ({ attempt, task, installation, project, context }) => {
          this.replication.assertLocalOwner(project.id);
          const conversation: Conversation = {
            id: uid(),
            projectId: project.id,
            title: task.title,
            nativeSessions: {},
            createdAt: now(),
          };
          this.store.save("conversation", conversation);
          await this.runtime.start(
            installation,
            conversation,
            project,
            context.text,
            attempt.requestedModel!,
            "edit",
            { attemptId: attempt.id, freshSession: true },
          );
        },
        interrupt: async (attempt) => {
          if (attempt.legacyRunId)
            await this.runtime.interrupt(attempt.legacyRunId);
        },
      },
      () => this.changed(),
    );
    this.advanced = new AdvancedCollaboration(
      this.coordinator,
      {
        capabilities: (installation) => this.runtime.capabilities(installation),
        readiness: (installation, selection, role, required) =>
          this.runtime.readiness(installation, selection, role, required),
        dispatch: async ({ attempt, task, installation, project, context }) => {
          if (task.role === "implementer")
            this.replication.assertLocalOwner(project.id);
          const conversation: Conversation = {
            id: uid(),
            projectId: project.id,
            title: task.title,
            nativeSessions: {},
            createdAt: now(),
          };
          this.store.save("conversation", conversation);
          await this.runtime.start(
            installation,
            conversation,
            project,
            context.text,
            attempt.requestedModel!,
            task.role === "implementer" ? "edit" : "review",
            { attemptId: attempt.id, freshSession: true },
          );
        },
        interrupt: async (attempt) => {
          if (attempt.legacyRunId)
            await this.runtime.interrupt(attempt.legacyRunId);
        },
        // Production adapters expose no independently enforced access-policy route.
      },
      {
        enabled:
          this.store.get<{ enabled: boolean }>(
            "preference",
            "optional-advanced",
          )?.enabled ?? false,
        changed: () => this.changed(),
        assertOwnerHost: (projectId, action) =>
          this.replication.assertLocalOwner(projectId, action),
      },
    );
    const orchestrationDriver = new RuntimeOrchestrationDriver({
      store: this.store,
      coordinator: this.coordinator,
      context: this.context,
      capabilities: (installation) => this.runtime.capabilities(installation),
      purposeReadiness: (installation, selection, purpose) =>
        this.runtime.purposeReadiness(installation, selection, purpose),
      start: (
        installation,
        conversation,
        project,
        prompt,
        model,
        mode,
        execution,
      ) =>
        this.runtime.start(
          installation,
          conversation,
          project,
          prompt,
          model,
          mode,
          execution,
        ),
      interrupt: (runId) => this.runtime.interrupt(runId),
      assertLocalOwner: (projectId) =>
        this.replication.assertLocalOwner(projectId),
      integrationRoot: path.join(directory, "orchestration-integrations"),
      native: this.native.memberHost(),
      agentJobs: () => this.orchestration?.jobs ?? null,
    });
    this.orchestration = new Orchestrator(this.store, orchestrationDriver, () =>
      this.changed(),
    );
    // Native members answer their agent-job tools through the orchestrator.
    const memberHarness = this.native.memberHost()?.harness;
    if (memberHarness)
      memberHarness.agentJobs = (attemptId, callId, tool, args) =>
        this.orchestration.jobs.call(attemptId, callId, tool, args);
    this.loops = new LoopSupervisor(
      this.store,
      this.orchestration,
      orchestrationDriver,
      new RuntimeLoopDriver({
        store: this.store,
        orchestration: orchestrationDriver,
        loopRoot: path.join(directory, "loop-checkpoints"),
        ownedRoots: [path.join(directory, "orchestration-integrations")],
        assertLocalOwner: (projectId) =>
          this.replication.assertLocalOwner(projectId),
        providerLimits: (providers, native) =>
          this.loopProviderLimits(providers, native ?? []),
        nativeUsage: (attemptId) => {
          const view = this.native.harness.view(attemptId);
          return view
            ? {
                input: view.usage.input,
                output: view.usage.output,
                unknownRequests: view.usage.unknownRequests,
              }
            : null;
        },
      }),
      () => this.changed(),
      {
        enabled: () => this.loopsEnabled(),
        exportRoot: path.join(directory, "loop-exports"),
      },
    );
    this.imports = new HistoryImports(this.store, () => this.changed());
    this.sessions = new SessionSupervisor(
      this.store,
      this.orchestration,
      orchestrationDriver,
      () => this.changed(),
      {
        runs: (projectId) => this.loops.sessionFacts(projectId),
        stop: async (runId, commandId) => {
          await this.loops.control({ runId, action: "stop", commandId });
        },
        control: async (runId, action, commandId) => {
          await this.loops.control({ runId, action, commandId });
        },
      },
      {
        check: (projectId, referenceId) =>
          void this.imports.require(projectId, referenceId),
        freeze: (input) => this.imports.freeze(input),
      },
    );
    // A native session runs one goal or loop at a time, in queue order,
    // and only while the session runs (docs/UX_Cleanup_Plan.md §4).
    this.loops.startGuards.push((run) => this.sessions.loopAdmission(run));
    this.loops.resumeGuards.push((run) => this.sessions.loopResumeRefusal(run));
    // A loop in a native session continues from its latest accepted result.
    this.loops.startFrom = (run) => {
      const session = this.orchestration.session(run.conversationId);
      return session?.origin === "native"
        ? (session.acceptedCheckpoint?.candidateId ?? null)
        : null;
    };
    this.projects = new ProjectCatalog(this.store, () => this.changed(true));
    this.lifecycle = new Lifecycle(this.store, directory, {
      installations: () => this.store.list("installation"),
      discover: () => this.discover(),
      active: (unit) => this.runtime.isUnitBusy(unit),
      changed: () => this.changed(true),
      nativeOpen: async (target) =>
        emit({ type: "native-open", data: { target } }),
    });
  }
  async start(): Promise<void> {
    this.agentTools.recover();
    // Unfinished native attempts are reconciled from their journals and left paused.
    await this.native.recover();
    await this.orchestration.recover();
    await this.loops.recover();
    await this.sessions.recover();
    this.workflowTimer = setInterval(() => {
      this.background(this.parallel.tick());
      // The loop supervisor reads what the engine settled in the same tick.
      this.background(
        this.orchestration
          .tick()
          .then(() => this.loops.tick())
          .then(() => this.sessions.tick()),
      );
      for (const state of this.store.iterate<BuilderReviewerState>(
        "builder-reviewer",
      )) {
        if (
          ["ready-build", "ready-review", "ready-repair"].includes(
            state.stage,
          ) &&
          state.detail.startsWith("Waiting for capacity:")
        ) {
          const workflow = this.store.get<{ revision: number }>(
            "workflow",
            state.id,
          );
          if (workflow)
            this.background(
              this.workflows.advance(state.id, workflow.revision),
            );
          continue;
        }
        if (
          !state.activeAttemptId ||
          !["building", "reviewing", "repairing"].includes(state.stage)
        )
          continue;
        const attempt = this.store.get<ExecutionAttempt>(
          "attempt",
          state.activeAttemptId,
        );
        if (
          !attempt ||
          ["prepared", "starting", "running", "awaiting-approval"].includes(
            attempt.state,
          )
        )
          continue;
        if (
          attempt.state === "completed" &&
          this.coordinator.ownership.forAttempt(attempt.id)
        )
          continue;
        const workflow = this.store.get<{ revision: number }>(
          "workflow",
          state.id,
        );
        if (workflow)
          this.background(this.workflows.advance(state.id, workflow.revision));
      }
    }, 500);
    this.ownershipTimer = setInterval(() => {
      try {
        this.coordinator.ownership.heartbeat();
      } catch (error) {
        this.emit({
          type: "state",
          data: { ...this.state(), serviceError: safeError(error) },
        });
      }
    }, 10_000);
    await this.configuration.reconcile();
    // Only native MCP clients need the socket; Topsl answers its own tool
    // calls in process, so a socket that cannot listen leaves the vault usable.
    try {
      await this.context.start();
      this.contextFailure = null;
    } catch (error) {
      this.contextFailure = safeError(error);
    }
    await this.refreshProjects();
    this.timer = setInterval(() => {
      this.background(this.refreshProjects());
      if (!this.isolatedTest) {
        this.background(this.lifecycle.tick());
        this.background(this.lifecycle.scheduledChecks());
        if (Date.now() - this.lastDiscoveryAt >= 5 * 60_000)
          this.background(this.discover());
      }
    }, 60_000);
    if (!this.isolatedTest) {
      await this.discover();
      this.background(this.lifecycle.scheduledChecks());
    }
    this.changed();
  }
  /**
   * Runs a loop operation in its native session's order, if it has one, and
   * brings the session's queue up to date with it before the next operation.
   */
  private inSessionOf<T>(runId: string, operation: () => Promise<T>) {
    const run = this.store.get<{ conversationId: string }>("loop-run", runId);
    const session = run && this.orchestration.session(run.conversationId);
    if (session?.origin !== "native") return operation();
    return this.sessions.serial(session.id, async () => {
      try {
        return await operation();
      } finally {
        this.sessions.refresh(session.id);
        this.changed();
      }
    });
  }
  /** A project's sessions and standalone loops, newest activity first. */
  private projectThreads(projectId: string) {
    return summarizeThreads({
      projectId,
      ...this.orchestration.threadFacts(projectId),
      runs: this.loops.list(projectId),
      sessions: this.sessions.list(projectId),
    });
  }
  /** The thread ID, resolved, when it still exists in this project. */
  private threadIn(projectId: string, threadId: unknown): string | null {
    const parsed = parseThreadId(threadId);
    if (!parsed) return null;
    const owner =
      parsed.kind === "loop"
        ? this.store.get<{ projectId: string }>("loop-run", parsed.id)
        : this.store.get<{ projectId: string }>("orch-conversation", parsed.id);
    if (owner?.projectId !== projectId) return null;
    return this.sessions.resolveThread(threadId as string)?.threadId ?? null;
  }
  /** A goal candidate's changed files against its baseline; null before
   * there is a candidate to compare. */
  private goalChanges(goal: {
    candidateId?: string | null;
    baselineCandidateId?: string | null;
  }) {
    if (!goal.candidateId || !goal.baselineCandidateId) return null;
    const key = `${goal.baselineCandidateId}:${goal.candidateId}`;
    const cached = this.goalChangeCache.get(key);
    if (cached) return cached;
    const baseline = this.store.get<CandidateSnapshot>(
        "candidate",
        goal.baselineCandidateId,
      ),
      candidate = this.store.get<CandidateSnapshot>(
        "candidate",
        goal.candidateId,
      );
    if (!baseline || !candidate) return null;
    const before = new Set(baseline.files.map((f) => f.path));
    const changes = candidateChanges(baseline, candidate).map((f) => ({
      path: f.path,
      change:
        f.hash === null
          ? ("deleted" as const)
          : before.has(f.path)
            ? ("modified" as const)
            : ("added" as const),
    }));
    this.goalChangeCache.set(key, changes);
    return changes;
  }
  state(includeMessages = true): AppState {
    return {
      locked: false,
      lockReason: null,
      platform: `${process.platform}/${process.arch}`,
      version: "0.1.3",
      // Follow the computer until the owner picks a theme; a pick is kept.
      theme: this.store.get<any>("preference", "theme")?.value ?? "system",
      // The journeys read terminals from the page, where a graphics card leaves no text.
      terminalGpu:
        this.store.get<any>("preference", "terminal-gpu")?.value ??
        !this.isolatedTest,
      applications: catalog,
      capabilities,
      serviceError: null,
      installations: this.store.list("installation"),
      checks: this.store.list("check"),
      jobs: this.store.list("job"),
      projects: this.projects.list(),
      projectOrderRevision: this.projects.orderRevision(),
      conversations: includeMessages ? this.store.list("conversation") : [],
      messages: includeMessages
        ? this.store
            .page<Message>("message", { limit: 80 })
            .items.map((message) => this.messagePreview(message))
        : [],
      runs: includeMessages ? this.store.list("run") : [],
      usage: includeMessages ? this.store.list("usage") : [],
      approvals: includeMessages ? this.store.list("approval") : [],
      terminals: this.runtime.terminalState(),
      agentTools: {
        ...this.agentTools.state(),
        limits: this.toolLimits.state(),
      },
      terminalModes: this.store.list<TerminalModePreference>(
        "terminal-mode-preference",
      ),
      chatPresetBlocks: this.store
        .list<Installation>("installation")
        .filter((i) => i.appId === "openai.codex-cli")
        .flatMap((i) => this.runtime.chatPresetBlocks(i)),
      configurationWrites: this.store.list("configuration-write"),
      autoAccept: this.runtime.autoAccept(),
      testProfile: this.isolatedTest,
      claudeTranscriptRead: this.claudeTranscriptRead(),
      claudeStructuredRoute: this.runtime.claudeRoute(),
      agentJobs: { enabled: agentJobsEnabled(this.store) },
      setup: {
        dismissed:
          this.store.get<any>("preference", setupDismissedPreferenceId)
            ?.value === true,
      },
      attention: readAttentionSettings(
        this.store.get<any>("preference", attentionPreferenceId)?.value,
      ),
      allowances: this.store.list<AllowanceSnapshot>("allowance-snapshot"),
      providerBudgets: this.providerBudgets(),
    };
  }
  /** Each owner-set budget with the usage Topsl observed against it this period. */
  private providerBudgets() {
    const budgets = this.store.list<ProviderBudget>("provider-budget");
    if (!budgets.length) return [];
    const at = new Date(),
      earliest = Math.min(
        ...budgets.map((budget) =>
          budgetPeriodStart(budget.period, at).getTime(),
        ),
      ),
      runs: Run[] = [],
      usage: UsageFact[] = [];
    // Read every run and fact of the longest period, not the newest 5,000 of
    // each. A run is stored when it is created, so the walk stops at the first
    // run older than every period; a usage fact is stored after its run, so
    // none that counts lies before the oldest run kept.
    let oldest = Infinity;
    for (const { value, sequence } of this.store.newestFirst<Run>("run")) {
      if (Date.parse(value.createdAt) < earliest) break;
      runs.push(value);
      oldest = sequence;
    }
    if (runs.length)
      for (const { value, sequence } of this.store.newestFirst<UsageFact>(
        "usage",
      )) {
        if (sequence < oldest) break;
        usage.push(value);
      }
    return budgets.map((budget) =>
      providerBudgetStatus(budget, runs, usage, at),
    );
  }
  /**
   * Remembers the owner's last ordinary terminal mode for this project and
   * provider, never a bypass mode. While auto-accept is on, terminals start in
   * its mode instead, and the remembered one is kept for when it is off.
   */
  private rememberTerminalMode(
    projectId: string,
    installation: Installation,
    mode: TerminalModeId,
  ): void {
    if (isBypassMode(mode) || this.runtime.autoAccept() !== "off") return;
    const provider = installation.appId.includes("claude") ? "claude" : "codex",
      current = this.store.get<TerminalModePreference>(
        "terminal-mode-preference",
        projectId,
      );
    if (current?.[provider] === mode) return;
    this.store.put<TerminalModePreference>("terminal-mode-preference", {
      ...current,
      id: projectId,
      [provider]: mode,
      updatedAt: now(),
    });
    this.changed(true);
  }
  providerReadiness(input: {
    projectId: string;
    builder?: RuntimeSelection;
    reviewer?: RuntimeSelection;
  }) {
    this.require<Project>("project", input.projectId);
    // A Claude Code step is ready when its installation is trusted; the owner
    // signs in and runs it in Claude Code.
    const readiness = (
      selection: RuntimeSelection | undefined,
      role: "implementer" | "reviewer",
    ) => {
      if (!selection) return null;
      const installation = this.installation(selection.installationId);
      return selection.route === "terminal"
        ? evaluateStepReadiness({ role, selection, installation })
        : this.runtime.readiness(installation, selection, role);
    };
    const roles = {
      builder: readiness(input.builder, "implementer"),
      reviewer: readiness(input.reviewer, "reviewer"),
    };
    return this.observed(input.projectId, () => ({
      mode: "coordinated" as const,
      roles,
      runnable: !!(roles.builder?.ready && roles.reviewer?.ready),
      observedAt: now(),
    }));
  }
  async prepareAssistedHandoff(input: {
    projectId: string;
    workflowId: string;
    installationId: string;
    role: "builder" | "reviewer";
    exportApproved: true;
  }) {
    this.replication.assertLocalOwner(input.projectId);
    this.installation(input.installationId);
    const result = await this.assisted.prepare(input);
    this.changed();
    return result;
  }
  async openAssistedHandoff(
    input: { projectId: string; id: string },
    confirmedMode?: TerminalModeId,
  ) {
    this.replication.assertLocalOwner(input.projectId);
    const handoff = this.assisted.get(input.projectId, input.id),
      project = await this.project(input.projectId),
      installation = this.installation(handoff.installationId);
    const provider = installation.appId.includes("claude") ? "claude" : "codex",
      // A build handoff opens in auto-accept's mode while it is on; a review
      // handoff keeps its own.
      mode =
        (handoff.role === "builder" &&
          autoAcceptTerminalMode(this.runtime.autoAccept(), provider)) ||
        handoffTerminalMode(provider, handoff.role);
    // Checked before the opening is recorded, which cannot be requested twice.
    if (
      installation.appId.endsWith("cli") &&
      isBypassMode(mode) &&
      confirmedMode !== mode
    )
      throw new Error(
        `${terminalMode(provider, mode).label} needs your confirmation in Topsl's own dialog each time.`,
      );
    if (
      this.projectBusy(project.id) ||
      this.externallyHeld(project.id) ||
      claudeStepHolding(this.store, project.id)
    )
      throw new Error(
        "Stop and reconcile the current managed/native writer before opening an assisted surface.",
      );
    this.assisted.beginOpen(input.projectId, input.id);
    this.changed();
    try {
      const result: ProjectOpenResult = {
        terminalId: await this.runtime.terminal(installation, project, {
          mode,
          confirmedMode,
        }),
        projectPath: project.realPath,
        route: "terminal",
        detail:
          "Native surface opened. Paste the reviewed pinned handoff explicitly; progress and stopping are externally controlled.",
      };
      this.assisted.opened(input.projectId, input.id, result.route);
      this.changed();
      return result;
    } catch (error) {
      this.assisted.openUncertain(input.projectId, input.id);
      this.changed();
      throw error;
    }
  }
  /**
   * Opens Claude Code for a workflow's step in Topsl's terminal, with a new
   * session id that Topsl records: a build or repair in the project folder, a
   * review in Plan in its read-only copy of the build. Topsl answers none of
   * Claude Code's questions; the owner pastes the instructions it returns.
   */
  async openClaudeStep(
    input: {
      projectId: string;
      workflowId: string;
      stepId: string;
      permissionMode?: TerminalModeId;
    },
    confirmedMode?: TerminalModeId,
  ) {
    this.replication.assertLocalOwner(input.projectId);
    if (this.openingSteps.has(input.stepId))
      throw new Error("Claude Code is already opening for this step.");
    this.openingSteps.add(input.stepId);
    try {
      const { step, workspace, instructions } = this.workflows.claudeStep(
          input.projectId,
          input.workflowId,
          input.stepId,
        ),
        project = await this.project(input.projectId),
        installation = this.installation(step.installationId);
      if (!project.trusted)
        throw new Error(
          "Approve the project folder before opening Claude Code for its workflow.",
        );
      const mode = claudeStepMode(
        step.role,
        this.runtime.autoAccept(),
        input.permissionMode,
      );
      // Checked before the opening is recorded, like any bypass terminal.
      if (isBypassMode(mode) && confirmedMode !== mode)
        throw new Error(
          `${terminalMode("claude", mode).label} needs your confirmation in Topsl's own dialog each time.`,
        );
      // One writer at a time: a build or repair opens only while nothing else
      // writes in the folder. A review opens in its own copy.
      if (
        step.role !== "reviewer" &&
        (this.projectBusy(project.id) ||
          this.externallyHeld(project.id) ||
          claudeStepHolding(this.store, project.id, step.id))
      )
        throw new Error(
          "Stop and reconcile the current managed/native writer before opening Claude Code for this step.",
        );
      const sessionId = uid();
      this.workflows.claudeStepOpening(step.id, {
        sessionId,
        mode,
        runtimeVersion: installation.version,
        executableIdentity: installation.identity,
        requestedAt: now(),
      });
      try {
        const terminalId = await this.runtime.terminal(installation, project, {
          mode,
          confirmedMode,
          sessionId,
          ...(step.role === "reviewer" ? { workspace } : {}),
        });
        this.workflows.claudeStepOpened(step.id, sessionId, { terminalId });
        return {
          terminalId,
          sessionId,
          permissionMode: mode,
          folder: step.folder,
          instructions,
        };
      } catch (error) {
        this.workflows.claudeStepOpened(step.id, sessionId, {
          error: safeError(error),
        });
        throw error;
      }
    } finally {
      this.openingSteps.delete(input.stepId);
    }
  }
  /** The terminal Topsl opened for this step that still runs, if one does. */
  private claudeStepTerminal(step: ClaudeStep): string | null {
    return (
      this.runtime
        .terminalState()
        .find((terminal) =>
          step.opens.some((open) => open.terminalId === terminal.id),
        )?.id ?? null
    );
  }
  /** Refuses while Claude Code runs, or is opening, in a terminal Topsl opened for this step. */
  private assertClaudeStepExited(stepId: string) {
    const step = this.store.get<ClaudeStep>("claude-step", stepId);
    if (!step) return;
    if (this.openingSteps.has(stepId) || this.claudeStepTerminal(step))
      throw new Error(
        "Claude Code is still running in Topsl's terminal for this step. Exit it, then confirm that it stopped.",
      );
  }
  /** Whether the owner turned on reading a step's reply from its session's transcript. */
  private claudeTranscriptRead(): boolean {
    return (
      this.store.get<{ value: unknown }>(
        "preference",
        claudeTranscriptPreferenceId,
      )?.value === true
    );
  }
  /**
   * The owner hands back Claude's final reply after confirming Claude Code
   * stopped: the text they pasted, or, with the transcript read on, the reply
   * Topsl reads from the step's latest session. A transcript Topsl cannot
   * take a reply from leaves the step waiting and says why.
   */
  async returnClaudeStep(input: {
    projectId: string;
    workflowId: string;
    stepId: string;
    reply?: string;
    source: ClaudeStepReplySource;
    claudeCodeStopped: true;
  }) {
    this.replication.assertLocalOwner(input.projectId);
    if (input.claudeCodeStopped !== true)
      throw new Error(
        "Confirm that Claude Code has stopped before handing back its reply.",
      );
    this.assertClaudeStepExited(input.stepId);
    const ids = {
      projectId: input.projectId,
      workflowId: input.workflowId,
      stepId: input.stepId,
    };
    let result;
    if (input.source === "owner-paste") {
      if (!input.reply)
        throw new Error("Paste Claude's final reply to hand it back.");
      result = await this.workflows.returnClaudeStep({
        ...ids,
        reply: input.reply,
        source: "owner-paste",
      });
    } else {
      if (input.reply !== undefined)
        throw new Error(
          "A reply Topsl reads from the transcript comes without pasted text.",
        );
      if (!this.claudeTranscriptRead())
        throw new Error(
          "Turn on reading Claude Code's transcripts in Settings, or paste Claude's final reply.",
        );
      const { step, open } = this.workflows.claudeStepSession(
        input.projectId,
        input.workflowId,
        input.stepId,
      );
      const read = await readClaudeStepReply({
        configDirectory: claudeConfigDirectory(),
        sessionId: open.sessionId,
        folder: step.folder,
        openedAt: open.requestedAt,
      });
      // Claude Code must not have opened again while Topsl read.
      this.assertClaudeStepExited(input.stepId);
      result = read.ok
        ? await this.workflows.returnClaudeStep({
            ...ids,
            reply: read.text,
            source: "claude-transcript",
            transcript: read.source,
          })
        : {
            outcome: "unread" as const,
            detail: this.workflows.claudeStepUnread(step.id, read.reason),
            state: this.require<BuilderReviewerState>(
              "builder-reviewer",
              input.workflowId,
            ),
          };
    }
    this.changed();
    return result;
  }
  async importAssistedHandoff(input: {
    projectId: string;
    id: string;
    candidateRevision: string;
    specificationId: string;
    report: string;
    source: "user-supplied" | "native-import";
    externalWritingStopped: true;
  }) {
    this.replication.assertLocalOwner(input.projectId);
    const result = await this.assisted.import(input);
    this.changed();
    return result;
  }
  /** Whether a run, a terminal or another agent tool works in the project. */
  private projectBusy(projectId: string): boolean {
    return (
      this.runtime.isProjectBusy(projectId) ||
      this.agentTools.isProjectBusy(projectId)
    );
  }
  /** Whether an assisted handoff's tool may still write in the project folder. */
  private externallyHeld(projectId: string): boolean {
    return [
      ...this.store.iterate<any>("assisted-handoff-state", { projectId }),
    ].some(
      (h) => h.state === "externally-controlled" && !h.externalWritingStopped,
    );
  }
  private changed(catalog = false): void {
    if (catalog) this.catalogDirty = true;
    if (this.closing || this.notificationTimer) return;
    this.notificationTimer = setTimeout(() => {
      this.notificationTimer = undefined;
      if (!this.closing) {
        const page = this.store.controlPage(this.publishedSequence);
        if (page.throughSequence > this.publishedSequence) {
          this.emit({
            type: "changes",
            data: { ...page, epoch: this.coordinator.ownership.instanceId },
          });
          this.publishedSequence = page.throughSequence;
        }
        // Catalog compatibility snapshots are narrow. Streaming records use
        // durable metadata invalidations and project-scoped queries only.
        const catalogKinds = [
          "project",
          "installation",
          "check",
          "job",
          "configuration-write",
          "preference",
          "codex-native-project",
          "codex-project-sync",
          "allowance-snapshot",
          "provider-budget",
        ];
        // An owner-set budget counts runs and their usage, so those change
        // the catalog only while a budget exists.
        const budgeted = () =>
          !!this.store.db
            .prepare(
              "SELECT 1 FROM documents WHERE kind='provider-budget' LIMIT 1",
            )
            .get();
        // The page's tabs follow the open terminals.
        const terminals = this.runtime
          .terminalState()
          .map((terminal) => terminal.id)
          .join();
        if (
          this.catalogDirty ||
          terminals !== this.publishedTerminals ||
          page.events.some((event) => catalogKinds.includes(event.kind)) ||
          (page.events.some((event) => ["run", "usage"].includes(event.kind)) &&
            budgeted())
        ) {
          this.catalogDirty = false;
          this.publishedTerminals = terminals;
          this.emit({ type: "state", data: this.state(false) });
        }
        const active = !!this.store.db
          .prepare(
            "SELECT 1 FROM documents WHERE (kind='run' AND json_extract(body,'$.status') IN ('starting','running','awaiting-approval')) OR (kind='job' AND json_extract(body,'$.state') IN ('downloading','verifying','applying')) LIMIT 1",
          )
          .get();
        // Attention (apps/desktop/attention.ts) needs two narrower facts:
        // whether anything runs apart from waiting for an approval, and
        // which runs wait for one.
        const running = !!this.store.db
          .prepare(
            "SELECT 1 FROM documents WHERE (kind='run' AND json_extract(body,'$.status') IN ('starting','running')) OR (kind='job' AND json_extract(body,'$.state') IN ('downloading','verifying','applying')) LIMIT 1",
          )
          .get();
        const awaitingApproval = this.store.db
          .prepare(
            "SELECT json_extract(body,'$.id') AS id, json_extract(body,'$.projectId') AS projectId FROM documents WHERE kind='run' AND json_extract(body,'$.status')='awaiting-approval' ORDER BY id LIMIT 200",
          )
          .all();
        const attention = JSON.stringify([running, awaitingApproval]);
        if (
          active !== this.publishedActivity ||
          attention !== this.publishedAttention
        ) {
          this.publishedActivity = active;
          this.publishedAttention = attention;
          this.emit({
            type: "activity",
            data: { active, running, awaitingApproval },
          });
        }
        if (page.hasMore) this.changed();
      }
    }, 40);
  }
  private require<T>(kind: string, id: string): T {
    const value = this.store.get<T>(kind, id);
    if (!value) throw new Error(`The selected ${kind} no longer exists.`);
    return value;
  }
  /** What a workflow's running turn has asked the owner, for its card. */
  private awaitingApproval(attemptId: string | null): Approval[] {
    const runId = attemptId
      ? this.store.get<ExecutionAttempt>("attempt", attemptId)?.legacyRunId
      : null;
    return runId
      ? this.store.db
          .prepare(
            "SELECT body FROM documents WHERE kind='approval' AND json_extract(body,'$.runId')=? ORDER BY rowid",
          )
          .all(runId)
          .map((row) => JSON.parse(row.body))
      : [];
  }
  /** Build mutually dependent slices and their watermark in one vault read snapshot. */
  private observed<T extends object>(
    projectId: string,
    read: () => T,
  ): Observed<T> {
    return this.store.transaction(() => ({
      ...read(),
      observation: {
        projectId,
        epoch: this.coordinator.ownership.instanceId,
        sequence: this.store.controlHead(),
        generatedAt: now(),
      },
    }));
  }
  private synchronizationSnapshot(projectId: string) {
    const inputs = [...this.store.iterate<Task>("task", { projectId })].map(
      (task) => ({
        taskId: task.id,
        ...this.revisions.inspectTaskInputs(task.id),
      }),
    );
    return {
      projectId,
      observations: this.synchronization.observations(projectId),
      sharedHeads: this.revisions.heads(projectId),
      sharedRevisions: this.revisions.revisions(projectId),
      configuration: this.synchronization.configuration(projectId),
      inputs,
    };
  }
  private candidateRetrievalSummary(projectId: string, workflowId: string) {
    const items: Array<Record<string, any>> = [];
    let total = 0;
    for (const receipt of this.store.iterate<Record<string, any>>(
      "candidate-retrieval",
      { projectId },
    )) {
      if (receipt.workflowId !== workflowId) continue;
      total++;
      // Keep bounded metadata only; grant identifiers and returned content do
      // not belong in renderer evidence. A receipt never proves comprehension.
      const {
        id,
        attemptId,
        candidateId,
        candidateRevision,
        method,
        path,
        offset,
        bytes,
        outcome,
        ranges,
        createdAt,
      } = receipt;
      items.push({
        id,
        attemptId,
        candidateId,
        candidateRevision,
        method,
        path,
        offset,
        bytes,
        outcome,
        ranges,
        createdAt,
      });
      items.sort(
        (a, b) =>
          String(b.createdAt).localeCompare(String(a.createdAt)) ||
          String(b.id).localeCompare(String(a.id)),
      );
      if (items.length > 200) items.pop();
    }
    return { items, total, truncated: total > items.length };
  }
  private installation(id: string): Installation {
    return this.require("installation", id);
  }
  private async project(id: string): Promise<Project> {
    return requireProjectFolder(this.require<Project>("project", id));
  }
  /** Re-checks known project folders; nothing is discovered. */
  private async refreshProjects(): Promise<void> {
    await this.projects.refreshAvailability();
    for (const project of this.store.iterate<Project>("project")) {
      try {
        this.coordinator.repository.ensureWorkspace(project);
      } catch {
        /* Missing/changed folders remain unverified; dispatch revalidates. */
      }
    }
  }
  async discover(): Promise<Installation[]> {
    if (this.discovery) return this.discovery;
    this.discovery = (async () => {
      const previous = this.store.list<Installation>("installation");
      const found = this.isolatedTest ? previous : await discover(previous);
      this.store.transaction(() => {
        for (const old of previous)
          if (!found.some((i) => i.id === old.id))
            this.store.remove("installation", old.id);
        for (const i of found) {
          const old = previous.find((p) => p.id === i.id);
          this.store.put("installation", i);
          this.store.immutable("installation-revision", {
            id: i.revisionId,
            installationId: i.id,
            identity: i.identity,
            version: i.version,
            path: i.realPath,
            owner: i.owner,
            channel: i.channel,
          });
          if (old && old.revisionId !== i.revisionId)
            this.store.event("installation.external-change", {
              installationId: i.id,
              from: old.revisionId,
              to: i.revisionId,
            });
        }
      });
      // Other agent tools are found by name in the same search.
      if (!this.isolatedTest) {
        await this.agentTools.find();
        this.toolLimits.follow();
      }
      this.lastDiscoveryAt = Date.now();
      this.changed();
      return found;
    })();
    try {
      return await this.discovery;
    } finally {
      this.discovery = undefined;
    }
  }
  review(
    kind:
      | "plan"
      | "configuration-plan"
      | "approval"
      | "workflow-check-plan"
      | "workflow-acceptance"
      | "workspace-plan"
      | "integration-plan"
      | "parallel-acceptance"
      | "advanced-acceptance"
      | "replication-plan"
      | "replication-conflict"
      | "workflow-dispatch-inputs"
      | "candidate-review-plan"
      | "advanced-review-plan"
      | "assisted-handoff"
      | "claude-step"
      | "goal-acceptance"
      | "goal-application"
      | "goal-commit"
      | "agent-tool"
      | "agent-tool-copy"
      | "loop-authority"
      | "loop-policy"
      | "loop-publication",
    id: string,
  ): LifecyclePlan | ConfigurationPlan | Approval | CheckPlan | unknown {
    // Refused before any dialog when the program is gone.
    if (kind === "agent-tool") return this.agentTools.review(id);
    if (kind === "agent-tool-copy") return this.agentTools.reviewCopy(id);
    if (kind === "loop-authority") return this.loops.authorityReview(id);
    if (kind === "loop-policy") {
      // `${runId}:${base64url(JSON policy)}`: the proposed change to confirm.
      const at = id.indexOf(":");
      const proposed = JSON.parse(
        Buffer.from(id.slice(at + 1), "base64url").toString("utf8"),
      );
      return this.loops.authorityReview(id.slice(0, at), proposed);
    }
    if (kind === "loop-publication")
      // Refused before any dialog when the folder needs reconciliation.
      return this.loops.publicationReview(id).then(({ plan: _, ...review }) => {
        if (review.problems.length) throw new Error(review.problems.join(" "));
        return review;
      });
    if (kind === "goal-commit") {
      // `${goalId}:${base64url(message)}`: the commit to confirm. Refused
      // before any dialog when Git or the applied files are not ready.
      const at = id.lastIndexOf(":");
      return goalCommitReview(
        this.store,
        id.slice(0, at),
        Buffer.from(id.slice(at + 1), "base64url").toString("utf8"),
      ).then(({ applied: _, ...review }) => {
        if (review.problems.length) throw new Error(review.problems.join(" "));
        return review;
      });
    }
    if (kind === "goal-application")
      // Refused before any dialog when the folder is dirty, changed or not Git.
      return this.orchestration.applicationReview(id).then((review) => {
        if (review.problems.length) throw new Error(review.problems.join(" "));
        return review;
      });
    if (kind === "workflow-dispatch-inputs") {
      const state = this.require<BuilderReviewerState>("builder-reviewer", id),
        workflow = this.require<{ revision: number; objective: string }>(
          "workflow",
          id,
        ),
        candidate = this.require<CandidateSnapshot>(
          "candidate",
          state.candidateId,
        );
      const body = {
        workflowId: id,
        projectId: state.projectId,
        expectedRevision: workflow.revision,
        objective: workflow.objective,
        specificationId: state.specificationId,
        builder: state.builder,
        reviewer: state.reviewer,
        workspace: candidate.sourceRoot,
        baseRevision: candidate.baseRevision,
        candidateRevision: candidate.revision,
        files: candidate.files.map((file) => ({
          path: file.path,
          hash: file.hash,
          bytes: file.bytes,
        })),
        omissions: candidate.omissions,
        selection: state.selection,
      };
      return { ...body, digest: hash(stable(body)) };
    }
    if (kind === "goal-acceptance") {
      const view = this.orchestration.goalView(id);
      const candidate = view.goal.candidateId
        ? this.require<CandidateSnapshot>("candidate", view.goal.candidateId)
        : null;
      return {
        id,
        objective: view.goal.objective,
        targetRevision: candidate?.revision ?? null,
        // Shown in the confirmation, so the owner sees what is accepted.
        files: this.goalChanges(view.goal),
        digest: this.orchestration.acceptanceDigest(id),
        detail: view.goal.detail,
        review: view.review
          ? {
              result: view.review.result,
              reports: view.review.includedContributionIds.length,
              findings: view.review.findings.map((f) => ({
                title: f.title,
                disposition: f.disposition,
                members: f.observations.map((o) => o.memberId),
              })),
            }
          : null,
        checks: view.checks.results.map((c) => ({
          definition: c.definitionId,
          label: c.label,
          result: c.result,
          targetRevision: candidate?.revision ?? null,
        })),
      };
    }
    if (kind === "advanced-acceptance")
      return {
        id,
        state: this.advanced.state(id),
        digest: this.advanced.acceptanceDigest(id),
      };
    if (kind === "replication-conflict")
      return this.replication.conflictPreview(id);
    if (kind === "parallel-acceptance") {
      const state = this.parallel.state(id);
      return {
        id,
        state,
        digest: this.parallel.acceptanceDigest(id),
        combinedCandidate: state.combinedCandidateId
          ? this.require("candidate", state.combinedCandidateId)
          : null,
      };
    }
    if (kind === "workflow-acceptance") {
      const state = this.require<BuilderReviewerState>("builder-reviewer", id),
        candidate = this.require<CandidateSnapshot>(
          "candidate",
          state.candidateId,
        );
      return {
        id,
        objective: this.require<{ objective: string }>("workflow", id)
          .objective,
        targetRevision: candidate.revision,
        digest: this.workflows.acceptanceDigest(id),
        detail: state.detail,
        reviewArtifactId: state.reviewArtifactId,
        findings: state.findings.map((id) =>
          this.require<WorkflowFinding>("workflow-finding", id),
        ),
        checks: this.workflows.list(state.projectId).find((w) => w.id === id)
          ?.checksStatus,
        isolation: state.isolation,
        // Acceptance shows where each Claude Code step's reply came from.
        claudeSteps: this.workflows.claudeStepProvenance(id),
      };
    }
    return this.require(kind, id);
  }
  command(command: Command, trusted: TrustedInput = {}): Promise<any> {
    if (this.closing)
      return Promise.reject(
        new Error("The service is shutting down; new commands are stopped."),
      );
    const operation = this.commandOwned(command, trusted);
    this.operations.add(operation);
    void operation.then(
      () => this.operations.delete(operation),
      () => this.operations.delete(operation),
    );
    return operation;
  }
  /** Whether experimental.recursiveLooping is on. */
  private loopsEnabled(): boolean {
    return (
      this.store.get<{ enabled: boolean }>("preference", LOOP_FEATURE_FLAG)
        ?.enabled ?? false
    );
  }
  /**
   * Provider quota a runtime reported as reached, and owner allowances used
   * up, for the providers a loop's next work would use.
   */
  private loopProviderLimits(
    providers: Array<"codex" | "claude">,
    native: NativeRouteBinding[] = [],
  ) {
    // A native allowance that reported its limit, or a connection paused at
    // it, holds every route with the same quota owner.
    const limits: ProviderLimit[] = nativeAllowanceLimits(native, {
      quotaWait: (owner) => this.native.harness.resources.quotaWait(owner),
      connectionState: (connectionId) =>
        this.native.routeInfos().find((r) => r.connection.id === connectionId)
          ?.connection.state ?? null,
    });
    for (const snapshot of this.store.list<AllowanceSnapshot>(
      "allowance-snapshot",
    )) {
      if (!providers.includes(snapshot.provider as "codex")) continue;
      for (const bucket of snapshot.buckets)
        if (bucket.limitReached) {
          const reset = [bucket.primary, bucket.secondary]
            .map((w) => w?.resetsAtSeconds)
            .filter((v): v is number => typeof v === "number")
            .sort()
            .at(-1);
          limits.push({
            provider: snapshot.provider as "codex",
            kind: "quota",
            detail: `${bucket.name ?? bucket.id}: ${bucket.limitReached} (reported by the runtime)`,
            retryAt: reset ? new Date(reset * 1000).toISOString() : null,
          });
        }
    }
    for (const budget of this.providerBudgets())
      if (
        providers.includes(budget.provider as "codex") &&
        budget.remaining <= 0
      )
        limits.push({
          provider: budget.provider as "codex",
          kind: "allowance",
          detail: `Your ${budget.period} budget of ${budget.tokens} tokens is used (${budget.complete ? "complete" : "incomplete"} measurement).`,
          retryAt: null,
        });
    return limits;
  }
  private background(operation: Promise<unknown>): void {
    this.operations.add(operation);
    void operation.then(
      () => this.operations.delete(operation),
      () => this.operations.delete(operation),
    );
  }
  private async commandOwned(
    command: Command,
    trusted: TrustedInput = {},
  ): Promise<any> {
    this.coordinator.ownership.assertOwner();
    if (!("requestId" in command)) {
      const result = await this.dispatchCommand(command, trusted);
      if (
        /^(theme|discover|trust-installation|select-runtime|runtime-(connect|models|account|qualify)|lifecycle-|project-(?!files-query$)|codex-project-|configuration-apply)/.test(
          command.type,
        )
      )
        this.changed(true);
      return result;
    }
    const digest = hash(stable(command));
    const existing = this.store.get<any>("command-receipt", command.requestId);
    if (existing) {
      if (existing.digest !== digest)
        throw new Error("Request identity was reused with changed parameters.");
      if (existing.state === "completed") return existing.result;
      throw new Error(
        existing.error ??
          "This request is pending or its outcome is unknown. Inspect recorded state before issuing a replacement request.",
      );
    }
    this.store.put("command-receipt", {
      id: command.requestId,
      digest,
      state: "prepared",
      createdAt: now(),
    });
    try {
      const result = await this.dispatchCommand(command, trusted);
      this.store.put("command-receipt", {
        id: command.requestId,
        digest,
        state: "completed",
        result: result ?? null,
        completedAt: now(),
      });
      return result;
    } catch (error) {
      this.store.put("command-receipt", {
        id: command.requestId,
        digest,
        state: "failed",
        error: safeError(error),
        completedAt: now(),
      });
      throw error;
    }
  }
  private messagePreview(message: Message) {
    return {
      ...message,
      text: message.text.slice(0, 6000),
      totalChars: message.text.length,
      truncated: message.text.length > 6000,
    };
  }
  private assertCommandOwner(command: Command) {
    let projectId: string | undefined,
      action: "execution" | "integration" = "execution";
    if (
      [
        "builder-reviewer-create",
        "workflow-create",
        "task-create",
        "terminal-open",
        "agent-tool-open",
        "agent-tool-resume",
        "agent-tool-copy-remove",
        "project-open",
        "claude-step-open",
        "claude-step-return",
      ].includes(command.type)
    )
      projectId = (command as { projectId: string }).projectId;
    else if (
      [
        "builder-reviewer-advance",
        "builder-reviewer-specification-restart",
        "builder-reviewer-accept",
      ].includes(command.type)
    )
      projectId = this.require<{ projectId: string }>(
        "builder-reviewer",
        (command as { id: string }).id,
      ).projectId;
    else if (["parallel-create"].includes(command.type))
      projectId = this.require<{ projectId: string }>(
        "workflow",
        (command as { workflowId: string }).workflowId,
      ).projectId;
    else if (
      [
        "parallel-dispatch",
        "parallel-integration-preview",
        "parallel-accept",
      ].includes(command.type)
    ) {
      projectId = this.require<{ projectId: string }>(
        "parallel-specialists",
        (command as { id: string }).id,
      ).projectId;
      if (command.type !== "parallel-dispatch") action = "integration";
    } else if (command.type === "parallel-integration-apply") {
      projectId = this.require<{ projectId: string }>(
        "integration-plan",
        command.id,
      ).projectId;
      action = "integration";
    } else if (command.type === "task-run")
      projectId = this.require<Task>("task", command.id).projectId;
    else if (command.type === "run-start")
      projectId = this.require<Conversation>(
        "conversation",
        command.conversationId,
      ).projectId;
    if (projectId) this.replication.assertLocalOwner(projectId, action);
  }
  private async dispatchCommand(
    command: Command,
    trusted: TrustedInput,
  ): Promise<any> {
    this.coordinator.ownership.assertOwner();
    this.assertCommandOwner(command);
    if (command.type.startsWith("native-"))
      return this.native.command(
        command as Parameters<NativeService["command"]>[0],
        trusted,
      );
    switch (command.type) {
      case "environment-selection-create": {
        const project = this.require<Project>("project", command.projectId);
        if (!project.trusted)
          throw new Error(
            "Trust this project before defining an execution recipe.",
          );
        const { type: _, requestId: __, ...selection } = command;
        return environmentSelection(this.store, selection);
      }
      case "check-authorization-reuse-preview": {
        const authorization = this.require<any>(
          "check-authorization-definition",
          command.id,
        );
        if (authorization.projectId !== command.projectId)
          throw new Error("Execution authorization is outside this project.");
        return reuseCheckAuthorization(
          this.store,
          command.id,
          command.candidateId,
          command.taskId,
        );
      }
      case "environment-detect": {
        const project = this.require<Project>("project", command.projectId);
        if (!project.trusted)
          throw new Error(
            "Trust this project before detecting executable recipes.",
          );
        return detectEnvironments(this.store, project);
      }
      case "environment-instances-query":
        this.require<Project>("project", command.projectId);
        return this.observed(command.projectId, () =>
          new PreparedEnvironments(this.store).list(command.projectId),
        );
      case "environment-instance-inspect":
        this.require<Project>("project", command.projectId);
        return this.observed(command.projectId, () =>
          new PreparedEnvironments(this.store).inspect(
            command.projectId,
            command.id,
          ),
        );
      case "check-authorization-revoke": {
        const authorization = this.require<any>(
          "check-authorization-definition",
          command.id,
        );
        if (authorization.projectId !== command.projectId)
          throw new Error("Execution authorization is outside this project.");
        this.store.put("check-authorization-revoked", {
          id: command.id,
          projectId: command.projectId,
          revokedAt: now(),
        });
        this.changed();
        return null;
      }
      case "round-2-features-query":
        this.require<Project>("project", command.projectId);
        return this.observed(command.projectId, () => ({
          features: round2Features(this.store),
        }));
      case "workflow-readiness-query":
        return this.providerReadiness(command);
      case "assisted-handoff-prepare":
        return this.prepareAssistedHandoff(command);
      case "assisted-handoff-open":
        return this.openAssistedHandoff(command, trusted.confirmedTerminalMode);
      case "assisted-handoff-import":
        return this.importAssistedHandoff(command);
      case "assisted-handoff-query":
        return this.assisted.query(command.projectId, command.workflowId);
      case "claude-step-open":
        return this.openClaudeStep(command, trusted.confirmedTerminalMode);
      case "claude-step-return":
        return this.returnClaudeStep(command);
      case "workflow-draft-query":
        return this.observed(command.projectId, () => ({
          draft: new WorkflowDrafts(this.store).query(
            command.projectId,
            command.workflowId,
          ),
        }));
      case "workflow-draft-save": {
        const draft = new WorkflowDrafts(this.store).save(
          command.projectId,
          command.workflowId,
          command.expectedRevision,
          command.draft,
        );
        this.changed();
        return this.observed(command.projectId, () => ({ draft }));
      }
      case "workflow-draft-delete":
        new WorkflowDrafts(this.store).delete(
          command.projectId,
          command.workflowId,
          command.expectedRevision,
        );
        this.changed();
        return null;
      case "usage-budget-query":
        this.require<Project>("project", command.projectId);
        return this.observed(
          command.projectId,
          () =>
            this.store.get(
              "preference",
              `usage-budget:${command.projectId}`,
            ) ?? {
              tokens: null,
              wallMs: null,
            },
        );
      case "usage-budget-save":
        this.require<Project>("project", command.projectId);
        this.store.put("preference", {
          id: `usage-budget:${command.projectId}`,
          projectId: command.projectId,
          tokens: command.tokens,
          wallMs: command.wallMs,
        });
        this.changed();
        return { tokens: command.tokens, wallMs: command.wallMs };
      case "advanced-query":
        return this.observed(command.projectId, () =>
          this.advanced.status(command.projectId),
        );
      case "advanced-check-preview":
        return this.advanced.previewCheck(
          command.id,
          command.expectedRevision,
          command.submissionId,
          command.definition,
          command.candidateId,
        );
      case "advanced-check-apply":
        if (!trusted.digest)
          throw new Error(
            "Advanced process checks require native approval of the exact frozen inputs and command.",
          );
        return this.advanced.runCheck(command.id, trusted.digest);
      case "advanced-test-candidate-capture":
        return this.advanced.captureVerificationCandidate(
          command.id,
          command.expectedRevision,
          command.workspaceId,
          command.selectedPaths,
          command.approvedUntracked,
        );
      case "advanced-review-preview":
        return this.advanced.previewProposalReview(
          command.id,
          command.expectedRevision,
        );
      case "advanced-review-confirm":
        if (!trusted.digest)
          throw new Error(
            "Manual proposal verification requires native review of the exact frozen proposal and rubric.",
          );
        return this.advanced.confirmProposalReview(command.id, trusted.digest);
      case "advanced-capture":
        return this.advanced.capture(
          command.id,
          command.expectedRevision,
          command.key,
          command.approvedUntracked,
        );
      case "optional-feature-set": {
        this.store.put("preference", {
          id: `optional-${command.feature}`,
          enabled: command.enabled,
        });
        const result =
          command.feature === "advanced"
            ? this.advanced.setEnabled(command.enabled)
            : this.replication.setEnabled(command.enabled);
        this.changed();
        return result;
      }
      case "advanced-create": {
        const { type: _, requestId: __, ...input } = command;
        return this.advanced.create(input);
      }
      case "advanced-dispatch":
        return this.advanced.dispatch(
          command.id,
          command.expectedRevision,
          command.key,
        );
      case "advanced-freeze":
        return this.advanced.freeze(
          command.id,
          command.expectedRevision,
          command.key,
          command.artifactId,
        );
      case "advanced-submissions":
        return this.advanced.submissions(command.id);
      case "advanced-evaluate":
        return this.advanced.evaluate(
          command.id,
          command.expectedRevision,
          command.submissionId,
          command.measurements,
        );
      case "advanced-select":
        return this.advanced.select(
          command.id,
          command.expectedRevision,
          command.submissionId,
        );
      case "advanced-bind-verification":
        return this.advanced.bindVerification(
          command.id,
          command.expectedRevision,
          command.verificationIds,
          command.frozenTestSubmissionId,
        );
      case "advanced-checkpoint":
        return this.advanced.checkpoint(
          command.id,
          command.expectedRevision,
          command.nextDriverKey,
          command.reproductionVerificationId,
          command.experimentArtifactId,
        );
      case "advanced-accept":
        if (!trusted.digest)
          throw new Error(
            "Advanced acceptance requires explicit native review of current frozen evidence.",
          );
        return this.advanced.accept(
          command.id,
          command.expectedRevision,
          trusted.digest,
        );
      case "routing-preset-save":
        return this.advanced.savePreset(command);
      case "routing-measure":
        return this.advanced.measureRouting(
          command.presetId,
          command.taskId,
          command.escapedDefects,
        );
      case "replication-query":
        return command.projectId
          ? this.observed(command.projectId, () =>
              this.replication.status(command.projectId),
            )
          : this.replication.status();
      case "replication-device-preview":
        return this.replication.previewDevice(
          command.identity,
          command.approvedProjectIds,
        );
      case "replication-mapping-preview":
        if (!trusted.selectedPath)
          throw new Error(
            "Select the local mapping folder in the native dialog.",
          );
        return this.replication.previewMapping(
          command.projectId,
          command.logicalWorkspaceId,
          trusted.selectedPath,
        );
      case "replication-owner-preview":
        return this.replication.previewOwner(command.projectId);
      case "replication-stage-preview":
        return this.replication.previewStage(
          command.recordId,
          command.projectId,
          command.content,
        );
      case "replication-export-preview":
        return this.replication.previewExport(
          command.targetDeviceId,
          command.recordIds,
        );
      case "replication-plan-apply": {
        if (!trusted.digest)
          throw new Error(
            "Replication requires native approval of this exact preview.",
          );
        const plan = this.require<{
          kind: "device" | "mapping" | "owner" | "stage" | "export";
        }>("replication-plan", command.id);
        if (plan.kind === "device")
          return this.replication.approveDevice(command.id, trusted);
        if (plan.kind === "mapping")
          return this.replication.approveMapping(command.id, trusted);
        if (plan.kind === "owner")
          return this.replication.approveOwner(command.id, trusted);
        if (plan.kind === "export")
          return this.replication.exportApproved(command.id, trusted);
        const record = this.replication.approveStage(command.id, trusted);
        // Request receipts retain only identifiers/revisions, never a second portable content copy.
        return {
          id: record.id,
          projectId: record.projectId,
          revision: record.revision,
          kind: record.content.kind,
        };
      }
      case "replication-chunk":
        return this.replication.outgoingChunk(command.id, command.index);
      case "replication-import-begin":
        return this.replication.beginImport(command.manifest);
      case "replication-import-chunk":
        return this.replication.receiveChunk(command.id, command.chunk);
      case "replication-import-complete":
        return this.replication.completeImport(command.id);
      case "replication-conflict-preview":
        return this.replication.conflictPreview(command.id);
      case "replication-conflict-resolve": {
        const record = this.replication.resolveConflict(
          command.id,
          command.choice,
          trusted,
        );
        return {
          id: record.id,
          projectId: record.projectId,
          revision: record.revision,
        };
      }
      case "replication-delete":
        if (!trusted.approved)
          throw new Error("Deletion propagation requires native confirmation.");
        this.replication.deleteRecord(command.recordId, command.projectId);
        return null;
      case "replication-device-revoke":
        if (!trusted.approved)
          throw new Error("Device revocation requires native confirmation.");
        this.replication.revokeDevice(command.deviceId);
        return null;
      case "history-message": {
        const message = this.require<Message>("message", command.id);
        if (message.projectId !== command.projectId)
          throw new Error("Message belongs to another project.");
        const end = command.offset + command.limit;
        return {
          ...message,
          text: message.text.slice(command.offset, end),
          totalChars: message.text.length,
          offset: command.offset,
          nextOffset: end < message.text.length ? end : null,
        };
      }
      case "navigation-query": {
        const savedNavigation = this.store.get<any>("preference", "navigation");
        if (command.projectId) {
          // A project opens at its last viewed session, else its newest
          // session or loop, else the New session page.
          this.require<Project>("project", command.projectId);
          const remembered = this.threadIn(
            command.projectId,
            savedNavigation?.lastThreads?.[command.projectId],
          );
          return {
            projectId: command.projectId,
            threadId:
              remembered ??
              this.projectThreads(command.projectId)[0]?.threadId ??
              null,
          };
        }
        const legacyView = savedNavigation?.projectView;
        return {
          projectId: savedNavigation?.projectId ?? null,
          workflowId: savedNavigation?.workflowId ?? null,
          projectView: validProjectView(legacyView),
          section: projectSection(legacyView),
          // A goal thread saved before sessions opens its session.
          threadId: parseThreadId(savedNavigation?.threadId)
            ? (this.sessions.resolveThread(savedNavigation.threadId)
                ?.threadId ?? null)
            : null,
        };
      }
      case "navigation-save": {
        const previous = this.store.get<any>("preference", "navigation");
        const lastThreads: Record<string, string> = {
          ...(previous?.lastThreads ?? {}),
        };
        // Only an open session or loop is remembered; tools and the New
        // session page keep the project's last viewed session.
        if (
          command.projectId &&
          command.projectView === "coordinator" &&
          command.threadId &&
          this.threadIn(command.projectId, command.threadId)
        )
          lastThreads[command.projectId] = command.threadId;
        this.store.put("preference", {
          id: "navigation",
          projectId: command.projectId,
          workflowId:
            command.workflowId ??
            (previous?.projectId === command.projectId
              ? previous.workflowId
              : null),
          projectView: command.projectView,
          threadId: command.threadId ?? null,
          lastThreads,
        });
        return null;
      }
      case "project-threads-page": {
        this.require<Project>("project", command.projectId);
        const threads = this.projectThreads(command.projectId).filter((t) =>
          threadMatchesQuery(t, command.query ?? ""),
        );
        const start = Number(command.cursor ?? 0) || 0;
        return {
          threads: threads.slice(start, start + command.limit),
          total: threads.length,
          nextCursor:
            start + command.limit < threads.length
              ? String(start + command.limit)
              : null,
        };
      }
      case "scope-events":
        this.require<Project>("project", command.projectId);
        return {
          ...this.store.controlPage(
            command.afterSequence,
            command,
            command.limit,
          ),
          epoch: this.coordinator.ownership.instanceId,
        };
      case "history-page": {
        this.require<Project>("project", command.projectId);
        const options = {
          conversationId: command.conversationId,
          cursor: command.cursor,
          limit: command.limit,
        };
        const page =
          command.query === undefined
            ? this.store.messagesPage({
                ...options,
                projectId: command.projectId,
              })
            : this.store.searchPage(command.projectId, command.query, options);
        return this.observed(command.projectId, () => ({
          ...page,
          items: page.items.map((message) => this.messagePreview(message)),
        }));
      }
      case "history-conversations":
        this.require<Project>("project", command.projectId);
        return this.observed(command.projectId, () =>
          this.store.page("conversation", {
            projectId: command.projectId,
            cursor: command.cursor,
            limit: command.limit,
          }),
        );
      case "scope-snapshot":
        this.require<Project>("project", command.projectId);
        return this.observed(command.projectId, () => ({
          sequence: this.store.controlHead(),
          epoch: this.coordinator.ownership.instanceId,
          projectId: command.projectId,
          generatedAt: now(),
          coordination: this.coordinator.snapshot(command.projectId),
          synchronization: this.synchronizationSnapshot(command.projectId),
          conversations: this.store.page("conversation", {
            projectId: command.projectId,
            limit: 200,
          }).items,
          conversationCursor: this.store.page("conversation", {
            projectId: command.projectId,
            limit: 200,
          }).nextCursor,
          runs: this.store.page("run", {
            projectId: command.projectId,
            limit: 200,
          }).items,
          approvals: this.store.db
            .prepare(
              "SELECT a.body FROM documents a JOIN documents r ON r.kind='run' AND r.id=json_extract(a.body,'$.runId') WHERE a.kind='approval' AND json_extract(r.body,'$.projectId')=? ORDER BY a.rowid DESC LIMIT 100",
            )
            .all(command.projectId)
            .map((row) => JSON.parse(row.body)),
          terminals: this.runtime
            .terminalState()
            .filter((terminal) => terminal.projectId === command.projectId),
          usage: this.store.db
            .prepare(
              "SELECT u.body FROM documents u JOIN documents r ON r.kind='run' AND r.id=json_extract(u.body,'$.runId') WHERE u.kind='usage' AND json_extract(r.body,'$.projectId')=? ORDER BY u.rowid DESC LIMIT 500",
            )
            .all(command.projectId)
            .map((row) => JSON.parse(row.body)),
          messages: ((page) => ({
            ...page,
            items: page.items.map((message) => this.messagePreview(message)),
          }))(
            this.store.messagesPage({
              projectId: command.projectId,
              conversationId: command.conversationId,
              limit: 80,
            }),
          ),
        }));
      case "managed-workspaces-query":
        this.require<Project>("project", command.projectId);
        return this.observed(command.projectId, () => ({
          workspaces: this.managedWorkspaces.list(command.projectId),
          concurrency: this.coordinator.concurrency.snapshot(),
        }));
      case "workspace-create-preview":
        return this.managedWorkspaces.previewCreate(command);
      case "workspace-remove-preview":
        return this.managedWorkspaces.previewRemove(command.id);
      case "workspace-plan-apply":
        if (!trusted.digest)
          throw new Error(
            "Workspace creation/cleanup requires native approval of this exact input snapshot and filesystem operation.",
          );
        return this.managedWorkspaces.apply(command.id, trusted.digest);
      case "orchestration-query": {
        this.require<Project>("project", command.projectId);
        const view = this.orchestration.view(
          command.projectId,
          command.conversationId,
          { setup: command.setup },
        );
        // What each goal's candidate changes, for Results → Changes (W3-3).
        return {
          ...view,
          goals: view.goals.map((g: any) => ({
            ...g,
            candidateChanges: this.goalChanges(g.goal),
          })),
        };
      }
      case "coordinator-threads":
        return command.projectIds
          .filter((projectId) => this.store.get<Project>("project", projectId))
          .map((projectId) => {
            const threads = this.projectThreads(projectId);
            // Up to as many older threads that wait on the owner follow the
            // newest ones; the count covers every waiting thread, and All
            // sessions lists the rest (docs/UX_Cleanup_Plan.md §4).
            let waiting = 0;
            return {
              projectId,
              total: threads.length,
              needsYou: threads.filter((t) => t.needsYou).length,
              threads: threads.filter(
                (t, index) =>
                  index < command.limit ||
                  (!!t.needsYou && waiting++ < command.limit),
              ),
            };
          });
      case "orchestration-conversation-start":
        this.require<Project>("project", command.projectId);
        return this.orchestration.startConversation(command);
      case "orchestration-conversation-create":
        this.require<Project>("project", command.projectId);
        return this.orchestration.createConversation(command);
      case "orchestration-message":
        return this.orchestration.post(command);
      case "session-create": {
        this.require<Project>("project", command.projectId);
        const { type: _, ...input } = command;
        return this.sessions.create(input);
      }
      case "session-list":
        this.require<Project>("project", command.projectId);
        return this.sessions.list(command.projectId);
      case "session-query":
        return this.sessions.query(command.sessionId);
      case "session-update":
        return this.sessions.update(command);
      case "session-message":
        return this.sessions.message(command);
      case "session-choose":
        return this.sessions.choose(command);
      case "session-queue":
        return this.sessions.queue(command);
      case "session-control":
        return this.sessions.control(command);
      case "session-role-save":
        return this.sessions.saveRole(command);
      case "orchestration-group-set":
        this.require<Project>("project", command.projectId);
        return this.orchestration.setGroup(command);
      case "orchestration-member-release":
        return this.orchestration.releaseMember(command);
      case "orchestration-roster-release":
        return this.orchestration.releaseRoster(command);
      case "orchestration-policy-set":
        this.require<Project>("project", command.projectId);
        return this.orchestration.repo.receipt(
          command.commandId,
          command.projectId,
          "policy-set",
          () => {
            const policy = this.orchestration.repo.setPolicy(command);
            this.changed();
            return policy;
          },
        );
      case "orchestration-role-define":
        this.require<Project>("project", command.projectId);
        return this.orchestration.defineRole(command);
      case "orchestration-control":
        return this.orchestration.controlCommand(command);
      case "orchestration-round-restart":
        return this.orchestration.restartRound(command);
      case "orchestration-branch-choose":
        return this.orchestration.chooseBranch(command);
      case "orchestration-finding-decide":
        return this.orchestration.decideFinding(command);
      case "orchestration-repair":
        return this.orchestration.repair(command);
      case "orchestration-accept":
        if (!trusted.digest)
          throw new Error(
            "Goal acceptance requires native confirmation of the exact reviewed candidate and review-group evidence.",
          );
        return this.orchestration.accept({
          goalId: command.goalId,
          digest: trusted.digest,
          commandId: command.commandId,
        });
      case "orchestration-checks-set":
        return this.orchestration.setChecks(command);
      case "orchestration-checks-preview":
        return this.orchestration.previewChecks(command);
      case "orchestration-check-apply":
        if (!trusted.digest)
          throw new Error(
            "Check execution requires native approval of its exact command and candidate revision.",
          );
        return this.orchestration.runCheck({
          planId: command.id,
          digest: trusted.digest,
        });
      case "orchestration-conflict-resolve":
        return this.orchestration.resolveConflicts(command);
      case "orchestration-apply":
        if (!trusted.digest)
          throw new Error(
            "Applying a candidate requires native confirmation of the exact files and project folder.",
          );
        return this.orchestration.apply({
          goalId: command.goalId,
          digest: trusted.digest,
          commandId: command.commandId,
        });
      case "loop-feature-set":
        this.store.transaction(() => {
          this.store.put("preference", {
            id: LOOP_FEATURE_FLAG,
            enabled: command.enabled,
          });
          this.store.event("loop.feature-set", { enabled: command.enabled });
        });
        // Turning the feature off pauses running loops at once; Stop stays
        // available for them (docs/Recursive_Looping.md).
        if (!command.enabled) await this.loops.holdWhileDisabled();
        this.changed();
        return { enabled: command.enabled };
      case "loop-query":
        this.require<Project>("project", command.projectId);
        return {
          enabled: this.loopsEnabled(),
          runs: this.loops.list(command.projectId),
        };
      case "loop-inspect":
        return this.loops.view(command.runId);
      case "loop-timeline":
        return this.loops.timeline(
          command.runId,
          command.cursor,
          command.limit,
        );
      case "loop-create": {
        this.require<Project>("project", command.projectId);
        const { type: _, ...input } = command;
        if (!input.conversationId) return this.loops.create(input);
        // A loop created in a session joins that session's work queue.
        const conversation = this.store.get<{ projectId: string }>(
          "orch-conversation",
          input.conversationId,
        );
        if (conversation?.projectId !== input.projectId)
          throw new Error("That session belongs to another project.");
        const sessionId = input.conversationId;
        return this.sessions.serial(sessionId, async () => {
          const created = await this.loops.create(input);
          if (this.orchestration.session(sessionId))
            this.sessions.refresh(sessionId);
          this.changed();
          return created;
        });
      }
      case "loop-start": {
        if (!trusted.digest)
          throw new Error(
            "Starting a loop establishes its authority; it needs your native confirmation of what the run will do.",
          );
        const digest = trusted.digest;
        return this.inSessionOf(command.runId, () =>
          this.loops.start({
            runId: command.runId,
            digest,
            commandId: command.commandId,
          }),
        );
      }
      case "loop-goals-update": {
        const { type: _, ...input } = command;
        return this.loops.updateGoals(input);
      }
      case "loop-policy-update":
        return this.loops.updatePolicy({
          runId: command.runId,
          expectedRevision: command.expectedRevision,
          policy: command.policy,
          digest: trusted.digest ?? null,
          commandId: command.commandId,
        });
      case "loop-override-set":
        return this.loops.setOverride({ ...command, source: "editor" });
      case "loop-override-release":
        return this.loops.releaseOverride(command);
      case "loop-control":
        return this.inSessionOf(command.runId, () =>
          this.loops.control(command),
        );
      case "loop-message":
        return this.loops.message(command);
      case "loop-checkpoint-export":
        return this.loops.exportCheckpoint(command);
      case "loop-publication-preview": {
        const { plan: _, ...review } = await this.loops.publicationReview(
          command.runId,
        );
        return review;
      }
      case "loop-publication-apply":
        if (!trusted.digest)
          throw new Error(
            "Publishing writes your project folder; it needs your native confirmation of the exact files.",
          );
        return this.loops.publish({
          runId: command.runId,
          digest: trusted.digest,
          commandId: command.commandId,
        });
      case "loop-publication-reconcile":
        return this.loops.reconcilePublication(command);
      case "parallel-create":
        return this.parallel.create(command);
      case "parallel-query":
        this.require<Project>("project", command.projectId);
        for (const state of this.parallel.list(command.projectId))
          await this.parallel.observe(state.id);
        return this.observed(command.projectId, () => ({
          workflows: this.parallel.list(command.projectId),
          queue: this.coordinator.repository.all("integration-submission", {
            projectId: command.projectId,
          }),
          concurrency: this.coordinator.concurrency.snapshot(),
        }));
      case "parallel-dispatch":
        return this.parallel.dispatch(
          command.id,
          command.expectedRevision,
          command.key,
        );
      case "parallel-submit":
        return this.parallel.submit(
          command.id,
          command.expectedRevision,
          command.key,
          command.approvedUntracked,
        );
      case "parallel-integration-preview":
        return this.parallel.previewIntegration(
          command.id,
          command.expectedRevision,
          command.resolutions,
        );
      case "parallel-integration-apply":
        if (!trusted.digest)
          throw new Error(
            "Integration requires native approval of exact submitted candidates and conflict resolutions.",
          );
        return this.parallel.applyIntegration(command.id, trusted.digest);
      case "parallel-checks-preview":
        return this.parallel.previewChecks(
          command.id,
          command.expectedRevision,
        );
      case "parallel-check-apply":
        if (!trusted.digest)
          throw new Error(
            "Combined checks require native approval of the exact command and revision.",
          );
        return this.parallel.runCheck(command.id, trusted.digest);
      case "parallel-accept":
        if (!trusted.digest)
          throw new Error(
            "Combined acceptance requires explicit native confirmation of current evidence.",
          );
        return this.parallel.accept(
          command.id,
          command.expectedRevision,
          trusted.digest,
        );
      case "parallel-cancel": {
        const result = await this.parallel.cancel(
          command.id,
          command.expectedRevision,
        );
        this.checks.cancelWorkflow(command.id);
        return result;
      }
      case "synchronization-query": {
        this.require<Project>("project", command.projectId);
        return this.observed(command.projectId, () =>
          this.synchronizationSnapshot(command.projectId),
        );
      }
      case "shared-revision-publish": {
        this.require<Project>("project", command.projectId);
        if (command.recordId.startsWith("workflow-specification:"))
          throw new Error(
            "Use the workflow specification publish action to update workflow requirements.",
          );
        const result = this.revisions.publish(command);
        this.changed();
        return result;
      }
      case "task-inputs-inspect":
      case "task-context-bind": {
        const task = this.require<Task>("task", command.id);
        if (task.projectId !== command.projectId)
          throw new Error("Task belongs to another project.");
        if (command.type === "task-inputs-inspect")
          return this.observed(command.projectId, () =>
            this.revisions.inspectTaskInputs(task.id),
          );
        if (
          task.revision !== command.expectedRevision ||
          !["draft", "ready", "blocked"].includes(task.state)
        )
          throw new Error(
            "Only an inactive task with the current revision can bind a new immutable context.",
          );
        const result = this.revisions.bindPackage(
          task.id,
          command.contextPackageId,
          null,
          command.references,
        );
        this.changed();
        return result;
      }
      case "builder-reviewer-specification-publish": {
        const result = this.workflows.publishSpecification(
          command.id,
          command.expectedRevision,
          {
            objective: command.objective,
            acceptanceCriteria: command.acceptanceCriteria,
            interfaces: command.interfaces,
          },
        );
        this.changed();
        return result;
      }
      case "builder-reviewer-specification-restart": {
        const result = await this.workflows.restartForSpecification(
          command.id,
          command.expectedRevision,
          command.specificationId,
        );
        this.changed();
        return result;
      }
      case "builder-reviewer-query":
        this.require<Project>("project", command.projectId);
        for (const state of this.coordinator.repository.all<BuilderReviewerState>(
          "builder-reviewer",
          { projectId: command.projectId },
        ))
          await this.workflows.observe(state.id);
        return this.observed(command.projectId, () => ({
          workflows: this.workflows.list(command.projectId).map((workflow) => ({
            ...workflow,
            objective: this.require<{ objective: string }>(
              "workflow",
              workflow.id,
            ).objective,
            latestSpecificationId:
              this.revisions.head(
                command.projectId,
                `workflow-specification:${workflow.id}`,
              )?.revisionId ?? workflow.specificationId,
            approvals: this.awaitingApproval(workflow.activeAttemptId),
            // Where the workflow page shows the Claude Code it waits on.
            claudeStepTerminalId: workflow.claudeStep
              ? this.claudeStepTerminal(workflow.claudeStep)
              : null,
          })),
          runtimes: this.store
            .list<Installation>("installation")
            .filter((i) =>
              ["openai.codex-cli", "anthropic.claude-code-cli"].includes(
                i.appId,
              ),
            )
            .map((i) => ({
              installation: i,
              capabilities: this.runtime.capabilities(i),
            })),
          checkRuntime: process.execPath,
        }));
      case "builder-reviewer-inspect": {
        const state = this.require<BuilderReviewerState>(
          "builder-reviewer",
          command.id,
        );
        return this.observed(state.projectId, () => ({
          state,
          candidate: this.require("candidate", state.candidateId),
          diff: candidateDiff(
            this.store,
            this.require<CandidateSnapshot>("candidate", state.baselineId),
            this.require<CandidateSnapshot>("candidate", state.candidateId),
          ),
          candidateArtifactReviews: {
            outputs: [
              ...this.store.iterate<{ candidateId: string }>(
                "candidate-output-review",
                { projectId: state.projectId },
              ),
            ].filter((receipt) => receipt.candidateId === state.candidateId),
            binaries: [
              ...this.store.iterate<{ candidateId: string }>(
                "candidate-binary-review",
                { projectId: state.projectId },
              ),
            ].filter((receipt) => receipt.candidateId === state.candidateId),
          },
          candidateRetrievals: this.candidateRetrievalSummary(
            state.projectId,
            state.id,
          ),
          findings: state.findings.map((id) =>
            this.require("workflow-finding", id),
          ),
          findingDecisions: findingDecisions(
            this.store,
            state.projectId,
            state.id,
          ),
          checkExecutions: this.checks
            .list(state.projectId)
            .executions.filter(
              (execution) => execution.workflowId === state.id,
            ),
          runtimeMetadata: [
            ...this.store.iterate<{ attemptId: string }>(
              "runtime-turn-metadata",
              { projectId: state.projectId },
            ),
          ].filter(
            (metadata) =>
              this.store.get<Task>(
                "task",
                this.store.get<ExecutionAttempt>("attempt", metadata.attemptId)
                  ?.taskId ?? "",
              )?.workflowId === state.id,
          ),
          runtimeResultMetadata: [
            ...this.store.iterate<{ id: string; attemptId?: string }>(
              "runtime-turn-result-metadata",
              { projectId: state.projectId },
            ),
          ].filter(
            (metadata) =>
              this.store.get<Task>(
                "task",
                this.store.get<ExecutionAttempt>(
                  "attempt",
                  metadata.attemptId ?? metadata.id,
                )?.taskId ?? "",
              )?.workflowId === state.id,
          ),
          contexts: this.coordinator.repository
            .all("task-context-package", { projectId: state.projectId })
            .filter((c: any) => c.workflowId === state.id),
          deliveries: this.coordinator.repository
            .all("task-context-delivery", { projectId: state.projectId })
            .filter(
              (d: any) =>
                this.store.get<any>("attempt", d.attemptId)?.taskId &&
                this.store.get<any>(
                  "task",
                  this.store.get<any>("attempt", d.attemptId).taskId,
                )?.workflowId === state.id,
            ),
        }));
      }
      case "workflow-finding-decide": {
        const state = this.require<BuilderReviewerState>(
          "builder-reviewer",
          command.id,
        );
        if (state.projectId !== command.projectId)
          throw new Error("Finding belongs to another project.");
        this.replication.assertLocalOwner(command.projectId);
        const result = this.workflows.decideFinding(command);
        this.changed();
        return result;
      }
      case "orchestration-candidate-diff":
        return goalFileDiff(this.store, command.goalId, command.path);
      case "loop-checkpoint-diff":
        return loopCheckpointDiff(this.store, command.runId, command.path);
      case "goal-commit-preview": {
        const { applied: _, ...review } = await goalCommitReview(
          this.store,
          command.goalId,
          null,
        );
        return review;
      }
      case "goal-commit": {
        if (!trusted.digest)
          throw new Error(
            "Committing needs your native confirmation of the folder, branch, files and message.",
          );
        const goal = this.require<{ projectId: string }>(
          "goal",
          command.goalId,
        );
        this.replication.assertLocalOwner(goal.projectId);
        if (this.committingGoals.has(command.goalId))
          throw new Error("A commit for this goal is already running.");
        this.committingGoals.add(command.goalId);
        try {
          const commit = await commitGoal(this.store, {
            goalId: command.goalId,
            message: command.message,
            digest: trusted.digest,
          });
          return this.orchestration.recordCommit(command.goalId, commit);
        } finally {
          this.committingGoals.delete(command.goalId);
        }
      }
      case "candidate-diff-query": {
        this.require<Project>("project", command.projectId);
        const candidate = this.require<CandidateSnapshot>(
          "candidate",
          command.candidateId,
        );
        const baseline = this.require<CandidateSnapshot>(
          "candidate",
          command.baseCandidateId,
        );
        if (
          candidate.projectId !== command.projectId ||
          candidate.workflowId !== command.workflowId ||
          baseline.projectId !== command.projectId ||
          baseline.workflowId !== command.workflowId
        )
          throw new Error(
            "Candidate diff belongs to another project or workflow.",
          );
        return this.observed(command.projectId, () =>
          candidateDiff(this.store, baseline, candidate, command),
        );
      }
      case "candidate-review-preview":
        this.require<Project>("project", command.projectId);
        return previewCandidateReview(this.store, command);
      case "candidate-review-apply": {
        this.require<Project>("project", command.projectId);
        this.replication.assertLocalOwner(command.projectId);
        if (!trusted.digest)
          throw new Error(
            "Native approval of the exact hashed output/manual-verification plan is required.",
          );
        const plan = this.require<
          import("../../packages/workflows/candidate-reviews").CandidateReviewPlan
        >("candidate-review-plan", command.id);
        if (plan.projectId !== command.projectId)
          throw new Error("Candidate review belongs to another project.");
        const result = plan.capturePaths?.length
          ? await this.workflows.captureReviewedOutputs(
              plan.workflowId,
              plan.workflowRevision!,
              plan.id,
              trusted.digest,
            )
          : await applyCandidateReview(
              this.store,
              command.projectId,
              command.id,
              trusted.digest,
            );
        this.changed();
        return result;
      }
      case "candidate-binary-preview":
        this.require<Project>("project", command.projectId);
        return this.observed(command.projectId, () =>
          candidateBinaryPreview(
            this.store,
            command.projectId,
            command.candidateId,
            command.path,
          ),
        );
      case "check-executions-query":
        this.require<Project>("project", command.projectId);
        return this.observed(command.projectId, () => ({
          executions: this.checks.list(command.projectId),
        }));
      case "check-execution-inspect":
        this.require<Project>("project", command.projectId);
        return this.observed(command.projectId, () =>
          this.checks.inspect(command.projectId, command.id),
        );
      case "check-execution-reconcile": {
        this.require<Project>("project", command.projectId);
        this.replication.assertLocalOwner(command.projectId);
        const result = await this.checks.reconcileStopped(
          command.projectId,
          command.id,
        );
        this.changed();
        return result;
      }
      case "check-execution-mark-not-running": {
        if (!trusted.approved)
          throw new Error(
            "Marking a check as not running requires native confirmation.",
          );
        this.require<Project>("project", command.projectId);
        this.replication.assertLocalOwner(command.projectId);
        const result = this.checks.markNotRunning(
          command.projectId,
          command.id,
        );
        this.changed();
        return result;
      }
      case "check-cleanup-retry": {
        this.require<Project>("project", command.projectId);
        this.replication.assertLocalOwner(command.projectId);
        const result = await this.checks.retryCleanup(
          command.projectId,
          command.id,
        );
        this.changed();
        return result;
      }
      case "builder-reviewer-create":
        return this.workflows.create(
          await this.project(command.projectId),
          command,
        );
      case "builder-reviewer-advance": {
        const state = this.require<BuilderReviewerState>(
          "builder-reviewer",
          command.id,
        );
        if (state.stage === "ready-build") {
          const reviewed: any = this.review(
            "workflow-dispatch-inputs",
            command.id,
          );
          if (
            command.expectedRevision !== reviewed.expectedRevision ||
            trusted.digest !== reviewed.digest
          )
            throw new Error(
              "Review and approve the exact captured input manifest and selected agent assignments before the first dispatch.",
            );
          this.store.immutable("workflow-input-approval", {
            ...reviewed,
            id: uid(),
            approvedAt: now(),
            reviewedBy: "local-user-native-dialog",
          });
        }
        return this.workflows.advance(command.id, command.expectedRevision);
      }
      case "builder-reviewer-checks-preview":
        return this.workflows.previewChecks(
          command.id,
          command.expectedRevision,
        );
      case "builder-reviewer-check-apply":
        if (!trusted.digest)
          throw new Error(
            "Check execution requires native approval of its exact command and candidate revision.",
          );
        return this.workflows.runCheck(command.id, trusted.digest);
      case "builder-reviewer-accept":
        if (!trusted.digest)
          throw new Error(
            "Final acceptance requires native confirmation of the exact candidate evidence.",
          );
        return this.workflows.accept(
          command.id,
          command.expectedRevision,
          trusted.digest,
        );
      case "builder-reviewer-cancel": {
        const { activeAttemptId: active, stage } =
          this.require<BuilderReviewerState>("builder-reviewer", command.id);
        if (active) this.assertClaudeStepExited(active);
        try {
          return await this.workflows.cancel(
            command.id,
            command.expectedRevision,
            { claudeCodeStopped: command.claudeCodeStopped },
          );
        } finally {
          // Once the workflow is recorded as cancelled, its checks stop even
          // if stopping the provider failed afterwards.
          if (
            stage !== "cancelled" &&
            this.require<BuilderReviewerState>("builder-reviewer", command.id)
              .stage === "cancelled"
          )
            this.checks.cancelWorkflow(command.id);
        }
      }
      case "coordination-query":
        this.require<Project>("project", command.projectId);
        return this.observed(command.projectId, () =>
          this.coordinator.snapshot(command.projectId),
        );
      case "coordination-page":
        this.require<Project>("project", command.projectId);
        return this.observed(command.projectId, () =>
          this.store.page(command.kind, {
            projectId: command.projectId,
            cursor: command.cursor,
            limit: command.limit,
          }),
        );
      case "task-inspect": {
        const task = this.require<Task>("task", command.id);
        if (task.projectId !== command.projectId)
          throw new Error("Task belongs to another project.");
        return this.observed(command.projectId, () => {
          const snapshot = this.coordinator.snapshot(command.projectId);
          return {
            task,
            inputStatus: this.revisions.inspectTaskInputs(task.id),
            configuration: this.synchronization.configuration(task.projectId),
            workspace: snapshot.workspaces.find(
              (workspace) => workspace.id === task.workspaceId,
            ),
            attempts: snapshot.attempts.filter(
              (attempt) => attempt.taskId === task.id,
            ),
            runtimeMetadata: [
              ...this.store.iterate<{ attemptId: string }>(
                "runtime-turn-metadata",
                { projectId: task.projectId },
              ),
            ].filter((metadata) =>
              task.attemptIds.includes(metadata.attemptId),
            ),
            runtimeResultMetadata: [
              ...this.store.iterate<{ id: string; attemptId?: string }>(
                "runtime-turn-result-metadata",
                { projectId: task.projectId },
              ),
            ].filter((metadata) =>
              task.attemptIds.includes(metadata.attemptId ?? metadata.id),
            ),
            sessions: snapshot.sessions.filter((session) =>
              snapshot.attempts.some(
                (attempt) =>
                  attempt.taskId === task.id &&
                  attempt.sessionId === session.id,
              ),
            ),
            leases: snapshot.leases.filter((lease) =>
              task.attemptIds.includes(lease.attemptId),
            ),
          };
        });
      }
      case "workflow-create": {
        const result = this.coordinator.repository.createWorkflow(command);
        this.changed();
        return result;
      }
      case "task-create": {
        const result = this.coordinator.repository.createTask(command);
        this.changed();
        return result;
      }
      case "task-transition": {
        const result = this.coordinator.repository.transitionTask(
          command.id,
          command.expectedRevision,
          command.state,
          command.detail,
        );
        this.changed();
        return result;
      }
      case "task-run": {
        const task = this.require<Task>("task", command.id),
          workspace = this.require<Workspace>("workspace", task.workspaceId);
        if (task.workflowId)
          throw new Error(
            "This task belongs to a coordinated workflow. Use its workflow action so pinned code, context, specification and dispatch ownership remain bound.",
          );
        if (task.revision !== command.expectedRevision)
          throw new Error("Task revision changed. Refresh before running it.");
        const logical = await this.project(task.projectId);
        const project = await requireProjectFolder({
          ...logical,
          path: workspace.root,
          realPath: workspace.canonicalRoot,
          trusted: !!workspace.trustRevision,
        });
        if (task.role === "reviewer" && command.mode !== "review")
          throw new Error("Reviewer tasks require read-only execution.");
        const installation = this.installation(command.installationId),
          provider = installation.appId.includes("claude") ? "claude" : "codex";
        const capabilityReport = this.runtime.capabilities(installation);
        if (
          task.requiredCapabilities.some(
            (name) =>
              !capabilityReport.some((c) => capabilitySatisfies(c, name)),
          )
        )
          throw new Error(
            "A required task capability is not enforced by this runtime. No attempt or provider turn was created.",
          );
        if (command.contextPackageId) {
          this.revisions.bindPackage(task.id, command.contextPackageId);
          this.revisions.assertTaskInputsCurrent(
            task.id,
            command.contextPackageId,
          );
        } else this.revisions.assertTaskInputsCurrent(task.id);
        let conversation: Conversation,
          taskRevision = command.expectedRevision;
        if (task.conversationId)
          conversation = this.require("conversation", task.conversationId);
        else {
          conversation = {
            id: uid(),
            projectId: task.projectId,
            title: task.title,
            nativeSessions: {},
            createdAt: now(),
          };
          this.store.save("conversation", conversation);
          this.store.save("task", {
            ...task,
            conversationId: conversation.id,
            revision: task.revision + 1,
            updatedAt: now(),
          });
          taskRevision = task.revision + 1;
        }
        const attempt = this.coordinator.repository.prepareAttempt({
          taskId: task.id,
          expectedRevision: taskRevision,
          provider,
          requestedModel: command.model,
          contextPackageId: command.contextPackageId,
          runtimeRevision: installation.revisionId,
          executableIdentity: installation.identity,
          freshSession: command.freshSession,
        });
        if (command.contextPackageId)
          this.revisions.bindPackage(
            task.id,
            command.contextPackageId,
            attempt.id,
          );
        try {
          return await this.runtime.start(
            installation,
            conversation,
            project,
            command.prompt,
            command.model,
            command.mode,
            { attemptId: attempt.id, freshSession: command.freshSession },
          );
        } catch (error) {
          const current = this.require<ExecutionAttempt>("attempt", attempt.id);
          if (current.state === "prepared") {
            this.coordinator.repository.transitionAttempt(
              current.id,
              current.revision,
              "failed",
              { error: safeError(error) },
            );
            const latest = this.require<Task>("task", task.id);
            if (latest.state === "active")
              this.coordinator.repository.transitionTask(
                latest.id,
                latest.revision,
                "blocked",
                safeError(error),
              );
          }
          this.changed();
          throw error;
        }
      }
      case "state":
        return this.state();
      case "theme":
        this.store.put("preference", { id: "theme", value: command.theme });
        this.changed();
        return;
      case "terminal-gpu-set":
        this.store.put("preference", {
          id: "terminal-gpu",
          value: command.enabled,
        });
        this.changed();
        return;
      case "attention-settings-set": {
        const value = {
          needsYou: command.needsYou,
          finished: command.finished,
          keepAwake: command.keepAwake,
        };
        this.store.put("preference", { id: attentionPreferenceId, value });
        this.changed();
        return value;
      }
      case "agent-jobs-set":
        // Agent jobs widen no member's permissions: a child is an ordinary
        // task of its goal, within the goal's grant, reviewed and
        // integrated with it. Off stops new requests at once; jobs already
        // recorded follow their goal.
        this.store.transaction(() => {
          this.store.put("preference", {
            id: agentJobsPreferenceId,
            value: command.enabled,
          });
          this.store.event("agent-jobs.set", { enabled: command.enabled });
        });
        this.changed();
        return { enabled: command.enabled };
      case "setup-dismiss":
        this.store.put("preference", {
          id: setupDismissedPreferenceId,
          value: command.dismissed,
        });
        this.changed();
        return { dismissed: command.dismissed };
      case "auto-accept-set":
        // Turning it on takes the owner's confirmation in Topsl's own dialog,
        // which the window cannot answer; turning it off takes none.
        if (
          command.level !== "off" &&
          trusted.confirmedAutoAccept !== command.level
        )
          throw new Error(
            "Turning on auto-accept needs your confirmation in Topsl's own dialog.",
          );
        this.store.transaction(() => {
          this.store.put("preference", {
            id: autoAcceptPreferenceId,
            value: command.level,
          });
          this.store.event("auto-accept.set", { level: command.level });
        });
        this.changed();
        return { level: command.level };
      case "claude-structured-route-set": {
        // Turning it on takes the owner's confirmation in Topsl's own dialog,
        // which the window cannot answer; turning it off takes none.
        if (command.enabled && trusted.confirmedClaudeRoute !== true)
          throw new Error(
            "Turning on Claude Code's structured route needs your confirmation in Topsl's own dialog.",
          );
        const decidedAt = now();
        this.store.transaction(() => {
          this.store.put("preference", {
            id: claudeRoutePreferenceId,
            value: command.enabled,
            decidedAt,
          });
          this.store.event("claude-structured-route.set", {
            enabled: command.enabled,
            decidedAt,
          });
        });
        this.changed();
        return this.runtime.claudeRoute();
      }
      case "claude-transcript-read-set":
        // Turning it on takes the owner's confirmation in Topsl's own dialog,
        // which the window cannot answer; turning it off takes none.
        if (command.enabled && trusted.confirmedTranscriptRead !== true)
          throw new Error(
            "Turning on the transcript read needs your confirmation in Topsl's own dialog.",
          );
        this.store.transaction(() => {
          this.store.put("preference", {
            id: claudeTranscriptPreferenceId,
            value: command.enabled,
          });
          this.store.event("claude-transcript-read.set", {
            enabled: command.enabled,
          });
        });
        this.changed();
        return { enabled: command.enabled };
      case "discover":
        return this.discover();
      case "select-runtime": {
        if (
          !trusted.selectedPath ||
          !trusted.selectedAppId ||
          !trusted.approved
        )
          throw new Error("Select a runtime through the native dialog.");
        const installation = await describeInstallation(
          trusted.selectedAppId,
          trusted.selectedPath,
          this.store.list("installation"),
        );
        this.store.save("installation", installation);
        this.changed();
        return installation;
      }
      case "trust-installation": {
        if (!trusted.approved)
          throw new Error(
            "Executable trust requires a native user confirmation.",
          );
        const i = this.installation(command.id);
        const verified = await probeVersion({ ...i, trusted: true });
        this.store.save("installation", verified);
        this.store.immutable("installation-revision", {
          id: verified.revisionId,
          installationId: verified.id,
          identity: verified.identity,
          version: verified.version,
          path: verified.realPath,
          owner: verified.owner,
          channel: verified.channel,
        });
        this.changed();
        return verified;
      }
      case "check-updates":
        return this.lifecycle.check(command.id, true);
      case "lifecycle-preview":
        return this.lifecycle.preview(
          command.appId as AppId,
          command.installationId,
          command.action,
        );
      case "lifecycle-apply":
        if (!trusted.digest) throw new Error("Missing native approval.");
        return this.lifecycle.approve(command.id, trusted.digest);
      case "lifecycle-cancel":
        return this.lifecycle.cancel(command.id);
      case "lifecycle-reconcile":
        return this.lifecycle.reconcile(command.id);
      case "lifecycle-retry-preview": {
        const job = this.require<LifecycleJob>("job", command.id);
        if (!["failed", "cancelled", "unchanged"].includes(job.state))
          throw new Error("Reconcile the existing operation before retrying.");
        const plan = this.require<LifecyclePlan>("plan", job.planId);
        return this.lifecycle.preview(
          plan.appId,
          plan.installationId,
          plan.action,
        );
      }
      case "show-download": {
        const job = this.require<LifecycleJob>("job", command.id);
        if (!job.acquiredPath || job.state !== "completed")
          throw new Error("No verified download is available.");
        return { reveal: job.acquiredPath };
      }
      case "open-docs": {
        const app = catalog.find((a) => a.id === command.appId);
        if (!app) throw new Error("Unknown application.");
        return { openUrl: app[command.kind] };
      }
      case "project-add": {
        if (!trusted.selectedPath || !trusted.approved)
          throw new Error(
            "Project trust requires a native folder selection and confirmation.",
          );
        const project = await this.projects.add(trusted.selectedPath);
        this.coordinator.repository.ensureWorkspace(project);
        return project;
      }
      case "project-rename":
        return this.projects.rename(
          command.id,
          command.expectedName,
          command.name,
        );
      case "project-move":
        return this.projects.move(
          command.id,
          command.direction,
          command.expectedOrderRevision,
        );
      case "project-trust":
        if (!trusted.approved || !trusted.selectedPath)
          throw new Error("Project trust requires a native user confirmation.");
        {
          const project = await this.projects.trust(
            command.id,
            trusted.selectedPath,
          );
          this.coordinator.repository.ensureWorkspace(project);
          return project;
        }
      case "project-relink":
        if (!trusted.approved || !trusted.selectedPath)
          throw new Error(
            "Relinking requires native folder selection and confirmation.",
          );
        if (
          this.projectBusy(command.id) ||
          this.agentTools.hasOpenIn(command.id) ||
          this.agentTools.hasUncertain(command.id) ||
          this.store
            .list<any>("run")
            .some(
              (run) =>
                run.projectId === command.id && run.status === "uncertain",
            )
        )
          throw new Error(
            "Close or reconcile this project's native sessions before relinking it.",
          );
        {
          const project = await this.projects.relink(
            command.id,
            trusted.selectedPath,
            (updated: Project) => {
              if (
                this.projectBusy(command.id) ||
                this.agentTools.hasOpenIn(command.id) ||
                this.agentTools.hasUncertain(command.id) ||
                [
                  ...this.store.iterate<any>("run", { projectId: command.id }),
                ].some((run) =>
                  [
                    "starting",
                    "running",
                    "awaiting-approval",
                    "uncertain",
                  ].includes(run.status),
                )
              )
                throw new Error(
                  "Close or reconcile this project's active sessions before relinking it.",
                );
              this.coordinator.repository.relinkDefaultWorkspace(updated);
            },
          );
          return project;
        }
      case "project-copy-path":
        return {
          copyProjectPath: this.require<Project>("project", command.id).path,
        };
      case "project-open": {
        const project = await this.project(command.projectId);
        const installation = this.installation(command.installationId);
        if (installation.appId.endsWith("cli")) {
          const terminalId = await this.runtime.terminal(
            installation,
            project,
            {
              mode: command.permissionMode,
              confirmedMode: trusted.confirmedTerminalMode,
            },
          );
          this.rememberTerminalMode(
            project.id,
            installation,
            command.permissionMode,
          );
          return {
            terminalId,
            projectPath: project.realPath,
            route: "terminal",
            detail: "The native terminal uses this shared project folder.",
          } satisfies ProjectOpenResult;
        }
        throw new Error(
          "Topsl opens projects in the Codex or Claude Code CLI.",
        );
      }
      case "conversation-add": {
        await this.project(command.projectId);
        const conversation = {
          id: uid(),
          projectId: command.projectId,
          title: command.title,
          nativeSessions: {},
          createdAt: now(),
        };
        this.store.save("conversation", conversation);
        this.changed();
        return conversation;
      }
      case "history-search":
        await this.project(command.projectId);
        return this.store.search(command.projectId, command.query);
      case "history-import-preview":
        if (!trusted.selectedPath)
          throw new Error("Choose the exported file in the native dialog.");
        this.require<Project>("project", command.projectId);
        return this.imports.preview({
          projectId: command.projectId,
          provider: command.provider,
          file: trusted.selectedPath,
        });
      case "history-import-commit":
        this.require<Project>("project", command.projectId);
        return this.imports.commit(command);
      case "history-imports":
        this.require<Project>("project", command.projectId);
        return this.imports.list(command);
      case "history-import-read":
        return this.imports.read(command);
      case "history-import-excerpt":
        return this.imports.excerptSummary(command.projectId, command.id);
      case "project-files-query":
        return this.projectFiles.query(
          this.store.get<Project>("project", command.projectId),
          command.query,
          command.limit,
        );
      case "history-import-delete":
        if (!trusted.approved)
          throw new Error("Deleting an import needs a native confirmation.");
        return this.imports.delete(command);
      case "history-delete": {
        if (!trusted.approved)
          throw new Error("Deletion needs a native confirmation.");
        const conversation = this.require<Conversation>(
          "conversation",
          command.id,
        );
        if (this.runtime.isProjectBusy(conversation.projectId))
          throw new Error(
            "Close native sessions before deleting their history.",
          );
        // An uncertain run still holds its workspace lease and its capacity,
        // and only reconciling the run releases them. Deleting the run with
        // its conversation would leave both held with nothing to reconcile.
        for (const run of this.store.iterate<any>("run"))
          if (run.conversationId === command.id && run.status === "uncertain")
            throw new Error(
              "This conversation has a run whose outcome is unknown. Reconcile it before deleting its history.",
            );
        this.store.deleteConversation(command.id);
        this.changed();
        return;
      }
      case "runtime-connect":
      case "runtime-models":
      case "runtime-account": {
        const i = this.installation(command.id);
        if (command.type === "runtime-connect" && !trusted.approved)
          throw new Error(
            "Review the experimental integration before connecting.",
          );
        if (
          command.type !== "runtime-connect" &&
          i.compatibility !== "compatible"
        )
          throw new Error("Connect the selected runtime first.");
        try {
          const result = await this.runtime.inspect(i);
          // Saved onto the current record: discovery or a trust decision may
          // have changed it while the runtime was inspected.
          this.store.save("installation", {
            ...this.installation(i.id),
            compatibility: "compatible",
          });
          this.changed();
          return result;
        } catch (e) {
          // Only a failed connection says the runtime is incompatible. A
          // failed refresh of a connected runtime (a timeout, a billing
          // variable, a shutdown) leaves it connected.
          if (command.type === "runtime-connect") {
            this.store.save("installation", {
              ...this.installation(i.id),
              compatibility: "incompatible",
            });
            this.changed();
          }
          throw e;
        }
      }
      case "provider-allowance-refresh": {
        const i = this.installation(command.id);
        // Claude's native /usage does not require the gated structured route.
        if (
          i.appId !== "anthropic.claude-code-cli" &&
          i.compatibility !== "compatible"
        )
          throw new Error("Connect the selected runtime first.");
        return this.runtime.refreshAllowance(i, command.projectId);
      }
      case "provider-budget-save": {
        const id = providerBudgetId(command.provider);
        this.store.transaction(() => {
          if (command.tokens === null) this.store.remove("provider-budget", id);
          else
            this.store.put("provider-budget", {
              id,
              provider: command.provider,
              tokens: command.tokens,
              period: command.period,
              updatedAt: now(),
            } satisfies ProviderBudget);
          this.store.event("provider-budget.set", {
            provider: command.provider,
            tokens: command.tokens,
            period: command.period,
          });
        });
        this.changed();
        return this.providerBudgets();
      }
      case "runtime-qualify": {
        if (!trusted.approved)
          throw new Error(
            "Review the qualification operations and their model-turn budget first.",
          );
        // A test profile sits in the temporary directory, where the suite's
        // outside-write probe cannot be judged.
        if (this.isolatedTest && !this.qualificationDirectory)
          throw new Error(
            "This test profile is in the OS temporary directory, where a qualification cannot be judged. Set TOPSL_TEST_QUALIFICATION_DIR to a new topsl-qualify-* folder outside it.",
          );
        const result = await this.runtime.qualify(
          this.installation(command.id),
          {
            model: command.model,
            ...(command.effort ? { effort: command.effort } : {}),
            ...(command.additionalModels?.length
              ? { additionalModels: command.additionalModels }
              : {}),
          },
          this.qualificationDirectory ??
            path.join(this.directory, "runtime-qualification"),
        );
        this.changed();
        return result;
      }
      case "runtime-qualification-query":
        return {
          ...this.runtime.qualificationStatus(this.installation(command.id)),
          reports: this.runtime.qualificationReports(command.id).slice(0, 5),
        };
      case "run-start": {
        const conversation = this.require<Conversation>(
          "conversation",
          command.conversationId,
        );
        const project = await this.project(conversation.projectId);
        if (command.mode === "native")
          return this.runtime.terminal(
            this.installation(command.installationId),
            project,
          );
        const installation = this.installation(command.installationId);
        let prompt = command.prompt,
          snapshot: ContextSnapshot | undefined;
        if (command.snapshotId) {
          snapshot = this.require<ContextSnapshot>(
            "snapshot",
            command.snapshotId,
          );
          // A snapshot reviewed for Codex goes only to a Codex installation.
          if (
            snapshot.projectId !== project.id ||
            snapshot.conversationId !== conversation.id ||
            snapshot.provider !== "codex" ||
            installation.appId !== "openai.codex-cli" ||
            hash(snapshot.text) !== snapshot.hash ||
            !trusted.approved
          )
            throw new Error(
              "Review the exact handoff snapshot for this destination first.",
            );
          prompt = snapshot.text + "\n\n# Current user request\n" + prompt;
        }
        const run = await this.runtime.start(
          installation,
          conversation,
          project,
          prompt,
          command.model,
          command.mode,
          undefined,
          command.approvalPolicy,
        );
        // Recorded only once the runtime has accepted the turn.
        if (snapshot)
          this.store.event("handoff.sent", {
            id: snapshot.id,
            hash: snapshot.hash,
            provider: snapshot.provider,
          });
        return run;
      }
      case "run-interrupt":
        return this.runtime.interrupt(command.id);
      case "run-reconcile":
        if (!trusted.approved)
          throw new Error(
            "Inspect the native session and confirm reconciliation.",
          );
        return this.runtime.reconcile(command.id);
      case "approval-decide":
        if (!trusted.digest)
          throw new Error("A native approval decision is required.");
        return this.runtime.decide(command.id, trusted.digest, command.allow);
      case "handoff-preview":
        return previewHandoff(
          this.store,
          this.require("conversation", command.conversationId),
          command.provider,
          command.objective,
        );
      case "handoff-export": {
        if (!trusted.selectedPath || !trusted.approved)
          throw new Error("Export requires a native destination selection.");
        const snapshot = this.require<ContextSnapshot>("snapshot", command.id);
        await writeFile(trusted.selectedPath, snapshot.text, { mode: 0o600 });
        this.store.event("handoff.exported", {
          id: snapshot.id,
          hash: snapshot.hash,
        });
        return;
      }
      case "runtime-login":
        throw new Error("Choose a project and open the native login terminal.");
      case "terminal-open": {
        const installation = this.installation(command.installationId),
          project = await this.project(command.projectId);
        const terminalId = await this.runtime.terminal(installation, project, {
          login: command.login,
          mode: command.permissionMode,
          confirmedMode: trusted.confirmedTerminalMode,
        });
        if (!command.login)
          this.rememberTerminalMode(
            project.id,
            installation,
            command.permissionMode,
          );
        return terminalId;
      }
      case "terminal-input":
        return this.agentTools.has(command.id)
          ? this.agentTools.input(command.id, command.data)
          : this.runtime.terminalInput(command.id, command.data);
      case "terminal-resize":
        return this.agentTools.has(command.id)
          ? this.agentTools.resize(command.id, command.cols, command.rows)
          : this.runtime.terminalResize(command.id, command.cols, command.rows);
      case "terminal-close":
        return this.agentTools.has(command.id)
          ? this.agentTools.close(command.id)
          : this.runtime.terminalClose(command.id);
      case "agent-tools-find":
        // A test profile searches for nothing on the computer.
        return this.isolatedTest
          ? this.agentTools.state().tools
          : this.agentTools.find();
      case "agent-tool-add":
        if (!trusted.selectedPath || !trusted.approved)
          throw new Error("Choose the program in Topsl's own dialog.");
        return this.agentTools.add(trusted.selectedPath);
      case "agent-tool-remove":
        return this.agentTools.remove(command.id);
      case "agent-tool-open":
        return this.agentTools.start({
          toolId: command.toolId,
          project: await this.project(command.projectId),
          place: command.place,
          prompt: command.prompt,
          confirmed: trusted.digest,
        });
      case "agent-tool-resume":
        return this.agentTools.resume({
          id: command.id,
          project: await this.project(command.projectId),
          confirmed: trusted.digest,
        });
      case "agent-tools-usage":
        return readToolUsage(this.toolHome);
      case "agent-tools-limits":
        return this.toolLimits.read(true);
      case "agent-tool-prompt-dismiss":
        return this.agentTools.dismissPrompt(command.id);
      case "agent-tool-defaults-set": {
        const { type: _, ...change } = command;
        await this.agentTools.setDefaults(change);
        this.toolLimits.follow();
        return;
      }
      case "agent-tool-set":
        return this.agentTools.set(command.id, command);
      case "agent-tool-copy-remove":
        if (!trusted.approved)
          throw new Error("Confirm in Topsl's own dialog to remove a copy.");
        return this.agentTools.removeCopy(
          command.id,
          await this.project(command.projectId),
        );
      case "pane-layout-query": {
        this.require<Project>("project", command.projectId);
        return validLayout(
          this.store.get<{ layout: unknown }>(
            "preference",
            paneLayoutId(command.projectId),
          )?.layout,
        );
      }
      case "pane-layout-save":
        this.require<Project>("project", command.projectId);
        this.store.put("preference", {
          id: paneLayoutId(command.projectId),
          layout: command.layout,
        });
        return null;
      case "folder-changes":
      case "folder-change-diff": {
        const project = await this.project(command.projectId),
          copy = command.copyId
            ? this.agentTools.copy(command.copyId, project.id)
            : null,
          folder = copy?.root ?? project.realPath,
          base = copy?.base ?? null;
        return command.type === "folder-changes"
          ? folderChanges(folder, base)
          : folderChangeDiff(folder, base, command.path);
      }
      case "agent-tool-reconcile":
        if (!trusted.approved)
          throw new Error("Confirm in Topsl's own dialog that the tool ended.");
        return this.agentTools.reconcile(command.id);
      case "configuration-read": {
        const result = await this.configuration.read(
          command.provider,
          command.projectId ? await this.project(command.projectId) : null,
          command.kind,
        );
        if (command.projectId)
          this.synchronization.recordConfiguration({
            projectId: command.projectId,
            sessionId: "project-files",
            provider: command.provider,
            capability:
              command.kind === "instructions"
                ? "project-instructions"
                : "native-configuration",
            classification: "observable-only",
            stage: "discovered",
            value: result.path,
            sourceHash: result.hash,
            sourceRevision: result.hash,
            evidence: {
              level: "source-observation",
              source: result.path,
              observedAt: now(),
              detail:
                "File content observed; effective native session loading remains unverified.",
            },
          });
        return result;
      }
      case "configuration-preview":
        return this.configuration.preview(
          command.path,
          command.expectedHash,
          command.text,
        );
      case "configuration-apply":
        if (!trusted.digest) throw new Error("A native approval is required.");
        try {
          await this.configuration.apply(command.id, trusted.digest);
          const plan = this.require<ConfigurationPlan>(
            "configuration-plan",
            command.id,
          );
          for (const project of this.store.iterate<Project>("project"))
            if (plan.path.startsWith(project.realPath + path.sep)) {
              const provider =
                plan.path.endsWith("CLAUDE.md") ||
                plan.path.includes(path.sep + ".claude" + path.sep)
                  ? "claude"
                  : "codex";
              this.synchronization.recordConfiguration({
                projectId: project.id,
                sessionId: "project-files",
                provider,
                capability:
                  plan.path.endsWith("AGENTS.md") ||
                  plan.path.endsWith("CLAUDE.md")
                    ? "project-instructions"
                    : "native-configuration",
                classification: "observable-only",
                stage: "configured",
                value: plan.path,
                sourceHash: hash(plan.after),
                sourceRevision: command.id,
                evidence: {
                  level: "source-observation",
                  source: plan.path,
                  observedAt: now(),
                  detail:
                    "Reviewed file written. Native runtime reload and effective instruction loading remain unverified.",
                },
              });
            }
          return { applied: true, loaded: false };
        } finally {
          await this.configuration.reconcile();
          this.changed();
        }
      case "context-enable": {
        if (!trusted.approved)
          throw new Error(
            "Project context sharing requires a native confirmation.",
          );
        if (this.contextFailure)
          throw new Error(
            `Project context sharing is unavailable: ${this.contextFailure}`,
          );
        const project = await this.project(command.projectId);
        const grant = this.context.grant(project);
        const directory = path.join(this.directory, "context-grants");
        await mkdir(directory, { recursive: true, mode: 0o700 });
        const file = path.join(directory, `${grant.grant}.json`);
        await writeFile(file, JSON.stringify(grant), {
          mode: 0o600,
          flag: "wx",
        });
        return {
          file,
          companionPath: path
            .join(__dirname, "cli.cjs")
            .replace(/app\.asar([/\\])/, "app.asar.unpacked$1"),
          expiresAt: grant.expiresAt,
          expires: `At ${grant.expiresAt}, on revocation, or when Topsl closes. Native configuration is not modified.`,
        };
      }
      case "unlock":
        throw new Error("Vault unlock belongs to the desktop broker.");
    }
  }
  close(): Promise<void> {
    if (this.closePromise) return this.closePromise;
    this.closing = true;
    // Orderly suspension: runs reconcile and resume (or wait) on next start.
    try {
      this.loops.suspend();
    } catch {}
    try {
      this.native.close();
    } catch {}
    this.workflows.close();
    this.toolLimits.close();
    clearInterval(this.workflowTimer);
    if (this.timer) clearInterval(this.timer);
    if (this.ownershipTimer) clearInterval(this.ownershipTimer);
    if (this.notificationTimer) clearTimeout(this.notificationTimer);
    this.closePromise = (async () => {
      this.context.close();
      this.readers.clear();
      await Promise.all([
        this.checks.shutdown(),
        this.agentTools.shutdown(),
        this.runtime.close(),
      ]);
      let timer: ReturnType<typeof setTimeout> | undefined;
      const settled = await Promise.race([
        Promise.allSettled([
          ...this.operations,
          ...(this.discovery ? [this.discovery] : []),
        ]).then(() => true),
        new Promise<false>((resolve) => {
          timer = setTimeout(() => resolve(false), 30_000);
        }),
      ]);
      clearTimeout(timer);
      if (!settled)
        throw new Error(
          "Shutdown has unresolved service operations. Protected storage remains open; reopen only after reconciliation.",
        );
      this.coordinator.close();
      this.store.close();
    })().catch((error) => {
      // A bounded shutdown can leave storage intentionally open. Once the
      // outstanding operation settles, another close request may finish it.
      this.closePromise = undefined;
      throw error;
    });
    return this.closePromise;
  }
}
