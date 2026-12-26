import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { AppShell } from "../components/AppShell";
import { Button } from "../components/Button";
import { Input } from "../components/Input";
import { EmptyState, ErrorState, SkeletonList } from "../components/States";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { asciiToBanglaDigits, formatBDT } from "../lib/bangla";
import { formatDhakaDateTime } from "../lib/dates";
import { computeTeamMetrics } from "../lib/metrics";
import { fetchRecentOrders14d } from "../services/catalog";
import {
  clearGeminiApiKey,
  fetchTeamData,
  getGeminiKeyStatus,
  saveGeminiApiKey,
  type GeminiKeyStatus,
} from "../services/leads";
import type { Activity, Lead, Order, Profile } from "../types/database";
import "./TeamScreen.css";

export function TeamScreen() {
  const { isManager, loading: authLoading } = useAuth();
  const { showToast } = useToast();

  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [keyStatus, setKeyStatus] = useState<GeminiKeyStatus | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [keyError, setKeyError] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState(false);

  const loadKeyStatus = useCallback(async () => {
    try {
      const status = await getGeminiKeyStatus();
      setKeyStatus(status);
    } catch {
      setKeyStatus(null);
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [data, recentOrders] = await Promise.all([
        fetchTeamData(),
        fetchRecentOrders14d().catch(() => []),
      ]);
      setProfiles(data.profiles);
      setLeads(data.leads);
      setActivities(data.activities);
      setOrders(recentOrders);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "টিমের তথ্য লোড করা যায়নি।",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isManager) {
      void load();
      void loadKeyStatus();
    }
  }, [isManager, load, loadKeyStatus]);

  const metrics = useMemo(
    () => computeTeamMetrics(profiles, leads, activities, new Date(), orders),
    [profiles, leads, activities, orders],
  );

  const handleSaveKey = async (e: FormEvent) => {
    e.preventDefault();
    setKeyError(null);

    const trimmed = apiKeyInput.trim();
    if (trimmed.length < 10) {
      setKeyError("সঠিক Gemini API Key দিন (কমপক্ষে ১০ অক্ষর)");
      return;
    }

    setSavingKey(true);
    try {
      await saveGeminiApiKey(trimmed);
      setApiKeyInput("");
      await loadKeyStatus();
      showToast("API Key সেভ হয়েছে");
    } catch (err) {
      setKeyError(
        err instanceof Error ? err.message : "Gemini API Key সেভ করা যায়নি।",
      );
    } finally {
      setSavingKey(false);
    }
  };

  const handleClearKey = async () => {
    setKeyError(null);
    setSavingKey(true);
    try {
      await clearGeminiApiKey();
      await loadKeyStatus();
      showToast("API Key মুছে ফেলা হয়েছে");
    } catch (err) {
      setKeyError(
        err instanceof Error ? err.message : "Gemini API Key মুছে ফেলা যায়নি।",
      );
    } finally {
      setSavingKey(false);
    }
  };

  if (!authLoading && !isManager) {
    return <Navigate to="/" replace />;
  }

  return (
    <AppShell wide>
      <div className="team-header">
        <h1>টিম ফলো-আপ</h1>
        <p className="team-header__sub">
          প্রতিটি সেলস রেপ-এর বাকি ফলো-আপ ও গত ১৪ দিনের সময়মতো ফলো-আপের হার
        </p>
      </div>

      {loading ? (
        <SkeletonList rows={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : metrics.length === 0 ? (
        <EmptyState title="কোনো টিম সদস্য পাওয়া যায়নি" />
      ) : (
        <div className="team-table-wrap">
          <table className="team-table">
            <thead>
              <tr>
                <th scope="col">সেলস রেপ</th>
                <th scope="col" className="team-table__num">
                  বাকি পড়ে আছে
                </th>
                <th scope="col" className="team-table__num">
                  সময়মতো (১৪ দিন)
                </th>
                <th scope="col" className="team-table__num">
                  মেমো (১৪ দিন)
                </th>
              </tr>
            </thead>
            <tbody>
              {metrics.map((row) => (
                <tr key={row.profile.id}>
                  <td>
                    <span className="team-rep__name">
                      {row.profile.full_name || "নাম যুক্ত নেই"}
                    </span>
                    {row.profile.role === "manager" && (
                      <span className="team-rep__role">ম্যানেজার</span>
                    )}
                  </td>
                  <td className="team-table__num tabular-nums">
                    <span
                      className={
                        row.overdueCount > 0
                          ? "team-overdue--late"
                          : "team-overdue--ok"
                      }
                    >
                      {row.overdueCount > 0
                        ? `${asciiToBanglaDigits(row.overdueCount)}টি বাকি`
                        : "০ বাকি"}
                    </span>
                  </td>
                  <td className="team-table__num tabular-nums">
                    {row.onTimePercent !== null ? (
                      <>
                        <strong>
                          {asciiToBanglaDigits(row.onTimePercent)}%
                        </strong>
                        <span className="team-ontime__detail">
                          {asciiToBanglaDigits(row.onTimeCount)}/
                          {asciiToBanglaDigits(row.totalLogged14d)}
                        </span>
                      </>
                    ) : (
                      <span>—</span>
                    )}
                  </td>
                  <td className="team-table__num tabular-nums">
                    {(row.orderCount14d ?? 0) > 0 ? (
                      <>
                        <strong>
                          {asciiToBanglaDigits(row.orderCount14d ?? 0)}টি
                        </strong>
                        {(row.orderValue14d ?? 0) > 0 && (
                          <span className="team-ontime__detail">
                            {formatBDT(row.orderValue14d ?? 0)}
                          </span>
                        )}
                      </>
                    ) : (
                      <span>—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <section className="team-settings" aria-label="AI সেটিংস">
        <div className="team-settings__head">
          <h2>AI সেটিংস (Gemini API Key)</h2>
          {keyStatus && (
            <span
              className={`team-settings__status ${
                keyStatus.configured
                  ? "team-settings__status--ok"
                  : "team-settings__status--missing"
              }`}
            >
              {keyStatus.configured
                ? `সেট করা আছে (••••${keyStatus.last4 ?? ""})`
                : "সেট করা হয়নি"}
            </span>
          )}
        </div>

        <p className="team-settings__desc">
          শুধু ম্যানেজার এখানে Gemini API Key সেট করতে পারবেন। সেভ করার পর এটি
          শুধু সার্ভারে WhatsApp মেসেজ ড্রাফট তৈরির জন্য ব্যবহৃত হবে—সেলস
          রেপরা কখনোই Key দেখতে পারবে না।
          {keyStatus?.configured && keyStatus.updated_at
            ? ` সর্বশেষ আপডেট: ${formatDhakaDateTime(keyStatus.updated_at)}।`
            : ""}
        </p>

        <form className="team-settings__form" onSubmit={handleSaveKey} noValidate>
          <Input
            label="Gemini API Key"
            type="password"
            autoComplete="off"
            placeholder="AIza..."
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
            error={keyError}
          />
          <div className="team-settings__actions">
            <Button type="submit" variant="primary" loading={savingKey}>
              API Key সেভ করুন
            </Button>
            {keyStatus?.configured && (
              <Button
                type="button"
                variant="secondary"
                disabled={savingKey}
                onClick={() => void handleClearKey()}
              >
                মুছে ফেলুন
              </Button>
            )}
          </div>
        </form>
      </section>
    </AppShell>
  );
}
