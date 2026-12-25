import { navigate, openThread, selectProject } from "./desktop-navigation.mjs";
import { _electron as electron, expect } from "@playwright/test";
import { mkdtemp, mkdir, writeFile, realpath } from "node:fs/promises";
import { standIn } from "./desktop-stand-in.mjs";
import { existsSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createCipheriv, randomBytes, scryptSync } from "node:crypto";

// Native Topsl sessions (docs/Native_Sessions_Plan.md), driven through
// Topsl's own screens in Electron against a synthetic profile: session setup
// with two peer coordinators (after the picker shows the unqualified Codex
// as not ready and Providers qualifies it), a custom team with a role the
// owner writes, discussion that starts no goal, automatic
// delegation of new work, a manual team override, a second goal continuing
// from the accepted result, both themes, a compact window, and restart. The
// Codex runtime is the scripted stand-in the coordinator journey uses
// (tests/fixtures/codex-desktop-coordinator.cjs); no model or account is
// contacted, and the Opus and Astra labels are fixture catalog entries only.
// The stand-in is a shell wrapper on macOS and Linux and a compiled launcher
// on Windows (scripts/desktop-stand-in.mjs).
// TOPSL_PACKAGED_APP runs the journey against a packaged executable, such as
// release/mac-arm64/Topsl.app/Contents/MacOS/Topsl. A packaged app ignores
// TOPSL_TEST_PROFILE, so it gets a disposable --user-data-dir with a seeded
// passphrase vault (no OS keychain item), and HOME, CODEX_HOME and
// CLAUDE_CONFIG_DIR inside the profile. The profile is outside the system
// temporary folders, which a qualification refuses, and its path is short for
// the context socket.
// TOPSL_PACKAGED_APP=release finds this platform's unpacked build there.
const packaged =
  process.env.TOPSL_PACKAGED_APP === "release"
    ? [
        "release/mac-arm64/Topsl.app/Contents/MacOS/Topsl",
        "release/mac/Topsl.app/Contents/MacOS/Topsl",
        "release/win-unpacked/Topsl.exe",
        "release/linux-unpacked/topsl",
      ]
        .map((candidate) => path.resolve(candidate))
        .find((candidate) => existsSync(candidate))
    : process.env.TOPSL_PACKAGED_APP
      ? path.resolve(process.env.TOPSL_PACKAGED_APP)
      : null;
if (process.env.TOPSL_PACKAGED_APP && !packaged)
  throw new Error("No packaged Topsl was found in release/.");
const passphrase = "Topsl packaged session journey";
await mkdir(path.resolve("node_modules/.cache"), { recursive: true });
const profile = packaged
  ? await mkdtemp(path.resolve("node_modules/.cache/tps-"))
  : await mkdtemp(path.join(os.tmpdir(), "topsl-test-session-"));
const desktopEnvironment = packaged
  ? { ...process.env }
  : { ...process.env, TOPSL_TEST_PROFILE: profile };
delete desktopEnvironment.ELECTRON_RUN_AS_NODE;
if (packaged) {
  delete desktopEnvironment.TOPSL_TEST_PROFILE;
  delete desktopEnvironment.TOPSL_TEST_QUALIFICATION_DIR;
  desktopEnvironment.HOME = path.join(profile, "native-home");
  if (process.platform === "win32")
    desktopEnvironment.USERPROFILE = desktopEnvironment.HOME;
  desktopEnvironment.CODEX_HOME = path.join(profile, "native-home", ".codex");
  process.on("exit", () => rmSync(profile, { recursive: true, force: true }));
  // The product's passphrase vault format (apps/desktop/vault.ts).
  const userData = path.join(profile, "user-data");
  await mkdir(userData, { recursive: true, mode: 0o700 });
  const salt = randomBytes(32);
  const iv = randomBytes(12);
  const cipher = createCipheriv(
    "aes-256-gcm",
    scryptSync(passphrase, salt, 32),
    iv,
  );
  const data = Buffer.concat([
    cipher.update(randomBytes(32).toString("hex"), "utf8"),
    cipher.final(),
  ]);
  await writeFile(
    path.join(userData, "vault.json"),
    JSON.stringify({
      method: "passphrase",
      salt: salt.toString("hex"),
      iv: iv.toString("hex"),
      tag: cipher.getAuthTag().toString("hex"),
      data: data.toString("base64"),
    }),
    { mode: 0o600 },
  );
} else {
  const qualificationDirectory = await mkdtemp(
    path.resolve("node_modules/.cache/topsl-qualify-"),
  );
  process.on("exit", () =>
    rmSync(qualificationDirectory, { recursive: true, force: true }),
  );
  desktopEnvironment.TOPSL_TEST_QUALIFICATION_DIR = qualificationDirectory;
}
await mkdir(path.join(profile, "native-home", ".codex"), { recursive: true });
await mkdir(path.join(profile, "claude-config", "projects"), {
  recursive: true,
});
desktopEnvironment.CLAUDE_CONFIG_DIR = path.join(profile, "claude-config");
const project = path.join(profile, "session-project");
await mkdir(project);
const canonicalProject = await realpath(project);
await writeFile(path.join(project, "file.ts"), "export const value = 1;\n");
const git = (args) =>
  execFileSync("git", args, { cwd: project, stdio: "ignore" });
git(["init", "-q"]);
git(["add", "file.ts"]);
git([
  "-c",
  "user.email=fixture@example.test",
  "-c",
  "user.name=Fixture",
  "commit",
  "-qm",
  "base",
]);
const launch = async () => {
  const app = await electron.launch({
    ...(packaged ? { executablePath: packaged } : {}),
    args: [
      ...(process.platform === "linux" && process.env.CI
        ? ["--no-sandbox"]
        : []),
      // Chromium's mock keychain: a packaged Mac app otherwise reads the
      // login keychain at startup, which can wait on a system prompt.
      ...(packaged && process.platform === "darwin"
        ? ["--use-mock-keychain"]
        : []),
      packaged ? `--user-data-dir=${path.join(profile, "user-data")}` : ".",
    ],
    env: desktopEnvironment,
    timeout: 90000,
  });
  if (packaged) {
    expect(await app.evaluate(({ app }) => app.isPackaged)).toBe(true);
    const page = await app.firstWindow();
    // A new profile creates its vault with a repeated passphrase; an
    // existing passphrase vault is unlocked with one field.
    const created = page.getByRole("textbox", { name: "New passphrase" });
    const existing = page.getByRole("textbox", { name: "Vault passphrase" });
    await expect(created.or(existing)).toBeVisible();
    if (await created.isVisible()) {
      await created.fill(passphrase);
      await page
        .getByRole("textbox", { name: "Repeat the passphrase" })
        .fill(passphrase);
      await page.getByRole("button", { name: "Create vault" }).click();
    } else {
      await existing.fill(passphrase);
      await page.getByRole("button", { name: "Unlock", exact: true }).click();
    }
  }
  return app;
};
await mkdir("test-results/sessions", { recursive: true });
const shot = (page, name) =>
  page.screenshot({
    path: `test-results/sessions/${name}.png`,
    fullPage: true,
  });
const noOverflow = (page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );

const firstGoal = "Change the value to two in file.ts.";
const secondGoal = "Now add a comment above the value in file.ts.";
const app = await launch();
let projectId = null;
let sessionId = null;
let page = null;
try {
  page = await app.firstWindow();
  await expect(
    page.getByRole("heading", { name: "Projects", exact: true }),
  ).toBeVisible({ timeout: 45000 });
  await app.evaluate(({ dialog }, selected) => {
    globalThis.topslOpenPath = selected;
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [globalThis.topslOpenPath],
    });
    // Every native confirmation is answered with its affirmative button.
    dialog.showMessageBox = async () => ({
      response: 1,
      checkboxChecked: false,
    });
  }, project);
  await page.getByRole("button", { name: "+ Add folder", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "New session", exact: true }),
  ).toContainText("session-project");
  projectId = (
    await page.evaluate(() => window.topsl.command({ type: "state" }))
  ).projects.find((p) => p.realPath === canonicalProject).id;
  const wrapper = await standIn({
    directory: profile,
    name: "codex-session-fixture",
    script: "tests/fixtures/codex-desktop-coordinator.cjs",
    env: { FIXTURE_TURN_DELAY_MS: 300 },
  });
  await app.evaluate((_, selected) => {
    globalThis.topslOpenPath = selected;
  }, wrapper);
  const runtime = await page.evaluate(() =>
    window.topsl.command({ type: "select-runtime" }),
  );
  await expect
    .poll(async () =>
      (
        await page.evaluate(() => window.topsl.command({ type: "state" }))
      ).installations.some((i) => i.id === runtime.id),
    )
    .toBe(true);
  await page.evaluate(async (id) => {
    await window.topsl.command({ type: "trust-installation", id });
    await window.topsl.command({ type: "runtime-connect", id });
    await window.topsl.command({ type: "runtime-models", id });
  }, runtime.id);

  // Before qualifying, the coordinator list says in one line why Codex
  // cannot coordinate and offers no Add; the page leads to Providers, where
  // the owner qualifies the runtime with its own controls.
  const unready = page.getByRole("region", {
    name: "New session",
    exact: true,
  });
  const summary = unready.getByRole("button", { name: /^Coordinator:/ });
  await summary.click();
  const codexModels = unready.getByRole("region", {
    name: "Codex coordinator models",
  });
  await expect(codexModels).toContainText("Not ready", { timeout: 30000 });
  await expect(codexModels).toContainText(
    "Not qualified yet. Qualify it under Providers.",
  );
  // One visible line; the runtime's own blocker text stays folded away.
  await expect(codexModels.locator(".model-group-reason")).toHaveText([
    "Not qualified yet. Qualify it under Providers.",
  ]);
  expect(
    await codexModels
      .locator("details.model-group-details")
      .getAttribute("open"),
  ).toBeNull();
  await expect(
    codexModels.getByRole("button", {
      name: "Add Opus (Codex) as a coordinator",
    }),
  ).toBeDisabled();
  await summary.click();
  await unready
    .getByRole("status")
    .filter({ hasText: "No provider can coordinate yet" })
    .getByRole("button", { name: "Open Providers" })
    .click();
  const qualification = page.getByRole("region", {
    name: "Codex qualification",
  });
  await expect(qualification.locator(".badge")).toHaveText("Not qualified");
  await qualification
    .getByRole("combobox", { name: "Codex model for the check turns" })
    .selectOption("fixture-model");
  await qualification
    .getByRole("button", { name: "Qualify Codex runtime" })
    .click();
  // The result reaches Providers although Provider tools selects no runtime.
  await expect(qualification.getByRole("status")).toContainText(
    "Recorded until",
    { timeout: 60000 },
  );
  await expect(qualification.locator(".badge")).toHaveText("Qualified", {
    timeout: 10000,
  });
  const sessionQuery = () =>
    page.evaluate(
      (id) => window.topsl.command({ type: "session-query", sessionId: id }),
      sessionId,
    );
  const goalsQuery = () =>
    page.evaluate(
      ({ projectId, sessionId }) =>
        window.topsl.command({
          type: "orchestration-query",
          projectId,
          conversationId: sessionId,
        }),
      { projectId, sessionId },
    );

  // The stand-in's catalog and account are observed before the picker reads
  // them; a runtime change does not refresh an open project page, so the
  // New session page is opened again.
  await expect
    .poll(
      async () => {
        const view = await page.evaluate(
          (projectId) =>
            window.topsl.command({ type: "orchestration-query", projectId }),
          projectId,
        );
        const codex = view.routes.find((r) => r.provider === "codex");
        return (
          !!codex?.catalog.fresh &&
          !!codex.purposes["coordinator-contribution"]?.ready
        );
      },
      { timeout: 30000 },
    )
    .toBe(true);
  await navigate(page, "Projects");

  // Setup: two peer coordinators from the combined model picker, an
  // automatic team, and a first message in Discuss mode.
  await page.setViewportSize({ width: 1280, height: 900 });
  await selectProject(page, "session-project");
  const home = page.getByRole("region", { name: "New session", exact: true });
  // The message box comes first, with one Auto coordinator and an automatic
  // team summarized; choosing models is an explicit control.
  await expect(home.getByRole("textbox", { name: "Message" })).toBeVisible();
  await expect(home.getByRole("group", { name: "Coordinators" })).toHaveCount(
    0,
  );
  const setup = home.getByRole("button", {
    name: "Coordinator: Auto · Team: Automatic",
  });
  await setup.click();
  await expect(setup).toHaveAttribute("aria-expanded", "true");
  const picker = home.getByRole("group", { name: "Coordinators" });
  await expect(picker).toContainText("Auto: one coordinator");
  for (const name of ["Opus", "Astra"])
    await picker
      .getByRole("button", { name: `Add ${name} (Codex) as a coordinator` })
      .click();
  await expect(picker.getByRole("listitem").first()).toContainText(
    "prepares the shared wording",
  );
  await expect(
    home.getByRole("radio", { name: "Automatic", exact: true }),
  ).toBeChecked();
  // A custom team takes project roles and roles the owner writes here.
  await home.getByRole("radio", { name: "Custom", exact: true }).check();
  await home.getByRole("checkbox", { name: "Implementation" }).check();
  const ownRole = home.locator("details.own-role-create");
  if ((await ownRole.getAttribute("open")) === null)
    await ownRole.locator("summary").click();
  await home.getByRole("textbox", { name: "Role title" }).fill("API writer");
  await home
    .getByRole("textbox", { name: "What this role does" })
    .fill("Writes the HTTP handlers.");
  await home
    .getByRole("combobox", { name: "Kind of work" })
    .selectOption("candidate-review");
  await home.getByRole("button", { name: "Add role", exact: true }).click();
  await expect(home.getByRole("list", { name: "Your roles" })).toContainText(
    "API writer",
  );
  await expect(
    home.getByRole("button", { name: /^Coordinator:/ }),
  ).toContainText("Team: Custom (2)");
  expect(await noOverflow(page)).toBe(true);
  await shot(page, "paper-new-session-custom");
  // Back to the automatic team the rest of the journey uses.
  await home.getByRole("button", { name: "Remove role API writer" }).click();
  await home.getByRole("checkbox", { name: "Implementation" }).uncheck();
  await home.getByRole("radio", { name: "Automatic", exact: true }).check();
  await home.getByRole("radio", { name: "Discuss", exact: true }).check();
  await shot(page, "paper-new-session");
  await home
    .getByRole("textbox", { name: "Message" })
    .fill("How does file.ts hold its value?");
  await home
    .getByRole("button", { name: "Start session", exact: true })
    .click();
  const thread = page.getByRole("region", { name: "Session", exact: true });
  const transcript = thread.getByRole("list", { name: "Conversation" });
  await expect(
    transcript.getByRole("listitem").filter({ hasText: "How does file.ts" }),
  ).toBeVisible();
  sessionId = (
    await page.evaluate(
      (projectId) => window.topsl.command({ type: "session-list", projectId }),
      projectId,
    )
  )[0].id;

  // Discussion: one shared response with each coordinator's attributed
  // contribution, and no goal.
  const reply = transcript
    .locator(":scope > li.turn.coordinator")
    .filter({ hasText: "The coordinators agree" });
  await expect(reply).toBeVisible({ timeout: 60000 });
  await reply.locator("summary").click();
  await expect(reply).toContainText("Contributions from 2 coordinators");
  await expect(reply).toContainText("fixture-opus");
  await expect(reply).toContainText("fixture-astra");
  expect((await goalsQuery()).goals).toEqual([]);
  // Copy and Quote act on the reply. The window denies the asynchronous
  // clipboard, so Copy takes its fallback path; only a real click shows that
  // it works. The clipboard is the computer's own: its text is put back, and
  // the step is skipped while it holds anything but plain text.
  const message = thread.getByRole("textbox", { name: "Message" });
  const held = await app.evaluate(async ({ clipboard }) => {
    const items = await clipboard.read();
    const types = items.flatMap((item) => [...item.types]);
    return types.every((type) => type === "text/plain")
      ? { text: types.length ? await clipboard.readText() : "" }
      : null;
  });
  if (held)
    try {
      await reply
        .getByRole("button", { name: "Copy message", exact: true })
        .click();
      await expect(
        reply.getByRole("button", { name: "Copied", exact: true }),
      ).toBeVisible();
      expect(
        await app.evaluate(({ clipboard }) => clipboard.readText()),
      ).toContain("The coordinators agree");
    } finally {
      await app.evaluate(
        ({ clipboard }, text) => clipboard.writeText(text),
        held.text,
      );
    }
  else console.log("Copy was skipped: the clipboard holds more than text.");
  await reply.getByRole("button", { name: "Quote", exact: true }).click();
  await expect(message).toHaveValue(/^> .*The coordinators agree/);
  await expect(message).toBeFocused();
  await message.fill("");
  // A discussion-only session is listed in navigation.
  await expect(
    page
      .getByRole("list", { name: "session-project sessions" })
      .getByRole("listitem")
      .filter({ hasText: "How does file.ts hold its value?" }),
  ).toBeVisible();

  // Automatic delegation: a Work message becomes the session's goal.
  const composerMode = thread.getByRole("group", { name: "Composer mode" });
  await composerMode.getByRole("radio", { name: "Work", exact: true }).check();
  await thread.getByRole("textbox", { name: "Message" }).fill(firstGoal);
  await thread.getByRole("button", { name: "Send", exact: true }).click();
  const first = thread.getByRole("article", { name: `Goal ${firstGoal}` });
  await expect(first).toBeVisible({ timeout: 60000 });
  await thread
    .getByRole("group", { name: "Thread panes" })
    .getByRole("button", { name: /^Work/ })
    .click();
  const work = thread.getByRole("complementary", { name: "Work details" });
  await expect(work.getByRole("region", { name: "Running now" })).toContainText(
    firstGoal,
  );
  // The goal's own controls live in Work, not on its card.
  await expect(
    work.getByRole("group", { name: "Goal controls" }).first(),
  ).toBeVisible();
  await expect(first.getByRole("group", { name: "Goal controls" })).toHaveCount(
    0,
  );

  // Manual override: the owner pins Reviewers in the session's team.
  await thread
    .getByRole("group", { name: "Thread panes" })
    .getByRole("button", { name: "Team", exact: true })
    .click();
  const team = thread.getByRole("complementary", { name: "Team details" });
  await team
    .getByRole("list", { name: "Session roles" })
    .getByRole("listitem")
    .filter({ hasText: "Reviewers:" })
    .getByRole("button", { name: "Pin role", exact: true })
    .click();
  await expect
    .poll(async () => {
      const s = (await sessionQuery()).session;
      return !!(s.pending?.configuration ?? s.configuration).roles.reviewer;
    })
    .toBe(true);
  await page.setViewportSize({ width: 1200, height: 880 });
  await shot(page, "paper-session-team-docked");

  // The first goal runs to acceptance and is accepted natively.
  await expect(
    first.getByText("Awaiting acceptance", { exact: true }),
  ).toBeVisible({
    timeout: 180000,
  });
  await first
    .getByRole("button", { name: "Accept candidate…", exact: true })
    .click();
  await expect(first.getByText("Accepted", { exact: true })).toBeVisible();
  // Results holds the goal's review, checks and changes.
  await thread
    .getByRole("group", { name: "Thread panes" })
    .getByRole("button", { name: /^Results/ })
    .click();
  const results = thread.getByRole("complementary", {
    name: "Results details",
  });
  await results.getByRole("tab", { name: "Changes" }).click();
  await expect(results).toContainText("Integrated candidate");
  await expect
    .poll(
      async () =>
        (await sessionQuery()).session.acceptedCheckpoint?.goalId ?? null,
    )
    .not.toBeNull();
  // The override reached the session at a round boundary.
  await expect
    .poll(
      async () => !!(await sessionQuery()).session.configuration.roles.reviewer,
    )
    .toBe(true);

  // A second goal continues from the accepted result, which is not applied
  // to the project folder.
  await thread
    .getByRole("combobox", { name: "Target" })
    .selectOption("new")
    .catch(() => {});
  await thread.getByRole("textbox", { name: "Message" }).fill(secondGoal);
  await thread.getByRole("button", { name: "Send", exact: true }).click();
  await expect(
    thread.getByRole("article", { name: `Goal ${secondGoal}` }),
  ).toBeVisible({ timeout: 60000 });
  const view = await sessionQuery();
  // Every message was answered by both selected coordinators.
  console.log(
    "Session intakes:",
    JSON.stringify(
      view.intakes.map((i) => [
        i.text.slice(0, 20),
        i.stage,
        i.members.map((m) => m.memberId),
        i.detail,
      ]),
    ),
  );
  expect(view.intakes.map((i) => i.members.length)).toEqual([2, 2, 2]);
  const [one, two] = view.session.queue;
  expect(one.state).toBe("accepted");
  expect(two.baselineCandidateId).toBeTruthy();
  expect(view.session.acceptedCheckpoint.workItemId).toBe(one.id);
  expect(
    execFileSync("git", ["status", "--porcelain"], {
      cwd: project,
      encoding: "utf8",
    }),
  ).toBe("");

  // Both themes and a compact window keep the session readable.
  for (const theme of ["night", "paper"]) {
    await page.evaluate(
      (theme) => window.topsl.command({ type: "theme", theme }),
      theme,
    );
    await expect(page.locator(`html[data-theme="${theme}"]`)).toHaveCount(1);
    await page.setViewportSize({ width: 1280, height: 900 });
    await shot(page, `${theme}-session`);
    await page.setViewportSize({ width: 560, height: 720 });
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    expect(await noOverflow(page)).toBe(true);
    await shot(page, `${theme}-session-compact`);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  // Stop the second goal so the restart below has nothing running.
  await thread
    .getByRole("group", { name: "Session controls" })
    .getByRole("button", { name: "Stop session", exact: true })
    .click();
  await expect
    .poll(async () => (await sessionQuery()).session.queue[1].state)
    .toBe("stopped");
} catch (error) {
  if (page) await shot(page, "failure").catch(() => {});
  // What the session's goals were doing, for a failure on a CI runner.
  if (page && projectId && sessionId)
    await page
      .evaluate(
        async ({ projectId, sessionId }) =>
          (
            await window.topsl.command({
              type: "orchestration-query",
              projectId,
              conversationId: sessionId,
            })
          ).goals.map((g) => ({
            goal: [g.goal.state, g.goal.detail],
            rounds: (g.rounds ?? []).map((r) => [
              r.purpose ?? r.kind,
              r.stage,
              r.state,
              r.detail,
              (r.members ?? []).map((m) => `${m.memberId} ${m.state}`),
            ]),
            tasks: (g.plan?.tasks ?? []).map((t) => [t.title, t.state]),
            actions: g.actions,
            checks: g.checks?.detail,
          })),
        { projectId, sessionId },
      )
      .then((goals) =>
        console.log(`Session goals: ${JSON.stringify(goals, null, 1)}`),
      )
      .catch(() => {});
  throw error;
} finally {
  await app.close();
}

// Restart: the session, its transcript, queue and accepted result return.
const reopened = await launch();
try {
  const page = await reopened.firstWindow();
  await expect(page.locator(".app-shell")).toBeVisible({ timeout: 45000 });
  const thread = page.getByRole("region", { name: "Session", exact: true });
  await expect(
    thread.getByRole("heading", {
      name: "How does file.ts hold its value?",
      exact: true,
    }),
  ).toBeVisible({ timeout: 30000 });
  await expect(
    thread.getByRole("article", { name: `Goal ${firstGoal}` }),
  ).toBeVisible();
  const view = await page.evaluate(
    (id) => window.topsl.command({ type: "session-query", sessionId: id }),
    sessionId,
  );
  expect(view.session.queue.map((w) => w.state)).toEqual([
    "accepted",
    "stopped",
  ]);
  expect(view.session.acceptedCheckpoint).not.toBeNull();
  await openThread(page, "session-project", "How does file.ts hold its value?");
  // All sessions lists and opens every session of the project.
  await navigate(page, "All sessions");
  const index = page.getByRole("region", { name: "All sessions" });
  await expect(index).toContainText("1 session");
  await index
    .getByRole("button", { name: "How does file.ts hold its value?" })
    .click();
  await expect(
    page.getByRole("region", { name: "Session", exact: true }),
  ).toBeVisible();
} finally {
  await reopened.close();
}
console.log(
  (packaged ? `Packaged (${packaged}) ` : "") +
    "Desktop session journey passed: New session showed the message box first with Auto coordinator and Automatic team summarized, and its setup opened on request; before qualification the coordinator list marked Codex Not ready in one line with no Add, and Providers' Qualification qualified it; a custom team took a role the owner wrote; a session with two pinned Codex stand-in coordinators answered a Discuss message with one shared response and two attributed contributions and no goal; a Work message became the session's goal, shown running in Work with its goal controls there rather than on its card; a pinned Reviewers role reached the session at a round boundary; the goal was accepted natively and Results showed its integrated candidate; a second goal continued from the accepted result without changing the project folder; night and paper themes and a 560 x 720 window had one heading and no horizontal overflow; stopping the session stopped its goal; a restart restored the session, its transcript, queue and accepted result; and All sessions listed and opened it. Against a qualified Codex stand-in only.",
);
