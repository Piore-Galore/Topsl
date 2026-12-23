import { useState } from "react";
import type { AppState } from "../../../../packages/domain/types";
import type { Command } from "../../../../packages/domain/commands";
import {
  defaultAttentionSettings,
  type AttentionSettings,
} from "../../../../packages/domain/attention";

const options: Array<{
  key: keyof AttentionSettings;
  label: string;
  detail: string;
}> = [
  {
    key: "needsYou",
    label: "Notify me when a session needs me",
    detail:
      "Also shows how many are waiting on the Dock or launcher icon; on Windows the taskbar button flashes.",
  },
  {
    key: "finished",
    label: "Notify me when work finishes",
    detail: "When a running session or loop completes, stops or fails.",
  },
  {
    key: "keepAwake",
    label: "Keep this computer awake while work runs",
    detail:
      "Only while something is running, not while it waits for you. The display may still turn off, and a closed laptop lid still sleeps.",
  },
];

/** Settings: what Topsl notifies about and whether running work holds the computer awake. */
export function AttentionSection({
  state,
  act,
}: {
  state: AppState;
  act: (command: Command) => Promise<any>;
}) {
  const settings = state.attention ?? defaultAttentionSettings;
  const [saving, setSaving] = useState(false);
  const set = async (key: keyof AttentionSettings, value: boolean) => {
    // One change at a time, so a second never overwrites the first with
    // stale values. The box stays enabled and keeps keyboard focus.
    if (saving) return;
    setSaving(true);
    try {
      await act({ type: "attention-settings-set", ...settings, [key]: value });
    } finally {
      setSaving(false);
    }
  };
  return (
    <section className="settings-card" aria-label="Attention">
      <h2>Attention</h2>
      <p>
        Notifications appear only while the Topsl window is not in front, and
        show the project name and a short label such as Accept or Finished,
        never message or file text. Topsl must be open.
      </p>
      {options.map((option) => (
        <label key={option.key} className="checkbox">
          <input
            type="checkbox"
            checked={settings[option.key]}
            disabled={state.locked}
            aria-busy={saving}
            aria-describedby={`attention-${option.key}-detail`}
            onChange={(event) => void set(option.key, event.target.checked)}
          />
          <span>
            {option.label}
            <br />
            <span className="tiny" id={`attention-${option.key}-detail`}>
              {option.detail}
            </span>
          </span>
        </label>
      ))}
      {state.testProfile && (
        <p className="tiny" role="note">
          This test profile shows no notifications or badge and never holds the
          computer awake.
        </p>
      )}
    </section>
  );
}
