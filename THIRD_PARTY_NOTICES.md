# Third-party notices

Topsl is distributed under the [MIT License](LICENSE). Packages that Topsl bundles keep their own licenses; each package's license text ships with it inside `node_modules` in the packaged application.

This file lists the dependencies and protocol references that the [native harness](docs/Native_Harness_Plan.md) added on 5 November 2026, and what the [Orca comparison](docs/Orca_Comparison.md) added on 22 December 2026: terminal add-ons, two parsers and the knowledge of other agent tools.

| Package | Version | License | Use in Topsl |
|---|---|---|---|
| [`@anthropic-ai/sandbox-runtime`](https://github.com/anthropics/sandbox-runtime) | 0.0.81 | Apache-2.0 | Runs each native tool command, hook and local MCP server in its own macOS Seatbelt sandbox, through the package's `srt` program (`packages/harness/sandbox.ts`). Unmodified. The package describes itself as a beta research preview. |
| `commander` (dependency of sandbox-runtime) | 12.1.0 | MIT | Used by `srt`. |
| `zod` (dependency of sandbox-runtime) | 3.25.76 | MIT | Used by `srt`. |
| `@pondwader/socks5-server` (dependency of sandbox-runtime) | 1.0.10 | MIT | Used by `srt`'s network proxy. |
| `node-forge` (dependency of sandbox-runtime) | 1.4.3 | BSD-3-Clause OR GPL-2.0 | Used by `srt`. Topsl distributes it under the BSD-3-Clause option. |
| [`@xterm/addon-search`](https://github.com/xtermjs/xterm.js) | 0.16.0 | MIT | Find in the terminal. Unmodified. |
| [`@xterm/addon-web-links`](https://github.com/xtermjs/xterm.js) | 0.12.0 | MIT | Finds web addresses in terminal output; Topsl decides what a click does. Unmodified. |
| [`@xterm/addon-webgl`](https://github.com/xtermjs/xterm.js) | 0.19.0 | MIT | Draws the terminal with the graphics card. Unmodified. |
| [`jsonc-parser`](https://github.com/microsoft/node-jsonc-parser) | 3.3.1 | MIT | Adds Topsl's entries to other agent tools' JSON settings without losing comments (`packages/applications/tool-settings.ts`). Unmodified. |
| [`yaml`](https://github.com/eemeli/yaml) | 2.9.1 | ISC | The same for YAML settings (`packages/applications/tool-integrations.ts`). Unmodified. |

The sandbox-runtime package also contains `vendor/` helpers for Linux and Windows. They are packaged with it but not used: Topsl qualifies native containment on macOS only.

Apache-2.0 requires that redistributions include the license text and any NOTICE file the package provides. The sandbox-runtime package ships its `LICENSE` file and provides no separate NOTICE file at version 0.0.81.

## Orca agent catalog

Topsl's knowledge of other agent tools comes from [Orca](https://github.com/stablyai/orca) at commit `159c329` (MIT):

- names, commands, and the arguments for the interactive screen, permissions, a starting prompt and an earlier session (`packages/domain/agent-tools.ts`), and part of the list of install folders (`packages/applications/agent-tools.ts`);
- how a tool's terminal shows its status (`packages/domain/tool-signals.ts`), and what each tool's hook events mean (`packages/domain/tool-hook-events.ts`);
- where the tools keep folder trust and hooks, and in which form (`packages/applications/tool-settings.ts`, `tool-integrations.ts` and `tool-plugins.ts`);
- where OpenCode and Muse record their usage (`packages/applications/tool-usage.ts`);
- where the tools keep a sign-in, how their services are asked for plan limits, and what the answers mean (`packages/applications/tool-limits.ts`, `packages/domain/tool-limits.ts`);
- how programs start on Windows, and which program reads each tool's hook command there (`packages/applications/tool-launch.ts`, `tool-integrations.ts`).

The code was written for Topsl. Like Orca, Topsl passes the arguments that skip permissions by default. Orca's license:

```text
MIT License

Copyright (c) 2026 Lovecast Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Retired: Claude subscription protocol reference

From commit `4f82336` to `837a1f7` (5 November 2026), Topsl's experimental direct Claude adapter was an independent TypeScript implementation of the OAuth and Messages protocol inspected in [CLIProxyAPI](https://github.com/router-for-me/CLIProxyAPI/tree/e6e5708e677adb2463d45accdd24bc9fd028ddd8) (MIT), and this file carried that project's license text. The adapter was removed later on 5 November 2026 ([plan §1.3](docs/Native_Harness_Plan.md#13-follow-up--direct-claude-plan-retired-again-and-external-model-services)). It lived in `packages/proxy/oauth/claude.ts`, the Claude request headers in `packages/proxy/adapters.ts`, and `tests/proxy-claude-auth.test.ts`; all three are gone, and the shared protocol serializers were never derived from that project. No code derived from it remains, so this revision no longer reproduces its license. Earlier commits that contain the adapter keep the license text in their own copy of this file.
