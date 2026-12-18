"use client";

import React, { useMemo, useState } from "react";
import { formatRp } from "@/lib/signals";
import type { DenominationRow, GoPayEmasQuote } from "@/lib/types";

interface DenominationTableProps {
  denominations: DenominationRow[];
  antamBuybackIdr: number | null;
  antamUpdatedLabel: string | null;
  pegadaianUpdatedLabel: string | null;
  gopayQuote: GoPayEmasQuote;
}

type WeightFilter = "all" | "small" | "mid" | "large";
type SortCol = "weight" | "antam" | "perGram" | "pegadaian";

function SortDirectionIcon({
  active,
  ascending,
}: {
  active: boolean;
  ascending: boolean;
}) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      className={`h-3.5 w-3.5 shrink-0 ${
        active ? "text-[var(--accent-amber-text)]" : "text-[var(--ink-secondary)] opacity-60"
      }`}
      aria-hidden="true"
    >
      {active ? (
        ascending ? (
          <path
            d="M8 12.5V3.5M4.5 7L8 3.5L11.5 7"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : (
          <path
            d="M8 3.5V12.5M4.5 9L8 12.5L11.5 9"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )
      ) : (
        <path
          d="M5.5 6.25L8 3.75L10.5 6.25M5.5 9.75L8 12.25L10.5 9.75"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

function resolvePegadaianPerGram(row: DenominationRow): number | null {
  if (row.pegadaianPerGramIdr !== null && Number.isFinite(row.pegadaianPerGramIdr)) {
    return row.pegadaianPerGramIdr;
  }
  if (
    row.pegadaianTotalIdr !== null &&
    Number.isFinite(row.pegadaianTotalIdr) &&
    row.weightGrams > 0
  ) {
    return Math.round(row.pegadaianTotalIdr / row.weightGrams);
  }
  return null;
}

export function DenominationTable({
  denominations,
  antamBuybackIdr,
  antamUpdatedLabel,
  pegadaianUpdatedLabel,
  gopayQuote,
}: DenominationTableProps) {
  const [filter, setFilter] = useState<WeightFilter>("all");
  const [sortCol, setSortCol] = useState<SortCol>("weight");
  const [sortAsc, setSortAsc] = useState(true);

  const toggleSort = (col: SortCol) => {
    if (sortCol === col) {
      setSortAsc((prev) => !prev);
    } else {
      setSortCol(col);
      setSortAsc(true);
    }
  };

  const rows = useMemo(() => {
    const filtered = denominations.filter((d) => {
      if (filter === "small") return d.weightGrams <= 5;
      if (filter === "mid") return d.weightGrams > 5 && d.weightGrams <= 50;
      if (filter === "large") return d.weightGrams >= 100;
      return true;
    });

    return [...filtered].sort((a, b) => {
      const dir = sortAsc ? 1 : -1;
      if (sortCol === "weight") return (a.weightGrams - b.weightGrams) * dir;
      if (sortCol === "antam") {
        return ((a.antamTotalIdr ?? 0) - (b.antamTotalIdr ?? 0)) * dir;
      }
      if (sortCol === "perGram") {
        return ((a.antamPerGramIdr ?? 0) - (b.antamPerGramIdr ?? 0)) * dir;
      }
      const aPeg = resolvePegadaianPerGram(a) ?? 0;
      const bPeg = resolvePegadaianPerGram(b) ?? 0;
      return (aPeg - bPeg) * dir;
    });
  }, [denominations, filter, sortCol, sortAsc]);

  const filterOptions: { id: WeightFilter; label: string }[] = [
    { id: "all", label: "All" },
    { id: "small", label: "0.5g - 5g" },
    { id: "mid", label: "10g - 50g" },
    { id: "large", label: "100g+" },
  ];

  return (
    <section
      id="table"
      aria-labelledby="table-heading"
      className="surface-card rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2
            id="table-heading"
            className="text-lg font-semibold tracking-tight text-[var(--ink-primary)]"
          >
            ANTAM Logam Mulia &amp; Pegadaian Price Table
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Physical bar prices across denominations compared per gram against
            GoPay Emas Buy (
            <span className="tabular-nums font-medium text-[var(--ink-primary)]">
              {formatRp(gopayQuote.buyIdrPerGram, { fallback: "n/a" })}/g
            </span>
            ).
          </p>
        </div>

        {antamBuybackIdr ? (
          <div className="inline-flex items-center gap-2.5 rounded-lg border border-[var(--signal-buy-border)] bg-[var(--signal-buy-bg)] px-3.5 py-2">
            <span className="text-xs font-semibold text-[var(--signal-buy-ink)]">
              ANTAM Official Buyback
            </span>
            <span className="tabular-nums text-sm font-bold text-[var(--signal-buy-ink)]">
              {formatRp(antamBuybackIdr, { fallback: "n/a" })}/g
            </span>
          </div>
        ) : null}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Filter gold bar weights"
          className="flex flex-wrap gap-1.5"
        >
          {filterOptions.map((f) => {
            const active = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(f.id)}
                className={`min-h-[44px] rounded-lg border px-3.5 text-xs font-semibold transition-colors ${
                  active
                    ? "border-[var(--accent-amber-fill)] bg-[var(--accent-amber-tint)] text-[var(--accent-amber-text)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-[var(--ink-secondary)]">
          {antamUpdatedLabel ? <span>ANTAM: {antamUpdatedLabel}</span> : null}
          {antamUpdatedLabel && pegadaianUpdatedLabel ? <span>|</span> : null}
          {pegadaianUpdatedLabel ? (
            <span>Pegadaian: {pegadaianUpdatedLabel}</span>
          ) : null}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="mt-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-sm text-[var(--ink-secondary)]">
          No denomination rows match this filter or the daily table has not
          synced yet. Select &ldquo;All&rdquo; or trigger a sync below.
        </div>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="table-heading"
          className="table-wrapper mt-4 rounded-lg border border-[var(--border-subtle)]"
        >
          <table className="ledger-table text-sm tabular-nums">
            <caption className="sr-only">
              Daily Indonesian ANTAM Logam Mulia and Pegadaian gold prices by
              weight compared with GoPay Emas per-gram rate
            </caption>
            <thead>
              <tr className="text-left text-xs font-semibold text-[var(--ink-secondary)]">
                <th
                  scope="col"
                  aria-sort={
                    sortCol === "weight"
                      ? sortAsc
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                  className="px-4 py-2.5"
                >
                  <button
                    type="button"
                    onClick={() => toggleSort("weight")}
                    className="inline-flex min-h-[44px] items-center gap-1.5 font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  >
                    <span>Denomination</span>
                    <SortDirectionIcon
                      active={sortCol === "weight"}
                      ascending={sortAsc}
                    />
                  </button>
                </th>
                <th
                  scope="col"
                  aria-sort={
                    sortCol === "antam"
                      ? sortAsc
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                  className="px-4 py-2.5 text-right"
                >
                  <button
                    type="button"
                    onClick={() => toggleSort("antam")}
                    className="inline-flex min-h-[44px] items-center justify-end gap-1.5 font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  >
                    <span>ANTAM Base</span>
                    <SortDirectionIcon
                      active={sortCol === "antam"}
                      ascending={sortAsc}
                    />
                  </button>
                </th>
                <th scope="col" className="px-4 py-2.5 text-right">
                  +PPh 22 (0.25%)
                </th>
                <th
                  scope="col"
                  aria-sort={
                    sortCol === "perGram"
                      ? sortAsc
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                  className="px-4 py-2.5 text-right"
                >
                  <button
                    type="button"
                    onClick={() => toggleSort("perGram")}
                    className="inline-flex min-h-[44px] items-center justify-end gap-1.5 font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  >
                    <span>ANTAM / g</span>
                    <SortDirectionIcon
                      active={sortCol === "perGram"}
                      ascending={sortAsc}
                    />
                  </button>
                </th>
                <th
                  scope="col"
                  aria-sort={
                    sortCol === "pegadaian"
                      ? sortAsc
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                  className="px-4 py-2.5 text-right"
                >
                  <button
                    type="button"
                    onClick={() => toggleSort("pegadaian")}
                    className="inline-flex min-h-[44px] items-center justify-end gap-1.5 font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  >
                    <span>Pegadaian / g</span>
                    <SortDirectionIcon
                      active={sortCol === "pegadaian"}
                      ascending={sortAsc}
                    />
                  </button>
                </th>
                <th scope="col" className="px-4 py-2.5 text-right">
                  vs GoPay / g
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const pegadaianPerGram = resolvePegadaianPerGram(row);
                const diffPct =
                  row.antamPerGramIdr && gopayQuote.buyIdrPerGram > 0
                    ? ((row.antamPerGramIdr - gopayQuote.buyIdrPerGram) /
                        gopayQuote.buyIdrPerGram) *
                      100
                    : null;

                return (
                  <tr
                    key={row.weightGrams}
                    className="transition-colors hover:bg-[var(--bg-surface)]"
                  >
                    <th
                      scope="row"
                      className="px-4 py-3 text-left font-semibold text-[var(--ink-primary)]"
                    >
                      {row.label}
                    </th>
                    <td
                      data-label="ANTAM Base"
                      className="px-4 py-3 text-right font-medium text-[var(--ink-primary)]"
                    >
                      {formatRp(row.antamTotalIdr, { fallback: "n/a" })}
                    </td>
                    <td
                      data-label="+PPh 22 (0.25%)"
                      className="px-4 py-3 text-right text-[var(--ink-secondary)]"
                    >
                      {formatRp(row.antamWithTaxIdr, { fallback: "n/a" })}
                    </td>
                    <td
                      data-label="ANTAM / g"
                      className="px-4 py-3 text-right font-semibold text-[var(--ink-primary)]"
                    >
                      {formatRp(row.antamPerGramIdr, { fallback: "n/a" })}
                    </td>
                    <td
                      data-label="Pegadaian / g"
                      className="px-4 py-3 text-right text-[var(--ink-secondary)]"
                    >
                      {formatRp(pegadaianPerGram, { fallback: "n/a" })}
                    </td>
                    <td
                      data-label="vs GoPay / g"
                      className="px-4 py-3 text-right font-semibold"
                    >
                      {diffPct !== null ? (
                        <span
                          className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold ${
                            diffPct > 0
                              ? "bg-[var(--signal-hold-bg)] text-[var(--signal-hold-ink)]"
                              : "bg-[var(--signal-buy-bg)] text-[var(--signal-buy-ink)]"
                          }`}
                        >
                          {diffPct > 0 ? "+" : ""}
                          {diffPct.toFixed(1)}%
                        </span>
                      ) : (
                        <span className="text-[var(--ink-secondary)]">n/a</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
