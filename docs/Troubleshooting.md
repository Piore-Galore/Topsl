# Troubleshooting

What Topsl's most common messages mean and what to do. Written on 22 December 2026 from the messages in the current source. [Implementation status](Implementation_Status.md) lists what is not supported yet.

## Start here

1. Open **Settings → Diagnostics**. On a locked Topsl, the same buttons are on the lock screen.
2. **Show log folder** opens the local log. It records crashes and unexpected exits, never prompts, replies or terminal output.
3. **Export diagnostics** shows a report in full before you save it. It holds versions, your operating system, the CLIs Topsl found and the last 50 log lines. Nothing is sent anywhere.

## The vault does not open

| What you see | Why | What to do |
| --- | --- | --- |
| "Create vault", with two passphrase fields | This computer has no secure credential store, and there is no vault yet | Choose a passphrase of at least 12 characters and keep it safe. Topsl cannot recover it. |
| "Your computer's credential store unlocks this vault, and it is not available now." | The key is held by the operating system, which is locked or signed out | Unlock or sign in to it, then choose **Try again**. |
| "Topsl does not recognise the vault file on this computer and leaves it untouched." | `vault.json` is damaged or was written by a different version | Keep the file. Restore a copy from a backup, or open the profile with a compatible version. |
| A passphrase vault rejects your passphrase | It is not the one this vault was created with | Try again. Without it the history cannot be read. |

Keep a copy of the database and `vault.json` together, made while Topsl is closed. Topsl has no backup feature yet.

## A coordinator is marked "Not ready"

| Message | What to do |
| --- | --- |
| "Not qualified yet. Qualify it under Providers." | Open **Providers**, choose **Connect / test**, then qualify the runtime. This runs a few short live turns that count toward your plan. |
| "Its qualification no longer matches this executable, account or host." | The CLI was updated or you signed in to another account. Qualify it again. Providers says which part changed. |
| "Its model list is stale or not from the signed-in account." | Choose **Connect / test** again. |
| "Its qualification did not pass …" | Only work that needs the named check is blocked. Qualify again; if it fails the same way, Providers shows what each check observed. |

A message you have typed stays in the message box while **Start session** is unavailable.

## A run does not start

| Message | What to do |
| --- | --- |
| "API or third-party billing environment is present (…)" | Topsl refuses to start a provider while a variable such as `ANTHROPIC_API_KEY` or `OPENAI_BASE_URL` is set, so that work never moves to another bill. Start Topsl from the Dock or a clean terminal, or unset the named variables. |
| "The installed executable changed. Rediscover and reconnect before running." | The CLI was updated. Open **Providers**, refresh, and trust the new executable. |
| "Select the native executable. Shell wrappers are not launched by the structured broker." | On Windows, choose the program itself with **Locate a runtime**, not a `.cmd` file. |
| "The qualification folder … is inside …" | Topsl cannot judge the sandbox from inside the system's temporary folder. Keep the Topsl profile elsewhere. |

## Another agent tool does not open

| What you see | What to do |
| --- | --- |
| A tool you installed is not listed | Open **Providers → Other agent tools** and choose **Look again**. If it is still missing, choose **Add a program…** and pick its file. |
| "This workspace already has a native session or writer lease." | Something else is working in this folder. Finish or close it first, or choose **A new copy** under **Works in**. |
| "Workspace has an uncertain execution." or a note that a tool "was open when Topsl stopped" | On the project's card or **Provider tools**, choose **Confirm … has ended**. If its process still runs, close it first. For a provider session, reconcile the run instead. |
| "… or its settings changed after you confirmed it." | The program was updated, or its choices under **Providers** changed, while you were answering. Open it again and check the question. |
| "A copy needs a Git repository" or "this repository has none yet" | A copy is a Git worktree of the last commit. Commit once first, or open the tool in the project folder. |
| "This copy has … uncommitted files" | Topsl does not delete unsaved work. Commit or discard it in the copy's folder, then choose **Remove…** again. |
| **Permission prompts** offers no choice | Topsl knows no argument for this tool. Change its permissions in the tool's own settings. |
| The tool says that you are not signed in | Use the tool's own login or configuration file. If it needs an API key from your shell, set its **Environment** under **Providers → Other agent tools** to your shell's. |
| A tool acts without asking | That is the default. Under **Providers → Other agent tools → How tools open**, set **Permission prompts** to **As each tool is set up**, or change it for that tool alone. It applies the next time the tool opens. |
| No **Working** or **Ready** beside a tool | Topsl knows only what the tool reports. Some tools report nothing. |
| **Read plan limits** says "Not signed in, or the sign-in has expired." | Topsl uses the sign-in that the tool stored and never renews it. Open the tool once so that it signs in again, then read the limits again. |
| Cursor's limits "keep … in the system's keychain" | Choose **Read plan limits**, and allow Topsl's request if your system asks. The reading every 15 minutes never uses the keychain. |
| "Topsl reads this with … from your shell, which is not set." | Set that API key where your shell reads it, such as `~/.zshrc`. On Windows, set it as a user variable and start Topsl again. |
| "Topsl reads …'s status from its terminal only." or "… may ask whether you trust this folder." | Topsl could not change that tool's settings file, and left it as it was. The message says why. The tool works without it. |
| "… didn't take your prompt." | The tool was not ready in time, or you typed first. Choose **Copy prompt** and paste it in the terminal. |
| "Topsl's hook is still in these files." | The files could not be changed. The hook does nothing outside Topsl. The message names each file; remove what mentions Topsl in it yourself. |
| Terminal text is missing or looks wrong | Turn off **Settings → Appearance → Draw terminals with the graphics card**. |

## A result cannot be applied or committed

Applying writes the accepted files. Committing is a separate step that you start and confirm afterwards.

| Message | What to do |
| --- | --- |
| "The project folder has uncommitted or untracked changes (…)" | Commit, stash or remove the listed files, then apply again. |
| "The project folder is inside a larger Git repository." | Topsl commits only when the project folder is the top of its repository. Commit in Git instead. |
| "A merge is in progress." (or a rebase, cherry-pick or revert) | Finish or abort it in Git first. |
| "Git has no author name or email for this folder." | Set `user.name` and `user.email` in Git. |
| "A file changed after Topsl applied it (…)" | Topsl commits only what it wrote. Commit in Git instead. |
| "Git ignores …, so Topsl cannot commit it." | Change the ignore rule, or leave the file uncommitted. |
| "Git did not commit." followed by output | Usually one of the repository's own hooks failed. Fix what it reports and commit again. Nothing was committed. |
| "Git was stopped before it finished …" beside a commit | The commit exists, but a hook that runs after it was cut off. Check whether that hook's work is complete. |

## Notifications do not appear

- Topsl notifies only while its window is **not** in front, and only while it is open and unlocked.
- Check **Settings → Attention**, then your operating system's notification settings for Topsl. An unsigned build may be refused permission there; Topsl cannot tell you when that happens.
- Windows shows no number on the taskbar button. The button flashes instead.
- **Keep this computer awake while work runs** does not stop a closed laptop from sleeping.

## A shortcut does nothing

- In a terminal on Windows and Linux only **Ctrl+Shift+K** (the palette), **Ctrl+Shift+F** (find), and **Ctrl+Page Up**, **Ctrl+Page Down** and **Ctrl+Shift+Page Down** (tabs and panes) belong to Topsl. The other keys go to the program.
- A terminal's tab has no × while its program runs. **Close session** ends the program and closes the tab.
- Shortcuts are ignored while a dialog is open, apart from closing the command palette.
- **Command/Ctrl+/** lists every shortcut.

## Usage shows as unknown

Topsl shows only what a CLI reported. The sidebar shows "usage unknown" once every reading for that provider is older than 15 minutes or has passed its reset time. Refresh it under **Providers**.

## macOS says that Topsl is damaged

See [macOS reports that Topsl is damaged](../README.md#macos-reports-that-topsl-is-damaged).
