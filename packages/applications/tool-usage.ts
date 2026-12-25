import Database from "better-sqlite3-multiple-ciphers";
import { createReadStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline";
import type { AgentToolUsage } from "../domain/agent-tools";
import type { ToolHome } from "./tool-settings";

/**
 * What other agent tools recorded about their own usage on this computer.
 * Only tools that keep such a record in plain files are read. No
 * service is asked here (tool-limits.ts does that). Where the records are and what
 * they look like was taken from Orca on 22 December 2026 (MIT, see
 * THIRD_PARTY_NOTICES.md).
 */
export const toolUsageDays = 30;
interface Used {
  input: number;
  output: number;
  cost: number | null;
}
const amount = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
const dataFolder = ({ home, env }: ToolHome) =>
  env.XDG_DATA_HOME && path.isAbsolute(env.XDG_DATA_HOME)
    ? env.XDG_DATA_HOME
    : path.join(home, ".local", "share");

/** Sessions of one OpenCode database that were used since then. Cached input counts as input. */
function openCodeSessions(file: string, since: number): Map<string, Used> {
  const database = new Database(file, {
    readonly: true,
    fileMustExist: true,
    timeout: 1_000,
  });
  const found = new Map<string, Used>();
  try {
    database.pragma("query_only = ON");
    const columns = (table: string) =>
      new Set(
        (
          database.prepare(`PRAGMA table_info(${table})`).all() as {
            name: string;
          }[]
        ).map(({ name }) => name),
      );
    // Older versions stored seconds.
    const milliseconds = (column: string) =>
      `CASE WHEN ${column} < 10000000000 THEN ${column} * 1000 ELSE ${column} END`;
    const add = (sql: string) => {
      for (const row of database.prepare(sql).all(since))
        if (typeof row.id === "string" && !found.has(row.id))
          found.set(row.id, {
            input: amount(row.input),
            output: amount(row.output),
            cost: typeof row.cost === "number" ? row.cost : null,
          });
    };
    for (const table of ["session_v2", "session"]) {
      const known = columns(table);
      if (
        ["tokens_input", "tokens_output", "cost", "time_updated"].every(
          (name) => known.has(name),
        )
      )
        add(`SELECT id, cost,
          tokens_input + ${known.has("tokens_cache_read") ? "coalesce(tokens_cache_read, 0)" : "0"} + ${known.has("tokens_cache_write") ? "coalesce(tokens_cache_write, 0)" : "0"} AS input,
          tokens_output + ${known.has("tokens_reasoning") ? "coalesce(tokens_reasoning, 0)" : "0"} AS output
          FROM ${table} WHERE ${milliseconds("time_updated")} >= ?`);
    }
    if (found.size) return found;
    for (const table of ["session_message", "message"]) {
      const known = columns(table);
      if (!known.has("data") || !known.has("session_id")) continue;
      const at = (field: string) => `json_extract(data, '$.${field}')`;
      const sum = (...fields: string[]) =>
        `sum(${fields.map((field) => `coalesce(${at(field)}, 0)`).join(" + ")})`;
      add(`SELECT session_id AS id, sum(${at("cost")}) AS cost,
        ${sum("tokens.input", "tokens.cache.read", "tokens.cache.write")} AS input,
        ${sum("tokens.output", "tokens.reasoning")} AS output
        FROM ${table} WHERE json_valid(data) AND ${at("tokens")} IS NOT NULL
        AND ${milliseconds(at("time.created"))} >= ? GROUP BY session_id`);
    }
    return found;
  } finally {
    database.close();
  }
}
async function openCode(where: ToolHome, since: number): Promise<Used[]> {
  const folder = path.join(dataFolder(where), "opencode");
  const files = where.env.OPENCODE_DB
    ? [path.resolve(folder, where.env.OPENCODE_DB)]
    : (await readdir(folder).catch(() => [] as string[]))
        .filter((name) => /^opencode.*\.db$/.test(name))
        // The main database first; a session copied to another counts once.
        .sort((a, b) => a.length - b.length || a.localeCompare(b))
        .map((name) => path.join(folder, name));
  const sessions = new Map<string, Used>();
  for (const file of files) {
    if (!(await stat(file).catch(() => null))?.isFile()) continue;
    for (const [id, used] of openCodeSessions(file, since))
      if (!sessions.has(id)) sessions.set(id, used);
  }
  return [...sessions.values()];
}

/** Muse writes one file for each session, in a folder for its day. */
async function muse(where: ToolHome, since: number): Promise<Used[]> {
  const root = path.join(dataFolder(where), "muse", "sessions"),
    used: Used[] = [];
  const list = async (...names: string[]) =>
    (await readdir(path.join(root, ...names)).catch(() => [])).sort();
  for (const year of await list())
    for (const month of await list(year))
      for (const day of await list(year, month)) {
        const folder = path.join(root, year, month, day);
        for (const session of await list(year, month, day)) {
          const files = [
            path.join(folder, session, "session.jsonl"),
            ...(await list(year, month, day, session, "subagent")).map(
              (child) =>
                path.join(folder, session, "subagent", child, "session.jsonl"),
            ),
          ];
          const total: Used = { input: 0, output: 0, cost: null },
            counted = new Set<string>();
          let any = false;
          for (const file of files) {
            const about = await stat(file).catch(() => null);
            if (!about?.isFile() || about.mtimeMs < since) continue;
            const seen = new Map<string, number>();
            const lines = createInterface({
              input: createReadStream(file, "utf8"),
              crlfDelay: Infinity,
            });
            for await (const line of lines) {
              if (!line.includes('"model_completed"')) continue;
              let entry: any;
              try {
                entry = JSON.parse(line);
              } catch {
                continue;
              }
              const event = entry?.payload?.event,
                usage = event?.usage ?? {};
              if (
                entry?.payload_type !== "runtime.session" ||
                event?.kind !== "model_completed" ||
                // Microseconds.
                amount(entry.recorded_at) / 1000 < since
              )
                continue;
              // A helper's file repeats what its parent's file has.
              const key = [
                  entry.recorded_at,
                  usage.input_tokens,
                  usage.output_tokens,
                ].join(":"),
                turn = (seen.get(key) ?? 0) + 1;
              seen.set(key, turn);
              if (counted.has(`${key}#${turn}`)) continue;
              counted.add(`${key}#${turn}`);
              any = true;
              total.input += amount(usage.input_tokens);
              total.output += amount(usage.output_tokens);
            }
          }
          if (any) used.push(total);
        }
      }
  return used;
}

/** Totals for the last 30 days, for each tool that recorded any. */
export async function readToolUsage(
  where: ToolHome,
  now = Date.now(),
): Promise<AgentToolUsage[]> {
  const since = now - toolUsageDays * 86_400_000;
  const readers: Array<[string, string, Promise<Used[]>]> = [
    ["opencode", "OpenCode", openCode(where, since)],
    ["muse", "Muse", muse(where, since)],
  ];
  return (
    await Promise.all(
      readers.map(async ([catalogId, name, reading]) => {
        const base = { catalogId, name, sessions: 0, input: 0, output: 0 };
        try {
          const sessions = await reading;
          return {
            ...base,
            sessions: sessions.length,
            input: sessions.reduce((sum, each) => sum + each.input, 0),
            output: sessions.reduce((sum, each) => sum + each.output, 0),
            cost: sessions.some((each) => each.cost !== null)
              ? sessions.reduce((sum, each) => sum + (each.cost ?? 0), 0)
              : null,
            problem: null,
          };
        } catch (error) {
          return {
            ...base,
            cost: null,
            problem: error instanceof Error ? error.message : String(error),
          };
        }
      }),
    )
  ).filter((each) => each.sessions || each.problem);
}
