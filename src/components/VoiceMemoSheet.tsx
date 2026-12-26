import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Sheet } from "./Sheet";
import { Button } from "./Button";
import { Input } from "./Input";
import { DateChips } from "./DateChips";
import { VoiceTextArea } from "./VoiceTextArea";
import {
  asciiToBanglaDigits,
  banglaToAsciiDigits,
  formatBDT,
} from "../lib/bangla";
import { addDhakaDays, dhakaDateAtTenAM, getDhakaDateKey } from "../lib/dates";
import { buildWhatsAppUrl } from "../lib/phone";
import {
  createOrderMemo,
  fetchProducts,
  parseVoiceMemo,
} from "../services/catalog";
import { fetchAllLeads, logFollowup } from "../services/leads";
import { useToast } from "../context/ToastContext";
import type { Lead, OrderWithItems, Product } from "../types/database";
import "./SheetForm.css";
import "./VoiceMemoSheet.css";

interface MemoDraftRow {
  uid: string;
  product_id: string | null;
  product_name: string;
  quantity: string;
  unit: string;
  unit_price: string;
  matched: boolean;
}

interface VoiceMemoSheetProps {
  open: boolean;
  initialLead?: Lead | null;
  onClose: () => void;
  onSaved: () => void;
}

const UNITS = ["পিস", "কার্টন", "প্যাকেট", "কেজি", "ডজন", "লিটার", "বক্স"];

function parseNumeric(raw: string): number | null {
  const ascii = banglaToAsciiDigits(raw).replace(/,/g, "").trim();
  if (!ascii) return null;
  const num = Number(ascii);
  return Number.isFinite(num) ? num : null;
}

function buildMemoShareText(order: OrderWithItems): string {
  const lines = [`অর্ডার মেমো — ${order.shop_name}`];
  order.order_items.forEach((item, idx) => {
    const qtyStr = asciiToBanglaDigits(item.quantity);
    const pricePart =
      item.line_total !== null ? ` — ${formatBDT(item.line_total)}` : "";
    lines.push(
      `${asciiToBanglaDigits(idx + 1)}. ${item.product_name} (${qtyStr} ${item.unit})${pricePart}`,
    );
  });
  if (order.total_amount > 0) {
    lines.push(`মোট: ${formatBDT(order.total_amount)}`);
  }
  return lines.join("\n");
}

export function VoiceMemoSheet({
  open,
  initialLead = null,
  onClose,
  onSaved,
}: VoiceMemoSheetProps) {
  const { showToast } = useToast();

  const [products, setProducts] = useState<Product[]>([]);
  const [shops, setShops] = useState<Lead[]>([]);

  const [transcript, setTranscript] = useState("");
  const [selectedLeadId, setSelectedLeadId] = useState<string>("");
  const [shopName, setShopName] = useState("");
  const [items, setItems] = useState<MemoDraftRow[]>([]);
  const [nextFollowupAt, setNextFollowupAt] = useState("");

  const [parsing, setParsing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedOrder, setSavedOrder] = useState<OrderWithItems | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSavedOrder(null);
    if (initialLead) {
      setSelectedLeadId(initialLead.id);
      setShopName(initialLead.name);
    } else {
      setSelectedLeadId("");
      setShopName("");
    }
    setTranscript("");
    setItems([]);
    setNextFollowupAt("");

    Promise.all([
      fetchProducts(true).catch(() => []),
      fetchAllLeads({ status: "all", search: "" }).catch(() => []),
    ]).then(([prods, leads]) => {
      setProducts(prods);
      setShops(leads);
    });
  }, [open, initialLead]);

  const productById = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products],
  );

  const selectedShop = useMemo(
    () => shops.find((s) => s.id === selectedLeadId) ?? initialLead ?? null,
    [shops, selectedLeadId, initialLead],
  );

  const grandTotal = useMemo(() => {
    return items.reduce((sum, row) => {
      const q = parseNumeric(row.quantity) ?? 0;
      const p = parseNumeric(row.unit_price) ?? 0;
      return sum + (q > 0 && p >= 0 ? q * p : 0);
    }, 0);
  }, [items]);

  const handleParseWithAI = async () => {
    setError(null);
    if (!transcript.trim()) {
      setError("আগে ভয়েসে বা লিখে অর্ডারের কথা দিন।");
      return;
    }

    setParsing(true);
    try {
      const parsed = await parseVoiceMemo(
        transcript,
        selectedLeadId || initialLead?.id || null,
      );

      if (parsed.matched_lead_id) {
        setSelectedLeadId(parsed.matched_lead_id);
        const found = shops.find((s) => s.id === parsed.matched_lead_id);
        setShopName(parsed.shop_name || found?.name || shopName);
      } else if (parsed.shop_name) {
        setShopName(parsed.shop_name);
      }

      if (parsed.items.length > 0) {
        setItems(
          parsed.items.map((item, idx) => ({
            uid: `${Date.now()}-${idx}`,
            product_id: item.product_id,
            product_name: item.product_name,
            quantity: String(item.quantity),
            unit: item.unit || "পিস",
            unit_price: item.unit_price !== null ? String(item.unit_price) : "",
            matched: item.matched,
          })),
        );
      }

      if (parsed.next_followup_days !== null) {
        setNextFollowupAt(
          dhakaDateAtTenAM(
            addDhakaDays(getDhakaDateKey(), parsed.next_followup_days),
          ),
        );
      }

      showToast("AI মেমো তৈরি করেছে — দেখে সেভ করুন");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "AI দিয়ে মেমো তৈরি করা যায়নি।",
      );
    } finally {
      setParsing(false);
    }
  };

  const addEmptyRow = () => {
    const first = products[0];
    setItems((prev) => [
      ...prev,
      {
        uid: `${Date.now()}-${Math.random()}`,
        product_id: first ? first.id : null,
        product_name: first ? first.name : "",
        quantity: "1",
        unit: first ? first.unit : "পিস",
        unit_price:
          first && first.unit_price !== null ? String(first.unit_price) : "",
        matched: Boolean(first),
      },
    ]);
  };

  const updateRow = (uid: string, patch: Partial<MemoDraftRow>) => {
    setItems((prev) =>
      prev.map((row) => (row.uid === uid ? { ...row, ...patch } : row)),
    );
  };

  const handleSelectCatalogProduct = (uid: string, nextProductId: string) => {
    if (nextProductId === "__custom__") {
      updateRow(uid, { product_id: null, matched: false });
      return;
    }
    const prod = productById.get(nextProductId);
    if (!prod) return;
    updateRow(uid, {
      product_id: prod.id,
      product_name: prod.name,
      unit: prod.unit || "পিস",
      unit_price: prod.unit_price !== null ? String(prod.unit_price) : "",
      matched: true,
    });
  };

  const removeRow = (uid: string) => {
    setItems((prev) => prev.filter((row) => row.uid !== uid));
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!shopName.trim()) {
      setError("দোকানের নাম লিখুন বা তালিকা থেকে বাছাই করুন।");
      return;
    }

    const validItems = items
      .map((row) => {
        const qty = parseNumeric(row.quantity);
        const price = parseNumeric(row.unit_price);
        if (!row.product_name.trim() || qty === null || qty <= 0) return null;
        return {
          product_id: row.product_id,
          product_name: row.product_name.trim(),
          quantity: qty,
          unit: row.unit || "পিস",
          unit_price: price !== null && price >= 0 ? price : null,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (validItems.length === 0 && !nextFollowupAt) {
      setError("কমপক্ষে ১টি প্রোডাক্ট অথবা পরবর্তী ফলো-আপ তারিখ দিন।");
      return;
    }

    setSubmitting(true);
    try {
      let created: OrderWithItems | null = null;
      if (validItems.length > 0) {
        created = await createOrderMemo({
          lead_id: selectedLeadId || null,
          shop_name: shopName.trim(),
          raw_note: transcript.trim(),
          items: validItems,
        });
      }

      if (selectedLeadId && nextFollowupAt) {
        const summaryNote =
          validItems.length > 0
            ? `অর্ডার মেমো (${asciiToBanglaDigits(validItems.length)}টি আইটেম)${transcript.trim() ? `: ${transcript.trim()}` : ""}`
            : transcript.trim() || "ভয়েস ফলো-আপ";
        await logFollowup({
          leadId: selectedLeadId,
          note: summaryNote,
          nextFollowupAt,
          status: "open",
        });
      }

      showToast(created ? "মেমো সেভ হয়েছে" : "ফলো-আপ লগ হয়েছে");
      onSaved();

      if (created) {
        setSavedOrder(created);
      } else {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "মেমো সেভ করা যায়নি।");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyMemo = async () => {
    if (!savedOrder) return;
    try {
      await navigator.clipboard.writeText(buildMemoShareText(savedOrder));
      showToast("মেমো কপি হয়েছে");
    } catch {
      showToast("কপি করা যায়নি");
    }
  };

  return (
    <Sheet open={open} title="AI ভয়েস অর্ডার মেমো" onClose={onClose}>
      {savedOrder ? (
        <div className="sheet-form">
          <div className="wa-notice" role="status">
            <p className="wa-notice__title">
              মেমো সেভ হয়েছে — {savedOrder.shop_name}
            </p>
            <p className="wa-notice__desc">
              {asciiToBanglaDigits(savedOrder.order_items.length)}টি প্রোডাক্ট
              {savedOrder.total_amount > 0
                ? ` · মোট ${formatBDT(savedOrder.total_amount)}`
                : ""}
            </p>
          </div>

          <div className="sheet-form__actions">
            {selectedShop?.phone && (
              <Button
                variant="primary"
                fullWidth
                onClick={() => {
                  const url = buildWhatsAppUrl(
                    selectedShop.phone,
                    buildMemoShareText(savedOrder),
                  );
                  window.open(url, "_blank", "noopener,noreferrer");
                }}
              >
                WhatsApp-এ মেমো পাঠান
              </Button>
            )}
            <Button variant="secondary" onClick={() => void handleCopyMemo()}>
              কপি করুন
            </Button>
          </div>

          <Button variant="text" fullWidth onClick={onClose}>
            বন্ধ করুন
          </Button>
        </div>
      ) : (
        <form className="sheet-form" onSubmit={handleSave} noValidate>
          {error && (
            <div className="sheet-form__error" role="alert">
              {error}
            </div>
          )}

          <VoiceTextArea
            label="ভয়েসে অর্ডার বা দোকানের কথা বলুন"
            placeholder="যেমন: রহিম স্টোর — প্রাণ ম্যাংগো জুস ২৪ পিস, চিনিগুড়া চাল ৫ প্যাকেট, ৩ দিন পর আবার যাব"
            value={transcript}
            onChange={setTranscript}
            disabled={parsing || submitting}
            enableShortcut={open}
          />

          <Button
            type="button"
            variant="secondary"
            fullWidth
            loading={parsing}
            disabled={!transcript.trim() || submitting}
            onClick={() => void handleParseWithAI()}
          >
            ✨ AI দিয়ে মেমো বানান
          </Button>

          {shops.length > 0 && (
            <div className="field">
              <label className="field__label" htmlFor="memo-shop-select">
                দোকান বাছাই করুন (ঐচ্ছিক)
              </label>
              <select
                id="memo-shop-select"
                className="field__control"
                value={selectedLeadId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedLeadId(id);
                  const found = shops.find((s) => s.id === id);
                  if (found) setShopName(found.name);
                }}
              >
                <option value="">— নতুন / তালিকাভুক্ত নয় —</option>
                {shops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <Input
            label="দোকানের নাম (মেমোতে থাকবে)"
            placeholder="যেমন: রহিম স্টোর"
            value={shopName}
            onChange={(e) => setShopName(e.target.value)}
            required
          />

          <div className="memo-items">
            <div className="voice-note__bar">
              <span className="field__label">
                প্রোডাক্ট লিস্ট ({asciiToBanglaDigits(items.length)})
              </span>
              <Button type="button" variant="text" onClick={addEmptyRow}>
                + প্রোডাক্ট যোগ করুন
              </Button>
            </div>

            {items.map((row) => {
              const matchedProd = row.product_id
                ? productById.get(row.product_id)
                : null;
              const qtyNum = parseNumeric(row.quantity) ?? 0;
              const priceNum = parseNumeric(row.unit_price);
              const lineTotal =
                priceNum !== null && qtyNum > 0 ? qtyNum * priceNum : null;

              return (
                <div key={row.uid} className="memo-item-card">
                  <div className="memo-item-card__head">
                    {matchedProd?.image_url && (
                      <img
                        src={matchedProd.image_url}
                        alt={matchedProd.name}
                        className="memo-item-card__thumb"
                      />
                    )}
                    <select
                      className="memo-item-card__select"
                      aria-label="প্রোডাক্ট বাছাই"
                      value={row.product_id ?? "__custom__"}
                      onChange={(e) =>
                        handleSelectCatalogProduct(row.uid, e.target.value)
                      }
                    >
                      <option value="__custom__">কাস্টম প্রোডাক্ট</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                          {p.unit_price !== null
                            ? ` (${formatBDT(p.unit_price)})`
                            : ""}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="memo-item-card__remove"
                      aria-label="প্রোডাক্ট মুছুন"
                      onClick={() => removeRow(row.uid)}
                    >
                      ×
                    </button>
                  </div>

                  {row.product_id === null && (
                    <input
                      type="text"
                      className="memo-item-card__input"
                      placeholder="প্রোডাক্টের নাম লিখুন"
                      value={row.product_name}
                      onChange={(e) =>
                        updateRow(row.uid, { product_name: e.target.value })
                      }
                    />
                  )}

                  <div className="memo-item-card__nums">
                    <div>
                      <span className="memo-item-card__mini-label">পরিমাণ</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        className="memo-item-card__input tabular-nums"
                        value={row.quantity}
                        onChange={(e) =>
                          updateRow(row.uid, { quantity: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <span className="memo-item-card__mini-label">ইউনিট</span>
                      <select
                        className="memo-item-card__input"
                        value={row.unit}
                        onChange={(e) =>
                          updateRow(row.uid, { unit: e.target.value })
                        }
                      >
                        {UNITS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <span className="memo-item-card__mini-label">দাম (৳)</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        className="memo-item-card__input tabular-nums"
                        placeholder="০"
                        value={row.unit_price}
                        onChange={(e) =>
                          updateRow(row.uid, { unit_price: e.target.value })
                        }
                      />
                    </div>
                  </div>

                  <div className="memo-item-card__foot tabular-nums">
                    <span
                      className={
                        row.matched ? "memo-item-card__matched" : undefined
                      }
                    >
                      {row.matched ? "✓ ক্যাটালগ ম্যাচ" : "কাস্টম আইটেম"}
                    </span>
                    {lineTotal !== null && (
                      <strong>{formatBDT(lineTotal)}</strong>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {grandTotal > 0 && (
            <div className="memo-total tabular-nums">
              <span>মোট বিল</span>
              <span className="memo-total__amount">{formatBDT(grandTotal)}</span>
            </div>
          )}

          {selectedLeadId && (
            <DateChips
              label="পরবর্তী ফলো-আপ (ঐচ্ছিক)"
              value={nextFollowupAt}
              onChange={setNextFollowupAt}
            />
          )}

          <div className="sheet-form__actions">
            <Button
              type="submit"
              variant="primary"
              fullWidth
              loading={submitting}
              disabled={parsing}
            >
              মেমো সেভ করুন
            </Button>
          </div>
        </form>
      )}
    </Sheet>
  );
}
