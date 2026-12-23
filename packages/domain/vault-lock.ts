import type { VaultStatus } from "./types";

/**
 * What the lock screen offers. `create`: no vault and no secure OS store, so
 * the owner sets a passphrase. `unlock`: a passphrase vault. `retry`: nothing
 * to type, because the OS store holds the key or Topsl cannot name the file.
 * `checking`: the desktop has not reported the vault yet.
 */
export type LockMode = "checking" | "create" | "unlock" | "retry";

export function lockMode(vault: VaultStatus | undefined): LockMode {
  if (!vault) return "checking";
  if (vault.exists && vault.method === "passphrase") return "unlock";
  if (!vault.exists && !vault.osStoreAvailable) return "create";
  return "retry";
}

/** Why "Try again" has no passphrase field. */
export function retryExplanation(vault: VaultStatus): string {
  if (vault.exists && vault.method === "os")
    return vault.osStoreAvailable
      ? "Your computer's credential store unlocks this vault, so there is no passphrase to enter."
      : "Your computer's credential store unlocks this vault, and it is not available now. Unlock or sign in to it, then try again.";
  if (vault.exists)
    return "Topsl does not recognise the vault file on this computer and leaves it untouched. Keep the file and use a compatible version of Topsl.";
  return "Topsl keeps the vault key in your computer's credential store, so there is no passphrase to enter.";
}

export const minimumPassphraseLength = 12;

/** What stops "Create vault", or null. Never says anything about the text typed. */
export function createPassphraseProblem(
  passphrase: string,
  repeated: string,
): string | null {
  if (passphrase.length < minimumPassphraseLength)
    return `Use at least ${minimumPassphraseLength} characters.`;
  if (passphrase !== repeated) return "The two passphrases do not match.";
  return null;
}
