import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AppShell } from "../components/AppShell";
import { Button } from "../components/Button";
import { EmptyState, ErrorState, SkeletonList } from "../components/States";
import { LogFollowupSheet } from "../components/LogFollowupSheet";
import { DraftMessageSheet } from "../components/DraftMessageSheet";
import { VoiceMemoSheet } from "../components/VoiceMemoSheet";
import { asciiToBanglaDigits, formatBDT, STATUS_LABELS } from "../lib/bangla";
import {
  classifyLeadDue,
  formatDhakaDateTime,
  formatDhakaFullDate,
  isActivityOnTime,
} from "../lib/dates";
import { formatPhoneDisplay } from "../lib/phone";
import { fetchOrdersForLead } from "../services/catalog";
import { fetchLeadDetail } from "../services/leads";
import type { LeadWithActivities, OrderWithItems } from "../types/database";
import "./LeadDetailScreen.css";

export function LeadDetailScreen() {
  const { id } = useParams<{ id: string }>();

  const [lead, setLead] = useState<LeadWithActivities | null>(null);
  const [orders, setOrders] = useState<OrderWithItems[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [logOpen, setLogOpen] = useState(false);
  const [draftOpen, setDraftOpen] = useState(false);
  const [memoOpen, setMemoOpen] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [leadData, ordersData] = await Promise.all([
        fetchLeadDetail(id),
        fetchOrdersForLead(id).catch(() => []),
      ]);
      setLead(leadData);
      setOrders(ordersData);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "লিডের তথ্য লোড করা যায়নি।",
      );
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <AppShell>
      <Link to="/" className="detail-back">
        ← ফিরে যান
      </Link>

      {loading ? (
        <SkeletonList rows={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : !lead ? (
        <EmptyState
          title="লিডটি পাওয়া যায়নি"
          description="হয়তো এই লিডটি আপনার অ্যাকাউন্টের অধীনে নয়।"
        />
      ) : (
        <>
          <section className="detail-card" aria-label="লিডের তথ্য">
            <div className="detail-card__top">
              <h1>{lead.name}</h1>
              <span className={`detail-badge detail-badge--${lead.status}`}>
                {STATUS_LABELS[lead.status]}
              </span>
            </div>

            <dl className="detail-grid">
              <div>
                <dt>ফোন নম্বর</dt>
                <dd className="tabular-nums">
                  <a href={`tel:+${lead.phone}`}>
                    {formatPhoneDisplay(lead.phone)}
                  </a>
                </dd>
              </div>

              {lead.status === "open" && lead.next_followup_at && (
                <div>
                  <dt>পরবর্তী ফলো-আপ</dt>
                  <dd className="tabular-nums">
                    {classifyLeadDue(lead.next_followup_at).label} (
                    {formatDhakaFullDate(
                      classifyLeadDue(lead.next_followup_at).dateKey,
                    )}
                    )
                  </dd>
                </div>
              )}

              {lead.budget !== null && (
                <div>
                  <dt>বাজেট</dt>
                  <dd className="tabular-nums">{formatBDT(lead.budget)}</dd>
                </div>
              )}

              {lead.buy_by && (
                <div>
                  <dt>কেনার সম্ভাব্য তারিখ</dt>
                  <dd className="tabular-nums">
                    {formatDhakaFullDate(lead.buy_by)}
                  </dd>
                </div>
              )}
            </dl>

            {lead.note && <p className="detail-note">{lead.note}</p>}

            <div className="detail-actions">
              <Button variant="primary" onClick={() => setLogOpen(true)}>
                ফলো-আপ লগ করুন
              </Button>
              <Button variant="secondary" onClick={() => setMemoOpen(true)}>
                ভয়েস মেমো
              </Button>
              <Button variant="secondary" onClick={() => setDraftOpen(true)}>
                WhatsApp মেসেজ
              </Button>
            </div>
          </section>

          <section className="history-section" aria-label="অর্ডার মেমোসমূহ">
            <h2 className="history-section__title">
              অর্ডার মেমোসমূহ ({asciiToBanglaDigits(orders.length)})
            </h2>
            {orders.length === 0 ? (
              <EmptyState title="এই দোকানের এখনো কোনো অর্ডার মেমো নেই" />
            ) : (
              <ul className="history-list">
                {orders.map((order) => (
                  <li key={order.id} className="history-item">
                    <div className="history-item__meta tabular-nums">
                      <span>{formatDhakaDateTime(order.created_at)}</span>
                      {order.total_amount > 0 && (
                        <strong>{formatBDT(order.total_amount)}</strong>
                      )}
                    </div>
                    {order.order_items.map((item) => (
                      <p key={item.id} className="tabular-nums">
                        • {item.product_name} —{" "}
                        {asciiToBanglaDigits(item.quantity)} {item.unit}
                        {item.line_total !== null
                          ? ` (${formatBDT(item.line_total)})`
                          : ""}
                      </p>
                    ))}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="history-section" aria-label="ফলো-আপ ইতিহাস">
            <h2 className="history-section__title">ফলো-আপ ইতিহাস</h2>
            {lead.activities.length === 0 ? (
              <EmptyState title="এখনো কোনো ফলো-আপ লগ করা হয়নি" />
            ) : (
              <ul className="history-list">
                {lead.activities.map((act) => {
                  const onTime = isActivityOnTime(act.created_at, act.due_at);
                  return (
                    <li key={act.id} className="history-item">
                      <p>{act.note}</p>
                      <div className="history-item__meta tabular-nums">
                        <span>{formatDhakaDateTime(act.created_at)}</span>
                        {onTime !== null && (
                          <span
                            className={
                              onTime
                                ? "history-item__tag--ontime"
                                : "history-item__tag--late"
                            }
                          >
                            {onTime ? "সময়মতো" : "দেরিতে"}
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <LogFollowupSheet
            lead={logOpen ? lead : null}
            onClose={() => setLogOpen(false)}
            onLogged={() => void load()}
          />

          <VoiceMemoSheet
            open={memoOpen}
            initialLead={lead}
            onClose={() => setMemoOpen(false)}
            onSaved={() => void load()}
          />

          <DraftMessageSheet
            lead={draftOpen ? lead : null}
            onClose={() => setDraftOpen(false)}
            onRequestLogFollowup={() => setLogOpen(true)}
          />
        </>
      )}
    </AppShell>
  );
}
