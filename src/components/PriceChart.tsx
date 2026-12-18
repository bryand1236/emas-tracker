"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  enrichHistoryWithMovingAverages,
  formatRp,
  formatRpCompact,
  formatRpPerGram,
} from "@/lib/signals";
import type { PricePoint, RecommendationSignal } from "@/lib/types";

interface PriceChartProps {
  history: PricePoint[];
  avgBuyPriceIdr: number | null;
  metrics?: RecommendationSignal["metrics"];
}

type RangeKey = "14D" | "30D" | "90D";

const RANGES: RangeKey[] = ["14D", "30D", "90D"];

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function formatShortDate(iso: string): string {
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  const monthIdx = Number(parts[1]) - 1;
  return `${Number(parts[2])} ${MONTHS[monthIdx] ?? parts[1]}`;
}

export function PriceChart({
  history,
  avgBuyPriceIdr,
  metrics,
}: PriceChartProps) {
  const [range, setRange] = useState<RangeKey>("90D");
  const [showSma7, setShowSma7] = useState(true);
  const [showSma20, setShowSma20] = useState(true);
  const [showBand, setShowBand] = useState(true);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const enriched = useMemo(() => {
    const valid = [...history]
      .filter(
        (pt) =>
          pt && Number.isFinite(pt.spotIdrPerGram) && pt.spotIdrPerGram > 0
      )
      .sort((a, b) => a.date.localeCompare(b.date));

    const hasPrecomputedSma = valid.some(
      (pt) => pt.sma7Idr !== undefined || pt.sma20Idr !== undefined
    );
    return hasPrecomputedSma ? valid : enrichHistoryWithMovingAverages(valid);
  }, [history]);

  const high30d = metrics?.high30dIdr;
  const low30d = metrics?.low30dIdr;

  const band30d = useMemo(() => {
    if (high30d && low30d && high30d > low30d) {
      return {
        high: high30d,
        low: low30d,
      };
    }
    const window30 = enriched.slice(-30);
    if (window30.length < 2) return null;
    let high = -Infinity;
    let low = Infinity;
    for (const pt of window30) {
      const h =
        pt.highIdrPerGram && pt.highIdrPerGram > pt.spotIdrPerGram
          ? pt.highIdrPerGram
          : pt.spotIdrPerGram;
      const l =
        pt.lowIdrPerGram && pt.lowIdrPerGram < pt.spotIdrPerGram
          ? pt.lowIdrPerGram
          : pt.spotIdrPerGram;
      if (h > high) high = h;
      if (l < low) low = l;
    }
    if (!Number.isFinite(high) || !Number.isFinite(low) || high <= low) {
      return null;
    }
    return { high: Math.round(high), low: Math.round(low) };
  }, [enriched, high30d, low30d]);

  const visible = useMemo(() => {
    const count = range === "14D" ? 14 : range === "30D" ? 30 : 90;
    return enriched.slice(-count);
  }, [enriched, range]);

  const chartStats = useMemo(() => {
    if (visible.length === 0) return null;

    const spotValues = visible.map((pt) => pt.spotIdrPerGram);
    const seriesMin = Math.min(...spotValues);
    const seriesMax = Math.max(...spotValues);

    const values = [...spotValues];
    for (const pt of visible) {
      if (showSma7 && pt.sma7Idr) values.push(pt.sma7Idr);
      if (showSma20 && pt.sma20Idr) values.push(pt.sma20Idr);
    }
    if (showBand && band30d) {
      values.push(band30d.high, band30d.low);
    }

    const hasReasonableAvgBuy =
      avgBuyPriceIdr !== null &&
      Number.isFinite(avgBuyPriceIdr) &&
      avgBuyPriceIdr > 0 &&
      avgBuyPriceIdr >= seriesMin * 0.72 &&
      avgBuyPriceIdr <= seriesMax * 1.28;

    if (hasReasonableAvgBuy && avgBuyPriceIdr) {
      values.push(avgBuyPriceIdr);
    }

    const rawMin = Math.min(...values);
    const rawMax = Math.max(...values);
    const pad = Math.max(12000, Math.round((rawMax - rawMin) * 0.14));
    const min = rawMin - pad;
    const max = rawMax + pad;
    const span = Math.max(1, max - min);

    const width = 680;
    const height = 264;
    const padLeft = 72;
    const padRight = 16;
    const padTop = 20;
    const padBottom = 28;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const toX = (i: number) =>
      visible.length <= 1
        ? padLeft + plotW / 2
        : padLeft + (i / (visible.length - 1)) * plotW;

    const toY = (v: number) => padTop + (1 - (v - min) / span) * plotH;

    const linePath = visible
      .map(
        (pt, i) =>
          `${i === 0 ? "M" : "L"}${toX(i).toFixed(1)},${toY(pt.spotIdrPerGram).toFixed(1)}`
      )
      .join(" ");

    const buildLinePath = (
      selector: (pt: PricePoint) => number | null | undefined
    ) => {
      const segments: string[] = [];
      let penDown = false;
      visible.forEach((pt, i) => {
        const val = selector(pt);
        if (val && Number.isFinite(val)) {
          segments.push(
            `${penDown ? "L" : "M"}${toX(i).toFixed(1)},${toY(val).toFixed(1)}`
          );
          penDown = true;
        } else {
          penDown = false;
        }
      });
      return segments.join(" ");
    };

    const sma7Path = buildLinePath((pt) => pt.sma7Idr);
    const sma20Path = buildLinePath((pt) => pt.sma20Idr);

    const avgY =
      hasReasonableAvgBuy && avgBuyPriceIdr ? toY(avgBuyPriceIdr) : null;
    const isAvgOffScale =
      avgBuyPriceIdr !== null &&
      Number.isFinite(avgBuyPriceIdr) &&
      avgBuyPriceIdr > 0 &&
      !hasReasonableAvgBuy;

    const bandTopY = showBand && band30d ? toY(band30d.high) : null;
    const bandBottomY = showBand && band30d ? toY(band30d.low) : null;

    const yTicks = [0, 0.33, 0.67, 1].map((frac) => {
      const val = max - frac * span;
      return {
        y: padTop + frac * plotH,
        label: formatRpCompact(val),
      };
    });

    const firstPrice = visible[0].spotIdrPerGram;
    const lastPrice = visible[visible.length - 1].spotIdrPerGram;
    const changePct =
      firstPrice > 0 ? ((lastPrice - firstPrice) / firstPrice) * 100 : 0;

    return {
      width,
      height,
      padTop,
      plotH,
      padLeft,
      plotW,
      toX,
      toY,
      linePath,
      sma7Path,
      sma20Path,
      avgY,
      isAvgOffScale,
      bandTopY,
      bandBottomY,
      yTicks,
      changePct,
      low: seriesMin,
      high: seriesMax,
    };
  }, [visible, showSma7, showSma20, showBand, band30d, avgBuyPriceIdr]);

  const focusedIdx =
    activeIndex !== null && activeIndex < visible.length
      ? activeIndex
      : visible.length - 1;
  const focusedPoint = visible[focusedIdx];

  const handlePointer = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!chartStats || visible.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = ((e.clientX - rect.left) / rect.width) * chartStats.width;
    const clamped = Math.max(
      chartStats.padLeft,
      Math.min(chartStats.padLeft + chartStats.plotW, relX)
    );
    const ratio = (clamped - chartStats.padLeft) / chartStats.plotW;
    const idx = Math.round(ratio * (visible.length - 1));
    setActiveIndex(Math.max(0, Math.min(visible.length - 1, idx)));
  };

  const handleTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number
  ) => {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % RANGES.length;
    else if (e.key === "ArrowLeft")
      nextIdx = (idx - 1 + RANGES.length) % RANGES.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = RANGES.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      setRange(RANGES[nextIdx]);
      setActiveIndex(null);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  if (!chartStats || !focusedPoint) {
    return (
      <div className="surface-card rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
        <h2 className="text-base font-semibold tracking-tight text-[var(--ink-primary)]">
          90-Day Gold Price History (IDR/g)
        </h2>
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">
          No daily price history is cached yet. Run a price sync to populate the
          historical trend and moving averages.
        </p>
      </div>
    );
  }

  const rangeLabel =
    range === "90D" ? "90-Day" : range === "30D" ? "30-Day" : "14-Day";

  return (
    <div className="surface-card flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-[var(--ink-primary)]">
            {rangeLabel} Gold Price History (IDR/g)
          </h2>
          <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
            Spot IDR/g trajectory over the last {visible.length} trading days
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Chart timeframe"
            className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5"
          >
            {RANGES.map((key, idx) => {
              const selected = range === key;
              return (
                <button
                  key={key}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  onClick={() => {
                    setRange(key);
                    setActiveIndex(null);
                  }}
                  className={`min-h-[44px] rounded-md px-3 text-xs font-semibold transition-colors ${
                    selected
                      ? "bg-[var(--bg-elevated)] text-[var(--ink-primary)]"
                      : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {key}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            aria-pressed={showSma7}
            onClick={() => setShowSma7((prev) => !prev)}
            className={`min-h-[44px] rounded-lg border px-3 text-xs font-semibold transition-colors ${
              showSma7
                ? "border-[var(--border-control)] bg-[var(--accent-amber-tint)] text-[var(--accent-amber-text)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            7D SMA
          </button>

          <button
            type="button"
            aria-pressed={showSma20}
            onClick={() => setShowSma20((prev) => !prev)}
            className={`min-h-[44px] rounded-lg border px-3 text-xs font-semibold transition-colors ${
              showSma20
                ? "border-[var(--border-control)] bg-[var(--accent-amber-tint)] text-[var(--accent-amber-text)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            20D SMA
          </button>

          {band30d ? (
            <button
              type="button"
              aria-pressed={showBand}
              onClick={() => setShowBand((prev) => !prev)}
              className={`min-h-[44px] rounded-lg border px-3 text-xs font-semibold transition-colors ${
                showBand
                  ? "border-[var(--border-control)] bg-[var(--bg-hover)] text-[var(--ink-primary)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              30D Band
            </button>
          ) : null}
        </div>
      </div>

      {/* Selected point inspection readout */}
      <div
        aria-live="polite"
        className="mt-4 flex flex-wrap items-baseline justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5"
      >
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="font-mono text-xs text-[var(--ink-secondary)]">
            {focusedPoint.date}
          </span>
          <span className="tabular-nums text-sm font-bold text-[var(--ink-primary)]">
            {formatRpPerGram(focusedPoint.spotIdrPerGram)}
          </span>
          {showSma7 && focusedPoint.sma7Idr ? (
            <span className="tabular-nums text-xs text-[var(--ink-secondary)]">
              7D SMA: {formatRp(focusedPoint.sma7Idr)}
            </span>
          ) : null}
          {showSma20 && focusedPoint.sma20Idr ? (
            <span className="tabular-nums text-xs text-[var(--ink-secondary)]">
              20D SMA: {formatRp(focusedPoint.sma20Idr)}
            </span>
          ) : null}
          {chartStats.isAvgOffScale && avgBuyPriceIdr ? (
            <span className="tabular-nums text-xs font-medium text-[var(--signal-buy-ink)]">
              Your Avg: {formatRp(avgBuyPriceIdr)} (off-scale)
            </span>
          ) : null}
        </div>

        <span
          className={`tabular-nums text-xs font-semibold ${
            chartStats.changePct >= 0
              ? "text-[var(--signal-buy-ink)]"
              : "text-[var(--signal-sell-ink)]"
          }`}
        >
          {range}: {chartStats.changePct >= 0 ? "+" : ""}
          {chartStats.changePct.toFixed(2)}%
        </span>
      </div>

      {/* Clean SVG Chart (no decorative gradients or glows) */}
      <div className="mt-3">
        <svg
          viewBox={`0 0 ${chartStats.width} ${chartStats.height}`}
          className="h-auto w-full touch-pan-y select-none"
          role="img"
          aria-label={`${rangeLabel} Indonesian gold price chart over ${visible.length} days. Latest spot ${formatRpPerGram(focusedPoint.spotIdrPerGram)}.`}
          onPointerMove={handlePointer}
          onPointerDown={handlePointer}
          onPointerLeave={(e) => {
            if (e.pointerType === "mouse") {
              setActiveIndex(null);
            }
          }}
        >
          {/* 30-day High / Low support-resistance band */}
          {chartStats.bandTopY !== null &&
          chartStats.bandBottomY !== null &&
          band30d ? (
            <g>
              <rect
                x={chartStats.padLeft}
                y={chartStats.bandTopY}
                width={chartStats.plotW}
                height={Math.max(0, chartStats.bandBottomY - chartStats.bandTopY)}
                fill="var(--bg-surface)"
                fillOpacity="0.6"
              />
              <line
                x1={chartStats.padLeft}
                x2={chartStats.padLeft + chartStats.plotW}
                y1={chartStats.bandTopY}
                y2={chartStats.bandTopY}
                stroke="var(--border-control)"
                strokeDasharray="3 4"
                strokeOpacity="0.55"
                strokeWidth="1"
              />
              <line
                x1={chartStats.padLeft}
                x2={chartStats.padLeft + chartStats.plotW}
                y1={chartStats.bandBottomY}
                y2={chartStats.bandBottomY}
                stroke="var(--border-control)"
                strokeDasharray="3 4"
                strokeOpacity="0.55"
                strokeWidth="1"
              />
              <text
                x={chartStats.padLeft + chartStats.plotW - 4}
                y={Math.max(12, chartStats.bandTopY - 4)}
                textAnchor="end"
                fill="var(--ink-secondary)"
                fontSize="10"
              >
                30D High {formatRpCompact(band30d.high)}
              </text>
              <text
                x={chartStats.padLeft + chartStats.plotW - 4}
                y={Math.min(
                  chartStats.padTop + chartStats.plotH - 4,
                  chartStats.bandBottomY + 12
                )}
                textAnchor="end"
                fill="var(--ink-secondary)"
                fontSize="10"
              >
                30D Low {formatRpCompact(band30d.low)}
              </text>
            </g>
          ) : null}

          {/* Horizontal Y-axis gridlines & labels */}
          {chartStats.yTicks.map((tick, idx) => (
            <g key={idx}>
              <line
                x1={chartStats.padLeft}
                x2={chartStats.padLeft + chartStats.plotW}
                y1={tick.y}
                y2={tick.y}
                stroke="var(--border-subtle)"
                strokeWidth="1"
              />
              <text
                x={chartStats.padLeft - 8}
                y={tick.y + 4}
                textAnchor="end"
                fill="var(--ink-secondary)"
                fontSize="10.5"
              >
                {tick.label}
              </text>
            </g>
          ))}

          {/* User average buy price reference line */}
          {chartStats.avgY !== null && avgBuyPriceIdr ? (
            <g>
              <line
                x1={chartStats.padLeft}
                x2={chartStats.padLeft + chartStats.plotW}
                y1={chartStats.avgY}
                y2={chartStats.avgY}
                stroke="var(--signal-buy-ink)"
                strokeDasharray="4 4"
                strokeWidth="1.5"
              />
              <text
                x={chartStats.padLeft + 6}
                y={
                  chartStats.avgY > chartStats.padTop + 16
                    ? chartStats.avgY - 5
                    : chartStats.avgY + 13
                }
                fill="var(--signal-buy-ink)"
                fontSize="11"
                fontWeight="600"
              >
                Your Avg ({formatRp(avgBuyPriceIdr)})
              </text>
            </g>
          ) : null}

          {/* 20D SMA line */}
          {showSma20 && chartStats.sma20Path ? (
            <path
              d={chartStats.sma20Path}
              fill="none"
              stroke="var(--ink-secondary)"
              strokeWidth="1.75"
              strokeDasharray="6 4"
              strokeLinecap="round"
            />
          ) : null}

          {/* 7D SMA line */}
          {showSma7 && chartStats.sma7Path ? (
            <path
              d={chartStats.sma7Path}
              fill="none"
              stroke="var(--ink-primary)"
              strokeOpacity="0.7"
              strokeWidth="1.65"
              strokeDasharray="2 3"
              strokeLinecap="round"
            />
          ) : null}

          {/* Primary Spot IDR/g line */}
          <path
            d={chartStats.linePath}
            fill="none"
            stroke="var(--accent-amber-stroke)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Active inspection crosshair & markers */}
          <line
            x1={chartStats.toX(focusedIdx)}
            x2={chartStats.toX(focusedIdx)}
            y1={chartStats.padTop}
            y2={chartStats.padTop + chartStats.plotH}
            stroke="var(--border-control)"
            strokeDasharray="2 3"
            strokeWidth="1"
          />
          {showSma20 && focusedPoint.sma20Idr ? (
            <circle
              cx={chartStats.toX(focusedIdx)}
              cy={chartStats.toY(focusedPoint.sma20Idr)}
              r="3.25"
              fill="var(--ink-secondary)"
              stroke="var(--bg-elevated)"
              strokeWidth="1.5"
            />
          ) : null}
          {showSma7 && focusedPoint.sma7Idr ? (
            <circle
              cx={chartStats.toX(focusedIdx)}
              cy={chartStats.toY(focusedPoint.sma7Idr)}
              r="3.25"
              fill="var(--ink-primary)"
              stroke="var(--bg-elevated)"
              strokeWidth="1.5"
            />
          ) : null}
          <circle
            cx={chartStats.toX(focusedIdx)}
            cy={chartStats.toY(focusedPoint.spotIdrPerGram)}
            r="5"
            fill="var(--accent-amber-stroke)"
            stroke="var(--bg-elevated)"
            strokeWidth="2"
          />

          {/* X-axis start/end dates */}
          <text
            x={chartStats.padLeft}
            y={chartStats.height - 6}
            fill="var(--ink-secondary)"
            fontSize="11"
          >
            {formatShortDate(visible[0].date)}
          </text>
          {visible.length > 4 ? (
            <text
              x={chartStats.padLeft + chartStats.plotW / 2}
              y={chartStats.height - 6}
              textAnchor="middle"
              fill="var(--ink-secondary)"
              fontSize="11"
            >
              {formatShortDate(visible[Math.floor(visible.length / 2)].date)}
            </text>
          ) : null}
          <text
            x={chartStats.padLeft + chartStats.plotW}
            y={chartStats.height - 6}
            textAnchor="end"
            fill="var(--ink-secondary)"
            fontSize="11"
          >
            {formatShortDate(visible[visible.length - 1].date)}
          </text>
        </svg>
      </div>

      {/* Legend & visible range extremes */}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-secondary)]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 bg-[var(--accent-amber-stroke)]" />
            Spot IDR/g
          </span>
          {showSma7 ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 border-t-2 border-dotted border-[var(--ink-primary)] opacity-75" />
              7D SMA
            </span>
          ) : null}
          {showSma20 ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-[var(--ink-secondary)]" />
              20D SMA
            </span>
          ) : null}
          {showBand && band30d ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-3 rounded-xs border border-dashed border-[var(--border-control)] bg-[var(--bg-surface)]" />
              30D High/Low
            </span>
          ) : null}
          {avgBuyPriceIdr && avgBuyPriceIdr > 0 ? (
            <span className="inline-flex items-center gap-1.5 text-[var(--signal-buy-ink)]">
              <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-[var(--signal-buy-ink)]" />
              Your Avg
            </span>
          ) : null}
        </div>
        <span className="tabular-nums">
          Low {formatRp(chartStats.low)} · High {formatRp(chartStats.high)}
        </span>
      </div>

      {/* Accessible daily inspection table */}
      <details className="mt-3 border-t border-[var(--border-subtle)] pt-2">
        <summary className="inline-flex min-h-[44px] items-center text-xs font-semibold text-[var(--accent-amber-text)] hover:underline">
          Inspect recent daily spot values ({Math.min(14, visible.length)} days)
        </summary>
        <div className="mt-2 max-h-52 overflow-y-auto rounded-lg border border-[var(--border-subtle)]">
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="sticky top-0 bg-[var(--bg-surface)] text-[var(--ink-secondary)]">
              <tr>
                <th scope="col" className="px-3 py-2 font-semibold">
                  Date
                </th>
                <th scope="col" className="px-3 py-2 font-semibold">
                  Spot / g
                </th>
                <th scope="col" className="px-3 py-2 font-semibold">
                  7D SMA
                </th>
                <th scope="col" className="px-3 py-2 font-semibold">
                  20D SMA
                </th>
                <th scope="col" className="px-3 py-2 font-semibold">
                  Source
                </th>
              </tr>
            </thead>
            <tbody>
              {[...visible]
                .reverse()
                .slice(0, 14)
                .map((row) => (
                  <tr
                    key={row.date}
                    className="border-t border-[var(--border-subtle)]"
                  >
                    <td className="px-3 py-1.5 font-mono">{row.date}</td>
                    <td className="px-3 py-1.5 font-semibold text-[var(--ink-primary)]">
                      {formatRp(row.spotIdrPerGram)}
                    </td>
                    <td className="px-3 py-1.5 text-[var(--ink-secondary)]">
                      {formatRp(row.sma7Idr, { fallback: "n/a" })}
                    </td>
                    <td className="px-3 py-1.5 text-[var(--ink-secondary)]">
                      {formatRp(row.sma20Idr, { fallback: "n/a" })}
                    </td>
                    <td className="px-3 py-1.5 font-mono text-[var(--ink-secondary)]">
                      {row.source}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
