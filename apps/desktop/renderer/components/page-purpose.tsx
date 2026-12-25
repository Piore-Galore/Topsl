import { viewPurpose } from "../../../../packages/domain/navigation";
import "../styles/first-run.css";

/** One line under a page's heading saying what the page is for. */
export function PagePurpose({ view }: { view: string }) {
  const purpose = viewPurpose(view);
  return purpose ? <p className="muted page-purpose">{purpose}</p> : null;
}
