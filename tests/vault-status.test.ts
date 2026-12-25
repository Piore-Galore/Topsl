import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const keyStore = vi.hoisted(() => ({
  available: true,
  backend: "keychain",
  throws: false,
}));
vi.mock("electron", () => ({
  safeStorage: {
    isEncryptionAvailable: () => {
      if (keyStore.throws) throw new Error("no credential service");
      return keyStore.available;
    },
    getSelectedStorageBackend: () => keyStore.backend,
    encryptString: (plain: string) => Buffer.from(plain, "utf8"),
    decryptString: (bytes: Buffer) => bytes.toString("utf8"),
  },
}));

import { openVault, unlockRefusal, vaultStatus } from "../apps/desktop/vault";
import {
  createPassphraseProblem,
  lockMode,
  retryExplanation,
} from "../packages/domain/vault-lock";
import { commandSchema } from "../packages/domain/commands";
import { LockScreen } from "../apps/desktop/renderer/components/lock-screen";

let directory = "";
beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "topsl-vault-status-"));
  Object.assign(keyStore, {
    available: true,
    backend: "keychain",
    throws: false,
  });
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});
const passphrase = "a long enough passphrase";

describe("vault status", () => {
  test("no vault: reports absence and creates nothing", async () => {
    expect(await vaultStatus(directory)).toEqual({
      exists: false,
      method: null,
      osStoreAvailable: true,
    });
    expect(await readdir(directory)).toEqual([]);
    const missing = path.join(directory, "not-created");
    expect((await vaultStatus(missing)).exists).toBe(false);
    expect(await readdir(directory)).toEqual([]);
  });

  test("reports how an existing vault unlocks, without changing the file", async () => {
    await openVault(directory, passphrase);
    const before = await readdir(directory);
    expect(await vaultStatus(directory)).toMatchObject({
      exists: true,
      method: "passphrase",
    });
    expect(await readdir(directory)).toEqual(before);
    const other = await mkdtemp(path.join(tmpdir(), "topsl-vault-status-os-"));
    try {
      await openVault(other);
      expect(await vaultStatus(other)).toMatchObject({
        exists: true,
        method: "os",
      });
    } finally {
      await rm(other, { recursive: true, force: true });
    }
  });

  test("a file Topsl cannot name still exists, with no method", async () => {
    for (const text of ["not json", "null", '{"method":"future"}']) {
      await writeFile(path.join(directory, "vault.json"), text);
      expect(await vaultStatus(directory)).toMatchObject({
        exists: true,
        method: null,
      });
    }
  });

  test("an unreadable location counts as existing, so nothing is created over it", async () => {
    // vault.json as a directory: reading it fails with something other than ENOENT.
    const blocked = path.join(directory, "vault.json");
    await (await import("node:fs/promises")).mkdir(blocked);
    expect(await vaultStatus(directory)).toMatchObject({
      exists: true,
      method: null,
    });
  });

  test("never throws when the OS store itself fails, and a plain-text Linux store is not secure", async () => {
    keyStore.throws = true;
    expect((await vaultStatus(directory)).osStoreAvailable).toBe(false);
    keyStore.throws = false;
    keyStore.available = false;
    expect((await vaultStatus(directory)).osStoreAvailable).toBe(false);
  });
});

describe("unlock requests", () => {
  const none = {
    exists: false,
    method: null,
    osStoreAvailable: false,
  } as const;
  const stored = {
    exists: true,
    method: "passphrase",
    osStoreAvailable: false,
  } as const;

  test("a passphrase typed to unlock never creates a vault", () => {
    expect(unlockRefusal(none, { passphrase })).toContain("no vault to unlock");
    expect(unlockRefusal(none, { passphrase, create: true })).toBeNull();
  });

  test("creating is refused when a vault exists, whatever its format", async () => {
    expect(unlockRefusal(stored, { passphrase, create: true })).toContain(
      "already exists",
    );
    expect(
      unlockRefusal(
        { exists: true, method: null, osStoreAvailable: true },
        { passphrase, create: true },
      ),
    ).toContain("already exists");
    // And the vault code itself keeps the existing file.
    await openVault(directory, passphrase);
    const key = await openVault(directory, passphrase);
    await expect(openVault(directory, "another passphrase!")).rejects.toThrow(
      "incorrect",
    );
    expect(await openVault(directory, passphrase)).toBe(key);
  });

  test("creating needs a passphrase; unlocking and retrying pass through", () => {
    expect(unlockRefusal(none, { create: true })).toContain("at least 12");
    expect(unlockRefusal(stored, { passphrase })).toBeNull();
    expect(unlockRefusal(stored, {})).toBeNull();
    expect(unlockRefusal({ ...none, osStoreAvailable: true }, {})).toBeNull();
  });

  test("the unlock command allows no passphrase, and still refuses a short one", () => {
    expect(commandSchema.safeParse({ type: "unlock" }).success).toBe(true);
    expect(
      commandSchema.safeParse({ type: "unlock", passphrase, create: true })
        .success,
    ).toBe(true);
    expect(
      commandSchema.safeParse({ type: "unlock", passphrase: "short" }).success,
    ).toBe(false);
  });
});

describe("lock screen", () => {
  const render = (vault: any, lockReason = "Reason from the desktop.") =>
    renderToStaticMarkup(
      createElement(LockScreen, {
        state: { lockReason, vault },
        unlock: async () => undefined,
        footer: null,
      }),
    );
  const fields = (html: string) => html.match(/type="password"/g)?.length ?? 0;

  test("modes follow the vault", () => {
    expect(lockMode(undefined)).toBe("checking");
    expect(
      lockMode({ exists: false, method: null, osStoreAvailable: false }),
    ).toBe("create");
    expect(
      lockMode({ exists: false, method: null, osStoreAvailable: true }),
    ).toBe("retry");
    expect(
      lockMode({ exists: true, method: "passphrase", osStoreAvailable: true }),
    ).toBe("unlock");
    expect(
      lockMode({ exists: true, method: "os", osStoreAvailable: false }),
    ).toBe("retry");
    expect(
      lockMode({ exists: true, method: null, osStoreAvailable: false }),
    ).toBe("retry");
  });

  test("no vault and no OS store: two fields, a warning and Create vault", () => {
    const html = render({
      exists: false,
      method: null,
      osStoreAvailable: false,
    });
    expect(fields(html)).toBe(2);
    expect(html).toContain("Create vault");
    expect(html).toContain("Repeat the passphrase");
    expect(html).toContain("cannot recover a forgotten passphrase");
    expect(html).not.toContain("Unlock / create vault");
  });

  test("a passphrase vault: one field and Unlock", () => {
    const html = render({
      exists: true,
      method: "passphrase",
      osStoreAvailable: false,
    });
    expect(fields(html)).toBe(1);
    expect(html).toContain(">Unlock</button>");
    expect(html).not.toContain("Create vault");
  });

  test("an OS-store vault: Try again, no passphrase field, and the reason", () => {
    const html = render({
      exists: true,
      method: "os",
      osStoreAvailable: false,
    });
    expect(fields(html)).toBe(0);
    expect(html).toContain("Try again");
    expect(html).toContain("Reason from the desktop.");
    expect(html).toContain("not available now");
    expect(html).not.toContain("required");
  });

  test("before the desktop reports the vault there is nothing to submit", () => {
    const html = render(undefined, "Unlocking the local vault…");
    expect(html).toContain("Unlocking the local vault…");
    expect(html).not.toContain("<form");
  });

  test("an unknown file is left alone and said so", () => {
    expect(
      retryExplanation({ exists: true, method: null, osStoreAvailable: true }),
    ).toContain("leaves it untouched");
  });

  test("creating needs twelve characters typed the same twice", () => {
    expect(createPassphraseProblem("short", "short")).toContain("12");
    expect(createPassphraseProblem(passphrase, passphrase + "x")).toContain(
      "do not match",
    );
    expect(createPassphraseProblem(passphrase, passphrase)).toBeNull();
  });
});
