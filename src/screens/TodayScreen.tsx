import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AppShell } from "../components/AppShell";
import { Button } from "../components/Button";
import { LeadRow } from "../components/LeadRow";
import { EmptyState, ErrorState, SkeletonList } from "../components/States";
import { AddLeadSheet } from "../components/AddLeadSheet";
import { DraftMessageSheet } from "../components/DraftMessageSheet";
import { LogFollowupSheet } from "../components/LogFollowupSheet";
import { VoiceMemoSheet } from "../components/VoiceMemoSheet";
import { asciiToBanglaDigits } from "../lib/bangla";
import { classifyLeadDue } from "../lib/dates";
import { fetchOpenLeads } from "../services/leads";
import type { Lead } from "../types/database";
import "./TodayScreen.css";

export function TodayScreen() {
  const navigate = useNavigate();

  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [memoOpen, setMemoOpen] = useState(false);
  const [draftLead, setDraftLead] = useState<Lead | null>(null);
  const [logLead, setLogLead] = useState<Lead | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchOpenLeads();
      setLeads(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "ফলো-আপ তালিকা লোড করা যায়নি।",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const groups = useMemo(() => {
    const overdue: Lead[] = [];
    const today: Lead[] = [];
    const upcoming: Lead[] = [];

    for (const lead of leads) {
      if (!lead.next_followup_at) continue;
      const due = classifyLeadDue(lead.next_followup_at);
      if (due.bucket === "overdue") overdue.push(lead);
      else if (due.bucket === "today") today.push(lead);
      else if (due.bucket === "upcoming") upcoming.push(lead);
    }

    return { overdue, today, upcoming };
  }, [leads]);

  const totalShown =
    groups.overdue.length + groups.today.length + groups.upcoming.length;

  return (
    <AppShell>
      <div className="screen-header">
        <h1 className="screen-header__title">আজকের ফলো-আপ</h1>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <Button variant="secondary" onClick={() => setMemoOpen(true)}>
            ভয়েস মেমো
          </Button>
          <Button variant="primary" onClick={() => setAddOpen(true)}>
            + নতুন লিড
          </Button>
        </div>
      </div>

      {loading ? (
        <SkeletonList rows={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : totalShown === 0 ? (
        <EmptyState
          title="আজ কোনো ফলো-আপ বাকি নেই"
          description="নতুন কোনো সম্ভাব্য ক্রেতা থাকলে এখনই যোগ করুন।"
          actionLabel="+ নতুন লিড"
          onAction={() => setAddOpen(true)}
        />
      ) : (
        <div className="rail-groups">
          {groups.overdue.length > 0 && (
            <section
              className="rail-group rail-group--overdue"
              aria-label="বাকি পড়ে আছে"
            >
              <div className="rail-group__header">
                <h2 className="rail-group__title tabular-nums">
                  বাকি পড়ে আছে ({asciiToBanglaDigits(groups.overdue.length)})
                </h2>
              </div>
              <div className="rail-group__list">
                {groups.overdue.map((lead) => (
                  <LeadRow
                    key={lead.id}
                    lead={lead}
                    onOpenDetail={(l) => navigate(`/leads/${l.id}`)}
                    onDraftWhatsApp={(l) => setDraftLead(l)}
                  />
                ))}
              </div>
            </section>
          )}

          {groups.today.length > 0 && (
            <section className="rail-group rail-group--today" aria-label="আজ">
              <div className="rail-group__header">
                <h2 className="rail-group__title tabular-nums">
                  আজ ({asciiToBanglaDigits(groups.today.length)})
                </h2>
              </div>
              <div className="rail-group__list">
                {groups.today.map((lead) => (
                  <LeadRow
                    key={lead.id}
                    lead={lead}
                    onOpenDetail={(l) => navigate(`/leads/${l.id}`)}
                    onDraftWhatsApp={(l) => setDraftLead(l)}
                  />
                ))}
              </div>
            </section>
          )}

          {groups.upcoming.length > 0 && (
            <section
              className="rail-group rail-group--upcoming"
              aria-label="আগামী ৭ দিন"
            >
              <div className="rail-group__header">
                <h2 className="rail-group__title tabular-nums">
                  আগামী ৭ দিন ({asciiToBanglaDigits(groups.upcoming.length)})
                </h2>
              </div>
              <div className="rail-group__list">
                {groups.upcoming.map((lead) => (
                  <LeadRow
                    key={lead.id}
                    lead={lead}
                    onOpenDetail={(l) => navigate(`/leads/${l.id}`)}
                    onDraftWhatsApp={(l) => setDraftLead(l)}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      <AddLeadSheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onCreated={() => void load()}
      />

      <VoiceMemoSheet
        open={memoOpen}
        onClose={() => setMemoOpen(false)}
        onSaved={() => void load()}
      />

      <DraftMessageSheet
        lead={draftLead}
        onClose={() => setDraftLead(null)}
        onRequestLogFollowup={(l) => setLogLead(l)}
      />

      <LogFollowupSheet
        lead={logLead}
        onClose={() => setLogLead(null)}
        onLogged={() => void load()}
      />
    </AppShell>
  );
}
