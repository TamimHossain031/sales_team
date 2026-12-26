import { useState, type FormEvent } from "react";
import { Sheet } from "./Sheet";
import { Input } from "./Input";
import { DateChips } from "./DateChips";
import { Button } from "./Button";
import { VoiceNoteButton } from "./VoiceNoteButton";
import { banglaToAsciiDigits } from "../lib/bangla";
import { addDhakaDays, dhakaDateAtTenAM, getDhakaDateKey } from "../lib/dates";
import { normalizeBDPhone } from "../lib/phone";
import { createLead } from "../services/leads";
import { useToast } from "../context/ToastContext";
import type { Lead } from "../types/database";
import "./SheetForm.css";

interface AddLeadSheetProps {
  open: boolean;
  onClose: () => void;
  onCreated: (lead: Lead) => void;
}

export function AddLeadSheet({ open, onClose, onCreated }: AddLeadSheetProps) {
  const { showToast } = useToast();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [nextFollowupAt, setNextFollowupAt] = useState(() =>
    dhakaDateAtTenAM(addDhakaDays(getDhakaDateKey(), 1)),
  );
  const [note, setNote] = useState("");
  const [showMore, setShowMore] = useState(false);
  const [budget, setBudget] = useState("");
  const [buyBy, setBuyBy] = useState("");

  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    phone?: string;
    nextFollowupAt?: string;
    budget?: string;
  }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const resetForm = () => {
    setName("");
    setPhone("");
    setNextFollowupAt(dhakaDateAtTenAM(addDhakaDays(getDhakaDateKey(), 1)));
    setNote("");
    setShowMore(false);
    setBudget("");
    setBuyBy("");
    setFieldErrors({});
    setSubmitError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const errors: typeof fieldErrors = {};

    if (!name.trim()) {
      errors.name = "লিডের নাম লিখুন";
    }

    const phoneResult = normalizeBDPhone(phone);
    if (!phoneResult.ok) {
      errors.phone = phoneResult.error;
    }

    if (!nextFollowupAt) {
      errors.nextFollowupAt = "খোলা লিডের জন্য পরবর্তী ফলো-আপের তারিখ বাছাই করুন";
    }

    let parsedBudget: number | null = null;
    if (budget.trim()) {
      const asciiBudget = banglaToAsciiDigits(budget).replace(/,/g, "").trim();
      const num = Number(asciiBudget);
      if (!Number.isFinite(num) || num < 0) {
        errors.budget = "সঠিক ধনাত্মক সংখ্যা দিন (যেমন: 50000)";
      } else {
        parsedBudget = num;
      }
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      const created = await createLead({
        name: name.trim(),
        phone: phoneResult.ok ? phoneResult.phone : phone,
        note: note.trim(),
        next_followup_at: nextFollowupAt,
        budget: parsedBudget,
        buy_by: buyBy || null,
      });
      resetForm();
      showToast("সেভ হয়েছে");
      onCreated(created);
      onClose();
    } catch (err) {
      // Preserve typed text on error per DESIGN.md
      setSubmitError(
        err instanceof Error ? err.message : "নতুন লিড সেভ করা যায়নি।",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Sheet open={open} title="নতুন লিড যোগ করুন" onClose={onClose}>
      <form className="sheet-form" onSubmit={handleSubmit} noValidate>
        {submitError && (
          <div className="sheet-form__error" role="alert">
            {submitError}
          </div>
        )}

        <Input
          label="নাম"
          placeholder="যেমন: রহিম ট্রেডার্স"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={fieldErrors.name}
          autoComplete="name"
          required
        />

        <Input
          label="ফোন নম্বর"
          type="tel"
          inputMode="tel"
          placeholder="017XXXXXXXX"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          error={fieldErrors.phone}
          hint="বাংলা বা ইংরেজি সংখ্যায় লিখুন (যেমন: ০১৭১২৩৪৫৬৭৮)"
          autoComplete="tel"
          required
        />

        <DateChips
          label="পরবর্তী ফলো-আপ"
          value={nextFollowupAt}
          onChange={setNextFollowupAt}
          error={fieldErrors.nextFollowupAt}
        />

        <Input
          label="এক লাইনের নোট"
          placeholder="যেমন: দাম জানতে চেয়েছে"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />

        <VoiceNoteButton
          disabled={submitting}
          onTranscript={(text) =>
            setNote((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text))
          }
        />

        <button
          type="button"
          className="sheet-form__disclosure-btn"
          aria-expanded={showMore}
          onClick={() => setShowMore((prev) => !prev)}
        >
          {showMore ? "− আরও তথ্য লুকান" : "+ আরও তথ্য"}
        </button>

        {showMore && (
          <div className="sheet-form__extra">
            <Input
              label="বাজেট (টাকা)"
              type="text"
              inputMode="numeric"
              placeholder="যেমন: ৫০০০০"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              error={fieldErrors.budget}
            />
            <Input
              label="কেনার সম্ভাব্য তারিখ"
              type="date"
              value={buyBy}
              onChange={(e) => setBuyBy(e.target.value)}
              className="tabular-nums"
            />
          </div>
        )}

        <div className="sheet-form__actions">
          <Button type="submit" variant="primary" fullWidth loading={submitting}>
            সেভ করুন
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
