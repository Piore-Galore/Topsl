import { describe, expect, test } from "vitest";
import {
  setupComplete,
  setupFacts,
  setupProgress,
  setupShown,
  setupSteps,
  type SetupFacts,
} from "../packages/domain/setup-steps";
import { commandSchema } from "../packages/domain/commands";
import { viewLabel, viewPurpose } from "../packages/domain/navigation";
import {
  projectDestinations,
  projectViews,
} from "../packages/domain/navigation";

const codex = {
  id: "codex-1",
  appId: "openai.codex-cli",
  trusted: false,
  compatibility: "unverified",
} as const;
const claude = {
  id: "claude-1",
  appId: "anthropic.claude-code-cli",
  trusted: false,
  compatibility: "unverified",
} as const;
const empty: SetupFacts = {
  installations: [],
  claudeRouteEnabled: false,
  projects: [],
  selectedProjectId: null,
  engineReady: false,
  sessions: 0,
};
const ready: SetupFacts = {
  installations: [{ ...codex, trusted: true, compatibility: "compatible" }],
  claudeRouteEnabled: false,
  projects: [{ id: "p1", name: "harbor", trusted: true }],
  selectedProjectId: null,
  engineReady: true,
  sessions: 1,
};
const statuses = (facts: SetupFacts) =>
  Object.fromEntries(setupSteps(facts).map((s) => [s.id, s.status]));
const step = (facts: SetupFacts, id: string) =>
  setupSteps(facts).find((s) => s.id === id)!;

describe("setup steps", () => {
  test("with nothing set up, finding a CLI is next and the rest wait", () => {
    expect(statuses(empty)).toEqual({
      "cli-found": "current",
      "cli-trusted": "waiting",
      "cli-connected": "waiting",
      "project-added": "waiting",
      "project-trusted": "waiting",
      "engine-ready": "waiting",
      "first-session": "waiting",
    });
    expect(step(empty, "cli-found").action).toEqual({
      kind: "open-providers",
      label: "Go to Providers",
    });
    expect(setupProgress(setupSteps(empty))).toBe("0 of 7 done");
  });

  test("exactly one step is current, and a done step has no action", () => {
    const facts = { ...ready, engineReady: false, sessions: 0 };
    const steps = setupSteps(facts);
    expect(
      steps.filter((s) => s.status === "current").map((s) => s.id),
    ).toEqual(["engine-ready"]);
    for (const s of steps) expect(s.action === null).toBe(s.status === "done");
  });

  test("trusting names the executable and uses the command that asks the owner", () => {
    const facts = { ...empty, installations: [claude, codex] };
    const trust = step(facts, "cli-trusted");
    expect(trust.status).toBe("current");
    // Codex first: it connects without a further setting.
    expect(trust.action).toEqual({
      kind: "command",
      label: "Trust Codex CLI…",
      command: { type: "trust-installation", id: "codex-1" },
    });
    expect(trust.sentence).toContain("asks you to confirm");
    expect(commandSchema.safeParse((trust.action as any).command).success).toBe(
      true,
    );
  });

  test("another application's executable is not a provider CLI", () => {
    const facts = {
      ...empty,
      installations: [{ ...codex, appId: "example.editor" as any }],
    };
    expect(step(facts, "cli-found").status).toBe("current");
  });

  test("a trusted CLI that never connected leaves connecting as the next step", () => {
    const facts = { ...empty, installations: [{ ...codex, trusted: true }] };
    const connect = step(facts, "cli-connected");
    expect(connect.status).toBe("current");
    expect(connect.sentence).toContain("sends no model request");
  });

  test("Claude Code alone with its structured route off says to turn the route on", () => {
    const facts = { ...empty, installations: [{ ...claude, trusted: true }] };
    expect(step(facts, "cli-connected").sentence).toContain(
      "structured route is off",
    );
    expect(
      step({ ...facts, claudeRouteEnabled: true }, "cli-connected").sentence,
    ).toContain("Connect / test");
  });

  test("one connected provider is enough: Claude Code only completes the CLI steps", () => {
    const facts = {
      ...ready,
      claudeRouteEnabled: true,
      installations: [
        { ...claude, trusted: true, compatibility: "compatible" as const },
      ],
    };
    expect(setupComplete(setupSteps(facts))).toBe(true);
  });

  test("the page's project decides the trust step, and its command names that project", () => {
    const facts = {
      ...ready,
      projects: [
        { id: "p1", name: "harbor", trusted: true },
        { id: "p2", name: "quay", trusted: false },
      ],
    };
    expect(step(facts, "project-trusted").status).toBe("done");
    const selected = step(
      { ...facts, selectedProjectId: "p2" },
      "project-trusted",
    );
    expect(selected.status).toBe("current");
    expect(selected.action).toEqual({
      kind: "command",
      label: "Trust this project…",
      command: { type: "project-trust", id: "p2" },
    });
    expect(selected.sentence).toContain("quay");
  });

  test("qualification is said to spend some of the plan's usage", () => {
    const qualify = step({ ...ready, engineReady: false }, "engine-ready");
    expect(qualify.status).toBe("current");
    expect(qualify.sentence).toContain("spends a little of your plan's usage");
    expect(qualify.sentence).toContain("review first");
  });

  test("readiness that could not be read is never guessed", () => {
    const unknown = step({ ...ready, engineReady: null }, "engine-ready");
    expect(unknown.status).toBe("current");
    expect(unknown.sentence).toContain("Check in Providers");
    expect(setupComplete(setupSteps({ ...ready, engineReady: null }))).toBe(
      false,
    );
  });

  test("sessions that could not be read are not counted as started", () => {
    const unknown = step({ ...ready, sessions: null }, "first-session");
    expect(unknown.status).toBe("current");
    expect(unknown.sentence).toContain("could not read your sessions");
  });

  test("the first session opens the trusted project's New session page", () => {
    const facts = {
      ...ready,
      sessions: 0,
      projects: [
        { id: "p0", name: "draft", trusted: false },
        { id: "p1", name: "harbor", trusted: true },
      ],
    };
    expect(step(facts, "first-session").action).toEqual({
      kind: "new-session",
      label: "Open New session",
      projectId: "p1",
    });
  });

  test("shown while a step remains, hidden when complete or dismissed", () => {
    expect(setupComplete(setupSteps(ready))).toBe(true);
    expect(setupShown(setupSteps(ready), false)).toBe(false);
    expect(setupShown(setupSteps(empty), false)).toBe(true);
    expect(setupShown(setupSteps(empty), true)).toBe(false);
  });

  test("facts come from the app state's own records", () => {
    const facts = setupFacts(
      {
        installations: [{ ...codex, trusted: true } as any],
        projects: [{ id: "p1", name: "harbor", trusted: false } as any],
        claudeStructuredRoute: { enabled: true, decidedAt: null },
      },
      { selectedProjectId: "p1", engineReady: null, sessions: null },
    );
    expect(facts.claudeRouteEnabled).toBe(true);
    expect(statuses(facts)["cli-trusted"]).toBe("done");
    expect(statuses(facts)["project-trusted"]).toBe("waiting");
  });

  test("setup-dismiss takes a boolean and nothing else", () => {
    expect(
      commandSchema.safeParse({ type: "setup-dismiss", dismissed: true })
        .success,
    ).toBe(true);
    expect(commandSchema.safeParse({ type: "setup-dismiss" }).success).toBe(
      false,
    );
  });
});

describe("page names", () => {
  test("Topsl's own agent page is no longer called native, and its stored value is unchanged", () => {
    expect(viewLabel("native")).toBe("Topsl agent tasks");
    expect(projectDestinations).toContain("native");
    expect(projectViews).toContain("native");
  });

  test("every project destination and global page has a one-line purpose", () => {
    for (const view of [
      ...projectDestinations,
      "projects",
      "providers",
      "connections",
      "settings",
    ]) {
      const purpose = viewPurpose(view);
      expect(purpose, view).not.toBe("");
      expect(purpose, view).not.toContain("\n");
      expect(purpose.length, view).toBeLessThanOrEqual(110);
    }
    expect(viewPurpose("overview")).toBe("");
  });
});

describe("dismissal is stored", () => {
  test("off until dismissed, kept across a restart, and shown again from Settings", async () => {
    const { rm } = await import("node:fs/promises");
    const { Service } = await import("../apps/service/service");
    const { fixture } = await import("./helpers");
    const f = await fixture();
    f.store.close();
    let service = new Service(f.directory, f.key, () => {}, true);
    try {
      await service.start();
      expect(service.state().setup).toEqual({ dismissed: false });
      expect(
        await service.command({ type: "setup-dismiss", dismissed: true }),
      ).toEqual({ dismissed: true });
      expect(service.state().setup).toEqual({ dismissed: true });
      await service.close();
      service = new Service(f.directory, f.key, () => {}, true);
      await service.start();
      expect(service.state().setup).toEqual({ dismissed: true });
      await service.command({ type: "setup-dismiss", dismissed: false });
      expect(service.state().setup).toEqual({ dismissed: false });
    } finally {
      await service.close();
      await rm(f.directory, { recursive: true, force: true });
    }
  });
});
