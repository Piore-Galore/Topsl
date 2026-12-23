import type { AllowanceSnapshot, ProviderBudgetStatus } from "./allowance";
import type { TerminalModeId } from "./terminal-modes";
import type { ChatPresetBlock, CodexApprovalPolicy } from "./chat-presets";
import type { AutoAcceptLevel } from "./auto-accept";
import type { ClaudeRouteDecision } from "./claude-route";
import type { ProxyStateView } from "../proxy/service";
import type { AgentToolsState } from "./agent-tools";
export type Provider = "codex" | "claude";
export type Theme = "paper" | "night" | "system";
/**
 * The provider CLIs Topsl manages. Desktop applications are no longer
 * catalogued (docs/UX_Cleanup_Plan.md §2); records from before keep their
 * historical IDs as plain text.
 */
export type AppId = "openai.codex-cli" | "anthropic.claude-code-cli";
export interface ApplicationDefinition {
  id: AppId;
  name: string;
  kind: "cli";
  provider: Provider | null;
  description: string;
  website: string;
  docs: string;
  releaseNotes: string;
  platforms: string[];
}
export interface Installation {
  id: string;
  appId: AppId;
  hostId: string;
  path: string;
  realPath: string;
  version: string | null;
  revisionId: string;
  identity: string;
  managementUnitId: string;
  /**
   * Who updates this executable. `external`: it lives inside an application
   * bundle, which updates it; Topsl never updates that application.
   */
  owner: "homebrew" | "npm" | "external" | "system" | "unknown";
  packageId: string | null;
  channel: string;
  nativeAutoUpdates: "enabled" | "disabled" | "unknown";
  trusted: boolean;
  compatibility: "unverified" | "compatible" | "native-only" | "incompatible";
  runningPids?: number[] | null;
}
export interface ApplicationRelease {
  version: string;
  url: string;
  sha256: string | null;
  size: number | null;
  source: string;
  artifactName: string;
}
export type Release = ApplicationRelease;
export interface UpdateCheck {
  installationId: string;
  status: "available" | "current" | "unknown" | "native-required";
  release: Release | null;
  checkedAt: string;
  lastSuccessAt: string | null;
  nextCheckAt: string;
  failures: number;
  detail: string;
}
export interface LifecyclePlan {
  id: string;
  appId: AppId;
  installationId: string | null;
  expectedRevision: string | null;
  action: "download" | "install" | "update";
  route: "download" | "package-manager" | "native";
  managementUnitId: string;
  command: { executable: string; args: string[] } | null;
  executorIdentity: string | null;
  release: Release | null;
  nativeUrl: string | null;
  installedVersion: string | null;
  effects: string[];
  digest: string;
  createdAt: string;
  expiresAt: string;
}
export interface LifecycleJob {
  id: string;
  planId: string;
  state:
    | "queued"
    | "downloading"
    | "verifying"
    | "waiting-for-idle"
    | "applying"
    | "awaiting-native"
    | "reconciling"
    | "completed"
    | "unchanged"
    | "failed"
    | "cancelled"
    | "uncertain";
  acquiredPath: string | null;
  bytes: number;
  total: number | null;
  actualVersion: string | null;
  detail: string;
  createdAt: string;
  updatedAt: string;
}
export interface Project {
  id: string;
  name: string;
  path: string;
  realPath: string;
  trusted: boolean;
  createdAt: string;
  availability?: "available" | "missing" | "changed";
}
/**
 * The owner's order of the local project catalog (docs/UX_Cleanup_Plan.md
 * §2). Projects missing from it follow, newest first.
 */
export interface ProjectOrder {
  id: "project-order";
  order: string[];
  revision: number;
}
export interface ProjectOpenResult {
  terminalId?: string;
  projectPath: string;
  route: "terminal";
  detail: string;
}
export interface Conversation {
  id: string;
  projectId: string;
  title: string;
  nativeSessions: Partial<Record<Provider, string>>;
  nativeAccounts?: Partial<Record<Provider, string>>;
  createdAt: string;
}
export interface Message {
  id: string;
  conversationId: string;
  projectId: string;
  /** `reference`: imported text with no recorded speaker (docs/UX_Cleanup_Plan.md §3). */
  role: "user" | "assistant" | "tool" | "system" | "reference";
  provider: Provider | null;
  text: string;
  runId: string | null;
  nativeId: string | null;
  createdAt: string;
}
export interface Run {
  id: string;
  conversationId: string;
  projectId: string;
  provider: Provider;
  installationId: string;
  installationRevisionId: string;
  runtimeVersion: string | null;
  executableIdentity: string;
  model: string;
  mode: "review" | "edit" | "native";
  status:
    | "starting"
    | "running"
    | "awaiting-approval"
    | "completed"
    | "failed"
    | "interrupted"
    | "uncertain";
  nativeSessionId: string | null;
  nativeTurnId: string | null;
  error: string | null;
  createdAt: string;
  nativePid?: number;
  nativeAccountKey?: string;
  /**
   * Where the runtime said this turn's credentials came from, as it reported
   * it (Claude Code's init `apiKeySource`). Absent when it reported nothing.
   */
  credentialSource?: string | null;
  managementUnitId?: string;
  /** A native terminal's permission mode, and exactly the arguments Topsl passed for it. */
  permissionMode?: TerminalModeId;
  permissionArgs?: string[];
  /** The approval policy Topsl asked Codex for. Runs recorded before the chat presets asked for `untrusted`. */
  approvalPolicy?: CodexApprovalPolicy;
  /** What Codex reported it adopted when the run's thread started or resumed. */
  reportedPermissions?: ReportedPermissions;
  /**
   * The auto-accept level Topsl applied to this Codex turn when it started:
   * Sandboxed sent it with no asking, and Everything lets Topsl allow its
   * requests while the setting stays at Everything. Absent when it applied none.
   */
  autoAccept?: "sandboxed" | "everything";
  /** How many requests auto-accept allowed for this run. */
  autoAllowed?: number;
}
/**
 * The permissions Codex reported in its answer to `thread/start` or
 * `thread/resume`. A value Topsl does not know is kept as reported, cut to 200
 * characters; Codex's granular approval policy is recorded as `granular`, and
 * a field Codex left out as null.
 */
export interface ReportedPermissions {
  approvalPolicy: string | null;
  approvalsReviewer: string | null;
  /** Codex's sandbox policy type, such as `readOnly` or `workspaceWrite`. */
  sandbox: string | null;
}
/** The last ordinary terminal mode the owner chose in a project, per provider. Never a bypass mode. */
export interface TerminalModePreference {
  id: string;
  claude?: TerminalModeId;
  codex?: TerminalModeId;
  updatedAt: string;
}
export interface UsageFact {
  id: string;
  runId: string;
  provider: Provider;
  input: number | null;
  output: number | null;
  cached: number | null;
  source: string;
  scope: string;
  projectId?: string;
  conversationId?: string;
  semantics?: "cumulative" | "delta";
  scopeLevel?: "turn" | "session";
  eventId?: string;
  ordinal?: number;
  cachedIncludedInInput?: boolean;
  sessionId?: string | null;
}
/** What allowing a native approval request does, in plain words. Topsl
 * writes it from the request's fields, so the agent supplies no markup. */
export interface ApprovalSummary {
  /** The action, such as "Run a command". */
  title: string;
  /** Plain-text values, such as the command, its folder or the files. */
  details: Array<{ label: string; value: string }>;
  /** What allowing does, one sentence or two each. */
  effects: string[];
}
export interface Approval {
  id: string;
  runId: string;
  method: string;
  /** The request's fields as JSON. */
  description: string;
  /** Absent on approvals recorded before Topsl described requests. */
  summary?: ApprovalSummary;
  digest: string;
  requestId: number | string;
  createdAt: string;
}
export interface ContextSnapshot {
  id: string;
  conversationId: string;
  projectId: string;
  provider: Provider;
  text: string;
  hash: string;
  sourceMessageIds: string[];
  /** What the handoff limits left out. Snapshots prepared before this field
   * existed have none and never disclosed omissions. */
  omissions?: ContextSnapshotOmissions;
  createdAt: string;
}
export interface ContextSnapshotOmissions {
  /** The conversation has messages older than the newest 30 considered. */
  olderMessages: boolean;
  /** Of the newest 30, the older messages left out to stay within 150,000
   * characters, oldest first. */
  droppedMessageIds: string[];
  /** Included messages shortened to their first 12,000 characters, oldest
   * first. */
  clippedMessageIds: string[];
}
export interface ConfigurationPlan {
  id: string;
  path: string;
  expectedHash: string;
  before: string;
  after: string;
  digest: string;
  createdAt: string;
}
export interface Capability {
  id: string;
  name: string;
  route: "structured" | "native-terminal" | "native-ui";
  description: string;
}
export interface VaultStatus {
  /** Whether a vault file is present, whatever it holds. */
  exists: boolean;
  /** How an existing vault unlocks; null with no vault or an unknown format. */
  method: "os" | "passphrase" | null;
  /** Whether a secure OS credential store can hold or release the key now. */
  osStoreAvailable: boolean;
}
export interface AppState {
  locked: boolean;
  lockReason: string | null;
  /** While locked: what the desktop read about the vault file, without opening it. */
  vault?: VaultStatus;
  /** Whether the owner dismissed the setup checklist. */
  setup?: { dismissed: boolean };
  platform: string;
  version: string;
  theme: Theme;
  /** False once the owner keeps terminals off the graphics card. */
  terminalGpu?: boolean;
  applications: ApplicationDefinition[];
  installations: Installation[];
  checks: UpdateCheck[];
  jobs: LifecycleJob[];
  projects: Project[];
  /** The revision of the projects' order, for stale-state checks on moves. */
  projectOrderRevision: number;
  conversations: Conversation[];
  messages: Message[];
  runs: Run[];
  usage: UsageFact[];
  approvals: Approval[];
  capabilities: Capability[];
  serviceError: string | null;
  configurationWrites: Array<{ id: string; path: string; state: string }>;
  terminals: Array<{
    id: string;
    projectId: string;
    installationId: string;
    login: boolean;
    permissionMode: TerminalModeId | null;
  }>;
  /** Other agent tools and their terminals; absent until the vault opens. */
  agentTools?: AgentToolsState;
  terminalModes: TerminalModePreference[];
  /** Codex chat presets that a runtime cannot use now, each with the reason. */
  chatPresetBlocks: ChatPresetBlock[];
  /** The owner's auto-accept setting, off until they turn it on. */
  autoAccept: AutoAcceptLevel;
  /** A development test profile, which never searches for applications. */
  testProfile: boolean;
  /** Whether a Claude Code step's reply may be read from its session's transcript. */
  claudeTranscriptRead: boolean;
  /** The owner's decision on Claude Code's structured route, off until they turn it on. */
  claudeStructuredRoute: ClaudeRouteDecision;
  /** Whether coordinators may request agent jobs (off unless the owner turned it on). */
  agentJobs?: { enabled: boolean };
  /** What the owner is notified about and whether running work keeps the computer awake. */
  attention?: { needsYou: boolean; finished: boolean; keepAwake: boolean };
  /** The latest subscription allowance each runtime reported, per account. */
  allowances: AllowanceSnapshot[];
  /** The owner's own token budgets, each with what Topsl observed against it. */
  providerBudgets: ProviderBudgetStatus[];
  /**
   * Native harness connections and routes, sanitized by the proxy process
   * (no credentials). Null until the proxy is running.
   */
  proxy?: ProxyStateView | null;
}
export interface ServiceEvent {
  type:
    | "state"
    | "terminal"
    | "native-open"
    | "auth-url"
    | "changes"
    | "activity"
    /** A native harness attempt changed (docs/Native_Harness_Plan.md). */
    | "native"
    /** Provisional model output for a native attempt, batched. */
    | "native-provisional";
  data: any;
}
