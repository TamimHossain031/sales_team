import { useEffect, useState, type FormEvent } from "react";
import { Sheet } from "./Sheet";
import { TextArea } from "./Input";
import { DateChips } from "./DateChips";
import { Button } from "./Button";
import { VoiceNoteButton } from "./VoiceNoteButton";
import { STATUS_LABELS } from "../lib/bangla";
import { addDhakaDays, dhakaDateAtTenAM, getDhakaDateKey } from "../lib/dates";
import { logFollowup } from "../services/leads";
import { useToast } from "../context/ToastContext";
import type { Lead, LeadStatus } from "../types/database";
import "./SheetForm.css";

interface LogFollowupSheetProps {
  lead: Lead | null;
  onClose: () => void;
  onLogged: () => void;
}

const STATUSES: LeadStatus[] = ["open", "won", "lost"];

export function LogFollowupSheet({
  lead,
  onClose,
  onLogged,
}: LogFollowupSheetProps) {
  const { showToast } = useToast();

  const [note, setNote] = useState("");
  const [status, setStatus] = useState<LeadStatus>("open");
  const [nextFollowupAt, setNextFollowupAt] = useState(() =>
    dhakaDateAtTenAM(addDhakaDays(getDhakaDateKey(), 3)),
  );
  const [fieldErrors, setFieldErrors] = useState<{
    note?: string;
    nextFollowupAt?: string;
  }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (lead) {
      setStatus(lead.status);
      setFieldErrors({});
      setSubmitError(null);
    }
  }, [lead]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!lead) return;
    setSubmitError(null);

    const errors: typeof fieldErrors = {};
    if (!note.trim()) {
      errors.note = "ফলো-আপে কী কথা হয়েছে তা লিখুন";
    }
    if (status === "open" && !nextFollowupAt) {
      errors.nextFollowupAt = "খোলা লিডের জন্য পরবর্তী ফলো-আপের তারিখ দিন";
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      await logFollowup({
        leadId: lead.id,
        note: note.trim(),
        nextFollowupAt: status === "open" ? nextFollowupAt : null,
        status,
      });
      setNote("");
      setNextFollowupAt(dhakaDateAtTenAM(addDhakaDays(getDhakaDateKey(), 3)));
      showToast("লগ হয়েছে");
      onLogged();
      onClose();
    } catch (err) {
      // Keep typed text on error per DESIGN.md
      setSubmitError(
        err instanceof Error ? err.message : "ফলো-আপ লগ করা যায়নি।",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Sheet
      open={Boolean(lead)}
      title={lead ? `ফলো-আপ লগ: ${lead.name}` : "ফলো-আপ লগ করুন"}
      onClose={onClose}
    >
      <form className="sheet-form" onSubmit={handleSubmit} noValidate>
        {submitError && (
          <div className="sheet-form__error" role="alert">
            {submitError}
          </div>
        )}

        <TextArea
          label="কী কথা হয়েছে?"
          placeholder="যেমন: আগামী সপ্তাহে অর্ডার কনফার্ম করবে বলেছে"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          error={fieldErrors.note}
          required
        />

        <VoiceNoteButton
          disabled={submitting}
          onTranscript={(text) =>
            setNote((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text))
          }
        />

        <div className="field">
          <span className="field__label">লিডের অবস্থা</span>
          <div className="status-pills" role="group" aria-label="লিডের অবস্থা">
            {STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                className={`status-pill status-pill--${s} ${status === s ? "status-pill--active" : ""}`}
                aria-pressed={status === s}
                onClick={() => {
                  setStatus(s);
                  if (s !== "open") {
                    setFieldErrors((prev) => ({
                      ...prev,
                      nextFollowupAt: undefined,
                    }));
                  }
                }}
              >
                {STATUS_LABELS[s]}
              </button>
            ))}
          </div>
        </div>

        {status === "open" && (
          <DateChips
            label="পরবর্তী ফলো-আপ"
            value={nextFollowupAt}
            onChange={setNextFollowupAt}
            error={fieldErrors.nextFollowupAt}
          />
        )}

        <div className="sheet-form__actions">
          <Button type="submit" variant="primary" fullWidth loading={submitting}>
            লগ করুন
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
