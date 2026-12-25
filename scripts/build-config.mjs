// Shared by scripts/build.mjs (one build) and scripts/dev.mjs (watch mode),
// so both produce the same dist/ layout.
import { mkdir, copyFile } from "node:fs/promises";

/** The Node-side bundles: entry point and the dist/ file it becomes. */
export const nodeEntries = [
  ["apps/desktop/main.ts", "main.cjs"],
  ["apps/desktop/preload.ts", "preload.cjs"],
  ["apps/service/worker.ts", "service.cjs"],
  ["apps/proxy/worker.ts", "proxy.cjs"],
  ["apps/cli/main.ts", "cli.cjs"],
];

/** esbuild options for one Node-side bundle. */
export function nodeBuildOptions(entry, outfile, { debug = false } = {}) {
  return {
    entryPoints: [entry],
    outfile: `dist/${outfile}`,
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node22",
    // `npm run debug` inlines source maps, so no separate .map file is left
    // in dist/ for a later package to pick up.
    sourcemap: debug ? "inline" : false,
    // Its default entry loads its own files in a way a bundler cannot follow,
    // so the service would stop at its start.
    alias: { "jsonc-parser": "jsonc-parser/lib/esm/main.js" },
    external: [
      "electron",
      "better-sqlite3-multiple-ciphers",
      "node-pty",
      // Run as its own CLI process per contained command, never bundled.
      "@anthropic-ai/sandbox-runtime",
    ],
  };
}

/** Vite options for the renderer. */
export const rendererConfig = {
  root: "apps/desktop/renderer",
  base: "./",
  build: { outDir: "../../../dist/renderer", emptyOutDir: true },
  logLevel: "warn",
};

/** The renderer for `npm run debug`: inline source maps, not minified. */
export const debugRendererConfig = {
  ...rendererConfig,
  build: { ...rendererConfig.build, sourcemap: "inline", minify: false },
};

/** Creates dist/ and copies the window icon into it. */
export async function prepareDist() {
  await mkdir("dist", { recursive: true });
  await copyFile("assets/brand/icons/png/512x512.png", "dist/icon.png");
}
