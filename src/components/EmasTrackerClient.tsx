"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  buildCustomGoPayQuote,
  computeRecommendationSignal,
  deriveEstimatedGoPayQuote,
  formatRp,
  formatRpPerGram,
  formatRpSigned,
} from "@/lib/signals";
import type {
  GoldMarketPayload,
  GoPayQuoteOptions,
  StrategyHorizon,
} from "@/lib/types";
import { useLocalStorageValue } from "@/lib/use-local-storage";
import { CronStatusPanel } from "./CronStatusPanel";
import { DenominationTable } from "./DenominationTable";
import {
  AlertIcon,
  BullionMark,
  CloseIcon,
  HoldBalanceIcon,
  MenuIcon,
  RefreshIcon,
  TrendBuyIcon,
  TrendSellIcon,
} from "./Icons";
import { PortfolioCalculator } from "./PortfolioCalculator";
import { PriceChart } from "./PriceChart";
import { ThemeToggle } from "./ThemeToggle";

interface EmasTrackerClientProps {
  initialData: GoldMarketPayload | null;
  initialError?: string | null;
}

interface StoredQuotePref {
  mode: "estimated" | "custom";
  spreadPct: number;
  customBuy: string;
  customSell: string;
  buyTaxPct: string;
  sellTaxPct: string;
  adminFeeIdr: string;
}

const DEFAULT_QUOTE_PREF: StoredQuotePref = {
  mode: "estimated",
  spreadPct: 2.5,
  customBuy: "",
  customSell: "",
  buyTaxPct: "0.25",
  sellTaxPct: "0",
  adminFeeIdr: "0",
};

function formatWibTime(iso: string | null): string {
  if (!iso) return "Not synced";
  try {
    return (
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Jakarta",
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(iso)) + " WIB"
    );
  } catch {
    return iso;
  }
}

function parseNonNegativeNum(raw: string, fallback: number): number {
  const cleaned = raw.trim().replace(",", ".");
  if (!cleaned) return fallback;
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function describeRsiZone(rsi: number | null): string {
  if (rsi === null) return "Pending";
  if (rsi <= 35) return "Oversold";
  if (rsi <= 46) return "Cool";
  if (rsi >= 70) return "Overbought";
  if (rsi >= 62) return "Elevated";
  return "Neutral";
}

export function EmasTrackerClient({
  initialData,
  initialError = null,
}: EmasTrackerClientProps) {
  const [data, setData] = useState<GoldMarketPayload | null>(initialData);
  const [loading, setLoading] = useState(!initialData && !initialError);
  const [syncing, setSyncing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(initialError);
  const [statusNote, setStatusNote] = useState<string>("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [quoteEditorOpen, setQuoteEditorOpen] = useState(false);
  const [avgBuyPrice, setAvgBuyPrice] = useState<number | null>(null);
  const [positionState, setPositionState] = useState<{
    grams: number | null;
    avgBuyPrice: number | null;
    targetPct: number;
  }>({ grams: null, avgBuyPrice: null, targetPct: 8 });

  const [rawHorizon, setRawHorizon] = useLocalStorageValue(
    "emas-tracker-strategy-horizon",
    "dca"
  );
  const horizon: StrategyHorizon =
    rawHorizon === "swing" || rawHorizon === "long" ? rawHorizon : "dca";

  const handlePositionChange = useCallback(
    (pos: { grams: number | null; avgBuyPrice: number | null; targetPct: number }) => {
      setPositionState((prev) =>
        prev.grams === pos.grams &&
        prev.avgBuyPrice === pos.avgBuyPrice &&
        prev.targetPct === pos.targetPct
          ? prev
          : pos
      );
    },
    []
  );

  const [storedQuoteRaw, setStoredQuoteRaw] = useLocalStorageValue(
    "emas-tracker-gopay-pref",
    JSON.stringify(DEFAULT_QUOTE_PREF)
  );

  const storedQuotePref = useMemo<StoredQuotePref>(() => {
    try {
      const parsed = JSON.parse(storedQuoteRaw) as Partial<StoredQuotePref>;
      return {
        mode: parsed.mode === "custom" ? "custom" : "estimated",
        spreadPct:
          typeof parsed.spreadPct === "number" && parsed.spreadPct > 0
            ? parsed.spreadPct
            : 2.5,
        customBuy: typeof parsed.customBuy === "string" ? parsed.customBuy : "",
        customSell:
          typeof parsed.customSell === "string" ? parsed.customSell : "",
        buyTaxPct:
          typeof parsed.buyTaxPct === "string"
            ? parsed.buyTaxPct
            : DEFAULT_QUOTE_PREF.buyTaxPct,
        sellTaxPct:
          typeof parsed.sellTaxPct === "string"
            ? parsed.sellTaxPct
            : DEFAULT_QUOTE_PREF.sellTaxPct,
        adminFeeIdr:
          typeof parsed.adminFeeIdr === "string"
            ? parsed.adminFeeIdr
            : DEFAULT_QUOTE_PREF.adminFeeIdr,
      };
    } catch {
      return DEFAULT_QUOTE_PREF;
    }
  }, [storedQuoteRaw]);

  const [draftCustomBuy, setDraftCustomBuy] = useState<string | null>(null);
  const [draftCustomSell, setDraftCustomSell] = useState<string | null>(null);
  const [draftBuyTaxPct, setDraftBuyTaxPct] = useState<string | null>(null);
  const [draftSellTaxPct, setDraftSellTaxPct] = useState<string | null>(null);
  const [draftAdminFeeIdr, setDraftAdminFeeIdr] = useState<string | null>(null);

  const effectiveCustomBuy = draftCustomBuy ?? storedQuotePref.customBuy;
  const effectiveCustomSell = draftCustomSell ?? storedQuotePref.customSell;
  const effectiveBuyTaxPct = draftBuyTaxPct ?? storedQuotePref.buyTaxPct;
  const effectiveSellTaxPct = draftSellTaxPct ?? storedQuotePref.sellTaxPct;
  const effectiveAdminFeeIdr = draftAdminFeeIdr ?? storedQuotePref.adminFeeIdr;
  const [quoteFormError, setQuoteFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  const fetchMarket = useCallback(async (forceRefresh = false) => {
    setErrorMsg(null);
    if (forceRefresh) {
      setSyncing(true);
    } else {
      setLoading(true);
    }

    try {
      const endpoint = forceRefresh ? "/api/cron/sync" : "/api/prices";
      const res = await fetch(endpoint, {
        method: forceRefresh ? "POST" : "GET",
        cache: "no-store",
      });
      const json = (await res.json()) as GoldMarketPayload & { error?: string };
      if (!res.ok) {
        throw new Error(json.error || `Request failed with HTTP ${res.status}`);
      }
      setData(json);
      if (forceRefresh) {
        setStatusNote(
          `Synced ${formatWibTime(json.lastSyncedAt)} via ${json.activeSource}`
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to fetch live gold prices."
      );
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    if (initialData || initialError) return;
    let cancelled = false;
    fetch("/api/prices", { cache: "no-store" })
      .then(async (res) => {
        const json = (await res.json()) as GoldMarketPayload & {
          error?: string;
        };
        if (!res.ok) {
          throw new Error(json.error || `Request failed with HTTP ${res.status}`);
        }
        if (!cancelled) {
          setData(json);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : "Failed to fetch live gold prices."
          );
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [initialData, initialError]);

  const activeGoPayQuote = useMemo(() => {
    if (!data) return null;
    const spot =
      data.spotIdrPerGram ?? data.history.at(-1)?.spotIdrPerGram ?? 0;
    const updatedAt = data.lastSyncedAt ?? data.gopayQuote.updatedAt ?? "";

    const quoteOptions: GoPayQuoteOptions = {
      spreadPct: storedQuotePref.spreadPct,
      buyTaxPct: Math.min(25, parseNonNegativeNum(storedQuotePref.buyTaxPct, 0.25)),
      sellTaxPct: Math.min(25, parseNonNegativeNum(storedQuotePref.sellTaxPct, 0)),
      adminFeeIdr: parseNonNegativeNum(storedQuotePref.adminFeeIdr, 0),
    };

    if (storedQuotePref.mode === "custom") {
      const buy = Number.parseFloat(
        storedQuotePref.customBuy.replace(/[^\d.]/g, "")
      );
      const sell = Number.parseFloat(
        storedQuotePref.customSell.replace(/[^\d.]/g, "")
      );
      if (Number.isFinite(buy) && buy > 0 && Number.isFinite(sell) && sell > 0) {
        return buildCustomGoPayQuote(buy, sell, updatedAt, quoteOptions);
      }
    }

    return deriveEstimatedGoPayQuote(
      spot,
      updatedAt,
      storedQuotePref.spreadPct,
      quoteOptions
    );
  }, [data, storedQuotePref]);

  const activeSignal = useMemo(() => {
    if (!data || !activeGoPayQuote) return null;
    const antam1gIdr =
      data.denominations.find((d) => d.weightGrams === 1)?.antamTotalIdr ?? null;
    return computeRecommendationSignal(data.history, activeGoPayQuote, {
      horizon,
      avgBuyPriceIdr: positionState.avgBuyPrice,
      holdingsGrams: positionState.grams,
      targetProfitPct: positionState.targetPct,
      antam1gIdr,
      antamBuybackIdr: data.antamBuybackIdr,
    });
  }, [data, activeGoPayQuote, horizon, positionState]);

  const saveQuotePref = (next: StoredQuotePref) => {
    setStoredQuoteRaw(JSON.stringify(next));
  };

  const clearQuoteDrafts = () => {
    setDraftCustomBuy(null);
    setDraftCustomSell(null);
    setDraftBuyTaxPct(null);
    setDraftSellTaxPct(null);
    setDraftAdminFeeIdr(null);
  };

  const validateFeeInputs = (): {
    buyTaxPct: number;
    sellTaxPct: number;
    adminFeeIdr: number;
  } | null => {
    const buyTax = Number.parseFloat(effectiveBuyTaxPct.replace(",", "."));
    const sellTax = Number.parseFloat(effectiveSellTaxPct.replace(",", "."));
    const adminFee = Number.parseFloat(
      effectiveAdminFeeIdr.replace(/[^\d.]/g, "")
    );

    if (
      !Number.isFinite(buyTax) ||
      buyTax < 0 ||
      buyTax > 25 ||
      !Number.isFinite(sellTax) ||
      sellTax < 0 ||
      sellTax > 25
    ) {
      setQuoteFormError("Tax percentages must be between 0% and 25%.");
      return null;
    }
    if (!Number.isFinite(adminFee) || adminFee < 0) {
      setQuoteFormError("Admin fee must be Rp 0 or higher.");
      return null;
    }
    return {
      buyTaxPct: buyTax,
      sellTaxPct: sellTax,
      adminFeeIdr: Math.round(adminFee),
    };
  };

  const handleApplyCustomQuote = (e: React.FormEvent) => {
    e.preventDefault();
    const fees = validateFeeInputs();
    if (!fees) return;

    const hasCustomBuy = effectiveCustomBuy.trim() !== "";
    const hasCustomSell = effectiveCustomSell.trim() !== "";

    if (hasCustomBuy || hasCustomSell) {
      const buy = Number.parseFloat(effectiveCustomBuy.replace(/[^\d.]/g, ""));
      const sell = Number.parseFloat(
        effectiveCustomSell.replace(/[^\d.]/g, "")
      );
      if (
        !Number.isFinite(buy) ||
        buy <= 0 ||
        !Number.isFinite(sell) ||
        sell <= 0
      ) {
        setQuoteFormError(
          "Enter valid positive Rupiah amounts for both GoPay Buy and Sell."
        );
        return;
      }
      if (sell > buy) {
        setQuoteFormError("GoPay Sell price cannot exceed GoPay Buy price.");
        return;
      }

      setQuoteFormError(null);
      saveQuotePref({
        ...storedQuotePref,
        mode: "custom",
        customBuy: effectiveCustomBuy,
        customSell: effectiveCustomSell,
        buyTaxPct: String(fees.buyTaxPct),
        sellTaxPct: String(fees.sellTaxPct),
        adminFeeIdr: String(fees.adminFeeIdr),
      });
      clearQuoteDrafts();
      setQuoteEditorOpen(false);
      setStatusNote("Applied custom GoPay Emas app rate and fee settings.");
      return;
    }

    setQuoteFormError(null);
    saveQuotePref({
      ...storedQuotePref,
      mode: "estimated",
      buyTaxPct: String(fees.buyTaxPct),
      sellTaxPct: String(fees.sellTaxPct),
      adminFeeIdr: String(fees.adminFeeIdr),
    });
    clearQuoteDrafts();
    setQuoteEditorOpen(false);
    setStatusNote("Updated estimated GoPay Emas spread and fee settings.");
  };

  const handleResetEstimate = () => {
    setQuoteFormError(null);
    saveQuotePref(DEFAULT_QUOTE_PREF);
    clearQuoteDrafts();
    setQuoteEditorOpen(false);
    setStatusNote("Reset GoPay Emas quote to live spot estimate.");
  };

  const navItems = [
    { href: "#signal", label: "Overview" },
    { href: "#calculator", label: "Calculator" },
    { href: "#table", label: "ANTAM Table" },
    { href: "#cron", label: "Sync Logs" },
  ];

  const signalLabel = activeSignal
    ? activeSignal.action === "BUY"
      ? "INVEST / DCA"
      : activeSignal.action === "SELL"
        ? "TAKE PROFIT / SELL"
        : "HOLD / WAIT"
    : "HOLD / WAIT";

  const signalPillClasses = activeSignal
    ? activeSignal.action === "BUY"
      ? "border-[var(--signal-buy-border)] bg-[var(--signal-buy-bg)] text-[var(--signal-buy-ink)]"
      : activeSignal.action === "SELL"
        ? "border-[var(--signal-sell-border)] bg-[var(--signal-sell-bg)] text-[var(--signal-sell-ink)]"
        : "border-[var(--signal-hold-border)] bg-[var(--signal-hold-bg)] text-[var(--signal-hold-ink)]"
    : "border-[var(--signal-hold-border)] bg-[var(--signal-hold-bg)] text-[var(--signal-hold-ink)]";

  return (
    <div className="flex min-h-screen flex-col">
      {/* Sticky 64px Canon Navbar */}
      <header className="sticky top-0 z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <a
            href="#signal"
            className="inline-flex min-h-[44px] items-center gap-2.5 font-bold tracking-tight text-[var(--ink-primary)]"
          >
            <BullionMark className="h-7 w-7 shrink-0" />
            <span className="text-base sm:text-lg">Emas Tracker</span>
          </a>

          <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
            {navItems.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="inline-flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--ink-primary)]"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <div className="hidden sm:block">
              <ThemeToggle />
            </div>

            <button
              type="button"
              onClick={() => void fetchMarket(true)}
              disabled={syncing}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[var(--accent-amber-fill)] px-3.5 text-xs font-semibold text-[var(--accent-amber-ink-on-fill)] transition-colors hover:bg-[var(--accent-amber-fill-hover)] disabled:opacity-60"
            >
              <RefreshIcon
                className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`}
              />
              <span className="sr-only sm:not-sr-only">
                {syncing ? "Syncing..." : "Sync"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-drawer"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-primary)] md:hidden"
            >
              {mobileMenuOpen ? (
                <CloseIcon className="h-4 w-4" />
              ) : (
                <MenuIcon className="h-4 w-4" />
              )}
              <span>Menu</span>
            </button>
          </div>
        </div>

        {/* Mobile Escape-closable Drawer */}
        {mobileMenuOpen ? (
          <div
            id="mobile-nav-drawer"
            className="border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3 md:hidden"
          >
            <nav
              aria-label="Mobile navigation"
              className="flex flex-col gap-1"
            >
              {navItems.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="inline-flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-surface)]"
                >
                  {item.label}
                </a>
              ))}
            </nav>
            <div className="mt-3 border-t border-[var(--border-subtle)] pt-3 sm:hidden">
              <ThemeToggle />
            </div>
          </div>
        ) : null}
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 sm:py-7"
      >
        <div role="status" aria-live="polite" className="sr-only">
          {statusNote}
        </div>

        {/* Error Retry Banner */}
        {errorMsg ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--signal-sell-border)] bg-[var(--signal-sell-bg)] px-4 py-3 text-sm text-[var(--signal-sell-ink)]"
          >
            <div className="flex items-center gap-2 font-semibold">
              <AlertIcon className="h-4 w-4 shrink-0" />
              <span>Could not sync gold prices: {errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => void fetchMarket(true)}
              disabled={syncing}
              className="min-h-[44px] rounded-lg border border-[var(--signal-sell-border)] bg-[var(--bg-elevated)] px-3.5 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-surface)] disabled:opacity-60"
            >
              {syncing ? "Retrying..." : "Retry Sync"}
            </button>
          </div>
        ) : null}

        {/* Full Loading Skeleton */}
        {loading && !data ? (
          <section
            aria-label="Loading Indonesian gold prices"
            aria-busy="true"
            className="space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-2">
                <div className="h-7 w-72 animate-pulse rounded-md bg-[var(--bg-hover)]" />
                <div className="h-4 w-56 animate-pulse rounded-md bg-[var(--bg-surface)]" />
              </div>
              <p className="text-xs font-medium text-[var(--ink-secondary)]">
                Syncing Indonesian gold prices from logammulia.com and spot
                feeds...
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[0, 1, 2, 3].map((slot) => (
                <div
                  key={slot}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
                >
                  <div className="h-3.5 w-28 animate-pulse rounded bg-[var(--bg-hover)]" />
                  <div className="mt-3 h-7 w-36 animate-pulse rounded bg-[var(--bg-hover)]" />
                  <div className="mt-2.5 h-3.5 w-24 animate-pulse rounded bg-[var(--bg-surface)]" />
                </div>
              ))}
            </div>

            <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
              <div className="h-80 animate-pulse rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]" />
              <div className="h-80 animate-pulse rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]" />
            </div>

            <div className="h-48 animate-pulse rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]" />
          </section>
        ) : null}

        {/* Empty Error Recovery State when initial load returned no data */}
        {!loading && !data ? (
          <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
            <h1 className="text-xl font-bold tracking-tight text-[var(--ink-primary)]">
              Indonesian Gold Market Feed Unavailable
            </h1>
            <p className="mt-2 max-w-xl text-sm text-[var(--ink-secondary)]">
              No cached market snapshot was loaded yet. Run a live sync to pull
              daily ANTAM Logam Mulia denominations and XAU/IDR spot prices.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => void fetchMarket(true)}
                disabled={syncing}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[var(--accent-amber-fill)] px-4 text-sm font-semibold text-[var(--accent-amber-ink-on-fill)] hover:bg-[var(--accent-amber-fill-hover)] disabled:opacity-60"
              >
                <RefreshIcon
                  className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`}
                />
                <span>{syncing ? "Syncing..." : "Run Fresh Sync"}</span>
              </button>
              <button
                type="button"
                onClick={() => void fetchMarket(false)}
                className="min-h-[44px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
              >
                Reload Cached Data
              </button>
            </div>
          </section>
        ) : null}

        {data && activeGoPayQuote && activeSignal ? (
          <>
            {/* Overview & 4-KPI Strip + Primary 1.4fr / 1fr Analytical Split */}
            <section id="signal" aria-labelledby="main-heading">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h1
                    id="main-heading"
                    className="text-2xl font-bold tracking-tight text-[var(--ink-primary)] sm:text-3xl"
                  >
                    GoPay Emas &amp; Indonesian Gold Signal
                  </h1>
                  <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                    Last synced {formatWibTime(data.lastSyncedAt)} | Source:{" "}
                    {data.activeSource}
                  </p>
                </div>

                {data.usdIdrRate && data.spotUsdPerOz ? (
                  <div className="font-mono text-xs tabular-nums text-[var(--ink-secondary)]">
                    XAU/USD ${data.spotUsdPerOz.toLocaleString("en-US")} |
                    USD/IDR Rp {data.usdIdrRate.toLocaleString("id-ID")}
                  </div>
                ) : null}
              </div>

              {/* 4-KPI Summary Strip */}
              <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="surface-card flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 sm:p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[var(--ink-secondary)]">
                      GoPay Emas Buy
                    </span>
                    <span className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--ink-secondary)]">
                      {activeGoPayQuote.mode === "custom" ? "Custom" : "Est."}
                    </span>
                  </div>
                  <div className="mt-2 tabular-nums text-2xl font-bold text-[var(--ink-primary)]">
                    {formatRp(activeGoPayQuote.buyIdrPerGram, {
                      fallback: "n/a",
                    })}
                  </div>
                  <div className="mt-1 tabular-nums text-xs text-[var(--ink-secondary)]">
                    Effective{" "}
                    {formatRp(activeGoPayQuote.effectiveBuyIdrPerGram, {
                      fallback: "n/a",
                    })}
                    /g
                  </div>
                </div>

                <div className="surface-card flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 sm:p-5">
                  <span className="text-xs font-medium text-[var(--ink-secondary)]">
                    GoPay Emas Sell
                  </span>
                  <div className="mt-2 tabular-nums text-2xl font-bold text-[var(--ink-primary)]">
                    {formatRp(activeGoPayQuote.sellIdrPerGram, {
                      fallback: "n/a",
                    })}
                  </div>
                  <div className="mt-1 tabular-nums text-xs text-[var(--ink-secondary)]">
                    Spread {activeGoPayQuote.spreadPct.toFixed(2)}% (
                    {formatRp(activeGoPayQuote.spreadIdr, { fallback: "n/a" })})
                  </div>
                </div>

                <div className="surface-card flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 sm:p-5">
                  <span className="text-xs font-medium text-[var(--ink-secondary)]">
                    Indonesian Spot (IDR/g)
                  </span>
                  <div className="mt-2 tabular-nums text-2xl font-bold text-[var(--ink-primary)]">
                    {formatRp(activeSignal.metrics.currentSpotIdr, {
                      fallback: "n/a",
                    })}
                  </div>
                  <div
                    className={`mt-1 tabular-nums text-xs font-medium ${
                      data.spotDailyChangeIdr === null
                        ? "text-[var(--ink-secondary)]"
                        : data.spotDailyChangeIdr >= 0
                          ? "text-[var(--signal-buy-ink)]"
                          : "text-[var(--signal-sell-ink)]"
                    }`}
                  >
                    {data.spotDailyChangeIdr !== null
                      ? `${formatRpSigned(data.spotDailyChangeIdr, { fallback: "n/a" })} today`
                      : "Daily spot benchmark"}
                  </div>
                </div>

                <div className="surface-card flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 sm:p-5">
                  <span className="text-xs font-medium text-[var(--ink-secondary)]">
                    Active Signal
                  </span>
                  <div className="mt-2">
                    <span
                      className={`signal-pill inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold tracking-wide ${signalPillClasses}`}
                    >
                      {activeSignal.action === "BUY" ? (
                        <TrendBuyIcon className="h-3.5 w-3.5" />
                      ) : activeSignal.action === "SELL" ? (
                        <TrendSellIcon className="h-3.5 w-3.5" />
                      ) : (
                        <HoldBalanceIcon className="h-3.5 w-3.5" />
                      )}
                      <span>{signalLabel}</span>
                    </span>
                  </div>
                  <div className="mt-1.5 tabular-nums text-xs text-[var(--ink-secondary)]">
                    Score {activeSignal.compositeScore >= 0 ? "+" : ""}
                    {activeSignal.compositeScore}/100 | Break-even +
                    {activeSignal.metrics.breakEvenRisePct.toFixed(2)}%
                  </div>
                </div>
              </div>

              {/* Primary 1.4fr / 1fr Analytical Split */}
              <div className="mt-5 grid items-start gap-5 lg:grid-cols-[1.4fr_1fr]">
                <PriceChart
                  history={data.history}
                  avgBuyPriceIdr={avgBuyPrice}
                  metrics={activeSignal.metrics}
                />

                {/* Signal & Action Panel */}
                <div className="surface-card flex flex-col gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-semibold tracking-tight text-[var(--ink-primary)]">
                      Signal &amp; Action Engine
                    </h2>
                    <span
                      className={`signal-pill inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold tabular-nums ${signalPillClasses}`}
                    >
                      {activeSignal.strength} {activeSignal.action} (
                      {activeSignal.compositeScore >= 0 ? "+" : ""}
                      {activeSignal.compositeScore})
                    </span>
                  </div>

                  {/* Strategy Horizon Switcher */}
                  <div
                    role="tablist"
                    aria-label="Investment strategy horizon"
                    className="grid grid-cols-3 gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1"
                  >
                    {(
                      [
                        { id: "dca", label: "Balanced DCA" },
                        { id: "swing", label: "Active Swing" },
                        { id: "long", label: "Long-Term" },
                      ] as { id: StrategyHorizon; label: string }[]
                    ).map((opt) => {
                      const active = horizon === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setRawHorizon(opt.id)}
                          className={`min-h-[44px] rounded-md px-2 text-xs font-semibold transition-colors ${
                            active
                              ? "border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-xs"
                              : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Verdict Callout + Sizing & Triggers */}
                  <div className={`rounded-lg border p-3.5 ${signalPillClasses}`}>
                    <h3 className="text-sm font-bold text-[var(--ink-primary)]">
                      {activeSignal.headline}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--ink-primary)]">
                      {activeSignal.summary}
                    </p>
                    <div className="mt-2.5 space-y-1 border-t border-[var(--border-subtle)] pt-2 text-xs text-[var(--ink-primary)]">
                      <div>
                        <span className="font-semibold">Sizing:</span>{" "}
                        {activeSignal.suggestedTranche}
                      </div>
                      <div className="font-mono text-[11px] text-[var(--ink-secondary)]">
                        {activeSignal.nextTriggerLabel}
                      </div>
                    </div>
                  </div>

                  {/* Personal Position Reconciliation (when calculator has avg buy price) */}
                  {activeSignal.positionAdvice ? (
                    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-[var(--ink-primary)]">
                          {activeSignal.positionAdvice.headline}
                        </span>
                        <span
                          className={`font-mono font-bold tabular-nums ${
                            activeSignal.positionAdvice.netProfitPerGramIdr >= 0
                              ? "text-[var(--signal-buy-ink)]"
                              : "text-[var(--signal-sell-ink)]"
                          }`}
                        >
                          {formatRpSigned(
                            activeSignal.positionAdvice.netProfitPerGramIdr
                          )}
                          /g
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
                        {activeSignal.positionAdvice.detail}
                      </p>
                    </div>
                  ) : null}

                  {/* 5-Pillar Weighted Score Breakdown */}
                  {activeSignal.categories.length > 0 ? (
                    <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3">
                      <div className="flex items-center justify-between text-xs font-semibold text-[var(--ink-secondary)]">
                        <span>5-Pillar Decision Breakdown</span>
                        <span className="font-mono">Weighted (-100 to +100)</span>
                      </div>
                      <div className="space-y-2">
                        {activeSignal.categories.map((cat) => {
                          const barWidth = Math.max(4, Math.abs(cat.score));
                          return (
                            <div key={cat.id} className="space-y-1">
                              <div className="flex items-baseline justify-between gap-2 text-xs">
                                <span className="font-medium text-[var(--ink-primary)]">
                                  {cat.label}{" "}
                                  <span className="font-mono text-[11px] text-[var(--ink-secondary)]">
                                    ({cat.weightPct}%)
                                  </span>
                                </span>
                                <span
                                  className={`font-mono font-semibold tabular-nums ${
                                    cat.bias === "buy"
                                      ? "text-[var(--signal-buy-ink)]"
                                      : cat.bias === "sell"
                                        ? "text-[var(--signal-sell-ink)]"
                                        : "text-[var(--ink-secondary)]"
                                  }`}
                                >
                                  {cat.score > 0 ? "+" : ""}
                                  {cat.score}
                                </span>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
                                <div
                                  className={`h-full rounded-full ${
                                    cat.bias === "buy"
                                      ? "bg-[var(--signal-buy-ink)]"
                                      : cat.bias === "sell"
                                        ? "bg-[var(--signal-sell-ink)]"
                                        : "bg-[var(--accent-amber-fill)]"
                                  }`}
                                  style={{ width: `${barWidth}%` }}
                                />
                              </div>
                              <p className="text-[11px] text-[var(--ink-secondary)]">
                                {cat.summary}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  {/* Key Technical, Macro & Spread Metrics */}
                  <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] text-sm">
                    <div className="flex items-baseline justify-between gap-3 py-2.5">
                      <span className="text-[var(--ink-secondary)]">
                        RSI-14 &amp; Bollinger Z
                      </span>
                      <span className="tabular-nums font-semibold text-[var(--ink-primary)]">
                        {activeSignal.metrics.rsi14 !== null
                          ? `${activeSignal.metrics.rsi14.toFixed(1)} (${describeRsiZone(activeSignal.metrics.rsi14)})`
                          : "n/a"}
                        {activeSignal.metrics.zScore20d !== null
                          ? ` | ${activeSignal.metrics.zScore20d > 0 ? "+" : ""}${activeSignal.metrics.zScore20d}σ`
                          : ""}
                      </span>
                    </div>

                    <div className="flex items-baseline justify-between gap-3 py-2.5">
                      <span className="text-[var(--ink-secondary)]">
                        MACD Hist &amp; 5D Slope
                      </span>
                      <span className="tabular-nums font-semibold text-[var(--ink-primary)]">
                        {activeSignal.metrics.macdHistogramIdr !== null
                          ? formatRpSigned(activeSignal.metrics.macdHistogramIdr)
                          : "n/a"}
                        {activeSignal.metrics.roc5Pct !== null
                          ? ` | ${activeSignal.metrics.roc5Pct > 0 ? "+" : ""}${activeSignal.metrics.roc5Pct}%`
                          : ""}
                      </span>
                    </div>

                    <div className="flex items-baseline justify-between gap-3 py-2.5">
                      <span className="text-[var(--ink-secondary)]">
                        7D XAU/USD vs Rupiah FX
                      </span>
                      <span className="tabular-nums font-semibold text-[var(--ink-primary)]">
                        {activeSignal.metrics.xauUsdChange7dPct !== null &&
                        activeSignal.metrics.usdIdrChange7dPct !== null
                          ? `${activeSignal.metrics.xauUsdChange7dPct > 0 ? "+" : ""}${activeSignal.metrics.xauUsdChange7dPct}% / ${activeSignal.metrics.usdIdrChange7dPct > 0 ? "+" : ""}${activeSignal.metrics.usdIdrChange7dPct}%`
                          : "n/a"}
                      </span>
                    </div>

                    <div className="py-2.5">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-[var(--ink-secondary)]">
                          30-Day High / Low Range
                        </span>
                        <span className="tabular-nums font-semibold text-[var(--ink-primary)]">
                          {activeSignal.metrics.positionIn30dRangePct !== null
                            ? `${activeSignal.metrics.positionIn30dRangePct.toFixed(0)}% position`
                            : "n/a"}
                        </span>
                      </div>
                      {activeSignal.metrics.low30dIdr !== null &&
                      activeSignal.metrics.high30dIdr !== null &&
                      activeSignal.metrics.positionIn30dRangePct !== null ? (
                        <div className="mt-2">
                          <div
                            role="progressbar"
                            aria-label="Spot position within 30-day high/low range"
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={Math.round(
                              activeSignal.metrics.positionIn30dRangePct
                            )}
                            className="relative h-2 w-full overflow-hidden rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                          >
                            <div
                              className="h-full rounded-full bg-[var(--accent-amber-fill)]"
                              style={{
                                width: `${Math.min(
                                  100,
                                  Math.max(
                                    4,
                                    activeSignal.metrics.positionIn30dRangePct
                                  )
                                )}%`,
                              }}
                            />
                          </div>
                          <div className="mt-1 flex justify-between font-mono text-[11px] tabular-nums text-[var(--ink-secondary)]">
                            <span>
                              Low{" "}
                              {formatRp(activeSignal.metrics.low30dIdr, {
                                fallback: "n/a",
                              })}
                            </span>
                            <span>
                              High{" "}
                              {formatRp(activeSignal.metrics.high30dIdr, {
                                fallback: "n/a",
                              })}
                            </span>
                          </div>
                        </div>
                      ) : null}
                    </div>

                    <div className="flex items-baseline justify-between gap-3 py-2.5">
                      <span className="text-[var(--ink-secondary)]">
                        ATR-14 &amp; Spread Recovery
                      </span>
                      <span className="tabular-nums font-semibold text-[var(--ink-primary)]">
                        {activeSignal.metrics.atr14Idr !== null
                          ? `${formatRpPerGram(activeSignal.metrics.atr14Idr)} (~${activeSignal.metrics.estimatedSpreadRecoveryDays ?? "--"}d)`
                          : "n/a"}
                      </span>
                    </div>

                    {activeSignal.metrics.digitalVsAntam1gDiscountPct !== null ? (
                      <div className="flex items-baseline justify-between gap-3 py-2.5">
                        <span className="text-[var(--ink-secondary)]">
                          GoPay vs ANTAM 1g Bar
                        </span>
                        <span className="tabular-nums font-semibold text-[var(--signal-buy-ink)]">
                          {activeSignal.metrics.digitalVsAntam1gDiscountPct}%
                          cheaper
                        </span>
                      </div>
                    ) : null}
                  </div>

                  {/* Factor Rationale Disclosure */}
                  <details className="border-t border-[var(--border-subtle)] pt-2">
                    <summary className="flex min-h-[44px] items-center justify-between text-xs font-semibold text-[var(--ink-primary)] hover:text-[var(--accent-amber-text)]">
                      <span>
                        Inspect signal factors ({activeSignal.reasons.length})
                      </span>
                      <span className="font-mono text-[11px] text-[var(--ink-secondary)]">
                        {activeSignal.metrics.effectiveSpreadPct.toFixed(2)}%
                        eff. spread
                      </span>
                    </summary>
                    <ul className="mt-2 space-y-2 border-t border-[var(--border-subtle)] pt-2.5 text-xs">
                      {activeSignal.reasons.map((reason) => (
                        <li key={reason.label} className="space-y-0.5">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-semibold text-[var(--ink-primary)]">
                              {reason.label}
                            </span>
                            <span
                              className={`tabular-nums font-bold ${
                                reason.bias === "buy"
                                  ? "text-[var(--signal-buy-ink)]"
                                  : reason.bias === "sell"
                                    ? "text-[var(--signal-sell-ink)]"
                                    : "text-[var(--signal-hold-ink)]"
                              }`}
                            >
                              {reason.value}
                            </span>
                          </div>
                          <p className="text-[var(--ink-secondary)]">
                            {reason.detail}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </details>

                  {/* Inline GoPay Custom Rate & Fee Editor */}
                  <div className="border-t border-[var(--border-subtle)] pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs text-[var(--ink-secondary)]">
                        <div className="font-medium text-[var(--ink-primary)]">
                          {activeGoPayQuote.basisLabel}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px]">
                          {activeGoPayQuote.feeNotes}
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-expanded={quoteEditorOpen}
                        onClick={() => setQuoteEditorOpen((prev) => !prev)}
                        className="min-h-[44px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                      >
                        {quoteEditorOpen
                          ? "Close rate editor"
                          : "Edit rate & fees"}
                      </button>
                    </div>

                    {quoteEditorOpen ? (
                      <form
                        onSubmit={handleApplyCustomQuote}
                        className="mt-3 space-y-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
                      >
                        <div className="grid gap-3 sm:grid-cols-3">
                          <div>
                            <label
                              htmlFor="gopay-buy-input"
                              className="block text-xs font-semibold text-[var(--ink-primary)]"
                            >
                              GoPay Buy (Rp/g)
                            </label>
                            <input
                              id="gopay-buy-input"
                              type="number"
                              inputMode="numeric"
                              value={effectiveCustomBuy}
                              onChange={(e) =>
                                setDraftCustomBuy(e.target.value)
                              }
                              placeholder={String(activeGoPayQuote.buyIdrPerGram)}
                              className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 text-sm tabular-nums text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)]"
                            />
                          </div>

                          <div>
                            <label
                              htmlFor="gopay-sell-input"
                              className="block text-xs font-semibold text-[var(--ink-primary)]"
                            >
                              GoPay Sell (Rp/g)
                            </label>
                            <input
                              id="gopay-sell-input"
                              type="number"
                              inputMode="numeric"
                              value={effectiveCustomSell}
                              onChange={(e) =>
                                setDraftCustomSell(e.target.value)
                              }
                              placeholder={String(
                                activeGoPayQuote.sellIdrPerGram
                              )}
                              className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 text-sm tabular-nums text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)]"
                            />
                          </div>

                          <div>
                            <label
                              htmlFor="spread-preset"
                              className="block text-xs font-semibold text-[var(--ink-primary)]"
                            >
                              Model Spread (%)
                            </label>
                            <select
                              id="spread-preset"
                              value={String(storedQuotePref.spreadPct)}
                              onChange={(e) =>
                                saveQuotePref({
                                  ...storedQuotePref,
                                  mode: "estimated",
                                  spreadPct: Number.parseFloat(e.target.value),
                                })
                              }
                              className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 text-sm tabular-nums text-[var(--ink-primary)]"
                            >
                              <option value="2">2.0%</option>
                              <option value="2.5">2.5% (typical)</option>
                              <option value="3">3.0%</option>
                            </select>
                          </div>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-3">
                          <div>
                            <label
                              htmlFor="gopay-buy-tax"
                              className="block text-xs font-semibold text-[var(--ink-primary)]"
                            >
                              Buy Tax PPh 22 (%)
                            </label>
                            <input
                              id="gopay-buy-tax"
                              type="number"
                              inputMode="decimal"
                              min="0"
                              max="25"
                              step="0.05"
                              value={effectiveBuyTaxPct}
                              onChange={(e) =>
                                setDraftBuyTaxPct(e.target.value)
                              }
                              className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 text-sm tabular-nums text-[var(--ink-primary)]"
                            />
                          </div>

                          <div>
                            <label
                              htmlFor="gopay-sell-tax"
                              className="block text-xs font-semibold text-[var(--ink-primary)]"
                            >
                              Sell Tax (%)
                            </label>
                            <input
                              id="gopay-sell-tax"
                              type="number"
                              inputMode="decimal"
                              min="0"
                              max="25"
                              step="0.05"
                              value={effectiveSellTaxPct}
                              onChange={(e) =>
                                setDraftSellTaxPct(e.target.value)
                              }
                              className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 text-sm tabular-nums text-[var(--ink-primary)]"
                            />
                          </div>

                          <div>
                            <label
                              htmlFor="gopay-admin-fee"
                              className="block text-xs font-semibold text-[var(--ink-primary)]"
                            >
                              Admin Fee (Rp/tx)
                            </label>
                            <input
                              id="gopay-admin-fee"
                              type="number"
                              inputMode="numeric"
                              min="0"
                              step="500"
                              value={effectiveAdminFeeIdr}
                              onChange={(e) =>
                                setDraftAdminFeeIdr(e.target.value)
                              }
                              className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 text-sm tabular-nums text-[var(--ink-primary)]"
                            />
                          </div>
                        </div>

                        {quoteFormError ? (
                          <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--signal-sell-ink)]">
                            <AlertIcon className="h-3.5 w-3.5 shrink-0" />
                            <span>{quoteFormError}</span>
                          </p>
                        ) : null}

                        <div className="flex flex-wrap gap-2">
                          <button
                            type="submit"
                            className="min-h-[44px] rounded-lg bg-[var(--accent-amber-fill)] px-4 text-xs font-semibold text-[var(--accent-amber-ink-on-fill)] transition-colors hover:bg-[var(--accent-amber-fill-hover)]"
                          >
                            Apply Rate &amp; Fees
                          </button>
                          <button
                            type="button"
                            onClick={handleResetEstimate}
                            className="min-h-[44px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3.5 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
                          >
                            Reset to Live Estimate
                          </button>
                        </div>
                      </form>
                    ) : null}
                  </div>
                </div>
              </div>
            </section>

            {/* Portfolio & Spread Break-Even Calculator */}
            <PortfolioCalculator
              gopayQuote={activeGoPayQuote}
              onAvgBuyPriceChange={setAvgBuyPrice}
              onPositionChange={handlePositionChange}
            />

            {/* ANTAM Logam Mulia & Pegadaian Price Table */}
            <DenominationTable
              denominations={data.denominations}
              antamBuybackIdr={data.antamBuybackIdr}
              antamUpdatedLabel={data.antamUpdatedLabel}
              pegadaianUpdatedLabel={data.pegadaianUpdatedLabel}
              gopayQuote={activeGoPayQuote}
            />

            {/* Backend Cron & logammulia.com Parser Status */}
            <CronStatusPanel
              cronSchedule={data.cronSchedule}
              cronActive={data.cronActive}
              activeSource={data.activeSource}
              requiresLogamMuliaKey={data.requiresLogamMuliaKey}
              lastSyncedAt={data.lastSyncedAt}
              cronLogs={data.cronLogs}
              syncing={syncing}
              onSyncNow={() => void fetchMarket(true)}
            />
          </>
        ) : null}
      </main>

      <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs text-[var(--ink-secondary)] sm:px-6">
          <p>
            Emas Tracker combines daily Indonesian gold tables parsed from{" "}
            <span className="font-mono">logammulia.com</span> /{" "}
            <span className="font-mono">harga-emas.org</span> with technical
            signals. Not licensed financial advice.
          </p>
          <div className="flex flex-wrap gap-4">
            {navItems.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="font-semibold text-[var(--ink-primary)] hover:underline"
              >
                {item.label}
              </a>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
}
