import Database from "better-sqlite3-multiple-ciphers";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  LimitProblem,
  readToolLimits,
  type LimitSource,
} from "../packages/applications/tool-limits";
import {
  agentToolDefaults,
  type AgentTool,
} from "../packages/domain/agent-tools";
import {
  fullestToolLimits,
  toolsWithLimits,
} from "../packages/domain/tool-limits";
import { ToolLimits, runTool } from "../packages/runtime/tool-limits";

const folders: string[] = [];
afterEach(async () => {
  vi.useRealTimers();
  for (const folder of folders.splice(0))
    await rm(folder, { recursive: true, force: true });
});
const later = Date.now() + 3 * 3_600_000,
  laterText = new Date(later).toISOString();
const secretKey = "test-key-never-shown-1234567890";
const token = (claims: object) =>
  `e30.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.sig`;

/** One tool in an empty home, with a service that answers from a list. */
async function prepare(catalogId: string) {
  const home = await mkdtemp(path.join(os.tmpdir(), "topsl-test-limits-"));
  folders.push(home);
  const put = async (name: string, content: unknown) => {
    await mkdir(path.dirname(path.join(home, name)), { recursive: true });
    await writeFile(
      path.join(home, name),
      typeof content === "string" ? content : JSON.stringify(content),
    );
  };
  const asked: { url: string; init: RequestInit & { headers: any } }[] = [];
  const answers: Record<string, unknown> = {};
  const ran: string[][] = [];
  const prints: Record<
    string,
    { code?: number; stdout?: string; stderr?: string }
  > = {};
  const tool: AgentTool = {
    id: `tool:${catalogId}`,
    catalogId,
    name: catalogId,
    path: `/programs/${catalogId}`,
    args: [],
    source: "found",
  };
  const from: LimitSource = {
    tool,
    where: { home, env: {} },
    key: async () => null,
    asked: false,
    find: async () => null,
    fetch: (async (url: string, init: any) => {
      asked.push({ url, init });
      const answer = answers[url];
      if (answer === undefined) return new Response("", { status: 404 });
      return typeof answer === "number"
        ? new Response(secretKey, { status: answer })
        : new Response(
            typeof answer === "string" ? answer : JSON.stringify(answer),
          );
    }) as typeof fetch,
    run: async (file, args) => {
      ran.push([file, ...args]);
      return {
        code: 0,
        stdout: "",
        stderr: "",
        ...prints[[path.basename(file), ...args].join(" ")],
      };
    },
  };
  return { home, put, asked, answers, ran, prints, from, tool };
}
const problem = (from: LimitSource) =>
  readToolLimits(from).then(
    () => null,
    (error: Error) => {
      expect(error).toBeInstanceOf(LimitProblem);
      return error.message;
    },
  );

describe("plan limits from a stored sign-in", () => {
  test("Kimi's sign-in goes to Kimi only, and an old one goes nowhere", async () => {
    const { from, put, asked, answers } = await prepare("kimi");
    const file = ".kimi-code/credentials/kimi-code.json";
    expect(await problem(from)).toMatch(/Not signed in/);
    await put(file, { access_token: secretKey, expires_at: 1 });
    expect(await problem(from)).toMatch(/expired/);
    expect(asked).toEqual([]);
    await put(file, { access_token: secretKey, expires_at: later / 1000 });
    const url = "https://api.kimi.com/coding/v1/usages";
    answers[url] = {
      usage: { limit: "200", used: "50", resetTime: laterText },
      limits: [
        {
          window: { duration: 1, timeUnit: "TIME_UNIT_DAY" },
          detail: { limit: 9, used: 9 },
        },
        {
          window: { duration: 5, timeUnit: "TIME_UNIT_HOUR" },
          detail: { limit: 100, remaining: 60 },
        },
      ],
      usages: {
        limit_month_total: { used_ratio: 0.125, reset_time: laterText },
      },
    };
    expect((await readToolLimits(from)).windows).toEqual([
      { label: "5 hours", usedPercent: 40, resetsAt: null },
      { label: "Week", usedPercent: 25, resetsAt: laterText },
      { label: "Month", usedPercent: 12.5, resetsAt: laterText },
    ]);
    expect(asked).toHaveLength(1);
    expect(asked[0].url).toBe(url);
    expect(asked[0].init.headers.Authorization).toBe(`Bearer ${secretKey}`);
    // A redirect would take the sign-in to another address.
    expect(asked[0].init.redirect).toBe("error");
  });

  test("a refusal never quotes the sign-in or the answer", async () => {
    const { from, put, answers } = await prepare("kimi");
    await put(".kimi-code/credentials/kimi-code.json", {
      access_token: secretKey,
      expires_at: later / 1000,
    });
    const url = "https://api.kimi.com/coding/v1/usages";
    for (const [answer, says] of [
      [401, /refused the sign-in \(HTTP 401\)/],
      [429, /too often/],
      [500, /HTTP 500/],
      [`<html>${secretKey}`, /does not know/],
      ["x".repeat(600_000), /does not know/],
      [{}, /named no limit/],
    ] as const) {
      answers[url] = answer;
      const said = await problem(from);
      expect(said).toMatch(says);
      expect(said).not.toContain(secretKey);
    }
    from.fetch = async () => {
      throw new Error(`connect failed with ${secretKey}`);
    };
    expect(await problem(from)).toBe("Its service did not answer.");
  });

  test("a stored value with a line break is no sign-in", async () => {
    const { from, put, asked } = await prepare("kimi");
    await put(".kimi-code/credentials/kimi-code.json", {
      access_token: `${secretKey}\r\nX-Other: 1`,
      expires_at: later / 1000,
    });
    expect(await problem(from)).toMatch(/Not signed in/);
    expect(asked).toEqual([]);
  });

  test("Grok's own sign-in asks xAI, and any other only the tool", async () => {
    const { from, put, asked, answers, prints, ran } = await prepare("grok");
    await put(".grok/auth.json", {
      "https://auth.x.ai::client": {
        key: secretKey,
        user_id: "user-12345",
        expires_at: laterText,
      },
    });
    const url = "https://cli-chat-proxy.grok.com/v1/billing";
    answers[`${url}?format=credits`] = { config: {} };
    answers[url] = {
      config: {
        used: { val: "30" },
        monthlyLimit: { val: 120 },
        billingPeriodEnd: laterText,
        subscriptionTier: "SUBSCRIPTION_TIER_SUPER",
      },
    };
    expect(await readToolLimits(from)).toEqual({
      plan: "super",
      windows: [{ label: "Month", usedPercent: 25, resetsAt: laterText }],
      balance: null,
    });
    expect(asked.map(({ init }) => init.headers["x-userid"])).toEqual([
      "user-12345",
      "user-12345",
    ]);
    await put(".grok/auth.json", {
      "cursor::session": { key: secretKey, expires_at: laterText },
    });
    // An older Grok would take "usage" as something to work on.
    prints["grok --help"] = { stdout: "Commands:\n  sessions  List\n" };
    expect(await problem(from)).toMatch(/Not signed in/);
    expect(ran).toEqual([["/programs/grok", "--help"]]);
    prints["grok --help"] = {
      stdout: "Commands:\n  sessions  List\n  usage  Show\n",
    };
    prints["grok usage --json"] = {
      stdout: `note\n${JSON.stringify({ status: "ok", usedPercent: 61, period: "weekly" })}`,
    };
    expect((await readToolLimits(from)).windows).toEqual([
      { label: "Week", usedPercent: 61, resetsAt: null },
    ]);
    expect(asked).toHaveLength(2);
  });

  test("Cursor's sign-in becomes its site's cookie; the keychain waits for the owner", async () => {
    const { from, put, asked, answers, ran, prints } = await prepare("cursor");
    if (process.platform !== "darwin") return;
    expect(await problem(from)).toMatch(/keychain/);
    expect(ran).toEqual([]);
    const jwt = token({ sub: "auth0|user", exp: later / 1000 });
    await put(".cursor/auth.json", {
      accessToken: token({ sub: "x", exp: 1 }),
    });
    prints[
      "security find-generic-password -s cursor-access-token -a cursor-user -w"
    ] = { stdout: `${jwt}\n` };
    answers["https://cursor.com/api/usage-summary"] = {
      membershipType: "pro",
      billingCycleEnd: String(later),
      individualUsage: {
        plan: {
          enabled: true,
          totalPercentUsed: 33.33,
          autoPercentUsed: 10,
          apiPercentUsed: 80,
        },
        onDemand: { enabled: true, used: 5, limit: 50 },
      },
    };
    from.asked = true;
    const read = await readToolLimits(from);
    expect(read.plan).toBe("pro");
    expect(
      read.windows.map(({ label, usedPercent }) => [label, usedPercent]),
    ).toEqual([
      ["Billing period", 33.3],
      ["Cursor models", 10],
      ["Other models", 80],
      ["On demand", 10],
    ]);
    expect(asked).toHaveLength(1);
    expect(asked[0].init.headers.Cookie).toBe(
      `WorkosCursorSessionToken=auth0%7Cuser%3A%3A${jwt}`,
    );
  });

  test("Cursor's own app is read next, and newer plans need a second answer", async () => {
    const { from, home, asked, answers } = await prepare("cursor");
    if (process.platform !== "darwin") return;
    const folder = path.join(
      home,
      "Library/Application Support/Cursor/User/globalStorage",
    );
    await mkdir(folder, { recursive: true });
    const database = new Database(path.join(folder, "state.vscdb"));
    database.exec("CREATE TABLE ItemTable (key TEXT, value BLOB)");
    database
      .prepare("INSERT INTO ItemTable VALUES (?, ?)")
      .run("cursorAuth/accessToken", token({ sub: "u", exp: later / 1000 }));
    database.close();
    answers["https://cursor.com/api/usage-summary"] = {
      membershipType: "unified_pro",
      individualUsage: { plan: { totalPercentUsed: 0 } },
    };
    answers["https://cursor.com/api/dashboard/get-current-period-usage"] = {
      billingCycleEnd: later / 1000,
      planUsage: { totalPercentUsed: 45 },
    };
    expect((await readToolLimits(from)).windows).toEqual([
      { label: "Billing period", usedPercent: 45, resetsAt: laterText },
    ]);
    expect(asked.map(({ init }) => init.method)).toEqual(["GET", "POST"]);
  });

  test("ZCode's sealed key opens with the secret beside it", async () => {
    const { from, put, asked, answers } = await prepare("zcode");
    const provider = "account:zai-individual-coding-plan",
      kept = "k".repeat(40),
      key = createHash("sha256").update(kept).digest(),
      print = createHash("sha256").update(key).digest("hex").slice(0, 24);
    const seal = (text: string) => {
      const nonce = randomBytes(12),
        cipher = createCipheriv("aes-256-gcm", key, nonce),
        sealed = Buffer.concat([cipher.update(text), cipher.final()]);
      return `enc:v2:env:${print}:${[nonce, cipher.getAuthTag(), sealed].map((part) => part.toString("base64url")).join(".")}`;
    };
    await put(".zcode/v2/provider_config.json", {
      config: { defaultModelSelection: { providerId: provider } },
    });
    await put(".zcode/v2/credential-secret", kept);
    const name = `account-provider:coding-plan:${provider}:account:me%40x:api-key`;
    await put(".zcode/v2/credentials.json", {
      [`account-provider:${provider}:identity`]: seal("me@x"),
      [name]: seal(secretKey),
    });
    const url = "https://api.z.ai/api/monitor/usage/quota/limit";
    answers[url] = {
      success: true,
      data: {
        level: "pro",
        limits: [
          {
            type: "TOKENS_LIMIT",
            unit: 3,
            number: 5,
            percentage: 12,
            nextResetTime: later,
          },
          {
            type: "TOKENS_LIMIT",
            unit: 6,
            number: 1,
            usage: 200,
            remaining: 150,
          },
          {
            type: "TIME_LIMIT",
            unit: 5,
            number: 1,
            usage: 100,
            currentValue: 7,
          },
        ],
      },
    };
    expect(await readToolLimits(from)).toEqual({
      plan: "pro",
      windows: [
        { label: "5 hours", usedPercent: 12, resetsAt: laterText },
        { label: "Week", usedPercent: 25, resetsAt: null },
        { label: "MCP tools, month", usedPercent: 7, resetsAt: null },
      ],
      balance: null,
    });
    expect(asked[0].init.headers.Authorization).toBe(secretKey);
    await put(".zcode/v2/credentials.json", {
      [`account-provider:${provider}:identity`]: "me@x",
      [name]: "enc:v2:os:abc:def",
    });
    expect(await problem(from)).toMatch(/keychain, where Topsl cannot/);
  });

  test("an older ZCode key is not sent to an address of its own", async () => {
    const { from, put, asked } = await prepare("zcode");
    const config = (baseURL: string) => ({
      model: "glm/glm-5",
      provider: { glm: { options: { apiKey: secretKey, baseURL } } },
    });
    for (const address of [
      "https://api.z.ai.example.com/v1",
      "http://api.z.ai/v1",
      "https://example.com",
    ]) {
      await put(".zcode/cli/config.json", config(address));
      expect(await problem(from)).toMatch(/Not signed in/);
    }
    expect(asked).toEqual([]);
    await put(".zcode/cli/config.json", config("https://open.bigmodel.cn/api"));
    await problem(from);
    expect(asked[0].url).toMatch(/^https:\/\/open\.bigmodel\.cn\//);
  });

  test("OpenCode Go's key comes from its files, and no key asks nothing", async () => {
    const { from, put, asked, answers } = await prepare("opencode");
    expect(await problem(from)).toMatch(/no OpenCode Go plan/);
    await put(".local/share/opencode/auth.json", {
      "opencode-go": { type: "api", key: secretKey },
    });
    answers["https://opencode.ai/zen/go/v1/usage"] = {
      usage: {
        rolling: { percent: 1.04, resetsAt: laterText },
        weekly: { percent: 120 },
      },
    };
    expect((await readToolLimits(from)).windows).toEqual([
      { label: "5 hours", usedPercent: 1, resetsAt: laterText },
      { label: "Week", usedPercent: 100, resetsAt: null },
    ]);
    expect(asked).toHaveLength(1);
  });

  test("keys come from the owner's environment for the tools that use one", async () => {
    for (const [id, name, url, answer, expected] of [
      [
        "dsh",
        "DEEPSEEK_API_KEY",
        "https://api.deepseek.com/user/balance",
        { balance_infos: [{ currency: "USD", total_balance: "12.5" }] },
        { balance: "12.50 USD" },
      ],
      [
        "minimax-code",
        "MINIMAX_API_KEY",
        "https://platform.minimax.io/v1/api/openplatform/coding_plan/remains",
        {
          model_remains: [
            {
              model_name: "general",
              current_interval_remaining_percent: "37%",
              current_weekly_remaining_percent: -1,
              current_weekly_used_percent: 20,
              end_time: later,
            },
          ],
        },
        {
          windows: [
            { label: "5 hours", usedPercent: 63, resetsAt: laterText },
            { label: "Week", usedPercent: 20, resetsAt: null },
          ],
        },
      ],
      [
        "mistral-vibe",
        "MISTRAL_API_KEY",
        "https://api.mistral.ai/v1/billing/budget",
        {
          vibe_budget: {
            usage_percentage: 9,
            initial_budget: 10,
            reset_at: laterText,
          },
        },
        { windows: [{ label: "Month", usedPercent: 9, resetsAt: laterText }] },
      ],
    ] as const) {
      const { from, asked, answers } = await prepare(id);
      expect(await problem(from)).toContain(name);
      expect(asked).toEqual([]);
      from.key = async (wanted) => (wanted === name ? secretKey : null);
      answers[url] = answer;
      expect(await readToolLimits(from)).toMatchObject(expected);
      expect(asked[0].init.headers.Authorization).toBe(`Bearer ${secretKey}`);
    }
  });

  test("Gemini's old sign-in is renewed for one reading and its file stays", async () => {
    const { from, put, home, asked, answers, tool } = await prepare("gemini");
    const stored = {
      access_token: "old-token-123",
      refresh_token: "refresh-123456",
      expiry_date: 1,
    };
    await put(".gemini/oauth_creds.json", stored);
    await put("cli/package.json", { name: "@google/gemini-cli" });
    await put(
      "cli/bundle/chunk.js",
      `const OAUTH_CLIENT_ID = "client-id"; const OAUTH_CLIENT_SECRET = 'client-value';`,
    );
    await put("cli/dist/index.js", "");
    tool.path = path.join(home, "cli/dist/index.js");
    answers["https://oauth2.googleapis.com/token"] = {
      access_token: secretKey,
    };
    const service = "https://cloudcode-pa.googleapis.com/v1internal";
    answers[`${service}:loadCodeAssist`] = {
      cloudaicompanionProject: "project-1",
    };
    answers[`${service}:retrieveUserQuota`] = {
      buckets: [
        {
          modelId: "gemini-3.1-pro",
          remainingFraction: 0.4,
          resetTime: laterText,
        },
        {
          modelId: "gemini-3.1-flash",
          remainingFraction: 0.4,
          resetTime: laterText,
        },
        { modelId: "gemini-2.5-flash", remainingFraction: 1 },
      ],
    };
    expect((await readToolLimits(from)).windows).toEqual([
      { label: "3.1 pro, 3.1 flash", usedPercent: 60, resetsAt: laterText },
      { label: "2.5 flash", usedPercent: 0, resetsAt: null },
    ]);
    expect(
      JSON.parse(
        await readFile(path.join(home, ".gemini/oauth_creds.json"), "utf8"),
      ),
    ).toEqual(stored);
    expect(asked[1].init.headers.Authorization).toBe(`Bearer ${secretKey}`);
  });
});

describe("plan limits from a tool's own command", () => {
  test("Copilot is read through the GitHub CLI, for the same account only", async () => {
    const { from, put, ran, prints } = await prepare("copilot");
    await put(
      ".copilot/config.json",
      `{ // comment\n "lastLoggedInUser": {"login": "Me"}, }`,
    );
    expect(await problem(from)).toMatch(/not installed/);
    from.find = async () => "/programs/gh";
    const call = "gh api --hostname github.com /copilot_internal/user";
    const said = {
      login: "me",
      copilot_plan: "individual_pro",
      quota_reset_date_utc: laterText,
      quota_snapshots: {
        premium_interactions: { entitlement: 300, percent_remaining: 20 },
        chat: { unlimited: true },
        completions: { entitlement: 0 },
      },
    };
    prints[call] = { stdout: JSON.stringify(said) };
    expect(await readToolLimits(from)).toEqual({
      plan: "individual pro",
      windows: [
        {
          label: "Premium requests, month",
          usedPercent: 80,
          resetsAt: laterText,
        },
        { label: "Chat, month", usedPercent: 0, resetsAt: laterText },
      ],
      balance: null,
    });
    expect(ran).toHaveLength(1);
    prints[call] = { stdout: JSON.stringify({ ...said, login: "other" }) };
    expect(await problem(from)).toMatch(/different accounts/);
    if (process.platform !== "darwin") return;
    // What Copilot itself heard this week still counts.
    await put("Library/Caches/copilot/copilot-user-cache.json", {
      copilotUserCache: {
        a: { retrievedAt: new Date().toISOString(), response: said },
      },
    });
    expect((await readToolLimits(from)).windows[0].usedPercent).toBe(80);
  });

  test("Copilot's settings cannot add an argument to the GitHub CLI", async () => {
    const { from, put, ran } = await prepare("copilot");
    from.find = async () => "/programs/gh";
    await put(".copilot/config.json", {
      lastLoggedInUser: { login: "me", host: "--input=/etc/passwd" },
    });
    expect(await problem(from)).toMatch(/address/);
    expect(ran).toEqual([]);
  });

  test("an older Antigravity or Muse is never given the word as a prompt", async () => {
    const agy = await prepare("antigravity");
    agy.prints["antigravity --version"] = { stdout: "agy 1.5.21\n" };
    expect(await problem(agy.from)).toMatch(/1\.5\.22/);
    expect(agy.ran).toHaveLength(1);
    agy.prints["antigravity --version"] = { stdout: "1.6.0" };
    agy.prints["antigravity usage --output-format json"] = {
      stdout: `loading\n${JSON.stringify({
        status: "SUCCESS",
        command: {
          name: "usage",
          data: {
            groups: [
              {
                name: "Gemini Pro",
                buckets: [
                  {
                    id: "gemini-pro",
                    window: "5h",
                    remaining_fraction: 0.25,
                    reset_time: laterText,
                  },
                  {
                    id: "gemini-pro-w",
                    window: "weekly",
                    remaining_fraction: 1,
                    reset_time: "0001-01-01T00:00:00Z",
                  },
                  {
                    id: "off",
                    window: "5h",
                    remaining_fraction: 0,
                    disabled: true,
                  },
                ],
              },
            ],
          },
        },
      })}\n`,
    };
    expect((await readToolLimits(agy.from)).windows).toEqual([
      { label: "Gemini Pro, 5 hours", usedPercent: 75, resetsAt: laterText },
      { label: "Gemini Pro, week", usedPercent: 0, resetsAt: null },
    ]);

    const muse = await prepare("muse");
    muse.prints["muse --help"] = { stdout: "Usage: muse [prompt]\n" };
    expect(await problem(muse.from)).toMatch(/1\.4\.13/);
    expect(muse.ran).toHaveLength(1);
    muse.prints["muse --help"] = {
      stdout: "Commands:\n  usage   Show usage\n",
    };
    muse.prints["muse usage --json"] = { code: 1, stderr: "Not logged in" };
    expect(await problem(muse.from)).toMatch(/Not signed in/);
    muse.prints["muse usage --json"] = {
      stdout: JSON.stringify({
        schemaVersion: 1,
        allowance: {
          tier: "plus",
          window: { usedPercent: 130, resetsAtMs: later },
          weekly: null,
        },
      }),
    };
    expect(await readToolLimits(muse.from)).toEqual({
      plan: "plus",
      windows: [{ label: "5 hours", usedPercent: 100, resetsAt: laterText }],
      balance: null,
    });
  });
});

describe("reading the limits of every listed tool", () => {
  async function runtime(ids: string[], choices = {}) {
    const { home, from, put, answers, asked } = await prepare("kimi");
    await put(".kimi-code/credentials/kimi-code.json", {
      access_token: secretKey,
      expires_at: later / 1000,
    });
    const url = "https://api.kimi.com/coding/v1/usages";
    answers[url] = { usage: { limit: 100, used: 85 } };
    const defaults = { ...agentToolDefaults, ...choices },
      seen: boolean[] = [];
    const limits = new ToolLimits({
      home: { home, env: {} },
      tools: () =>
        ids.map((id) => ({ ...from.tool, id, catalogId: id, name: `${id}!` })),
      defaults: () => defaults,
      folders: async () => [],
      shell: () => null,
      changed: () => seen.push(true),
      keychain: false,
      fetch: from.fetch,
      run: from.run,
    });
    return { limits, answers, asked, url, defaults, seen };
  }
  test("every tool named has a reader that says why there is nothing", async () => {
    for (const id of toolsWithLimits) {
      const { from, asked } = await prepare(id);
      const said = await problem(from);
      expect(said, id).toBeTruthy();
      expect(said, id).not.toBe("Topsl could not read it.");
      expect(asked, id).toEqual([]);
    }
  });
  test("an earlier value stays beside a new problem", async () => {
    const { limits, answers, url, seen } = await runtime(["kimi", "aider"]);
    expect(limits.state()).toEqual([]);
    const [first, ...none] = await limits.read(true);
    expect(none).toEqual([]);
    expect(first).toMatchObject({ name: "kimi!", problem: null });
    answers[url] = 500;
    const [second] = await limits.read(true);
    expect(second).toMatchObject({
      windows: first.windows,
      readAt: first.readAt,
      problem: expect.stringMatching(/HTTP 500/),
    });
    expect(seen).toHaveLength(2);
    limits.close();
  });
  test("Gemini is left out until the owner includes it", async () => {
    const { limits, defaults } = await runtime(["gemini", "kimi"]);
    expect((await limits.read(true)).map((one) => one.catalogId)).toEqual([
      "kimi",
    ]);
    defaults.geminiLimits = true;
    expect((await limits.read(true)).map((one) => one.catalogId)).toEqual([
      "gemini",
      "kimi",
    ]);
    defaults.geminiLimits = false;
    expect(limits.state().map((one) => one.catalogId)).toEqual(["kimi"]);
    limits.close();
  });
  test("nothing is read on its own until the owner wants it", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const { limits, asked, defaults } = await runtime(["kimi"]);
    limits.follow();
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(asked).toHaveLength(0);
    defaults.planLimits = true;
    limits.follow();
    await vi.waitFor(() => expect(asked).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(15 * 60_000);
    await vi.waitFor(() => expect(asked).toHaveLength(2));
    defaults.planLimits = false;
    limits.follow();
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(asked).toHaveLength(2);
    limits.close();
  });
  test.skipIf(process.platform === "win32")(
    "a key is read from the login shell, past what its files print",
    async () => {
      const { home, from, answers, asked } = await prepare("dsh");
      const shell = path.join(home, "zsh");
      // Stands in for the shell: its files print something and set the key.
      await writeFile(
        shell,
        `#!/bin/sh\necho "welcome topsl-value:wrong"\nDEEPSEEK_API_KEY=${secretKey}\neval "$4"\n`,
      );
      await chmod(shell, 0o755);
      answers["https://api.deepseek.com/user/balance"] = {
        balance_infos: [{ currency: "CNY", total_balance: "3" }],
      };
      const limits = new ToolLimits({
        home: { home, env: {} },
        tools: () => [from.tool],
        defaults: () => agentToolDefaults,
        folders: async () => [],
        shell: () => shell,
        changed: () => {},
        keychain: false,
        fetch: from.fetch,
      });
      expect(await limits.read(true)).toMatchObject([
        { balance: "3.00 CNY", problem: null },
      ]);
      expect(asked[0].init.headers.Authorization).toBe(`Bearer ${secretKey}`);
      // Nothing was left behind.
      expect(await readdir(home)).toEqual(["zsh"]);
      limits.close();
    },
  );
  test.skipIf(process.platform === "win32")(
    "closing ends a program that waits for the owner",
    async () => {
      const { home, from, tool } = await prepare("muse");
      tool.path = path.join(home, "muse");
      const began = path.join(home, "began");
      await writeFile(tool.path, `#!/bin/sh\n: >"${began}"\nexec sleep 60\n`);
      await chmod(tool.path, 0o755);
      const limits = new ToolLimits({
        home: { home, env: {} },
        tools: () => [tool],
        defaults: () => agentToolDefaults,
        folders: async () => [],
        shell: () => null,
        changed: () => {},
        keychain: false,
        fetch: from.fetch,
      });
      const reading = limits.read(true);
      await vi.waitFor(() => readFile(began), 4_000);
      const closed = Date.now();
      limits.close();
      expect(await reading).toEqual([]);
      // Its own time limit is five seconds.
      expect(Date.now() - closed).toBeLessThan(3_000);
    },
  );
  test("a program that fails or is missing is an answer, not an error", async () => {
    const run = runTool(async () => []);
    expect(await run("/no/such/program", [], { timeout: 1_000 })).toMatchObject(
      {
        code: null,
        stdout: "",
      },
    );
  });
  test("the sidebar names a tool from 80% on, while the reading is recent", () => {
    const one = {
      catalogId: "kimi",
      name: "Kimi",
      plan: null,
      balance: null,
      problem: null,
      readAt: new Date().toISOString(),
      windows: [
        {
          label: "5 hours",
          usedPercent: 99,
          resetsAt: new Date(1).toISOString(),
        },
        { label: "Week", usedPercent: 81, resetsAt: null },
      ],
    };
    const named = (limits: (typeof one)[], now = Date.now()) =>
      fullestToolLimits(limits, now, { from: 80, within: 1_800_000 }).map(
        ({ label }) => label,
      );
    // The fuller window has reset since.
    expect(named([one])).toEqual(["Week"]);
    expect(named([one], Date.now() + 3_600_000)).toEqual([]);
    expect(
      named([{ ...one, windows: [{ ...one.windows[1], usedPercent: 79 }] }]),
    ).toEqual([]);
  });
});
