import type { Terminal } from "@xterm/xterm";
import { softwareGraphics } from "../../../../packages/domain/terminal-text";

/**
 * Draws a terminal with the graphics card. Agent tools repaint their whole
 * screen many times a second, and drawing that as page elements cost about six
 * times the processor time (docs/Implementation_Status.md, 22 December 2026).
 * Without a real graphics card, or once it is lost, xterm.js draws page
 * elements as before.
 */
let usable: boolean | undefined;
function graphicsCard(): boolean {
  if (usable !== undefined) return usable;
  const context = document.createElement("canvas").getContext("webgl2");
  if (!context) return (usable = false);
  const names = context.getExtension("WEBGL_debug_renderer_info");
  usable = !softwareGraphics(
    String(
      context.getParameter(
        names ? names.UNMASKED_RENDERER_WEBGL : context.RENDERER,
      ),
    ),
  );
  // A window holds few contexts, and this one has answered.
  context.getExtension("WEBGL_lose_context")?.loseContext();
  return usable;
}

/** Whether the owner lets terminals use the graphics card (Settings, Appearance). */
export const terminalGpuAllowed = () =>
  document.documentElement.dataset.terminalGpu !== "off";

/**
 * Follows the owner's choice for one terminal, until the returned function is
 * called. `drawn` hears which way it is drawn now.
 */
export function followTerminalRenderer(
  terminal: Terminal,
  drawn: (by: "gpu" | "page") => void,
): () => void {
  let addon: { dispose(): void } | null = null,
    stopped = false,
    lost = false;
  const page = () => {
    addon?.dispose();
    addon = null;
    if (!stopped) drawn("page");
  };
  // A window holds few graphics contexts, so a terminal behind another tab
  // gives its own back.
  const box = terminal.element?.parentElement,
    onScreen = () => !box || box.clientWidth > 0;
  const apply = async () => {
    if (!terminalGpuAllowed() || lost || !onScreen() || !graphicsCard())
      return page();
    if (addon) return;
    try {
      const { WebglAddon } = await import("@xterm/addon-webgl");
      if (stopped || addon || !terminalGpuAllowed() || !onScreen()) return;
      const next = new WebglAddon();
      next.onContextLoss(() => {
        lost = true;
        page();
      });
      terminal.loadAddon(next);
      addon = next;
      drawn("gpu");
    } catch {
      lost = true;
      page();
    }
  };
  const choice = new MutationObserver(() => void apply());
  choice.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-terminal-gpu"],
  });
  const size = new ResizeObserver(() => {
    if (onScreen() === !addon) void apply();
  });
  if (box) size.observe(box);
  drawn("page");
  void apply();
  return () => {
    stopped = true;
    size.disconnect();
    choice.disconnect();
    addon?.dispose();
    addon = null;
  };
}
