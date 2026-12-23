import os from "node:os";
import path from "node:path";
import { access, constants, readdir, stat } from "node:fs/promises";
import {
  agentToolCatalog,
  foundToolId,
  type AgentTool,
} from "../domain/agent-tools";
import { nativeEnvironment, runFile } from "../platform/system";
import { registryFolders, registryPaths } from "./tool-launch";

/** Every `bin` folder under a version manager's root, the newest version first. */
async function versionFolders(
  root: string,
  ...below: string[]
): Promise<string[]> {
  try {
    return (await readdir(root))
      .sort((a, b) => b.localeCompare(a, "en", { numeric: true }))
      .map((version) => path.join(root, version, ...below));
  } catch {
    return [];
  }
}

/**
 * The search path as Windows has it now. An app keeps the one it started with,
 * so it would miss a tool installed since.
 */
async function registryPath(): Promise<string[]> {
  const printed = await Promise.all(
    registryPaths.map((key) =>
      runFile(
        path.join(
          process.env.SystemRoot ?? "C:\\Windows",
          "System32",
          "reg.exe",
        ),
        ["query", key, "/v", "Path"],
        { timeout: 5_000 },
      ).catch(() => ""),
    ),
  );
  return printed.flatMap((output) => registryFolders(output, process.env));
}
/**
 * The folders searched for agent tools: PATH first, then where installers and
 * version managers put programs. An app opened from the desktop does not get
 * the PATH a login shell would, and Topsl starts no shell to ask for it.
 */
export async function agentToolFolders(
  home = os.homedir(),
  searchPath = nativeEnvironment().PATH,
  platform: NodeJS.Platform = process.platform,
): Promise<string[]> {
  const at = (...parts: string[]) => path.join(home, ...parts);
  const installed =
    platform === "win32"
      ? [
          ...(process.platform === "win32" ? await registryPath() : []),
          at(".local", "bin"),
          at("AppData", "Local", "agy", "bin"),
          at("AppData", "Local", "qwen-code", "bin"),
          // Last, so that an old npm copy does not hide a newer install.
          at("AppData", "Roaming", "npm"),
          at("AppData", "Local", "pnpm"),
          at("AppData", "Local", "Yarn", "bin"),
          at("AppData", "Roaming", "fnm", "aliases", "default"),
          at(".local", "share", "mise", "shims"),
          at("scoop", "shims"),
          at(".volta", "bin"),
          at(".bun", "bin"),
          at(".cargo", "bin"),
          at("go", "bin"),
        ]
      : [
          ...(await versionFolders(at(".nvm", "versions", "node"), "bin")),
          at(".local", "share", "fnm", "aliases", "default", "bin"),
          at(".fnm", "aliases", "default", "bin"),
          at(".volta", "bin"),
          at(".asdf", "shims"),
          at(".local", "share", "mise", "shims"),
          platform === "darwin"
            ? at("Library", "pnpm")
            : at(".local", "share", "pnpm"),
          at(".yarn", "bin"),
          at(".bun", "bin"),
          at(".cargo", "bin"),
          at("go", "bin"),
          at(".opencode", "bin"),
          at(".grok", "bin"),
          at(".minimax-code", "bin"),
          at(".vite-plus", "bin"),
          at(".nix-profile", "bin"),
          "/nix/var/nix/profiles/default/bin",
          ...(platform === "darwin"
            ? ["/opt/local/bin"]
            : ["/snap/bin", "/home/linuxbrew/.linuxbrew/bin"]),
        ];
  return [
    ...new Set([...searchPath.split(path.delimiter), ...installed]),
  ].filter((folder) => path.isAbsolute(folder));
}

/** Whether the file is a program this user can run. */
export async function runnable(file: string): Promise<boolean> {
  try {
    if (!(await stat(file)).isFile()) return false;
    await access(
      file,
      process.platform === "win32" ? constants.F_OK : constants.X_OK,
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * The catalog's tools installed in the folders, matched by file name. It only
 * lists folders: no program is started, so a match is not proof of what the
 * program is.
 */
export async function findAgentTools(folders: string[]): Promise<AgentTool[]> {
  const listed = await Promise.all(
    folders.map(async (folder) => {
      try {
        return { folder, names: new Set(await readdir(folder)) };
      } catch {
        return { folder, names: new Set<string>() };
      }
    }),
  );
  const locate = async (command: string): Promise<string | null> => {
    const names =
      process.platform === "win32"
        ? [`${command}.exe`, `${command}.cmd`, `${command}.bat`]
        : [command];
    for (const { folder, names: present } of listed)
      for (const name of names)
        if (present.has(name) && (await runnable(path.join(folder, name))))
          return path.join(folder, name);
    return null;
  };
  const found: AgentTool[] = [];
  for (const entry of agentToolCatalog) {
    let file: string | null = null;
    for (const command of entry.commands)
      if ((file = await locate(command))) break;
    if (!file) continue;
    const required = await Promise.all((entry.requires ?? []).map(locate));
    if (required.includes(null)) continue;
    found.push({
      id: foundToolId(entry.id),
      catalogId: entry.id,
      name: entry.name,
      path: file,
      args: [...(entry.args ?? [])],
      source: "found",
    });
  }
  return found;
}
