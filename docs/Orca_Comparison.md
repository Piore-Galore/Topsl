# Orca comparison and adoption plan

**Recorded:** 22 December 2026.
**Status:** Analysis complete and the first batch [implemented](#batch-1), with stand-in providers only ([evidence](Implementation_Status.md#workbench-conveniences-from-the-orca-comparison--22-december-2026)). Everything under [Next](#next) and [Later](#later) is proposed work, not implemented behavior.
**Related documents:** [Topsl design](Topsl_Design.md), [implementation status](Implementation_Status.md), [session-first cleanup](UX_Cleanup_Plan.md), and [native Topsl sessions](Native_Sessions_Plan.md).

The owner asked for Orca's advantages to be added to Topsl and for Topsl's own disadvantages to be reduced. This document records what was compared, what was adopted, what was left out and why.

## How the comparison was made

- **Orca:** [stablyai/orca](https://github.com/stablyai/orca) at commit `159c329` (22 December 2026, release v1.4.318, MIT license). Its user documentation and selected source files were read. Orca was not installed or run, so statements about it describe its documentation and code, not observed behavior.
- **Topsl:** `fe4f9b9`. Each claimed gap that was a candidate for immediate work was checked a second time against Topsl's source, and the corrections are included here.
- The features below are written for Topsl's own architecture. What was taken from Orca's source is its knowledge of other agent tools: their names, arguments, settings files, hook events and records ([notice](../THIRD_PARTY_NOTICES.md#orca-agent-catalog)).

Six area comparisons produced 82 points: 32 suitable now, 25 for later, 7 rejected and 18 where Topsl is already stronger. Several of the 32 overlap. A separate audit of Topsl alone listed 18 weaknesses.

## The two products

Orca is a broad workspace for running many agents: more than 30 terminal agents, worktrees, an editor, a browser, mobile and remote access, chat bots and plugins. A company maintains it and ships daily, and several features rely on its hosted services.

Topsl is a local pilot for one owner. Its sessions, teams and loops run on two CLIs and its own harness, it can [open and follow other agent tools in a terminal](#other-agent-tools), and it concentrates on checked results: exact candidates, independent review, required checks and owner-approved writes. Matching Orca's breadth would give up what Topsl does better and could not be maintained. The aim is therefore to adopt the conveniences that make daily work faster, inside Topsl's existing boundaries.

## Where Topsl is already stronger

Keep these; new features must not weaken them.

| Area | Topsl | Orca |
| --- | --- | --- |
| Results | A result is an immutable, hashed candidate that is reviewed, checked and accepted | Review reads the live worktree, which can change under the reviewer |
| Completion | A review group and required checks stand between a worker's claim and acceptance | A worker reports its own success |
| Writing to the project | Exact files, confirmed natively, checked again just before writing | Agents write directly; discarding work is a Git operation |
| Unattended work | Loops have a recorded policy, limits and restart recovery | Bots default to full access, with several limits given only as instructions to the model |
| Privacy | Encrypted local storage and no telemetry | Usage telemetry is on by default, and several features use hosted relays |
| Accounts | Never reads Claude's sign-in token and never moves work to another account | Polls usage with the stored token and can switch accounts at a limit |
| MCP servers | Native tasks pin admitted tools by hash | New servers are enabled for every agent |
| Terminal | Programs cannot write the clipboard | Clipboard writes are allowed by default |

## Batch 1

Implemented on 22 December 2026. Of the 32 points judged suitable now, 19 were built, some in part; the [evidence and limits](Implementation_Status.md#workbench-conveniences-from-the-orca-comparison--22-december-2026) are in the status document.

| Orca advantage | What Topsl has now | How it differs from Orca |
| --- | --- | --- |
| Diff of the agent's work | **Results → Changes** opens each file's line diff, for goals and for a loop's accumulated changes | The diff is computed from the stored candidate, not from the live folder |
| Notes on a diff, sent as one batch | Notes on lines of a goal's diff; **Add notes to message** puts them in the message box | Topsl never sends them by itself. Notes last only while the window is open |
| Commit from the app | **Commit these files…** after a goal is applied | Only the applied files, after a native confirmation; the repository's hooks run and nothing is pushed |
| Readable transcript | Markdown in session and loop threads, with **Copy**, **Copy message** and **Quote** | Model text is never treated as HTML. No syntax colouring |
| Command palette | Search over sessions, projects and actions, with waiting sessions first | Covers Topsl's own actions only |
| Keyboard shortcuts | A fixed set, listed under **Settings → Keyboard** and with Command/Ctrl+/ | Not remappable yet |
| File mentions and drops | `@` offers the project's Git-tracked files; dropped files become paths | Paths only. Nothing is attached or uploaded, and pasted images are refused with a reason |
| Message box comforts | Grows with the text, recalls earlier messages, takes quotes | Queued follow-ups were not needed: Topsl sessions already queue work |
| Notifications and badge | A notification when a session waits on you or finishes, and a count on the Dock icon | Text is limited to the project name and a fixed label, such as "Accept" |
| Keep awake | Optional, while work is running | Off by default |
| Usage always visible | A usage chip in the sidebar that warns from 80% | Shows only what the CLI reported, and says "unknown" when that is old |
| Terminal find and links | Find, clickable web addresses, **Copy last 200 lines** | Every address is shown in full and confirmed before it opens |
| Crash log and diagnostics | A small local log and a report you read before saving | Nothing is sent |
| First-run guide | A seven-step checklist on Projects and New session | It runs nothing by itself |
| Troubleshooting guide | [Troubleshooting](Troubleshooting.md) | A document, not yet an in-app page |

## Other agent tools

Added later on 22 December 2026, at the owner's request. The first version of this document rejected support for other agent CLIs "by decision". That was too strong: the design is written around Codex and Claude Code, but no recorded decision ruled other tools out. The owner chose the first of two options:

1. **Terminal only (implemented).** Topsl opens the tool in a project terminal and follows it from outside. The same day the owner asked twice more to close the differences with Orca. The first time, prompts, copies and environment became choices. The second time, Topsl took over Orca's defaults, folder trust, starting prompts and status. On 23 December the owner had the first three remaining differences closed: the question before the first start, plan limits, and Windows.
2. **Full team member (not planned).** The tool would join sessions, teams and loops. Each tool would need its own permission, resume, usage and qualification work, so this would be done one tool at a time.

| | Orca | Topsl |
| --- | --- | --- |
| Tools | A fixed catalog, and any other CLI | The same catalog (44 besides Codex and Claude Code), and any program the owner adds |
| Finding them | By command name, on the path and in common install folders, without running them | The same |
| Permission prompts | Switched off by default for tools that have such a flag, with a setting for each tool | The same |
| Working beside other agents | Each task in its own Git worktree | The same by default, for a project in Git with a commit |
| Environment | From the login shell, with its API keys; on Windows from PowerShell | The same by default, for zsh, bash and PowerShell |
| Folder trust | An argument for some tools, an entry in the settings of others | The same: arguments for three tools, entries for seven |
| Starting with a prompt | As an argument, or pasted once the tool is ready | The same: 21 tools take it as an argument, the others get it pasted. A prompt that could not be handed over is shown, to copy |
| Status | From hooks in the tools' settings, and from the terminal | The same for 27 tools with a hook, also on Windows, and from the terminal for others that report there |
| Sessions | Reopens a tool's earlier session | The same, for the tools whose hook names the session |
| Usage | Reads some tools' local records, and asks several services for plan limits with the tool's stored sign-in | Reads the local records of OpenCode and Muse, and asks the same 12 services for plan limits |
| When plan limits are read | On its own, except Gemini's | When the owner asks, or every 15 minutes once the owner turns that on. Gemini's stay off, as in Orca |
| Before the first start | Starts | The same. The page says beside the button what opening the tool means |

**What still differs, and why.**

- **Plan limits start with the owner.** Topsl reads them on request, and repeats that only when the owner turns it on. Google forbids it for Gemini CLI, and the terms of the other services have not been checked.
- **Some sign-ins are not read.** Topsl has no field to paste a key or a cookie into, so MiniMax needs `MINIMAX_API_KEY` in the shell and works with its international service only. A ZCode key in the system's keychain, ZCode team plans, Mistral's browser sign-in, OpenCode's console sign-in and cookies, Kimi with a server of its own, and Cursor's encrypted app storage are not covered.
- **Windows has not been tried.** The hooks, PowerShell and the search path were written from Orca's source and checked as text on macOS. Orca can also start tools in Git Bash or WSL; Topsl cannot.
- **Single tools.** DeepSeek Harness gets the hook only if each of its profiles already has the package that runs it. Kiro gets it as a separate hook file, which needs kiro-cli 2.27; Topsl does not edit the owner's agent files. ZCode's and Muse's hooks are left alone where adding Topsl's would start or replace the owner's own. OpenCode versions with the older plugin interface report through the terminal only.

The [design](Topsl_Design.md#514-other-agent-tools-in-a-project-terminal) has the rules. The status document has the evidence and limits of the [first version](Implementation_Status.md#other-agent-tools-in-a-terminal--22-december-2026), the [choices and copies](Implementation_Status.md#other-agent-tools-choices-and-copies--22-december-2026) the [defaults, prompts and status](Implementation_Status.md#other-agent-tools-defaults-prompts-and-status--22-december-2026), and the [removed question, plan limits and Windows](Implementation_Status.md#other-agent-tools-no-question-plan-limits-and-windows--23-december-2026).

## What Orca's interface runs on

The owner asked for Orca's interface technology, to use it if it is better. Read from its `package.json` at the same commit:

| Part | Orca | Topsl |
| --- | --- | --- |
| Desktop shell | Electron 45.6 | Electron 44.4 |
| Interface | React 19.3, TypeScript 7, Vite 8.4 | React 19.3, TypeScript 7, Vite 8.3 |
| Styling | Tailwind CSS 4, Radix UI | Its own style sheets and components |
| Terminal | node-pty 1.1, xterm.js 6.1 beta, drawn by the graphics card | node-pty 1.1, xterm.js 6.0, drawn by the graphics card since this change |
| Editor and notes | Monaco, Tiptap | None ([not adopted](#not-adopted)) |
| Usage telemetry | PostHog | None |

**Conclusion: there is no better platform to move to.** Both run on the same foundation. Tailwind and Radix are other ways to write the same interface; changing to them would rewrite every screen and show the owner nothing new.

**Adopted: drawing terminals with the graphics card.** In a [measurement](Implementation_Status.md#terminals-drawn-by-the-graphics-card--22-december-2026) it took about a sixth of the processor time for a full-screen redraw. Topsl uses the released add-on instead of Orca's beta, and falls back to the earlier drawing without a real graphics card.

**Adopted: tabs and split panes.** On 23 December 2026 the owner asked for Orca's tabs and splits for terminals and diffs. **Provider tools** now has both ([design](Topsl_Design.md#207-native-terminal-experience), [evidence](Implementation_Status.md#tabs-and-split-panes--23-december-2026)). The model is the same, a tree of splits whose panes hold tabs, and the code was written for Topsl. What differs from Orca:

- Topsl's sessions keep their own pages and do not open in tabs. Neither do files, because there is no editor.
- A running terminal's tab cannot be closed by itself; **Close session** ends the program.
- Terminals do not come back after a restart, because Topsl ends them and stores none of their output.
- A tab cannot move to another window.

## Next

The most valuable remaining points that fit Topsl. Each needs a design decision first.

| Feature | Why it is worth doing | What must be decided |
| --- | --- | --- |
| Scheduled sessions | Start a prompt hourly, daily or weekly, with a run history | Topsl has no background mode, so a schedule runs only while it is open and unlocked. Missed runs need one bounded catch-up. Code results still wait for acceptance. |
| Control CLI | Let scripts and agents start, message, read and wait on sessions | The current context grant promises that it cannot start runs. Control needs a separate, visible grant, and messages need a recorded origin. |
| Resume and continue across surfaces | Reopen a past CLI session, or move between chat and terminal | Two writers must never share one native session. |
| Per-project environment variables | Projects often need them to build and test | Values may be secrets, and billing variables must stay blocked. |
| Backup and restore of the vault | A lost or damaged profile loses all history | Where the copy lives and how its key is protected. |
| Update notice for Topsl itself | Owners cannot tell that a newer release exists | It is a network request, so it needs the owner's consent. |

Smaller points that also fit and were not built: text size and density settings, an inbox of recent activity across projects, usage history with estimated cost, adding an MCP server by pasting its configuration, attention labels for provider terminals, and browsing the CLIs' own session stores. The last one conflicts with the [30 October 2026 decision](UX_Cleanup_Plan.md) to import only files the owner chooses, so it needs that decision to be reopened.

## Later

- **Push, pull requests, checks and review comments.** Useful after committing works. Use an already signed-in `gh`, keep no token, and confirm each publication.
- **Dependencies and ignored files in private copies.** Agents cannot run tests without a slow install. Linking the host's folders would break frozen inputs and could expose secrets.
- **A file explorer.** Useful, but less urgent now that changed files have a [tab](#what-orcas-interface-runs-on).
- **Issue lists from GitHub, Linear or Jira.** Each needs an account connection and ongoing maintenance.
- **Work that continues with the window closed.** Needs a tray presence and an approval path that is visible without the window.
- **SSH, WSL and remote hosts.** The design allows paired hosts, but each needs its own isolation and acceptance tests.
- **Several accounts per provider.** Only with an explicit choice for each session; never automatic rotation.
- **Dictation, image diffs, forking a conversation and per-project memory files.**

## Not adopted

| Feature | Reason |
| --- | --- |
| Other agent CLIs as members of sessions, teams and loops | Each needs its own permissions, resume, usage and transcript handling. They [open in a terminal](#other-agent-tools) instead. |
| Mobile app and push notifications | Needs store accounts and a hosted relay that keeps notification records. |
| Slack, GitHub, Linear and webhook bots | Requests pass through a hosted service, and other people would act with the owner's access. |
| Built-in browser, design mode, computer use and emulators | Hosting web pages or operating-system input beside agents widens the attack surface of a sandboxed renderer. |
| Full code editor with autosave | Direct writes conflict with owner-approved changes and one writer per workspace. |
| Plugin system | No community or catalog to justify the security surface. |
| Automatic account switching and token-based usage polling | Conflicts with Topsl's credential boundary and provider terms. |
| Repository scripts that run when a workspace is created | A cloned or agent-edited repository could run code without review. |
| Enter to send | Topsl sends with Command/Ctrl+Enter so that a long message never starts billable work by accident. |

## Topsl weaknesses found

The audit of Topsl on its own listed 18 weaknesses. "Fixed" and "Reduced" mean implemented and tested with stand-ins, not accepted on every platform.

| Weakness | Result on 22 December 2026 |
| --- | --- |
| Many gated steps before the first useful result | **Reduced.** The checklist names the next step and offers its button. The steps remain, including a qualification that uses some of the plan |
| New session accepted a message that nothing could answer | **Fixed.** Start session is unavailable, with the reason and a way forward; typing still works |
| No sign outside the window that a session waits on you | **Fixed**, subject to the operating system's permission |
| The command palette was a fixed list of buttons | **Fixed** |
| Almost no keyboard shortcuts | **Reduced.** Fixed shortcuts exist; they cannot be changed, and the application menu is unchanged |
| Replies shown as plain text | **Reduced.** Sessions and loops are formatted. The provider history view still uses plain fixed-height rows |
| One lock screen for creating and unlocking, so a mistyped passphrase could become a new vault's key | **Fixed.** Creating asks twice, and unlocking can never create |
| Approval requests were easy to miss by keyboard or screen reader | **Reduced.** They are announced and take focus when that interrupts nothing. The second, native confirmation stays by design |
| Overlapping names and unexplained pages | **Reduced.** "Native tasks" is now "Topsl agent tasks", each page states its purpose, and the README has a glossary |
| Session options hidden behind an unlabelled button | **Fixed.** The button is labelled Options |
| Dialogs without a visible starting focus; status lines pushing pages down | **Fixed** |
| README had no quick start | **Fixed.** The reference text below it is still long |
| Status document was a dated log with no summary | **Fixed.** It opens with the current state |
| Copy buttons on Advanced workflows never worked | **Fixed.** Found while testing: the window refuses the standard clipboard call. Not one of the 18 |
| A finished Topsl agent task could stay missing from its page | **Fixed.** Found while testing, and present before this change: the page dropped its own refresh while a slower one was running. Not one of the 18 |
| The terminal was drawn larger than its box, cutting off its right edge and covering the hint below it | **Fixed.** Found while testing, and present before this change. Not one of the 18 |
| Unsigned builds and no update notice | Open. Signing needs a paid certificate; the notice is under [Next](#next) |
| No backup or restore of the vault | Open, under [Next](#next) |
| Command sandbox on macOS only | Open. It needs work and tests on Windows and Linux |
| Five overlapping work surfaces per project | Open. Merging them is a design change, not a fix |
| Two very large source modules (window root and service) | Open. A refactor with no visible effect, better done separately |
