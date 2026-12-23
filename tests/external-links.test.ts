import { expect, test } from "vitest";
import {
  externalLink,
  externalLinkConfirmation,
  maxExternalUrlLength,
} from "../packages/domain/external-links";
import { commandSchema } from "../packages/domain/commands";

const refused = (value: unknown) => {
  const link = externalLink(value);
  expect(link.ok, String(value)).toBe(false);
  return link.ok ? "" : link.reason;
};

test("plain http and https addresses pass and are normalized", () => {
  expect(externalLink("https://example.com/a?b=1#c")).toEqual({
    ok: true,
    url: "https://example.com/a?b=1#c",
    display: "https://example.com/a?b=1#c",
    host: "example.com",
    punycode: false,
  });
  const plain = externalLink("HTTP://Example.com:8080");
  expect(plain).toMatchObject({
    ok: true,
    url: "http://example.com:8080/",
    host: "example.com:8080",
  });
});

test("other schemes never pass", () => {
  for (const address of [
    "file:///etc/passwd",
    "javascript:alert(1)",
    "data:text/html,<p>x",
    "ftp://example.com/",
    "vscode://open?x",
    "mailto:a@example.com",
    "//example.com/",
    "example.com",
    "https:example.com",
    "",
    null,
    42,
  ])
    expect(refused(address)).not.toBe("");
});

test("credentials in the address are refused", () => {
  expect(refused("https://user:secret@example.com/")).toMatch(/user name/);
  expect(refused("https://example.com@evil.test/")).toMatch(/user name/);
  expect(refused("https://@example.com/")).toMatch(/user name/);
  // An @ after the host is ordinary path or query text.
  expect(externalLink("https://example.com/@team?to=a@b.test").ok).toBe(true);
});

test("control, hidden and space characters are refused", () => {
  for (const address of [
    "https://example.com/\u0000",
    "https://example.com/\n",
    "https://example.com/\u001b[31m",
    "https://example.com/\u202Egpj.exe",
    "https://exa\u200bmple.com/",
    "https://example.com/a b",
    " https://example.com/",
    "https://example.com/\u0085",
  ])
    refused(address);
});

test("an over-long address is refused", () => {
  const base = "https://example.com/";
  expect(
    externalLink(base + "a".repeat(maxExternalUrlLength - base.length)).ok,
  ).toBe(true);
  expect(
    refused(base + "a".repeat(maxExternalUrlLength - base.length + 1)),
  ).toMatch(/too long/);
  // Encoding can lengthen an address past the limit.
  expect(refused(base + "é".repeat(800))).toMatch(/too long/);
});

test("an international host is shown and opened in its punycode form", () => {
  const link = externalLink("https://аpple.com/login");
  expect(link).toMatchObject({
    ok: true,
    url: "https://xn--pple-43d.com/login",
    display: "https://xn--pple-43d.com/login",
    punycode: true,
  });
  if (!link.ok) return;
  const text = externalLinkConfirmation(link);
  expect(text.detail).toContain("https://xn--pple-43d.com/login");
  expect(text.detail).toContain("encoded form");
  expect(text.detail).not.toContain("аpple");
});

test("the confirmation shows the full address and flags plain http", () => {
  const link = externalLink("http://example.com/a/very/long/path?with=query");
  if (!link.ok) throw new Error("expected the address to pass");
  const text = externalLinkConfirmation(link);
  expect(text.detail).toContain(
    "http://example.com/a/very/long/path?with=query",
  );
  expect(text.detail).toContain("not encrypted");
  expect(text.affirmative).toBe("Open in browser");
});

test("the commands are part of the schema with bounded input", () => {
  expect(
    commandSchema.safeParse({ type: "open-external", url: "https://a.test/" })
      .success,
  ).toBe(true);
  expect(
    commandSchema.safeParse({ type: "open-external", url: "a".repeat(2049) })
      .success,
  ).toBe(false);
  expect(commandSchema.safeParse({ type: "open-external" }).success).toBe(
    false,
  );
  expect(commandSchema.safeParse({ type: "diagnostics-reveal" }).success).toBe(
    true,
  );
  expect(
    commandSchema.safeParse({ type: "diagnostics-export", step: "save" })
      .success,
  ).toBe(true);
  expect(
    commandSchema.safeParse({ type: "diagnostics-export", step: "write" })
      .success,
  ).toBe(false);
});
