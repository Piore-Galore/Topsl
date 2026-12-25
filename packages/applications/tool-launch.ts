import { existsSync } from "node:fs";
import path from "node:path";

type Env = Record<string, string | undefined>;
const system = (env: Env, ...names: string[]) =>
  path.win32.join(
    env.SystemRoot ?? env.SYSTEMROOT ?? "C:\\Windows",
    "System32",
    ...names,
  );
/** Windows's own programs, by their full path: a bare name is looked up in the folder first. */
export const windowsCommand = (env: Env = process.env) =>
  system(env, "cmd.exe");
export const windowsPowerShell = (env: Env = process.env) =>
  system(env, "WindowsPowerShell", "v1.0", "powershell.exe");
/** PowerShell 7 if it is installed, and otherwise the one Windows comes with. */
export function windowsShell(
  env: Env = process.env,
  exists: (file: string) => boolean = existsSync,
): string {
  const folders = [
    env.ProgramW6432 ?? env.ProgramFiles,
    env.LOCALAPPDATA && path.win32.join(env.LOCALAPPDATA, "Microsoft"),
  ].flatMap((folder) =>
    folder ? [path.win32.join(folder, "PowerShell", "7", "pwsh.exe")] : [],
  );
  return folders.find(exists) ?? windowsPowerShell(env);
}
/** A PowerShell string. It also closes one at a typographic quote. */
const literal = (value: string) =>
  `'${value.replace(/['\u2018\u2019\u201a\u201b]/g, "$&$&")}'`;

/**
 * What to start so that a tool runs in the folder: the program itself, or the
 * owner's shell, which reads its own files first and then runs it.
 */
export function toolCommand(
  {
    file,
    args,
    env = {},
    shell,
    folder,
  }: {
    file: string;
    args: string[];
    /** Set after the shell's own files, so that they cannot undo the choice. */
    env?: Record<string, string>;
    shell: string | null;
    folder: string;
  },
  platform: NodeJS.Platform = process.platform,
): [string, ...string[]] {
  if (platform !== "win32") {
    const variables = Object.entries(env).map(([k, v]) => `${k}=${v}`);
    return shell
      ? [
          shell,
          "-l",
          "-i",
          "-c",
          // The shell's own files may have changed the folder.
          'builtin cd -- "$0" && exec "$@"',
          folder,
          ...(variables.length ? ["/usr/bin/env", ...variables] : []),
          file,
          ...args,
        ]
      : [file, ...args];
  }
  if (shell) {
    const script = [
      `Set-Location -LiteralPath ${literal(folder)}`,
      ...Object.entries(env).map(([k, v]) => `$env:${k} = ${literal(v)}`),
      `& ${[file, ...args].map(literal).join(" ")}`,
      "exit $LASTEXITCODE",
    ].join("; ");
    // Encoded, so that nothing on the way reads the values.
    return [
      shell,
      "-NoLogo",
      "-EncodedCommand",
      Buffer.from(script, "utf16le").toString("base64"),
    ];
  }
  if (!/\.(cmd|bat)$/i.test(file)) return [file, ...args];
  // Windows starts these through its command interpreter, which reads such characters itself.
  if ([file, ...args].some((each) => /[&|<>^"%!\r\n]/.test(each)))
    throw new Error(
      "Windows cannot start this program safely, because its path or arguments hold a character such as & or %.",
    );
  return [windowsCommand(), "/d", "/c", "@", file, ...args];
}

/** The folders in what `reg query … /v Path` printed. */
export function registryFolders(output: string, env: Env): string[] {
  const value = /^\s+Path\s+REG_(?:EXPAND_)?SZ\s+(.*)$/im.exec(output)?.[1];
  const known = new Map(
    Object.entries(env).map(([name, each]) => [name.toLowerCase(), each]),
  );
  return (value ?? "")
    .split(";")
    .map((folder) =>
      folder
        .trim()
        .replace(/^"|"$/g, "")
        .replace(
          /%([^%]+)%/g,
          (all, name: string) => known.get(name.toLowerCase()) ?? all,
        ),
    )
    .filter((folder) => path.win32.isAbsolute(folder));
}
/** Where Windows keeps the search path for everyone, and for this user. */
export const registryPaths = [
  "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment",
  "HKCU\\Environment",
];
/**
 * Everything that Topsl was started with, for a tool that gets the owner's own
 * environment on Windows: there, API keys are set for the user, not in a file
 * that a shell reads.
 */
export const windowsEnvironment = (
  env: Env = process.env,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined &&
        // Windows can hold it under two spellings; the caller sets one.
        !/^(path|electron_.*|node_options|topsl_.*)$/i.test(entry[0]),
    ),
  );
