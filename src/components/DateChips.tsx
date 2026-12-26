import { useMemo, useState } from "react";
import {
  addDhakaDays,
  dhakaDateAtTenAM,
  getDhakaDateKey,
} from "../lib/dates";
import "./DateChips.css";

interface DateChipsProps {
  label: string;
  /** ISO-8601 timestamp (Asia/Dhaka 10:00) or empty string */
  value: string;
  onChange: (nextIso: string) => void;
  error?: string | null;
}

const PRESETS = [
  { key: "today", label: "আজ", offset: 0 },
  { key: "tomorrow", label: "কাল", offset: 1 },
  { key: "plus3", label: "৩ দিন পর", offset: 3 },
  { key: "plus7", label: "৭ দিন পর", offset: 7 },
] as const;

export function DateChips({ label, value, onChange, error }: DateChipsProps) {
  const todayKey = useMemo(() => getDhakaDateKey(), []);
  const [showCustom, setShowCustom] = useState(false);

  const selectedDateKey = value ? getDhakaDateKey(value) : "";

  const matchedPreset = PRESETS.find(
    (p) => addDhakaDays(todayKey, p.offset) === selectedDateKey,
  );
  const isCustomActive = showCustom || (Boolean(selectedDateKey) && !matchedPreset);

  return (
    <div className="date-chips">
      <span className="date-chips__label">{label}</span>
      <div className="date-chips__group" role="group" aria-label={label}>
        {PRESETS.map((preset) => {
          const targetKey = addDhakaDays(todayKey, preset.offset);
          const active = !showCustom && selectedDateKey === targetKey;
          return (
            <button
              key={preset.key}
              type="button"
              className={`date-chip ${active ? "date-chip--active" : ""}`}
              aria-pressed={active}
              onClick={() => {
                setShowCustom(false);
                onChange(dhakaDateAtTenAM(targetKey));
              }}
            >
              {preset.label}
            </button>
          );
        })}
        <button
          type="button"
          className={`date-chip ${isCustomActive ? "date-chip--active" : ""}`}
          aria-pressed={isCustomActive}
          onClick={() => setShowCustom((prev) => !prev)}
        >
          তারিখ বাছাই
        </button>
      </div>

      {isCustomActive && (
        <div className="date-chips__custom">
          <input
            type="date"
            aria-label="ফলো-আপের তারিখ বাছাই করুন"
            className={`field__control tabular-nums ${error ? "field__control--error" : ""}`}
            value={selectedDateKey}
            onChange={(e) => {
              const raw = e.target.value;
              onChange(raw ? dhakaDateAtTenAM(raw) : "");
            }}
          />
        </div>
      )}

      {error && (
        <p className="field__error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
