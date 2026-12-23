// The workbench journey: setup steps, the composer's file mentions, drops and
// blocked Send, the command palette, shortcuts, the Attention, Keyboard and
// Diagnostics settings, confirmed links and another agent tool in a terminal
// (docs/Orca_Comparison.md). It runs in its own temporary profile with a
// synthetic project, a stand-in agent tool and no provider.
import { _electron as electron } from "@playwright/test";
import {
  mkdtemp,
  mkdir,
  writeFile,
  rm,
  readFile,
  readdir,
} from "node:fs/promises";
import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { navigate } from "./desktop-navigation.mjs";
const out = path.resolve("test-results/workbench");
await mkdir(out, { recursive: true });
const profile = await mkdtemp(path.join(os.tmpdir(), "topsl-test-walk-"));
const folder = path.join(profile, "Walk project");
await mkdir(path.join(folder, "src"), { recursive: true });
await writeFile(path.join(folder, "src", "parser.ts"), "export const a = 1;\n");
await writeFile(path.join(folder, "src", "my notes.md"), "# Notes\n");
const git = (...a) =>
  execFileSync("git", a, { cwd: folder, stdio: ["ignore", "pipe", "ignore"] });
git("init", "-q");
git("add", ".");
git(
  "-c",
  "user.name=T",
  "-c",
  "user.email=t@example.test",
  "commit",
  "-qm",
  "start",
);
const env = { ...process.env, TOPSL_TEST_PROFILE: profile };
delete env.ELECTRON_RUN_AS_NODE;
const app = await electron.launch({
  args: [
    ...(process.platform === "linux" && process.env.CI ? ["--no-sandbox"] : []),
    ".",
  ],
  env,
  timeout: 90000,
});
const errors = [];
let failed = 0;
const check = async (name, fn) => {
  try {
    const v = await fn();
    console.log(
      v === false ? (failed++, "FAIL") : "ok  ",
      name,
      typeof v === "string" ? "- " + v : "",
    );
  } catch (e) {
    failed++;
    console.log("FAIL", name, "-", String(e.message).split("\n")[0]);
  }
};
const mod = process.platform === "darwin" ? "Meta" : "Control";
try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => errors.push(e.message));
  const shot = (n) => page.screenshot({ path: path.join(out, n + ".png") });
  await page
    .getByRole("heading", { name: "Projects", exact: true })
    .waitFor({ timeout: 60000 });
  await app.evaluate(({ dialog, shell }, f) => {
    globalThis.asked = [];
    globalThis.opened = [];
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [globalThis.picked ?? f],
    });
    dialog.showMessageBox = async (...a) => {
      const o = a.at(-1);
      globalThis.asked.push(o.message + " | " + o.detail);
      return { response: globalThis.answer ?? 1, checkboxChecked: false };
    };
    shell.openExternal = async (u) => {
      globalThis.opened.push(u);
    };
  }, folder);
  await check("setup steps on Projects", async () =>
    (await page.getByText(/setup/i).first().innerText()).slice(0, 80),
  );
  await shot("1-projects");
  await page.getByRole("button", { name: "+ Add folder", exact: true }).click();
  await page.getByRole("region", { name: "New session" }).waitFor();
  await page.waitForTimeout(2500);
  await shot("2-new-session");
  const box = page
    .getByRole("combobox", { name: "Message" })
    .or(page.getByRole("textbox", { name: "Message" }))
    .first();
  const send = page.locator(".thread-composer button.primary");
  const suggestions = page.locator(
    ".thread-composer [role=listbox] [role=option]",
  );
  await check("typing works while Send is blocked with a reason", async () => {
    await box.fill("hello");
    if (!(await send.isDisabled())) return false;
    return (await page.locator(".thread-composer").innerText())
      .replace(/\s+/g, " ")
      .slice(0, 170);
  });
  await check(
    "the message box is on screen before setup is finished",
    async () => {
      const edge = await box.boundingBox();
      return (
        !!edge &&
        edge.y + edge.height <= (await page.evaluate(() => innerHeight))
      );
    },
  );
  await check("@ mention inserts a path", async () => {
    await box.fill("");
    await box.pressSequentially("look at @pars", { delay: 40 });
    await suggestions
      .filter({ hasText: /parser\.ts/ })
      .first()
      .waitFor();
    await shot("3-mention");
    await box.press("Enter");
    return await box.inputValue();
  });
  await check("a path with spaces is quoted", async () => {
    await box.fill("");
    await box.pressSequentially("@notes", { delay: 40 });
    await suggestions
      .filter({ hasText: /my notes/ })
      .first()
      .waitFor();
    await box.press("Tab");
    return await box.inputValue();
  });
  await check("mail addresses open no list", async () => {
    await box.fill("");
    await box.pressSequentially("me@parser", { delay: 30 });
    await page.waitForTimeout(500);
    return (await suggestions.count()) === 0;
  });
  await check("dropped project file becomes a relative path", async () => {
    await box.fill("");
    const input = await page.evaluateHandle(() => {
      const i = document.createElement("input");
      i.type = "file";
      i.id = "walk-file";
      document.body.append(i);
      return i;
    });
    await input
      .asElement()
      .setInputFiles(path.join(folder, "src", "parser.ts"));
    await page.evaluate(() => {
      const d = new DataTransfer();
      d.items.add(document.querySelector("#walk-file").files[0]);
      const t = document.querySelector(".thread-composer textarea");
      for (const n of ["dragenter", "dragover", "drop"])
        t.dispatchEvent(
          new DragEvent(n, {
            bubbles: true,
            cancelable: true,
            dataTransfer: d,
          }),
        );
      document.querySelector("#walk-file").remove();
    });
    await page.waitForTimeout(300);
    return await box.inputValue();
  });
  await check("palette opens, filters and jumps by keyboard", async () => {
    await page.keyboard.press(mod + "+k");
    await page.getByRole("dialog", { name: "Command palette" }).waitFor();
    await shot("4-palette");
    await page.keyboard.type("settin");
    await page.waitForTimeout(400);
    const first = await page
      .getByRole("dialog")
      .getByRole("option")
      .first()
      .innerText();
    await page.keyboard.press("Enter");
    await page
      .getByRole("heading", { name: "Settings", exact: true })
      .waitFor();
    return first.replace(/\s+/g, " ");
  });
  await check("palette says when nothing matches", async () => {
    await page.keyboard.press(mod + "+k");
    await page.keyboard.type("zzqqxx");
    await page.waitForTimeout(700);
    const t = await page.getByRole("dialog").innerText();
    await page.keyboard.press("Escape");
    return /nothing/i.test(t);
  });
  await check("shortcut list opens", async () => {
    await page.keyboard.press(mod + "+/");
    await page.getByRole("dialog", { name: /shortcuts/i }).waitFor();
    await shot("5-shortcuts");
    await page.keyboard.press("Escape");
    return true;
  });
  await check("settings sections", async () => {
    const h = await page.locator("main h2, main h3").allInnerTexts();
    await page.screenshot({
      path: path.join(out, "6-settings.png"),
      fullPage: true,
    });
    return ["Attention", "Keyboard", "Diagnostics"].every((x) => h.includes(x))
      ? h.join(", ")
      : false;
  });
  await check("attention setting is stored", async () => {
    await page.evaluate(() =>
      window.topsl.command({
        type: "attention-settings-set",
        needsYou: true,
        finished: false,
        keepAwake: true,
      }),
    );
    await page.waitForTimeout(400);
    return JSON.stringify(
      (await page.evaluate(() => window.topsl.command({ type: "state" })))
        .attention,
    );
  });
  await check("diagnostics preview has no home folder", async () => {
    const r = await page.evaluate(() =>
      window.topsl.command({ type: "diagnostics-export", step: "preview" }),
    );
    return !r.text.includes(os.homedir()) && r.text.includes("Electron");
  });
  await check("a link opens only after confirmation", async () => {
    await app.evaluate(() => {
      globalThis.answer = 0;
    });
    const no = await page.evaluate(() =>
      window.topsl.command({
        type: "open-external",
        url: "https://example.com/a?b=1",
      }),
    );
    await app.evaluate(() => {
      globalThis.answer = 1;
    });
    const yes = await page.evaluate(() =>
      window.topsl.command({
        type: "open-external",
        url: "https://example.com/a?b=1",
      }),
    );
    const opened = await app.evaluate(() => globalThis.opened);
    return !no.opened && yes.opened && opened.length === 1;
  });
  await check("file: and javascript: links are refused", async () => {
    for (const url of [
      "file:///etc/passwd",
      "javascript:alert(1)",
      "https://user:pw@example.com",
    ]) {
      const ok = await page.evaluate(
        (u) =>
          window.topsl.command({ type: "open-external", url: u }).then(
            (r) => r.opened,
            () => false,
          ),
        url,
      );
      if (ok) return false;
    }
    return true;
  });
  await check(
    mod + "+N opens New session and focuses the message",
    async () => {
      await page.keyboard.press(mod + "+n");
      await page.getByRole("region", { name: "New session" }).waitFor();
      await page.keyboard.press(mod + "+l");
      await page.waitForTimeout(200);
      return await page.evaluate(() =>
        document.activeElement?.getAttribute("aria-label"),
      );
    },
  );
  // The box shows what the service stored, so it changes a moment later.
  const turnOn = async (box) => {
    await box.click();
    await box.and(page.locator(":checked")).waitFor();
  };
  if (process.platform !== "win32") {
    const tool = path.join(profile, "stand-in-agent");
    await writeFile(
      tool,
      `#!/bin/sh\nprintf 'Stand-in agent in %s\\nArguments [%s]\\n' "$PWD" "$*"\nwhile read -r line; do [ "$line" = q ] && exit 0; done\n`,
      { mode: 0o700 },
    );
    const asked = () => app.evaluate(() => globalThis.asked);
    const answer = (value) =>
      app.evaluate((_, v) => {
        globalThis.answer = v;
      }, value);
    await check("a program is added under Other agent tools", async () => {
      await app.evaluate((_, file) => {
        globalThis.picked = file;
      }, tool);
      await page
        .getByRole("button", { name: "Providers", exact: true })
        .click();
      const section = page.getByRole("region", { name: "Other agent tools" });
      await section.scrollIntoViewIfNeeded();
      await section.getByRole("button", { name: "Add a program…" }).click();
      const row = section.getByRole("listitem");
      await row.waitFor();
      // Tools open at once unless the owner wants to be asked.
      const ask = section.getByRole("checkbox", {
        name: "Ask before each program opens for the first time",
      });
      if (await ask.isChecked()) return false;
      await turnOn(ask);
      await shot("8-agent-tools");
      return (await row.innerText()).replace(/\s+/g, " ");
    });
    const launcher = page.getByRole("region", { name: "Other agent tools" });
    // Each tab keeps its terminal, and only the one in front is shown.
    const terminal = page.locator(
      ".pane-content:not([hidden]) .terminal-panel",
    );
    await check("declining the question opens nothing", async () => {
      await navigate(page, "Provider tools");
      await launcher
        .getByRole("combobox", { name: "Other agent tool" })
        .selectOption({ label: "stand-in-agent" });
      const place = launcher.getByRole("combobox", { name: "Works in" });
      // A new copy is the default for a project in Git.
      if (
        (await place.locator("option:checked").innerText()) !==
        "A new copy if the project uses Git"
      )
        return false;
      await place.selectOption("project");
      await answer(0);
      await launcher
        .getByRole("button", { name: "Open stand-in-agent" })
        .click();
      await page.waitForTimeout(600);
      const text = (await asked()).at(-1);
      if ((await terminal.count()) || !text.includes(tool)) return false;
      return text.split("|")[0].trim();
    });
    await check("it opens in the project and says it is outside", async () => {
      await answer(1);
      await launcher
        .getByRole("button", { name: "Open stand-in-agent" })
        .click();
      await terminal.waitFor();
      await terminal.getByText(/Stand-in agent in .*Walk project/).waitFor();
      await shot("9-agent-tool-terminal");
      const heading = await terminal.innerText();
      return (
        heading.includes("outside Topsl's approvals") &&
        heading.includes("stand-in-agent")
      );
    });
    await check("the terminal stays inside its box", async () => {
      const box = await terminal.locator(":scope > .terminal").boundingBox();
      const inner = await terminal.locator(".xterm").boundingBox();
      const screen = await terminal.locator(".xterm-screen").boundingBox();
      return [inner, screen].every(
        (part) =>
          part.x + part.width <= box.x + box.width + 1 &&
          part.y + part.height <= box.y + box.height + 1,
      );
    });
    await check("a second tool cannot open in the same folder", async () => {
      const opened = await page.evaluate(async () => {
        const state = await window.topsl.command({ type: "state" });
        return window.topsl
          .command({
            type: "agent-tool-open",
            projectId: state.projects[0].id,
            toolId: state.agentTools.tools[0].id,
            place: "project",
          })
          .then(
            () => "opened",
            (error) => error.message,
          );
      });
      return opened === "opened" ? false : opened;
    });
    await check("the palette opens it again without asking", async () => {
      await page.evaluate(async () => {
        const state = await window.topsl.command({ type: "state" });
        await window.topsl.command({
          type: "terminal-close",
          id: state.agentTools.terminals[0].id,
        });
      });
      await page.waitForFunction(async () => {
        const state = await window.topsl.command({ type: "state" });
        return !state.agentTools.terminals.length;
      });
      await page.evaluate(() =>
        window.topsl.command({
          type: "agent-tool-defaults-set",
          askEach: false,
        }),
      );
      const before = (await asked()).length;
      await page.keyboard.press(mod + "+k");
      await page.keyboard.type("stand-in");
      await page
        .getByRole("dialog")
        .getByRole("option", {
          name: /Open stand-in-agent in the project folder/,
        })
        .click();
      await page.waitForFunction(async () => {
        const state = await window.topsl.command({ type: "state" });
        return state.agentTools.terminals.length === 1;
      });
      // Named at once, not first as a provider's session.
      const heading = await terminal.locator(".terminal-heading").innerText();
      return (
        (await asked()).length === before && heading.includes("stand-in-agent")
      );
    });
  }
  if (process.platform !== "win32") {
    const launcher = page.getByRole("region", { name: "Other agent tools" });
    // Each tab keeps its terminal, and only the one in front is shown.
    const terminal = page.locator(
      ".pane-content:not([hidden]) .terminal-panel",
    );
    await check(
      "a known program can be set to work without prompts",
      async () => {
        const known = path.join(profile, "gemini");
        // It takes pasted text and reports through Topsl's own hook.
        await writeFile(
          known,
          `#!/bin/sh
hook() { printf '%s' "$2" | /bin/sh "$(dirname "$(dirname "$TOPSL_TOOL_EVENTS")")/tool-hooks/topsl-tool-hook.sh" gemini "$1"; }
printf 'Stand-in agent in %s\\nArguments [%s]\\n' "$PWD" "$*"
while read -r line; do
  case "$line" in
    q) exit 0 ;;
    work) hook BeforeAgent '{"session_id":"walk-1"}' ;;
    done) hook AfterAgent '{"session_id":"walk-1"}' ;;
  esac
done
`,
          { mode: 0o700 },
        );
        await app.evaluate((_, file) => {
          globalThis.picked = file;
        }, known);
        await page
          .getByRole("button", { name: "Providers", exact: true })
          .click();
        const section = page.getByRole("region", { name: "Other agent tools" });
        await section.getByRole("button", { name: "Add a program…" }).click();
        const prompts = section.getByRole("combobox", {
          name: "Permission prompts for gemini",
        });
        // The default already, and said again beside the button that opens it.
        if ((await prompts.inputValue()) !== "none") return false;
        await section.getByText("How tools open").scrollIntoViewIfNeeded();
        await shot("10-agent-tool-defaults");
        await prompts.scrollIntoViewIfNeeded();
        await shot("10-agent-tool-choices");
        return await prompts.locator("option").allInnerTexts();
      },
    );
    await check(
      "plan limits are read when asked, Gemini's by choice",
      async () => {
        const section = page.getByRole("region", { name: "Other agent tools" });
        const read = section.getByRole("button", { name: "Read plan limits" });
        await read.click();
        await section.getByText("There was nothing to read.").waitFor();
        await turnOn(
          section.getByRole("checkbox", {
            name: "Include Gemini CLI, against Google's terms",
          }),
        );
        await read.click();
        // This profile's home has no sign-in, so no service is asked.
        const row = section.getByRole("row", { name: /gemini.*Not signed in/ });
        await row.waitFor();
        await read.scrollIntoViewIfNeeded();
        await shot("10b-agent-tool-limits");
        return (await row.innerText()).replace(/\s+/g, " ");
      },
    );
    await check("it works beside the first in its own copy", async () => {
      const before = await app.evaluate(() => globalThis.asked.length);
      await navigate(page, "Provider tools");
      await launcher
        .getByRole("combobox", { name: "Other agent tool" })
        .selectOption({ label: "gemini" });
      await launcher
        .getByRole("combobox", { name: "Works in" })
        .selectOption("new-copy");
      await launcher
        .getByRole("textbox", { name: "Start with a prompt (optional)" })
        .fill("Fix the parser");
      // Nothing asks, so the page says what opening it means.
      await launcher
        .getByText(/gemini works without permission prompts/)
        .waitFor();
      await launcher.getByRole("button", { name: "Open gemini" }).click();
      await terminal.getByText(/Stand-in agent in .*tool-copies/).waitFor();
      await terminal
        .getByText("Arguments [--yolo --prompt-interactive Fix the parser]")
        .waitFor();
      const after = await app.evaluate(() => globalThis.asked.length);
      const heading = await terminal.locator(".terminal-heading").innerText();
      await shot("11-agent-tool-without-prompts");
      if (
        after !== before ||
        !heading.includes("gemini · no permission prompts")
      )
        return false;
      return heading.split("\n")[0];
    });
    await check("it says when it works and when it is done", async () => {
      const status = page.locator(
        ".pane-content:not([hidden]) .agent-tool-status [role=status]",
      );
      const type = async (line) => {
        await terminal.locator(".xterm-helper-textarea").focus();
        await page.keyboard.type(line);
        await page.keyboard.press("Enter");
      };
      await type("work");
      await status.getByText("Working").waitFor();
      await shot("11b-agent-tool-working");
      await type("done");
      await status.getByText("Ready").waitFor();
      return await status.innerText();
    });
    const area = page.getByRole("region", { name: "Terminals and changes" });
    const tab = (name) => area.getByRole("tab", { name });
    /** Where the panes on screen are, from left to right and top to bottom. */
    const places = async () =>
      (
        await page.locator(".pane-content:not([hidden])").evaluateAll((panes) =>
          panes.map((pane) => {
            const { x, y, width, height } = pane.getBoundingClientRect();
            return { x, y, width, height };
          }),
        )
      ).sort((one, two) => one.x - two.x || one.y - two.y);
    await check("each terminal has a tab, and a click switches", async () => {
      // The first program ended when the palette opened it again.
      await tab(/^stand-in-agent(?!.*ended)/).click();
      await terminal.getByText(/Stand-in agent in .*Walk project/).waitFor();
      const focused = await page.evaluate(
        () => !!document.activeElement?.closest(".xterm"),
      );
      await area
        .getByRole("button", { name: "Close the tab stand-in-agent" })
        .click();
      await launcher.getByText("1 copy for tools").click();
      await area.scrollIntoViewIfNeeded();
      await shot("12-agent-tool-tabs");
      const names = await area.getByRole("tab").allInnerTexts();
      // A running program's tab has no button that would end it by mistake.
      const closing = await area
        .getByRole("button", { name: /^Close the tab/ })
        .count();
      return (
        focused &&
        names.length === 2 &&
        !closing &&
        names.map((name) => name.replace(/\s+/g, " ")).join(" | ")
      );
    });
    await check("a tab splits to the side and keeps its terminal", async () => {
      await terminal
        .locator(".xterm")
        .evaluate((node) => (node.dataset.kept = "yes"));
      await area.getByRole("button", { name: "Split to the right" }).click();
      await page.waitForFunction(
        () =>
          document.querySelectorAll(
            ".pane-content:not([hidden]) .terminal-panel",
          ).length === 2,
      );
      const [left, right] = await places();
      await area.scrollIntoViewIfNeeded();
      await shot("12a-panes-beside");
      return (
        left.x + left.width <= right.x + 1 &&
        left.y === right.y &&
        (await page.locator('.xterm[data-kept="yes"]').count()) === 1 &&
        `${Math.round(left.width)} and ${Math.round(right.width)} px wide`
      );
    });
    await check("a tab dragged to an edge goes below", async () => {
      const from = await tab(/^stand-in-agent/).boundingBox();
      const [left] = await places();
      await page.mouse.move(from.x + 20, from.y + 10);
      await page.mouse.down();
      await page.mouse.move(from.x + 5, from.y + 40, { steps: 4 });
      await page.locator(".pane-drop").first().waitFor();
      await page.mouse.move(
        left.x + left.width / 2,
        left.y + left.height - 12,
        { steps: 6 },
      );
      await page.locator('.pane-drop[data-over="bottom"]').waitFor();
      await shot("12b-pane-dragging");
      await page.mouse.up();
      await page.locator(".pane-drop").first().waitFor({ state: "detached" });
      const [top, bottom] = await places();
      return (
        top.x === bottom.x &&
        top.y + top.height <= bottom.y &&
        (await page.locator('.xterm[data-kept="yes"]').count()) === 1
      );
    });
    await check("the keys move the line and go to the next pane", async () => {
      const line = area.getByRole("separator");
      const before = (await places())[0].height;
      await line.focus();
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("ArrowDown");
      const after = (await places())[0].height;
      const pane = () =>
        page.evaluate(
          () =>
            document.activeElement
              ?.closest(".pane-content")
              ?.querySelector(".xterm") &&
            document.activeElement.closest(".pane-content").dataset.pane,
        );
      const next =
        process.platform === "darwin"
          ? "Meta+Alt+ArrowDown"
          : "Control+Shift+PageDown";
      await page.keyboard.press(next);
      const one = await pane();
      await page.keyboard.press(next);
      const two = await pane();
      return (
        after > before + 20 &&
        one &&
        two &&
        one !== two &&
        `${await line.getAttribute("aria-valuenow")}%, ${one} then ${two}`
      );
    });
    await check("changes open beside the tool that made them", async () => {
      const copy = await page.evaluate(async () => {
        const state = await window.topsl.command({ type: "state" });
        return state.agentTools.copies[0].folder;
      });
      await writeFile(
        path.join(copy, "src", "parser.ts"),
        "export const a = 2;\n",
      );
      await writeFile(path.join(copy, "src", "added.ts"), "new\n");
      await terminal
        .filter({ hasText: "gemini" })
        .getByRole("button", { name: "Show changes" })
        .click();
      const changes = page.locator(".folder-changes");
      await changes.getByText("2 files differ from").waitFor();
      await changes.getByRole("button", { name: /src\/parser\.ts/ }).click();
      await changes.getByText("export const a = 2;").waitFor();
      await area.getByRole("button", { name: "Fill the page" }).click();
      await page.waitForTimeout(300);
      await shot("12c-panes-filled");
      const filled = await places();
      const height = await page.evaluate(() => innerHeight);
      return (
        !(await launcher.isVisible()) &&
        filled.every((pane) => pane.y + pane.height <= height) &&
        (await page.evaluate(
          () => document.documentElement.scrollHeight <= innerHeight,
        )) &&
        (await changes.innerText()).split("\n")[0]
      );
    });
    await check("the panes come back after the page reloads", async () => {
      const before = await area.getByRole("tab").allInnerTexts();
      await page.waitForTimeout(700);
      await page.reload();
      await terminal.first().waitFor({ timeout: 20000 });
      await page.waitForFunction(
        (count) => document.querySelectorAll(".pane-tab").length === count,
        before.length,
      );
      const after = await area.getByRole("tab").allInnerTexts();
      const lines = await area.getByRole("separator").count();
      await area
        .getByRole("button", { name: "Show the rest of the page" })
        .click();
      return (
        JSON.stringify(after) === JSON.stringify(before) &&
        lines === 1 &&
        `${after.length} tabs`
      );
    });
    await check("closing a session closes its tab only", async () => {
      await tab(/^stand-in-agent/).click();
      await terminal
        .filter({ hasText: "stand-in-agent" })
        .getByRole("button", { name: "Close session" })
        .click();
      await tab(/^stand-in-agent/).waitFor({ state: "detached" });
      const left = await area.getByRole("tab").allInnerTexts();
      await shot("12d-session-closed");
      return left.map((name) => name.replace(/\s+/g, " ")).join(" | ");
    });
    await check("the panes and their menu fit a narrow window", async () => {
      const size = (width, height) =>
        app.evaluate(
          ({ BrowserWindow }, to) =>
            BrowserWindow.getAllWindows()[0].setSize(...to),
          [width, height],
        );
      const before = await app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0].getSize(),
      );
      await tab(/^gemini/).click();
      await size(780, 700);
      await page.waitForTimeout(500);
      await area.getByRole("button", { name: /^Open in pane 1/ }).click();
      await area.getByRole("menuitem").first().waitFor();
      await area.scrollIntoViewIfNeeded();
      await shot("12d-panes-narrow");
      const fits = await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      );
      const items = await area.getByRole("menuitem").allInnerTexts();
      await page.keyboard.press("Escape");
      await size(...before);
      await page.waitForTimeout(300);
      return fits && items.join(" | ");
    });
    await check("joining panes closes nothing", async () => {
      await area
        .getByRole("button", { name: "Join this pane with its neighbour" })
        .first()
        .click();
      const names = await area.getByRole("tab").allInnerTexts();
      await tab(/^gemini/).click();
      return (
        (await area.getByRole("separator").count()) === 0 && names.length === 2
      );
    });
    await check("an ended session opens again where it worked", async () => {
      await page.evaluate(async () => {
        const state = await window.topsl.command({ type: "state" });
        for (const open of state.agentTools.terminals)
          await window.topsl.command({ type: "terminal-close", id: open.id });
      });
      await launcher.getByText("1 earlier session in tools").click();
      await shot("12e-agent-tool-sessions");
      await launcher
        .getByRole("button", { name: /^Go on with the gemini session/ })
        .click();
      await terminal.getByText("Arguments [--resume walk-1 --yolo]").waitFor();
      return (await terminal.innerText()).includes("topsl/");
    });
    await check("the graphics card draws the same terminal", async () => {
      const setGpu = (enabled) =>
        page.evaluate(
          (on) =>
            window.topsl.command({ type: "terminal-gpu-set", enabled: on }),
          enabled,
        );
      const drawnBy = (by) =>
        page
          .locator(
            `.pane-content:not([hidden]) .terminal-panel [data-drawn-by="${by}"]`,
          )
          .waitFor({ state: "attached" });
      await drawnBy("page");
      await setGpu(true);
      await page.waitForTimeout(800);
      const now = await page
        .locator(".pane-content:not([hidden]) .terminal-panel [data-drawn-by]")
        .getAttribute("data-drawn-by");
      await terminal.scrollIntoViewIfNeeded();
      await shot("12f-terminal-drawn-by-gpu");
      const canvases = await terminal.locator("canvas").count();
      await setGpu(false);
      await drawnBy("page");
      await terminal.getByText("Arguments [--resume walk-1 --yolo]").waitFor();
      // A computer without a usable graphics card keeps the page's drawing.
      return now === "gpu"
        ? canvases > 0 && "drawn by the graphics card"
        : "no graphics card here, drawn by the page";
    });
    await check(
      "the copy is removed after a question, once closed",
      async () => {
        const remove = launcher.getByRole("button", {
          name: /^Remove the copy/,
        });
        await page.evaluate(async () => {
          const state = await window.topsl.command({ type: "state" });
          for (const open of state.agentTools.terminals)
            await window.topsl.command({ type: "terminal-close", id: open.id });
        });
        await page.waitForFunction(async () => {
          const state = await window.topsl.command({ type: "state" });
          return !state.agentTools.terminals.length;
        });
        // Topsl keeps a copy with uncommitted work, so that goes first.
        const folder = await page.evaluate(async () => {
          const state = await window.topsl.command({ type: "state" });
          return state.agentTools.copies[0].folder;
        });
        for (const args of [
          ["checkout", "-q", "--", "."],
          ["clean", "-qfd"],
        ])
          execFileSync("git", args, { cwd: folder, stdio: "ignore" });
        // Reloading the page closed this section.
        if (!(await remove.isVisible()))
          await launcher.getByText("1 copy for tools").click();
        await remove.click();
        await remove.waitFor({ state: "detached" });
        // Its changes have nothing left to show.
        await tab(/^Changes/).waitFor({ state: "detached" });
        const text = await app.evaluate(() => globalThis.asked.at(-1));
        return /^Remove gemini's copy\?/.test(text)
          ? git("branch", "--list", "topsl/*").toString().trim() === ""
          : false;
      },
    );
  }
  await check("night theme and 780px have no overflow", async () => {
    await page.evaluate(() =>
      window.topsl.command({ type: "theme", theme: "night" }),
    );
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].setSize(780, 700),
    );
    await page.waitForTimeout(700);
    await shot("7-night-780");
    return !(await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ));
  });
  console.log(
    "page errors:",
    errors.length ? errors.join(" / ") : "none",
    "| failed checks:",
    failed,
  );
} finally {
  await Promise.race([app.close(), new Promise((r) => setTimeout(r, 15000))]);
  await rm(profile, { recursive: true, force: true });
}
process.exit(failed || errors.length ? 1 : 0);
