import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AppShell } from "../components/AppShell";
import { Button } from "../components/Button";
import { Input } from "../components/Input";
import { LeadRow } from "../components/LeadRow";
import { EmptyState, ErrorState, SkeletonList } from "../components/States";
import { AddLeadSheet } from "../components/AddLeadSheet";
import { DraftMessageSheet } from "../components/DraftMessageSheet";
import { LogFollowupSheet } from "../components/LogFollowupSheet";
import { fetchAllLeads } from "../services/leads";
import type { Lead, LeadStatus } from "../types/database";
import "./AllLeadsScreen.css";

type StatusFilter = "all" | LeadStatus;

const FILTERS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "সব" },
  { value: "open", label: "খোলা" },
  { value: "won", label: "জিতেছি" },
  { value: "lost", label: "হারিয়েছি" },
];

export function AllLeadsScreen() {
  const navigate = useNavigate();

  const [status, setStatus] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [draftLead, setDraftLead] = useState<Lead | null>(null);
  const [logLead, setLogLead] = useState<Lead | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAllLeads({ status, search });
      setLeads(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "লিডের তালিকা লোড করা যায়নি।",
      );
    } finally {
      setLoading(false);
    }
  }, [status, search]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <AppShell>
      <div className="screen-header">
        <h1 className="screen-header__title">সব লিড</h1>
        <Button variant="primary" onClick={() => setAddOpen(true)}>
          + নতুন লিড
        </Button>
      </div>

      <div className="leads-controls">
        <Input
          label="খুঁজুন"
          type="search"
          placeholder="নাম বা ফোন নম্বর লিখুন..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <div className="filter-chips" role="group" aria-label="অবস্থা অনুযায়ী বাছাই">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              className={`filter-chip ${status === f.value ? "filter-chip--active" : ""}`}
              aria-pressed={status === f.value}
              onClick={() => setStatus(f.value)}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <SkeletonList rows={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : leads.length === 0 ? (
        <EmptyState
          title="কোনো লিড পাওয়া যায়নি"
          description={
            search.trim()
              ? "অন্য নাম বা ফোন নম্বর দিয়ে খুঁজে দেখুন।"
              : "নতুন লিড যোগ করতে নিচের বাটনে ট্যাপ করুন।"
          }
          actionLabel={!search.trim() ? "+ নতুন লিড" : undefined}
          onAction={!search.trim() ? () => setAddOpen(true) : undefined}
        />
      ) : (
        <div className="leads-list">
          {leads.map((lead) => (
            <LeadRow
              key={lead.id}
              lead={lead}
              onOpenDetail={(l) => navigate(`/leads/${l.id}`)}
              onDraftWhatsApp={(l) => setDraftLead(l)}
            />
          ))}
        </div>
      )}

      <AddLeadSheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onCreated={() => void load()}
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
