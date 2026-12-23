import { z } from "zod";
import type { AgentToolLimits } from "./tool-limits";
import {
  agentToolActivityLabels,
  type AgentToolActivity,
} from "./tool-signals";

/**
 * Other agent tools: command-line agents that Topsl opens in a project
 * terminal and follows from outside (docs/Topsl_Design.md §5.14). They keep
 * their own settings, account and billing. They are not providers: they never
 * join teams, loops or permission modes.
 *
 * The command names, arguments and defaults were taken from Orca on 22
 * December 2026 (MIT, see THIRD_PARTY_NOTICES.md). Like Orca, Topsl passes
 * the permission-skipping arguments unless the owner chose otherwise.
 */
export interface AgentToolDefinition {
  id: string;
  name: string;
  /** The names its program is installed under, the preferred one first. */
  commands: readonly string[];
  /** Only what opens its interactive screen. */
  args?: readonly string[];
  /** What makes it ask for risky actions only, if it can. */
  auto?: readonly string[];
  /** What makes it act without asking, if it can. */
  noPrompts?: { args?: readonly string[]; env?: Record<string, string> };
  /** Programs that must be installed beside it. */
  requires?: readonly string[];
}
const tool = (
  id: string,
  name: string,
  commands: string | readonly string[],
  extra: Omit<AgentToolDefinition, "id" | "name" | "commands"> = {},
): AgentToolDefinition => ({
  id,
  name,
  commands: typeof commands === "string" ? [commands] : commands,
  ...extra,
});
/** A tool's arguments for acting without asking. */
const skip = (...args: string[]) => ({ noPrompts: { args } });
export const agentToolCatalog: readonly AgentToolDefinition[] = [
  tool("aider", "Aider", "aider", skip("--yes-always")),
  tool("amp", "Amp", "amp", skip("--dangerously-allow-all")),
  tool("ante", "Ante", "ante", skip("--yolo")),
  tool("antigravity", "Antigravity", "agy", {
    auto: ["--mode", "auto"],
    ...skip("--dangerously-skip-permissions"),
  }),
  tool("aug", "Auggie", "auggie"),
  tool("autohand", "Autohand Code", "autohand", skip("--unrestricted")),
  tool("cline", "Cline", "cline", skip("--auto-approve", "true")),
  tool(
    "codebuddy",
    "CodeBuddy",
    ["codebuddy", "cbc"],
    skip("--dangerously-skip-permissions"),
  ),
  tool("codebuff", "Codebuff", "codebuff"),
  tool(
    "command-code",
    "Command Code",
    "command-code",
    skip("--trust", "--yolo"),
  ),
  tool("continue", "Continue", "cn", skip("--allow", "*")),
  tool("copilot", "GitHub Copilot", "copilot", skip("--yolo")),
  tool("crush", "Crush", "crush", skip("--yolo")),
  tool("cursor", "Cursor", "cursor-agent", {
    auto: ["--auto-review"],
    ...skip("--yolo"),
  }),
  tool("dsh", "DeepSeek Harness", ["dsh-tui", "dst"], {
    args: ["."],
    requires: ["dsh"],
    noPrompts: { env: { DSH_PERMISSION_MODE: "danger-full-access" } },
  }),
  tool(
    "devin",
    "Devin",
    "devin",
    skip("--permission-mode", "bypass", "--respect-workspace-trust", "false"),
  ),
  tool("droid", "Droid", "droid", skip("--auto", "high")),
  tool("freebuff", "Freebuff", "freebuff"),
  tool("gemini", "Gemini CLI", "gemini", skip("--yolo")),
  tool("goose", "Goose", "goose", {
    noPrompts: { env: { GOOSE_MODE: "auto" } },
  }),
  tool("grok", "Grok", "grok", skip("--permission-mode", "bypassPermissions")),
  tool("hermes", "Hermes", "hermes", { args: ["--tui"], ...skip("--yolo") }),
  tool("jcode", "Jcode", "jcode"),
  tool("kilo", "Kilocode", "kilo"),
  tool("kimi", "Kimi", ["kimi", "kimi-code"], skip("--auto")),
  tool("kiro", "Kiro", "kiro-cli", {
    args: ["chat", "--tui"],
    ...skip("--trust-all-tools"),
  }),
  tool("mimo-code", "MiMo Code", "mimo"),
  tool("minimax-code", "MiniMax Code", "mcode"),
  tool(
    "mistral-vibe",
    "Mistral Vibe",
    ["vibe", "mistral-vibe"],
    skip("--agent", "auto-approve"),
  ),
  tool("muse", "Muse", "muse", skip("--trust-workspace", "--yolo")),
  tool("omp", "OMP", "omp"),
  tool(
    "openclaude",
    "OpenClaude",
    "openclaude",
    skip("--dangerously-skip-permissions"),
  ),
  tool("openclaw", "OpenClaw", "openclaw"),
  tool("opencode", "OpenCode", "opencode"),
  tool("opencode2", "OpenCode 2", "opencode2", { args: ["--standalone"] }),
  tool("pi", "Pi", "pi"),
  tool("prime-agent", "Prime Agent", "prime-agent"),
  tool(
    "qoder",
    "Qoder CLI",
    ["qodercli", "qoder"],
    skip("--dangerously-skip-permissions"),
  ),
  tool(
    "qoder-cn",
    "Qoder CLI China",
    ["qoderclicn", "qodercn"],
    skip("--dangerously-skip-permissions"),
  ),
  tool("qwen-code", "Qwen Code", "qwen", skip("--approval-mode", "yolo")),
  tool("reasonix", "Reasonix", "reasonix"),
  tool("rovo", "Rovo Dev", "acli", {
    args: ["rovodev", "run"],
    ...skip("--yolo"),
  }),
  tool("trae", "Trae", "traecli", skip("--yolo")),
  tool("zcode", "ZCode", "zcode", skip("--mode", "yolo")),
];

/**
 * What a tool asks before it acts. `own`: Topsl passes nothing, so the tool's
 * own settings decide. `auto`: it asks for risky actions only. `none`: it
 * never asks.
 */
export const agentToolPermissions = ["own", "auto", "none"] as const;
export type AgentToolPermission = (typeof agentToolPermissions)[number];
export const agentToolPermissionLabels: Record<AgentToolPermission, string> = {
  own: "Its own settings",
  auto: "Ask for risky actions only",
  none: "No prompts",
};
/**
 * `topsl`: Topsl's reduced environment, without API keys. `shell`: the
 * owner's login shell starts the tool, so it gets what a terminal would.
 */
export const agentToolEnvironments = ["topsl", "shell"] as const;
export type AgentToolEnvironment = (typeof agentToolEnvironments)[number];

/**
 * How a tool takes a starting prompt as an argument: `last` as its last one,
 * `after --` behind that separator, `query` as Hermes's chat question, or
 * behind the flag named. Topsl pastes it into any other tool once it is ready.
 */
type PromptArgument = "last" | "after --" | "query" | `-${string}`;
const promptArguments: Record<string, PromptArgument> = {
  antigravity: "--prompt-interactive",
  codebuddy: "after --",
  "command-code": "after --",
  copilot: "-i",
  cursor: "after --",
  devin: "after --",
  droid: "last",
  gemini: "--prompt-interactive",
  grok: "after --",
  hermes: "query",
  "mimo-code": "--prompt",
  "minimax-code": "after --",
  omp: "after --",
  openclaude: "after --",
  opencode: "--prompt",
  opencode2: "--prompt",
  pi: "last",
  "prime-agent": "after --",
  qoder: "--prompt-interactive",
  "qoder-cn": "--prompt-interactive",
  trae: "after --",
};
export const agentToolPromptLimit = 20_000;
/** A prompt as text only: no control characters, which a terminal would act on. */
export const agentToolPrompt = (text: string): string =>
  text
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, "")
    .trim();
/** Whether the prompt is pasted once the tool is ready, rather than passed to it. */
export const agentToolPromptIsPasted = (tool: AgentTool): boolean =>
  !(tool.catalogId && promptArguments[tool.catalogId]);
/** The arguments with a prompt added, for a tool that takes one. */
function withPrompt(tool: AgentTool, args: string[], prompt: string): string[] {
  const how = tool.catalogId ? promptArguments[tool.catalogId] : undefined;
  if (!how) return args;
  if (how === "after --")
    // One word could be read as a subcommand; a space keeps it a prompt.
    return [...args, "--", /\s/.test(prompt) ? prompt : `${prompt} `];
  if (how === "query")
    return [
      "chat",
      `--query=${prompt}`,
      ...args.filter((arg) => arg !== "--tui"),
      "--tui",
    ];
  // Without a separator, a leading dash would be read as an option.
  const text = prompt.startsWith("-") ? ` ${prompt}` : prompt;
  return how === "last" ? [...args, text] : [...args, how, text];
}

/** A session a tool named, so that it can be opened again. */
export interface AgentToolSession {
  id: string;
  /** Its file, for tools that reopen a session by that. */
  file?: string;
}
/** The arguments that reopen a session, in place of the tool's usual ones. */
const resumeArguments: Record<
  string,
  (session: AgentToolSession) => string[] | null
> = {
  antigravity: ({ id }) => ["--conversation", id],
  codebuddy: ({ id }) => ["--resume", id],
  copilot: ({ id }) => [`--resume=${id}`],
  cursor: ({ id }) => ["--resume", id],
  devin: ({ id }) => ["--resume", id],
  droid: ({ id }) => ["--resume", id],
  dsh: ({ id }) => ["--backend=dsh", "--resume", id],
  gemini: ({ id }) => ["--resume", id],
  grok: ({ id }) => ["--resume", id],
  hermes: ({ id }) => ["--resume", id],
  jcode: ({ id }) => ["--resume", id],
  kimi: ({ id }) => ["--session", id],
  kiro: ({ id }) => ["--resume-id", id],
  "mimo-code": ({ id }) => ["--session", id],
  muse: ({ id }) => ["resume", id],
  omp: ({ id, file }) => ["--resume", file ?? id],
  opencode: ({ id }) => ["--session", id],
  opencode2: ({ id }) => ["--standalone", "--session", id],
  pi: ({ file }) => (file ? ["--session", file] : null),
  "prime-agent": ({ file }) => (file ? ["--resume", file] : null),
  qoder: ({ id }) => ["--resume", id],
  "qoder-cn": ({ id }) => ["--resume", id],
  "qwen-code": ({ id }) => ["--resume", id],
  zcode: ({ id }) => ["--resume", id],
};
/** A session id or file as a tool reported it; null for one that could be read as an option. */
export function agentToolSession(
  id: unknown,
  file?: unknown,
): AgentToolSession | null {
  const safe = (value: unknown, limit: number): value is string =>
    typeof value === "string" &&
    !!value &&
    value.length <= limit &&
    !value.startsWith("-") &&
    !/[\u0000-\u001f\u007f]/.test(value);
  if (!safe(id, 512)) return null;
  return safe(file, 4096) && /^(\/|[A-Za-z]:\\)/.test(file)
    ? { id, file }
    : { id };
}
export const agentToolCanResume = (
  catalogId: string | null,
  session: AgentToolSession | null,
): session is AgentToolSession =>
  !!catalogId && !!session && !!resumeArguments[catalogId]?.(session);

/** A tool Topsl can open: found on this computer, or added by the owner. */
export interface AgentTool {
  id: string;
  /** The catalog entry its file name matches, which gives its arguments. */
  catalogId: string | null;
  name: string;
  path: string;
  args: string[];
  source: "found" | "owner";
}
/** The owner's choices for one tool; what is left out follows the defaults. */
export interface AgentToolSetting {
  id: string;
  permissions?: AgentToolPermission;
  environment?: AgentToolEnvironment;
}
/** How tools open unless a tool has a choice of its own. */
export interface AgentToolDefaults {
  /** `none` applies to tools that Topsl knows an argument for. */
  permissions: "own" | "none";
  /** `shell` applies while the login shell is one Topsl can use. */
  environment: AgentToolEnvironment;
  /** `new-copy` applies to projects in a Git repository. */
  place: "project" | "new-copy";
  /** Mark the folder a tool opens in as trusted in that tool's own settings. */
  trustFolders: boolean;
  /** Add Topsl's status hook to the tools' own settings. */
  statusHooks: boolean;
  /** Ask before each program first opens, or first opens a new way. */
  askEach: boolean;
  /** Read the tools' plan limits again while Topsl is open. */
  planLimits: boolean;
  /** Read Gemini CLI's too, which Google's terms do not allow. */
  geminiLimits: boolean;
}
/** Orca's own defaults, which the owner asked for; plan limits wait for the owner. */
export const agentToolDefaults: AgentToolDefaults = {
  permissions: "none",
  environment: "shell",
  place: "new-copy",
  trustFolders: true,
  statusHooks: true,
  askEach: false,
  planLimits: false,
  geminiLimits: false,
};
/** The stored defaults, with Topsl's own for anything missing or malformed. */
export function readAgentToolDefaults(value: unknown): AgentToolDefaults {
  const stored = (value ?? {}) as Partial<Record<string, unknown>>;
  const pick = <K extends keyof AgentToolDefaults>(
    key: K,
    allowed: readonly AgentToolDefaults[K][],
  ): AgentToolDefaults[K] =>
    allowed.includes(stored[key] as AgentToolDefaults[K])
      ? (stored[key] as AgentToolDefaults[K])
      : agentToolDefaults[key];
  const either = [true, false] as const;
  return {
    permissions: pick("permissions", ["own", "none"]),
    environment: pick("environment", agentToolEnvironments),
    place: pick("place", ["project", "new-copy"]),
    trustFolders: pick("trustFolders", either),
    statusHooks: pick("statusHooks", either),
    askEach: pick("askEach", either),
    planLimits: pick("planLimits", either),
    geminiLimits: pick("geminiLimits", either),
  };
}
const definition = (tool: AgentTool) =>
  agentToolCatalog.find((entry) => entry.id === tool.catalogId);
/** The permission choices Topsl knows an argument for. */
export function agentToolPermissionChoices(
  tool: AgentTool,
): AgentToolPermission[] {
  const known = definition(tool);
  return [
    "own",
    ...(known?.auto ? (["auto"] as const) : []),
    ...(known?.noPrompts ? (["none"] as const) : []),
  ];
}
/** The arguments and variables a tool starts with. */
export function agentToolLaunch(
  tool: AgentTool,
  permissions: AgentToolPermission,
  {
    prompt,
    session,
  }: { prompt?: string; session?: AgentToolSession | null } = {},
): { args: string[]; env: Record<string, string> } {
  const known = definition(tool);
  if (!agentToolPermissionChoices(tool).includes(permissions))
    throw new Error(
      `Topsl knows no argument for "${agentToolPermissionLabels[permissions]}" in ${tool.name}.`,
    );
  const base = session
    ? tool.catalogId && resumeArguments[tool.catalogId]?.(session)
    : tool.args;
  if (!base)
    throw new Error(`Topsl can't reopen a session of ${tool.name} by itself.`);
  const args = [
    ...base,
    ...(permissions === "auto"
      ? (known?.auto ?? [])
      : permissions === "none"
        ? (known?.noPrompts?.args ?? [])
        : []),
  ];
  return {
    args: prompt ? withPrompt(tool, args, prompt) : args,
    env: permissions === "none" ? { ...known?.noPrompts?.env } : {},
  };
}
/** The id of a found tool; an owner's tool has a random id instead. */
export const foundToolId = (catalogId: string) => `tool:${catalogId}`;

/**
 * One opening of a tool. `uncertain`: Topsl stopped while the tool was open,
 * so whether it still runs is unknown and the folder stays reserved until the
 * owner confirms.
 */
export interface AgentToolRun {
  id: string;
  projectId: string;
  toolId: string;
  name: string;
  path: string;
  realPath: string;
  identity: string;
  args: string[];
  permissions: AgentToolPermission;
  environment: AgentToolEnvironment;
  /** The copy it works in; null for the project folder itself. */
  copyId: string | null;
  /** The session the tool named, once its status hook did. */
  session?: AgentToolSession | null;
  state: "running" | "ended" | "failed" | "uncertain";
  pid: number | null;
  exitCode: number | null;
  detail: string | null;
  createdAt: string;
  endedAt: string | null;
}
export interface AgentToolTerminal {
  id: string;
  projectId: string;
  toolId: string;
  name: string;
  state: "running" | "uncertain";
  permissions: AgentToolPermission;
  copyId: string | null;
  /** What it does now, as it says itself; null while it has said nothing. */
  activity: AgentToolActivity | null;
  /** Its last turn ended in an error. */
  failed: boolean;
  /** Its own words for what it does or waits for. */
  message: string | null;
  /** A starting prompt that Topsl could not hand over. */
  unsentPrompt: string | null;
  /** What Topsl could not set up for it, such as its status hook. */
  notice: string | null;
}
/** A session that ended and can be opened again. */
export interface AgentToolPast {
  /** The opening it was last used in. */
  id: string;
  projectId: string;
  toolId: string;
  name: string;
  copyId: string | null;
  endedAt: string;
}
/**
 * A tool's own copy of a project: a Git worktree on a branch of its own, so
 * several tools can work at once. Topsl never merges it.
 */
export interface AgentToolCopy {
  id: string;
  projectId: string;
  toolId: string;
  /** The tool it was made for. Any tool may be opened in it later. */
  name: string;
  /** The worktree. */
  root: string;
  /** The project's folder inside it, where tools start. */
  folder: string;
  branch: string;
  /** The commit it started from. */
  base: string;
  /** Tells a folder that was replaced since from the one Topsl made. */
  filesystemIdentity: string | null;
  state: "creating" | "ready";
  createdAt: string;
}
export type AgentToolView = AgentTool &
  Required<Omit<AgentToolSetting, "id">> & {
    permissionChoices: AgentToolPermission[];
  };
export interface AgentToolsState {
  tools: AgentToolView[];
  terminals: AgentToolTerminal[];
  copies: AgentToolCopy[];
  /** Newest first. */
  past: AgentToolPast[];
  defaults: AgentToolDefaults;
  /** The login shell tools can start through, such as "zsh"; null if none. */
  shell: string | null;
  /** What was read of the tools' plans since Topsl started. */
  limits: AgentToolLimits[];
}
/** What a tool itself recorded about its usage on this computer. */
export interface AgentToolUsage {
  catalogId: string;
  name: string;
  /** Sessions used in the last 30 days; the totals are of those sessions. */
  sessions: number;
  /** Tokens, cached ones included. */
  input: number;
  output: number;
  /** In US dollars as the tool worked it out; null if it records none. */
  cost: number | null;
  /** Why its record could not be read. */
  problem: string | null;
}
/** What the owner is asked about before a tool opens for the first time. */
export interface AgentToolReview {
  name: string;
  path: string;
  realPath: string;
  args: string[];
  /** Variables Topsl sets for the permission choice. */
  env: Record<string, string>;
  permissions: AgentToolPermission;
  /** The login shell it starts through; null for Topsl's own environment. */
  shell: string | null;
  /** The tools' own settings files that Topsl adds to; empty when it adds nothing. */
  files: string[];
  source: AgentTool["source"];
  /** Everything above and the program's content, as the owner confirms it. */
  digest: string;
  /** Nothing to ask: the owner wants no questions, or already allowed this exact program to work this way. */
  approved: boolean;
}
/** What removing a copy would lose or keep. */
export interface AgentToolCopyReview {
  name: string;
  root: string;
  branch: string;
  commits: number;
}

export const agentToolSummary =
  "Topsl opens these in a terminal. They use their own settings, account and billing, and can change files and run commands without Topsl's approval.";
/** What opening this tool means, shown beside its button because nothing asks. */
export const agentToolOpening = (
  tool: Pick<AgentToolView, "name" | "permissions" | "environment">,
  shell: string | null,
): string =>
  [
    agentToolSummary,
    ...(tool.permissions === "none"
      ? [
          `${tool.name} works without permission prompts: it can do anything your account can.`,
        ]
      : []),
    ...(tool.environment === "shell"
      ? [
          `It gets your ${shell ?? "login"} shell's environment, with any API keys.`,
        ]
      : []),
  ].join(" ");
/** How an open tool reads in a list or heading: its name, and what sets it apart. */
export const agentToolTerminalLabel = (
  terminal: Pick<AgentToolTerminal, "name" | "permissions" | "copyId">,
  copies: AgentToolCopy[],
) =>
  [
    terminal.name,
    ...(terminal.permissions === "none" ? ["no permission prompts"] : []),
    ...copies
      .filter((copy) => copy.id === terminal.copyId)
      .map((copy) => copy.branch),
  ].join(" · ");
/** What an open tool does now, in Topsl's own words. */
export const agentToolActivityLabel = (
  terminal: Pick<AgentToolTerminal, "activity" | "failed">,
): string | null =>
  terminal.activity &&
  (terminal.failed && terminal.activity === "ready"
    ? "Stopped with an error"
    : agentToolActivityLabels[terminal.activity]);

/** Topsl's question before a program first opens, or first opens a new way. */
export function agentToolConfirmation(
  review: AgentToolReview,
  place: string,
): { message: string; detail: string; affirmative: string } {
  const silent = review.permissions === "none";
  const variables = Object.entries(review.env).map(([k, v]) => `${k}=${v}`);
  return {
    message: silent
      ? `Open ${review.name} without permission prompts?`
      : `Open ${review.name} outside Topsl's controls?`,
    detail: [
      `Program: ${review.path}`,
      ...(review.realPath === review.path
        ? []
        : [`Actual file: ${review.realPath}`]),
      `Arguments: ${review.args.length ? review.args.join(" ") : "none"}`,
      ...(variables.length ? [`Variables: ${variables.join(" ")}`] : []),
      `Permission prompts: ${
        silent
          ? "OFF. It changes files and runs commands without asking anyone, and can reach anything your account can"
          : review.permissions === "auto"
            ? "for risky actions only, as the tool judges them"
            : "as its own settings say"
      }`,
      `Environment: ${
        review.shell
          ? `from your ${review.shell} login shell, with any API keys it sets. Work on a key may be billed separately`
          : "Topsl's own, without API keys"
      }`,
      `Works in: ${place}`,
      ...(review.files.length
        ? [
            "",
            `The tool's own settings: Topsl marks the folder as trusted and adds a hook that tells it when the tool works, waits or is done. The hook does nothing outside Topsl. This changes ${review.files.join(" and ")}.`,
          ]
        : []),
      "",
      `${
        review.source === "found"
          ? "Topsl matched this program by its file name only and has not checked it."
          : "You added this program. Topsl has not checked it."
      } It uses its own account and billing, and can change files and run commands without Topsl's approval.`,
      "",
      "While it is open, no other terminal or editing chat can start in the same folder. Topsl asks again if the program file changes, or if you give it fewer prompts or your shell's environment.",
    ].join("\n"),
    affirmative: silent ? "Open without prompts" : `Open ${review.name}`,
  };
}
/** Topsl's question before a copy's folder is deleted. */
export function agentToolCopyConfirmation(review: AgentToolCopyReview): {
  message: string;
  detail: string;
  affirmative: string;
} {
  return {
    message: `Remove ${review.name}'s copy?`,
    detail: [
      `Folder: ${review.root}`,
      `Branch: ${review.branch}`,
      "",
      review.commits
        ? `The branch stays in your repository with its ${review.commits === 1 ? "commit" : `${review.commits} commits`}.`
        : "The branch has no commits of its own, so it is removed too.",
      "The folder is deleted, with files that Git ignores, such as installed packages or local settings. This cannot be undone.",
    ].join("\n"),
    affirmative: "Remove copy",
  };
}

const id = z.string().min(1).max(256);
export const agentToolCommands = [
  /** Looks for known tools by name; runs none of them. */
  z.object({ type: z.literal("agent-tools-find") }),
  /** Adds any other command-line program, chosen in a native dialog. */
  z.object({ type: z.literal("agent-tool-add") }),
  /** Forgets a program the owner added. The program itself is not touched. */
  z.object({ type: z.literal("agent-tool-remove"), id }),
  /** Chooses how a tool starts. Nothing starts, and fewer prompts are confirmed when it opens. */
  z.object({
    type: z.literal("agent-tool-set"),
    id,
    permissions: z.enum(agentToolPermissions).optional(),
    environment: z.enum(agentToolEnvironments).optional(),
  }),
  /** Chooses how tools open that have no choice of their own. */
  z.object({
    type: z.literal("agent-tool-defaults-set"),
    permissions: z.enum(["own", "none"]).optional(),
    environment: z.enum(agentToolEnvironments).optional(),
    place: z.enum(["project", "new-copy"]).optional(),
    trustFolders: z.boolean().optional(),
    statusHooks: z.boolean().optional(),
    askEach: z.boolean().optional(),
    planLimits: z.boolean().optional(),
    geminiLimits: z.boolean().optional(),
  }),
  /** Reads what OpenCode and Muse recorded about their own usage. */
  z.object({ type: z.literal("agent-tools-usage") }),
  /** Asks the tools' services how much of their plans is used, with the tools' own sign-ins. */
  z.object({ type: z.literal("agent-tools-limits") }),
  /** Opens a tool in the project's folder, in a new copy of it, or in a copy made before. */
  z.object({
    type: z.literal("agent-tool-open"),
    projectId: id,
    toolId: id,
    place: z
      .union([
        z.literal("project"),
        z.literal("new-copy"),
        z.string().regex(/^copy:[\w-]{1,80}$/),
      ])
      .optional(),
    /** What it starts to work on. */
    prompt: z.string().max(agentToolPromptLimit).optional(),
  }),
  /** Opens the session of an earlier opening again, in the folder it worked in. */
  z.object({ type: z.literal("agent-tool-resume"), projectId: id, id }),
  /** Puts away a starting prompt that Topsl could not hand over. */
  z.object({ type: z.literal("agent-tool-prompt-dismiss"), id }),
  /** Deletes a copy's folder. Refused while it holds work that Git does not. */
  z.object({ type: z.literal("agent-tool-copy-remove"), projectId: id, id }),
  /** Confirms that a tool left open when Topsl stopped has ended. */
  z.object({ type: z.literal("agent-tool-reconcile"), id }),
] as const;
