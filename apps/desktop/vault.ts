import { safeStorage } from "electron";
import {
  randomBytes,
  scryptSync,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import { readFile, writeFile, mkdir, rename, access } from "node:fs/promises";
import path from "node:path";
import type { VaultStatus } from "../../packages/domain/types";
interface VaultFile {
  method: "os" | "passphrase";
  data: string;
  salt?: string;
  iv?: string;
  tag?: string;
}
function secureOSStore(): boolean {
  return (
    safeStorage.isEncryptionAvailable() &&
    (process.platform !== "linux" ||
      safeStorage.getSelectedStorageBackend() !== "basic_text")
  );
}
/**
 * What the lock screen needs to know before anything is opened. It only
 * reads: no directory, file or key is created, and any failure reads as the
 * most cautious answer (a vault that exists in a format Topsl cannot name).
 */
export async function vaultStatus(directory: string): Promise<VaultStatus> {
  let osStoreAvailable = false;
  try {
    osStoreAvailable = secureOSStore();
  } catch {
    /* Reported as unavailable. */
  }
  try {
    const text = await readFile(path.join(directory, "vault.json"), "utf8");
    let method: VaultStatus["method"] = null;
    try {
      const value = JSON.parse(text);
      if (value?.method === "os" || value?.method === "passphrase")
        method = value.method;
    } catch {
      /* Present but unreadable: it exists, in no format Topsl names. */
    }
    return { exists: true, method, osStoreAvailable };
  } catch (e: any) {
    return { exists: e?.code !== "ENOENT", method: null, osStoreAvailable };
  }
}
/**
 * Why an unlock request must not reach `openVault`, or null. A passphrase
 * creates a vault only from "Create vault", so a passphrase typed to unlock
 * can never become the key of a new vault, and "Create vault" never applies
 * to a vault that exists.
 */
export function unlockRefusal(
  status: VaultStatus,
  request: { passphrase?: string; create?: boolean },
): string | null {
  if (request.create && status.exists)
    return "A vault already exists on this computer. Unlock it instead; Topsl does not replace it.";
  if (request.create && !request.passphrase)
    return "Enter a passphrase of at least 12 characters to create the vault.";
  if (request.passphrase && !request.create && !status.exists)
    return "There is no vault to unlock yet. Create one first.";
  return null;
}
export async function openVault(
  directory: string,
  passphrase?: string,
): Promise<string> {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const file = path.join(directory, "vault.json");
  let existing: VaultFile | undefined;
  // Any parseable content counts as present, including `null`, `false` and
  // `0`, so a malformed envelope is refused rather than replaced.
  let present = false;
  try {
    existing = JSON.parse(await readFile(file, "utf8"));
    present = true;
  } catch (e: any) {
    if (e.code !== "ENOENT") throw e;
  }
  const secureOS = secureOSStore();
  if (existing?.method === "os") {
    if (!secureOS)
      throw new Error(
        "The OS credential store is unavailable. Unlock it and reopen Topsl.",
      );
    return safeStorage.decryptString(Buffer.from(existing.data, "base64"));
  }
  if (existing?.method === "passphrase") {
    if (!passphrase)
      throw new Error("Enter your vault passphrase to unlock local history.");
    const key = scryptSync(passphrase, Buffer.from(existing.salt!, "hex"), 32);
    const cipher = createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(existing.iv!, "hex"),
    );
    cipher.setAuthTag(Buffer.from(existing.tag!, "hex"));
    try {
      return Buffer.concat([
        cipher.update(Buffer.from(existing.data, "base64")),
        cipher.final(),
      ]).toString("utf8");
    } catch {
      throw new Error("Vault passphrase is incorrect.");
    }
  }
  if (present)
    throw new Error(
      "Unknown vault format. Preserve the vault file and restore a compatible Topsl version.",
    );
  let databaseExists = false;
  try {
    await access(path.join(directory, "history.sqlite"));
    databaseExists = true;
  } catch {
    /* New vault. */
  }
  if (databaseExists)
    throw new Error(
      "The history database exists but its vault key is missing. Restore the original vault file; a new key cannot unlock it.",
    );
  const databaseKey = randomBytes(32).toString("hex");
  let value: VaultFile;
  if (passphrase) {
    if (passphrase.length < 12)
      throw new Error("Use at least 12 characters for the vault passphrase.");
    const salt = randomBytes(32),
      iv = randomBytes(12),
      key = scryptSync(passphrase, salt, 32);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    const data = Buffer.concat([
      cipher.update(databaseKey, "utf8"),
      cipher.final(),
    ]);
    value = {
      method: "passphrase",
      salt: salt.toString("hex"),
      iv: iv.toString("hex"),
      tag: cipher.getAuthTag().toString("hex"),
      data: data.toString("base64"),
    };
  } else {
    if (!secureOS)
      throw new Error(
        "No secure OS credential store is available. Create a passphrase vault to continue.",
      );
    value = {
      method: "os",
      data: safeStorage.encryptString(databaseKey).toString("base64"),
    };
  }
  const temporary = file + "." + randomBytes(8).toString("hex") + ".tmp";
  await writeFile(temporary, JSON.stringify(value), {
    mode: 0o600,
    flag: "wx",
  });
  await rename(temporary, file);
  return databaseKey;
}
