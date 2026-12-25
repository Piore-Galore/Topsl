import { spawn } from "node:child_process";

// Preserve Electron's startup diagnostics alongside assertion failures. The
// wrapper launches the synthetic-profile acceptance harness, then the
// coordinator journey, each in its own profile. Name one script to run only
// that one, for example `npm run test:desktop -- scripts/desktop-coordinator-test.mjs`.
const scripts = process.argv.slice(2).length
  ? process.argv.slice(2)
  : [
      "scripts/desktop-test.mjs",
      "scripts/desktop-coordinator-test.mjs",
      "scripts/desktop-atlas-test.mjs",
      "scripts/desktop-loop-test.mjs",
      "scripts/desktop-session-test.mjs",
      "scripts/desktop-usage-test.mjs",
      "scripts/desktop-providers-test.mjs",
      "scripts/desktop-native-test.mjs",
      "scripts/desktop-workbench-test.mjs",
    ];
function report(script, detail) {
  if (process.env.GITHUB_ACTIONS === "true") {
    // GitHub keeps only the first 4 KB of an annotation, and job logs need a
    // sign-in, so the annotation leaves out Playwright's browser protocol
    // lines and keeps the error. The full stderr stays in the job log.
    const lines = detail.split("\n").filter((l) => !/ pw:browser /.test(l));
    const escaped = lines
      .join("\n")
      .slice(-4000)
      .replaceAll("%", "%25")
      .replaceAll("\r", "%0D")
      .replaceAll("\n", "%0A");
    console.error(
      `::error file=${script},title=Desktop acceptance smoke::${escaped}`,
    );
  }
}
// Topsl refuses to launch providers while a billing variable is set
// (billingConflicts in packages/platform/system.ts). A terminal or agent
// session that exports one, such as ANTHROPIC_BASE_URL, would fail every
// runtime step for that reason alone, so the scripts run as a Dock launch
// would, as scripts/test.mjs does for the unit suite.
const environment = { ...process.env, DEBUG: "pw:browser" };
for (const name of [
  "OPENAI_API_KEY",
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "OPENAI_BASE_URL",
  "ANTHROPIC_BASE_URL",
  "CLAUDE_CODE_USE_BEDROCK",
  "CLAUDE_CODE_USE_VERTEX",
  "CLAUDE_CODE_USE_FOUNDRY",
])
  delete environment[name];
function run(script) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [script], {
      env: environment,
      stdio: ["ignore", "inherit", "pipe"],
    });
    let diagnostics = "";
    child.stderr.on("data", (bytes) => {
      process.stderr.write(bytes);
      diagnostics = (diagnostics + bytes.toString()).slice(-24000);
    });
    child.on("error", (error) => {
      report(script, error.message);
      resolve(1);
    });
    child.on("close", (code) => {
      if (code !== 0)
        report(
          script,
          diagnostics || "The desktop test process exited without diagnostics.",
        );
      resolve(code ?? 1);
    });
  });
}
for (const script of scripts) {
  const code = await run(script);
  if (code !== 0) {
    process.exitCode = code;
    break;
  }
}
