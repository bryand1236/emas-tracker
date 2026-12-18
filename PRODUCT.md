# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Next.js 16 (App Router, TypeScript), Node.js, Tailwind CSS v4, Cheerio, node-cron

## Users

Indonesian retail gold investors using GoPay Emas (digital gold) and tracking ANTAM Logam Mulia daily price tables in IDR per gram.

## Product Purpose

Track live Indonesian gold prices in IDR, compare GoPay Emas buy/sell spread against ANTAM Logam Mulia physical denominations, and surface transparent Buy (DCA), Hold, or Take-Profit (Sell) recommendations based on real moving averages, RSI-14, and the investor's spread-adjusted break-even price.

## Positioning

Combines a backend Node.js daily cron parser targeting `logammulia.com` (with live Indonesian gold table fallback and optional API key support) with GoPay Emas spread-aware Buy/Sell decision math in a single transparent ledger.

## Operating Context

Checked daily on desktop or mobile in Indonesia (WIB / Asia/Jakarta) around morning price updates (08:30–10:00 WIB) to decide whether to top up GoPay Emas, hold, or sell at a net profit after spread.

## Capabilities and Constraints

- Live backend cron job (`node-cron` + `/api/cron/sync`) parsing daily price tables from `logammulia.com` with optional `LOGAMMULIA_API_KEY` / `LOGAMMULIA_API_URL` and live public fallback (`harga-emas.org` + Yahoo Finance `GC=F`/`IDR=X` 90-day spot history) when `logammulia.com` requires client JS or API auth.
- GoPay Emas live buy/sell rate card supporting both estimated digital gold pricing derived from live Indonesian spot and user-entered exact in-app GoPay Emas quotes.
- Quantitative Buy/Hold/Sell recommendation engine (SMA-7, SMA-20, 30-day deviation, RSI-14, and spread break-even analysis).
- Portfolio & spread break-even calculator persisted in `localStorage`.
- Light, Dark, and System color themes with WCAG AA contrast.

## Brand Commitments

Product name: Emas Tracker. Honest data sourcing: never fabricate prices or claim unverified direct GoPay/Antam API connections.
Visual direction commitment (user-selected canon): Category-standard modern Indonesian fintech gold dashboard ("The usual" — crisp cool-slate surfaces, white analytical cards, amber-gold primary CTA `#D97706`, and tabular IDR pricing; replaces the discarded warm-alabaster look).

## Evidence on Hand

Live public data verified from `harga-emas.org` daily Antam/Pegadaian/Spot IDR tables and Yahoo Finance `GC=F` + `IDR=X` 3-month daily series; `logammulia.com` Nuxt SPA inspected (`api.logammulia.com` returns 503 without key/session, handled gracefully with key-ready config).

## Product Principles

- Lead with the Buy/Hold/Sell decision and spread-adjusted IDR price, not decorative chrome.
- Keep every signal formula and data source inspectable and labeled.
- Design mobile and desktop as first-class views with crisp tabular numerals.
