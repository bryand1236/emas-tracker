"use client";

import React from "react";
import type { CronRunEntry } from "@/lib/types";
import { RefreshIcon } from "./Icons";

interface CronStatusPanelProps {
  cronSchedule: string;
  cronActive: boolean;
  activeSource: string;
  requiresLogamMuliaKey: boolean;
  lastSyncedAt: string | null;
  cronLogs: CronRunEntry[];
  syncing: boolean;
  onSyncNow: () => void;
}

function formatWib(iso: string | null): string {
  if (!iso) return "Never";
  try {
    return (
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Jakarta",
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }).format(new Date(iso)) + " WIB"
    );
  } catch {
    return iso;
  }
}

export function CronStatusPanel({
  cronSchedule,
  cronActive,
  activeSource,
  requiresLogamMuliaKey,
  lastSyncedAt,
  cronLogs,
  syncing,
  onSyncNow,
}: CronStatusPanelProps) {
  return (
    <section
      id="cron"
      aria-labelledby="cron-heading"
      className="surface-card rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2
            id="cron-heading"
            className="text-lg font-semibold tracking-tight text-[var(--ink-primary)]"
          >
            Backend Cron &amp; logammulia.com Parser
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-[var(--ink-secondary)]">
            Scheduled{" "}
            <code className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-xs text-[var(--ink-primary)]">
              node-cron
            </code>{" "}
            job runs daily at{" "}
            <span className="font-mono font-semibold text-[var(--ink-primary)]">
              {cronSchedule} (Asia/Jakarta)
            </span>{" "}
            and persists snapshots to{" "}
            <code className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-xs text-[var(--ink-primary)]">
              data/market-cache.json
            </code>
            .
          </p>
        </div>

        <button
          type="button"
          onClick={onSyncNow}
          disabled={syncing}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[var(--accent-amber-fill)] px-4 text-sm font-semibold text-[var(--accent-amber-ink-on-fill)] transition-colors hover:bg-[var(--accent-amber-fill-hover)] disabled:opacity-60"
        >
          <RefreshIcon className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
          <span>{syncing ? "Syncing Prices..." : "Run Cron Sync"}</span>
        </button>
      </div>

      <dl className="mt-5 grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
          <dt className="text-xs font-medium text-[var(--ink-secondary)]">
            Scheduler Status
          </dt>
          <dd className="mt-1 flex items-center gap-2 text-sm font-semibold text-[var(--ink-primary)]">
            <span
              aria-hidden="true"
              className={`inline-block h-2 w-2 rounded-full ${
                cronActive
                  ? "bg-[var(--signal-buy-ink)]"
                  : "bg-[var(--signal-hold-ink)]"
              }`}
            />
            <span>{cronActive ? "Active (node-cron)" : "On-demand / API"}</span>
          </dd>
        </div>
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
          <dt className="text-xs font-medium text-[var(--ink-secondary)]">
            Active Data Feed
          </dt>
          <dd className="mt-1 font-mono text-xs font-semibold text-[var(--ink-primary)]">
            {activeSource}
          </dd>
        </div>
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
          <dt className="text-xs font-medium text-[var(--ink-secondary)]">
            Last Successful Sync
          </dt>
          <dd className="mt-1 font-mono text-xs font-semibold tabular-nums text-[var(--ink-primary)]">
            {formatWib(lastSyncedAt)}
          </dd>
        </div>
      </dl>

      {requiresLogamMuliaKey ? (
        <details className="mt-4 rounded-lg border border-[var(--signal-hold-border)] bg-[var(--signal-hold-bg)] px-4 py-2">
          <summary className="flex min-h-[44px] items-center text-sm font-semibold text-[var(--signal-hold-ink)]">
            logammulia.com currently returns a client-rendered shell without
            public SSR tables (live fallback active)
          </summary>
          <div className="mt-1 space-y-2 pb-2 text-xs leading-relaxed text-[var(--ink-primary)]">
            <p>
              The parser checks{" "}
              <code className="font-mono">
                logammulia.com/id/harga-emas-hari-ini
              </code>{" "}
              first, then falls back to the live Indonesian ANTAM and Spot IDR
              tables from <code className="font-mono">harga-emas.org</code> and
              Yahoo XAU/IDR daily series.
            </p>
            <p>
              When you have an authorized endpoint or API key, add these
              variables to <code className="font-mono">.env.local</code> and
              restart the server:
            </p>
            <pre className="overflow-x-auto rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 font-mono text-[11px] text-[var(--ink-primary)]">
{`LOGAMMULIA_API_URL=https://api.logammulia.com/api/harga-hari-ini/emas
LOGAMMULIA_API_KEY=your_api_key_here`}
            </pre>
          </div>
        </details>
      ) : null}

      {cronLogs.length > 0 ? (
        <div className="table-wrapper mt-5 rounded-lg border border-[var(--border-subtle)]">
          <table className="ledger-table w-full text-left text-xs tabular-nums">
            <caption className="sr-only">Recent backend cron sync logs</caption>
            <thead>
              <tr className="text-[var(--ink-secondary)]">
                <th scope="col" className="px-3.5 py-2.5 font-semibold">
                  Time (WIB)
                </th>
                <th scope="col" className="px-3.5 py-2.5 font-semibold">
                  Trigger
                </th>
                <th scope="col" className="px-3.5 py-2.5 font-semibold">
                  Status
                </th>
                <th scope="col" className="px-3.5 py-2.5 font-semibold">
                  Rows
                </th>
                <th scope="col" className="px-3.5 py-2.5 font-semibold">
                  Notes
                </th>
              </tr>
            </thead>
            <tbody>
              {cronLogs.slice(0, 6).map((entry) => (
                <tr
                  key={entry.id}
                  className="transition-colors hover:bg-[var(--bg-surface)]"
                >
                  <th
                    scope="row"
                    className="whitespace-nowrap px-3.5 py-2.5 font-mono font-medium text-[var(--ink-primary)]"
                  >
                    {formatWib(entry.ranAt)}
                  </th>
                  <td
                    data-label="Trigger"
                    className="px-3.5 py-2.5 font-mono uppercase text-[var(--ink-secondary)]"
                  >
                    {entry.trigger}
                  </td>
                  <td data-label="Status" className="px-3.5 py-2.5 font-semibold">
                    <span
                      className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase ${
                        entry.status === "ok"
                          ? "bg-[var(--signal-buy-bg)] text-[var(--signal-buy-ink)]"
                          : entry.status === "fallback"
                            ? "bg-[var(--signal-hold-bg)] text-[var(--signal-hold-ink)]"
                            : "bg-[var(--signal-sell-bg)] text-[var(--signal-sell-ink)]"
                      }`}
                    >
                      {entry.status}
                    </span>
                  </td>
                  <td
                    data-label="Rows"
                    className="px-3.5 py-2.5 font-medium text-[var(--ink-primary)]"
                  >
                    {entry.rowsParsed}
                  </td>
                  <td
                    data-label="Notes"
                    className="min-w-[220px] px-3.5 py-2.5 text-[var(--ink-secondary)]"
                  >
                    {entry.notes}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="mt-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-xs text-[var(--ink-secondary)]">
          No sync runs recorded yet. Click &ldquo;Run Cron Sync&rdquo; to fetch
          live Indonesian gold prices and log the first run.
        </p>
      )}
    </section>
  );
}
