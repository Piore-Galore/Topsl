/** The longest web address Topsl will offer to open. */
export const maxExternalUrlLength = 2048;

export type ExternalLink =
  | {
      ok: true;
      /** The normalized address handed to the system browser. */
      url: string;
      /** The same address as the owner sees it: an international host is in its encoded (punycode) form. */
      display: string;
      host: string;
      /** Whether the host has an encoded international label, which can imitate another name. */
      punycode: boolean;
    }
  | { ok: false; reason: string };

// C0 and C1 controls, and the invisible or direction-changing characters that
// can make an address read as a different one.
const hidden =
  /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/;

/**
 * Checks text from a terminal or a message before Topsl offers to open it.
 * Only a plain http or https address passes; the owner still confirms it.
 */
export function externalLink(raw: unknown): ExternalLink {
  const refuse = (reason: string): ExternalLink => ({ ok: false, reason });
  if (typeof raw !== "string" || !raw) return refuse("There is no address.");
  if (raw.length > maxExternalUrlLength)
    return refuse("The address is too long to open.");
  if (hidden.test(raw))
    return refuse("The address contains hidden or control characters.");
  if (/\s/.test(raw)) return refuse("The address contains a space.");
  if (!/^https?:\/\//i.test(raw))
    return refuse("Only http and https addresses can be opened.");
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return refuse("The address is not valid.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:")
    return refuse("Only http and https addresses can be opened.");
  // `user@host` and `user:secret@host` can hide the real host or carry a secret.
  if (
    parsed.username ||
    parsed.password ||
    /^[^/?#]*@/.test(raw.slice(raw.indexOf("//") + 2))
  )
    return refuse("The address contains a user name or password.");
  if (!parsed.hostname) return refuse("The address has no host.");
  // The URL parser has already encoded an international host and any
  // non-ASCII path text, so the text shown is exactly what would open.
  const url = parsed.href;
  if (url.length > maxExternalUrlLength)
    return refuse("The address is too long to open.");
  return {
    ok: true,
    url,
    display: url,
    host: parsed.host,
    punycode: parsed.hostname
      .split(".")
      .some((label) => label.startsWith("xn--")),
  };
}

/** The native confirmation's wording for an accepted address. */
export function externalLinkConfirmation(
  link: Extract<ExternalLink, { ok: true }>,
): { title: string; detail: string; affirmative: string } {
  return {
    title: "Open this address in your browser?",
    detail:
      `${link.display}\n\nHost: ${link.host}` +
      (link.punycode
        ? "\n\nThis host uses an international name, shown here in its encoded form. Check it is the site you expect."
        : "") +
      (link.url.startsWith("http:")
        ? "\n\nThis address is not encrypted (http)."
        : ""),
    affirmative: "Open in browser",
  };
}
