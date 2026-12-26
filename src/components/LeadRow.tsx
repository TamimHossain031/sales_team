import type { Lead } from "../types/database";
import { STATUS_LABELS } from "../lib/bangla";
import { classifyLeadDue } from "../lib/dates";
import { formatPhoneDisplay } from "../lib/phone";
import "./LeadRow.css";

interface LeadRowProps {
  lead: Lead;
  onOpenDetail: (lead: Lead) => void;
  onDraftWhatsApp: (lead: Lead) => void;
}

export function LeadRow({
  lead,
  onOpenDetail,
  onDraftWhatsApp,
}: LeadRowProps) {
  let metaText = STATUS_LABELS[lead.status];
  let metaTone: string = lead.status;

  if (lead.status === "open" && lead.next_followup_at) {
    const due = classifyLeadDue(lead.next_followup_at);
    metaText = due.label;
    metaTone = due.bucket;
  }

  return (
    <div className="lead-row">
      <button
        type="button"
        className="lead-row__main"
        onClick={() => onOpenDetail(lead)}
      >
        <span className="lead-row__top">
          <span className="lead-row__name">{lead.name}</span>
          <span className={`lead-row__meta lead-row__meta--${metaTone} tabular-nums`}>
            {metaText}
          </span>
        </span>
        <span className="lead-row__note">
          {lead.note || formatPhoneDisplay(lead.phone)}
        </span>
      </button>

      <button
        type="button"
        className="lead-row__wa"
        aria-label={`${lead.name}-কে WhatsApp মেসেজ`}
        onClick={(e) => {
          e.stopPropagation();
          onDraftWhatsApp(lead);
        }}
      >
        WhatsApp
      </button>
    </div>
  );
}
