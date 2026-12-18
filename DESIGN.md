# Design System — Emas Tracker (Target Canon Spec)

> **Note:** Replaces the discarded warm-alabaster (`#FAF8F3`) visual world per user direction pick (`canon` / `.impeccable/mocks/decision/canon.html`, `seed:924f338ae79095c4`). Will be verified and finalized from shipped code by `impeccable-documenter` at finish.

## Design Read

Indonesian digital gold & bullion tracking workbench (`Operate` surface) for GoPay Emas, ANTAM Logam Mulia, and Pegadaian investors, executed in the **Category-Standard Fintech Canon**: crisp cool-slate neutrality, structured KPI cards, clear tabular IDR typography, and deliberate amber-gold action emphasis across Light, Dark, and System themes.

## Color Tokens

### Light Theme (matches `canon.html`)
- Ground: `#F8FAFC`
- Elevated card / surface: `#FFFFFF`
- Subtle inset / table head: `#F1F5F9`
- Hairline border: `#E2E8F0` (subtle row divider `#F1F5F9`)
- Primary ink: `#0F172A`
- Secondary / muted ink: `#64748B`
- Primary action & chart accent: Fintech Amber (`#B45309` fill/text for WCAG AA >= 4.5:1 on white `#FFFFFF` & light surfaces; `#92400E` hover; `#D97706` non-text chart/mark stroke)
- Semantic states (paired with clear text labels and consistent SVG icons):
  - Buy / Profit: `#166534` text on `#DCFCE7` tint (border `#86EFAC`)
  - Hold / Neutral: `#92400E` text on `#FEF3C7` pill (border `#FCD34D`)
  - Sell / Loss / Alert: `#B91C1C` text on `#FEE2E2` tint (border `#FCA5A5`)

### Dark Theme (WCAG AA counterpart)
- Ground: `#0B1120`
- Elevated card / surface: `#182235` (`#111827` surface inset, `#1E293B` hover)
- Hairline border: `#1E293B` (control border `#64748B`)
- Primary ink: `#F8FAFC`
- Secondary / muted ink: `#94A3B8`
- Primary action & chart accent: Amber `#F59E0B` (`#FBBF24` hover, `#0F172A` text on fill)
- Semantic states:
  - Buy / Profit: `#4ADE80` text / `#052E16` tint
  - Hold / Neutral: `#FBBF24` text / `#451A03` tint
  - Sell / Loss / Alert: `#FCA5A5` text / `#450A0A` tint

## Typography

- **UI & Display:** `Inter` (workhorse fintech UI sans via `next/font/google`, `font-variant-numeric: tabular-nums` across all IDR figures, percentages, and gram weights)
- **Code / Cron / API Metadata:** `JetBrains Mono` (strictly for cron timestamps, source tags, API key hints, and technical telemetry)

## Layout & Rhythm

1. **Sticky 64px Top Navbar:** Rounded-6px `#D97706` `E` badge + `Emas Tracker` mark, horizontal in-page anchors (`Overview`, `Calculator`, `ANTAM Table`, `Sync Logs`), Light/Dark/System theme toggle, and primary `#D97706` `Sync Prices` CTA.
2. **4-Column KPI Summary Strip:** `Live Gold Spot (IDR/g)`, `GoPay Emas Buy (Est./Custom)`, `GoPay Emas Sell (Est./Custom)`, and `ANTAM 1g (+PPh 22)` — equal-height cards with `12px` radius and `1px` border.
3. **Middle Analytical Row (`1.4fr / 1fr` on desktop):**
   - Left: **90-Day Gold Price History (IDR/g)** interactive SVG chart with `SMA-7` & `SMA-20` overlays, 30-day high/low range cues, and hover tooltip.
   - Right: **Signal Recommendation** (`BUY` / `HOLD` / `SELL` pill + score, `SMA-7`, `SMA-20`, `RSI-14`, `30d Deviation`, `ATR-14 / Spread Recovery`, and quick custom GoPay quote editor / portfolio summary).
4. **Portfolio & Spread Break-Even Calculator Band:** `localStorage`-persisted holdings, buy price, optional tax/admin fee transparency, and live net profit after GoPay Emas spread.
5. **ANTAM Logam Mulia & Pegadaian Denomination Table:** All 8 weights (`0.5 g` to `100 g`), Base, `+PPh 22 (0.25%)`, `ANTAM / g`, `Pegadaian / g`, and spread comparison vs GoPay Emas, with mobile card reflow.
6. **Backend Cron & Source Status Band:** Live sync history, `harga-emas.org` fallback transparency, and `.env.local` `LOGAMMULIA_API_KEY` configuration instructions.
