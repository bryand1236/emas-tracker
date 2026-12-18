"use client";

import React, { useEffect } from "react";
import {
  formatRp,
  formatRpPerGram,
  formatRpSigned,
} from "@/lib/signals";
import type { GoPayEmasQuote } from "@/lib/types";
import { useLocalStorageValue } from "@/lib/use-local-storage";
import {
  AlertIcon,
  HoldBalanceIcon,
  TrendBuyIcon,
  TrendSellIcon,
} from "./Icons";

interface PortfolioCalculatorProps {
  gopayQuote: GoPayEmasQuote;
  onAvgBuyPriceChange: (price: number | null) => void;
  onPositionChange?: (pos: {
    grams: number | null;
    avgBuyPrice: number | null;
    targetPct: number;
  }) => void;
}

export function PortfolioCalculator({
  gopayQuote,
  onAvgBuyPriceChange,
  onPositionChange,
}: PortfolioCalculatorProps) {
  const [gramsInput, setGramsInput] = useLocalStorageValue(
    "emas-tracker-calc-grams",
    "5"
  );
  const [avgBuyInput, setAvgBuyInput] = useLocalStorageValue(
    "emas-tracker-calc-buy",
    ""
  );
  const [targetPctInput, setTargetPctInput] = useLocalStorageValue(
    "emas-tracker-calc-target",
    "8"
  );

  const grams = Number.parseFloat(gramsInput.replace(",", "."));
  const avgBuy = Number.parseFloat(avgBuyInput.replace(/[^\d.]/g, ""));
  const targetPct = Number.parseFloat(targetPctInput.replace(",", "."));

  const hasInvalidGrams =
    gramsInput.trim() !== "" && (!Number.isFinite(grams) || grams <= 0);
  const hasInvalidBuy =
    avgBuyInput.trim() !== "" && (!Number.isFinite(avgBuy) || avgBuy <= 0);
  const hasInvalidTarget =
    targetPctInput.trim() !== "" &&
    (!Number.isFinite(targetPct) || targetPct < 0 || targetPct > 200);

  const safeTargetPct =
    Number.isFinite(targetPct) && targetPct >= 0 ? targetPct : 8;

  useEffect(() => {
    const validAvg = !hasInvalidBuy && Number.isFinite(avgBuy) && avgBuy > 0 ? avgBuy : null;
    const validGrams = !hasInvalidGrams && Number.isFinite(grams) && grams > 0 ? grams : null;
    onAvgBuyPriceChange(validAvg);
    onPositionChange?.({
      grams: validGrams,
      avgBuyPrice: validAvg,
      targetPct: safeTargetPct,
    });
  }, [avgBuy, grams, hasInvalidBuy, hasInvalidGrams, safeTargetPct, onAvgBuyPriceChange, onPositionChange]);

  const isConfigured =
    !hasInvalidGrams &&
    !hasInvalidBuy &&
    !hasInvalidTarget &&
    Number.isFinite(grams) &&
    grams > 0 &&
    Number.isFinite(avgBuy) &&
    avgBuy > 0;

  const effectiveBuy = gopayQuote.effectiveBuyIdrPerGram;
  const effectiveSell = gopayQuote.effectiveSellIdrPerGram;
  const breakEvenRisePct = gopayQuote.breakEvenRisePct;

  const netSellProceeds = isConfigured ? grams * effectiveSell : 0;
  const totalCost = isConfigured ? grams * avgBuy : 0;
  const netProfitIdr = netSellProceeds - totalCost;
  const netReturnPct = totalCost > 0 ? (netProfitIdr / totalCost) * 100 : 0;

  const targetSellPrice = isConfigured
    ? Math.round(avgBuy * (1 + safeTargetPct / 100))
    : null;
  const priceGapToBreakEven = isConfigured ? avgBuy - effectiveSell : 0;
  const breakEvenGapPct =
    isConfigured && effectiveSell > 0 && priceGapToBreakEven > 0
      ? (priceGapToBreakEven / effectiveSell) * 100
      : 0;

  let personalVerdict: {
    status: "sell" | "hold" | "buy";
    label: string;
    detail: string;
  } | null = null;

  if (isConfigured && targetSellPrice !== null) {
    if (netReturnPct >= safeTargetPct) {
      personalVerdict = {
        status: "sell",
        label: "Sell Target Reached",
        detail: `Effective GoPay Emas Sell (${formatRpPerGram(effectiveSell)}) clears your ${safeTargetPct}% target after spread and tax. Selling now locks in ${formatRpSigned(netProfitIdr)}.`,
      };
    } else if (netProfitIdr > 0) {
      personalVerdict = {
        status: "hold",
        label: "Above Break-Even (Hold)",
        detail: `Your position is net positive (+${netReturnPct.toFixed(2)}%), while Sell needs ${formatRpPerGram(targetSellPrice)} to reach your ${safeTargetPct}% target.`,
      };
    } else {
      personalVerdict = {
        status: "buy",
        label: "Below Break-Even (Hold or DCA)",
        detail: `Effective Sell (${formatRpPerGram(effectiveSell)}) sits ${formatRpPerGram(Math.abs(priceGapToBreakEven))} (+${breakEvenGapPct.toFixed(2)}%) below your cost basis. Today's fresh Buy (${formatRpPerGram(effectiveBuy)}) requires a +${breakEvenRisePct.toFixed(2)}% move to clear spread.`,
      };
    }
  }

  return (
    <section
      id="calculator"
      aria-labelledby="calculator-heading"
      className="surface-card rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="calculator-heading"
            className="text-lg font-semibold tracking-tight text-[var(--ink-primary)]"
          >
            GoPay Emas Break-Even &amp; Profit Calculator
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Track your GoPay Emas balance against effective Buy (
            {formatRpPerGram(effectiveBuy)}) and Sell (
            {formatRpPerGram(effectiveSell)}) rates after spread and tax.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setGramsInput("5");
              setAvgBuyInput(String(Math.round(effectiveBuy * 0.92)));
              setTargetPctInput("8");
            }}
            className="min-h-[44px] rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-hover)]"
          >
            Fill sample 5g position
          </button>
          {avgBuyInput.trim() !== "" ? (
            <button
              type="button"
              onClick={() => setAvgBuyInput("")}
              className="min-h-[44px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
            >
              Clear
            </button>
          ) : null}
        </div>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-12">
        {/* Position Inputs */}
        <div className="grid gap-4 sm:grid-cols-3 lg:col-span-7">
          <div>
            <label
              htmlFor="calc-grams"
              className="block text-sm font-semibold text-[var(--ink-primary)]"
            >
              Holdings (grams)
            </label>
            <input
              id="calc-grams"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={gramsInput}
              onChange={(e) => setGramsInput(e.target.value)}
              aria-invalid={hasInvalidGrams}
              aria-describedby={hasInvalidGrams ? "calc-grams-err" : "calc-grams-hint"}
              placeholder="e.g. 5.5"
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[var(--border-control)] bg-[var(--bg-ground)] px-3 text-sm font-medium tabular-nums text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)]"
            />
            {hasInvalidGrams ? (
              <p
                id="calc-grams-err"
                className="mt-1.5 flex items-center gap-1 text-xs font-medium text-[var(--signal-sell-ink)]"
              >
                <AlertIcon className="h-3.5 w-3.5 shrink-0" />
                Enter a positive gram amount.
              </p>
            ) : (
              <p
                id="calc-grams-hint"
                className="mt-1.5 text-xs text-[var(--ink-secondary)]"
              >
                Total grams held in GoPay Emas
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="calc-avg-buy"
              className="block text-sm font-semibold text-[var(--ink-primary)]"
            >
              Avg Buy Price (Rp/g)
            </label>
            <input
              id="calc-avg-buy"
              type="number"
              inputMode="numeric"
              min="0"
              step="1000"
              value={avgBuyInput}
              onChange={(e) => setAvgBuyInput(e.target.value)}
              aria-invalid={hasInvalidBuy}
              aria-describedby={hasInvalidBuy ? "calc-buy-err" : "calc-buy-hint"}
              placeholder={String(Math.round(effectiveBuy * 0.94))}
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[var(--border-control)] bg-[var(--bg-ground)] px-3 text-sm font-medium tabular-nums text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)]"
            />
            {hasInvalidBuy ? (
              <p
                id="calc-buy-err"
                className="mt-1.5 flex items-center gap-1 text-xs font-medium text-[var(--signal-sell-ink)]"
              >
                <AlertIcon className="h-3.5 w-3.5 shrink-0" />
                Enter an average buy price above 0.
              </p>
            ) : (
              <p
                id="calc-buy-hint"
                className="mt-1.5 text-xs text-[var(--ink-secondary)]"
              >
                Your all-in modal per gram
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="calc-target"
              className="block text-sm font-semibold text-[var(--ink-primary)]"
            >
              Target Net Profit (%)
            </label>
            <input
              id="calc-target"
              type="number"
              inputMode="decimal"
              min="0"
              max="200"
              step="0.5"
              value={targetPctInput}
              onChange={(e) => setTargetPctInput(e.target.value)}
              aria-invalid={hasInvalidTarget}
              aria-describedby={
                hasInvalidTarget ? "calc-target-err" : "calc-target-hint"
              }
              placeholder="8"
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[var(--border-control)] bg-[var(--bg-ground)] px-3 text-sm font-medium tabular-nums text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)]"
            />
            {hasInvalidTarget ? (
              <p
                id="calc-target-err"
                className="mt-1.5 flex items-center gap-1 text-xs font-medium text-[var(--signal-sell-ink)]"
              >
                <AlertIcon className="h-3.5 w-3.5 shrink-0" />
                Enter a target between 0% and 200%.
              </p>
            ) : (
              <p
                id="calc-target-hint"
                className="mt-1.5 text-xs text-[var(--ink-secondary)]"
              >
                Net return goal after spread
              </p>
            )}
          </div>
        </div>

        {/* Verdict & Net P&L Panel */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5 lg:col-span-5">
          {!isConfigured || !personalVerdict ? (
            <div className="space-y-3">
              <p className="text-sm font-semibold text-[var(--ink-primary)]">
                Enter your average buy price to unlock position tracking
              </p>
              <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
                A new purchase today at{" "}
                <strong className="font-semibold text-[var(--ink-primary)]">
                  {formatRpPerGram(effectiveBuy)}
                </strong>{" "}
                against an effective Sell rate of{" "}
                <strong className="font-semibold text-[var(--ink-primary)]">
                  {formatRpPerGram(effectiveSell)}
                </strong>{" "}
                faces a{" "}
                <strong className="font-semibold text-[var(--ink-primary)]">
                  {gopayQuote.effectiveSpreadPct.toFixed(2)}%
                </strong>{" "}
                effective spread ({gopayQuote.feeNotes}). Gold must rise{" "}
                <strong className="font-semibold text-[var(--accent-amber-text)]">
                  +{breakEvenRisePct.toFixed(2)}%
                </strong>{" "}
                to break even.
              </p>
              <dl className="grid grid-cols-2 gap-3 border-t border-[var(--border-subtle)] pt-3 text-xs">
                <div>
                  <dt className="text-[var(--ink-secondary)]">Effective Buy</dt>
                  <dd className="mt-0.5 font-semibold tabular-nums text-[var(--ink-primary)]">
                    {formatRpPerGram(effectiveBuy)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--ink-secondary)]">
                    Break-Even Rise
                  </dt>
                  <dd className="mt-0.5 font-semibold tabular-nums text-[var(--accent-amber-text)]">
                    +{breakEvenRisePct.toFixed(2)}%
                  </dd>
                </div>
              </dl>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`signal-pill inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-bold ${
                    personalVerdict.status === "sell"
                      ? "border-[var(--signal-sell-border)] bg-[var(--signal-sell-bg)] text-[var(--signal-sell-ink)]"
                      : personalVerdict.status === "buy"
                        ? "border-[var(--signal-buy-border)] bg-[var(--signal-buy-bg)] text-[var(--signal-buy-ink)]"
                        : "border-[var(--signal-hold-border)] bg-[var(--signal-hold-bg)] text-[var(--signal-hold-ink)]"
                  }`}
                >
                  {personalVerdict.status === "sell" ? (
                    <TrendSellIcon className="h-3.5 w-3.5" />
                  ) : personalVerdict.status === "buy" ? (
                    <TrendBuyIcon className="h-3.5 w-3.5" />
                  ) : (
                    <HoldBalanceIcon className="h-3.5 w-3.5" />
                  )}
                  {personalVerdict.label}
                </span>

                <span
                  className={`tabular-nums text-base font-extrabold ${
                    netProfitIdr >= 0
                      ? "text-[var(--signal-buy-ink)]"
                      : "text-[var(--signal-sell-ink)]"
                  }`}
                >
                  {formatRpSigned(netProfitIdr)} (
                  {netReturnPct >= 0 ? "+" : ""}
                  {netReturnPct.toFixed(2)}%)
                </span>
              </div>

              <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
                {personalVerdict.detail}
              </p>

              <dl className="grid grid-cols-2 gap-3 border-t border-[var(--border-subtle)] pt-3 text-xs">
                <div>
                  <dt className="text-[var(--ink-secondary)]">
                    Net Sell Proceeds
                  </dt>
                  <dd className="mt-0.5 font-semibold tabular-nums text-[var(--ink-primary)]">
                    {formatRp(netSellProceeds)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--ink-secondary)]">Cost Basis</dt>
                  <dd className="mt-0.5 font-semibold tabular-nums text-[var(--ink-primary)]">
                    {formatRp(totalCost)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--ink-secondary)]">Break-Even Gap</dt>
                  <dd
                    className={`mt-0.5 font-semibold tabular-nums ${
                      priceGapToBreakEven <= 0
                        ? "text-[var(--signal-buy-ink)]"
                        : "text-[var(--signal-hold-ink)]"
                    }`}
                  >
                    {priceGapToBreakEven <= 0
                      ? `+${formatRpPerGram(Math.abs(priceGapToBreakEven))} cushion`
                      : `+${breakEvenGapPct.toFixed(2)}% (${formatRpPerGram(priceGapToBreakEven)})`}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--ink-secondary)]">
                    Target Sell Rate
                  </dt>
                  <dd className="mt-0.5 font-semibold tabular-nums text-[var(--ink-primary)]">
                    {targetSellPrice
                      ? formatRpPerGram(targetSellPrice)
                      : "n/a"}
                  </dd>
                </div>
              </dl>

              <p className="border-t border-[var(--border-subtle)] pt-2.5 font-mono text-[11px] text-[var(--ink-secondary)]">
                New buy hurdle: +{breakEvenRisePct.toFixed(2)}% (
                {gopayQuote.feeNotes})
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
