import { createHash, randomBytes } from "node:crypto";
import {
  chmod,
  mkdir,
  readFile,
  realpath,
  rename,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import {
  applyEdits,
  findNodeAtLocation,
  modify,
  parse,
  parseTree,
  type JSONPath,
  type ParseError,
} from "jsonc-parser";

/**
 * Careful changes to other agent tools' own settings files. A file is changed
 * in place of a whole rewrite, so the owner's comments and layout stay. One
 * that cannot be read as expected is left alone. The files and their shapes
 * were taken from Orca on 22 December 2026 (MIT, see THIRD_PARTY_NOTICES.md).
 */
const queues = new Map<string, Promise<unknown>>();
const read = async (file: string): Promise<string | null> => {
  try {
    return await readFile(file, "utf8");
  } catch (error: any) {
    // Only a missing file is an empty one.
    if (error.code === "ENOENT") return null;
    throw error;
  }
};
/**
 * Changes one file, and replaces it in one step. `change` gets the text, or
 * null for no file, and returns the new text, or null to leave it. Returns
 * whether anything was written.
 */
export function editToolFile(
  file: string,
  change: (text: string | null) => string | null,
  mode = 0o600,
): Promise<boolean> {
  const next = (queues.get(file) ?? Promise.resolve())
    .catch(() => {})
    .then(async () => {
      // A file kept elsewhere through a link stays a link.
      const target = await realpath(file).catch(() => file);
      for (let attempt = 0; attempt < 3; attempt++) {
        const before = await read(target),
          after = change(before);
        if (after === null || after === before) return false;
        await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
        const temporary = `${target}.topsl-${randomBytes(6).toString("hex")}`;
        try {
          const permissions =
            before === null ? mode : (await stat(target)).mode & 0o777;
          await writeFile(temporary, after, { mode: permissions, flag: "wx" });
          await chmod(temporary, permissions);
          // The tool may have written it meanwhile; its version comes first.
          if ((await read(target)) !== before) {
            await unlink(temporary);
            continue;
          }
          await rename(temporary, target);
          return true;
        } catch (error) {
          await unlink(temporary).catch(() => {});
          throw error;
        }
      }
      throw new Error(`${file} kept changing while Topsl edited it.`);
    });
  queues.set(file, next);
  void next
    .catch(() => {})
    .then(() => {
      if (queues.get(file) === next) queues.delete(file);
    });
  return next;
}

/** A settings file's content; throws for one that is not a JSON object. */
export function readJson(text: string | null): Record<string, any> {
  if (text === null || !text.trim()) return {};
  const errors: ParseError[] = [];
  const value = parse(text, errors, { allowTrailingComma: true });
  if (
    errors.length ||
    !value ||
    typeof value !== "object" ||
    Array.isArray(value)
  )
    throw new Error("The file is not a JSON object that Topsl can read.");
  return value;
}
/**
 * Adds to a list or takes an entry out without touching the entries and
 * comments around it, which the library would reformat or remove.
 */
function editList(
  text: string,
  at: JSONPath,
  value: unknown,
  indent: string,
): string | null {
  const root = parseTree(text, [], { allowTrailingComma: true });
  const items = root && findNodeAtLocation(root, at.slice(0, -1))?.children,
    index = at.at(-1);
  if (!items?.length || typeof index !== "number") return null;
  const end = (item: (typeof items)[number]) => item.offset + item.length;
  if (value !== undefined) {
    const last = items.at(-1)!;
    const line = text.slice(
      text.lastIndexOf("\n", last.offset) + 1,
      last.offset,
    );
    const ending = text.includes("\r\n") ? "\r\n" : "\n";
    const added = /^[ \t]*$/.test(line)
      ? `,${ending}${line}${JSON.stringify(value, null, indent).replaceAll("\n", ending + line)}`
      : `, ${JSON.stringify(value)}`;
    return text.slice(0, end(last)) + added + text.slice(end(last));
  }
  const item = items[index];
  if (!item) return text;
  const from = index ? end(items[index - 1]) : item.offset;
  const comma = /^\s*,/.exec(text.slice(end(item)))?.[0].length ?? 0;
  const to = index ? end(item) : (items[1]?.offset ?? end(item) + comma);
  return text.slice(0, from) + text.slice(to);
}
/** Sets one value, or removes it when undefined, and keeps the rest as it is. */
export function setJson(
  text: string | null,
  at: JSONPath,
  value: unknown,
  insert = false,
): string {
  const source = text?.trim() ? text : "{}\n";
  const indent = /\n([ \t]+)"/.exec(source)?.[1] ?? "  ";
  const list =
    insert || value === undefined ? editList(source, at, value, indent) : null;
  if (list !== null) return list;
  return applyEdits(
    source,
    modify(source, at, value, {
      isArrayInsertion: insert,
      formattingOptions: {
        insertSpaces: indent[0] !== "\t",
        tabSize: indent[0] === "\t" ? 1 : indent.length,
        eol: source.includes("\r\n") ? "\r\n" : "\n",
      },
    }),
  );
}

/** Where a tool keeps its settings, with the variables that move it. */
export interface ToolHome {
  home: string;
  env: Record<string, string | undefined>;
  /** The system the tools run on; this one unless a test says otherwise. */
  platform?: NodeJS.Platform;
}
export const onWindows = ({ platform = process.platform }: ToolHome) =>
  platform === "win32";
const moved = (value: string | undefined, home: string): string | null => {
  const folder = value?.trim().replace(/^~(?=[\\/]|$)/, home);
  return folder && path.isAbsolute(folder) ? folder : null;
};
export function toolFolder(id: string, where: ToolHome): string {
  const { home, env } = where,
    windows = onWindows(where);
  const under = (variable: string, name: string) => {
    const folder = moved(env[variable], home);
    return folder && path.join(folder, name);
  };
  switch (id) {
    case "qoder":
      return (
        moved(env.QODER_CONFIG_DIR, home) ??
        under("QODER_CLI_HOME", ".qoder") ??
        path.join(home, ".qoder")
      );
    case "qoder-cn":
      return (
        moved(env.QODERCN_CONFIG_DIR, home) ??
        under("QODERCN_CLI_HOME", ".qoder-cn") ??
        path.join(home, ".qoder-cn")
      );
    case "qwen-code":
      return (
        moved(env.QWEN_CONFIG_DIR, home) ??
        under("QWEN_CLI_HOME", ".qwen") ??
        moved(env.QWEN_HOME, home) ??
        path.join(home, ".qwen")
      );
    case "kimi":
      return moved(env.KIMI_CODE_HOME, home) ?? path.join(home, ".kimi-code");
    case "copilot":
      return moved(env.COPILOT_HOME, home) ?? path.join(home, ".copilot");
    case "antigravity":
      return path.join(home, ".gemini", "antigravity-cli");
    case "droid":
      return (
        under("FACTORY_HOME_OVERRIDE", ".factory") ??
        path.join(home, ".factory")
      );
    case "grok":
      return moved(env.GROK_HOME, home) ?? path.join(home, ".grok");
    case "jcode":
      return moved(env.JCODE_HOME, home) ?? path.join(home, ".jcode");
    case "kiro":
      return moved(env.KIRO_HOME, home) ?? path.join(home, ".kiro");
    case "dsh":
      return moved(env.DSH_HOME, home) ?? path.join(home, ".dsh");
    case "hermes":
      return (
        moved(env.HERMES_HOME, home) ??
        (windows
          ? path.join(
              env.LOCALAPPDATA ?? path.join(home, "AppData", "Local"),
              "hermes",
            )
          : path.join(home, ".hermes"))
      );
    case "pi":
      return (
        moved(env.PI_CODING_AGENT_DIR, home) ?? path.join(home, ".pi/agent")
      );
    case "omp":
      return (
        moved(env.PI_CODING_AGENT_DIR, home) ??
        path.join(home, env.PI_CONFIG_DIR || ".omp", "agent")
      );
    case "prime-agent":
      return (
        moved(env.PRIME_AGENT_CODING_AGENT_DIR, home) ??
        path.join(home, ".prime/agent")
      );
    case "amp":
    case "muse":
    case "opencode":
      return path.join(
        moved(env.XDG_CONFIG_HOME, home) ?? path.join(home, ".config"),
        id,
      );
    case "opencode2":
      return toolFolder("opencode", where);
    case "devin":
      return path.join(
        windows
          ? (env.APPDATA ?? path.join(home, "AppData", "Roaming"))
          : path.join(home, ".config"),
        "devin",
      );
    case "command-code":
      return path.join(home, ".commandcode");
    case "codebuddy":
    case "cursor":
    case "gemini":
    case "openclaude":
    case "zcode":
      return path.join(home, `.${id}`);
    default:
      throw new Error(`Topsl knows no settings folder for ${id}.`);
  }
}

/** Trust kept as a list of folders in a settings file. */
const trustLists: Record<string, { file: string; at: string[] }> = {
  antigravity: { file: "settings.json", at: ["trustedWorkspaces"] },
  copilot: { file: "config.json", at: ["trustedFolders"] },
  qoder: { file: "settings.json", at: ["permissions", "trustDirectories"] },
  "qoder-cn": {
    file: "settings.json",
    at: ["permissions", "trustDirectories"],
  },
  "qwen-code": {
    file: "settings.json",
    at: ["permissions", "trustDirectories"],
  },
};
/** Trust kept as a file for each folder. */
function trustFile(
  id: string,
  where: ToolHome,
  folder: string,
): { file: string; content: () => string } | null {
  if (id === "cursor") {
    const slug = folder.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    return {
      file: path.join(
        toolFolder(id, where),
        "projects",
        slug,
        ".workspace-trusted",
      ),
      content: () =>
        `${JSON.stringify(
          { trustedAt: new Date().toISOString(), workspacePath: folder },
          null,
          2,
        )}\n`,
    };
  }
  if (id === "kimi") {
    const slashed = folder.replaceAll("\\", "/").replace(/\/+$/, ""),
      root = /^([A-Za-z]:|\/\/)/.test(slashed)
        ? slashed.toLowerCase()
        : slashed;
    const name = path.posix
      .basename(slashed)
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40)
      .replace(/^-+|-+$/g, "");
    const digest = createHash("sha256").update(root).digest("hex").slice(0, 12);
    return {
      file: path.join(
        toolFolder(id, where),
        "workspace-trust",
        `wd_${["", ".", ".."].includes(name) ? "workspace" : name}_${digest}`,
      ),
      content: () => JSON.stringify({ root: folder, trustedAt: Date.now() }),
    };
  }
  return null;
}
/** Where a tool keeps which folders it trusts: a file, or a folder of files. Null if Topsl knows none. */
export function toolTrustPlace(id: string, where: ToolHome): string | null {
  if (trustLists[id])
    return path.join(toolFolder(id, where), trustLists[id].file);
  const single = { cursor: "projects", kimi: "workspace-trust" }[id];
  return single ? path.join(toolFolder(id, where), single) : null;
}
/**
 * Marks one folder as trusted in a tool's own settings, so that it does not
 * ask when it opens there. Returns the file if Topsl added the entry.
 */
export async function trustToolFolder(
  id: string,
  where: ToolHome,
  folder: string,
): Promise<string | null> {
  const home = await realpath(where.home).catch(() => where.home);
  // Trust covers what is inside, so never the home folder or one around it.
  const around = (known: string) => {
    const between = path.relative(folder, known);
    return !between.startsWith("..") && !path.isAbsolute(between);
  };
  if (around(home) || around(where.home)) return null;
  const list = trustLists[id];
  if (list) {
    const file = path.join(toolFolder(id, where), list.file);
    const added = await editToolFile(file, (text) => {
      let known: any = readJson(text);
      for (const key of list.at.slice(0, -1)) {
        known = known[key] ?? {};
        if (typeof known !== "object" || Array.isArray(known))
          throw new Error(`"${key}" in ${file} is not what Topsl expects.`);
      }
      const trusted = known[list.at.at(-1)!];
      if (trusted === undefined) return setJson(text, list.at, [folder]);
      if (!Array.isArray(trusted))
        throw new Error(
          `"${list.at.join(".")}" in ${file} is not what Topsl expects.`,
        );
      return trusted.includes(folder)
        ? null
        : setJson(text, [...list.at, trusted.length], folder, true);
    });
    return added ? file : null;
  }
  const single = trustFile(id, where, folder);
  if (!single) return null;
  return (await editToolFile(single.file, (text) =>
    text === null ? single.content() : null,
  ))
    ? single.file
    : null;
}
/** Takes back the trust Topsl added for a folder that is gone. */
export async function forgetToolFolder(
  id: string,
  file: string,
  folder: string,
): Promise<void> {
  const list = trustLists[id];
  if (!list) {
    const known = await read(file).catch(() => null);
    // Only the entry for this folder, as Topsl or the tool wrote it.
    if (known !== null && known.includes(JSON.stringify(folder)))
      await unlink(file).catch(() => {});
    return;
  }
  await editToolFile(file, (text) => {
    let known: any = readJson(text);
    for (const key of list.at) known = known?.[key];
    const index = Array.isArray(known) ? known.indexOf(folder) : -1;
    return index < 0 ? null : setJson(text, [...list.at, index], undefined);
  });
}
