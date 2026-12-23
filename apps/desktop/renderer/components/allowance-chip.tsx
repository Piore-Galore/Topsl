import { useEffect, useState } from "react";
import {
  tightestWindow,
  tightestWindowText,
  ALLOWANCE_WARN_PERCENT,
  type AllowanceSnapshot,
  type TightestWindow,
} from "../../../../packages/domain/allowance";
import {
  fullestToolLimits,
  type AgentToolLimits,
} from "../../../../packages/domain/tool-limits";
import "../styles/shell.css";

const detail = (window: TightestWindow) =>
  window.state === "unknown"
    ? "The last reported values are out of date."
    : [
        window.label,
        window.resetDescription ??
          (window.resetsAt
            ? `resets ${new Date(window.resetsAt).toLocaleString()}`
            : null),
        "as reported",
      ]
        .filter(Boolean)
        .join(" · ");

/**
 * The sidebar's usage readout: each provider's fullest current window, as its
 * runtime reported it. It opens Providers, and shows nothing until a provider
 * has reported. Another agent tool joins it once a limit is nearly used up.
 */
export function AllowanceChip({
  allowances,
  tools = [],
  open,
}: {
  allowances: AllowanceSnapshot[];
  tools?: AgentToolLimits[];
  open: () => void;
}) {
  const [clock, setClock] = useState(Date.now());
  useEffect(() => {
    // A value goes stale, or its window resets, without any new state.
    const timer = setInterval(() => setClock(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const windows = tightestWindow(allowances, clock);
  const others = fullestToolLimits(tools, clock, {
    from: ALLOWANCE_WARN_PERCENT,
    // Two readings; an older one says little.
    within: 30 * 60_000,
  });
  const toolText = ({ name, usedPercent }: (typeof others)[number]) =>
    `${name} ${Math.round(usedPercent)}%`;
  if (!windows.length && !others.length) return null;
  return (
    <button
      type="button"
      className="allowance-chip"
      aria-label={`Usage: ${[...windows.map(tightestWindowText), ...others.map(toolText)].join(", ")}. Open Providers`}
      onClick={open}
    >
      {windows.map((window) => (
        <span
          key={window.provider}
          className={`allowance-chip-item ${window.state}`}
          title={detail(window)}
        >
          {(window.state === "warning" || window.state === "limit") && (
            <span aria-hidden="true">! </span>
          )}
          {tightestWindowText(window)}
        </span>
      ))}
      {others.map((tool) => (
        <span
          key={tool.catalogId}
          className={`allowance-chip-item ${tool.usedPercent >= 100 ? "limit" : "warning"}`}
          title={`${tool.label}${tool.resetsAt ? ` · resets ${new Date(tool.resetsAt).toLocaleString()}` : ""} · as reported`}
        >
          <span aria-hidden="true">! </span>
          {toolText(tool)}
        </span>
      ))}
    </button>
  );
}
