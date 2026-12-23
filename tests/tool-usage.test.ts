import Database from "better-sqlite3-multiple-ciphers";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { readToolUsage } from "../packages/applications/tool-usage";

const folders: string[] = [];
afterEach(async () => {
  for (const folder of folders.splice(0))
    await rm(folder, { recursive: true, force: true });
});
const now = Date.parse("2026-12-22T12:00:00Z"),
  day = 86_400_000;
async function home() {
  const folder = await mkdtemp(path.join(os.tmpdir(), "topsl-test-usage-"));
  folders.push(folder);
  await mkdir(path.join(folder, ".local/share/opencode"), { recursive: true });
  return folder;
}
const database = (folder: string, name: string, sql: string) => {
  const file = new Database(path.join(folder, ".local/share/opencode", name));
  file.exec(sql);
  file.close();
};

test("OpenCode's sessions of the last 30 days count once, cached input included", async () => {
  const folder = await home();
  const table = `CREATE TABLE session (id TEXT, cost REAL, tokens_input INTEGER, tokens_output INTEGER,
    tokens_reasoning INTEGER, tokens_cache_read INTEGER, tokens_cache_write INTEGER, time_updated INTEGER);`;
  database(
    folder,
    "opencode.db",
    `${table}
    INSERT INTO session VALUES ('a', 0.5, 100, 10, 5, 1000, 50, ${now - day});
    INSERT INTO session VALUES ('b', 0.25, 1, 1, 0, 0, 0, ${(now - 2 * day) / 1000});
    INSERT INTO session VALUES ('old', 9, 9, 9, 9, 9, 9, ${now - 31 * day});`,
  );
  database(
    folder,
    "opencode-next.db",
    `${table}
    INSERT INTO session VALUES ('a', 7, 7, 7, 7, 7, 7, ${now});
    INSERT INTO session VALUES ('c', 0, 3, 4, NULL, NULL, NULL, ${now});`,
  );
  expect(await readToolUsage({ home: folder, env: {} }, now)).toEqual([
    {
      catalogId: "opencode",
      name: "OpenCode",
      sessions: 3,
      input: 1154,
      output: 20,
      cost: 0.75,
      problem: null,
    },
  ]);
});
test("an older OpenCode database is added up from its messages", async () => {
  const folder = await home();
  const message = (id: string, at: number, tokens: unknown) =>
    `INSERT INTO message VALUES ('${id}', '${JSON.stringify({ role: "assistant", cost: 0.1, tokens, time: { created: at } })}');`;
  database(
    folder,
    "opencode.db",
    `CREATE TABLE session (id TEXT, title TEXT);
    CREATE TABLE message (session_id TEXT, data TEXT);
    ${message("a", now, { input: 5, output: 6, reasoning: 1, cache: { read: 4, write: 0 } })}
    ${message("a", now, { input: 1, output: 1 })}
    ${message("b", now - 40 * day, { input: 99, output: 99 })}
    INSERT INTO message VALUES ('a', 'not json');`,
  );
  const [found] = await readToolUsage({ home: folder, env: {} }, now);
  expect(found).toMatchObject({ sessions: 1, input: 10, output: 8 });
  expect(found.cost).toBeCloseTo(0.2);
});
test("Muse's session files are read line by line, without what a helper repeats", async () => {
  const folder = await home(),
    session = path.join(folder, "data/muse/sessions/2026/12/21/s1");
  await mkdir(path.join(session, "subagent/c1"), { recursive: true });
  const line = (at: number, input: number, output: number) =>
    JSON.stringify({
      recorded_at: at * 1000,
      payload_type: "runtime.session",
      payload: {
        event: {
          kind: "model_completed",
          usage: { input_tokens: input, output_tokens: output },
        },
      },
    });
  await writeFile(
    path.join(session, "session.jsonl"),
    [
      line(now, 10, 1),
      line(now, 10, 1),
      "{ model_completed",
      line(now - 60 * day, 5, 5),
    ].join("\n"),
  );
  await writeFile(
    path.join(session, "subagent/c1/session.jsonl"),
    [line(now, 10, 1), line(now - 5, 2, 2)].join("\n"),
  );
  expect(
    await readToolUsage(
      { home: folder, env: { XDG_DATA_HOME: path.join(folder, "data") } },
      now,
    ),
  ).toEqual([
    {
      catalogId: "muse",
      name: "Muse",
      sessions: 1,
      input: 22,
      output: 4,
      cost: null,
      problem: null,
    },
  ]);
});
test("nothing recorded lists nothing, and a damaged record says so", async () => {
  const folder = await home();
  expect(await readToolUsage({ home: folder, env: {} }, now)).toEqual([]);
  await writeFile(
    path.join(folder, ".local/share/opencode/opencode.db"),
    "not a database, but long enough to be looked at as one".repeat(20),
  );
  const [found] = await readToolUsage({ home: folder, env: {} }, now);
  expect(found).toMatchObject({ sessions: 0, cost: null });
  expect(found.problem).toBeTruthy();
});
