import { describe, expect, test } from "vitest";
import { coalesce } from "../apps/desktop/renderer/state/coalesce";

/** A run whose calls finish only when the test says so. */
function controlled() {
  const calls: Array<{ resolve: () => void; reject: (e: Error) => void }> = [];
  const run = () =>
    new Promise<void>((resolve, reject) => calls.push({ resolve, reject }));
  return { calls, run };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("coalesce", () => {
  test("a call made during a run is answered by one more run", async () => {
    const { calls, run } = controlled();
    const refresh = coalesce(run);
    const first = refresh();
    // A task starts and finishes while the first slow read is still running.
    const during = [refresh(), refresh(), refresh()];
    expect(calls).toHaveLength(1);
    let answered = false;
    void Promise.all(during).then(() => (answered = true));
    calls[0].resolve();
    await settle();
    expect(calls).toHaveLength(2);
    expect(answered).toBe(false);
    calls[1].resolve();
    await Promise.all([first, ...during]);
    expect(calls).toHaveLength(2);
  });

  test("nothing runs twice without a new call, and a later call runs", async () => {
    const { calls, run } = controlled();
    const refresh = coalesce(run);
    const first = refresh();
    calls[0].resolve();
    await first;
    await settle();
    expect(calls).toHaveLength(1);
    void refresh();
    expect(calls).toHaveLength(2);
  });

  test("a failed run is replaced by the one asked for meanwhile", async () => {
    const { calls, run } = controlled();
    const refresh = coalesce(run);
    const first = refresh();
    void refresh();
    calls[0].reject(new Error("service restarted"));
    await settle();
    expect(calls).toHaveLength(2);
    calls[1].resolve();
    await expect(first).resolves.toBeUndefined();
  });

  test("a failure nobody replaced reaches the caller, and the next call runs", async () => {
    const { calls, run } = controlled();
    const refresh = coalesce(run);
    const first = refresh();
    calls[0].reject(new Error("no answer"));
    await expect(first).rejects.toThrow("no answer");
    void refresh();
    expect(calls).toHaveLength(2);
  });
});
