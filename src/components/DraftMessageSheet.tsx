import { useCallback, useEffect, useState } from "react";
import { Sheet } from "./Sheet";
import { TextArea } from "./Input";
import { Button } from "./Button";
import { SkeletonList } from "./States";
import { buildWhatsAppUrl, formatPhoneDisplay } from "../lib/phone";
import { requestDraftMessage } from "../services/leads";
import type { Lead } from "../types/database";
import "./SheetForm.css";

interface DraftMessageSheetProps {
  lead: Lead | null;
  onClose: () => void;
  onRequestLogFollowup: (lead: Lead) => void;
}

export function DraftMessageSheet({
  lead,
  onClose,
  onRequestLogFollowup,
}: DraftMessageSheetProps) {
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openedWhatsApp, setOpenedWhatsApp] = useState(false);

  const loadDraft = useCallback(async (leadId: string) => {
    setLoading(true);
    setError(null);
    try {
      const text = await requestDraftMessage(leadId);
      setDraft(text);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "মেসেজ তৈরি করা যায়নি। আবার চেষ্টা করুন।",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!lead) {
      setDraft("");
      setError(null);
      setOpenedWhatsApp(false);
      return;
    }
    setOpenedWhatsApp(false);
    void loadDraft(lead.id);
  }, [lead, loadDraft]);

  const handleOpenWhatsApp = () => {
    if (!lead) return;
    const url = buildWhatsAppUrl(lead.phone, draft.trim());
    window.open(url, "_blank", "noopener,noreferrer");
    // Opening WhatsApp never counts as logging a follow-up — prompt the rep instead.
    setOpenedWhatsApp(true);
  };

  return (
    <Sheet
      open={Boolean(lead)}
      title={lead ? `WhatsApp মেসেজ: ${lead.name}` : "WhatsApp মেসেজ"}
      onClose={onClose}
    >
      <div className="sheet-form">
        {lead && (
          <p className="field__hint tabular-nums">
            নম্বর: {formatPhoneDisplay(lead.phone)}
          </p>
        )}

        {loading ? (
          <SkeletonList rows={2} />
        ) : (
          <>
            {error && (
              <div className="sheet-form__error" role="alert">
                <p>{error}</p>
                {lead && (
                  <Button
                    variant="text"
                    onClick={() => void loadDraft(lead.id)}
                  >
                    আবার চেষ্টা করুন
                  </Button>
                )}
              </div>
            )}

            <TextArea
              label="মেসেজ (প্রয়োজনে বদলে নিন)"
              placeholder="আপনার বাংলা ফলো-আপ মেসেজ লিখুন..."
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={4}
            />

            {!openedWhatsApp ? (
              <Button
                variant="primary"
                fullWidth
                disabled={!draft.trim()}
                onClick={handleOpenWhatsApp}
              >
                WhatsApp-এ খুলুন
              </Button>
            ) : (
              <div className="wa-notice" role="status">
                <p className="wa-notice__title">
                  WhatsApp খোলা হয়েছে — এটি ফলো-আপ হিসেবে লগ হয়নি।
                </p>
                <p className="wa-notice__desc">
                  মেসেজ পাঠানো বা কথা বলা শেষ হলে নিচের বাটনে ট্যাপ করে ফলো-আপ লগ
                  করুন।
                </p>
                <div className="sheet-form__actions">
                  {lead && (
                    <Button
                      variant="primary"
                      fullWidth
                      onClick={() => {
                        const target = lead;
                        onClose();
                        onRequestLogFollowup(target);
                      }}
                    >
                      ফলো-আপ লগ করুন
                    </Button>
                  )}
                  <Button variant="secondary" onClick={handleOpenWhatsApp}>
                    আবার খুলুন
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}
