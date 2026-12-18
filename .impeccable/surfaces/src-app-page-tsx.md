---
version: 1
slug: "src-app-page-tsx"
primary_target: "src/app/page.tsx"
related_targets: ["src/components/EmasTrackerClient.tsx","src/app/globals.css"]
---

# Surface Brief — Emas Tracker (Operate)

- **Scope:** Primary single-page gold decision & spread workbench (`src/app/page.tsx`, `src/components/EmasTrackerClient.tsx`, `src/app/globals.css`)
- **Mode:** Operate
- **Audience:** Indonesian retail gold investors using GoPay Emas and tracking ANTAM Logam Mulia & Pegadaian daily IDR/gram tables (desktop & mobile, 08:30–10:00 WIB)
- **Job:** Decide whether to Buy (DCA), Hold, or Take-Profit (Sell) today after GoPay Emas spread, inspect 90-day IDR/gram & SMA-7/SMA-20/ATR-14 trends, calculate net P&L, and compare physical bar premiums.
- **Open Question (ask user once if coordinator chooses):** Which 2–3 Indonesian/global fintech benchmarks (e.g., Pluang, Bibit, Treasury) set the polish bar alongside this canon direction?

## Direction contract

- **THESIS:** Execute the category-standard Indonesian fintech gold workbench ("The usual") with zero warm-alabaster nostalgia or decorative chrome—clarity, scanability, and spread-adjusted IDR truth lead every pixel.
- **OWN-WORLD:** Neutral cool slate canvas (`#F8FAFC` light / `#0B1120` dark), pure card planes (`#FFFFFF` / `#111827`) with crisp `1px` borders (`#E2E8F0` / `#1E293B`), deep slate ink (`#0F172A` / `#F8FAFC`), muted slate labels (`#64748B` / `#94A3B8`), single saturated fintech amber-gold primary CTA (`#D97706` / `#F59E0B`), and high-contrast Buy (`#16A34A`), Hold (`#92400E`/`#FEF3C7`), and Sell (`#DC2626`) state badges with `tabular-nums`.
- **STORY:** On arrival, the investor immediately reads today's Spot IDR/g, GoPay Emas Buy/Sell & spread hurdle, and ANTAM 1g benchmark across the 4-KPI strip; confirms the Buy/Hold/Sell verdict against the 90-day SMA-7/SMA-20/30d-range chart and technical drivers; then scrolls to calculate personal spread break-even P&L, compare all 8 ANTAM vs Pegadaian bar weights, and verify live cron/API sync health.
- **FIRST VIEWPORT:** Matches `.impeccable/mocks/decision/canon.html` (1440×900 desktop): 64px sticky top navbar with amber `E` badge, `Emas Tracker` title, horizontal section links (`Overview`, `Calculator`, `ANTAM Table`, `Sync Logs`), theme switcher (`Light`/`Dark`/`System`), and `Sync Prices` CTA; below it, a 4-column KPI summary strip (`Live Gold Spot`, `GoPay Emas Buy`, `GoPay Emas Sell`, `ANTAM 1g +PPh 22`); followed by a `1.4fr / 1fr` asymmetric row pairing the interactive 90-day SVG chart on the left with the Signal Recommendation & quantitative drivers card on the right.
- **FORM:** Category-standard canon ("The usual", `.impeccable/mocks/decision/canon.html`), chosen by user over candidate 5 (`Kebon Sirih Mint`) and competitive alternate (`Concourse Rate Board`), `seed:924f338ae79095c4`.
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
