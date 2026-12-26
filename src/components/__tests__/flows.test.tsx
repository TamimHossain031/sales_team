import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ToastProvider } from "../../context/ToastContext";
import { AddLeadSheet } from "../AddLeadSheet";
import { LogFollowupSheet } from "../LogFollowupSheet";
import { DraftMessageSheet } from "../DraftMessageSheet";
import { AppShell } from "../AppShell";
import { TeamScreen } from "../../screens/TeamScreen";
import { VoiceMemoSheet } from "../VoiceMemoSheet";
import type { Lead } from "../../types/database";

const createLeadMock = vi.fn();
const logFollowupMock = vi.fn();
const requestDraftMessageMock = vi.fn();
const fetchTeamDataMock = vi.fn();
const fetchAllLeadsMock = vi.fn().mockResolvedValue([]);
const getGeminiKeyStatusMock = vi.fn();
const saveGeminiApiKeyMock = vi.fn();
const clearGeminiApiKeyMock = vi.fn();

const fetchProductsMock = vi.fn().mockResolvedValue([]);
const fetchRecentOrders14dMock = vi.fn().mockResolvedValue([]);
const parseVoiceMemoMock = vi.fn();
const createOrderMemoMock = vi.fn();

vi.mock("../../services/leads", () => ({
  createLead: (...args: unknown[]) => createLeadMock(...args),
  logFollowup: (...args: unknown[]) => logFollowupMock(...args),
  requestDraftMessage: (...args: unknown[]) => requestDraftMessageMock(...args),
  fetchTeamData: (...args: unknown[]) => fetchTeamDataMock(...args),
  fetchAllLeads: (...args: unknown[]) => fetchAllLeadsMock(...args),
  getGeminiKeyStatus: (...args: unknown[]) => getGeminiKeyStatusMock(...args),
  saveGeminiApiKey: (...args: unknown[]) => saveGeminiApiKeyMock(...args),
  clearGeminiApiKey: (...args: unknown[]) => clearGeminiApiKeyMock(...args),
}));

vi.mock("../../services/catalog", () => ({
  fetchProducts: (...args: unknown[]) => fetchProductsMock(...args),
  fetchRecentOrders14d: (...args: unknown[]) => fetchRecentOrders14dMock(...args),
  parseVoiceMemo: (...args: unknown[]) => parseVoiceMemoMock(...args),
  createOrderMemo: (...args: unknown[]) => createOrderMemoMock(...args),
}));

const authState = {
  isManager: false,
  loading: false,
  signOut: vi.fn(),
};

vi.mock("../../context/AuthContext", () => ({
  useAuth: () => authState,
}));

const sampleLead: Lead = {
  id: "lead-1",
  owner_id: "rep-1",
  name: "রহিম ট্রেডার্স",
  phone: "8801712345678",
  note: "দাম জানতে চেয়েছে",
  budget: 50000,
  buy_by: null,
  status: "open",
  next_followup_at: "2026-12-26T10:00:00+06:00",
  created_at: "2026-12-20T10:00:00+06:00",
};

describe("Core UI flows", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.isManager = false;
  });

  it("normalizes Bangla phone digits in AddLeadSheet and preserves text on error", async () => {
    const user = userEvent.setup();
    createLeadMock.mockRejectedValueOnce(new Error("সার্ভার এরর"));

    render(
      <ToastProvider>
        <AddLeadSheet open onClose={vi.fn()} onCreated={vi.fn()} />
      </ToastProvider>,
    );

    await user.type(screen.getByLabelText("নাম"), "সালমান এন্টারপ্রাইজ");
    await user.type(screen.getByLabelText("ফোন নম্বর"), "০১৭১২৩৪৫৬৭৮");
    await user.type(screen.getByLabelText("এক লাইনের নোট"), "ক্যাটালগ চেয়েছে");

    // Expand "আরও তথ্য"
    await user.click(screen.getByRole("button", { name: "+ আরও তথ্য" }));
    await user.type(screen.getByLabelText("বাজেট (টাকা)"), "২৫০০০");

    await user.click(screen.getByRole("button", { name: "সেভ করুন" }));

    await waitFor(() => {
      expect(createLeadMock).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "সালমান এন্টারপ্রাইজ",
          phone: "8801712345678",
          note: "ক্যাটালগ চেয়েছে",
          budget: 25000,
        }),
      );
    });

    // Keeps typed text on error per DESIGN.md
    expect(screen.getByRole("alert")).toHaveTextContent("সার্ভার এরর");
    expect(screen.getByLabelText("নাম")).toHaveValue("সালমান এন্টারপ্রাইজ");
  });

  it("closes Sheet on Escape key", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(
      <ToastProvider>
        <AddLeadSheet open onClose={onClose} onCreated={vi.fn()} />
      </ToastProvider>,
    );

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("allows logging won/lost without a next date and calls log_followup", async () => {
    const user = userEvent.setup();
    logFollowupMock.mockResolvedValueOnce(undefined);
    const onLogged = vi.fn();

    render(
      <ToastProvider>
        <LogFollowupSheet
          lead={sampleLead}
          onClose={vi.fn()}
          onLogged={onLogged}
        />
      </ToastProvider>,
    );

    await user.type(
      screen.getByLabelText("কী কথা হয়েছে?"),
      "অর্ডার কনফার্ম হয়েছে",
    );
    await user.click(screen.getByRole("button", { name: "জিতেছি" }));
    await user.click(screen.getByRole("button", { name: "লগ করুন" }));

    await waitFor(() => {
      expect(logFollowupMock).toHaveBeenCalledWith({
        leadId: "lead-1",
        note: "অর্ডার কনফার্ম হয়েছে",
        nextFollowupAt: null,
        status: "won",
      });
    });
    expect(onLogged).toHaveBeenCalledTimes(1);
  });

  it("opens wa.me with edited Bangla draft and prompts to log follow-up", async () => {
    const user = userEvent.setup();
    requestDraftMessageMock.mockResolvedValueOnce("আসসালামু আলাইকুম রহিম ভাই");
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    const onRequestLog = vi.fn();

    render(
      <DraftMessageSheet
        lead={sampleLead}
        onClose={vi.fn()}
        onRequestLogFollowup={onRequestLog}
      />,
    );

    const textarea = await screen.findByLabelText("মেসেজ (প্রয়োজনে বদলে নিন)");
    expect(textarea).toHaveValue("আসসালামু আলাইকুম রহিম ভাই");

    await user.click(screen.getByRole("button", { name: "WhatsApp-এ খুলুন" }));

    expect(openSpy).toHaveBeenCalledWith(
      `https://wa.me/8801712345678?text=${encodeURIComponent("আসসালামু আলাইকুম রহিম ভাই")}`,
      "_blank",
      "noopener,noreferrer",
    );

    // Must not auto-log; shows prompt to log follow-up
    expect(logFollowupMock).not.toHaveBeenCalled();
    expect(
      screen.getByText(/WhatsApp খোলা হয়েছে — এটি ফলো-আপ হিসেবে লগ হয়নি/),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "ফলো-আপ লগ করুন" }));
    expect(onRequestLog).toHaveBeenCalledWith(sampleLead);
    openSpy.mockRestore();
  });

  it("hides Team tab for reps and shows Team tab for managers", () => {
    authState.isManager = false;
    const { rerender } = render(
      <MemoryRouter>
        <AppShell>
          <div>content</div>
        </AppShell>
      </MemoryRouter>,
    );
    expect(screen.queryByRole("link", { name: "টিম" })).not.toBeInTheDocument();

    authState.isManager = true;
    rerender(
      <MemoryRouter>
        <AppShell>
          <div>content</div>
        </AppShell>
      </MemoryRouter>,
    );
    expect(screen.getByRole("link", { name: "টিম" })).toBeInTheDocument();
  });

  it("lets managers save Gemini API key on TeamScreen and shows masked status", async () => {
    const user = userEvent.setup();
    authState.isManager = true;
    fetchTeamDataMock.mockResolvedValueOnce({
      profiles: [{ id: "rep-1", full_name: "রহিম", role: "rep" }],
      leads: [],
      activities: [],
    });
    getGeminiKeyStatusMock
      .mockResolvedValueOnce({ configured: false, last4: null, updated_at: null })
      .mockResolvedValueOnce({
        configured: true,
        last4: "9876",
        updated_at: "2026-12-26T10:00:00+06:00",
      });
    saveGeminiApiKeyMock.mockResolvedValueOnce(undefined);

    render(
      <ToastProvider>
        <MemoryRouter>
          <TeamScreen />
        </MemoryRouter>
      </ToastProvider>,
    );

    expect(await screen.findByText("সেট করা হয়নি")).toBeInTheDocument();

    const input = screen.getByLabelText("Gemini API Key");
    await user.type(input, "AIzaSyTestKey1234569876");
    await user.click(screen.getByRole("button", { name: "API Key সেভ করুন" }));

    await waitFor(() => {
      expect(saveGeminiApiKeyMock).toHaveBeenCalledWith("AIzaSyTestKey1234569876");
    });

    expect(await screen.findByText("সেট করা আছে (••••9876)")).toBeInTheDocument();
    expect(input).toHaveValue("");
  });

  it("streams interim/final voice text, toggles language, and supports Ctrl+M", async () => {
    const user = userEvent.setup();
    let latestInstance: {
      lang: string;
      onresult: ((e: unknown) => void) | null;
      onend: (() => void) | null;
      start: ReturnType<typeof vi.fn>;
      stop: ReturnType<typeof vi.fn>;
      abort: ReturnType<typeof vi.fn>;
    } | null = null;

    class MockSpeechRecognition {
      lang = "";
      continuous = false;
      interimResults = false;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start = vi.fn();
      stop = vi.fn(() => {
        this.onend?.();
      });
      abort = vi.fn();
      constructor() {
        latestInstance = this;
      }
    }

    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition =
      MockSpeechRecognition;

    try {
      render(
        <ToastProvider>
          <LogFollowupSheet
            lead={sampleLead}
            onClose={vi.fn()}
            onLogged={vi.fn()}
          />
        </ToastProvider>,
      );

      // Language defaults to বাংলা (bn-BD), can toggle to EN (en-US) and back
      const langBtn = screen.getByRole("button", { name: "বাংলা" });
      await user.click(langBtn);
      expect(screen.getByRole("button", { name: "EN" })).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "EN" }));
      expect(screen.getByRole("button", { name: "বাংলা" })).toBeInTheDocument();

      // Start recording via Ctrl+M shortcut
      await user.keyboard("{Control>}m{/Control}");

      expect(latestInstance).not.toBeNull();
      expect(latestInstance!.lang).toBe("bn-BD");
      expect(latestInstance!.start).toHaveBeenCalledTimes(1);

      // Recording button shows Stop Recording (Ctrl+M) tooltip/aria-label
      expect(
        screen.getByRole("button", { name: "Stop Recording (Ctrl+M)" }),
      ).toBeInTheDocument();

      // Stream interim text first (shown in muted interim area)
      act(() => {
        latestInstance!.onresult?.({
          resultIndex: 0,
          results: {
            length: 1,
            0: {
              isFinal: false,
              length: 1,
              0: { transcript: "আগামীকাল টাকা" },
            },
          },
        });
      });
      expect(screen.getByText("আগামীকাল টাকা")).toBeInTheDocument();

      // Finalize text -> merges cleanly into textarea and clears interim
      act(() => {
        latestInstance!.onresult?.({
          resultIndex: 0,
          results: {
            length: 1,
            0: {
              isFinal: true,
              length: 1,
              0: { transcript: "আগামীকাল টাকা পাঠাবে বলেছে" },
            },
          },
        });
      });

      await waitFor(() => {
        expect(screen.getByLabelText("কী কথা হয়েছে?")).toHaveValue(
          "আগামীকাল টাকা পাঠাবে বলেছে",
        );
      });

      // Stop recording via button click
      await user.click(
        screen.getByRole("button", { name: "Stop Recording (Ctrl+M)" }),
      );
      expect(latestInstance!.stop).toHaveBeenCalledTimes(1);
    } finally {
      delete (window as unknown as { SpeechRecognition?: unknown })
        .SpeechRecognition;
    }
  });

  it("parses voice memo with AI fuzzy match, lets SR edit via product select, and saves", async () => {
    const user = userEvent.setup();
    fetchProductsMock.mockResolvedValueOnce([
      {
        id: "prod-1",
        name: "প্রাণ ম্যাংগো জুস ২৫০ মি.লি.",
        aliases: "আমের জুস",
        category: "জুস",
        unit: "পিস",
        unit_price: 25,
        image_url: null,
        video_url: null,
        is_active: true,
        created_at: "2026-12-26T10:00:00+06:00",
      },
      {
        id: "prod-2",
        name: "প্রাণ লিচি ড্রিংক",
        aliases: "লিচি",
        category: "জুস",
        unit: "পিস",
        unit_price: 20,
        image_url: null,
        video_url: null,
        is_active: true,
        created_at: "2026-12-26T10:00:00+06:00",
      },
    ]);
    fetchAllLeadsMock.mockResolvedValueOnce([sampleLead]);
    parseVoiceMemoMock.mockResolvedValueOnce({
      intent: "order",
      shop_name: "রহিম ট্রেডার্স",
      matched_lead_id: "lead-1",
      next_followup_days: null,
      note: "২৪ পিস আমের জুস",
      items: [
        {
          product_id: "prod-1",
          product_name: "প্রাণ ম্যাংগো জুস ২৫০ মি.লি.",
          quantity: 24,
          unit: "পিস",
          unit_price: 25,
          matched: true,
        },
      ],
    });
    createOrderMemoMock.mockResolvedValueOnce({
      id: "ord-1",
      owner_id: "rep-1",
      lead_id: "lead-1",
      shop_name: "রহিম ট্রেডার্স",
      raw_note: "রহিম ট্রেডার্স ২৪ পিস আমের জুস",
      total_amount: 480,
      status: "confirmed",
      created_at: "2026-12-26T10:00:00+06:00",
      order_items: [
        {
          id: "oi-1",
          order_id: "ord-1",
          product_id: "prod-2",
          product_name: "প্রাণ লিচি ড্রিংক",
          quantity: 24,
          unit: "পিস",
          unit_price: 20,
          line_total: 480,
        },
      ],
    });

    const onSaved = vi.fn();
    render(
      <ToastProvider>
        <VoiceMemoSheet open onClose={vi.fn()} onSaved={onSaved} />
      </ToastProvider>,
    );

    await user.type(
      screen.getByLabelText("ভয়েসে অর্ডার বা দোকানের কথা বলুন"),
      "রহিম ট্রেডার্স ২৪ পিস আমের জুস",
    );
    await user.click(screen.getByRole("button", { name: /AI দিয়ে মেমো বানান/ }));

    const productSelect = await screen.findByLabelText("প্রোডাক্ট বাছাই");
    expect(productSelect).toHaveValue("prod-1");

    // SR edits product via select dropdown
    await user.selectOptions(productSelect, "prod-2");
    expect(productSelect).toHaveValue("prod-2");

    await user.click(screen.getByRole("button", { name: "মেমো সেভ করুন" }));

    await waitFor(() => {
      expect(createOrderMemoMock).toHaveBeenCalledWith(
        expect.objectContaining({
          lead_id: "lead-1",
          shop_name: "রহিম ট্রেডার্স",
          items: [
            expect.objectContaining({
              product_id: "prod-2",
              product_name: "প্রাণ লিচি ড্রিংক",
              quantity: 24,
              unit_price: 20,
            }),
          ],
        }),
      );
    });
    expect(onSaved).toHaveBeenCalledTimes(1);
  });
});
