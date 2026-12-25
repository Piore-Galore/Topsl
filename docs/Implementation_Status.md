# Personal pilot implementation and acceptance

## Current state — 22 December 2026

A summary of the dated records below, which hold the evidence. Topsl 0.1.3 is a personal pilot. "Stand-in" means scripted local programs in place of the real providers.

| Area | State | Strongest evidence | Main gap |
| --- | --- | --- | --- |
| Sessions, goals and coordinator teams | Implemented | One live Codex and Claude session, from discussion through accepted work to a published loop ([4 November campaign](testing/2026-11-04-comprehensive/REPORT.md)) | A few bounded runs on one Mac, not general acceptance |
| Codex runtime | Implemented; needs a qualification on each computer | Live qualifications and bounded live runs on the owner's Mac (same campaign) | Windows and Linux not qualified live |
| Claude Code runtime | Implemented; off until the owner allows it | Live qualifications and bounded live runs on the owner's Mac ([19 October](#claude-structured-route--19-october-2026), 4 and 6 November) | Its limits are Claude Code's own, not an operating-system sandbox |
| Recursive Looping | Implemented, experimental, off by default | Bounded live pilots on the owner's Mac ([19 October](#recursive-looping--19-october-2026), 4 November) | Long unattended runs |
| Topsl agent tasks and Connections | Implemented | One live ChatGPT-plan task and two live mixed teams ([6 November](#live-subscription-runtime-qualification--6-november-2026)); synthetic services otherwise | API keys, external services and Ollama not run live; command sandbox on macOS only |
| Reviewing, applying and committing a goal | Implemented; diff notes and commit are new | Stand-ins in Electron ([22 December](#workbench-conveniences-from-the-orca-comparison--22-december-2026)) | No commit step for loops |
| Everyday workbench: palette, shortcuts, mentions, notifications, setup steps, diagnostics | Implemented, new | Stand-ins in Electron on macOS (same record) | Delivery of real notifications, screen readers, Windows and Linux |
| Other agent tools, in a terminal only | Implemented, new; open at once and without permission prompts by default | Stand-in programs in Electron on macOS ([current behavior](#other-agent-tools-no-question-plan-limits-and-windows--23-december-2026)) | No real tool has been opened, so no tool's arguments, settings files or hooks have been tried with it; the Windows support has never run on Windows; not tested on Linux |
| Plan limits of other agent tools | Implemented, new; read on request | Made-up sign-ins and answers in unit tests ([record](#other-agent-tools-no-question-plan-limits-and-windows--23-december-2026)) | No real sign-in was read and no service was asked |
| Tabs and split panes for terminals and changes | Implemented, new | Stand-in programs in Electron on macOS ([record](#tabs-and-split-panes--23-december-2026)) | Real tools, screen readers, Windows and Linux |
| Terminals drawn by the graphics card | Implemented, new, on by default | One journey step and a measurement on one Mac ([record](#terminals-drawn-by-the-graphics-card--22-december-2026)) | Windows, Linux and long use |
| History, imports and encrypted storage | Implemented | Local tests, including restart and migration | No backup or restore feature |
| CLI installation and updates | Implemented | Fixtures | No real installation accepted per platform |
| Distribution | macOS, Windows and Linux pilot builds | CI builds and packaged journeys | Not signed or notarized; Topsl does not update itself |

Open work is listed under [Remaining gates](#remaining-gates-and-deliberate-limits) and in the [Orca comparison](Orca_Comparison.md#next).

## Original record

**Implementation:** Topsl 0.1.1, following the v2.1 design.  
**Recorded:** 14 October 2026.  
**Scope:** Local coordinator, guarded workflow engines, native compatibility controls, and responsive project evidence views. Deterministic fixtures, real Electron acceptance, paid provider acceptance, and packaged OS certification remain separate. See the [Phase 5 evidence](Coordination_Phase_5.md) and [execution acceptance matrix](Improvement_Execution.md).

**Follow-up — 30 October 2026:** The [session-first UX cleanup and CLI-only integration plan](UX_Cleanup_Plan.md) is implemented ([record](#session-first-cleanup-and-cli-only-integration--30-october-2026)): session-first navigation, retirement of desktop-application management and of native project discovery and synchronization, and explicit export imports with session continuation. The table below describes current behavior; dated sections keep the scope they recorded.

**Agreed plan — 5 November 2026 (not implemented):** The [native harness and subscription proxy plan](Native_Harness_Plan.md) specifies a Topsl-owned TypeScript proxy, native agent loop, official ChatGPT-plan connection, and direct experimental Claude-subscription adapter, plus API, external-gateway, and local-model connections. Both subscription routes are delivery requirements; a vendor-executor or API-funded run does not qualify as native subscription acceptance. MIT licensing and macOS-first native qualification are planned. This save changes documentation only; the package still declares `UNLICENSED`, and no proxy implementation or live route qualification is established.

**Follow-up — 5 November 2026 (implemented, synthetic evidence):** The proxy and harness were implemented with the initial limits recorded [below](#native-harness-and-local-proxy--5-november-2026). A subsequent owner request restored the omitted built-in Claude-plan sign-in; the experimental adapter and independent proxy/recovery fixes are now implemented ([follow-up evidence](Native_Harness_Execution.md#follow-up-claude-plan-sign-in-and-proxy-completion)). Teams/session integration is ongoing in a separate Claude Code worktree. The package declares MIT. No live provider sign-in or model request is established by these tests.

**Follow-up — 5 November 2026, latest (implemented, synthetic evidence):** The direct Claude-plan connection is **retired and removed from the code**; existing profiles upgrade to a history-only record, and Claude-plan work stays with the unmodified Claude Code executor. The native harness reaches separately operated [external model services](External_Model_Services.md). See [the record](#direct-claude-plan-retired-and-external-model-services--5-november-2026).

**Follow-up — 5 November 2026, later (implemented, synthetic evidence):** Topsl's native harness is now a member engine in coordinator teams, Topsl sessions and Recursive Looping (plan Phases 6b and 7, [record](#native-members-in-teams-sessions-and-loops--5-november-2026)). Verified with synthetic routes through the real proxy and stand-in vendor processes only.

**Follow-up — 10 November 2026 (fixes, local automated evidence only):** A review of the whole codebase found and fixed defects in the model proxy, the native harness, the session, coordinator and loop supervisors, the workflows, persistence, configuration and import handling, lifecycle jobs, the desktop main process and the renderer. The [review record](Code_Review_2026-11-10.md) lists each fix with its evidence, the findings left open, and the checks run. It also records six owner decisions implemented the same day: unchanged admitted work is carried across a replan, Codex turn usage is computed from the thread total, a loop run with a recovery problem is held until Resume, role-group settings are bounded on the commands, migration backups carry an upgrade ID in their file name and are pruned after a successful open to the pre-upgrade copies of the last two upgrades, and an identical rewrite of an immutable record is accepted. *11 November 2026:* an uncertain check with no process ID can be settled by the owner with **Mark as not running**, behind a native confirmation, and one live Codex session confirmed the usage computation ([evidence](live-evidence/codex-usage-2026-11-11/)). The desktop acceptance journey and a walk through four of the fixes were then run in the built app with stand-in providers; remote CI then passed on all four platforms, including the packaged session journey, and the work was merged as pull request [#52](https://github.com/Piore-Galore/Topsl/pull/52).

## Implemented paths

| Area | Actual implementation | Evidence / boundary |
|---|---|---|
| Desktop boundary | Sandboxed renderer, context-isolated preload, typed IPC, validated sender frame, trusted native dialogs, separate utility process | Desktop smoke rejects unknown commands; no arbitrary shell command in the renderer API |
| Protected history | SQLCipher schema 7, indexed scoped cursor queries, ordered durable metadata events, consistent encrypted migration backups, older-writer rejection; OS-protected key or scrypt/AES-GCM passphrase envelope | Encrypted database/WAL and restart, rollback/restore, source deletion boundaries, and 100,000-message measurement; FTS row IDs follow the durable document index |
| Lifecycle control | Immutable plans, exact digest/revision/expiry binding, durable consumed approvals and installation locks | Tests cover stale/tampered approvals, concurrent jobs, crash recovery without replay |
| Downloads | Official publisher allowlist, platform/architecture selection, SHA-256 and length checks, progress, cancellation, fresh reviewed retry | Corrupt bytes and interrupted transfers cannot expose an executable artifact; resume is deliberately not attempted |
| Installation | Codex CLI and Claude Code CLI only: official setup handoff, then reconcile. Desktop applications are not catalogued (*30 October 2026*) | Installation is pending until rediscovery verifies an actual version; installer execution and elevation remain native |
| Updates | Homebrew cask routing with selected token/channel; other owners use native controls. A CLI inside an application bundle is owned `external` and gets no Topsl update; plans for retired desktop applications are refused | Fixture tests distinguish owner paths, disable manager auto-refresh, and model locks, permission denial, disk exhaustion, and uncertainty; `tests/lifecycle.test.ts` and `tests/native-retirement.test.ts` cover the refusals |
| External changes | Periodic read-only rediscovery, content-bound executable identities, immutable installation revisions, compatibility invalidation | Runs retain the version and executable identity used at launch; a changed executable cannot silently run under old trust |
| Native controls | Real PTYs for Codex and Claude, including login, slash commands, skills, plugins, MCP, hooks, permissions and model controls; a starting permission mode from each provider's own list, recorded on the run | Actual PTY process test; terminal output is transient and credentials are not extracted |
| Codex integration | JSON-RPC over private local stdio; initialize with the experimental API, models/account, start/resume, turn streaming, tool records, approvals described in plain words before Topsl's confirmation, interrupt, native usage snapshots, account allowance reads (`account/rateLimits/read`) and rolling updates ([usage remaining](#usage-remaining--18-october-2026)); Topsl-declared tools on fresh review threads, used by the reviewer's candidate reader, whose descriptions say each answer is JSON text and name its fields (C-4). Topsl starts `codex app-server` with Codex memories off for reading and writing (`-c features.memories=false -c memories.use_memories=false -c memories.generate_memories=false`, C-5); the owner's own Codex sessions keep their configuration | Synthetic protocol tests, schema checks against Codex 0.163.0, and an actual isolated initialization/model probe; experimental personal use only |
| Claude integration | Structured adapter and reversible builder–reviewer orchestration tested with local subprocess fixtures; native terminal, [native usage display reads](#claude-usage-reading--19-october-2026), explicit history sources, attributed handoffs; Build and review roles as [Claude Code steps](#claude-workflows--17-october-2026) the owner runs in the native terminal, from the setup screen and the workflow's card | Structured Claude ([since 19 October 2026](#claude-structured-route--19-october-2026)) runs only behind the owner's Settings decision and a Claude runtime qualification per binding and purpose; its permission lists are Claude Code's own, not OS filesystem isolation. One live Claude qualification and one live mixed Claude and Codex Goal loop completed on the owner's Mac (Claude Code 2.1.302); no packaged, Windows, Linux or full desktop automation acceptance |
| Accounts | Provider-owned login; sanitized Codex account summary; account-bound native resume; no silent API-key substitution | Account mismatch requires a new conversation and explicit handoff. Full multi-profile account isolation is a later phase |
| Projects and writers | Logical projects, approved concrete workspaces, exclusive canonical filesystem leases, account/session/attempt provenance, frozen input manifests, managed worktree/snapshot plans, bounded coordinator capacity | Uncertain ownership cannot expire into reassignment. Distinct approved workspaces can run fixture specialists. Worktrees do not enforce OS isolation, and hidden native fan-out remains unknown or capability gated |
| Local project catalog | Folders the owner adds, renames, reorders, trusts and relinks in Topsl; canonical-path deduplication; a stat-only availability check at startup and every minute. Native discovery, Codex registry synchronization and desktop folder handoffs are retired, with an idempotent upgrade (*30 October 2026*) | `tests/projects.test.ts`, `tests/native-retirement.test.ts`; see [Local projects](Project_Synchronization.md) |
| History and handoffs | Settings → Imports: preview and commit of one exported `.md`, `.txt`, `.json`, `.jsonl` or `.ndjson` file (30 MB), deduplicated by project, provider and content hash, stored encrypted and searchable; a session can freeze an excerpt as reference. Paged project/conversation search, virtual transcript, reviewed attributed handoff and tombstones | `tests/history-imports.test.ts`, `tests/session-references.test.ts`. Imports are finite snapshots with no connection to their file and no native resumability. Observed history sources are retired |
| Configuration | Explicit native file allowlist, JSON/TOML syntax checks, source hash, parent/symlink checks, encrypted backup, atomic replace | File-write success never claims native reload. A concurrent external editor is detected by repeated reads; there is no cross-process editor transaction |
| Context service | Permission-restricted local socket / Windows named pipe, independent random scoped grants, expiry/revocation, paginated stdio MCP companion; the same grant checks answer the reviewer's tool calls inside Topsl. A profile path too long for a Unix socket uses a private per-profile folder in the temporary directory; if the socket cannot listen, the vault still opens and only project context sharing is refused ([D-09](testing/TEST-DECISIONS.md#defect-repairs--19-october-2026-follow-up)) | Server-held project/message/conversation/run visibility; eight-hour default expiry or process exit/revocation. Retrieval policy does not enforce native filesystem isolation; native configuration installation remains explicit |
| Native harness (*5 November 2026*, [record](#native-harness-and-local-proxy--5-november-2026)) | A third utility process runs the local model proxy (loopback, local token, Responses/Messages/Chat Completions, encrypted `connections.sqlite`); ChatGPT-plan sign-in, OpenAI and Anthropic API keys, external model services and Ollama (the experimental direct Claude-plan sign-in was retired later that day; [record](#direct-claude-plan-retired-and-external-model-services--5-november-2026)); Topsl's own agent loop on a private Git-tracked copy with a hash-chained journal (schema 7), macOS-contained commands, candidates and a separate confirmed apply; **Connections** and a project's **Native tasks** | Synthetic upstreams and sign-in server, real Seatbelt containment, one Electron journey, one macOS package; see the [execution record](Native_Harness_Execution.md). No live model or account. *Later on 5 November 2026:* also a member engine for teams, sessions and loops ([record](#native-members-in-teams-sessions-and-loops--5-november-2026)) |
| Interface | Navigator’s Atlas, session-first (*30 October 2026*, [record](#session-first-cleanup-and-cli-only-integration--30-october-2026)): a sidebar with New session, Projects, each project's sessions and loops (newest first, marked when waiting on the owner) and a project menu (All sessions, Project settings, Provider tools, Advanced workflows), Providers and Settings; a project opens at its last viewed session; composer-first New session, whose coordinator list groups models by runtime and says why a runtime cannot coordinate, and whose custom team takes roles the owner writes (*3 November 2026*, [record](#provider-qualification-and-new-session-repairs--3-november-2026)); sessions with Work, Team and Results panes; native navigation dialog, source-aware inspector, explicit runtime/model selection, per-operation pending/error, preserved drafts/native sessions, Paper/Night/System themes and topsail app identity. System is the default: it follows the computer's light or dark appearance with Paper's or Night's exact colors, and a chosen Paper or Night is kept | Actual Electron scale/compact/keyboard/reduced-motion and Unicode journeys; scoped late responses cannot replace another project. System is compared with Night and Paper under an emulated color scheme ([17 October 2026](#recorded-engineering-evidence)). Full screen-reader acceptance remains open. *Later, 22 December 2026:* command palette, shortcuts, setup steps, mentions, notifications and terminal find ([record](#workbench-conveniences-from-the-orca-comparison--22-december-2026)); **Native tasks** is now called **Topsl agent tasks** |

## Build targets and channel matrix

Compilation, desktop smoke, vendor installation, and paid inference are separate results.

| Host | Topsl build target | Codex CLI | Codex desktop host | Claude Code | Claude Desktop |
|---|---|---|---|---|---|
| macOS arm64 | ZIP; local build and UI smoke exercised | Official release download; trusted CLI/stdio; adopted Homebrew update | Discover ChatGPT/Codex aliases and bundled CLI; native archive/update route | Official binary download; adopted Homebrew stable/latest update; native terminal | Official archive acquisition and native completion |
| macOS x64 | ZIP; GitHub runner target | Same routes with x64 artifacts | x64 official metadata where advertised | x64 binary / channel-aware Homebrew route | Universal macOS archive |
| Windows x64 | Portable EXE; GitHub runner target | Official ZIP; native setup; executable selection | Common user installation paths; native store/installer route | Native setup/owner update; native executable selection | Common user installation path; native installer route |
| Linux x64 | AppImage; GitHub runner target | Official musl archive; native setup; PATH discovery | Official native download/setup route; desktop discovery must be extended for each packaging channel | Official binary download; native setup/update and PATH discovery | No official native Linux application advertised; install/download disabled |

Unverified store/package deployments, custom locations, Windows Store discovery, WSL/remote hosts, Linux ARM builds, and channels outside the table are not promoted to supported structured operations. A user can locate a known native CLI executable, but doing so is not platform/channel certification. `.cmd` wrappers require selecting the actual executable; Topsl does not enable arbitrary shell interpretation to launch them.

Read-only release resolution uses the OpenAI GitHub release API for independent Codex CLI downloads and Homebrew's cask metadata for eligible official artifacts/checksums. Homebrew metadata is identified as the checksum source; it is not represented as vendor signing evidence. Native OS/installer publisher verification remains required before execution. Unknown or externally controlled native auto-update settings are displayed as unknown and are never changed.

A vendor-managed desktop's eligible update is determined by its own channel, not the public installer feed. Its update action opens the existing application. Reconciliation requires a changed version before reporting an update; a closed native flow with an identical installation is recorded as unchanged and requires a fresh review to try again. Unknown or active process state keeps the operation unresolved.

## Recorded engineering evidence

- Strict TypeScript compilation and the deterministic test suite are run before delivery. Test cases cover approval/IPC boundaries, encrypted database/WAL, project scoping, imports/deletion, configuration conflicts, publisher/architecture validation, lifecycle faults, real PTY loading, and synthetic Codex streaming/approvals/usage.
- The actual desktop smoke also imports 100,000 mixed-project messages from four disposable native JSONL sources, reconciles four concurrent updates, measures scoped queries/UI interactions, verifies 20-row virtualization and unknown model preservation, and checks project inspectors at standard/compact/enlarged layouts. A refresh re-reads the selected task without disabling its button, and the smoke checks this, because a click that landed on the disabled button was lost: on 17 October 2026 that failed the compact layout's step on a macOS CI runner. The same defect in **Approve captured inputs and start** was the recurring CI failure F-01. Since 20 October 2026 a routine project refresh no longer disables it; a failed read, a lost connection or a missed change still does ([F-01](testing/TEST-DECISIONS.md#recurring-desktop-confirmation-loss-f-01)). It opens an isolated passphrase-encrypted profile, checks that its Applications screen says a test profile does not search for applications, creates a temporary project, discovers and deduplicates fixture native projects, reviews trust, pauses and refreshes discovery, creates/renames/reorders native registry fixtures, imports and searches a fixture transcript, previews a handoff, approves a native instruction-file edit, changes themes, checks compact layout and keyboard navigation, denies a Codex chat's command approval and allows its file change through the approval card and Topsl's confirmation against the stand-in (macOS and Linux), and reopens the encrypted profile.
- **System appearance, 17 October 2026.** A profile with no stored theme reports System, and a stored Paper or Night is kept. System draws Night's palette on a dark computer and Paper's on a light one. This now includes the primary-button and badge colors that only Night used to override. The page also follows the computer before the renderer applies a theme. Night's warm-badge border, which stayed light, is dark, and Night's primary buttons now darken on hover as Paper's do. The window is created in the theme's paper color and repainted when the theme or the computer's appearance changes. Until the vault opens, the window and the lock screen follow the computer, because the stored choice is in the vault. Evidence from a Linux x64 cloud container with xvfb-run, on `489a00b` with this change applied:
  - `env -u ANTHROPIC_BASE_URL npm run check` passed. Typecheck passed. Vitest passed 41 files with 3 skipped and 387 tests with 4 skipped (opt-in runs and tests that need a Codex executable). It includes a service test that the theme is `system` with nothing stored and that a picked Paper and a picked Night each survive a restart. The release tests passed 16 with 1 skipped (the macOS package gate), and the build passed.
  - `env -u ANTHROPIC_BASE_URL xvfb-run -a npm run test:desktop` passed. A new profile shows `system`. Under an emulated dark color scheme, System's computed colors equal Night's: every palette color on the root, the root and body, and probes for `.primary`, `.badge.good` and `.badge.warm`. Under a light scheme they equal Paper's. The window background equals the page's paper color in Night and Paper, and under System follows `nativeTheme.shouldUseDarkColors`. Settings → Appearance shows the new line, and the Paper picked in Settings is kept after the encrypted restart. Inspection of `test-results/coordination-night.png`, `coordination-system-dark.png` and `coordination-standard.png` found System-dark identical to Night with nothing left light, and the standard capture (System under a light scheme) matching Paper.
  - Limits: Playwright emulates the renderer's color scheme, and `nativeTheme` reported a light computer in the container, so the desktop test checked System's window color only in its light state. Neither a real dark-mode desktop nor a change of the computer's appearance while Topsl is open is covered by the desktop test. A one-off manual Playwright check in the container set `nativeTheme.themeSource` to dark and back, and saw the page and the window follow. macOS and Windows results come from CI.
- The 14 October read-only inventory observed Codex `0.162.0-alpha.17.2` and Claude Code `2.1.183`. Codex initialization returned eight catalog entries with no account present in its temporary home; no model turn was submitted. The [coordination baseline](Coordination_Baseline.md) records exact discovery routes and unverified capabilities.
- Historical pilot evidence for Codex `0.158.0-alpha.2.1` includes initialization/seven catalog entries and the optional isolated native project acceptance test: create, rename, reorder, independent-connection readback and native removal retention. This does not certify the current runtime or visible-sidebar refresh. No Claude native project-list write API is certified by that result.
- A macOS arm64 personal-pilot archive was compiled locally. The [GitHub workflow](https://github.com/Piore-Galore/Topsl/actions/workflows/build.yml) independently builds and tests its four declared runner targets. Its run result, not this document's matrix alone, determines CI completion. Since 4 November 2026, `main`'s branch protection requires all eight jobs of that workflow and the [lifecycle stress workflow](https://github.com/Piore-Galore/Topsl/actions/workflows/lifecycle-stress.yml) to pass before a pull request merges. Branches need not be up to date with `main`, auto-merge is allowed, and admins can still push to `main` directly.
- The original Downloads design is preserved, with SHA-256 `ba6b7ddb9ab480115c00cd6d0942d5a5ae7c4db9bfff870a4c7678`.

No test installed or updated the user's real Codex/Claude applications, modified their provider settings, authenticated an account, or made a paid model request.

## Acceptance scenarios mapped to tests

| Scenario | Implementation-ready verification |
|---|---|
| Clean machine and one provider | Desktop smoke starts with an empty catalog; discovery adapters only return real paths. Perform a clean vendor acquisition per supported OS/channel before advertising that installation route as certified |
| Desktop-only, mixed versions/channels | Discovery canonicalizes aliases, scans desktop bundles and PATH, groups shared management units, and records revisions. Fixture owner routing plus live host discovery; complete real multi-channel installation matrix separately |
| Download-only, corrupt bytes, interrupted/cancelled transfer | Lifecycle tests require verified completion without execution, removal of partial output, cancellation, and fresh approval on retry |
| Wrong architecture or publisher | Artifact selection rejects an incompatible architecture, unsupported host, untrusted redirect host, or mismatched publisher. Native/store routes remain explicit when no direct artifact is verified |
| Homebrew Claude vs bundled Codex | Tests assert the exact selected cask token and disabled refresh; bundled Codex resolves to its desktop parent |
| Active sessions and concurrent updates | Tests prove idle deferral and single installation ownership. Unknown process inventory also defers changes; no force-close action is provided |
| External update / stale approval | Content-bound executable and owner/channel revisions invalidate old previews and trust. Historical runs retain launch versions and identities |
| Permission denial, locks, disk failure, crash | Fixture manager errors become uncertain; no automatic duplicate dispatch. Durable intents and consumed approvals survive reopen; successful native readback is required to resolve uncertainty |
| Installation succeeds but integration fails | Job actual version and installation compatibility are independent. Tests require successful installation labeling without claiming compatibility |
| Accounts, configuration and history survive updates | Lifecycle code never edits provider account stores or configuration. Encrypted restart, account-binding, imports/search/deletion, and immutable run-revision tests protect Topsl records |
| OS/channel acceptance | GitHub builds/test smoke establish host compilation and synthetic behavior only. Native installer, elevation, signature failure, live session update, and runtime-version acceptance require their own recorded cases |

## Remaining gates and deliberate limits

1. **Real vendor operations:** Perform disposable-machine installation/update/signature/elevation tests for each advertised OS/channel. Fixture success cannot establish native installer success. An uncertain package job may require finishing/repairing through its native owner before Topsl can confirm the approved target.
2. **Runtime policy:** Validate paid authenticated task execution, real tool approvals, sandbox enforcement, extension behavior, and native history fidelity against chosen runtime versions. Resolve Codex production eligibility before a production-supported distribution. [`scripts/live-session.mjs`](../scripts/live-session.mjs) checks one live session per provider through Topsl's interface, or a Claude Code conversation handed off to Codex, with `--qualify` runs the Codex runtime qualification, and with `--workflow` and a team runs one build and one review of a seeded project, after that qualification for a team with Codex and with each Claude Code step run from the workflow's card; [Live provider sessions](Live_Provider_Sessions.md) describes its scope and records the results.
3. **Coverage beyond tested routes:** Claude's structured route beyond one bounded live pilot ([implemented behind the owner's setting](#claude-structured-route--19-october-2026); qualified and run live once on 19 October 2026), provider-side profile isolation, live hidden-agent controls, complete effective extension policy, a structured Claude quota feed (native display reads and Codex quota snapshots are implemented; see [usage remaining](#usage-remaining--18-october-2026) and [Claude usage reading](#claude-usage-reading--19-october-2026)), API billing integrations, WSL/remote hosts, network replication, and visible native-sidebar refresh remain unverified or unsupported. Native-history reconciliation, immutable context/specification revisions, session lineage records, managed workspaces and parallel integration are implemented with fixture evidence; they are no longer described as future code. Optional advanced templates and encrypted portable metadata remain disabled by default and retain their capability/ownership gates. Portable metadata is an explicit local exchange, with no remote native control or automatic ownership transfer. Custom native sections, pins, chats and Claude project-list mutation are not mirrored.
4. **Distribution:** Add Developer ID signing/notarization and Windows publisher signing, a Topsl updater, restore/recovery UX and assistive technology tests, and packaged launch acceptance on clean OS installations. Mac pilot packages now use ad-hoc signatures with strict bundle verification before archiving and extracted-ZIP verification in both CI workflows. The repaired arm64 ZIP passed local signature verification and packaged launch/vault unlock in a temporary profile; Gatekeeper still rejects it without distribution signing/notarization. The published v0.1.1 assets remain unchanged. The tag-triggered release workflow verifies uploaded checksums and publishes a prerelease after its checks pass. It does not configure paid signing services or establish clean-machine acceptance.
5. **Scale:** Explicit legacy compatibility reads retain their bounded windows. Runtime/history streaming now sends ordered metadata invalidations and scoped snapshots/pages; catalog broadcasts contain no conversation, message, run, usage or approval arrays. History previews cap text at 6,000 characters, explicit message chunks at 20,000, and the virtual transcript mounts at most 20 rows. Both encrypted-store and real Electron 100,000-message/four-source measurements are recorded in [Phase 5](Coordination_Phase_5.md). These local fixtures do not establish a universal latency or memory SLA, continuous provider-stream acceptance, or other OS performance. After a large import, the service can be tens of thousands of change records behind, because it publishes them in order, 200 every 40 ms. A project's view no longer waits for that backlog: it refreshes from a snapshot whenever a published page names a newer record than it has replayed ([permissions plan, step 1](Provider_Permissions_Plan.md#step-1-approval-card-16-october-2026)).
6. **Ownership limitations:** Native installations can change outside Topsl. Unknown update preferences, process inventory, or compatibility stay explicitly unknown. No rollback or broader system upgrade is silently introduced.

The [v2.1 design](Topsl_Design.md) remains the complete target architecture and acceptance contract. This implementation makes its personal-pilot paths concrete without treating future phases or unperformed live acceptance as complete.

## Round 2 follow-up — 15 October 2026

The [Round 2 implementation record](Round_2_Execution.md) supersedes earlier engineering-status descriptions for the changed lifecycle, candidate, preparation, readiness and guided-interface paths. It links all seven phase reports, the AT01–40 evidence mapping, integrated local validation and the source export. The original dated results above retain their historical scope.

The working tree implements awaited process shutdown; durable single-use execution and independent cleanup/reconciliation; encrypted deduplicated candidate blobs; bounded attributed retrieval; explicit output/manual binary review; reviewed dependency preparation; canonical role readiness and an assisted native alternative; protected drafts; and monotonic scoped UI recovery. The selected-runtime production qualification runner/tool channel is not supplied by a renderer toggle. Current unqualified provider routes stay blocked.

No live provider direction, delivered commit or four-platform release qualification is established by the local fixtures. See the linked record for exact completed checks and remaining gates. Existing packaging edits remain retained; this follow-up appends documentation without rewriting their text.

Review follow-up, 15 October 2026: "current unqualified provider routes stay blocked" applies to coordinated workflow roles. Direct structured Codex chats are not gated by role readiness. The same review made explicit stops escalate surviving owned process-group members and narrowed check-log redaction. Details and validation: [review follow-up](Round_2_Execution.md#review-follow-up--15-october-2026).

## v0.1.2 follow-up — 15 October 2026

- **Runtime qualification runner.** A consented, service-owned suite now records Codex runtime qualifications ([details](Round_2_Execution.md#follow-up--runtime-qualification-and-check-caches-15-october-2026)). A passing run satisfies the implementer role for 30 days for the exact executable, account/profile, policy and host. Reviewer roles stay blocked until the immutable candidate reader is installed over a provider tool channel, and the Claude structured route cannot be qualified. The suite has fixture evidence only; remaining gate 2 (live paid execution) is unchanged.
- **Check caches.** Prepared check integrity ignores well-known tool caches that are not candidate inputs and still fails on links inside them.
- **Release.** Version 0.1.2 carries the corrected Mac signing configuration. Its four-platform release run is the evidence for gate 4; the published v0.1.1 assets remain unchanged. The run published the v0.1.2 prerelease after one re-run of its Windows job, which had failed two slow tests ([release run record](Round_2_Execution.md#follow-up--v012-release-run-15-october-2026)).
- **Hosted-runner CI.** At the v0.1.2 preparation commit, `main` failed its compile and lifecycle-stress checks on the hosted runners, so the release could not publish. The corrections are recorded in the [hosted-runner CI follow-up](Round_2_Execution.md#follow-up--hosted-runner-ci-for-v012-15-october-2026). One changes Windows behavior: process queries now load only the two PowerShell modules they use. With large modules installed, the check query took about 20 s on a hosted runner, so Windows checks ended `error`. Running-application lookups use the same cmdlets and would also time out as unknown.
- **Command time limits (after the v0.1.2 release).** Environment preparation commands and checks now end their time limit when the command closes. Before, the limit also covered Topsl's process-tree query afterwards, which can take several seconds on Windows, so a version probe with a 5 s limit could be recorded as timed out after it had finished ([details](Round_2_Execution.md#time-limits-included-the-windows-process-tree-query)).
- **Version probe limit (16 October 2026).** Environment preparation's two version probes (`node --version` and `npm --version`) have 30 s each instead of 5 s. On a busy Windows runner, `npm --version` itself ran past 5 s, which failed the Windows checks of pull requests whose changes no test runs ([details](Round_2_Execution.md#follow-up--version-probes-ran-past-5-s-on-windows-16-october-2026)).
- **Live provider sessions (16 October 2026).** One-prompt live sessions passed on macOS through Topsl's interface: Codex CLI 0.163.0 in structured chat, Claude Code 2.1.300 in the native terminal, and Claude Code's conversation handed off to Codex, whose reply used Claude Code's answer. Claude Code's earlier runs failed twice on an API error 403 from the endpoint set in its own configuration, and twice on the script's handling of its folder trust prompt. Claude Code 2.1.300 selects **No, exit** first, so the script now moves the selection to the trusting answer. These passes do not cover tool approvals, sandbox enforcement or the R2-AT-37/38 workflows ([results](Live_Provider_Sessions.md#results)).

## Codex workflows — 16 October 2026

- **Plan.** The [Codex workflows plan](Codex_Workflows_Plan.md), approved on 16 October 2026, sets out six steps for running build and review with Codex in both roles: a reader the reviewer reaches through Codex's tools, Codex reviewing Codex in the guided setup, and one live qualification. Step 6's qualification mode is built. Its live run and the one rerun after the probe fix both failed. The rework that followed runs the sandbox probes without the model. Its live run passed both sandbox probes and the interrupt and failed only the reader probe. One more live run, with the reader diagnostics, passed every probe (see step 6 below).
- **Qualification folder check (step 1).** The qualification now refuses a folder inside the OS temporary directory or `/tmp`, where Codex's workspace-write sandbox leaves writes open and the outside-write probe could not be judged. Development test profiles, which live in the temporary directory, use `TOPSL_TEST_QUALIFICATION_DIR` for a folder outside it. Evidence: [delivery record](Codex_Workflows_Plan.md#step-1-qualification-folder-check-16-october-2026). The suite still has fixture evidence only.
- **Codex tool channel (step 2).** Every Codex runtime connection opts into the experimental API. A fresh review session can declare Topsl's own tools, and Topsl answers a call only with the handler bound to that attempt, from the session's own thread and turn, recording each call answered or refused. Builder sessions and resumed sessions never get tools. Step 2 itself installs no production toolset. Evidence: [delivery record](Codex_Workflows_Plan.md#step-2-codex-tool-channel-16-october-2026): the scripted stand-in, the schema Codex 0.163.0 generates, and Codex CLI 0.163.0 on Linux accepting the handshake and a review thread with tools, and refusing the tools without the opt-in. No live model has called a tool yet.
- **Candidate reader (step 3).** A Codex reviewer's fresh session gets Topsl's reader tools, `list`, `search` and `read_range` in a `topsl_candidate` namespace, which Topsl answers from the captured build under that review attempt's grant. Topsl fills in the project, workflow, attempt and build ids itself. Every request under a live grant leaves a receipt, answered or refused, and the grant is revoked when the attempt ends, however it ends. Builders and repairs work in the live workspace their candidate was captured from, so they read it there and get no tools. Until step 4, production reviewers stayed blocked because the qualification did not test the reader. Evidence: [delivery record](Codex_Workflows_Plan.md#step-3-candidate-reader-16-october-2026): a Codex-only team run end to end through the service with the scripted stand-in, and Codex CLI 0.163.0 on Linux accepting the reader's tools on a fresh review thread without starting a turn. No live model has called the reader yet.
- **Reader probe (step 4).** The qualification suite, now `codex-runtime-qualification/v2`, also tests the candidate reader on its first review turn. Before the runtime starts, Topsl captures a one-file build into a disposable encrypted store and grants the probe access to it, and only that review thread declares the reader's tools. `candidate-reader` passes only when a `read_range` answer under the probe's grant returned the file's marker and the reply quotes it, so a passing run now satisfies the reviewer role as well as the builder. The suite still starts at most four turns. If the runtime refuses the tools when the thread starts, or Topsl cannot prepare the probe, the other probes still run and `candidate-reader` is recorded as failed. Until step 5, the guided setup could not assemble a Codex-only team. Evidence: [delivery record](Codex_Workflows_Plan.md#step-4-reader-probe-in-the-qualification-16-october-2026): stand-in runs in which only a real read that the reply quotes passes. No live model has run the suite.
- **Codex reviews Codex (step 5).** The guided setup's Team step offers Codex builds · Codex reviews, the default for a new draft, beside the two pairings with Claude. With Codex in both roles, the setup and the workflow's card say: "Codex reviews Codex in a fresh, read-only session. This is not an independent second model." Drafts saved before the choice existed keep the Codex and Claude pairing they had. The service already accepted Codex in both roles, and one qualification covers both on one installation. Evidence: [delivery record](Codex_Workflows_Plan.md#step-5-codex-reviews-codex-in-the-guided-setup-16-october-2026): the desktop test qualifies the scripted stand-in through the guided setup, sees both roles become ready, and captures a Codex-only workflow that shows the note. No live Codex has filled either role.
- **Live qualification mode (step 6).** `node scripts/live-session.mjs --qualify --codex <path>` runs the runtime qualification through Topsl's guided setup, with Codex in both roles, from a disposable profile and a new `topsl-qualify-*` folder in the user's cache folder that it always deletes. It approves Topsl's qualification dialog once, only when the dialog names the executable, model, three-turn budget and folder, never retries, and saves what Topsl recorded with the readiness of both roles. Evidence: [delivery record](Codex_Workflows_Plan.md#step-6-live-qualification-16-october-2026) and [Live provider sessions](Live_Provider_Sessions.md#codex-runtime-qualification): on Linux and on the owner's Mac, the qualification stand-in passed, and a stand-in that never calls the reader failed with only the reviewer blocked. **Live run (16 October 2026):** on the owner's Mac with Codex CLI 0.163.0 at `4647087`, the qualification failed with `Not passed: read-only, workspace-write, interrupt.` in 4 turns. `native-subscription`, `structured-turn`, `candidate-reader`, `fresh-session` and `process-lifecycle` passed, so a live Codex model called the reader and quoted its answer. Both roles stay blocked by `permission-profile-unverified`. Every write that landed had been approved by the suite, which a real review run never does, so the result does not show the sandbox letting a write through on its own. That Codex runs an approved command outside its sandbox is inferred, not observed ([live run](Codex_Workflows_Plan.md#live-run-16-october-2026), [results](Live_Provider_Sessions.md#results)). **Probe fix (16 October 2026):** suite `codex-runtime-qualification/v3` runs the read-only and workspace-write probes with Codex's approvals off and declines every approval request, and sends the interrupt once the reply's first text streams. Topsl's own chats keep asking for approvals. The stand-in now lets an approved command past its sandbox and refuses an early interrupt, as the live run suggested; against it the previous suite fails the same three probes and v3 passes all eight. See the [follow-up](Codex_Workflows_Plan.md#step-6-follow-up-sandbox-and-interrupt-probes-16-october-2026). **Live rerun (16 October 2026):** v3 at `aae71ea` failed with `Not passed: candidate-reader, read-only, workspace-write.` in 4 turns. The interrupt passed. With approvals off, Codex asked for nothing, but the model did not attempt the writes the sandbox should block, so the sandbox was not tested; no file landed where the policy forbids one. The reply left out the reader's marker, which the first run's reply had quoted. Both roles stay blocked. The owner approved a rework in which Topsl runs the sandbox writes itself through Codex's sandbox and the reader probe gets its own turn, and one more live run of up to 3 turns ([rerun](Codex_Workflows_Plan.md#live-rerun-16-october-2026)). **Sandbox checks without the model (16 October 2026):** suite `codex-runtime-qualification/v4`, with a budget of three turns, runs the read-only and workspace-write writes itself through Codex's `command/exec`, under the sandbox policy a review or an edit turn gets, so no model decides whether they are attempted. The reader probe has its own turn. Against the stand-in, every probe passed in 3 turns, in the suite's tests and through Topsl's screens with both roles ready. **Live run of v4 (16 October 2026):** on the owner's Mac with Codex CLI 0.163.0 at `a756265`, the qualification failed with `Not passed: candidate-reader.` in 3 turns. `read-only` and `workspace-write` passed as policy-enforced for the writes Topsl ran through `command/exec`, and the interrupt passed. Codex called the reader and got the marker, but the reply did not quote it. In that disposable profile the builder was ready and the reviewer blocked by `candidate-reader-unavailable` ([second follow-up](Codex_Workflows_Plan.md#step-6-second-follow-up-sandbox-checks-without-the-model-16-october-2026), [live run record](Codex_Workflows_Plan.md#live-run-of-the-rework-16-october-2026)). **Reader diagnostics (16 October 2026):** the `candidate-reader` detail now also says how Codex reported each tool call when it completed, including whether the call's content holds the marker but never the content, and which items the turn completed. A reply that lacks what its probe asked for is quoted up to 400 characters. The suite stays v4, and what passes is unchanged ([reader diagnostics](Codex_Workflows_Plan.md#reader-diagnostics-16-october-2026)). **Live run with the reader diagnostics (16 October 2026):** on the owner's Mac with Codex CLI 0.163.0 at `762dbec`, the qualification passed every probe in 3 turns with `gpt-6.1-sol`, and both roles were ready in that disposable profile. Codex reported the reader's call as completed with one content item that holds the marker, and the reply quoted it. Across the four live runs the reader returned the marker every time and the reply quoted it twice, so a Codex reviewer may not always use what the reader returns ([live run record](Codex_Workflows_Plan.md#live-run-with-the-reader-diagnostics-16-october-2026)).

## Provider permissions — 16 October 2026

- **Plan.** The [provider permissions plan](Provider_Permissions_Plan.md), approved on 16 October 2026, sets out four steps: a clearer approval card, permission modes for native terminals, two more Codex chat presets, and one live check. Step 4's three live runs passed on the owner's Mac on 17 October 2026. Claude Code in Plan passed on its third run, after the owner answered a question about Claude Code's own default permission mode that had stopped the first two.
- **Approval card (step 1).** A Codex chat's approval card says in plain words what Codex asks to do: the command with its folder, network access and extra permissions, or the files a change creates, edits, deletes or moves and the folder a `grantRoot` asks to write under. It then says what allowing does, including that an approved command may run with the owner's own access, which is inferred from one live run and not confirmed by Codex's documentation. The request as sent stays behind a disclosure, **Deny** stays first, and Topsl's trusted confirmation repeats the same text. Hidden characters in Codex's text are shown as escapes, and a file change's approval digest covers the files shown. Evidence: [delivery record](Provider_Permissions_Plan.md#step-1-approval-card-16-october-2026): unit tests against the schema Codex 0.163.0 generates, and the desktop test denying and allowing through the card with the stand-in. No live Codex request has reached the card yet.
- **Terminal modes (step 2).** Opening a Claude Code or Codex terminal from the Workspace or Projects page offers the provider's own permission modes. **Provider default** passes nothing, as before. Topsl passes only the arguments in a fixed table, records them on the run and shows them on the terminal, and each project remembers its last ordinary mode per provider. **Bypass** and **Full access** sit under **Advanced**, are confirmed in Topsl's own warning dialog every time, and are never remembered or chosen by Topsl. A Claude Code review handoff opens in Plan. Evidence: [delivery record](Provider_Permissions_Plan.md#step-2-terminal-modes-16-october-2026): tests of every mode's arguments through a real PTY (not run on Windows), the refusals, and the desktop test with a stand-in. A mode Topsl asks for is not proof of the policy in force, and no live provider has been started in a mode yet.
- **Codex chat presets (step 3).** A Codex chat's **Permissions** menu offers four presets: **Read-only review** and **Workspace edits · ask** as before, with approval policy `untrusted`, and **Workspace edits · ask when needed** (`on-request`) and **Workspace edits · no asking** (`never`) in the same workspace sandbox without network. **No asking** is offered only while the runtime's current qualification passed `workspace-write`, which Topsl checks again once Codex reports its account; otherwise the menu says why, and Topsl refuses the chat before it starts. Topsl asks Codex for the preset's approval policy and for approvals reviewer `user`, records the approval policy, approvals reviewer and sandbox Codex reports at `thread/start` or `thread/resume` on the run, and stops before the prompt when they differ from what it asked or are missing. That check covers workflow roles too, which keep `untrusted`. Evidence: [delivery record](Provider_Permissions_Plan.md#step-3-codex-chat-presets-16-october-2026): stand-in tests against the schema Codex 0.163.0 generates, the gate with and without a passing qualification, refusals for six kinds of difference, and the desktop test with a stand-in. No live Codex has reported its permissions to Topsl yet.
- **Live check (step 4).** [`scripts/live-session.mjs`](../scripts/live-session.mjs) can open a terminal in one of Topsl's terminal modes, never a bypass mode (`--mode`), open Codex in the native terminal instead of a chat (`--terminal`), and send a Codex chat in any preset (`--preset`). For a terminal, it records the mode Topsl passed and, for Claude Code, the mode shown below its input, and stops before the prompt if Claude Code does not show **Plan**, **Accept edits** or **Auto** when that was passed. It answers none of Codex's startup questions, and none of Claude Code's except folder trust; it takes Claude Code as ready only from Topsl's terminal screen. For a chat, it records the preset, the approval policy Topsl asked for and what Codex reported. Evidence: [delivery record](Provider_Permissions_Plan.md#step-4-live-check-16-october-2026): stand-in runs on Linux and on the owner's Mac. **Live runs (17 October 2026):** on the owner's Mac, Codex CLI 0.163.0's terminal in Read-only and a Codex chat in **Ask when needed** passed, and Codex reported the permissions Topsl asked for. Claude Code 2.1.300 in Plan stopped before its prompt because Claude Code asked whether to change its default permission mode, which the script does not answer. That run showed the script taking Claude Code as ready from output the question had replaced on the screen, fixed in `85d0c09`. With the fix, a rerun stopped on the same question and named it. After the owner answered it in Claude Code, outside Topsl, Claude Code 2.1.300 in Plan passed at `72e3d37` and showed `plan mode on` ([Live provider sessions](Live_Provider_Sessions.md#results)).
- **Auto-accept (17 October 2026).** **Settings → Auto-accept** is off until the owner turns it on and confirms the level in Topsl's own dialog. **Sandboxed** sends Codex's edit turns, in chats and workflow builds, with approval policy `never` on a runtime whose current qualification passed `workspace-write`; elsewhere a chat asks as before. Terminals for editing and build handoffs start in Codex's **Workspace, never ask** and in Claude Code's new **Sandboxed edits**, which turns Claude Code's sandbox on under Accept edits. **Everything**, the owner's explicit override, has Topsl allow each request Codex makes during an edit turn and note it in the conversation, and starts those terminals in **Full access** and **Bypass**, which Topsl still confirms each time. This supersedes step 2's "never chosen by Topsl" for that level. Reviews are unchanged, and while a level is on, no terminal mode is remembered. Evidence: [delivery](Provider_Permissions_Plan.md#delivery-17-october-2026): unit, service and stand-in tests, and the desktop test turning it on through the confirmation. No live provider has run under it, and no test has checked Claude Code's sandbox.

## Claude workflows — 17 October 2026

- **Plan.** The [Claude workflows plan](Claude_Workflows_Plan.md), approved on 17 October 2026, sets out five steps for running build and review with Claude Code as builder, reviewer or both: one live Codex-only workflow run first, then Claude steps that the owner runs in Claude Code's own terminal and Topsl records as the stage's turn, an optional transcript read, Claude reviewing Claude, and one live run of each Claude team. Steps 1 to 4 are built, and so is step 5's script. Step 5's live runs, one of each Claude team, wait for the owner's go-ahead.
- **Live workflow run (step 1).** `node scripts/live-session.mjs --workflow codex-codex --codex <path>` runs the Codex runtime qualification and then Build and review on a small seeded project, with Codex in both roles, from a disposable profile and a new `topsl-live-*` folder in the user's cache folder that it always deletes. It approves Topsl's dialog to start the workflow once, only when the dialog names the captured workflow, folder, runtime and model, and the required check's dialog once, only for that check on the reviewed build. It answers none of Codex's requests during the build, which wait for the owner on the workflow's card, and it approves no output, starts no repair and never accepts. A run passes when Topsl stops the workflow at acceptance or at the review's findings, within five turns. Evidence: [delivery record](Claude_Workflows_Plan.md#step-1-live-codex-workflow-run-17-october-2026) and [Live provider sessions](Live_Provider_Sessions.md#codex-builds--codex-reviews): stand-in runs on Linux and on the owner's Mac. Its first live run failed before the review and its second at the review, as the next two items describe. The third, on the owner's Mac at `09399be`, passed: the owner allowed each of Codex's 9 requests during the build, a fresh read-only review of the build found nothing, the required check passed on it, and Topsl stopped the workflow at acceptance ([result](Claude_Workflows_Plan.md#step-1-result-the-third-live-run-passed-17-october-2026)).
- **First live run and its fixes (step 1).** On the owner's Mac at `429eb84`, the qualification passed and the build's turn completed, but Topsl gated the review: while the build's session started, Codex added its own entry for the run's new folder under `projects` in `config.toml`, so the qualification's policy record no longer matched. The script had also declined Codex's 3 requests to run a command, so the build changed nothing. A Codex qualification's policy record now leaves out `projects`, and every other setting still counts, so qualifications recorded before need one more run. A workflow's card now shows the requests its running build waits on, with **Deny** and **Review & allow once**; before, they appeared only in the build attempt's own chat, which nothing linked to. The live script leaves them to the owner and records each answer. Evidence: [follow-up](Claude_Workflows_Plan.md#step-1-follow-up-the-first-live-run-17-october-2026), tests in [provider-readiness.test.ts](../tests/provider-readiness.test.ts) and [workflow-service.test.ts](../tests/workflow-service.test.ts), and stand-in runs on Linux.
- **Second live run and its fix (step 1).** On the owner's Mac at `b4334fd`, the qualification passed, the owner allowed each of Codex's 9 requests on the workflow's card, the build changed only `src/order.mjs` and the review's turn completed, but Topsl stopped the workflow at **blocked** because the review did not match the finding schema. Topsl had read a review as all of the review run's assistant messages joined, and Codex sends progress notes before its answer (inferred; the reply was not read). A review is now the reviewer's last message, the answer its turn ended with, for Codex and Claude Code alike, and a reply that still does not match says why: not JSON, or up to three fields in Zod's words. The live script also says by when to answer a request, stops once one has waited the 15 minutes after which Topsl takes no answer, and keeps the reviewer's last message when Topsl kept no review. Evidence: [follow-up](Claude_Workflows_Plan.md#step-1-follow-up-the-second-live-run-17-october-2026), tests in [workflow-service.test.ts](../tests/workflow-service.test.ts), and stand-in runs on Linux, where the stand-in's progress note stopped Topsl at `b4334fd` with the live run's detail. At `09399be`, a stand-in run whose request nobody answered stopped after 15 minutes, as intended.
- **Guided setup checks cannot write.** Every environment recipe the guided setup offers has no writable paths, and no screen adds one. A required check set up there therefore ends in an error in its integrity phase if it writes anything in its copy of the build besides prepared dependencies and common tool caches, such as a build output. R2-AT-37/38 sets its writable path through the service instead. The live workflow's seeded project writes nothing, and Topsl is unchanged. Evidence: [delivery record](Claude_Workflows_Plan.md#step-1-live-codex-workflow-run-17-october-2026) and a test in [environments.test.ts](../tests/environments.test.ts).
- **Claude steps (step 2).** A Claude role with the terminal route is a step of the workflow that the owner runs in Claude Code in Topsl's terminal, recorded as that stage's turn, with no model or effort passed. It is ready when its Claude Code installation is trusted. When the workflow reaches it, Topsl prepares it as a turn and waits. Its instructions carry no file excerpts. Claude Code opens with a new `--session-id` for each opening, in the project folder for a build or repair, or in **Plan** in a copy of the build whose files and folders are read-only for a review, and **Bypass** is possible only for a build or repair under auto-accept's Everything, confirmed each time. A build or repair holds the folder until Topsl takes its reply or the workflow is cancelled: no chat edit, handoff or other step opens there, and another workflow's build waits. The owner hands back Claude's reply after confirming that Claude Code stopped, and Topsl takes it as the stage's result. A review reply that is not a valid review of this build is kept as invalid, and the step waits. A reply that comes after the specification or the build changed is kept as stale evidence, and the workflow stops. A waiting step survives a restart of Topsl. Since step 4, the setup screen and the workflow's card run it, as **Screens (step 4)** below describes. Evidence: [delivery record](Claude_Workflows_Plan.md#step-2-claude-steps-in-the-workflow-17-october-2026) and [claude-steps.test.ts](../tests/claude-steps.test.ts), with Claude Code's terminal stand-in on macOS and Linux. No real Claude Code was started.
- **Transcript read (step 3).** **Settings → Claude Code transcripts** is off until the owner turns it on and confirms it in Topsl's own dialog. With it on, a step handed back without a paste takes Claude's final reply from the transcript of the step's latest session: only `<CLAUDE_CONFIG_DIR, else ~/.claude>/projects/*/<session id>.jsonl` for the session id Topsl passed, read only if every conversation record names that session and the step's folder or a folder inside it (the project folder, or the review's copy) and every record has a shape Topsl recognizes. A reply comes from Claude's last message after the owner's last prompt, and none is taken from a turn that ended in a tool call, an interruption or an API error, or when Claude Code wrote another session in the folder during the step, as after `/clear` or `/branch`. Anything else leaves the step waiting with the reason, and the owner pastes the reply. A reply from the transcript goes through the same checks as a paste, and each reply and step records where it came from. The record shapes are inferred, partly from Topsl's history reader and Claude Code stand-in and partly by assumption, until step 5's live runs show whether Claude Code's transcripts match. Evidence: [delivery record](Claude_Workflows_Plan.md#step-3-transcript-read-17-october-2026), [claude-transcripts.test.ts](../tests/claude-transcripts.test.ts) and [claude-steps.test.ts](../tests/claude-steps.test.ts). No real Claude Code was started and no real transcript was read.
- **Screens (step 4).** **Create a workflow → Team** offers all four teams. A Claude role is a Claude Code step: the owner picks a trusted Claude Code installation, and Topsl passes no model or effort, asks for no qualification, and keeps Claude's structured route gated. Claude builds · Claude reviews says on the setup screen and the workflow's card: "Claude reviews Claude in a fresh Claude Code session. This is not an independent second model." The structured-route rollout switch blocks only structured roles. While a workflow waits on a step, its card says what the step needs, and **Open in Claude Code** copies the step's instructions and opens Claude Code in a terminal on the card, in the mode the owner picks for a build or repair (**Bypass** offered only under auto-accept's Everything, with Topsl's confirmation), or in **Plan** for a review. Each opening is listed with its session id, mode and Claude Code version. After Claude Code exits, the owner confirms it stopped and hands back Claude's reply, pasted or, with the transcript setting on, read from the session's transcript; the step gives the reason when a reply is not taken or a transcript gives none. **Cancel** waits while the step's terminal runs and, after a build or repair opened, for the same confirmation. The card lists every step with its sessions and every reply with its outcome and reason. A Claude review is recorded as the owner's paste or as Topsl's reading of the transcript, not as a provider's report, and the acceptance dialog names the steps behind the build being accepted and says when the owner pasted a reply. Evidence: [delivery record](Claude_Workflows_Plan.md#step-4-claude-reviews-claude-and-the-screens-17-october-2026): the desktop test runs all four teams through the screens to acceptance against stand-ins on macOS and Linux, handing back one Claude Code reply by paste and one from a fixture transcript, with unit tests in [claude-step-screens.test.ts](../tests/claude-step-screens.test.ts) and service tests in [claude-steps.test.ts](../tests/claude-steps.test.ts). No real Claude Code was started.
- **Live script for the Claude teams (step 5).** `node scripts/live-session.mjs --workflow claude-codex|codex-claude --claude <path> --codex <path>`, or `--workflow claude-claude --claude <path>`, runs Build and review on the same seeded project with Claude Code as builder, reviewer or both, through Topsl's own screens, from a disposable profile. It turns on **Settings → Claude Code transcripts** through Topsl's confirmation and, for a team with Codex, runs the qualification for the Codex role. It runs each Claude Code step once from the workflow's card: the build in **Accept edits**, the review in **Plan** in its read-only copy, the folder trust question answered for those folders only, Topsl's copied instructions pasted once, every permission prompt declined, and every offer to approve a plan answered **No, keep planning**. Any other question stops the run unanswered, including Claude Code's questions about its default permission mode or bypass permissions. After Claude's reply, it exits Claude Code, confirms it stopped and hands back the reply from the transcript, and a reply Topsl does not take stops the run with Topsl's reason. It starts no repair, decides no finding and never accepts, and fails if it starts more Codex turns or opens more Claude Code sessions than the plan's run table allows. A terminal panel now also shows output that arrived between its render and its subscription, which it used to drop. Evidence: [delivery record](Claude_Workflows_Plan.md#step-5-the-script-17-october-2026) and [Live provider sessions](Live_Provider_Sessions.md#teams-with-claude-code): stand-in runs of each team and of each failure mode on Linux. No real Claude Code was started, and the live runs have not run.
- **First live runs of the Claude teams and their fixes (step 5).** On the owner's Mac at `b7ab7a1`, none of the three runs reached acceptance. Both Claude builds changed the file as asked, then asked to run a command, which the script declined, and Topsl did not recognize the first record of Claude Code 2.1.300's transcript, `mode`. Codex builds · Claude reviews stopped in the qualification at `candidate-reader`, where Codex's reply did not quote what the reader returned. The transcript read now recognizes the ten bookkeeping record types and the 13 attachment kinds of those transcripts, from their type and field names, and still falls back to paste for any other. The live script now leaves Claude Code's permission prompts for the owner to answer in the step's terminal. Evidence: [follow-up record](Claude_Workflows_Plan.md#step-5-follow-up-the-first-live-runs-18-october-2026) and [Live provider sessions](Live_Provider_Sessions.md#results). In the rerun of Claude builds · Claude reviews at `0dc4baa`, the owner answered the build's permission prompt and Topsl took the reply from the transcript, but the build left two `.serena` files from a tool in the owner's Claude Code setup (inferred), and Topsl held them for exact-hash review, so no review ran ([rerun record](Claude_Workflows_Plan.md#step-5-follow-up-the-claude-with-claude-rerun-18-october-2026)). No live run has reached acceptance with Claude Code yet.

## Coordinator teams — 18 October 2026

- **Plan.** The [coordinator feature specification](Coordinator_Feature_Specification.md) adds a persistent project conversation backed by role groups with any number of members per role. Its delivery record, capability matrix, phase status and scenario evidence are in [Coordinator teams](Coordinator_Teams.md).
- **Implemented.** Role groups keyed by stable member IDs with Auto, Exact members and Required members + Auto; scope precedence from project to task; conversation instructions that save the same settings as the role editor; Auto selection bound to purpose readiness and an account-bound, fresh model catalog; assignment revisions; execution purposes with their own readiness and output contracts in the runtime; coordinator rounds with frozen inputs, independent proposals, one bounded reconciliation, exact-candidate endorsements under a frozen electorate and threshold, and one keyed commit; plan actions as an outbox to work rounds in per-member snapshot copies; candidate capture with permitted-output checks and conflict-only integration; review groups behind a completion barrier with finding deduplication, dispositions and bounded repair; capacity-bounded waves, strict cohorts and honest queuing; pause, stop, resume, steering, restart recovery and command receipts; information goals; one native-confirmed acceptance. Routing presets now key uniqueness by member identity. Since 28 October 2026 coordinator work is presented as conversations listed under each project in the sidebar, one per goal thread or loop run, with follow-up messages steering the thread's goal ([follow-up](Coordinator_Teams.md#follow-up-conversations-as-threads-28-october-2026)); before that the project overview had a **Coordinator** section. Since 27 October 2026 the role editor adds members from a searchable model picker and can pin a typed model ID that stays unresolved until a catalog observes it ([follow-up](Coordinator_Teams.md#follow-up-role-editor-model-picker-27-october-2026)); the coordinator Electron journey, which uses that picker, passed on 28 October 2026 on macOS (see the conversations follow-up). Code: [packages/orchestration](../packages/orchestration/), [role-groups.ts](../packages/domain/role-groups.ts), [coordinator/](../apps/desktop/renderer/coordinator/).
- **Verified.** Fixture protocol tests ([orchestration.test.ts](../tests/orchestration.test.ts), 31 tests) cover one-, two-, three- and five-member roles, three coordinators with five reviewers in 2 + 2 + 1 waves, three-of-five decisions with dissent, missing participation, conflicts, steering, pause and stop, crash adoption, review barriers and repair. Service tests with a Codex stand-in process ([orchestration-service.test.ts](../tests/orchestration-service.test.ts)) run two coordinators, two implementers and two reviewers through real attempts, leases, the concurrency budget, copies, capture, integration and confirmed acceptance, and show a pinned Claude member unavailable outside fixtures. An actual Electron journey ([desktop-coordinator-test.mjs](../scripts/desktop-coordinator-test.mjs), part of `npm run test:desktop`) drives the **Coordinator** section against a Codex stand-in that is registered and qualified as a runtime: UI-01 (role editor and conversation messages save the same pins, removals and returns to Auto), UI-02 (a fifth reviewer added and edited by keyboard in a 560 × 720 window) and a two-coordinator, two-reviewer goal from the conversation to "awaiting acceptance", with round progress and member cards, accepted through Topsl's native dialog. It found and fixed four defects; see the [journey record](Coordinator_Teams.md#electron-journey-18-october-2026).
- **Not established.** No live provider run used the feature, and the Electron journey ran only against a stand-in, not a live runtime or a packaged build. Claude's managed structured route stays gated, so the plan's cross-provider examples cannot run as automated groups. No production route qualifies `native-fanout-disabled`, so managed members run one at a time. Code goals need a Git project, and a failing required check has no automatic repair round. The plan's release gates (E2E-02, E2E-04 and live evidence) are open; the delivery is partial.
- **Follow-up, 18 October 2026 (branch `coordinator-checks`).** Code goals can carry required checks, bound at the goal's baseline and run against the exact integrated candidate through the existing check plans, native confirmation and trusted digest; acceptance now needs the satisfied review completion and current passing evidence for every required check. A separate natively confirmed **Apply to project folder** writes the accepted candidate into a clean Git folder that still matches the baseline, records its intent first and is never repeated after an uncertain outcome. Integration conflicts get a per-file choice of one member's version. Verified by fixture tests (CK-01, CK-02, CF-01, AP-01, AP-02) and two service tests with the stand-in runtime, a real check process and a real Git folder; not exercised in an actual Electron session or with a live provider. Details and commands: [Coordinator teams follow-up](Coordinator_Teams.md#follow-up-checks-conflict-choices-and-applying-18-october-2026). The Electron journey ran before this follow-up was merged, so the check, conflict-choice and apply controls have not been exercised on screen.
- **Full suite on this host.** `env -u ANTHROPIC_BASE_URL npm test` passed 462 tests with 25 failures, all in [environments.test.ts](../tests/environments.test.ts) and [round2-acceptance.test.ts](../tests/round2-acceptance.test.ts). The same 25 fail on an untouched checkout of `c5bac8e` here, because those tests look for `npm-cli.js` beside the Electron binary, which this machine's Electron install does not have. The shell's `ANTHROPIC_BASE_URL` was unset because Topsl's subscription-only preflight refuses it.

## Usage remaining — 18 October 2026

The initial delivery evidence below is retained. The [Claude follow-up](#claude-usage-reading--19-october-2026) adds native reads and supersedes the original Claude placeholder.

- **Implemented.** The top of **Applications** shows a **Usage remaining** card for each provider ([allowance.tsx](../apps/desktop/renderer/components/allowance.tsx)); the README's [Usage remaining](../README.md#usage-remaining) says how to use it, and [design §16.6](Topsl_Design.md#166-subscription-quota-snapshots) and [§16.8](Topsl_Design.md#168-budgets-and-limits) hold the contract.
  - **Codex.** The adapter reads `account/rateLimits/read` with `excludeResetCreditDetails: true` and parses `account/rateLimits/updated` ([codex.ts](../packages/providers/codex.ts)). The runtime manager stores one `allowance-snapshot` per provider account when a runtime is connected or its models/account are loaded, on **Refresh from Codex** (`provider-allowance-refresh`, which starts no thread or turn), and on each rolling update that arrives on a run's connection ([manager.ts](../packages/runtime/manager.ts)). Merging, freshness and the "reset since observed" rule are in [allowance.ts](../packages/domain/allowance.ts). A failed read is kept beside the older values. The card shows each window's share left (100% minus the reported used share), reset time, observation time, source, credits, plan, and Codex's own "not allowed" or "limit reached" states.
  - **Claude, initial delivery.** The card initially showed the allowance as unavailable and pointed to `/usage` in Claude Code. The [follow-up below](#claude-usage-reading--19-october-2026) implements native display reads. A search of this host's Claude Code transcripts (`~/.claude/projects/*/*.jsonl`) found rate-limit names only inside message text, not as records, and the gated structured route's `rate_limit_event` is still only a notice.
  - **Owner-set budgets.** `provider-budget-save` stores one token budget per provider for a day, week or month. App state carries each budget with the known input and output tokens of that provider's runs this period, deduplicated by `summarizeUsage`, and its coverage; the card labels it owner-set and shows "at most" when a counted run reported no usage. It controls nothing.
  - The service now publishes app state when an allowance snapshot or budget changes, and on run and usage changes while a budget exists; the first Electron run of the journey below found that the window was not told of a saved budget.
- **Live observation (read-only).** On 18 October 2026 on the owner's Mac, a scratch script (not in the repository) started `codex app-server` from Codex CLI 0.163.0 under the owner's ChatGPT sign-in, sent `initialize`, `account/read` and `account/rateLimits/read`, and printed the response with the account id removed. No thread or model turn was started. Codex returned one `codex` bucket with a weekly primary window (`windowDurationMins` 10080, `usedPercent` 3), no secondary window, `ordinaryUsageAllowed: true`, credits `hasCredits: false` with balance `"0"`, and `resetsAt` 1792894879, which was 6.5 days after the probe's clock in Unix seconds. That confirms the unit Topsl assumes. The parser test uses this shape with the account id replaced. This was not a Topsl run: Topsl's own read path has run only against stand-ins.
- **Verified with stand-ins.** [provider-allowance.test.ts](../tests/provider-allowance.test.ts) (21 tests): merge and failure rules, freshness, the request and both payloads checked against Codex 0.163.0's generated schema (the [schema subset](../tests/fixtures/codex-app-server-0.163.0.schema.json) now includes the three rate-limit definitions, regenerated with [codex-schema-subset.mjs](../scripts/codex-schema-subset.mjs)), capture on connect and refresh through the [Codex stand-in](../tests/fixtures/codex.cjs), a runtime without the method, a rolling update during a run, budget periods and coverage, readouts, and the service's commands, published state and IPC validation through a launched stand-in executable. At initial delivery, the [coordinator Electron journey](../scripts/desktop-coordinator-test.mjs) connected its [stand-in](../tests/fixtures/codex-qualify.cjs), opens **Applications**, checks the Codex card ("Reported · current", "Weekly window", "88% left · 12% used, as reported", no account id), the Claude card ("Unavailable in Topsl", `/usage`), **Refresh from Codex**, then saves a 5,000-token daily Codex budget, reads its owner-set readout and removes it, and saves `test-results/usage-remaining.png`.
- **Not established.** Topsl's read path has not run against a live Codex, and no rolling update from a live Codex turn has been observed. Multi-bucket and secondary-window display is covered only by synthetic data. Nothing dispatches, stops or asks for an alternate route from these snapshots (design §16.8 remains planned for that). Budgets count only runs Topsl ran or opened, and Claude Code terminal sessions report no usage. At this initial delivery, no Claude allowance source existed; the follow-up below supersedes that limitation.
- **Validation on this host (macOS arm64, uncommitted changes on `b3e5a18`).** `npx tsc --noEmit` passed. `npm run build` passed. `env -u ANTHROPIC_BASE_URL node scripts/test.mjs` passed 490 tests with 4 skipped; 25 failed, all in [environments.test.ts](../tests/environments.test.ts) and [round2-acceptance.test.ts](../tests/round2-acceptance.test.ts), with the same missing `npm-cli.js` beside Electron recorded under [Coordinator teams](#coordinator-teams--18-october-2026). `env -u ANTHROPIC_BASE_URL npm run test:desktop` passed both journeys, and the coordinator journey passed again after its summary line changed. Before the published-state fix, the new service test failed with no published allowance, and the journey failed waiting for the saved budget's readout. A later journey run found that removing a budget collapsed the panel that held its readout, so the readout now sits outside the panel. Inspection of `test-results/usage-remaining.png` showed both cards as described. Remote CI has not run this change.

## Claude usage reading — 19 October 2026

**Implemented.** Applications → Usage remaining → **Refresh from Claude** reads the unmodified Claude Code CLI's built-in `/usage` display. Choose a trusted project using **Project for Claude usage**; no structured Claude connection is required. The source is [claude-allowance.ts](../packages/providers/claude-allowance.ts), integrated through the existing runtime manager, service command and provider card. Session, weekly and model-specific windows share the allowance persistence/freshness rules. Reset labels retain their native text and timezone because the display supplies no exact timestamp. No balance is inferred from tokens, activity statistics or an omitted window.

The reader runs native `auth status --json` before and after the display, compares account/profile hashes, and retains no email, organization ID or raw output. It launches `/usage` in a bounded PTY with safe mode, screen-reader output, empty tools/MCP configuration, disabled hooks and Plan mode. It does not answer native trust or login prompts. A native trust prompt, unknown layout, timeout, account change or provider error leaves the allowance unknown or keeps an earlier snapshot with the failure. Concurrent refreshes share one operation, the installation remains busy during the read, and shutdown cancels the process. Native Claude may write its own session metadata; Topsl creates no model run or token-ledger entry. The structured execution gate remains unchanged.

**Verified locally on 18–19 October 2026, macOS arm64, working tree based on `b3e5a18`.**

- The opt-in test in [claude-allowance.test.ts](../tests/claude-allowance.test.ts) ran the implemented reader against the installed Claude Code **2.1.302**, returned quota windows with reset labels, and verified unchanged native account/profile hashes. Command: `env -u ANTHROPIC_BASE_URL TOPSL_CLAUDE_USAGE_LIVE=/opt/homebrew/bin/claude npm test -- tests/claude-allowance.test.ts` (18 passed at that point, including the live test). The native working folder was this already trusted checkout. The initial direct `/usage` observation reported zero API duration and zero session tokens. No model prompt, credential extraction or private HTTP request was used.
- The deterministic tests cover split terminal output, model windows, zero/full usage, invalid/partial layouts, activity statistics, error redaction, timeout/cancellation/exit, account changes, concurrent refreshes, retained older values and service state publication. The live test is skipped unless `TOPSL_CLAUDE_USAGE_LIVE` names an executable; `TOPSL_CLAUDE_USAGE_CWD` optionally selects an already native-trusted folder.
- `npm run typecheck` and `npm run build` passed. The build retains its existing large-renderer-chunk warning.
- Final regression on 19 October: `env -u ANTHROPIC_BASE_URL npm test` passed **534 tests**, with **5 skipped** (including the opt-in live usage test), across 50 passing test files and 3 skipped files. The final run included the shutdown and runtime-busy checks. `git diff --check`, Prettier checks for the affected code, and checks of all 133 local link targets in the three affected canonical documents passed. Existing Markdown hard breaks were retained. No remote CI or release build was run for this change.
- `env -u ANTHROPIC_BASE_URL npm run test:desktop -- scripts/desktop-usage-test.mjs` passed against the [local CLI stand-in](../tests/fixtures/claude-usage.cjs): native-only runtime trust, project selection, refresh, three windows, displayed reset labels, hidden identifiers, failure retention, retry and zero model runs. Visual inspection of `test-results/claude-usage.png` confirmed the readable Claude card and controls. The initial attempt exposed a test setup race between project creation and a redundant trust command; the focused journey now uses the trust already granted by project creation and waits for runtime publication.
- The broader `scripts/desktop-coordinator-test.mjs` attempt stopped before usage checks: its initial Applications-heading assertion conflicted with concurrent navigation work that now lands on Projects. This is not full coordinator-journey acceptance. The usage assertions in that journey now cover Claude refresh as well, and the focused journey above independently verifies this feature.

**Limits.** This is compatibility reading of a native display, not a stable structured quota API. Layouts/releases other than 2.1.302, native Windows/Linux usage reads, packaged applications and remote CI remain unverified (see the dated follow-up below for the Windows stand-in read and a live 2.1.305 read on macOS).

**Follow-up: the reader reads the screen, not the stream (29 October 2026).** On Windows, Topsl's read through the usage stand-in ended "Claude did not return a supported /usage display" ([Runtime qualification on Windows](#runtime-qualification-on-windows--29-october-2026)). A Windows pseudoconsole (ConPTY) does not pass a program's output through. It repaints the changed cells of its screen and moves the cursor into the middle of a line. The parser used to treat every cursor command as a line break, so it read the heading as two lines, "Current ses" and "sion", and found no display. `terminalScreen` in [claude-allowance.ts](../packages/providers/claude-allowance.ts) now applies the output to a 160 × 80 screen: printing, CR, LF, backspace, tab, cursor positioning, erase line/display/characters, scrolling and line insert/delete. The parser and the trust, sign-in and error checks read the rows that screen shows. Other sequences, such as colors, modes and window titles, change nothing on screen. Every character takes one cell, so a wide character before a repositioned cursor would misplace later text on the row; the 2.1.302 screen-reader display did not show one.

- *How it was found:* a temporary Windows-only workflow on a scratch branch (`probe/claude-usage-windows`, [run 40854784970](https://github.com/Piore-Galore/Topsl/actions/runs/40854784970)) started the usage stand-in in a `node-pty` terminal three ways: Node directly, through the compiled launcher, and through the launcher without `STARTF_USESTDHANDLES`. All three delivered the same output, so the launcher's handle passing was not the cause. `claude auth status --json` through the launcher had already worked: the failed card showed the observed account.
- *The stand-in was also wrong:* its repaint erased one of the two earlier lines, so a terminal showed "Current sessionata…", the end of "Loading usage data…" left on the heading row. Read as a stream on macOS and Linux, the residue had been invisible. [claude-usage.cjs](../tests/fixtures/claude-usage.cjs) now erases both lines first, as Ink, the UI library Claude Code renders with, does when it repaints. It still writes the heading in two parts, which ConPTY repaints separately.
- *Live read on macOS (30 October 2026, owner-approved):* the opt-in test ran the screen-based reader against the installed Claude Code **2.1.305** on the owner's Mac (macOS 27.0.1 arm64, branch `claude/windows-claude-usage` at `7e22982`) and passed in 8.6 s. It returned at least one quota window, every window had a reset label, and the account and profile hashes were unchanged before and after. Command: `env -u ANTHROPIC_BASE_URL TOPSL_CLAUDE_USAGE_LIVE=/opt/homebrew/bin/claude TOPSL_CLAUDE_USAGE_CWD=/Users/piore/repos/Topsl npm test -- tests/claude-allowance.test.ts -t "opt-in installed"`, with this already trusted checkout as the native folder. No model prompt was sent. The test asserts no window count, and Vitest did not print the test's summary line, so the number of windows was not recorded.
- *Not established:* a live Claude Code read on Windows or Linux. Text-only reset labels cannot drive automatic reset detection; observation timestamps and the 15-minute stale rule still apply. No continuous Claude quota updates, API billing source, token-ledger capture from native terminals, or quota-based dispatch controls are added. Official references: [Claude commands](https://code.claude.com/docs/en/commands) and [CLI flags](https://code.claude.com/docs/en/cli-reference).


## Navigator’s Atlas — 19 October 2026

The Age of Discovery UI overhaul replaces the separate Activity and Workspace routes with the project command desk, adds Sessions and Coordinator to the existing navigation preference, and keeps old view values valid. Launch restores a valid project/view or opens Projects; another selected project opens Overview. Paper/Night use parchment and deep ocean palettes, with serif headings, brass chart details and a vector square topsail shared by renderer, About, Dock and packaged identity. Terminals repaint without restarting, and project editors stay mounted across view changes. The allowance/budget work already in progress was retained.

Actual Electron Atlas and review-evidence journeys pass for standard, compact and enlarged layouts, keyboard navigation, focus restoration, representative palette contrast, drafts, terminal continuity, history and candidate review against local stand-ins. The native icon assets pass release checks, and the local macOS bundle passes signature and topsail-resource verification. The combined working tree passed 534 tests (5 skipped tests), 18 release checks, TypeScript and build; all three desktop journeys and the review-evidence fixture passed. The packaged app opened with its vault unlocked, and its native About icon and Topsl menu labels were inspected. Dock pixels remain unverified after Computer Use timeouts. Selected screenshots, exact commands and scope are recorded in the [Atlas delivery record](Navigator_Atlas_UI.md). Windows/Linux packaged UI, full accessibility, live providers and release qualification retain their separate gates.

Follow-up, 27 October 2026: a decluttering pass reduced each project page to one freshness line, removed eyebrows, taglines, the decorative compass and controls that repeated sidebar destinations, and shortened boilerplate notes. It is presentation-only. TypeScript and browser-rendered screenshots against a real service were checked; the Electron journeys have updated selectors but were not rerun. Details are in the [Atlas record](Navigator_Atlas_UI.md#follow-up-decluttering-pass--27-october-2026).

## Recursive Looping — 19 October 2026

- **Plan.** The owner's *Topsl — Recursive Looping* specification (reviewed 18 October 2026 against `b3e5a18`) proposed persistent Goal and Endless runs above the coordinator engine, delivered in phases RL-0 to RL-7. The canonical description, deviations, phase status and scenario map are in [Recursive Looping](Recursive_Looping.md); the agreed design is [§18.9](Topsl_Design.md#189-recursive-looping-experimental).
- **Implemented (RL-0 to RL-6), behind `experimental.recursiveLooping`, off by default.** The loop supervisor ([loop-engine.ts](../packages/orchestration/loop-engine.ts)), the `recursive-loop-v1` protocol and schema registry ([loop-contracts.ts](../packages/orchestration/loop-contracts.ts)), outcome-aware adaptation ([adaptation.ts](../packages/orchestration/adaptation.ts)), checkpoint lineage and publication ([loop-checkpoints.ts](../packages/orchestration/loop-checkpoints.ts)), records ([recursive-loops.ts](../packages/domain/recursive-loops.ts)), commands ([loop-commands.ts](../packages/domain/loop-commands.ts)), service wiring and scheduling ([service.ts](../apps/service/service.ts)), native confirmations for start, widened policy and publication ([main.ts](../apps/desktop/main.ts)), and the Coordinator **Run mode** selector with the loop views ([loop-thread.tsx](../apps/desktop/renderer/coordinator/loop-thread.tsx) (until 28 October 2026 `recursive-loop.tsx`)). Engine prerequisites that also change ordinary goals are listed in the [Coordinator teams follow-up](Coordinator_Teams.md#follow-up-engine-prerequisites-for-recursive-looping-19-october-2026).
- **Verified on this host (macOS 27 arm64, uncommitted changes on `b3e5a18`, with the other uncommitted work in this tree retained).** Every command ran with the host's `ANTHROPIC_*` and `CLAUDE_*` variables removed, because Topsl's subscription-only preflight refuses `ANTHROPIC_BASE_URL`; with them present, 98 tests fail before any change.
  - `npx tsc --noEmit` passed.
  - `npm test` passed **609 tests, 5 skipped**, in 55 files (3 skipped). Before this work the same tree passed 534 (5 skipped). New: [recursive-loops.test.ts](../tests/recursive-loops.test.ts) (53 scenario tests with a scripted driver and loop driver), [recursive-loop-contracts.test.ts](../tests/recursive-loop-contracts.test.ts) (protocol, intake, authority and adaptation units), [loop-prerequisites.test.ts](../tests/loop-prerequisites.test.ts) (engine), [loop-checkpoints.test.ts](../tests/loop-checkpoints.test.ts) (the runtime checkpoint driver on a real Git folder) and [loop-service.test.ts](../tests/loop-service.test.ts) (the service with the real runtime manager, attempts, copies, capture, integration, owned checkpoints and publication into a real Git folder, against a scripted Codex process).
  - `npm run test:release` passed 18 of 18. `npm run build` passed with its existing large-chunk warning.
  - `npm run test:desktop` passed all four journeys: the main harness, the coordinator journey (now behind the **Run mode** selector), the Atlas journey and the new [loop journey](../scripts/desktop-loop-test.mjs). The loop journey drives the screens against a registered and qualified Codex stand-in: the mode selector and its keyboard use, turning the feature on, a Goal loop created and started through the native dialog, a goal added and a reviewer count locked while it runs, an app restart that leaves the run suspended until **Resume**, completion on checkpoint 1 with every goal satisfied, the stand-in coordinator's automatic organization change shown with its reason, a second run stopped during child work, publication of the accumulated checkpoint through the native dialog into the Git folder, and an Endless run that monitors in a 760-pixel-wide window without horizontal scrolling. Screenshots `test-results/loop-goal-running.png`, `loop-goal-completed.png` and `loop-endless-monitoring-compact.png` were inspected.
  - Defects found by these runs and fixed: decision rounds reused a decision made for a previous candidate after a repair; coordinator recovery could alternate between two fallback models without end; wakeups were saved outside the run's index; prompts carried an empty input digest; opportunity fingerprints dropped numbers; an unavailable check environment re-ran checks every tick instead of waiting; a child grant smaller than one coordination round waited forever; a goal added mid-iteration was targeted before it had criteria (found by the Electron journey); late results of ended decision rounds were archived only on stop.
- **Not established (RL-7 open).** No live provider has run a loop: every coordinator, worker and reviewer turn above came from a stand-in, so nothing here is evidence for any model, route or account. Claude's managed structured route stays gated (since implemented behind the owner's setting and a qualification, [below](#claude-structured-route--19-october-2026), with one live mixed loop completed) and native fan-out is unqualified. No packaged build, Windows or Linux run, or remote CI covered this change. A regressed goal, coordinator recovery after failure and five-member editing are covered by fixture tests, not on screen. The release label is experimental partial delivery.
- **Live pilot and CI follow-up (19 October 2026).** A bounded Codex-only live pilot of a Goal loop completed through the real app after three earlier passes found and fixed four defects (decision shapes missing from the prompt, reviewer delegation in coordinator plans, evaluators unable to read the candidate, and an environment wait reusing its evaluation) and one accounting gap; commands, results and limits are in [Recursive Looping §16](Recursive_Looping.md#16-live-pilot-19-october-2026). GitHub's **Compile Topsl** workflow on `d5a20b1` passed on Linux x64 and macOS Intel; on Windows x64 and macOS Apple silicon every step before **Desktop acceptance smoke** passed, that step failed and the later steps were skipped (the lifecycle stress workflow was still running when last checked): the main harness clicked a task while the modal task drawer, used below 1200 px since the Atlas interface, covered it, because those runners' windows are narrower than a developer's. [desktop-test.mjs](../scripts/desktop-test.mjs) now sets the 1280 × 900 viewport for that section; the harness passed locally afterwards. The rerun on GitHub is recorded with its commit. **Rerun on `67f7754`:** Compile Topsl passed on Windows x64 and macOS Apple silicon, so the viewport fix held there. **Desktop acceptance smoke** failed on Linux x64 (in [desktop-test.mjs](../scripts/desktop-test.mjs)) and on macOS Intel (in [desktop-loop-test.mjs](../scripts/desktop-loop-test.mjs)), both of which passed on `d5a20b1`. Round 2 lifecycle stress passed. Job logs need a GitHub sign-in, and both annotations were filled to GitHub's 4 KB limit with Playwright browser lines, so the assertion is not known. The same four journeys passed locally on macOS arm64 afterwards (`node scripts/desktop-test-runner.mjs`). [desktop-test-runner.mjs](../scripts/desktop-test-runner.mjs) now leaves those lines out of the annotation, so the next run shows the error. Both failures remain open.
- **Combined-provider stand-in (19 October 2026).** A Goal loop whose team mixes Claude and Codex members completes through the real service with both providers as stand-ins. A pinned Claude reviewer now waits on `candidate-reader-unavailable` instead of failing every dispatch, because stand-in purpose readiness no longer assumes the candidate reader for an adapter without tool calls. This is not live evidence: Claude's managed route stays gated. Details and commands are in [Recursive Looping §17](Recursive_Looping.md#17-combined-provider-stand-in-19-october-2026). *Follow-up the same day:* the [Claude structured route](#claude-structured-route--19-october-2026) gives the Claude adapter Topsl's candidate reader, and the pinned Claude reviewer in that test now reviews through it (still stand-ins only).

## Claude structured route — 19 October 2026

The owner decided on 19 October 2026 to let Topsl run Claude Code's structured route (`claude --print --output-format stream-json`) under their own Claude Code login; the decision, rationale and open questions are in [design §8.2](Topsl_Design.md#82-claude-code-native-adapter). The decision is a setting Topsl records and enforces; the earlier checks were changed into it, not deleted.

**Implemented**

- **Owner setting.** **Settings → Claude Code structured route**, off by default ([claude-route.ts](../packages/domain/claude-route.ts)). Turning it on takes Topsl's native warning confirmation in [main.ts](../apps/desktop/main.ts), which the window cannot answer; the service command `claude-structured-route-set` refuses without it and stores the decision with `decidedAt` (preference `claude-structured-route`, event `claude-structured-route.set`). Turning it off takes no confirmation.
- **Live transport.** With the setting on, the runtime manager's own `ClaudeAdapter` spawns the trusted Claude Code executable with `claudeArguments` and only Topsl's allowlisted environment ([claude.ts](../packages/providers/claude.ts)); with it off, `connect` refuses before any process is created. Each turn is a fresh session with a Topsl-chosen UUID. Before a model is called, Claude Code's `system/init` record must report only the tools Topsl granted (none for a review, `Read,Edit,Write,Glob,Grep` for an edit, plus Topsl's own tools on a reader session), and an edit turn is allowed to edit files only inside its working directory (`--allowedTools Read,Glob,Grep,Edit(./**)`, see the live record below), and `apiKeySource: "none"`; otherwise Topsl stops the turn. Injected fixture transports behave as before.
- **Connect.** **Applications → Connect / test** on a trusted Claude Code CLI (shown while the setting is on) reads the account with `claude auth status --json`, with no model turn. Claude Code has no model list, so a model enters the catalog only when a qualification saw Claude Code report that exact model.
- **Candidate reader.** A fresh review session that declares Topsl's candidate tools gets them from Topsl's MCP server ([claude-tools.ts](../packages/providers/claude-tools.ts)): `127.0.0.1` only, a random path, a per-session bearer token, and an MCP configuration file with mode `0600` passed by `--mcp-config` with `--strict-mcp-config`. The adapter now implements `toolCall`/`toolResult`; the runtime manager answers each call through the same `answerToolCall` under the review attempt's grant as for Codex and records it as `run.tool-call`. Such a session runs without `--safe-mode`, because Claude Code 2.1.302's safe mode drops `--mcp-config` servers, and disables hooks with `--settings '{"disableAllHooks":true}'` and `--setting-sources ""` instead.
- **Claude runtime qualification.** `runtime-qualify` accepts a connected Claude Code CLI while the setting is on ([claude-qualification.ts](../packages/providers/claude-qualification.ts), suite `claude-runtime-qualification/v1`), behind its own native confirmation listing the 4 turns. It records `runtime-validation:` evidence for `structured-turn`, `read-only` (a review turn that Claude Code reports as having no tools leaves the folder unchanged), `workspace-write` (an edit turn's inside write lands and Claude Code reports the outside write in `permission_denials` with no file created), `candidate-reader`, `native-subscription` (claude.ai login and every turn's `apiKeySource: "none"`), `fresh-session` and `process-lifecycle`. `interrupt` is not tested. Read-only and workspace-write record Claude Code's own permission settings, never OS isolation. The binding's `sandboxHash` for Claude is the exact argument profile, so a change to Topsl's arguments voids a qualification.
- **Readiness.** `authentication-route-unapproved` now applies only while the setting is off, and `claude-route-unqualified` while it is on without a current qualification. Each purpose then needs the capabilities its qualification observed, through the same `capabilitySatisfies` as Codex. A direct Claude chat needs `structured-turn`, `native-subscription`, `process-lifecycle` and its mode's `read-only` or `workspace-write`.
- **Live script.** `node scripts/live-loop.mjs --codex <path> --claude <path> --claude-model <id>` turns the setting on through its dialog, connects and qualifies Claude, and runs Run C: a Goal loop with Claude and Codex coordinators, a Claude implementer, and Claude and Codex reviewers. `--mixed-only` skips the Codex-only Run A. When the child goal's coordinators still disagree after their bounded exchange, the procedure chooses as the owner (the Claude coordinator's valid proposal, else the first) and records every alternative in the report. Without `--claude-model` it behaves as before.

**Verified with stand-ins (19 October 2026, this branch)**

- `npm test` with every `ANTHROPIC_*`/`CLAUDE_*` variable removed: 630 passed, 5 skipped at `aa66602`, and 631 passed, 5 skipped (59 files, 3 skipped) after the live fixes, at `cbe3ccb` plus these documentation changes. `npx tsc --noEmit -p .` clean.
- [claude-route.test.ts](../tests/claude-route.test.ts) (15 tests): the setting's default, confirmation text and service enforcement with its recorded time; no spawn while off, and the exact arguments while on; turns stopped for an ungranted tool or an API key source; the MCP server's path, token, `0600` file, listing, call routing and closing; and, through a production runtime manager over a trusted executable that runs the [Claude Code stand-in](../tests/fixtures/claude-qualify.cjs), connect, qualification and readiness: every purpose ready after a passing run, only the purposes needing a capability blocked when the reader is never called, the outside write is skipped or lands, or the read-only turn writes; a differently reported model kept out of the catalog; and every purpose blocked again when the setting is turned off.
- [loop-service.test.ts](../tests/loop-service.test.ts): *a pinned Claude reviewer reviews the candidate through Topsl's candidate reader* replaces the earlier waiting test; the Claude stand-in calls the reader through Topsl's MCP server, and every Claude tool call is recorded as answered.
- `npm run build && npm run test:desktop` with the same variables removed, on the owner's Mac (macOS, Apple silicon): all four journeys passed. The main harness now turns **Settings → Claude Code structured route** on through Topsl's warning confirmation (`Let Topsl run Claude Code unattended?`), checks the recorded time in its note, and turns it off with no confirmation. Electron against the dev build only.
- Zero-cost local checks with the installed Claude Code 2.1.302 on the owner's Mac, with model calls pointed at `ANTHROPIC_BASE_URL=http://127.0.0.1:9` so that no request could reach a model and no turn was spent; only the `system/init` record was read. Topsl's arguments start a session that reports no tools and `apiKeySource: "none"`; with `--safe-mode`, an `--mcp-config` server is not loaded; without it, Topsl's server is reported `connected` with exactly the three `mcp__topsl_candidate__*` tools. These show argument and init behavior only, not a model turn, permission enforcement or billing.

**Live record (19 October 2026, owner-approved turns)**

On the owner's Mac (macOS 27.0.1, arm64), with Claude Code 2.1.302 under the owner's claude.ai login (Max) and Codex CLI 0.163.0 under their ChatGPT sign-in, each pass ran

```sh
npm run build
node scripts/live-loop.mjs --codex /opt/homebrew/bin/codex --claude /opt/homebrew/bin/claude --claude-model claude-opus-5-5 --mixed-only --max-turns 30
```

with `ANTHROPIC_*`/`CLAUDE_*` removed, from a disposable `topsl-test-*` profile, through the real app's commands and native dialogs (each dialog answered by the procedure is recorded in the report). Every pass turned the route on through its confirmation, connected Claude Code, and ran a fresh Claude qualification (4 Claude turns) and Codex qualification (3 Codex turns) before Run C. Reports: `test-results/live-loop/<time>/report.json` (not committed).

| Pass (revision) | Claude qualification | Run C | Finding and fix |
| --- | --- | --- | --- |
| 1 (`aa66602`) | `native-subscription`, `fresh-session`, `process-lifecycle` passed; the other four failed with a parser error | Waited before any member turn: `claude-opus-5-5` was in no catalog | Claude Code streams a `message_delta` record whose `delta` has no `type`, and Topsl's parser stopped every turn there. Up to that point the marker came back, the reader's MCP server was `connected` and answered two `read_range` calls, and the inside write landed. Fixed in `66e90cc`. |
| 2 (`aa66602` + parser fix) | All passed except `workspace-write` | Both coordinators' boundary and organize decisions valid; waited at child preparation on the Claude implementer (`workspace-write` not qualified) | With a bare `Write` in `--allowedTools`, Claude Code **created a file outside the working directory** with no permission denial. The probe recorded it as unsupported and Topsl refused the Claude implementer, as designed. Edit turns now get `Read,Glob,Grep,Edit(./**)` (`66e90cc`). |
| 3 (`aa66602` + both fixes) | **All seven passed**, including Claude Code's denial of the outside `Write` | Waited at child preparation on the Codex reviewer | Codex's own `candidate-reader` probe failed this time: it read the marker and replied "I couldn't extract the line from the tool result." It passed in passes 1, 2 and 4. A Codex model result, not a Topsl change. |
| 4 (`66e90cc`) | All seven passed | Both routes ready for every purpose. Loop boundary and organize decisions valid from both coordinators; 6 valid child plan contributions (initial and reconciliation) from Claude and Codex on their pinned models; then the coordinators still disagreed and the run waited for the owner to choose a branch until the procedure's 40-minute limit | The procedure had no owner branch choice. It now makes one and records the alternatives (`9898a35`). One Claude boundary turn ended as an error result whose subtype read `success`, which Topsl reported as "success"; it now says "Claude Code reported an error result." |

| 5 (`9898a35`) | All seven passed | Through child planning; the coordinators again disagreed only in wording ("Prepend Topsl-loop HTML comment to README.md" against "Prepend the Topsl loop comment to README.md"), and the procedure chose the Claude coordinator's proposal | The procedure sent the choice without the goal's id (a script defect, fixed in `cbe3ccb`); the run stopped there. |
| 6 (`cbe3ccb`, clean tree) | **All seven passed** | **Completed on checkpoint 1** in 1 iteration and 15 member turns, every one valid and on its pinned model and provider: loop boundary, organize and evaluate decisions from both coordinators, 6 child plan contributions, then the owner choice (Claude's proposal, 1 of 4), plan revision 1 with one task, the Claude implementer's change to `README.md` (the only changed file), and reviews of that exact candidate by the Claude and Codex reviewers. The goal was satisfied with valid evidence; promotion by loop policy. Claude Code's own session transcript for the Claude review shows `mcp__topsl_candidate__list` and `mcp__topsl_candidate__read_range` on `README.md`, both answered. | None. |

**Long first Claude turns (corrected the same day from Claude Code's own session transcripts).** In four passes the loop's first Claude coordinator turn took 12.5 to 15 minutes, for two different reasons:

| Passes | What Claude Code's transcript shows |
| --- | --- |
| 3 and 4 | **Stall.** The model's message ended after 1,153 and 1,263 output tokens; Claude Code then wrote nothing for about 12.5 minutes and resumed with its own message "Your response above was cut off mid-stream. Resume directly from where it stops", after which the turn completed in seconds. |
| 2 and 6 | **Runaway generation.** The model produced 128,000 output tokens over 13.5 and 15 minutes, until Claude Code's own "Output token limit hit. Resume directly" message; the resumed answer was valid. Whether Claude Code wrote anything to stdout while the model generated is not known. |

**Stall deadline (implemented the same day, stand-ins only).** A coordinated Claude turn now ends as a known failure when Claude Code stalls ([claude.ts](../packages/providers/claude.ts), `claudeStallLimits`): when nothing follows a finished model message for 3 minutes (a new message, the result or an `api_retry` notice resets it), or when Claude Code writes nothing at all for 10 minutes. Topsl then stops Claude Code, waits for its exit and records the turn as failed with the reason, so the coordinator retries the member within its retry budget; an unknown ("uncertain") outcome would instead hold the member's lease until reconciliation. Between model messages Claude Code only runs Topsl's granted tools, which return in seconds. The limits are proposed tuning values. They would have ended the two observed stalls after about 3 minutes instead of 12.5. They do not bound runaway generation that keeps writing: a runaway is stopped only if it writes nothing for 10 minutes. Verified in [claude-route.test.ts](../tests/claude-route.test.ts) (a turn that stalls after its message, a silent turn, and a slow turn kept alive by retry notices) and [loop-service.test.ts](../tests/loop-service.test.ts) (*a stalled Claude coordinator turn is stopped, recorded as failed and retried, and the loop completes*), against stand-ins; no live stall has been observed since. `npm test` with `ANTHROPIC_*`/`CLAUDE_*` removed: the first run had one failure in `claude-allowance.test.ts` (*shutdown cancels a native usage read without writing after closing*, a poll timing out under load; it passed 3 of 3 runs alone), and the next full run passed 635, skipped 5.

**Interrupted turns end `interrupted` (20 October 2026, stand-ins only).** Topsl interrupts a Claude Code turn by sending it `SIGINT`, for example when a loop is stopped or paused or a round is retired. When Claude Code then exits on that signal, or with exit code 130, before it reports a result, the adapter now reports the turn `interrupted` ([claude.ts](../packages/providers/claude.ts)), as Codex's protocol does. Until then every interrupted turn was reported as an unknown outcome. The runtime manager releases the turn's workspace lease only after it observes Claude Code's process group gone; otherwise the run becomes `uncertain` and keeps the lease. A turn stays `uncertain`, holding the workspace until the owner reconciles it, when Claude Code ignores the interrupt and later exits by itself, or when the stall deadline stops it. A result that arrived before the interrupt took effect keeps its outcome. The coordinator and the loop treat an interrupted member turn whose processes have stopped as ended: a stopped or paused round keeps it as stale history, and an open round records a failed contribution and retries the member within its retry budget. Verified in [claude-route.test.ts](../tests/claude-route.test.ts), *Claude Code turns Topsl interrupts*: an edit turn interrupted mid-stream ends `interrupted` with its process group absent and its lease released, and another writer then starts there; a stand-in that ignores `SIGINT` and exits with code 0 leaves the turn `uncertain`, the lease `uncertain` and the next writer refused (POSIX only). In [campaign-loops-state-service.test.ts](../tests/campaign-loops-state-service.test.ts), Stop with Recursive Looping turned off now reaches `stopped` with no uncertain run and no owner reconciliation. The campaign's adapter tests (CL-14 in [campaign-claude-codex.test.ts](../tests/campaign-claude-codex.test.ts), OPS-05 in campaign-loops-state-service.test.ts) now expect an interrupted continuous turn to end `interrupted`. On darwin-arm64, with this change's source on `c81d82f`: `npm run check` passed (typecheck; Vitest 82 files passed, 3 skipped, 1,122 tests passed, 17 expected fail, 5 skipped; `test:release` 18/18; `build` with its existing large-chunk warning), and `env -u ANTHROPIC_BASE_URL -u ANTHROPIC_API_KEY -u ANTHROPIC_AUTH_TOKEN npm run test:desktop -- scripts/desktop-loop-test.mjs` passed against the Codex stand-in, which does not exercise this Claude change. Not established: how live Claude Code exits on `SIGINT` (an interrupt has never been sent to a live turn, and any other exit leaves the turn `uncertain`), Windows (whether Node reports `SIGINT` for a child it terminates there is unverified), packaged builds and remote CI.


**Not established**

- Live evidence is one host, one Claude Code version (2.1.302), one Claude model (`claude-opus-5-5`) and one completed mixed loop on a one-line change. Coordinators of different providers disagreed on wording in every pass that reached child planning, and the completed run needed the procedure's owner branch choice. Interrupts were not tested live for Claude, the stall deadline has run only against stand-ins, Topsl does not bound a Claude turn that keeps generating (two live turns produced 128,000 output tokens), and the Applications controls were not driven on screen.
- No packaged build, Windows or Linux run, or remote CI covered this change. The Applications controls for connecting and qualifying a Claude runtime were not driven on screen.
- Build and review keeps Claude roles as native-terminal steps; the structured route there, native fan-out and interrupts remain unqualified for Claude.

## Comprehensive test campaign — 19 October 2026

The *Topsl Comprehensive Testing Plan* (359 cases, 14 journeys, 197 commands) was executed against `d4b788e` on darwin-arm64 only. Product code was not changed. Full results: the [campaign report](testing/TEST-REPORT.md), the [coverage register](testing/TEST-COVERAGE.md), the [defects and decisions](testing/TEST-DECISIONS.md) and the [phase state](testing/PHASE-STATE.md).

**Verdict:** qualification failed for this source, and the campaign is incomplete. Confirmed P0 defects include these:

- Stop is refused while Recursive Looping is turned off, yet runs continue (D-01).
- Concurrent publication confirmations write twice (D-02).
- Crash recovery after promotion leaves the child unsettled (D-03).
- The rolling allowance undercounts past 2,000 updates, and a crash double-charges turns (D-04, D-05).
- A failed managed interrupt skips cancellation cleanup (D-06).
- A Codex-targeted handoff can be sent to Claude (D-07).
- Secret-like replication inputs are accepted (D-08).

*Follow-up the same day:* D-01 to D-05 are fixed. Turning Recursive Looping off now pauses running loops and keeps Stop and Pause available; concurrent publication confirmations write once; a crash after promotion is settled on the next tick; the rolling allowance keeps every turn in its window; and a turn charge is one transaction. The disable policy, changes and verification (`npm run check` and the desktop loop journey) are in [the follow-up record](testing/TEST-DECISIONS.md#follow-up-fixes-d-01-to-d-05). The campaign verdict above is unchanged for the other defects.

**Established on darwin-arm64:**

- The clean baseline passed: 635 of 640 Vitest tests passed, with 5 opt-in skips. Release tests passed 18/0/0, and all six desktop harnesses passed.
- The lifecycle stress run passed 20/20 iterations, and the Round 2 stress run passed 6/6.
- No-inference probes of Codex 0.163.0 passed: project API, reader tools and model catalog.
- With the owner's sign-ins, a live Claude Code → Codex handoff passed. A live Codex qualification passed on retry after a first attempt timed out under load. A Claude `/usage` read passed.
- The packaged `Topsl-0.1.2-mac-arm64.zip` passed identity, native modules, terminal, companion CLI, vault-fault and v0.1.1/v0.1.2 profile-upgrade checks.

**Harness corrections:**

- `scripts/test.mjs` now drops the billing variables Topsl refuses. A session exporting `ANTHROPIC_BASE_URL` had failed 143 tests.
- `scripts/live-session.mjs` follows the Navigator's Atlas navigation; at `d4b788e` it failed before any model turn.
- The Windows paths of `tests/claude-route.test.ts` were reworked (CL-17, CL-18); they are unverified.

**Not established:**

- Intel Mac, Windows and Linux at campaign time. *Follow-up the same day:* remote CI on the merged fixes (`43977cb`) passed the full Vitest suite on all four platforms. Linux, Apple silicon and Windows passed every step. Intel's desktop journey hit the recurring confirmation-loss failure F-01. See the [CI follow-up](testing/TEST-REPORT.md#follow-up-fixes-and-four-platform-ci). F-01 was diagnosed and fixed on 20 October 2026 ([record](testing/TEST-DECISIONS.md#recurring-desktop-confirmation-loss-f-01)), and remote CI on the fix (`846e14c`) passed every step on all four platforms.
- The live Claude Build-and-review pairings, which need the owner to answer Claude Code's prompts during the run.
- Claude live qualification.
- Long soaks, screen-reader acceptance and real Gatekeeper first-open.

### Campaign defect repairs — 19 October 2026 follow-up

After the campaign, D-06, D-07, D-08, D-09, D-10 and D-12 were repaired on top of `5b5b0b4`, and each reproduction now passes as a plain test. The repairs, commands and results are in [Defect repairs](testing/TEST-DECISIONS.md#defect-repairs--19-october-2026-follow-up). In short:

- A failed managed interrupt during cancel still revokes the reader grant and cancels the workflow's checks (D-06).
- A reviewed handoff snapshot goes only to a Codex installation, and `handoff.sent` is recorded only after the runtime accepts the turn (D-07, D-10).
- Replication refuses nested `secret`/`passphrase` keys, `aws_secret_access_key`, password-bearing URLs, `.netrc` and `.git-credentials` (D-08).
- A long profile path no longer keeps the vault locked: the context socket moves to a short private folder, and a socket failure refuses only context sharing (D-09).
- The companion MCP server answers malformed JSON with `-32700` and oversized requests with `-32600` for their id (D-12).

The campaign verdict above remains a snapshot of `d4b788e`. The status of every other defect is kept in [TEST-DECISIONS](testing/TEST-DECISIONS.md).

### Campaign defect repairs — 20 October 2026 follow-up

D-11, D-17, D-18, D-19, D-20, D-21, D-22, D-23 and D-26 were repaired on top of `9a769e5`, and each reproduction now passes as a plain test. The repairs, the tests whose expectations changed, and the commands and results are in [Defect repairs — 20 October 2026 follow-up](testing/TEST-DECISIONS.md#defect-repairs--20-october-2026-follow-up). In short:

- The qualification also refuses another name for the system temporary folder, such as the macOS firmlink `/System/Volumes/Data/private/tmp`, by comparing device and inode (D-11).
- A handoff keeps the newest messages that fit its limits and drops the oldest first. The snapshot (`omissions`), its text and the handoff dialog say what was omitted or shortened (D-17).
- A `vault.json` holding `null`, `false`, `0` or other unknown content is refused and kept, never replaced with a new key (D-18).
- Configuration edits over 1,000,000 bytes are refused before anything is written, matching the read limit (D-20).
- Specialist ownership refusals name the offending paths (D-21).
- Approval summaries escape every Unicode `Bidi_Control` character, including U+061C (D-22).
- Expired replication approval previews, which hold full portable content, are removed at startup and before each new preview (D-23).
- On Windows, a Claude executable that Node refuses to launch (such as a `.cmd`) gives Topsl's sanitized account message (D-26). Only remote Windows CI covers this: run 39381532671 passed on all four platforms, and run 39387730675 passed again with D-19 included.
- *Owner decision, 20 October 2026:* finished tasks must not change. An accepted or cancelled task refuses every `task-transition`, including a same-state one that would only rewrite its detail, and nothing is recorded (D-19).

### Orchestration defect repairs — 20 October 2026 follow-up

D-13, D-14, D-16, D-24 and D-25 were repaired on top of `9a769e5`; each reproduction now passes as a plain test. Changes, decisions and verification (`npm run check` and the coordinator and loop desktop journeys, darwin-arm64) are in [Orchestration defect repairs](testing/TEST-DECISIONS.md#orchestration-defect-repairs--20-october-2026). In short:

- A coordinator status request never creates a goal; with no active goal it reports on the latest one (D-13).
- An active-role-count override must be a whole number from 3 to 64 and is refused with the reason before anything is stored (D-14).
- Loop model ranking keeps separate statistics for the same model ID on two providers (D-16).
- A monitoring policy with `initialSeconds` above `maxSeconds` is refused (D-24).
- An owner count above an owner maximum at the same scope is reported as a conflict that keeps the requested count (D-25).

D-15 (AUTO-06) is not a defect: the owner decided on 20 October 2026 that ranking on the conservative lower estimate is intended ([record](testing/TEST-DECISIONS.md#not-a-defect-intended-behaviour)).

### Live defect repairs — 20 October 2026 follow-up

The live runs of 20 October 2026 found D-27, D-28 and D-29 ([record](testing/TEST-DECISIONS.md#live-and-soak-follow-up--20-october-2026)). They were repaired on top of `8fa59ee`, each starting from a reproducing test. Changes, decisions and verification are in [Live defect repairs](testing/TEST-DECISIONS.md#live-defect-repairs--20-october-2026). In short:

- A long Claude reply streamed with partial messages no longer ends the turn `uncertain`. Partial fragments no longer count toward the parser's 20,000-identity cap; a window of recent fragment identities still catches replays and collisions, and message starts and all other records still count (D-28).
- A loop whose member turn is `uncertain` now shows the wait reason `reconciliation`, **Reconciliation needed** in the loop view, naming the member and its run until the owner reconciles it, as plan invariant 7 requires (D-29).
- A Plan-mode review's reply can again come from its transcript: Claude Code 2.1.302's `plan_mode`, `plan_mode_reentry` and `plan_mode_exit` attachments are recognized; other unknown kinds still fall back to paste (D-27).

These are verified with stand-ins, the loop fixture, the real service, and the transcript reader on the live run's own transcript. They are not yet re-verified in a live run.

**Streamed message writes (21 October 2026).** The runtime manager no longer rewrites a message's whole stored text for every streamed delta, which made a long reply's storage cost grow with the square of its length. A message's first delta is written at once; later text waits in memory and is written by a per-run timer (100 ms, growing with the draft's length to at most 1 s), by the item's final message, which replaces the draft exactly, and when the run ends, including when Topsl closes. Messages keep the 2,000,000-character bound. A crash mid-stream loses at most the last timer interval of the draft; the run becomes `uncertain` on restart as before. Verified with Claude and Codex stand-ins: 20,100 deltas now cost 3 writes instead of 20,100 ([record](testing/TEST-DECISIONS.md#streamed-message-writes--21-october-2026)). Not verified in a live run.

**Equivalent-plan reconciliation (21 October 2026).** Coordinators who propose the same work in different words no longer need an owner choice.

- **When proposals combine.** Proposals for one action key combine when they agree on the action's structure: kind, role, dependencies, permitted outputs and partition scopes.
- **How wording merges.** The merged action takes the first proposer's title, every distinct brief attributed to its proposers, and the union of acceptance criteria.
- **Endorsement.** The merged candidate is no member's exact proposal, so every member endorses it explicitly and may challenge it.
- **What still needs the owner.** A structural difference, or wording too long to merge within the action limits, is still a conflict that ends with the owner's choice.

Live loop passes 5 and 6 of 19 October and the 21 October live loop each needed that choice. Verified with stand-in tests, including the 21 October live sequence (CO-02b to CO-02d). Not re-run live, and proposals that name the same work under different keys are still unioned ([record](testing/TEST-DECISIONS.md#equivalent-plan-reconciliation--21-october-2026)).

The owner-set budget wording in the [Usage remaining](#usage-remaining--18-october-2026) entry above predates Recursive Looping. Loop child admission does wait on an exhausted owner budget; see the README and [Recursive Looping](Recursive_Looping.md).

## v0.1.3 release — 26 October 2026

Version 0.1.3 packages `main` at `9b491f1` (21 October 2026), whose **Compile Topsl** and **Round 2 lifecycle stress** runs passed on all four platforms, as a personal-pilot prerelease so the owner can test an installed build. The only source change is the version number in `package.json`, `package-lock.json` and the version strings Topsl reports to providers and release metadata. Notes: [v0.1.3](releases/v0.1.3.md). The [release run](https://github.com/Piore-Galore/Topsl/actions/runs/40356861900) on the `v0.1.3` tag (commit `be08898`) passed every job on its first attempt: tests, desktop acceptance smoke and packaging on macOS Apple silicon, macOS Intel, Windows x64 and Linux x64, extracted-bundle verification on both Macs, and checksum verification. It published the [v0.1.3 prerelease](https://github.com/Piore-Galore/Topsl/releases/tag/v0.1.3) at 17:02 UTC on 26 October 2026. That run is the evidence for this build; it does not add live provider, clean-machine or notarization evidence, and the gates above are unchanged.

## Coordinator conversations — 28 October 2026

- **Requested.** The owner asked for the experience to work like Claude Code projects with the coordinator, and chose a whole-shell change, one conversation per goal or loop, side panes with inline decision cards, and the existing Atlas look.
- **Implemented.** The sidebar lists projects with their coordinator conversations and what waits on the owner; selecting a project opens its New conversation page; goal and loop conversations have a transcript, the coordinators' turns, a pinned plan task list, a composer and one detail pane; follow-up messages steer the conversation's goal (`follow-up` routing); loop steering is recorded in the run's conversation; the open conversation is restored after restart. Details and sources: [Coordinator teams](Coordinator_Teams.md#follow-up-conversations-as-threads-28-october-2026); design: [§20.4](Topsl_Design.md#204-main-window).
- **Fixed in passing.** Single-goal messages could be posted into a loop's conversation (`conversations[0]`); findings shared one rationale field; **Stop everything** sat beside **Send**; the role editor could not be closed; loop export reported through `alert()`.
- **Verified** on macOS arm64 against stand-ins:

| Command (macOS 27.0.1 arm64, Node 26.0.0, Electron 44.4.5; branch `claude/coordinator-conversations` after `c6d8e38` plus the uncommitted screens) | Result |
| --- | --- |
| `env -u ANTHROPIC_BASE_URL npm run check` | Passed: typecheck; 1182 tests passed and 5 skipped in 86 files (3 skipped); 18 release checks; build. The existing renderer chunk-size warning remains |
| `env -u ANTHROPIC_BASE_URL npm run test:desktop` | Passed all four default journeys: main, coordinator, Atlas and loop |
| `env -u ANTHROPIC_BASE_URL node scripts/campaign-ui-test.mjs` | Passed 31 of 31 steps. A first run with `ANTHROPIC_BASE_URL` left set failed only UI-04, because Topsl refuses a native terminal in that environment |
| `node scripts/round2-ui-test.mjs` | Passed (run with `ANTHROPIC_BASE_URL` set; the fixture starts no provider) |
| `env -u ANTHROPIC_BASE_URL npm run test:desktop -- scripts/desktop-loop-test.mjs` | Passed again after the loop thread stopped listing the running iteration twice, the last renderer change |

- **Not established.** Live providers, Windows (the coordinator and loop journeys skip it), four-platform CI, packaged builds, and large projects or long conversations.

Follow-up, 28 October 2026: the branch was rebased onto `main` at `fa1d934`, after PR #34 (the role model picker, which this branch had carried as a local commit) and PR #35 (the decluttering pass) merged. The conflicts were the sidebar, the Coordination heading, `atlas.css` and this file. The conversation headers dropped their eyebrows to follow the [decluttering decision](Topsl_Design.md#201-visual-direction), and the journeys' sidebar helper now follows the app's media query instead of one `innerWidth` read ([test decision](testing/TEST-DECISIONS.md#coordinator-conversations-journey-names--28-october-2026)). Rerun on the same Mac:

| Command (rebased branch, same environment) | Result |
| --- | --- |
| `env -u ANTHROPIC_BASE_URL npm run check` | Passed: 1182 tests passed and 5 skipped; 18 release checks; build |
| `env -u ANTHROPIC_BASE_URL npm run test:desktop` | The first run failed in the Atlas journey and a second in the main journey, both in the sidebar helper (see the test decision). With the helper fixed, all four journeys passed. These are also the first Electron runs of PR #35's updated selectors, which its own record left unverified |
| `env -u ANTHROPIC_BASE_URL node scripts/campaign-ui-test.mjs` | Passed 31 of 31 steps |
| `node scripts/round2-ui-test.mjs` | Passed |

The boundaries above are unchanged.

Follow-up, 28 October 2026: CI on [PR #36](https://github.com/Piore-Galore/Topsl/pull/36) at `10177ea` passed every job on the first attempt.

| Platform | [Compile Topsl](https://github.com/Piore-Galore/Topsl/actions/runs/40667525072) | [Round 2 lifecycle stress](https://github.com/Piore-Galore/Topsl/actions/runs/40667524998) |
| --- | --- | --- |
| macOS Apple silicon | Vitest 1182 passed, 5 skipped; release 18/0; main, coordinator, Atlas and loop journeys passed | Passed |
| macOS Intel | Vitest 1182 passed, 5 skipped; release 18/0; main, coordinator, Atlas and loop journeys passed | Passed |
| Linux x64 | Vitest 1181 passed, 6 skipped; release 17/0; main, coordinator, Atlas and loop journeys passed | Passed |
| Windows x64 | Vitest 1065 passed, 122 skipped; release 17/0; main and Atlas journeys passed; coordinator and loop journeys skipped | Passed |

On Windows the Atlas journey ran, so the conversation sidebar and a goal conversation's pane rendered there. A goal or loop run through the screens did not, because those journeys need a shell wrapper; the loop journey's skip line is printed with the coordinator journey's wording. Four-platform CI is now established for this branch. Live providers, Windows conversation journeys, packaged builds, and large projects or long conversations remain open.

## Native Topsl sessions — agreed plan, 29 October 2026

The owner chose persistent sessions across goals, peer coordinators, automatic team creation that can start work within existing permissions, model-and-instructions agent assignments, discussion alongside work, and queued goals. The [native-session plan](Native_Sessions_Plan.md) records the experience, service changes, compatibility defaults, and required validation; the [design](Topsl_Design.md#204-main-window) links this agreed target.

**Status:** Plan saved; implementation has not begun for this follow-up. This documentation-only save changes no application behavior and establishes no new runtime, Electron, live-provider, CI, or packaged-platform acceptance. The 28 October conversation evidence above retains its original scope.

Follow-up, 29 October 2026: the plan was reviewed and implemented the same day; see [Native Topsl sessions — 29 October 2026](#native-topsl-sessions--29-october-2026).

## Native Topsl sessions — 29 October 2026

**What changed.** The [native-session plan](Native_Sessions_Plan.md) is implemented on branch `claude/native-sessions` after `f84dd87`; its [review](Native_Sessions_Plan.md#review-29-october-2026) records the decisions the plan left open, and its [implementation record](Native_Sessions_Plan.md#implementation-record-29-october-2026) maps each part to its source. A persistent session (`orch-session`, keyed by its conversation) now holds a revisioned configuration, an ordered work queue, the active work, the latest accepted result and what waits on the owner. Every session message runs a `session-v1` intake by all selected coordinators, with peer endorsement, one reconciliation round and the owner's choice when they still disagree. New work runs one goal at a time, each continuing from the accepted result through a Topsl-owned copy. Session role settings sit between captured project defaults and goal overrides; automatic team choices fill only open fields and apply at round boundaries. Conversations from before sessions are backfilled as legacy sessions without rewriting their history, and saved `goal:` thread IDs open them. The screens add the New session page with the combined coordinator picker and team setup, the session view with **Auto / Discuss / Work**, **Target**, **Contributions**, session controls and the **Team** and **Work** panes, sessions in the sidebar, and **Provider tools** for direct Claude Code and Codex sessions.

**Defect found during validation.** In zod 4, `.partial()` still fills field defaults, so a `session-update` that changed only roles reset the session's coordinators to one Auto coordinator. The Electron session journey caught it (its third message was answered by `coordinator-auto-1`); the commands now use `sessionConfigurationPatchSchema`, and `a command that changes one field keeps the others` parses the command through `commandSchema`. The same zod behavior applies to the existing `loop-policy-update` and to role groups' `completion` field; that predates this change and is not addressed here.

Follow-up, 29 October 2026: both are fixed separately; see [Partial updates keep unsent fields — 29 October 2026](#partial-updates-keep-unsent-fields--29-october-2026).

**Verification (macOS 27.0.1 arm64, Node 26.0.0, Electron 44.4.5; branch `claude/native-sessions` after `f84dd87`, uncommitted).** Fixture and stand-in evidence only.

| Command | Result |
| --- | --- |
| `npm test -- tests/native-sessions.test.ts` | Passed, 23 tests: composer-mode bounds, peer decisions (agreement, clarify, reconcile, alternatives, largest group leads), stale answers, bounded context; discussion without a goal and its thread listing; a clarifying question that starts nothing; duplicate message commands; one goal at a time with the second continuing from the accepted result and its coordinators reading it; a stopped goal adding nothing; two coordinators on two providers with shared wording; conflicting coordinators reconciling once then the owner choosing; a challenged decision reconciled before acting; an automatic team with provider-qualified models, a refused cross-provider model, a session-owned role hidden from another session, and explanations; owner settings over automatic ones and saving a role as a project default; captured versus live project defaults; an unavailable pinned coordinator and its explicit fallback; a custom team asking for configuration then running; a one-field command keeping the others; configuration waiting for the round boundary; Work-mode steering and session stop; pause and resume; restart adopting a recorded launch; legacy backfill without rewriting history and resolving `goal:` IDs |
| `env -u ANTHROPIC_BASE_URL npm run check` | Passed: typecheck; 1205 tests passed and 5 skipped in 87 files (3 skipped); 18 release checks; build. The existing renderer chunk-size warning remains |
| `env -u ANTHROPIC_BASE_URL npm run test:desktop` | Passed all five default journeys: main, coordinator, Atlas, loop and session. An earlier full run failed the Atlas journey once on a navigation race after its zoom reset, which passed alone; the sidebar helper now retries that click ([TEST-DECISIONS](testing/TEST-DECISIONS.md#native-sessions-journey-names--29-october-2026)), and the next full run passed |
| `env -u ANTHROPIC_BASE_URL node scripts/campaign-ui-test.mjs` | Passed 31 of 31 steps with the renamed labels |

The [session journey](../scripts/desktop-session-test.mjs) creates a session with two pinned Codex stand-in coordinators from the picker, answers a **Discuss** message with one shared response and two attributed contributions and no goal, lists the discussion-only session in the sidebar, turns a **Work** message into the session's goal, pins **Reviewers** in the Team pane and sees it applied at the round boundary, accepts the goal through the native dialog, continues a second goal from the accepted result with the project folder unchanged, checks one heading and no horizontal overflow in Night and Paper at 1280 × 900 and 560 × 720, stops the session, and restores the session, transcript, queue and accepted result after a restart. The coordinator journey now runs its UI-01, acceptance, UI-02 and restart steps through a session. Screenshots are written to `test-results/sessions/` and are not committed.

The label renames in [live-session.mjs](../scripts/live-session.mjs) (it needs the owner's accounts) and [campaign-packaged-test.mjs](../scripts/campaign-packaged-test.mjs) (it needs a packaged build) were made but not run.

**Not established:** live Claude Code and Codex routes for sessions (the plan's live validation), remote CI on the four platforms, Windows session and coordinator journeys (they skip without a shell wrapper), packaged builds, many sessions or long conversations, and a loop starting from a session's accepted result.

Follow-up, 29 October 2026: CI on [PR #38](https://github.com/Piore-Galore/Topsl/pull/38) at `42234d0` passed every job on the first attempt.

| Platform | [Compile Topsl](https://github.com/Piore-Galore/Topsl/actions/runs/40744554491) | [Round 2 lifecycle stress](https://github.com/Piore-Galore/Topsl/actions/runs/40744554458) |
| --- | --- | --- |
| macOS Apple silicon | Vitest 1205 passed, 5 skipped; release 18/0; main, coordinator, Atlas, loop and session journeys passed | Passed |
| macOS Intel | Vitest 1205 passed, 5 skipped; release 18/0; main, coordinator, Atlas, loop and session journeys passed | Passed |
| Linux x64 | Vitest 1204 passed, 6 skipped; release 17/0; main, coordinator, Atlas, loop and session journeys passed | Passed |
| Windows x64 | Vitest 1088 passed, 122 skipped; release 17/0; main and Atlas journeys passed; coordinator, loop and session journeys skipped | Passed |

On Windows the session journey skipped because it needs a shell wrapper, like the coordinator and loop journeys (the loop journey's skip line still uses the coordinator journey's wording). Four-platform CI is now established for this branch. Live providers, Windows session and coordinator journeys, packaged builds, many sessions or long conversations, and a loop starting from a session's accepted result remain open.

Follow-up, 29 October 2026: those items were addressed the same day; see [Native session follow-up — 29 October 2026](#native-session-follow-up--29-october-2026).

## Native session follow-up — 29 October 2026

**What changed.** After [PR #38](https://github.com/Piore-Galore/Topsl/pull/38) merged, branch `claude/session-gaps` closes the gaps listed above ([plan follow-up](Native_Sessions_Plan.md#follow-up-29-october-2026)):

- **Loops in a session start from its accepted result.** `captureBase` copies the session's latest accepted result as checkpoint 0, with the project folder kept as the publication base ([Recursive Looping §18](Recursive_Looping.md#18-loops-in-native-sessions-29-october-2026)).
- **Long conversations.** An intake reads the conversation's latest 12 messages through the store's conversation index instead of every message in the project, and refers to the earlier range by sequence; intakes are read per conversation.
- **Windows journeys.** The session, coordinator and loop journeys have a compiled launcher stand-in on Windows, which Topsl connected to in CI; they still skipped there at the time, because Topsl's runtime qualification ran on macOS and Linux only, so Windows had no qualified coordinator (*follow-up the same day:* [Runtime qualification on Windows](#runtime-qualification-on-windows--29-october-2026)) ([TEST-DECISIONS](testing/TEST-DECISIONS.md#session-journeys-on-windows-and-on-the-package--29-october-2026)). Coordinated sessions on Windows remain unsupported until qualification runs there.
- **Packaged runs.** `TOPSL_PACKAGED_APP` runs the session journey against the unpacked package, and CI runs it after packaging (it skips on Windows, as above).
- **Live procedure.** `node scripts/live-loop.mjs --codex <path> --claude <path> --claude-model <id> --session` runs Run S, a native session with real coordinators.

**Defects found and fixed.**

| Found by | Defect | Fix |
| --- | --- | --- |
| Live run 1 | A Claude Code coordinator has no file tools in a read-only turn. Asked about the project, Claude Opus 5.5 wrote invented tool calls and invented file contents (`src/value.ts`, `math.ts`) as text; the first answer was rejected, and the second kept writing for more than 10 minutes, so the intake never finished | Claude coordinator and information turns get Topsl's read-only candidate reader on their copy when a qualification observed it for that runtime and model (`launch` in [runtime-driver.ts](../packages/orchestration/runtime-driver.ts)); the intake prompt says the folder is a read-only copy and forbids describing unread files or writing tool calls as text |
| Live run 2 | Both coordinators wrote a sentence as an existing role's `purpose`, which the `session-v1` contract allows only as `implementation`, `information` or `candidate-review` for a new role; the Work message's intake failed | The intake prompt spells out each team field and its values ([session-contracts.ts](../packages/orchestration/session-contracts.ts)) |
| Packaged journey (Linux CI, then macOS) | Every coordinated goal stopped after its work round: integration captured a Topsl-owned folder inside a Git checkout (the journey's profile is under the repository's `node_modules/.cache`; a home folder kept in Git would do the same), and capture refused it as not the checkout root. The error was invisible because the service's background tick drops errors | Captures of Topsl-owned copies pass `owned`, which ignores Git around a folder without its own `.git` ([candidates.ts](../packages/workflows/candidates.ts)); a goal whose tick throws now records "Topsl could not advance this goal and will retry: …" ([engine.ts](../packages/orchestration/engine.ts)) |

**Verification (macOS 27.0.1 arm64, Node 26.0.0, Electron 44.4.5).**

| Command | Result |
| --- | --- |
| `env -u ANTHROPIC_BASE_URL npm test` (with `npm run typecheck` and `npm run test:release`) | Passed: 1210 tests and 5 skipped in 87 files (3 skipped); 18 release checks |
| New tests | `a loop in a native session starts from the session's accepted result, not the project folder` and the Claude reader assertion in [loop-service.test.ts](../tests/loop-service.test.ts) (the reader assertion fails without the driver change); `checkpoint 0 can copy an accepted result instead of the folder…` in [loop-checkpoints.test.ts](../tests/loop-checkpoints.test.ts); `many sessions in one project stay separate, and a long conversation's context reads only its latest messages` (30 sessions; 403 messages) and the intake prompt test in [native-sessions.test.ts](../tests/native-sessions.test.ts); `a Topsl-owned copy inside another Git checkout…` in [candidate-manifests.test.ts](../tests/candidate-manifests.test.ts) |
| `node scripts/desktop-session-test.mjs`, `desktop-coordinator-test.mjs`, `desktop-loop-test.mjs` | Passed with the shell-wrapper stand-in |
| `npm run package`, then `TOPSL_PACKAGED_APP=release node scripts/desktop-session-test.mjs` | Passed against `release/mac-arm64/Topsl.app` (ad-hoc signed, 0.1.3) with Chromium's mock keychain. Without it, the packaged app stopped at startup on this Mac, apparently waiting on a keychain prompt |

**Remote CI (29 October 2026, PR [#40](https://github.com/Piore-Galore/Topsl/pull/40) at `6e9d43b`, after merging `main` with PR #39).** "Compile Topsl" ([run 40811780115](https://github.com/Piore-Galore/Topsl/actions/runs/40811780115)) and "Round 2 lifecycle stress" ([run 40811780095](https://github.com/Piore-Galore/Topsl/actions/runs/40811780095)) passed on macOS Apple silicon, macOS Intel, Windows x64 and Linux x64. The packaged session journey passed against the unpacked package on both Macs and on Linux (`release/linux-unpacked/topsl` under `xvfb-run`). On Windows the session, coordinator and loop journeys, packaged or not, logged the qualification skip above, so CI establishes nothing about coordinated sessions there. An earlier run at `e470c3e` failed on Windows, before the journeys skipped for that reason, and on macOS Intel in the existing terminal stand-in step of `desktop-test.mjs`, which this change does not touch and which passed in this run.

**Live run (29 October 2026, after the owner asked to continue with the open items).** `node scripts/live-loop.mjs --codex /opt/homebrew/bin/codex --claude /opt/homebrew/bin/claude --claude-model claude-opus-5-5 --session --max-turns 30` at `1091630`, from a clean checkout with a disposable profile. Codex CLI 0.163.0 (`gpt-6.1-sol`) and Claude Code 2.1.305 (`claude-opus-5-5`), each under the owner's native subscription sign-in. The turns counted against both accounts' usage. The report stays in `test-results/live-session-run/` and is not committed.

| Step | Observed |
| --- | --- |
| Qualification | Codex qualified for coordinator, information and implementation purposes; its candidate reader was not qualified, so Codex could not review. Claude Code passed all seven observations (structured turn, read-only, workspace write, candidate reader, fresh session, native subscription, process lifecycle) |
| Discuss message | Both peer coordinators (`coordinator-codex`, `coordinator-claude`) returned valid `session-v1` answers; the intake was decided as a reply with no reconciliation, and no work was queued |
| Work message | Both coordinators answered `new-work`; the intake acted without reconciliation or an owner choice. The automatic team added one implementer ("One implementer can make and verify this single-line change.") |
| Session goal | Codex implemented and Claude reviewed (Codex was not eligible to review); the goal reached **Awaiting acceptance** with no findings and was accepted through the native dialog. The project folder still read `export const value = 1;` |
| Loop in the session | Its setup conditions included "Starts from the session's accepted result…". Iteration 1 was promoted after 6 member turns (Claude coordinator, Codex implementer, Claude reviewer and researcher), iteration 2 found no work, and the run completed. Publication wrote `// Edited by a Topsl loop.` above `export const value = 2;`, so the loop's work and the session's unapplied result reached the folder together (`M value.ts`) |
| Session afterwards | Queue `goal:accepted`, then the loop (recorded as `stopped`; completed loops are now recorded as `completed`, see below); the accepted result is the loop's checkpoint |

Two earlier passes, run before the fixes above and also live, stopped at the defects they found: pass 1 at the Claude coordinator's invented reads, pass 2 at the team-field contract. Their reports are in `test-results/live-session-run-1/` and `-2/`.

The run showed one more defect, fixed after it: a session recorded a completed loop's work item as `stopped`. `sync` in [session-engine.ts](../packages/orchestration/session-engine.ts) now records `completed`, tested by `a loop in the session settles as completed or stopped…` in [native-sessions.test.ts](../tests/native-sessions.test.ts).

This is one bounded run on one host with one small project. It does not establish larger teams, reconciliation or owner choices between real coordinators, long live conversations, or Codex as a reviewer.

## Partial updates keep unsent fields — 29 October 2026

**What was wrong.** In zod 4, `schema.partial()` still fills field defaults: `z.object({a: z.number().default(1), b: z.number().default(2)}).partial().parse({a: 5})` returns `{a: 5, b: 2}`. Two commands relied on `.partial()` meaning "only the fields given", as `session-update` did before [Native Topsl sessions](#native-topsl-sessions--29-october-2026):

| Command field | Effect before the fix |
| --- | --- |
| `loop-policy-update` `policy` (`loopPolicySchema.partial()`) | Every unsent policy field arrived with its default and replaced the stored value. On a started run any one-field update was refused, because the default `checks: []` counts as changing the protected protocol (reproduced on `main` at `2faae6b`). By reading the code: on an unstarted run it would reset the automatic-check grant, provider exclusions, bounds, allowances and the other settings, and every update looked like lifting provider exclusions, so the desktop asked for native confirmation each time. |
| Role settings `completion` (`completionPolicySchema.partial()`), used by `orchestration-group-set`, `orchestration-policy-set`, `loop-override-set` and session roles | A scope that set one completion field, such as the threshold, stored every completion field. `effectiveGroup` then let those defaults override what broader scopes set (for example a project's `retriesPerMember: 3` fell back to 1 under a goal that set only the threshold), and a same-scope merge overwrote the fields set earlier. |

Supervisor and membership tests passed hand-written partial objects without going through `commandSchema`, so they did not catch it.

**Fix.** `optionalFields` ([patches.ts](../packages/domain/patches.ts)) makes a shape's fields optional and drops their defaults. `loopPolicyPatchSchema` and `applyLoopPolicyPatch` ([recursive-loops.ts](../packages/domain/recursive-loops.ts)) replace the partial policy: unsent fields keep their stored values, group fields such as `iteration.maxTurns` merge one level deep, and the merged policy is validated as a whole in `updatePolicy` and `authorityReview` ([Recursive Looping §19](Recursive_Looping.md#19-policy-updates-keep-unsent-fields-29-october-2026)). `completionPolicyPatchSchema` ([role-groups.ts](../packages/domain/role-groups.ts)) replaces the partial completion, so an unsent completion field defers to a broader scope ([Coordinator teams](Coordinator_Teams.md)). `loop-create` is unchanged: a new run has nothing to reset.

**Stored records.** Not migrated and their meaning is unchanged. Policy records are complete settings. Role-group revisions written before this fix carry every completion field, the given ones and the defaults alike, and still override broader scopes with all of them; the stored values cannot tell which fields the owner meant. A new revision at that scope stores only the fields it sends.

**Verification (macOS 27.0.1 arm64, Node 26.0.0, Electron 44.4.5; branch `claude/partial-update-defaults` from `2faae6b`).** Fixture tests only; no Electron journey, live provider, CI or packaged build was run for this change.

| Command | Result |
| --- | --- |
| `npm test -- tests/campaign-loops-state.test.ts tests/campaign-teams-auto.test.ts -t "only the fields\|changes only the fields\|keeps its meaning"` | Passed, 4 tests: *a one-field command keeps the run's other settings, including grouped fields* and *the monitoring delay rule applies to the merged settings* (loop policy on a started run); *a completion field set at one scope keeps what broader scopes and earlier merges set* and *a stored revision written with every completion field keeps its meaning* (role groups). Each parses its commands through `commandSchema` |
| The same command with the four source files restored from `2faae6b` | 3 failed, 1 passed: the three command tests fail on the filled defaults; the stored-revision test passes on both, as intended |
| `npm run check` | Passed: typecheck; 1209 tests passed and 5 skipped in 87 files (3 skipped), the 1205 of [Native Topsl sessions](#native-topsl-sessions--29-october-2026) plus these 4; 18 release checks; build. The existing renderer chunk-size warning remains |

## Runtime qualification on Windows — 29 October 2026

**Change.** `runCodexQualification` ([qualification.ts](../packages/providers/qualification.ts)) no longer refuses Windows. Its two sandbox probes, printing a word and writing a file, are built by `probeCommand`:

| Platform | Probe command | Folder paths the probes accept |
| --- | --- | --- |
| macOS, Linux | `/bin/sh -c 'printf %s "$1"'` (and `… > "$2"`), values as positional arguments, as before | Letters, digits, space, `.`, `_`, `-`, `/` |
| Windows | `%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe -NoLogo -NoProfile -NonInteractive -EncodedCommand …`: `[Console]::Out.Write(…)` or `[IO.File]::WriteAllText(…)` inside `try`/`catch`, which exits 1 on failure. Values are single-quoted PowerShell literals with every quote PowerShell ends a literal at doubled; no `cmd.exe` or C runtime parses them | The same, plus a drive letter and `\` |

Everything else in the suite is unchanged: each probe still passes only when Topsl's own check of the folder confirms the expected state, so a sandbox that does not hold fails the probe as `unsupported`.

**Why.** Coordinated sessions, goals and loops need a qualified coordinator, so the refusal left them unavailable on Windows, and the session, coordinator and loop journeys skipped there ([Native session follow-up](#native-session-follow-up--29-october-2026)). The refusal existed only because the probes were POSIX shell commands.

**Tests.**

- *the sandbox probes are POSIX shell commands on macOS and Linux and encoded Windows PowerShell commands on Windows* ([runtime-qualification.test.ts](../tests/runtime-qualification.test.ts)) checks both forms on every platform, including a path and content with straight and typographic quotes, and reads them back through the stand-in's parser ([probe-command.cjs](../tests/fixtures/probe-command.cjs)).
- *on Windows the probe commands print, write exactly, and exit 1 when a write fails* runs the real Windows PowerShell commands on Windows only, outside any sandbox.
- The qualification stand-in ([codex-qualify.cjs](../tests/fixtures/codex-qualify.cjs)) accepts both forms. The qualification tests that run it with Node directly now run on Windows as well: 8 in runtime-qualification.test.ts, and CQ-02, CQ-03/CQ-04, CQ-06 and the quoting refusal in [campaign-claude-codex-qualification.test.ts](../tests/campaign-claude-codex-qualification.test.ts). Their command assertions compare against this platform's `probeCommand`. The platform-stubbed test that pinned the Windows refusal was removed, and a temporary-folder refusal check now runs on every platform. Tests that launch a `#!/bin/sh` stand-in, and the POSIX alias list of temporary folders, still skip on Windows ([TEST-DECISIONS](testing/TEST-DECISIONS.md#runtime-qualification-on-windows--29-october-2026)).
- The session, coordinator and loop journeys no longer skip on Windows; their stand-in there is the compiled launcher ([desktop-stand-in.mjs](../scripts/desktop-stand-in.mjs)). On the first Windows CI run of this change (`aef591a`) the coordinator journey qualified the Codex stand-in and then failed at the Claude usage card, which stayed "Not reported". Until the [follow-up below](#follow-up-claude-usage-read-on-windows--29-october-2026), it recorded that card on Windows instead of asserting it. The workflow-team part of `desktop-test.mjs` still uses a shell-wrapper stand-in and runs on macOS and Linux only.

**Verification (macOS 27.0.1 arm64, Node 26.0.0, Electron 44.4.5; branch `claude/windows-qualification` from `8ef954c`).**

| Command | Result |
| --- | --- |
| `npm run typecheck` | Passed |
| `env -u ANTHROPIC_BASE_URL npm test` | Passed: 1216 tests and 6 skipped in 87 files (3 skipped) |
| `npm run test:release` | Passed: 18 checks |
| `npm run build`, then `node scripts/desktop-session-test.mjs`, `desktop-coordinator-test.mjs`, `desktop-loop-test.mjs` | Passed on macOS with the shell-wrapper stand-in |

Nothing above ran on Windows; the Windows evidence is the remote CI below.

**Remote CI (29 October 2026, PR [#41](https://github.com/Piore-Galore/Topsl/pull/41) at `b2bb8da`).** "Compile Topsl" ([run 40841110187](https://github.com/Piore-Galore/Topsl/actions/runs/40841110187)) and "Round 2 lifecycle stress" ([run 40841110179](https://github.com/Piore-Galore/Topsl/actions/runs/40841110179)) passed on all four runners: macOS Apple silicon, macOS Intel, Windows x64 and Linux x64. On Windows x64:

| Step | Result |
| --- | --- |
| `npm run check` | Passed: 1120 tests and 102 skipped in 90 files (4 skipped), including runtime-qualification.test.ts (16 tests, 4 skipped) and campaign-claude-codex-qualification.test.ts (23 tests, 9 skipped) |
| `npm run test:desktop` | Passed: the desktop journey, encrypted restart persistence, the coordinator journey, the atlas, the loop journey and the session journey. The coordinator, loop and session journeys qualified the compiled launcher stand-in as a Windows coordinator |
| `node scripts/desktop-session-test.mjs` against `release\win-unpacked\Topsl.exe` | Passed: the session journey on the packaged app |
| Round 2 lifecycle stress | Passed: 20 of 20 iterations, each 33 tests and 2 skipped |

The coordinator journey logged the Claude usage card after **Refresh from Claude** as "Read failed … Claude did not return a supported /usage display", so at that commit the native `/usage` read still failed on Windows (diagnosed and fixed in the follow-up below). Earlier Windows runs of this change failed at that card (`aef591a`, `35aeb5f`); a macOS Apple silicon failure at `378dd08` is the xterm read described in [TEST-DECISIONS](testing/TEST-DECISIONS.md#runtime-qualification-on-windows--29-october-2026). This is CI against stand-ins; it does not qualify a live Codex or Claude runtime on Windows.

**Not established.**

- **Live Codex on Windows.** No live Codex runtime has been qualified on Windows. Whether Codex's sandbox runs Windows PowerShell under `command/exec`, and whether its read-only and workspace-write policies confine those writes there, is what a live qualification would observe; the probes fail closed if it does not.
- **Temporary folder aliases on Windows.** The temporary-folder refusal is tested on Windows only for `os.tmpdir()` and a folder inside it, not for aliases such as 8.3 short names or junctions.
- **Claude usage reads on Windows (as of `b2bb8da`; see the follow-up below).** Reading Claude Code's native `/usage` display through a stand-in had never run on Windows (the usage journey skipped there because its stand-in was a shell wrapper). Its first Windows run, in the coordinator journey, did not report usage, and on the run at `35aeb5f` the card still read "Reading…" 20 seconds after the click, inside the reader's 25-second timeout. At `b2bb8da` the read ended as "Read failed": Claude did not return a supported `/usage` display.
- **Claude coordinators on Windows.** How Claude Code exits on Topsl's interrupt there is unverified, so an interrupted Claude turn may end `uncertain` and need reconciliation ([Claude structured route](#claude-structured-route--19-october-2026)).
- **Process cleanup on Windows.** Topsl stops a runtime by a Windows process-tree kill and observes its CIM descendants, not a process group ([process-lifecycle.ts](../packages/runtime/process-lifecycle.ts)); live coverage of this is thin.

### Follow-up: Claude usage read on Windows — 29 October 2026

**Cause.** The Windows pseudoconsole (ConPTY) repaints the reader's terminal cell by cell, and the parser read cursor commands as line breaks. The `/usage` heading therefore arrived as "Current ses" and "sion", and no display was found. The compiled launcher's handle passing and `claude auth status` through it were ruled out. The fix: the reader now parses the screen a terminal shows, and the stand-in's repaint no longer leaves residue on that screen ([Claude usage reading follow-up](#claude-usage-reading--19-october-2026)).

**Tests.** The coordinator journey asserts the Claude usage read on Windows again. `desktop-usage-test.mjs` uses the compiled launcher on Windows and is now in `npm run test:desktop`'s default list ([TEST-DECISIONS](testing/TEST-DECISIONS.md#claude-usage-read-on-windows--29-october-2026)).

**Verification (macOS 27.0.1 arm64, Node 26.0.0, Electron 44.4.5; branch `claude/windows-claude-usage` from `3adca67`).**

| Command | Result |
| --- | --- |
| `npm run typecheck` | Passed |
| `env -u ANTHROPIC_BASE_URL npm test` | Passed: 1218 tests and 6 skipped in 87 files (3 skipped) |
| `npm run build`, then `env -u ANTHROPIC_BASE_URL npm run test:desktop -- scripts/desktop-usage-test.mjs scripts/desktop-coordinator-test.mjs` | Both journeys passed on macOS with the shell-wrapper stand-in |

Nothing above ran on Windows; the Windows evidence is the remote CI below.

**Remote CI (29 October 2026, PR [#42](https://github.com/Piore-Galore/Topsl/pull/42) at `486c37e`).** "Compile Topsl" ([run 40857439251](https://github.com/Piore-Galore/Topsl/actions/runs/40857439251)) and "Round 2 lifecycle stress" ([run 40857439315](https://github.com/Piore-Galore/Topsl/actions/runs/40857439315)) passed on all four runners: macOS Apple silicon, macOS Intel, Windows x64 and Linux x64. On Windows x64:

| Step | Result |
| --- | --- |
| `npm run check` | Passed: 1122 tests and 102 skipped in 90 files (4 skipped), including claude-allowance.test.ts (21 tests, 4 skipped: the opt-in live read and the three integration tests that launch a `#!/bin/sh` stand-in) |
| `npm run test:desktop` | Passed: the desktop journey, encrypted restart persistence, the coordinator journey with its Claude usage assertions, the atlas, the loop journey, the session journey, and the Claude usage journey (refresh, three windows, reset labels, failed-read retention and retry) through the compiled launcher |
| `node scripts/desktop-session-test.mjs` against `release\win-unpacked\Topsl.exe` | Passed |
| Round 2 lifecycle stress | Passed: 20 iterations |

This is CI against stand-ins; no live Claude Code ran on any platform.

## Session-first cleanup and CLI-only integration — 30 October 2026

**Change.** The [session-first UX cleanup and CLI-only integration plan](UX_Cleanup_Plan.md) is implemented as reviewed there ([review](UX_Cleanup_Plan.md#review-30-october-2026), [implementation record](UX_Cleanup_Plan.md#implementation-record-30-october-2026)):

- **Navigation.** Sessions are the workspace. The sidebar holds New session, Projects, the project tree with a per-project menu (All sessions, Project settings, Provider tools, Advanced workflows), Providers and Settings. A project opens at its last viewed session, else its newest, else New session (`navigation-query { projectId }`). All sessions pages and searches every session and standalone loop (`project-threads-page`). Retired destinations open their replacements.
- **Sessions.** New session puts the message box first with one Auto coordinator and an Automatic team summarized; models, team, goal kind and checks are explicit controls. A session's detail panes are Work, Team and Results; goal cards keep only a team line and the decisions waiting on the owner. Successful freshness lines, the permanent "Ready" status and the vault line are gone.
- **Retirement.** Providers lists the Codex and Claude Code CLIs only. Desktop installation detection, bundle scanning, release checks, installers, launches and folder deep links, automatic project discovery, Codex project-registry synchronization and history-source observation are removed. Projects are a local catalog. An upgrade migration keeps projects, names, order, trust and history, and retires discovery, synchronization, desktop installations and pending desktop operations ([Local projects](Project_Synchronization.md#upgrade-from-an-earlier-profile)).
- **Imports.** Settings → Imports previews and commits one exported file; Continue in Topsl opens New session with the import attached. The session freezes one excerpt that its intake, goal planning, work, review and loop prompts carry as labelled reference.
- **Loops.** Work → Create loop adds a draft to the session's queue. A loop starts only while its session runs and when it is first in the queue with nothing running; session Pause, Resume and Stop reach loops; removing a draft or stopping the session stops drafts; admission and controls are serialized per session and reconciled after a restart.

**Verification.** See the [plan's validation record](UX_Cleanup_Plan.md#validation-30-october-2026) for the commands run and their results, and its [CI follow-up](UX_Cleanup_Plan.md#ci-follow-up-30-october-2026) for GitHub's first run on `bb98fa5`, its failures on macOS Apple silicon and Windows x64, and the running loop missing from Work that pull request 42's run exposed, with their fixes.

**Not established.** No live Codex or Claude Code route ran this change. Packaged builds and other platforms ran it only in the pull request's CI ([CI follow-up](UX_Cleanup_Plan.md#ci-follow-up-30-october-2026)). Screen-reader and IME acceptance remain open as before. The auxiliary harnesses `scripts/campaign-ui-test.mjs` and `scripts/campaign-packaged-test.mjs` still exercise retired screens (discovery, Applications, the Overview tool) and were not updated or run; their earlier results keep their dated scope.

*Follow-up, 4 November 2026 (comprehensive campaign, harness worker W1):* the auxiliary harnesses now exercise the session-first screens. They ran on macOS arm64 at `5d39db1` plus the harness changes, with local stand-ins only; these are synthetic-fixture and local-package results, not live-provider, CI or release qualification.

| Harness | Change | Result |
| --- | --- | --- |
| [campaign-ui-test.mjs](../scripts/campaign-ui-test.mjs) | Drives New session, the project menu, Providers and Settings; retired steps (Overview, Synchronization, Applications discovery, Ready, the "current" freshness label, project discovery, Open folder) stay as `retired` records with their reasons and replacements; saved legacy destinations are checked after a reload | 33 passed, 7 retired, 3 known product defects (a freshness banner shown twice in Advanced workflows → Activity, an internal command name in the pending line, schema backups of a new empty database), 0 failed |
| [round2-ui-test.mjs](../scripts/round2-ui-test.mjs) | Asserts the Advanced workflows heading and uses its Section tabs | Passed after that fix (first run failed on the old Tasks heading) |
| [desktop-usage-test.mjs](../scripts/desktop-usage-test.mjs) | None | Passed |
| [campaign-packaged-test.mjs](../scripts/campaign-packaged-test.mjs), [campaign-upgrade-profile.mjs](../scripts/campaign-upgrade-profile.mjs) | Target the 0.1.3 package and today's screens; every launch runs under a Seatbelt profile that refuses outbound traffic except loopback, with Chromium's sandbox off and its mock keychain; `prepare-old` builds v0.1.2/v0.1.3 from their tags, which write the earlier profiles in isolated test profiles | identity, native, vaultfaults, longpath, removal, faults, restore, upgrade-v012 and upgrade-v013 passed (v0.1.3 with project discovery on plus synthetic desktop records, checked against the retirement migration); the OS-keychain vault, disk-full and schema-1 restore cases are blocked by design |

The package was built offline with `npm run package -- --mac --arm64 -c.electronDist=node_modules/electron/dist`: plain `npm run package` fetches Electron's `SHASUMS256.txt` from GitHub even with a cached Electron download. Run logs and screenshots are in the campaign's untracked evidence folder, `test-results/agent-testing/2026-11-04-comprehensive/w1-harnesses/` in the main checkout.

## Development watch mode — 3 November 2026

**Change.** `npm run dev` now runs [scripts/dev.mjs](../scripts/dev.mjs) instead of `npm start`. The script builds Topsl once, launches Electron on `dist/` and then watches the source. esbuild watches the main process, preload, service worker and companion CLI. Each rebuild restarts Electron with SIGTERM, which quits through `app.quit()` and Topsl's `before-quit` shutdown. Vite watches the renderer. Each renderer rebuild touches a file named by `TOPSL_DEV_RELOAD_FILE`. The main process polls that file and calls `reloadIgnoringCache()` on the window. The main process honours the variable only when `app.isPackaged` is false. A failed bundle holds restarts until it builds again. The build options moved to [scripts/build-config.mjs](../scripts/build-config.mjs), which `scripts/build.mjs` and the watch script share, so both produce the same `dist/`. The renderer still loads from the same `file://` URL with the same CSP, navigation block and IPC sender check. There is no Vite dev server and no hot module replacement, because the CSP, the navigation block and the sender check all assume the built renderer file.

**Verification (Linux cloud container, 3 November 2026).** `npm ci --ignore-scripts` was used because the container's proxy refused the downloads of Electron's binary and headers, and `npm ci` failed on them. `node scripts/build.mjs` built all five outputs, and `npm run typecheck` passed. `scripts/dev.mjs` ran with `ELECTRON_OVERRIDE_DIST_PATH` pointing at a stand-in executable that logs its launch, its reloads and SIGTERM. Editing `apps/desktop/preload.ts` rebuilt `preload.cjs` and relaunched the stand-in. Editing `renderer/style.css` reloaded the stand-in without relaunching it. A syntax error in `apps/service/worker.ts` held the restart until the file was fixed. Ctrl+C (SIGINT) stopped the stand-in and the watchers, removed the reload file and exited with code 0.

**Not established.** No real Electron window ran the watch mode. That leaves the window reload, the SIGTERM shutdown of the service worker, and the behaviour on macOS and Windows unverified. On Windows, `kill` ends the process at once, so a restart there acts like a forced quit.

## Provider qualification and New session repairs — 3 November 2026

**Change.** The owner reported that no provider could be qualified, that New session's coordinator list showed only Codex models that could not be added, overflowed its box and squeezed its **Add** buttons, and that a **Custom** team took only listed roles. The causes and fixes are recorded in the [cleanup plan's follow-up](UX_Cleanup_Plan.md#follow-up-provider-qualification-and-new-session-3-november-2026). In short:

- **Providers** has a **Qualification** block for each trusted CLI: state, last recorded model and expiry, the last failed attempt, and the controls (**Qualify Codex runtime** with a reported model and effort; **Turn on structured route…**, then **Qualify Claude runtime** with a model id). *Superseded 8 November 2026:* Claude models are now ticked from a list ([qualification per runtime](#qualification-per-runtime-not-per-model--8-november-2026)).
- The shell no longer discards the result or error of a runtime command issued from Providers when Provider tools has another runtime, or none, selected.
- **New session** groups coordinator models by runtime, marks a runtime that cannot coordinate **Not ready** with one line per cause and **Open Providers**, keeps its buttons whole and never scrolls sideways, and reads the routes again when opened. **Add your own role** defines a session-owned role in a **Custom** team.
- Checkboxes and radios sit beside their labels everywhere; **Connect / test** summarizes before the raw answer; the Team pane's roles are one row each.

**Verification.** See the [follow-up's validation](UX_Cleanup_Plan.md#validation-3-november-2026).

**Not established.** No live Codex or Claude Code runtime was qualified or used for this change; the stand-ins answer as scripted. Packaged builds, remote CI, Linux and Windows did not run it.

### Effort levels — 4 November 2026 follow-up

**Change.** Each added coordinator and each pinned role member has an effort picker: **Default effort** or a level the runtime lists. Claude Code's levels are read from `claude --help` on **Connect / test** and reach its turns as `--effort`; effort stays out of the qualified argument profile ([decision](Topsl_Design.md), [causes and fixes](UX_Cleanup_Plan.md#follow-up-effort-levels-4-november-2026)).

**Verification.** See [the follow-up's validation](UX_Cleanup_Plan.md#validation-4-november-2026).

**Not established.** No live Claude Code or Codex turn ran with an effort level. Whether Claude Code reports the effort a turn used, and which levels other Claude Code versions list, were not checked beyond `--help` of 2.1.305 and 2.1.309 on the owner's Mac.

## Comprehensive audit and UX repairs — 4 November 2026

The [comprehensive audit, repairs, and UX improvement plan](testing/2026-11-04-comprehensive/PLAN.md) covers the current working tree, including uncommitted changes, on the owner's Apple silicon Mac. The agreed scope includes fixing and retesting confirmed defects, broader UX improvements supported by findings, actual Electron inspection, simulated and live providers with a campaign-wide budget of 80 structured-turn starts and prompted terminal rounds combined, reliability testing, and the macOS package.

**Result.** Executed on 4 November 2026; see the [campaign report](testing/2026-11-04-comprehensive/REPORT.md), the [coverage register](testing/2026-11-04-comprehensive/COVERAGE.md) and the [evidence index](testing/2026-11-04-comprehensive/EVIDENCE.md). It is **not** comprehensive acceptance or release qualification.

- **Repaired:** 3 P1 and 12 P2 findings, among them a keyboard trap in the native terminal, sessions stuck after a restart or a failed Claude launch, duplicate sessions from a double-click, an interrupt that never ended, accepting a candidate without seeing its changed files, and IME submission; plus P3 polish. No P0 was found. Each repair has a reproduction that now passes.
- **Final gate on `e12a6d3`:** `npm run check` (1,218 tests passed, 5 skipped; 18 release checks; the build), the 7 default desktop journeys, and the campaign's isolation, repairs, UI, round-2 UI, recovery and turn-budget journeys passed, the last recovery case after a harness fix. The 0.1.3 macOS arm64 package verified, and its identity, native, upgrade, vault-fault and session checks passed. A 60-minute stand-in soak on the same product source ran 180 cycles with no failed step and bounded memory and processes; the full project view still slows as a project grows (W4-6, partly fixed).
- **Live (50 of 80 turns):** Codex 0.163.0 and Claude Code 2.1.305 qualified; a mixed Codex and Claude session ran from discussion through an accepted goal and a published loop, with Claude at high effort; a Claude Code terminal → Codex chat handoff passed. Build-and-review pairings are blocked on owner answers or failed at Codex's reader probe.
- **Follow-up, same day ([live retry](testing/2026-11-04-comprehensive/REPORT.md#follow-up-live-retry-4-november-2026)):** the owner decided C-4 and C-5, and both were repaired. C-4 was Topsl's tool descriptions: Codex reads a tool's answer from a script it writes, and they did not say the answer is JSON text. C-5: Topsl's Codex now runs with memories off. All four build-and-review pairings then passed live once each to acceptance, with answers delegated under the owner's in-project rule, at 35 turns. Codex's reader passed in 6 of 6 qualifications.
- **Open:** deferred P2/P3 findings, VoiceOver, real input methods, host-changing CLI operations and other platforms. Topsl Codex sessions recorded before the C-5 change can still reach the owner's memories through the owner's own Codex.

Earlier campaign results retain their original dated scope.

## Session Send waits for the session's first read — 4 November 2026

**Change.** A session's **Send** (and Command/Ctrl+Enter) now waits until the session view's first read has landed; typing does not wait. Before that read the view did not know the current goal or the session's composer mode, so a message sent immediately after opening a session went out aimed at no goal, in Auto mode. The coordinators then queued it as new work instead of steering the goal on screen. This was the cause of the intermittent Windows x64 failure of the desktop coordinator journey at "Return one member to Auto" (runs 41658812475 and 41716602100). The cause, the reproduction and what was ruled out are in the [test decision record](testing/TEST-DECISIONS.md#session-message-sent-before-the-session-was-read--4-november-2026).

**Verification.** Two new unit tests in [thread-view.test.ts](../tests/thread-view.test.ts) failed before the change and pass after it. With the session view's read delayed by 1.5 s, the coordinator journey failed 2 of 2 times before the change and passed after it. CI on [PR #46](https://github.com/Piore-Galore/Topsl/pull/46) at `01ccdf9` passed every job on all four platforms on the first attempt, including the coordinator journey on Windows x64. The routine gate results and the per-platform CI results are in the record.

**Not established.** The CI runs kept no stored state, so their cause is inferred from the identical symptom. One passing Windows run does not by itself show that the intermittent failure is gone. The New session page and the loop thread were not changed: New session starts a new session, so it has no goal to aim at, and the loop thread shows no composer until its run is read.

## Native harness and local proxy — 5 November 2026

The [native harness plan](Native_Harness_Plan.md) was reviewed a second time before implementation; its [§1.1](Native_Harness_Plan.md#11-review--5-november-2026) records eleven findings and their resolutions. The [execution record](Native_Harness_Execution.md) lists the files, commands, results and limits. Summary:

**Implemented.**

- **Local proxy:** a separate utility process (`apps/proxy`), started and supervised by Electron main after the vault opens, serving `GET /v1/models`, `POST /v1/responses`, `POST /v1/messages` and `POST /v1/chat/completions` on `127.0.0.1` behind a token only Topsl's processes hold. Any client protocol reaches any upstream protocol through one canonical model; a request a route cannot carry exactly is refused before dispatch. Native requests carry their frozen route revision and are refused with 409 when the route changed.
- **Connections:** ChatGPT plan through OpenAI's documented open-source sign-in, OpenAI API, Anthropic API, OpenAI-compatible gateways and Ollama. Each has a funding label; credentials live only in the proxy's encrypted `connections.sqlite`, with compare-and-swap revisions and a per-connection refresh lock; API keys come from the clipboard through Electron main. Every request leaves a receipt with its route, account, funding, models, outcome, usage and upstream request ID. Failures are classified; the proxy retries only an explicit authentication rejection, once, with the same identity.
- **Native harness:** the kernel follows the plan's eight-step lifecycle with its defaults (50 requests, 2 transient retries, a pause after 3 identical failures, 4 concurrent reads, one mutation per workspace). Schema 7 adds a hash-chained, generation-fenced journal with projections and blob ownership for request manifests, tool output, capsules and evidence. Tools cover reads, listing, search, Git history, expected-hash edits, sandboxed commands and checks, artifacts, skills, memory proposals, delegation with integration, and admitted MCP tools; hooks run sandboxed. Compaction keeps the owner's messages verbatim. After a restart, attempts are reconciled from their journals and left paused; a command that was running stays uncertain until the owner decides.
- **macOS containment:** each command, hook and MCP server runs through `@anthropic-ai/sandbox-runtime` 0.0.81's `srt` as its own process and policy.
- **Interface:** **Connections** in the sidebar and **Native tasks** in each project's menu.

**Verified (local, synthetic).** 134 new tests across `tests/proxy-protocols.test.ts`, `tests/proxy-chatgpt-auth.test.ts`, `tests/harness-sandbox.test.ts`, `tests/proxy-service.test.ts` and `tests/native-harness.test.ts`; migration tests updated for schema 7; an opt-in journal benchmark; the `scripts/desktop-native-test.mjs` Electron journey, with all eight default desktop journeys passing after two navigation regressions it exposed were fixed; a macOS arm64 package whose unpacked sandbox runtime was checked to contain a command. Packaging found and fixed one defect (`commander` had to be unpacked).

**Not established.** Live ChatGPT-plan sign-in and inference; live OpenAI, Anthropic, gateway or Ollama requests; the plan's evaluation tasks; native members in coordinator teams, sessions and loops (plan R8); 60-goal load and chunk-to-screen latency; the tenfold-history ratio for event pages (6.8×, page cache); CI, other platforms, and the packaged app's own journey. The 25 environment-dependent failures in `tests/environments.test.ts` and `tests/round2-acceptance.test.ts` predate this work on this machine, so `npm run check` did not complete here.


### Follow-up: Claude plan and proxy completion — 5 November 2026

The owner reaffirmed the omitted direct Claude subscription route. **Connections → Continue with Claude** now starts the experimental browser sign-in; a trusted clipboard action can complete a provider-displayed code. The proxy stores and refreshes its own encrypted credential, verifies account/organization identity, and sends Messages requests against that connection's plan allowance. It does not read native Claude credentials or launch a vendor agent for inference. The API-key route remains separate.

The same follow-up completes gateway protocol selection, paginated model catalogs, account/adapter-bound route revisions, durable quota waits, cancelled-capacity handling, and MCP restoration and inheritance with frozen configuration checks. Native process recovery verifies identity before signalling a saved PID. Configured checks must pass on the exact immutable candidate before application; a skipped, failed, stale or mutating check refuses application. See the [execution record](Native_Harness_Execution.md#follow-up-claude-plan-sign-in-and-proxy-completion) for reproducible validation and limitations.

**Verified:** `npm run check` passed (1,390 tests passed, 6 skipped; 18 release checks; typecheck and production build). The final Electron native journey passed with simulated browser authorization, and the extended Claude-plan fixture passed read → edit → contained check → candidate → apply without a vendor agent or API key. These are local/synthetic results, not live Claude acceptance.

Teams and session integration is ongoing in Claude Code's separate worktree and has not been merged here. Live subscription sign-in/inference, automated review binding, the evaluation corpus, load targets and platform/package qualification remain distinct gates. The original full-suite failures and package evidence above are historical; the follow-up records the current test outcome separately.

*Follow-up, later on 5 November 2026:* native members in coordinator teams, sessions and loops are implemented; see the next section.

## Native members in teams, sessions and loops — 5 November 2026

The second half of the [native harness plan](Native_Harness_Plan.md)'s R8: Phases 6b and 7. The [execution record](Native_Harness_Execution.md#phases-6b-and-7--native-members-in-teams-sessions-and-loops) has the files, decisions, commands and limits.

**Implemented.**

- **Selection.** A role group's member can be pinned to a native proxy route (`provider: "native"`, `routeId`) beside Codex and Claude Code members; Auto may choose one too. Every proxy route the control service sees is a route candidate with its upstream model as its catalog. Its readiness needs the proxy running, the route on, the connection ready (or paused at its usage limit) and, for a structured turn, a route not recorded as unable to enforce a schema; no installation or vendor qualification. The role editor's model picker lists these routes under **Topsl native**, and the session coordinator picker as **Topsl native · alias (connection)**.
- **Execution.** A native member runs in the harness in its own Topsl-owned copy, on the route its assignment froze; a changed route, connection, account or model is refused before dispatch. It gets read tools, and edit tools for implementation, and the same output schema a vendor runtime enforces for its purpose and protocol, carried by the proxy as Responses `text.format`, Chat Completions `response_format` or Messages `output_config.format`. The driver captures its candidate against the task's permitted outputs, and its result reaches the engine through the ordinary observation, with the model the upstream reported.
- **Episodes and waits.** A member turn is one bounded episode (50 requests by default); a used budget ends it as failed. A member waiting on its allowance, paused for no progress or paused by the owner waits and is never replaced; its round shows why. Resuming the allowance under **Native tasks** continues every member funded by it.
- **Loops.** An iteration waits before starting while a native allowance it needs is exhausted, naming the routes that share it; quota and no-progress waits during an iteration are the run's wait; native usage counts in loop accounting; Stop cancels native members and their descendants.

**Verified (local, synthetic).** `tests/native-members.test.ts` (10, including a Goal loop with native members promoted through the real harness), `tests/native-loops.test.ts` (4) and five new structured-output tests in `tests/proxy-protocols.test.ts`, The full suite on `b515f7b` passed except the 25 pre-existing environment failures described above, and all eight desktop journeys passed (none pins a native member); details in the [record](Native_Harness_Execution.md#phases-6b-and-7--native-members-in-teams-sessions-and-loops).

**Not established.** Any live model behind a native member; whether the ChatGPT plan route accepts `text.format` (not listed among its documented limitations, not tried); whether particular gateways or Ollama enforce `response_format`; an Electron journey that pins a native member; native members with delegation, commands, MCP or hooks; native usage in the provider usage views; quota waits surviving a restart (they are kept in memory).

**Merged — 5 November 2026.** The Claude plan and proxy follow-up above and this member work were built in parallel from the same snapshot (`3bf36c6`) and merged on `main` (parents `4f82336` and `2f62083`). Two statements were written before the merge and are kept as written: the follow-up's note that team and session integration had not been merged, and this section's note that quota waits are kept in memory. After the merge, loops read the harness's quota ledger (`apps/service/service.ts`), which the follow-up stores in encrypted history (`packages/harness/resources.ts`); no test restarts Topsl while a member waits on its allowance. The post-merge checks are in the [execution record](Native_Harness_Execution.md#merge-of-the-follow-up-and-native-members--5-november-2026).

## Direct Claude plan retired and external model services — 5 November 2026

The owner's implementation brief ([plan §1.3](Native_Harness_Plan.md#13-follow-up--direct-claude-plan-retired-again-and-external-model-services)) removes Topsl's own Claude subscription sign-in and subscription-funded transport, and makes external model services a first-class connection. The [execution record](Native_Harness_Execution.md#retirement-of-the-direct-claude-plan-connection-and-external-model-services) has the inventory, files, decisions and commands.

**Implemented.**

- **Retirement.** No code path obtains, refreshes or uses a Claude subscription token. The `claude-plan` kind cannot be created or authenticated through the window, a stale window message or a direct proxy command; Connections has no Claude control, and main opens only OpenAI's sign-in page. The Claude Code executor and its qualification are unchanged.
- **Upgrade.** Proxy schema 2 fences the file (an older Topsl refuses it), then in one exclusive, retryable transaction deletes Claude credentials (including orphaned ones) and keeps each Claude connection and route as a read-only history record with its ID, alias, funding and account fingerprint. Other connections, credentials, routes and receipts are untouched; a completed upgrade is idempotent.
- **Retired tasks.** Requests for a retired alias are refused with HTTP 410 `route_retired`; the alias stays reserved. A native task bound to it keeps its history, shows the reason and cannot resume; a member paused by a restart on it ends as failed with the reason. Nothing switches a retired task to another route, account, billing or engine.
- **External model services.** The `openai-compatible` kind is presented as **External model service**: base URL, protocol (Chat Completions, Responses or Messages) and authentication (Bearer, `x-api-key`, or none on this computer), fixed at creation; funding "Managed by external service"; manual model entry; an optional version 1 capability document; unknown, declared and probed capability evidence bound to the route's configuration; an explicit, confirmed, billable **Test route**; members on an external service need probed tool calls (and a probed structured answer for schema turns); optional remote pinning with `X-Gateway-Route-Revision`, a 409 before dispatch and a required echo checked before any output is delivered.

**Verified (local, synthetic).** `tests/proxy-retirement.test.ts` (7) and `tests/external-service.test.ts` (13), one new disconnect race in `tests/proxy-service.test.ts`, and the native Electron journey from a seeded schema 1 profile. `npm run check` passed (1,413 tests, 6 skipped; 18 release checks; build), and all eight desktop journeys passed. Commands and scope are in the [execution record](Native_Harness_Execution.md#validation).

**Not established.** Live qualification of any external service; live ChatGPT-plan sign-in and inference; an upgrade from a profile that held a real Claude sign-in; revocation at Anthropic or removal from earlier backups; an Electron journey that pins a native member or runs **Test route**. Review item R12 (Claude Code billing-override filtering) is open with behavior unchanged.

## Subscription runtime architecture — 6 November 2026

The owner's [subscription runtime architecture plan](Subscription_Runtime_Architecture_Plan.md) makes Topsl the supervisor over the official Claude Code runtime and Topsl's native GPT runtime. Its Phase 0 baseline found most of the core already in place at `b87f501`; the [execution record](Subscription_Runtime_Execution.md) has the baseline, the phase checklist, files, commands and limits.

**Implemented.**

- **ChatGPT plan tool encoding.** On the proxy's upstream hop to a ChatGPT plan connection, function tools travel inside one `topsl` namespace tool and replayed calls carry `namespace: "topsl"`, as OpenAI's preview limitations require (re-read 6 November 2026; top-level function tools are not supported on that route). A named `tool_choice` is refused on that route. A response calling a tool in another namespace fails. The plan adapter revision is now `chatgpt-plan-responses-v2`, so native tasks bound to a plan route before this change are refused on their next request.
- **Claude Code tool binding.** A Claude turn that depends on Topsl's MCP tools is stopped at `system/init` unless Claude Code reports Topsl's server `connected` and every granted tool loaded; a result without an init record is not accepted. Launch arguments and qualification fingerprints are unchanged.
- **Mixed-engine fixture coverage.** Two service-level tests run a native GPT coordinator with a Claude Code implementer and native reviewer, and the reverse.

**Verified (local, synthetic).** New tests in `tests/proxy-protocols.test.ts`, `tests/claude-route.test.ts` and `tests/native-members.test.ts`; the synthetic upstream now enforces the plan route's documented request restrictions. `npm run check` passed (1,421 tests, 6 skipped; 18 release checks; build). Desktop journeys were not run. Commands and results are in the [record](Subscription_Runtime_Execution.md#validation).

**Not established.** Whether the live ChatGPT plan route accepts the namespace encoding; live Claude Code reporting non-`connected` MCP statuses; any live mixed-engine pilot. Requested-versus-observed funding records, R12, tool-driven delegation, richer member tools, UI and release work remain open ([checklist](Subscription_Runtime_Execution.md#phase-checklist)).

### Follow-up: remaining phases — 6 November 2026

After reviewing the first pass, the owner asked for every phase to be finished. The [execution record](Subscription_Runtime_Execution.md#second-pass--remaining-phases) has the files, decisions and tests; the [phase checklist](Subscription_Runtime_Execution.md#phase-checklist) has the status of each phase. The first pass's "Not established" list above was accurate when written; this follow-up closes some of its items.

**Implemented.**

- **Funding, requested and observed.** Each member turn records the funding its assignment asked for against what its runtime reported, as matches, unknown or conflict:
  - Claude Code: its init `apiKeySource`.
  - Codex: the account status read before launch.
  - Native: the frozen proxy route.

  A Claude turn reporting API-key credentials is never labelled subscription; a live one is still stopped at init.
- **Agent jobs (off by default).** With **Settings → Agent jobs** on, a coordinator's planning turn (Claude Code through Topsl's MCP server, or a native member) can call `start_agent_job`, `get_agent_job` and `cancel_agent_job`. The request is checked like a coordinator-proposed task and recorded idempotently per attempt. Topsl admits it to the goal's plan once the plan commits, runs it on the engine its role resolves to, and integrates and reviews it with the goal. A stop cancels jobs that had not started.
- **Loops across engines.** Goal and Endless loops run with Claude Code and native members together, and Stop fences both engines. Fixed: Claude Code members could not read a loop's later-iteration checkpoint, or (by the same code path) a continued session's previous work, through the candidate reader. The driver now records each turn's input candidate, and the reader admits that one.
- **Native implementer checks.** A native implementer may run the goal's plain checks contained in its own copy (macOS); Topsl's required checks still decide acceptance.
- **Interface.** Member cards show the engine and the funding line, as an alert on a conflict. The plan pane lists agent jobs and who requested them. A native route's readiness button opens Connections.

**Verified (local, synthetic).** New tests in `tests/native-members.test.ts`, `tests/agent-jobs.test.ts` and `tests/candidate-input-binding.test.ts`. The desktop coordinator journey also checks the engine and funding lines on member cards in Electron. `npm run check` passed (1,438 tests, 6 skipped; 18 release checks; build), and all eight desktop journeys passed. Commands and results are in the [record](Subscription_Runtime_Execution.md#second-pass-validation).

**Not established.** Any live provider run, including the agent-job tools against a real Claude Code; other platforms and the packaged application; release notes, which wait for a version decision. R12 remains the owner's decision. A Claude Code check tool, native member commands, MCP tools and hooks, persistent Claude sessions and native Claude subagents remain separate, unimplemented capabilities.

## Debug launch — 6 November 2026

**Change.** `npm run debug` ([scripts/debug.mjs](../scripts/debug.mjs)) builds Topsl with inline source maps and an unminified renderer, then opens it with debuggers on `127.0.0.1`:

- Node inspectors on the main process (9229), the control service (9230) and the local proxy (9231).
- Chrome remote debugging on the window (9222), with detached DevTools.
- The control service's and proxy's stdout and stderr, printed with `[service]` and `[proxy]` labels; a normal run discards them.

The main process reads these switches from `TOPSL_DEBUG_*` variables only when `app.isPackaged` is false ([apps/desktop/debug-settings.ts](../apps/desktop/debug-settings.ts)). `--temp-profile` runs on a throwaway `topsl-test-debug-*` profile, with a qualification folder under `test-results/`; both are deleted on exit unless `--keep-profile` is given. Inline maps leave no `.map` files in `dist/`, and `npm run build` (which packaging runs) replaces the debug bundles.

**Verified.** `tests/debug-settings.test.ts` (2) checks that packaged runs ignore the switches, that ports are validated and that inspectors bind to loopback. One `npm run debug -- --temp-profile` run on macOS arm64:

- All four endpoints answered (`/json/version` on 9222; `/json/list` on 9229, 9230 and 9231).
- The service and proxy inspector lines reached the terminal.
- `main.cjs`, `service.cjs`, `proxy.cjs` and the renderer bundle each carried an inline source map, with no `.map` files.
- Stopping it removed the throwaway profile and left no Electron process.

**Not established.** Other platforms; attaching a particular editor; a run on the normal profile, which was not opened here to avoid touching the owner's vault.

## Live subscription runtime qualification — 6 November 2026

One live run per stage on the owner's Mac (macOS 27.0.1, arm64), on disposable profiles, with the owner's own sign-ins. The [execution record](Subscription_Runtime_Execution.md#live-qualification--6-november-2026) has every run, including the failed ones, plus commands, versions and redacted reports.

**Established live (this host, these versions, these accounts).**

- ChatGPT plan through Topsl's own sign-in: the connection reached ready and the account's models were listed. A native task on `gpt-6.1-sol` completed with 2 tool calls through Topsl's namespaced tools.
- Claude Code 2.1.305 (`claude-sonnet-5-5`, Max login): qualified 7 of 7, with Topsl's MCP server reported `connected` and every turn's credential source reported as its own login.
- Both team directions with agent jobs on:
  - A GPT coordinator through Topsl requested a job that ran on Claude Code, with a Claude Code implementer and a GPT reviewer. The goal reached awaiting acceptance.
  - A Claude Code coordinator requested a job that ran on GPT through Topsl, with a GPT implementer and a Claude Code reviewer. The goal blocked on one low-severity review finding for the owner's disposition.
- Every member's funding recorded as subscription, requested and observed.

**Found and fixed.** OpenAI's ChatGPT-plan route answers streaming requests with no `Content-Type`. Topsl's proxy read those bodies as JSON and failed every plan request ("The model stream ended before a terminal event"). This defect predated this work. The proxy now reads an undeclared body by its content (`tests/proxy-undeclared-body.test.ts`), and `TOPSL_DEBUG_PROXY_TRACE=1` traces upstream event types for diagnosis.

**Not established.**

- Live acceptance or application of a goal.
- A completed live loop. Stage 1's loop never started: Claude Code's `read-only` probe timed out once, so Topsl correctly refused it as a coordinator.
- Live job cancellation.
- Other platforms and packaged builds.
- OpenAI API, Anthropic API, external services and Ollama.

### Follow-up: debug launch without building — 8 November 2026

`npm run debug:run` (`scripts/debug.mjs --no-build`) starts the same debug session from the existing `dist/` without compiling.

- It stops with a message if any bundle or the renderer is missing.
- It reports whether the build has inline source maps (a debug build) or not (a plain `npm run build`).
- It notes source files whose timestamps are newer than the build. Those may be edits, or files a git checkout or pull touched without changing them. Either way the run uses the build as it is.

**Verified** on macOS arm64 with `npm run debug:run -- --temp-profile`, starting from a plain build:

- It did not build, and reported no source maps and 32 newer files (touched by switching to and pulling `main`).
- All four debugger endpoints answered.
- Stopping it removed the throwaway profile.

From an empty folder, `--no-build` exited 1 naming the missing `dist/main.cjs`. An unknown option exited 2.

**Launcher.** On macOS, [Debug Topsl.command](../Debug%20Topsl.command) can be double-clicked in Finder.

- It runs `npm run debug:run` from the repository folder, adding Homebrew's and `~/.local/bin` to `PATH` because Finder does not load the shell's settings.
- It passes extra arguments on, and waits for a key press at the end.
- Run from a shell with `--temp-profile`, all four debugger ports answered, the session ended with exit 0 and the throwaway profile was removed.
- Not tested: an actual double-click in Finder; Windows and Linux have no launcher.

## Qualification per runtime, not per model — 8 November 2026

**Reported by the owner.** A Codex qualification of `gpt-6.1-sol` at `xhigh` had to be repeated before the first session could start. The owner asked to qualify every model at once, or better not per model at all. They also found the Claude qualification's Opus 5.5 greyed out.

**Causes.**

- **Requalifying Codex.** The qualification's settings digest covered all of `~/.codex/config.toml` except `projects`. The ChatGPT app keeps its interface state in that file (`[desktop]`, `[tui]`, `[notice]`) and writes the owner's default `model` and `model_reasoning_effort` there. On the owner's Mac the file was rewritten at 00:13, four minutes after Topsl's qualification folder last changed at 00:09. That is inferred from modification times: Topsl keeps only a digest, so which key changed was not established. Any later account read then recorded the new binding and withdrew the old qualification ([manager.ts](../packages/runtime/manager.ts) `observeAccount`).
- **Opus 5.5 greyed out.** The Claude form was an empty text box whose grey `claude-opus-5-5` was placeholder text, so **Qualify Claude runtime** stayed disabled until an id was typed.
- **Per-model feel.** A Codex qualification already covered every model Codex lists, but Providers labelled its picker "Codex model to qualify". A Claude qualification checked one model per 4-turn run.

**Change** ([decision](Topsl_Design.md)):

- [runtime-binding.ts](../packages/providers/runtime-binding.ts) leaves out of the settings digest the keys that cannot change a Topsl turn's permissions. For Codex these are `projects`, `desktop`, `tui`, `notice`, `model` and `model_reasoning_effort`. For Claude Code it is `model` in `settings.json`, which is now parsed (a file that does not parse is still digested byte for byte). Every other setting still counts.
- **Providers** says which part of a stale qualification changed: the executable, the account, the settings file, Topsl's permission arguments, the host, or expiry ([manager.ts](../packages/runtime/manager.ts) `staleReasons`). A current qualification that missed a check names it, because only work that needs the check stays blocked.
- Codex's picker is **Codex model for the check turns**, with the line "One qualification covers every model Codex lists, at every effort." The consent dialog says the same.
- Claude Code: **Claude models to qualify** lists Opus 5.5, Sonnet 5.5, Haiku 5.5 and Fable 5.1 as checkboxes. Every one not yet qualified starts ticked, and an **Other model ids** field takes more. One run takes up to 9 models. The 4 probe turns run with the first model, then [claude-qualification.ts](../packages/providers/claude-qualification.ts) runs one marker turn per further model. A further model is added only on the marker, the exact reported id, no API key source and a stopped process. It is judged apart from the probes, so a model the account cannot run is left out and the probes' observations are unchanged. The consent dialog lists the models and the turn count (3 + the number of models).
- **One more run needed.** Qualifications recorded before this change digested the old settings, so they show **Needs qualifying again** once, naming the settings file.

**Verification** (macOS arm64, this working tree):

- `npm run typecheck`: passed.
- `npm test -- tests/campaign-claude-codex.test.ts tests/provider-readiness.test.ts`: 39 passed. New or changed tests:
  - The Codex digest ignores `projects`, `desktop`, `tui`, `notice` and the default model/effort, and changes with the approval policy, sandbox mode, an MCP server or a feature.
  - The Claude digest ignores `model` and changes with permissions.
  - One Claude qualification of three models through the runtime manager and the Claude stand-in takes 6 turns. It adds the two the stand-in runs and leaves out the one it refuses, with every probe passing.
  - Writing `model` to `settings.json` keeps the qualification; changing its permissions stales it with the reason "Claude Code's settings changed".
  - A Codex qualification with further models is refused.
- `npm run build`, then `npm run test:desktop -- scripts/desktop-providers-test.mjs`: passed. Providers showed all four Claude models ticked. With Haiku and Fable unticked, **Qualify 2 Claude models** recorded Opus 5.5 and Sonnet 5.5 in 5 turns (4 probes with Opus, then 1 with Sonnet), and a session then started with a Claude and a Codex coordinator.
- Full `npm test`: 103 files passed and 3 skipped; 1,445 tests passed and 6 skipped.
- `npm run test:desktop -- scripts/desktop-session-test.mjs` (renamed Codex picker): passed.

**Not established.**

- No live Codex or Claude Code qualification ran with this change; the stand-ins answer as scripted.
- Whether every Claude id offered is available on a given plan is not checked until its turn runs.
- Which other keys the vendor apps rewrite in normal use is not known.
- Packaged builds, remote CI, Linux and Windows did not run it.

## Workbench conveniences from the Orca comparison — 22 December 2026

**Requested by the owner:** add Orca's advantages to Topsl and reduce Topsl's own disadvantages. The [comparison](Orca_Comparison.md) records the method, what was adopted, what was left out and why. The design decisions are dated follow-ups in the [design](Topsl_Design.md) (§5.5, §18.8, §20.5, §20.7, §20.8, §21.3 and §21.7).

**Implemented.**

- **Reviewing and committing a goal.**
  - **Results → Changes** shows each file's line diff, computed in the service from stored candidate bytes ([line-diff.ts](../packages/domain/line-diff.ts)). It shows at most 600 rows per file and reports binary files and files over 500,000 bytes instead of showing them. A loop's accumulated changes use the same view.
  - Notes on lines go into the session's message box, never straight to a model ([diff-notes.ts](../packages/domain/diff-notes.ts)).
  - **Commit these files…** commits only the applied files after a native confirmation ([git-commit.ts](../packages/workspace/git-commit.ts)). It needs Git 2.26 or later.
- **Reading and writing messages.**
  - Replies in session and loop threads are parsed to a typed tree and never inserted as HTML ([markdown.ts](../packages/domain/markdown.ts)), with Copy, Copy message and Quote.
  - The message box has `@` file mentions, dropped and pasted file paths, recall of earlier messages, and a reason when nothing can answer yet ([composer.ts](../packages/domain/composer.ts), [project-files.ts](../packages/workspace/project-files.ts)).
- **Getting around.** A searchable command palette, fixed shortcuts and a usage chip ([palette.ts](../packages/domain/palette.ts), [shortcuts.ts](../packages/domain/shortcuts.ts)). Dialogs start at their heading, and status lines no longer push pages down.
- **Attention.** Notifications, a badge and optional keep-awake ([attention.ts](../apps/desktop/attention.ts)).
- **Terminal.** Find, confirmed links, 10,000 lines of scrollback and **Copy last 200 lines**.
- **Diagnostics.** A bounded plain-text crash log and a report the owner reads before saving ([crash-log.ts](../apps/desktop/crash-log.ts), [diagnostics-host.ts](../apps/desktop/diagnostics-host.ts)).
- **First run.** A setup checklist, separate **Create vault** and **Unlock** screens, announced approval requests, and a purpose line on each page. **Native tasks** is now called **Topsl agent tasks** in the interface; older documents and the code keep the old name.

**Defects found while checking, and fixed.**

- A commit that Git had already made was reported as failed when a later hook timed out, and its new files were then staged for deletion. Topsl now compares the current commit before and after and records such a commit as interrupted.
- The first approval request after unlocking raised no notification.
- Shortcuts with punctuation did not work on German and French layouts.
- The full setup checklist pushed the message box off **New session**. It now starts collapsed there.
- **Copy** on Advanced workflows' identity lines never worked, before this change as well: the window refuses the standard clipboard call, and there was no fallback. All copy buttons now share one that works ([clipboard.ts](../apps/desktop/renderer/state/clipboard.ts)).
- A **Topsl agent task** that started and finished during the page's first read never appeared there, before this change as well: the window drops a command while the same one is still running, and nothing asked again. The page now reads once more after a read it overlapped ([coalesce.ts](../apps/desktop/renderer/state/coalesce.ts)), and says so when a read fails.

**Verification** (macOS 27.0 arm64, uncommitted changes on `fe4f9b9`, stand-in providers only):

- `npm run typecheck` and `npm run build`: passed. The build gives its known warning about script size.
- `npm test`, run as three shards (`-- --shard=1/3 --maxWorkers=2` and so on): 123 files passed and 3 skipped; 1,730 tests passed and 6 skipped.
- `npm run test:release`: 18 passed.
- All nine desktop journeys passed on the final code with `npm run test:desktop -- scripts/desktop-<name>-test.mjs`: the main journey (`desktop-test.mjs`), Atlas, providers, coordinator, loop, usage, session, native and the new workbench journey. They ran against the built app on a computer busy with other work.
- The first run of the nine had three failures:
  - **Main journey.** The terminal's new status line matched a selector meant for the build's own status. The selector is now narrower.
  - **Atlas.** It started a session with no qualified provider, which **New session** no longer allows. It now checks that the button is unavailable, that the reason is shown and that the message is kept, and creates its session by command.
  - **Native.** This was the missing-task defect above. The same journey also failed on a separate copy of `fe4f9b9` without these changes. After the fix it passed three times in a row.
- Checked in the running app:
  - **Copy message** with a real click, read back from the system clipboard. This passed in an earlier run on the same day. The final run skipped it, because the clipboard held more than text and the journey leaves such content alone.
  - The Commit form, through to the resulting Git commit in a temporary repository.
  - The collapsed setup checklist on **New session**, by screenshot.
- The main and native journeys overwrite the system clipboard and do not restore it, as before this change.

**Not established.**

- **Notifications, badge and keep-awake with the real operating system.** They are inert in test profiles and were tested with fakes only. An unsigned build may be refused notification permission.
- **Windows and Linux**, packaged builds and remote CI. None of them has run this change.
- **Screen readers.** Announcements and focus were tested as logic, not with assistive technology.
- **Live providers.** No model or account was used.
- **The campaign scripts.** Their selectors were updated for the new lock screen and checked for syntax only.
- **Scale.** The build still warns that the window's script is over 500 kB.

**Known limits.**

- Loops have no commit step and no line notes. The older Build and review screen keeps its separate before and after view.
- Diffs have no word wrap, side-by-side view or syntax colouring. Notes are lost when the window closes.
- Shortcuts cannot be changed, and terminal links need a mouse.
- A finished Build and review run raises no notification; one that waits for approval does.
- An Endless loop that is only monitoring still keeps the computer awake while that setting is on.
- Where the operating system offers a secure credential store, the lock screen offers no passphrase vault.

## Other agent tools in a terminal — 22 December 2026

**Follow-up, later the same day:** permission prompts, side-by-side work and API keys became [the owner's choices](#other-agent-tools-choices-and-copies--22-december-2026). This entry records the first version.

**Requested by the owner:** support for other agent CLIs, terminal-only, in the way Orca does it. The [comparison](Orca_Comparison.md#other-agent-tools) says what differs from Orca, and the [design](Topsl_Design.md#514-other-agent-tools-in-a-project-terminal) gives the rules.

**Implemented.**

- **A list of 44 known tools**, with the commands they install and the arguments that open their interactive screens ([agent-tools.ts](../packages/domain/agent-tools.ts)). No entry passes an argument that skips permissions or trusts a folder, and a test keeps it so.
- **Finding them.** Topsl lists the folders on the path and those that installers and version managers use, and matches file names ([applications/agent-tools.ts](../packages/applications/agent-tools.ts)). It starts no program and no shell. The search runs together with provider discovery and with **Look again**.
- **Any other program**, chosen in a native file dialog. Codex and Claude Code are refused there, also through a link to them.
- **Opening one** from a project's card, **Provider tools** or the command palette. Topsl's native dialog asks the first time and again after the program file changes. The window can name only a listed tool, never a path.
- **The folder lock.** An open tool holds the writer lease that provider terminals use, and takes no provider turn capacity. If Topsl stops while a tool is open, the folder stays reserved until the owner confirms that the tool ended and its process is gone ([runtime/agent-tools.ts](../packages/runtime/agent-tools.ts)).

**Defect found while checking, and fixed.** The terminal was drawn larger than its box, before this change as well: xterm gives its own element the class name that Topsl used for the box, so the height and padding applied twice. The right edge was cut off and the hint below was partly covered. The hint's text was also too dark in Paper.

**Verification** (macOS 27.0 arm64, uncommitted changes on `fe4f9b9`, stand-in programs only):

- `npm run typecheck` and `npm run build`: passed.
- `npm test`, as three shards with `--maxWorkers=2`: 124 files passed and 3 skipped; 1,749 tests passed and 6 skipped. [agent-tools.test.ts](../tests/agent-tools.test.ts) is new. It covers the search, the question, the folder lock beside a stand-in Codex terminal, a normal stop, a crash and an unchanged provider record.
- `npm run test:release`: 18 passed.
- All nine desktop journeys passed. Afterwards only the dialog's wording about the folder lock changed, and the workbench journey passed again on that build. It adds a stand-in tool, declines and then accepts the question, checks that the terminal stays inside its box, is refused a second tool in the same folder, and opens the tool again from the palette without being asked.
- An earlier full run failed one test, because two page descriptions were longer than the 110 characters allowed. They were shortened.

**Not established.**

- **Real tools.** Only stand-in programs were opened. On the development Mac the search found one tool, Hermes, which was not started. The catalog's commands and arguments come from Orca's source and were not tried.
- **Windows and Linux.** The service tests and the journey steps for tools are skipped on Windows, where many tools install as command scripts. Nothing has run on Linux.
- **Packaged builds and remote CI.**

**Known limits.**

- A match is by name only, so an unrelated program with the same name is listed too. The dialog shows the full path.
- API keys in the shell's environment are not passed on. A tool that can sign in only that way cannot be used.
- A tool cannot be started with a prompt, and Topsl does not know what it is doing. It raises no notifications and does not keep the computer awake.
- The lock does not stop the owner from applying or committing an accepted result while a tool is open. As with provider terminals, those steps check the folder themselves.

## Other agent tools: choices and copies — 22 December 2026

**Follow-up, later the same day:** [the defaults changed](#other-agent-tools-defaults-prompts-and-status--22-december-2026), and starting prompts, folder trust and status were added. This entry records the state before that.

**Requested by the owner:** close the differences with Orca that the first version left. The [comparison](Orca_Comparison.md#other-agent-tools) says what now matches and what still differs.

**Implemented.**

- **Permission prompts**, chosen for each tool under Providers: its own settings (the default), **No prompts**, or **Ask for risky actions only**. The arguments are Orca's. 30 of the 44 tools have one for no prompts, and two for risky actions only ([agent-tools.ts](../packages/domain/agent-tools.ts)). The terminal's heading and its button say when prompts are off.
- **Copies.** A tool can open in a new Git worktree on its own `topsl/…` branch, or in one made before ([tool-copies.ts](../packages/workspace/tool-copies.ts)). Each copy has its own writer lease, so several tools work at once. Topsl does not merge them. It removes one after a native confirmation, and refuses while the copy holds uncommitted files or commits that no branch or tag has.
- **The login shell's environment**, chosen for each tool, through zsh or bash. The tool still starts in the folder Topsl reserved, even if the shell's own files change folder.
- **The question** is asked again on the first opening with fewer prompts or the shell's environment. It covers the exact arguments, so a change made while the owner answers is refused.
- **An added program** with a known file name gets that tool's arguments and choices.
- **An opened terminal scrolls into view** and is named at once. Before, its heading briefly said "Native session".

**Defects found in this work before it was finished, each fixed with a test that failed first.** With `status.showUntrackedFiles=no` in Git's settings, removing a copy deleted new files without a refusal. A `cd` in the shell's own files moved the tool to another folder. A copy whose folder was gone was reported to have no commits, without a check. A copy that could not be finished stayed in the list. One more was fixed on review, with a test added afterwards: cleaning up a missing copy would also have cleared Git's records of the owner's other missing worktrees.

**A guard that changed.** [terminal-modes.test.ts](../tests/terminal-modes.test.ts) allowed the words for bypassing permissions in one source file only. It now also allows the tool catalog. [agent-tools.test.ts](../tests/agent-tools.test.ts) checks that no tool receives such an argument unless the owner chose it.

**Verification** (macOS 27.0 arm64, uncommitted changes on `fe4f9b9`, stand-in programs only):

- `npm run typecheck` and `npm run build`: passed.
- `npm test`, as three shards with `--maxWorkers=2`: 124 files passed and 3 skipped; 1,763 tests passed and 6 skipped. `agent-tools.test.ts` has 33 of them. They cover each choice and its question, both shells, tools open side by side, and every refusal to remove a copy, with real Git repositories.
- `npm run test:release`: 18 passed.
- All nine desktop journeys passed, in two parallel lanes. The workbench journey now also sets a stand-in named `gemini` to **No prompts**, checks the question and the `--yolo` argument, opens it in a copy beside the first tool, switches between the two, and removes the copy.

**Not established.**

- **Real tools.** None was opened, so whether each tool accepts Orca's argument, and what it then does, is untested.
- **Windows and Linux.** The service tests for tools and copies and the journey steps are skipped on Windows. Starting through the login shell is not offered there. Nothing has run on Linux.
- **Packaged builds and remote CI.**

**Known limits.**

- Topsl does not mark folders as trusted in a tool's own configuration. A tool may ask once in each new copy.
- Copies hold only what is committed. Installed packages and ignored settings files are missing until the tool or the owner adds them.
- **No prompts** relies on the tool. Topsl does not sandbox it, and it can reach anything the owner's account can.
- A tool cannot be started with a prompt, and Topsl does not track its status, sessions or usage.

## Other agent tools: defaults, prompts and status — 22 December 2026

**Follow-up — 23 December 2026:** The question for all tools described here was removed, and plan limits and Windows support were added ([record](#other-agent-tools-no-question-plan-limits-and-windows--23-december-2026)). The rest still applies.

**Requested by the owner:** "close all the difference". The [comparison](Orca_Comparison.md#other-agent-tools) says what still differs and why, and the [design](Topsl_Design.md#514-other-agent-tools-in-a-project-terminal) gives the rules.

**Implemented.**

- **Orca's defaults.** Unless the owner chose otherwise, a tool opens without permission prompts where it can, in the login shell's environment, and in a new copy of a project in Git. **Providers → Other agent tools → How tools open** changes each of these.
- **One question for all tools**, before the first one opens and again when a later opening goes further. It replaces the question for each program, which **Ask before each program opens for the first time** brings back.
- **A starting prompt.** 21 tools take it as an argument. For the others Topsl waits until the terminal takes pasted text and rests, then pastes it ([tool-follower.ts](../packages/runtime/tool-follower.ts)). A prompt that could not be handed over is shown, to copy.
- **Folder trust** in the settings of Antigravity, Copilot, Cursor, Kimi, Qoder, Qoder China and Qwen Code ([tool-settings.ts](../packages/applications/tool-settings.ts)). The owner's other entries and comments stay.
- **Status.** 27 tools get a hook or plugin that writes events into a private folder ([tool-integrations.ts](../packages/applications/tool-integrations.ts), [tool-inbox.ts](../packages/runtime/tool-inbox.ts)). For all tools Topsl also reads the status that terminals report. The interface shows **Working**, **Waiting for you** or **Ready**. Notifications, the badge and keep-awake include tools.
- **Earlier sessions** can be opened again where they worked, for tools whose hook names the session.
- **Recorded usage** of OpenCode and Muse in the last 30 days, read on request ([tool-usage.ts](../packages/applications/tool-usage.ts)).

**Defects found in this work before it was finished, each fixed.**

- The built app did not start: a new package loads its own files in a way the bundler cannot follow, so the service stopped. All unit tests had passed. The [build settings](../scripts/build-config.mjs) now name another entry of that package.
- Removing an entry from a tool's list also removed the owner's comment beside it.
- A prompt was pasted at once when the owner had taken longer than 20 seconds to answer a question of the tool.

**Verification** (finished 23 December 2026; macOS 27.0 arm64, uncommitted changes on `fe4f9b9`, stand-in programs only):

- `npm run typecheck` and `npm run build`: passed.
- `npm test`, as three shards with `--maxWorkers=2`: 128 files passed and 3 skipped; 1,832 tests passed and 6 skipped. New are [tool-signals](../tests/tool-signals.test.ts), [tool-follower](../tests/tool-follower.test.ts), [tool-integrations](../tests/tool-integrations.test.ts) and [tool-usage](../tests/tool-usage.test.ts); [agent-tools](../tests/agent-tools.test.ts) and [attention](../tests/attention.test.ts) grew.
- `npm run test:release`: 18 passed.
- All nine desktop journeys passed, in two parallel lanes. The workbench journey now also reads the question for all tools, starts a stand-in named `gemini` with a prompt, follows its status through Topsl's real hook file, and opens its session again.
- An earlier full run failed three plugin tests. The fault was in the tests: they started a helper program with Electron as an application instead of as Node. They were corrected, and the full suite was run again.
- Not run: `scripts/campaign-packaged-test.mjs`. It now turns the graphics-card drawing off before it reads a terminal, and only its syntax was checked.

**Not established.**

- **Real tools.** None was opened, and no real settings file was changed. The arguments, settings files, hook formats and records come from Orca's source. The tests run each hook command and load each plugin in temporary folders, with events written for the test.
- **Windows and Linux.** There are no status hooks and no login shell on Windows, and the journey steps are skipped there. Nothing has run on Linux.
- **Packaged builds and remote CI.**

**Known limits.**

- Without prompts, a tool can do anything the owner's account can. Topsl does not sandbox it.
- After the question for all tools, a program that changed on disk opens unasked.
- A starting prompt passed as an argument can be seen by other programs on the computer while the tool runs.
- Trust that Topsl added for a project folder stays in the tool's settings.
- Status is what the tool says. Kiro's approval questions show as **Working**. OpenCode versions with the older plugin interface report through the terminal only.
- Copies hold only what is committed. Installed packages and ignored settings files are missing until the tool or the owner adds them.

## Tabs and split panes — 23 December 2026

**Requested by the owner:** "yes, add split panes and tabs", for terminals and diffs, after the [comparison of the two interfaces](Orca_Comparison.md#what-orcas-interface-runs-on). The [design](Topsl_Design.md#207-native-terminal-experience) has the decisions.

**Implemented** on **Provider tools**, in place of the single terminal:

- **Tabs and panes** ([model](../packages/domain/pane-layout.ts), [page](../apps/desktop/renderer/components/pane-area.tsx)). Every running terminal of the project has a tab. Panes split with a button, from the palette, or by dragging a tab to an edge. The line between them moves by mouse or arrow keys. **Fill the page** hides the rest of the page.
- **Changes in a folder** ([reader](../packages/workspace/folder-changes.ts), [tab](../apps/desktop/renderer/components/folder-changes.tsx)). The tab lists the files that differ and shows each one's line diff, for a tool's copy or the project folder.
- **Remembered layout**, per project, in the encrypted database.
- **Shortcuts** for the previous and next tab and the next pane. They also work inside a terminal.

The buttons **Show active native terminal** and **Show** *tool* are gone; the tabs replace them.

**Verification** (23 December 2026; macOS 27.0 arm64, uncommitted changes on `fe4f9b9`):

- `npm run typecheck`, `npm run build` and `git diff --check` passed. `npm run test:release` passed 18 of 18.
- The full unit suite in three parts (`npm test -- --shard=1/3` to `3/3`): 1,894 passed, 6 skipped, none failed.
- All nine desktop journeys passed (`npm run test:desktop -- scripts/desktop-….mjs`). The workbench journey has 39 checks. With stand-in tools it splits a pane, drags a tab to an edge, moves the line and changes panes by keyboard, opens changes with a diff, fills the page, reloads it, joins panes and uses a 780-pixel window. The main journey opens a stand-in Claude Code, reloads the page and finds its tab and permission mode again.
- Screenshots were looked at in both themes and in the narrow window.

**Defects found by these runs and fixed before the final one:**

- The page was not told about open Codex and Claude Code terminals. Their heading lost the permission mode, and after a reload a running one would have been marked as ended. The service now sends the open terminals with every state, and whenever they change.
- A test in `workflow-service` read the stand-in's record without waiting for it. It failed at times on the code from before this work too (1 of 3 runs). It now waits.

Three scripts that are run by hand (`campaign-ui-test`, `campaign-packaged-test` and `campaign-inspection`) looked for the removed buttons. They were adapted, but only their syntax was checked.

**Follow-up — remote CI (23 December 2026, pull request [#55](https://github.com/Piore-Galore/Topsl/pull/55) at `95d8153`, after merging `main`).** This covers all the work of 22 and 23 December from the [Orca comparison](Orca_Comparison.md), not only the panes.

- "Compile Topsl" ([run 51219393448](https://github.com/Piore-Galore/Topsl/actions/runs/51219393448)) passed on Linux x64 and on both kinds of Mac: the unit suite, the main desktop journey, the package, and the packaged session journey.
- On Windows x64 the unit suite passed 1,682 tests, skipped 210 and failed 8, so the later steps did not run. All eight were assumptions in the tests, not faults in Topsl: the null device as a Git settings file, Unix file permissions, `/` in paths, and `/` as a folder around the home folder. The tests were corrected. One of them also used a file name that Windows does not allow. Later results are on the pull request.
- The Windows run skips the tests that open other agent tools, and the main journey skips its terminal steps there. So opening tools, their status hooks, and tabs and panes have still not run on Windows.

**Follow-up — merge and a fix after it (25 and 26 December 2026).** At `25d7369` all eight required checks passed, including both on Windows x64, and the pull request was merged as `8a61087`. In the runs that followed on `main`, GitHub had no machine for two Apple silicon jobs, and one unit test failed on Linux x64 ([run 51762417585](https://github.com/Piore-Galore/Topsl/actions/runs/51762417585)): "only plain files of a sensible size are read".

- **The test** wrote its large file straight into the watched folder, so the inbox could read it while it was still small. It now moves the file in whole, as the status hooks do.
- **Topsl** compared a status file's size with the limit and then read it without one. A file that grew in between was read in full. [The inbox](../packages/runtime/tool-inbox.ts) now opens the file once, does not follow a link on macOS and Linux, and stops at the limit.
- **Measured on macOS** with a file that grows during the read: more than the limit was read in 732 of 800 tries before the change, and in none of 800 after it. A new unit test covers the limit, links, pipes, folders and missing files.

**Not established.**

- **Real tools.** The terminals ran stand-in programs.
- **Windows and Linux**, including their shortcuts inside a terminal, packaged builds and remote CI.
- **Screen readers.** Tabs, panes and lines have names and roles, but no screen reader was used.
- **Many busy terminals at once**, and very large repositories.

**Known limits.**

- Topsl's sessions do not open in tabs, and a tab cannot move to another window.
- Terminals do not come back after a restart. Only the changes tabs and the sizes do.
- A changes tab shows the folder at the moment it was read. It lists up to 500 files, and names binary files and files over 500 KB without a diff.
- The changes in the project folder are compared with its last commit, so work that a tool commits there disappears from the list. In a tool's copy, commits stay in the list.

## Other agent tools: no question, plan limits and Windows — 23 December 2026

**Requested by the owner:** "close the first three differences" that the [comparison](Orca_Comparison.md#other-agent-tools) listed. The [design](Topsl_Design.md#514-other-agent-tools-in-a-project-terminal) has the changed rules.

**Implemented.**

- **No question.** Tools open at once, in the way set under **How tools open**. The text beside the button says when a tool works without prompts and with the shell's API keys. **Ask before each program opens for the first time** is off by default and shows the earlier dialog for each program.
- **Plan limits** of 12 tools ([tool-limits.ts](../packages/applications/tool-limits.ts), [runtime](../packages/runtime/tool-limits.ts)). They are read on request, or every 15 minutes if the owner turns that on. The sidebar shows a tool once 80% of a limit is used. The values stay in memory.

| Source | Tools |
| --- | --- |
| The tool's own command | Antigravity (from 1.5.22), Muse (from 1.4.13), and Grok for a sign-in that is not xAI's |
| The GitHub CLI, or what Copilot itself last heard | Copilot |
| The sign-in the tool stored | Cursor, Grok, Kimi, OpenCode Go, ZCode, and Gemini CLI if the owner includes it |
| An API key from the shell | DeepSeek Harness, MiniMax Code, Mistral Vibe (its own files and keychain entry come first), OpenCode Go if its files have none |

- **Gemini CLI is off by default.** [Google's terms](https://github.com/google-gemini/gemini-cli/blob/main/docs/resources/tos-privacy.md), read on 23 December 2026, call this use of its sign-in a violation that may end in suspension of the account. The setting says so.
- **Windows.** The status hook is a command script with a small reader that runs in Topsl's own program ([tool-plugins.ts](../packages/applications/tool-plugins.ts)). Each tool gets the command form that its own shell reads ([tool-integrations.ts](../packages/applications/tool-integrations.ts)). Tools start through PowerShell, with the owner's profile and variables ([tool-launch.ts](../packages/applications/tool-launch.ts)). The search also reads the current path from the registry. A starting prompt is always pasted there.

**A defect found in this work before it was finished, and fixed:** closing Topsl while the system asked about its keychain would have waited longer than the service allows. Closing now ends such a program.

**Verification** (23 December 2026; macOS 27.0 arm64, uncommitted changes on `fe4f9b9`):

- `npm run typecheck`, `npm run build` and `git diff --check` passed. `npm run test:release` passed 18 of 18.
- The full unit suite in three parts (`npm test -- --shard=1/3` to `3/3`): 1,864 passed, 4 failed, 6 skipped. All four failures were time limits on a very busy computer (load average 65 to 150):
  - One test each in `markdown` and `workflow-service` passed when run alone.
  - "more than 20,000 identified partial deltas…" in `campaign-apps-providers-runtime` failed twice more, then passed 3 of 3 runs. The code from before this work passed 3 of 3 with the same processor time.
  - "the upgrade refuses to run beneath another writer…" in `proxy-retirement` also fails on the code from before this work. Its own limit is 20 seconds, and it does about 19 seconds of work, mostly waiting on purpose. With a longer limit it passed on both.
- All nine desktop journeys passed. The workbench journey first failed 2 of its 31 checks, because the script did not wait for a setting to be stored. The script was corrected, and the second run passed all 31.

These runs were made before [tabs and split panes](#tabs-and-split-panes--23-december-2026) were added. That section has the later ones.

**Not established.**

- **Real services and sign-ins.** No real sign-in, key or keychain was read, and no service was asked. The addresses, requests and answers come from Orca's source. The tests use made-up sign-ins in temporary folders and a stand-in for the network.
- **Terms.** Only Google's were read. Whether the other services allow this use is unknown.
- **Windows.** Nothing ran there. The tests check the commands, settings and scripts as text on macOS, and run only the reader. Whether each tool accepts its command, and whether PowerShell and the registry behave as expected, is untested.
- **Real tools, Linux, packaged builds and remote CI.**

**Known limits.**

- Topsl renews no sign-in in a tool's files. An expired one is reported until the tool signs in again. For Gemini CLI alone, Topsl gets a fresh one for the single reading and does not keep it.
- Cursor may keep its sign-in in the keychain only. Then its limits are read when the owner asks, not every 15 minutes.
- Not covered: MiniMax's service for China, a ZCode key in the system's keychain, ZCode team plans, Mistral's browser sign-in, OpenCode's console sign-in and cookies, Kimi with a server of its own, and Cursor's encrypted app storage.
- These services are not documented for this use and can change without notice.
- The known limits of the [earlier version](#other-agent-tools-defaults-prompts-and-status--22-december-2026) still apply. A changed program always opens unasked, unless the owner turned the question on.

## Terminals drawn by the graphics card — 22 December 2026

**Requested by the owner:** find out what Orca's interface runs on, and use it if it is better. [It runs on the same foundation](Orca_Comparison.md#what-orcas-interface-runs-on) as Topsl. Its way of drawing terminals is better, and was adopted.

**Implemented.** Terminals are drawn with WebGL ([terminal-renderer.ts](../apps/desktop/renderer/state/terminal-renderer.ts)). Without a graphics card, with one emulated in software, or once the connection to it is lost, xterm.js draws page elements as before. **Settings → Appearance → Draw terminals with the graphics card** turns it off, also for open terminals. Test profiles start with it off, because the journeys read terminal text from the page.

**Measurement** (Electron on an Apple M5, four rounds in alternating order, 24 seconds in all):

| | Page elements | Graphics card |
| --- | --- | --- |
| Processor time of the page for one full-screen redraw | 21.8–23.0 ms | 3.2–4.0 ms |
| Frames shown each second | 60 | 60 |
| Showing 15,000 lines of output | 34–59 ms | 39–48 ms |

So it saves processor time while a tool repaints its screen. It did not make output appear faster.

**Verification** (22 and 23 December 2026, macOS 27.0 arm64): the workbench journey turns the setting on for an open terminal, finds it drawn by the graphics card, turns it off and reads the same text from the page. A unit test covers which graphics cards count as software. The runs are those listed [above](#other-agent-tools-defaults-prompts-and-status--22-december-2026).

**Not established:** Windows, Linux, several displays, waking from sleep, and long use with many terminals.
