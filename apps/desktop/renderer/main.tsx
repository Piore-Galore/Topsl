import React, { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type {
  AppState,
  Approval,
  ConfigurationPlan,
  ContextSnapshot,
  Installation,
  LifecyclePlan,
  Message,
  Provider,
  Run,
} from "../../../packages/domain/types";
import type { Command } from "../../../packages/domain/commands";
import "./style.css";
import { Projects } from "./projects";
import { Coordination } from "./coordination";
import { ActionButton, ActionContext } from "./components/action-button";
import { Transcript } from "./components/transcript";
import { ApprovalQueue } from "./components/approval-card";
import { AgentToolLauncher, openAgentTool } from "./components/agent-tools";
import {
  agentToolTerminalLabel,
  type AgentToolTerminal,
} from "../../../packages/domain/agent-tools";
import { LockScreen } from "./components/lock-screen";
import { recordTerminalOutput } from "./components/terminal-panel";
import {
  PaneArea,
  type PaneChoice,
  type PaneControls,
} from "./components/pane-area";
import { usePanes } from "./state/panes";
import {
  changesTab,
  openTab,
  terminalTab,
  type PaneTabId,
} from "../../../packages/domain/pane-layout";
import {
  findTerminalMode,
  startingTerminalMode,
  terminalModeText,
  terminalProvider,
  TerminalModeNote,
  TerminalModeSelect,
} from "./components/terminal-mode";
import type { TerminalModeId } from "../../../packages/domain/terminal-modes";
import {
  chatPreset,
  chatPresetFor,
  chatPresetNote,
  chatPresets,
  reportedPermissionsText,
  type ChatPresetId,
} from "../../../packages/domain/chat-presets";
import {
  autoAcceptChatNote,
  autoAcceptOptions,
} from "../../../packages/domain/auto-accept";
import { useScopedRefresh } from "./state/scoped";
import { breadcrumb, useThreadIndex } from "./state/threads";
import { summarizeUsage } from "../../../packages/domain/usage";
import { SettingsScreen } from "./screens/settings";
import { HistoryScreen } from "./screens/history";
import { ProvidersScreen } from "./screens/providers";
import { ConnectionsScreen } from "./screens/connections";
import { NativeTasks } from "./screens/native-tasks";
import {
  WorkbenchSidebar,
  type GlobalPage,
} from "./components/workbench-sidebar";
import { AtlasIcon, Brand, Badge } from "./components/atlas";
import {
  projectDestinations,
  projectView as validProjectView,
  viewLabel,
  type ProjectView,
} from "../../../packages/domain/navigation";
import "./atlas.css";
import { Modal } from "./components/modal";
import {
  CommandPalette,
  type PaletteAction,
  type PaletteView,
} from "./components/command-palette";
import { StatusRegion } from "./components/status-region";
import {
  isMacPlatform,
  matchShortcut,
  type ShortcutId,
} from "../../../packages/domain/shortcuts";
import {
  adjacentThread,
  openThreadTarget,
  sidebarOrder,
} from "../../../packages/domain/palette";

type Page = GlobalPage | "project";
/** Says what the handoff limits left out of a snapshot, before its text. */
function HandoffOmissions({ snapshot }: { snapshot: ContextSnapshot }) {
  const omissions = snapshot.omissions;
  if (!omissions) return null;
  const dropped = omissions.droppedMessageIds.length,
    clipped = omissions.clippedMessageIds.length;
  const lines = [
    omissions.olderMessages &&
      "Messages older than the newest 30 in this conversation are not included.",
    dropped > 0 &&
      `${dropped === 1 ? "The oldest message considered is" : `The ${dropped} oldest messages considered are`} not included, to keep the handoff within 150,000 characters.`,
    clipped > 0 &&
      `${clipped === 1 ? "1 message is" : `${clipped} messages are`} shortened to the first 12,000 characters; ${clipped === 1 ? "its heading says" : "their headings say"} so.`,
  ].filter((line): line is string => typeof line === "string");
  if (!lines.length) return null;
  return (
    <div className="handoff-omissions" role="note" aria-label="Omitted context">
      <strong>Not the whole conversation.</strong>
      <ul>
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  );
}
/**
 * Identifies an in-flight command by its type and target, so the same action
 * on a second runtime, project, attempt, connection or route is not mistaken
 * for a repeat of the first.
 */
function commandKey(command: {
  type: string;
  [field: string]: unknown;
}): string {
  return [
    command.type,
    ...[
      "id",
      "projectId",
      "conversationId",
      "installationId",
      "attemptId",
      "connectionId",
      "routeId",
    ].map((field) => (command as any)[field] ?? ""),
  ].join(":");
}

function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [page, setPage] = useState<Page>("projects");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [operationErrors, setOperationErrors] = useState<
    Record<string, string>
  >({});
  const activeAction = useRef<string | null>(null),
    operationTargets = useRef(new Map<string, string>());
  const inFlight = useRef(new Set<string>());
  const [projectView, setProjectView] = useState<ProjectView>("coordinator");
  /** The section a destination opens at, such as Advanced workflows' Activity. */
  const [section, setSection] = useState<string | null>(null);
  /** An import the New session page attaches, by project (Settings → Imports). */
  const [attachments, setAttachments] = useState<Record<string, string>>({});
  /** Fences a project's last-viewed lookup against a later project choice. */
  const projectTicket = useRef(0);
  const [navigationReady, setNavigationReady] = useState(false);
  /** The proxy's sanitized connections and routes (docs/Native_Harness_Plan.md). */
  const [proxyView, setProxyView] = useState<AppState["proxy"]>(null);
  const [navOpen, setNavOpen] = useState(false);
  const [projectId, setProjectId] = useState("");
  /** The open coordinator thread (`session:<id>` or `loop:<id>`), if any. */
  const [threadId, setThreadId] = useState<string | null>(null);
  const [conversationId, setConversationId] = useState("");
  const [installationId, setInstallationId] = useState("");
  const selectedProject = useRef(projectId);
  selectedProject.current = projectId;
  const selectedConversation = useRef(conversationId);
  selectedConversation.current = conversationId;
  const selectedRuntime = useRef(installationId);
  selectedRuntime.current = installationId;
  const [prompt, setPrompt] = useState("");
  const [model, setModel] = useState("");
  const [models, setModels] = useState<any[]>([]);
  const [chatPresetId, setChatPresetId] = useState<ChatPresetId>("review");
  const [plan, setPlan] = useState<LifecyclePlan | null>(null);
  const [snapshot, setSnapshot] = useState<ContextSnapshot | null>(null);
  const [attachedSnapshot, setAttachedSnapshot] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<Message[] | null>(null);
  const [searchCursor, setSearchCursor] = useState<string | null>(null);
  const [scopedData, setScopedData] = useState<any>(null);
  // Pages from "Load older chats" live apart from the project snapshot, which
  // is replaced whole on every refresh and holds only the first page.
  const [olderChats, setOlderChats] = useState<{
    items: any[];
    cursor: string | null;
  } | null>(null);
  const scopeGeneration = useRef(0);
  useEffect(() => {
    setScopedData(null);
    setOlderChats(null);
    setSearchResults(null);
    setSearchCursor(null);
  }, [projectId]);
  useEffect(() => {
    scopeGeneration.current++;
    setPrompt("");
    setSnapshot(null);
    setAttachedSnapshot(null);
    setOperationErrors({});
  }, [projectId, conversationId]);
  useScopedRefresh(projectId, (value) => {
    if (value.projectId === selectedProject.current) setScopedData(value);
  });
  const [provider, setProvider] = useState<Provider>("codex");
  const [configuration, setConfiguration] = useState<{
    path: string;
    text: string;
    hash: string;
    ownership: string;
  } | null>(null);
  const [configPlan, setConfigPlan] = useState<ConfigurationPlan | null>(null);
  const [palette, setPalette] = useState(false);
  const [paletteView, setPaletteView] = useState<PaletteView>("search");
  /** This render's shell, for listeners that outlive the render that made them. */
  const shell = useRef<{
    shortcut: (id: ShortcutId) => void;
    openTarget: (data: unknown) => void;
    paletteOpen: boolean;
    mac: boolean;
  } | null>(null);
  const [detail, setDetail] = useState<{ title: string; text: string } | null>(
    null,
  );
  const panes = usePanes(state, projectId);
  const paneControls = useRef<PaneControls>(null);
  /** A mode picked for the next terminal; otherwise auto-accept's or the project's remembered one. */
  const [terminalModeChoice, setTerminalModeChoice] =
    useState<TerminalModeId | null>(null);
  useEffect(() => setTerminalModeChoice(null), [projectId, installationId]);
  async function act(command: Command): Promise<any> {
    const scopeTicket = scopeGeneration.current;
    const scoped = "projectId" in command || "conversationId" in command;
    // A runtime command for Provider tools' selected runtime is dropped once
    // another runtime is selected there; one from Providers for any other
    // runtime keeps its result and error.
    const runtimeAtStart = selectedRuntime.current;
    // A command for a project other than the selected one comes from a
    // surface that is not project-scoped, such as a Projects card's "Open
    // terminal". Its result belongs to that surface, so the selected-project
    // fence does not apply to it.
    const elsewhere =
      "projectId" in command &&
      !!command.projectId &&
      command.projectId !== selectedProject.current;
    const inScope = () =>
      (elsewhere ||
        ((!scoped || scopeTicket === scopeGeneration.current) &&
          (!("projectId" in command) ||
            !command.projectId ||
            command.projectId === selectedProject.current))) &&
      (!("conversationId" in command) ||
        command.conversationId === selectedConversation.current) &&
      (!command.type.startsWith("runtime-") ||
        !("id" in command) ||
        command.id !== runtimeAtStart ||
        command.id === selectedRuntime.current);
    const key = commandKey(command);
    if (inFlight.current.has(key)) return undefined;
    inFlight.current.add(key);
    if (activeAction.current)
      operationTargets.current.set(key, activeAction.current);
    setPending((p) => ({ ...p, [key]: true }));
    setOperationErrors((p) => ({ ...p, [key]: "" }));
    try {
      const result = await window.topsl.command(command);
      if (!inScope()) return undefined;
      return result;
    } catch (error: any) {
      if (inScope())
        setOperationErrors((p) => ({ ...p, [key]: error.message }));
      return undefined;
    } finally {
      inFlight.current.delete(key);
      operationTargets.current.delete(key);
      setPending((p) => ({ ...p, [key]: false }));
    }
  }
  useEffect(() => {
    if (!state || state.locked || navigationReady) return;
    void window.topsl
      .command({ type: "navigation-query" })
      .then((saved) => {
        if (state.projects.some((project) => project.id === saved.projectId)) {
          setProjectId(saved.projectId);
          setProjectView(validProjectView(saved.projectView));
          setSection(saved.section ?? null);
          setThreadId(saved.threadId ?? null);
          setPage("project");
        }
        setNavigationReady(true);
      })
      .catch(() => setNavigationReady(true));
  }, [state?.locked]);
  useEffect(() => {
    if (navigationReady)
      void window.topsl
        .command({
          type: "navigation-save",
          projectId: projectId || null,
          workflowId: null,
          projectView,
          threadId,
        })
        .catch(() => {});
  }, [navigationReady, projectId, projectView, threadId]);
  useEffect(() => {
    void window.topsl
      .command({ type: "state" })
      .then((value) => {
        setState(value);
        setProxyView(value?.proxy ?? null);
      })
      .catch((e) => setNotice(e.message));
    return window.topsl.subscribe((event) => {
      if (event.type === "state") {
        setState(event.data);
        if (event.data && "proxy" in event.data)
          setProxyView(event.data.proxy ?? null);
      }
      // Connections change on their own schedule, apart from the app state.
      if (event.type === "proxy-state") setProxyView(event.data);
      if (event.type === "error") setNotice(event.data);
      if (event.type === "terminal")
        recordTerminalOutput(event.data.id, event.data.data);
      // The main process asks for a session, such as from a notification.
      if (event.type === "open-thread") shell.current?.openTarget(event.data);
    });
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setNavOpen(false);
    };
    // Capturing, so a shortcut is taken before a focused terminal sees it.
    const onShortcut = (e: KeyboardEvent) => {
      const current = shell.current;
      if (!current) return;
      const focused = document.activeElement;
      const id = matchShortcut(e, {
        mac: current.mac,
        terminalFocused:
          focused instanceof Element && !!focused.closest(".xterm"),
        dialogOpen: !!document.querySelector("dialog[open]"),
        paletteOpen: current.paletteOpen,
      });
      if (!id) return;
      e.preventDefault();
      e.stopPropagation();
      current.shortcut(id);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keydown", onShortcut, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keydown", onShortcut, true);
    };
  }, []);
  useEffect(() => {
    if (!state) return;
    document.documentElement.dataset.theme = state.theme;
    document.documentElement.dataset.terminalGpu =
      state.terminalGpu === false ? "off" : "on";
    if (
      navigationReady &&
      projectId &&
      !state.projects.some((project) => project.id === projectId)
    ) {
      setProjectId("");
      setProjectView("coordinator");
      setThreadId(null);
      setPage("projects");
    }
  }, [state, navigationReady]);
  function openProjectView(view: ProjectView, next: string | null = null) {
    setProjectView(view);
    setSection(next);
    setPage("project");
    setNavOpen(false);
  }
  /** Switches the selected project, leaving its chat behind. */
  function switchProject(id: string) {
    projectTicket.current++;
    // The ref, not this render's value: a callback kept by an earlier render
    // must compare against the project selected now.
    if (id === selectedProject.current) return;
    setProjectId(id);
    setThreadId(null);
    setConversationId("");
    setAttachedSnapshot(null);
  }
  /**
   * Opens a project where the owner left it: its last viewed session, else
   * its newest one, else New session. A later choice wins over a lookup
   * still in flight, so rapid switching lands on the last project chosen.
   */
  function openProject(id: string) {
    switchProject(id);
    const ticket = projectTicket.current;
    openProjectView("coordinator");
    void window.topsl
      .command({ type: "navigation-query", projectId: id })
      .then((saved) => {
        if (ticket === projectTicket.current) setThreadId(saved.threadId);
      })
      .catch(() => {});
  }
  /** Opens one of a project's destinations from its menu. */
  function selectView(view: ProjectView, id = projectId) {
    switchProject(id);
    openProjectView(view);
  }
  /** Opens one session or loop, or the project's New session page with none. */
  function openThread(next: string | null, inProject = projectId) {
    switchProject(inProject);
    setThreadId(next);
    openProjectView("coordinator");
  }
  /** Settings → Imports: New session in that project with the import attached. */
  function continueImport(id: string, referenceId: string) {
    setAttachments((current) => ({ ...current, [id]: referenceId }));
    openThread(null, id);
  }
  const project = state?.projects.find((p) => p.id === projectId);
  const threadIndex = useThreadIndex(
    state?.locked ? [] : (state?.projects.map((p) => p.id) ?? []),
  );
  const mac = isMacPlatform(state?.platform ?? navigator.platform);
  /** Opens the palette at its search, or at the shortcut list. */
  function showPalette(view: PaletteView) {
    setPaletteView(view);
    setPalette(true);
    setNavOpen(false);
  }
  function focusComposer() {
    const box = [
      ...document.querySelectorAll<HTMLTextAreaElement>(
        'textarea[aria-label="Message"]',
      ),
    ].find((node) => node.offsetParent !== null && !node.disabled);
    box?.focus();
    return !!box;
  }
  function runShortcut(id: ShortcutId) {
    // Nothing is reachable while the vault is locked.
    if (!state || state.locked) return;
    if (id === "palette") {
      if (palette) setPalette(false);
      else showPalette("search");
    } else if (id === "shortcut-list") showPalette("shortcuts");
    else if (id === "new-session") {
      if (projectId) openThread(null);
    } else if (id === "focus-composer") {
      // From another page, the message box is on the project's session page.
      if (!focusComposer() && projectId) {
        openProjectView("coordinator");
        setTimeout(focusComposer, 50);
      }
    } else if (id === "settings") {
      setPage("settings");
      setNavOpen(false);
    } else if (id === "previous-session" || id === "next-session") {
      const target = adjacentThread(
        sidebarOrder(state.projects, threadIndex),
        page === "project" && projectView === "coordinator" && projectId
          ? { projectId, threadId }
          : null,
        id === "next-session" ? 1 : -1,
      );
      if (target) openThread(target.threadId, target.projectId);
    } else if (id === "previous-tab") paneControls.current?.stepTab(-1);
    else if (id === "next-tab") paneControls.current?.stepTab(1);
    else if (id === "next-pane") paneControls.current?.stepPane();
    else {
      // The pane toggles of the session on screen, in their own order.
      const group = [
        ...document.querySelectorAll<HTMLElement>(".pane-toggles"),
      ].find((node) => node.offsetParent !== null);
      group
        ?.querySelectorAll<HTMLButtonElement>("button")
        [Number(id.slice(-1)) - 1]?.click();
    }
  }
  /** An `open-thread` request that arrived before navigation was restored. */
  const requestedTarget = useRef<unknown>(null);
  function openTarget(data: unknown) {
    if (!state || state.locked || !navigationReady) {
      requestedTarget.current = data;
      return;
    }
    const target = openThreadTarget(
      data,
      state.projects.map((p) => p.id),
    );
    if (!target) return;
    setPalette(false);
    if (target.threadId) openThread(target.threadId, target.projectId);
    else openProject(target.projectId);
  }
  shell.current = {
    shortcut: runShortcut,
    openTarget,
    paletteOpen: palette,
    mac,
  };
  useEffect(() => {
    if (!navigationReady || requestedTarget.current == null) return;
    const data = requestedTarget.current;
    requestedTarget.current = null;
    shell.current?.openTarget(data);
  }, [navigationReady]);
  const firstChats: any[] =
    scopedData?.conversations ??
    state?.conversations.filter((c) => c.projectId === projectId) ??
    [];
  const conversations = olderChats
    ? [
        ...firstChats,
        ...olderChats.items.filter(
          (older) => !firstChats.some((c) => c.id === older.id),
        ),
      ]
    : firstChats;
  const conversationCursor = olderChats
    ? olderChats.cursor
    : scopedData?.conversationCursor;
  const conversation = conversations.find((c: any) => c.id === conversationId);
  const installation = state?.installations.find(
    (i) => i.id === installationId,
  );
  const terminalModeValue: TerminalModeId =
    terminalModeChoice ??
    (installation && state
      ? startingTerminalMode(state, projectId, terminalProvider(installation))
      : "provider-default");
  /** A run's requested terminal mode or chat preset, and any auto-accept it
   * ran under, as it reads after the run's model. */
  const requestedMode = (run: Run) => {
    const mode = findTerminalMode(run.provider, run.permissionMode);
    if (mode) return ` · ${terminalModeText(mode)}`;
    const preset =
        run.provider === "codex" && chatPresetFor(run.mode, run.approvalPolicy),
      auto = autoAcceptOptions.find((o) => o.level === run.autoAccept);
    return `${preset ? ` · ${preset.label}` : ""}${
      auto
        ? ` · auto-accept ${auto.label}${
            run.autoAllowed
              ? `, ${run.autoAllowed} ${run.autoAllowed === 1 ? "request" : "requests"} allowed`
              : ""
          }`
        : ""
    }`;
  };
  const selectedPreset = chatPreset(chatPresetId);
  /** Why each chat preset is unavailable on the selected runtime. */
  const presetBlocks = new Map(
    (state?.chatPresetBlocks ?? [])
      .filter((block) => block.installationId === installationId)
      .map((block) => [block.preset, block.reason]),
  );
  const presetBlocked = presetBlocks.get(chatPresetId);
  /** What auto-accept does to the selected preset, if anything. */
  const autoAcceptNote =
    state &&
    autoAcceptChatNote(
      state.autoAccept,
      selectedPreset,
      presetBlocks.get("edit-never"),
    );
  /** The tab to scroll to once it is on the page. */
  const revealed = useRef("");
  useEffect(() => {
    if (!revealed.current || projectView !== "sessions") return;
    const area = document.querySelector(".provider-tools .pane-space");
    if (!area) return;
    revealed.current = "";
    area.scrollIntoView({ block: "nearest" });
  }, [panes.layout, projectView]);
  const runs = (scopedData?.runs ?? state?.runs ?? []).filter(
    (r: any) => r.conversationId === conversationId,
  );
  const active = runs.find((r: any) =>
    ["starting", "running", "awaiting-approval"].includes(r.status),
  );
  const usage = (scopedData?.usage ?? state?.usage ?? []).filter((u: any) =>
    runs.some((r: any) => r.id === u.runId),
  );
  const sessionUsage = summarizeUsage(
    usage,
    runs.map((run: any) => run.id),
  );
  async function addProject() {
    const origin = selectedProject.current;
    const result = await act({ type: "project-add" });
    if (result && selectedProject.current === origin) openProject(result.id);
  }
  async function newConversation() {
    if (!projectId) return;
    const result = await act({
      type: "conversation-add",
      projectId,
      title: `Chat ${conversations.length + 1}`,
    });
    if (result) {
      setConversationId(result.id);
      setAttachedSnapshot(null);
    }
  }
  async function openTerminal(login = false) {
    if (!projectId || !installationId) return;
    const id = await act({
      type: "terminal-open",
      projectId,
      installationId,
      login,
      permissionMode: login ? "provider-default" : terminalModeValue,
    });
    // The menu returns to the project's remembered mode, which is never a bypass mode.
    setTerminalModeChoice(null);
    if (id) showTerminal(projectId, id);
  }
  /** Shows something in the project's panes, and scrolls to them. */
  function showTab(target: string, tab: PaneTabId) {
    revealed.current = tab;
    panes.change(target, (layout) => openTab(layout, tab));
  }
  /** Shows a terminal that just opened, named before the next state arrives. */
  function showTerminal(
    target: string,
    id: string,
    tool: AgentToolTerminal | null = null,
  ) {
    panes.remember({ id, projectId: target }, tool);
    showTab(target, terminalTab(id));
  }
  /** Opens another agent tool, then shows its terminal under Provider tools. */
  async function openTool(target: string, toolId: string, place?: string) {
    const terminal = await openAgentTool(act, target, toolId, place);
    if (!terminal) return;
    showTerminal(target, terminal.id, terminal);
    if (selectedProject.current === target) openProjectView("sessions");
  }
  /** What a pane can open: each tool, and each provider's own terminal. */
  function paneChoices(target: string): PaneChoice[] {
    if (!state || !project?.trusted) return [];
    return [
      ...(state.agentTools?.tools ?? []).map((tool) => ({
        id: `tool:${tool.id}`,
        label: tool.name,
        run: () => void openTool(target, tool.id),
      })),
      ...state.installations
        .filter((i) => i.appId.endsWith("cli") && i.trusted)
        .map((i) => ({
          id: `native:${i.id}`,
          label: `${terminalProvider(i) === "claude" ? "Claude Code" : "Codex"} terminal${i.version ? ` · ${i.version}` : ""}`,
          run: () =>
            void act({
              type: "terminal-open",
              projectId: target,
              installationId: i.id,
              login: false,
              permissionMode: startingTerminalMode(
                state,
                target,
                terminalProvider(i),
              ),
            }).then((id) => {
              if (id) showTerminal(target, id);
            }),
        })),
    ];
  }
  const openProviders = useCallback(() => {
    setNavOpen(false);
    setPage("providers");
  }, []);
  const openConnections = useCallback(() => {
    setNavOpen(false);
    setPage("connections");
  }, []);
  async function connect(i: Installation) {
    const result = await act({ type: "runtime-connect", id: i.id });
    if (result) {
      if (selectedRuntime.current === i.id) setModels(result.models);
      // Discovery preserves the requested model and selected native session.
      setModel((current) => current);
      // What the owner acts on first; the runtime's full answer follows.
      const names = (result.models ?? []).map(
        (m: any) => `${m.name || m.model}${m.isDefault ? " (default)" : ""}`,
      );
      setDetail({
        title: "Native connection",
        text: [
          "Connected. No model request was sent.",
          i.appId === "anthropic.claude-code-cli"
            ? names.length
              ? `Qualified Claude models: ${names.join(", ")}.`
              : "Claude Code has no model list. Qualify a model under Qualification to add it."
            : names.length
              ? `Codex reported ${names.length} ${names.length === 1 ? "model" : "models"}: ${names.join(", ")}.`
              : "Codex reported no models.",
          "",
          "Full response:",
          JSON.stringify(result, null, 2),
        ].join("\n"),
      });
    }
  }
  async function preview(
    i: Installation | null,
    appId: string,
    action: "download" | "install" | "update",
  ) {
    const result = await act({
      type: "lifecycle-preview",
      appId,
      installationId: i?.id ?? null,
      action,
    });
    if (result) setPlan(result);
  }
  if (!state)
    return (
      <main className="loading">
        <Brand large />
        <p role="status">Opening your local atlas…</p>
      </main>
    );
  if (state.locked)
    return (
      <LockScreen
        state={state}
        error={notice}
        unlock={async (request) => {
          const value = await act({ type: "unlock", ...request });
          if (value) setState(value);
          return value;
        }}
      />
    );
  const paletteActions: PaletteAction[] = [
    ...(["projects", "providers", "connections", "settings"] as const).map(
      (target): PaletteAction => ({
        id: `action:page:${target}`,
        label: viewLabel(target),
        shortcut: target === "settings" ? "settings" : undefined,
        run: () => {
          setPage(target);
          setNavOpen(false);
        },
      }),
    ),
    ...projectDestinations.map((view): PaletteAction => ({
      id: `action:view:${view}`,
      label: view === "coordinator" ? "New session" : viewLabel(view),
      detail: project ? project.name : "Open a project first",
      shortcut: view === "coordinator" ? "new-session" : undefined,
      disabled: !projectId,
      // Sessions open at the project's New session page.
      run: () =>
        view === "coordinator" ? openThread(null) : openProjectView(view),
    })),
    {
      id: "action:add-project",
      label: "Add project",
      run: () => void addProject(),
    },
    {
      id: "action:discover",
      label: "Discover providers",
      detail: state.testProfile ? "Off in a test profile" : undefined,
      disabled: state.testProfile,
      run: () => void act({ type: "discover" }),
    },
    ...(state.agentTools?.tools ?? []).map((tool): PaletteAction => ({
      id: `action:tool:${tool.id}`,
      label: `Open ${tool.name} in the project folder`,
      detail: !project
        ? "Open a project first"
        : project.trusted
          ? `${project.name} · outside Topsl's controls`
          : "Trust this project's folder first",
      disabled: !project?.trusted,
      run: () => {
        if (project) void openTool(project.id, tool.id, "project");
      },
    })),
    ...(state.agentTools?.tools ?? []).map((tool): PaletteAction => ({
      id: `action:tool-copy:${tool.id}`,
      label: `Open ${tool.name} in its own copy`,
      detail: !project
        ? "Open a project first"
        : project.trusted
          ? `${project.name} · a new Git worktree`
          : "Trust this project's folder first",
      disabled: !project?.trusted,
      run: () => {
        if (project) void openTool(project.id, tool.id, "new-copy");
      },
    })),
    {
      id: "action:changes",
      label: "Show changes in the project folder",
      detail: project ? project.name : "Open a project first",
      disabled: !project?.trusted,
      run: () => {
        openProjectView("sessions");
        showTab(projectId, changesTab(null));
      },
    },
    ...(page === "project" && projectView === "sessions" && project
      ? (["right", "bottom"] as const).map((edge): PaletteAction => ({
          id: `action:split:${edge}`,
          label:
            edge === "right"
              ? "Split the pane to the right"
              : "Split the pane downwards",
          run: () => paneControls.current?.split(edge),
        }))
      : []),
  ];
  return (
    <ActionContext.Provider
      value={{
        active: activeAction,
        pending: new Set(
          Object.keys(pending)
            .filter((key) => pending[key])
            .map((key) => operationTargets.current.get(key) ?? ""),
        ),
      }}
    >
      <div className="app-shell">
        <WorkbenchSidebar
          state={state}
          page={page}
          projectId={projectId}
          view={projectView}
          open={navOpen}
          close={() => setNavOpen(false)}
          navigate={setPage}
          openProject={openProject}
          selectView={selectView}
          addProject={addProject}
          palette={() => showPalette("search")}
          mac={mac}
          threads={threadIndex}
          threadId={threadId}
          openThread={openThread}
        />
        <div className="main-column">
          <header className="topbar">
            <ActionButton
              className="navigation-toggle"
              aria-expanded={navOpen}
              aria-controls="workbench-sidebar"
              onClick={() => setNavOpen((value) => !value)}
            >
              <AtlasIcon name="menu" /> Navigation
            </ActionButton>
            <span>
              {breadcrumb({
                page,
                projectName: project?.name,
                view: projectView,
                viewLabel: viewLabel(projectView),
                threadTitle: threadId
                  ? (threadIndex[projectId]?.threads.find(
                      (t) => t.threadId === threadId,
                    )?.title ?? "Conversation")
                  : null,
              })}
            </span>
          </header>
          {state.serviceError && (
            <div className="error-banner" role="alert">
              {state.serviceError}
            </div>
          )}
          {notice && (
            <div className="notice" role="alert">
              <span>{notice}</span>
              <ActionButton
                aria-label="Dismiss notification"
                onClick={() => setNotice("")}
              >
                ×
              </ActionButton>
            </div>
          )}
          <StatusRegion
            errors={Object.entries(operationErrors).filter(
              ([, message]) => message,
            )}
            pending={Object.keys(pending)
              .filter((key) => pending[key])
              .map((key): [string, string] => [
                key,
                pendingLabel(key.split(":")[0]),
              ])}
            dismiss={(key) => setOperationErrors((p) => ({ ...p, [key]: "" }))}
          />
          <main className="content">
            {page === "connections" && (
              <ConnectionsScreen
                state={{ ...state, proxy: proxyView }}
                act={act}
              />
            )}
            {page === "providers" && (
              <ProvidersScreen
                state={state}
                act={act}
                connect={connect}
                preview={preview}
                setPlan={setPlan}
              />
            )}
            {page === "projects" && (
              <Projects
                state={state}
                busy={false}
                act={act}
                addProject={addProject}
                selectProject={openProject}
                openProviders={openProviders}
                openTerminal={(id, terminal, tool) => {
                  switchProject(id);
                  showTerminal(id, terminal, tool);
                  openProjectView("sessions");
                }}
              />
            )}
            <div hidden={page !== "project"}>
              <Coordination
                key={projectId}
                onProviders={openProviders}
                onConnections={openConnections}
                project={project}
                view={projectView}
                section={section}
                onView={openProjectView}
                threadId={threadId}
                onThread={(next) => {
                  // A result from a project's page that arrives after another
                  // project was selected does not open its thread there.
                  if (projectId === selectedProject.current) openThread(next);
                }}
                attachment={attachments[projectId] ?? null}
                onAttachment={(referenceId) =>
                  setAttachments((current) => {
                    const next = { ...current };
                    if (referenceId) next[projectId] = referenceId;
                    else delete next[projectId];
                    return next;
                  })
                }
                nativeContent={
                  project ? (
                    <NativeTasks
                      projectId={project.id}
                      state={{ ...state, proxy: proxyView }}
                      act={act}
                    />
                  ) : null
                }
                sessionsContent={
                  <>
                    {project &&
                      (!project.trusted ||
                        (project.availability &&
                          project.availability !== "available")) && (
                        <span className="tiny">
                          {project.availability === "missing" ||
                          project.availability === "changed"
                            ? "Relink this folder in Projects before starting a session."
                            : "Trust this folder in Projects before starting a session."}
                        </span>
                      )}
                    {!project ? null : (
                      <>
                        <div className="runtime-bar">
                          <label>
                            Runtime
                            <select
                              value={installationId}
                              onChange={(e) => {
                                setInstallationId(e.target.value);
                                setModels([]);
                              }}
                            >
                              <option value="">Select a native runtime</option>
                              {state.installations
                                .filter((i) => i.appId.endsWith("cli"))
                                .map((i) => (
                                  <option key={i.id} value={i.id}>
                                    {i.appId.includes("claude")
                                      ? "Claude Code"
                                      : "Codex"}{" "}
                                    · {i.version ?? "unverified"} · {i.owner}
                                  </option>
                                ))}
                              {!state.installations.some((i) =>
                                i.appId.endsWith("cli"),
                              ) && (
                                <option value="">
                                  {state.testProfile
                                    ? "No runtime in this test profile"
                                    : "No runtime found"}
                                </option>
                              )}
                            </select>
                          </label>
                          {installation && (
                            <TerminalModeSelect
                              provider={terminalProvider(installation)}
                              value={terminalModeValue}
                              onChange={setTerminalModeChoice}
                            />
                          )}
                          <div className="actions wrap">
                            <ActionButton
                              disabled={!installation}
                              onClick={() => openTerminal()}
                            >
                              Native terminal
                            </ActionButton>
                            <ActionButton
                              disabled={!installation}
                              onClick={() => openTerminal(true)}
                            >
                              Native login
                            </ActionButton>
                            {installation?.appId === "openai.codex-cli" && (
                              <ActionButton
                                disabled={!installation.trusted}
                                onClick={() => connect(installation)}
                              >
                                Models & account
                              </ActionButton>
                            )}
                          </div>
                        </div>
                        {installation && (
                          <TerminalModeNote
                            provider={terminalProvider(installation)}
                            value={terminalModeValue}
                          />
                        )}
                        <AgentToolLauncher
                          key={project.id}
                          state={state}
                          projectId={project.id}
                          trusted={
                            project.trusted &&
                            (!project.availability ||
                              project.availability === "available")
                          }
                          act={act}
                          opened={(terminal) =>
                            showTerminal(project.id, terminal.id, terminal)
                          }
                          changes={(copyId) =>
                            showTab(project.id, changesTab(copyId))
                          }
                          openProviders={openProviders}
                        />
                        <div className="chat-tabs">
                          <select
                            aria-label="Conversation"
                            value={conversationId}
                            onChange={(e) => {
                              setConversationId(e.target.value);
                              setAttachedSnapshot(null);
                            }}
                          >
                            <option value="">Choose a conversation</option>
                            {conversations.map((c: any) => (
                              <option key={c.id} value={c.id}>
                                {c.title}
                              </option>
                            ))}
                          </select>
                          <ActionButton onClick={newConversation}>
                            + New chat
                          </ActionButton>
                          {conversationCursor && (
                            <ActionButton
                              disabled={
                                pending[
                                  commandKey({
                                    type: "history-conversations",
                                    projectId,
                                  })
                                ]
                              }
                              onClick={async () => {
                                const result = await act({
                                  type: "history-conversations",
                                  projectId,
                                  cursor: conversationCursor,
                                  limit: 200,
                                });
                                if (result)
                                  setOlderChats((current) => ({
                                    items: [
                                      ...(current?.items ?? []),
                                      ...result.items,
                                    ],
                                    cursor: result.nextCursor ?? null,
                                  }));
                              }}
                            >
                              Load older chats
                            </ActionButton>
                          )}
                          {conversation && (
                            <ActionButton
                              onClick={async () => {
                                const value = await act({
                                  type: "handoff-preview",
                                  conversationId,
                                  provider: installation
                                    ? terminalProvider(installation)
                                    : "codex",
                                  objective:
                                    prompt ||
                                    "Continue this work with the selected provider.",
                                });
                                if (value) setSnapshot(value);
                              }}
                            >
                              Prepare handoff
                            </ActionButton>
                          )}
                        </div>
                        {panes.layout && (
                          <PaneArea
                            key={`panes:${projectId}`}
                            layout={panes.layout}
                            change={(next) => panes.change(projectId, next)}
                            terminals={panes.terminals}
                            state={state}
                            projectId={projectId}
                            choices={paneChoices(projectId)}
                            shown={
                              page === "project" && projectView === "sessions"
                            }
                            act={act}
                            end={(id) =>
                              panes.end(
                                id,
                                () => void act({ type: "terminal-close", id }),
                              )
                            }
                            controls={paneControls}
                          />
                        )}
                        <div className="conversation">
                          <div className="conversation-heading">
                            <span>
                              {conversation?.title ?? "Shared history"}
                            </span>
                          </div>
                          <Transcript
                            key={`${projectId}:${conversationId}`}
                            projectId={projectId}
                            conversationId={conversationId}
                          />
                        </div>
                        {runs.map((r: any) => (
                          <div className="run-status" key={r.id}>
                            <span>
                              <Badge
                                tone={r.status === "completed" ? "good" : ""}
                              >
                                {r.status}
                              </Badge>{" "}
                              {r.provider} ·{" "}
                              {r.runtimeVersion ?? "unknown version"} ·{" "}
                              {r.model}
                              {requestedMode(r)}
                              <small>
                                Run {r.id.slice(0, 8)} · installation revision{" "}
                                {r.installationRevisionId.slice(0, 10)}
                              </small>
                              {r.reportedPermissions && (
                                <small>
                                  {reportedPermissionsText(
                                    r.reportedPermissions,
                                  )}
                                </small>
                              )}
                              {r.error && <p>{r.error}</p>}
                            </span>
                            {r.status === "uncertain" && (
                              <ActionButton
                                onClick={() =>
                                  void act({ type: "run-reconcile", id: r.id })
                                }
                              >
                                Inspect & reconcile
                              </ActionButton>
                            )}
                            {r.id === active?.id && (
                              <ActionButton
                                onClick={() =>
                                  void act({ type: "run-interrupt", id: r.id })
                                }
                              >
                                Interrupt
                              </ActionButton>
                            )}
                          </div>
                        ))}
                        <ApprovalQueue
                          approvals={(
                            scopedData?.approvals ?? state.approvals
                          ).filter((a: Approval) =>
                            runs.some((r: any) => r.id === a.runId),
                          )}
                          decide={(id, allow) =>
                            act({ type: "approval-decide", id, allow })
                          }
                        />
                        <form
                          className="composer"
                          onSubmit={async (e) => {
                            e.preventDefault();
                            if (!conversation || !installation) return;
                            const value = await act({
                              type: "run-start",
                              conversationId,
                              installationId,
                              prompt,
                              model,
                              mode: selectedPreset.mode,
                              approvalPolicy: selectedPreset.approvalPolicy,
                              snapshotId: attachedSnapshot,
                            });
                            if (value) {
                              setPrompt("");
                              setAttachedSnapshot(null);
                            }
                          }}
                        >
                          <textarea
                            aria-label="Message"
                            placeholder="What would you like to work on?"
                            value={prompt}
                            onChange={(e) => setPrompt(e.target.value)}
                            rows={3}
                          />
                          {attachedSnapshot && (
                            <span className="tiny">
                              Reviewed handoff attached{" "}
                              <ActionButton
                                type="button"
                                className="text-button"
                                onClick={() => setAttachedSnapshot(null)}
                              >
                                Remove
                              </ActionButton>
                            </span>
                          )}
                          <div className="composer-controls">
                            <label>
                              Model
                              <select
                                value={model}
                                onChange={(e) => setModel(e.target.value)}
                              >
                                <option value="">
                                  Select a requested model
                                </option>
                                {model &&
                                  !models.some((m) => m.model === model) && (
                                    <option value={model}>
                                      {model} · unconfirmed
                                    </option>
                                  )}
                                {models.map((m) => (
                                  <option key={m.id} value={m.model}>
                                    {m.name ?? m.model}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label>
                              Permissions
                              <select
                                value={chatPresetId}
                                onChange={(e) =>
                                  setChatPresetId(
                                    e.target.value as ChatPresetId,
                                  )
                                }
                              >
                                {chatPresets.map((preset) => (
                                  <option key={preset.id} value={preset.id}>
                                    {presetBlocks.has(preset.id)
                                      ? `${preset.label} (unavailable)`
                                      : preset.label}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <ActionButton
                              className="primary"
                              disabled={
                                !!active ||
                                !conversation ||
                                !prompt.trim() ||
                                !model ||
                                !!presetBlocked ||
                                installation?.compatibility !== "compatible" ||
                                installation?.appId !== "openai.codex-cli"
                              }
                            >
                              Send to Codex ↑
                            </ActionButton>
                          </div>
                          <p className="tiny chat-preset-note" role="note">
                            {presetBlocked
                              ? `Not available for this runtime. ${presetBlocked}`
                              : (autoAcceptNote ??
                                chatPresetNote(selectedPreset))}
                          </p>
                          <p className="tiny muted">
                            Claude Code runs in the native terminal.
                          </p>
                        </form>
                        {runs.length > 0 && (
                          <div className="usage-line">
                            Reported usage:{" "}
                            {sessionUsage.knownInput.toLocaleString()} input ·{" "}
                            {sessionUsage.knownOutput.toLocaleString()} output
                            {sessionUsage.complete
                              ? ""
                              : " · some turns did not report usage"}
                          </div>
                        )}
                      </>
                    )}
                  </>
                }
                historyContent={
                  <HistoryScreen
                    pending={pending}
                    projectId={projectId}
                    act={act}
                    query={query}
                    setQuery={setQuery}
                    searchResults={searchResults}
                    setSearchResults={setSearchResults}
                    searchCursor={searchCursor}
                    setSearchCursor={setSearchCursor}
                    conversations={conversations}
                    openConversation={(id) => {
                      setConversationId(id);
                      openProjectView("sessions");
                    }}
                  />
                }
              />
            </div>
            {page === "settings" && (
              <SettingsScreen
                state={state}
                act={act}
                provider={provider}
                setProvider={setProvider}
                configuration={configuration}
                setConfiguration={setConfiguration}
                projectId={projectId}
                project={project}
                setConfigPlan={setConfigPlan}
                continueImport={continueImport}
              />
            )}
          </main>
          {Object.values(pending).some(Boolean) && (
            <footer className="statusbar">
              <span role="status">Operations pending</span>
            </footer>
          )}
        </div>
        {plan && (
          <Modal title={`Review ${plan.action}`} close={() => setPlan(null)}>
            <Badge>
              {plan.route === "native"
                ? "Complete in native installer / store"
                : plan.route}
            </Badge>
            <ul className="review-list">
              {plan.effects.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
            {plan.release && (
              <pre className="technical">
                {`${plan.release.url}\nSHA-256: ${plan.release.sha256 ?? "Unavailable"}\nArtifact: ${plan.release.artifactName}`}
              </pre>
            )}
            {plan.command && (
              <pre className="technical">
                {plan.command.executable} {plan.command.args.join(" ")}
              </pre>
            )}
            <p className="muted tiny">
              Approval expires {new Date(plan.expiresAt).toLocaleTimeString()}.
              Applying requires confirmation in a native Topsl dialog.
            </p>
            <div className="modal-actions">
              <ActionButton onClick={() => setPlan(null)}>Cancel</ActionButton>
              <ActionButton
                className="primary"

                onClick={async () => {
                  const result = await act({
                    type: "lifecycle-apply",
                    id: plan.id,
                  });
                  if (result) setPlan(null);
                }}
              >
                {plan.action === "download"
                  ? "Download only…"
                  : "Approve operation…"}
              </ActionButton>
            </div>
          </Modal>
        )}
        {snapshot && (
          <Modal
            title={`Handoff to ${snapshot.provider}`}
            close={() => setSnapshot(null)}
          >
            <p>
              Review the exact context below. This is a new input to the
              destination provider, with its own native session and billing.
            </p>
            <HandoffOmissions snapshot={snapshot} />
            <pre className="snapshot">{snapshot.text}</pre>
            <p className="tiny muted">Snapshot SHA-256: {snapshot.hash}</p>
            <div className="modal-actions">
              <ActionButton
                onClick={() =>
                  void act({ type: "handoff-export", id: snapshot.id })
                }
              >
                Export Markdown…
              </ActionButton>
              {snapshot.provider === "codex" && (
                <ActionButton
                  className="primary"
                  onClick={() => {
                    setAttachedSnapshot(snapshot.id);
                    setSnapshot(null);
                  }}
                >
                  Attach to next Codex message
                </ActionButton>
              )}
            </div>
          </Modal>
        )}
        {configPlan && (
          <Modal
            title="Review configuration change"
            close={() => setConfigPlan(null)}
          >
            <code className="path">{configPlan.path}</code>
            <div className="config-diff">
              <section>
                <h3>Current</h3>
                <pre>{configPlan.before || "(empty)"}</pre>
              </section>
              <section>
                <h3>Proposed</h3>
                <pre>{configPlan.after || "(empty)"}</pre>
              </section>
            </div>
            <div className="modal-actions">
              <ActionButton onClick={() => setConfigPlan(null)}>
                Cancel
              </ActionButton>
              <ActionButton
                className="primary"

                onClick={async () => {
                  try {
                    const result = await act({
                      type: "configuration-apply",
                      id: configPlan.id,
                    });
                    if (result?.applied) {
                      setNotice(
                        "Reviewed configuration written. Native reload remains unverified.",
                      );
                      setConfigPlan(null);
                      setConfiguration(null);
                    }
                  } catch (e: any) {
                    setNotice(e.message);
                  }
                }}
              >
                Apply reviewed file…
              </ActionButton>
            </div>
          </Modal>
        )}
        {detail && (
          <Modal title={detail.title} close={() => setDetail(null)}>
            <pre className="snapshot">{detail.text}</pre>
          </Modal>
        )}
        {palette && (
          <CommandPalette
            projects={state.projects}
            threads={threadIndex}
            actions={paletteActions}
            mac={mac}
            view={paletteView}
            setView={setPaletteView}
            openProject={openProject}
            openThread={openThread}
            close={() => setPalette(false)}
          />
        )}
      </div>
    </ActionContext.Provider>
  );
}
/** What an operation still waiting for its reply is doing, in plain words. */
const pendingLabels: Record<string, string> = {
  "agent-tool-add": "Adding the program",
  "agent-tool-copy-remove": "Removing the copy",
  "agent-tool-defaults-set": "Changing how tools open",
  "agent-tool-open": "Opening the tool",
  "agent-tool-prompt-dismiss": "Putting the prompt away",
  "agent-tool-resume": "Opening the session again",
  "agent-tool-set": "Changing how the tool starts",
  "agent-tool-reconcile": "Checking that the tool ended",
  "agent-tools-find": "Looking for agent tools",
  "agent-tools-usage": "Reading recorded usage",
  "agent-tools-limits": "Reading plan limits",
  "approval-decide": "Sending your answer",
  "agent-jobs-set": "Changing agent jobs",
  "auto-accept-set": "Changing auto-accept",
  "check-updates": "Checking for updates",
  "claude-structured-route-set": "Changing Claude Code's structured route",
  "claude-transcript-read-set": "Changing Claude Code transcript reading",
  "configuration-apply": "Writing the configuration",
  "configuration-preview": "Preparing the configuration preview",
  "configuration-read": "Reading the configuration",
  "conversation-add": "Creating the chat",
  discover: "Looking for providers",
  "handoff-export": "Exporting the handoff",
  "handoff-preview": "Preparing the handoff",
  "lifecycle-apply": "Starting the operation",
  "lifecycle-cancel": "Cancelling the operation",
  "lifecycle-preview": "Preparing the plan",
  "lifecycle-reconcile": "Reconciling the operation",
  "lifecycle-retry-preview": "Preparing the retry",
  "project-add": "Adding the folder",
  "project-move": "Moving the project",
  "project-relink": "Relinking the folder",
  "project-rename": "Renaming the project",
  "project-trust": "Trusting the folder",
  "run-interrupt": "Interrupting the turn",
  "run-reconcile": "Reconciling the run",
  "run-start": "Sending",
  "runtime-connect": "Connecting the runtime",
  "runtime-qualify": "Qualifying the runtime",
  "select-runtime": "Adding the runtime",
  "terminal-close": "Closing the terminal",
  "terminal-open": "Opening the terminal",
  "trust-installation": "Trusting the executable",
};
const pendingLabel = (type: string) => pendingLabels[type] ?? "Working";

createRoot(document.getElementById("root")!).render(<App />);
