import Database from "better-sqlite3-multiple-ciphers";
import { createDecipheriv, createHash } from "node:crypto";
import { readFile, readdir, realpath, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { AgentTool } from "../domain/agent-tools";
import {
  antigravityLimits,
  copilotLimits,
  cursorLimits,
  deepSeekLimits,
  geminiLimits,
  grokLimits,
  grokPrintedLimits,
  kimiLimits,
  miniMaxLimits,
  mistralLimits,
  museLimits,
  openCodeGoLimits,
  zcodeLimits,
  type ToolLimitAnswer,
} from "../domain/tool-limits";
import { readJson, toolFolder, type ToolHome } from "./tool-settings";
import { windowsPowerShell } from "./tool-launch";

/**
 * Asks other agent tools' services how much of the owner's plan is used, with
 * the sign-in that the tool itself stored, or through the tool's own command.
 * The places and requests were taken from Orca on 22 December 2026 (MIT, see
 * THIRD_PARTY_NOTICES.md).
 *
 * A sign-in is read for one request, goes only to the fixed address of its own
 * service, and is never stored, changed, logged or part of an error.
 */
export interface LimitSource {
  tool: AgentTool;
  where: ToolHome;
  /** An API key as the owner's shell sets it. */
  key: (name: string) => Promise<string | null>;
  fetch: typeof fetch;
  /** Runs a program and returns what it printed, also after a failure. */
  run: (
    file: string,
    args: string[],
    options: { timeout: number; env?: Record<string, string>; input?: string },
  ) => Promise<{ code: number | null; stdout: string; stderr: string }>;
  /** Finds another program by name, such as `gh`. */
  find: (command: string) => Promise<string | null>;
  /** The owner asked for it now, so the system may ask them something too. */
  asked: boolean;
}
/** Something the owner can be told as it is. */
export class LimitProblem extends Error {
  constructor(
    message: string,
    /** The HTTP status, if a service answered. */
    readonly status?: number,
  ) {
    super(message);
  }
}
const maxAnswer = 512 * 1024;
const signIn = (name: string) =>
  `Not signed in, or the sign-in has expired. Open ${name} so that it signs in.`;

async function ask(
  { fetch, tool }: LimitSource,
  url: string,
  headers: Record<string, string>,
  body?: string,
): Promise<any> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Accept: "application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...headers,
      },
      body,
      // A sign-in never follows to another address.
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new LimitProblem("Its service did not answer.");
  }
  const { status } = response;
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new LimitProblem(
      status === 401 || status === 403
        ? `Its service refused the sign-in (HTTP ${status}). Open ${tool.name} so that it signs in again.`
        : status === 429
          ? "Its service was asked too often. Try again later."
          : `Its service answered with HTTP ${status}.`,
      status,
    );
  }
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    for await (const part of response.body as unknown as AsyncIterable<Uint8Array>) {
      if ((size += part.length) > maxAnswer) throw new Error("Too long");
      parts.push(part);
    }
    return JSON.parse(Buffer.concat(parts).toString("utf8"));
  } catch {
    throw new LimitProblem(
      "Its service answered with something Topsl does not know.",
    );
  }
}
const read = (file: string) => readFile(file, "utf8").catch(() => null);
/** A JSON file of the tool's; empty if it is missing or damaged. */
async function json(file: string): Promise<Record<string, any>> {
  try {
    return readJson(await read(file));
  } catch {
    return {};
  }
}
/** A stored value that can go into a header; anything else is no sign-in. */
const secret = (value: unknown): string | null =>
  typeof value === "string" && /^[\x21-\x7e]{8,8192}$/.test(value.trim())
    ? value.trim()
    : null;
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const dataFolder = ({ home, env }: ToolHome) =>
  env.XDG_DATA_HOME && path.isAbsolute(env.XDG_DATA_HOME)
    ? env.XDG_DATA_HOME
    : path.join(home, ".local", "share");
/** The rows of a query on another program's database; none if it cannot be read. */
async function rows(file: string, sql: string): Promise<any[]> {
  if (!(await stat(file).catch(() => null))?.isFile()) return [];
  try {
    const database = new Database(file, {
      readonly: true,
      fileMustExist: true,
      timeout: 1_000,
    });
    try {
      return database.prepare(sql).all();
    } finally {
      database.close();
    }
  } catch {
    return [];
  }
}
/** Whether the tool's command has a `usage` command. Older ones would take it as a prompt. */
async function printsUsage({ run, tool }: LimitSource): Promise<boolean> {
  const { stdout } = await run(tool.path, ["--help"], { timeout: 5_000 });
  return /^\s*commands:[^]*?^\s+usage\b/im.test(stdout);
}
function printed(output: string): any {
  try {
    return JSON.parse(
      output.slice(output.indexOf("{"), output.lastIndexOf("}") + 1),
    );
  } catch {
    throw new LimitProblem("The tool printed something Topsl does not know.");
  }
}

/**
 * A value another tool keeps in the system's keychain. The system can ask the
 * owner before it hands one out, so this only happens when they asked for it.
 */
async function kept(
  { asked, run, find }: LimitSource,
  service: string,
  account: string,
  /** What Linux files the account under. */
  attribute: "account" | "username",
): Promise<string | null> {
  if (!asked) return null;
  if (process.platform === "darwin")
    return (
      await run(
        "/usr/bin/security",
        ["find-generic-password", "-s", service, "-a", account, "-w"],
        { timeout: 60_000 },
      )
    ).stdout;
  const tool = process.platform === "linux" && (await find("secret-tool"));
  return tool
    ? (
        await run(tool, ["lookup", "service", service, attribute, account], {
          timeout: 60_000,
        })
      ).stdout
    : null;
}

/** What Copilot itself last heard, if that is recent and about this account. */
async function copilotCache(
  { where: { home, env } }: LimitSource,
  login: string,
): Promise<ToolLimitAnswer | null> {
  const name = "copilot-user-cache.json";
  const files = [
    ...(env.COPILOT_HOME ? [path.join(env.COPILOT_HOME, name)] : []),
    process.platform === "darwin"
      ? path.join(home, "Library", "Caches", "copilot", name)
      : process.platform === "win32"
        ? path.join(
            env.LOCALAPPDATA ?? path.join(home, "AppData", "Local"),
            "copilot",
            name,
          )
        : path.join(
            env.XDG_CACHE_HOME ?? path.join(home, ".cache"),
            "copilot",
            name,
          ),
  ];
  for (const file of files)
    for (const entry of Object.values<any>(
      (await json(file)).copilotUserCache ?? {},
    )) {
      const said = entry?.response,
        resets = Date.parse(
          said?.quota_reset_date_utc ?? said?.quota_reset_date,
        );
      if (
        String(said?.login).toLowerCase() === login.toLowerCase() &&
        Date.now() - Date.parse(entry.retrievedAt) < 7 * 86_400_000 &&
        !(resets <= Date.now())
      )
        return copilotLimits(said);
    }
  return null;
}
async function copilot(from: LimitSource): Promise<ToolLimitAnswer> {
  const config = await json(
    path.join(toolFolder("copilot", from.where), "config.json"),
  );
  const user =
    config.lastLoggedInUser ??
    config.loggedInUsers?.[0] ??
    config.logged_in_users?.[0];
  const login = text(user?.login),
    host = String(user?.host ?? "github.com").replace(/^https?:\/\//, "");
  if (!login) throw new LimitProblem(signIn(from.tool.name));
  if (!/^[a-z0-9.-]+$/i.test(host) || host.startsWith("-"))
    throw new LimitProblem(
      "Copilot's settings name an address Topsl does not know.",
    );
  const gh = await from.find("gh");
  let problem =
    "Topsl reads this through the GitHub CLI (gh), which is not installed.";
  if (gh) {
    const { code, stdout, stderr } = await from.run(
      gh,
      ["api", "--hostname", host, "/copilot_internal/user"],
      {
        timeout: 10_000,
        env: {
          GH_PROMPT_DISABLED: "1",
          GH_NO_UPDATE_NOTIFIER: "1",
          GH_PAGER: "",
          NO_COLOR: "1",
        },
      },
    );
    const data = code === 0 ? printed(stdout) : null;
    if (data && String(data.login).toLowerCase() === login.toLowerCase())
      return copilotLimits(data);
    problem = data
      ? "The GitHub CLI and Copilot are signed in to different accounts."
      : /40[34]/.test(stderr)
        ? "This GitHub account has no Copilot plan."
        : "The GitHub CLI could not read it. Check its sign-in with gh auth status.";
  }
  const cached = await copilotCache(from, login);
  if (cached) return cached;
  throw new LimitProblem(problem);
}
const text = (value: unknown): string | null =>
  typeof value === "string" && value ? value : null;

/** What a Cursor sign-in says about itself: its user, while it is valid. */
function cursorUser(token: string): string | null {
  try {
    const { sub, exp } = JSON.parse(
      Buffer.from(token.split(".")[1], "base64url").toString("utf8"),
    );
    return typeof sub === "string" && !(exp * 1000 <= Date.now()) ? sub : null;
  } catch {
    return null;
  }
}
/** The places Cursor keeps a sign-in, one after another. */
async function* cursorTokens(from: LimitSource): AsyncGenerator<unknown> {
  const { home, env } = from.where,
    { platform } = process;
  const settings =
    platform === "win32"
      ? path.join(
          env.APPDATA ?? path.join(home, "AppData", "Roaming"),
          "Cursor",
        )
      : platform === "darwin"
        ? path.join(home, ".cursor")
        : path.join(
            env.XDG_CONFIG_HOME ?? path.join(home, ".config"),
            "cursor",
          );
  const stored = await json(path.join(settings, "auth.json"));
  yield stored.accessToken;
  const app =
    platform === "darwin"
      ? path.join(home, "Library", "Application Support", "Cursor")
      : platform === "win32"
        ? settings
        : path.join(
            env.XDG_CONFIG_HOME ?? path.join(home, ".config"),
            "Cursor",
          );
  for (const row of await rows(
    path.join(app, "User", "globalStorage", "state.vscdb"),
    "SELECT value FROM ItemTable WHERE key = 'cursorAuth/accessToken'",
  ))
    yield String(row.value);
  if (platform !== "win32") {
    const value = await kept(
      from,
      platform === "darwin" ? "cursor-access-token" : "cursor-credentials",
      "cursor-user",
      "account",
    );
    yield platform === "darwin"
      ? value
      : readJson(value?.trim() || null).accessToken;
  } else if (from.asked && stored.storedIn === "os-secret-store") {
    const sealed = await json(path.join(settings, "auth.dpapi"));
    if (/^[A-Za-z0-9+/=]+$/.test(sealed.dpapi ?? "")) {
      const opened = await from.run(
        windowsPowerShell(env),
        [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          "Add-Type -AssemblyName System.Security; [Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String([Console]::In.ReadToEnd()), $null, 'CurrentUser'))",
        ],
        { timeout: 20_000, input: sealed.dpapi },
      );
      yield readJson(opened.stdout || null).accessToken;
    }
  }
}
async function cursor(from: LimitSource): Promise<ToolLimitAnswer> {
  const site = "https://cursor.com",
    refused = new Set<string>();
  for await (const value of cursorTokens(from)) {
    const token = secret(value),
      user = token && cursorUser(token);
    if (!token || !user || refused.has(token)) continue;
    // The site takes the sign-in as its session cookie.
    const headers = {
      Cookie: `WorkosCursorSessionToken=${encodeURIComponent(user)}%3A%3A${token}`,
      Origin: site,
    };
    let summary: any;
    try {
      summary = await ask(from, `${site}/api/usage-summary`, headers);
    } catch (error) {
      if (!(error instanceof LimitProblem) || error.status !== 401) throw error;
      refused.add(token);
      continue;
    }
    const first = cursorLimits(summary);
    if (
      !/^unified_/.test(summary?.membershipType ?? "") &&
      first.windows.some(({ usedPercent }) => usedPercent > 0)
    )
      return first;
    // Newer plans say it only here.
    const period = await ask(
      from,
      `${site}/api/dashboard/get-current-period-usage`,
      headers,
      "{}",
    ).catch(() => undefined);
    return cursorLimits(summary, period);
  }
  throw new LimitProblem(
    from.asked
      ? signIn(from.tool.name)
      : "Cursor keeps its sign-in in the system's keychain. Choose Read plan limits, and the system may ask whether Topsl can use it.",
  );
}

async function grok(from: LimitSource): Promise<ToolLimitAnswer> {
  const stored = await json(
    path.join(toolFolder("grok", from.where), "auth.json"),
  );
  const fresh = Object.entries(stored).filter(
    ([, entry]) =>
      secret(entry?.key) &&
      !(Date.parse(entry.expires_at) - Date.now() <= 300_000),
  );
  const own = fresh.find(([issuer]) =>
    /^https:\/\/auth\.x\.ai(::|$)/.test(issuer),
  );
  if (!own) {
    // Any other sign-in is only good for the tool itself.
    if (!Object.keys(stored).length || !(await printsUsage(from)))
      throw new LimitProblem(signIn(from.tool.name));
    const { stdout } = await from.run(from.tool.path, ["usage", "--json"], {
      timeout: 15_000,
    });
    return grokPrintedLimits(printed(stdout));
  }
  const [, { key, user_id }] = own,
    headers = {
      ...bearer(secret(key)!),
      "X-XAI-Token-Auth": "xai-grok-cli",
      ...(secret(user_id) ? { "x-userid": secret(user_id)! } : {}),
    },
    billing = "https://cli-chat-proxy.grok.com/v1/billing";
  const credits = grokLimits(
    await ask(from, `${billing}?format=credits`, headers),
  );
  return credits.windows.length
    ? credits
    : grokLimits(await ask(from, billing, headers));
}

async function antigravity(from: LimitSource): Promise<ToolLimitAnswer> {
  const { run, tool } = from,
    env = { AGY_CLI_DISABLE_AUTO_UPDATE: "true" };
  const { stdout } = await run(tool.path, ["--version"], {
    timeout: 5_000,
    env,
  });
  const version = /(\d+)\.(\d+)\.(\d+)/.exec(stdout)?.slice(1).map(Number) ?? [
    0, 0, 0,
  ];
  // Older versions would take the word as a prompt, and bill for it.
  if (version[0] * 1e6 + version[1] * 1e3 + version[2] < 1_005_022)
    throw new LimitProblem(
      "Antigravity can say this from version 1.5.22 on. Update it first.",
    );
  const usage = await run(tool.path, ["usage", "--output-format", "json"], {
    timeout: 30_000,
    env,
  });
  if (/Authentication required/i.test(usage.stderr + usage.stdout))
    throw new LimitProblem(signIn(tool.name));
  return antigravityLimits(usage.stdout);
}

async function muse(from: LimitSource): Promise<ToolLimitAnswer> {
  if (!(await printsUsage(from)))
    throw new LimitProblem(
      "Muse can say this from version 1.4.13 on. Update it first.",
    );
  const { code, stdout, stderr } = await from.run(
    from.tool.path,
    ["usage", "--json"],
    { timeout: 15_000, env: { MUSE_NO_AUTO_UPDATE: "1", MUSE_LOGIN: "0" } },
  );
  if (code !== 0)
    throw new LimitProblem(
      /not (logged|signed) in/i.test(stderr)
        ? signIn(from.tool.name)
        : "Muse could not say it.",
    );
  return museLimits(printed(stdout));
}

/** Opens a value from ZCode's store, which it seals with a key beside it. */
async function zcodeValue(
  value: unknown,
  folder: string,
  { home, env }: ToolHome,
) {
  if (typeof value !== "string" || !value.startsWith("enc:"))
    return text(value);
  const digest = (from: string | Buffer) =>
    createHash("sha256").update(from).digest();
  const [, version, ...rest] = value.split(":");
  let key: Buffer;
  if (version === "v1")
    key = digest(
      env.ZCODE_CREDENTIAL_SECRET?.trim() ||
        `zcode-credential-fallback:${process.platform}:${home}:${os.userInfo().username}`,
    );
  else if (version === "v2" && rest[0] === "env") {
    const kept =
      env.ZCODE_CREDENTIAL_SECRET ??
      (await read(
        env.ZCODE_CREDENTIAL_SECRET_FILE ??
          path.join(folder, "credential-secret"),
      ));
    if (!kept) return null;
    key = digest(kept);
  } else
    throw new LimitProblem(
      "ZCode keeps its key in the system's keychain, where Topsl cannot read it.",
    );
  const [nonce, tag, sealed] = rest
    .at(-1)!
    .split(".")
    .map((part) => Buffer.from(part, "base64url"));
  try {
    const cipher = createDecipheriv("aes-256-gcm", key, nonce, {
      authTagLength: 16,
    });
    cipher.setAuthTag(tag);
    return cipher.update(sealed, undefined, "utf8") + cipher.final("utf8");
  } catch {
    return null;
  }
}
async function zcode(from: LimitSource): Promise<ToolLimitAnswer> {
  const { home, env } = from.where,
    folder = path.join(env.ZCODE_DATA_BASE_DIR ?? home, ".zcode", "v2");
  let site: string | null = null,
    key: string | null = null;
  const chosen = await read(path.join(folder, "provider_config.json"));
  if (chosen !== null) {
    const provider = (await json(path.join(folder, "provider_config.json")))
      .config?.defaultModelSelection?.providerId;
    site =
      {
        "account:zai-individual-coding-plan": "https://api.z.ai",
        "account:bigmodel-individual-coding-plan": "https://open.bigmodel.cn",
      }[provider as string] ?? null;
    if (!site) throw new LimitProblem("ZCode is not set to a GLM Coding Plan.");
    const store = await json(path.join(folder, "credentials.json"));
    const open = (name: string) => zcodeValue(store[name], folder, from.where);
    const user = (await open(`account-provider:${provider}:identity`))?.trim();
    key = user
      ? await open(
          `account-provider:coding-plan:${provider}:account:${encodeURIComponent(user)}:api-key`,
        )
      : null;
  } else {
    const config = await json(path.join(home, ".zcode", "cli", "config.json")),
      model = String(config.model?.main ?? config.model ?? "").split("/")[0],
      { apiKey, baseURL } = config.provider?.[model]?.options ?? {};
    const known = [
      "https://api.z.ai",
      "https://open.bigmodel.cn",
      "https://dev.bigmodel.cn",
    ];
    site = known.find((each) => `${baseURL}/`.startsWith(`${each}/`)) ?? null;
    key = apiKey ?? null;
  }
  if (!site || !secret(key)) throw new LimitProblem(signIn(from.tool.name));
  const data = await ask(from, `${site}/api/monitor/usage/quota/limit`, {
    // Without the word Bearer.
    Authorization: secret(key)!,
  });
  return zcodeLimits(data);
}

async function apiKey(from: LimitSource, name: string): Promise<string> {
  const key = secret(await from.key(name));
  if (!key)
    throw new LimitProblem(
      `Topsl reads this with ${name} from your shell, which is not set.`,
    );
  return key;
}
async function miniMax(from: LimitSource): Promise<ToolLimitAnswer> {
  const data = await ask(
    from,
    "https://platform.minimax.io/v1/api/openplatform/coding_plan/remains",
    bearer(await apiKey(from, "MINIMAX_API_KEY")),
  );
  if ([1004, 1016].includes(data?.base_resp?.status_code))
    throw new LimitProblem("Its service refused the key.");
  return miniMaxLimits(data);
}
async function mistral(from: LimitSource): Promise<ToolLimitAnswer> {
  const { home, env } = from.where;
  const own = /^\s*(?:export\s+)?MISTRAL_API_KEY\s*=\s*["']?([^"'\s#]+)/m.exec(
    (await read(
      path.join(env.VIBE_HOME ?? path.join(home, ".vibe"), ".env"),
    )) ?? "",
  )?.[1];
  const data = await ask(
    from,
    "https://api.mistral.ai/v1/billing/budget",
    bearer(
      secret(own) ??
        secret(
          await kept(from, "ai.mistral.vibe", "MISTRAL_API_KEY", "username"),
        ) ??
        (await apiKey(from, "MISTRAL_API_KEY")),
    ),
  );
  return mistralLimits(data);
}
async function openCodeGo(from: LimitSource): Promise<ToolLimitAnswer> {
  const { env } = from.where,
    folder = path.join(dataFolder(from.where), "opencode");
  const stored = (
    await rows(
      path.resolve(folder, env.OPENCODE_DB ?? "opencode.db"),
      "SELECT value FROM credential WHERE integration_id = 'opencode-go' ORDER BY active DESC, time_created DESC LIMIT 1",
    )
  ).map((row) => readJson(String(row.value)))[0];
  const key =
    secret(stored?.type === "key" ? stored.key : null) ??
    secret((await json(path.join(folder, "auth.json")))["opencode-go"]?.key) ??
    secret(await from.key("OPENCODE_API_KEY"));
  if (!key)
    throw new LimitProblem("OpenCode has no OpenCode Go plan set up here.");
  return openCodeGoLimits(
    await ask(from, "https://opencode.ai/zen/go/v1/usage", bearer(key)),
  );
}
async function kimi(from: LimitSource): Promise<ToolLimitAnswer> {
  const { access_token, expires_at } = await json(
    path.join(toolFolder("kimi", from.where), "credentials", "kimi-code.json"),
  );
  // Kimi renews its sign-in itself, so an old one is left alone.
  if (!secret(access_token) || !(expires_at * 1000 - Date.now() > 5_000))
    throw new LimitProblem(signIn(from.tool.name));
  return kimiLimits(
    await ask(
      from,
      "https://api.kimi.com/coding/v1/usages",
      bearer(secret(access_token)!),
    ),
  );
}
async function deepSeek(from: LimitSource): Promise<ToolLimitAnswer> {
  return deepSeekLimits(
    await ask(
      from,
      "https://api.deepseek.com/user/balance",
      bearer(await apiKey(from, "DEEPSEEK_API_KEY")),
    ),
  );
}

/** The public id that Gemini CLI signs in with, from the installed program. */
async function geminiClient(
  program: string,
): Promise<{ id: string; secret: string } | null> {
  let folder = path.dirname(await realpath(program));
  for (let up = 0; up < 8; up++, folder = path.dirname(folder))
    if (
      (await json(path.join(folder, "package.json"))).name ===
      "@google/gemini-cli"
    ) {
      const core = path.join("dist", "src", "code_assist", "oauth2.js"),
        bundle = path.join(folder, "bundle");
      const files = [
        path.join(folder, "node_modules", "@google", "gemini-cli-core", core),
        path.join(folder, "..", "gemini-cli-core", core),
        path.join(folder, core),
        ...(await readdir(bundle).catch(() => []))
          .filter((name) => name.endsWith(".js"))
          .map((name) => path.join(bundle, name)),
      ];
      for (const file of files) {
        const code = (await read(file)) ?? "",
          value = (name: string) =>
            new RegExp(`OAUTH_CLIENT_${name}\\s*=\\s*['"]([^'"]+)['"]`).exec(
              code,
            )?.[1];
        const [id, secret] = [value("ID"), value("SECRET")];
        if (id && secret) return { id, secret };
      }
      return null;
    }
  return null;
}
async function gemini(from: LimitSource): Promise<ToolLimitAnswer> {
  const stored = await json(
    path.join(from.where.home, ".gemini", "oauth_creds.json"),
  );
  let token = secret(stored.access_token);
  if (!token || !(stored.expiry_date - Date.now() > 5_000)) {
    // Renewed for this read only. Gemini CLI's own file stays as it is.
    const client =
      secret(stored.refresh_token) && (await geminiClient(from.tool.path));
    if (!client) throw new LimitProblem(signIn(from.tool.name));
    const renewed = await ask(
      from,
      "https://oauth2.googleapis.com/token",
      {},
      JSON.stringify({
        client_id: client.id,
        client_secret: client.secret,
        refresh_token: secret(stored.refresh_token),
        grant_type: "refresh_token",
      }),
    );
    token = secret(renewed.access_token);
    if (!token) throw new LimitProblem(signIn(from.tool.name));
  }
  const service = "https://cloudcode-pa.googleapis.com/v1internal";
  const { cloudaicompanionProject: project } = await ask(
    from,
    `${service}:loadCodeAssist`,
    bearer(token),
    JSON.stringify({
      metadata: { ideType: "GEMINI_CLI", pluginType: "GEMINI" },
    }),
  );
  if (!text(project))
    throw new LimitProblem("Google named no project for this account.");
  return geminiLimits(
    await ask(
      from,
      `${service}:retrieveUserQuota`,
      bearer(token),
      JSON.stringify({ project }),
    ),
  );
}

const readers: Record<string, (from: LimitSource) => Promise<ToolLimitAnswer>> =
  {
    antigravity,
    copilot,
    cursor,
    dsh: deepSeek,
    gemini,
    grok,
    kimi,
    "minimax-code": miniMax,
    "mistral-vibe": mistral,
    muse,
    opencode: openCodeGo,
    zcode,
  };
/** One tool's limits. Throws a `LimitProblem` if there is nothing to show. */
export async function readToolLimits(
  from: LimitSource,
): Promise<ToolLimitAnswer> {
  let found: ToolLimitAnswer;
  try {
    found = await readers[from.tool.catalogId!](from);
  } catch (error) {
    // Anything else could quote what it was reading.
    throw error instanceof LimitProblem
      ? error
      : new LimitProblem("Topsl could not read it.");
  }
  if (!found.windows.length && !found.balance && !found.plan)
    throw new LimitProblem("Its service named no limit for this account.");
  return found;
}
