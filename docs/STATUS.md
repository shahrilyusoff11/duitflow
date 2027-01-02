# Implementation status — 2 January 2027

**Phases 1–5 are complete.** The approved Vercel Hobby release and public demo
are live. Local/CI tests, automated hosted readiness and official Telegram
webhook checks pass. On 15 November 2026 the owner separately confirmed all
requested real OAuth, synthetic web CRUD, Telegram link/approval and replay
smoke checks. Approved real auth and synthetic finance/bot writes occurred;
no schema migration, new application dependency or paid service was introduced in Phase 5.
The hosted release offers DeepSeek Flash with per-user opt-in.

## Category limits and salary defaults — 2 January 2027

- [x] The owner approved local changes. The new
  `20270102000001_monthly_limits` migration follows `20270102000000_finance_flow`.
  It was exercised with disposable data only. No hosted migration, provider
  change or deployment was performed for this update.
- [x] **Budgets → Category Limits** lets a linked category follow the sum
  of its allocations or use its own MYR limit for the same dates. Choose
  an early warning from 1 to 99% (default 80%). The reached status stays
  at 100%. Neither option deducts money a second time. Independent calendar
  limits keep priority. Owner, revision and closed-plan checks protect edits.
  Confirmed Telegram edits preserve the linked percentage. Scheduled
  reminders still require opt-in.
- [x] New integrated drafts suggest regular salary and payday. Saved months
  retain their values. Review and apply the usual pay or dates separately.
  Calendar months, shorter months, neighbouring periods and one-off paydays
  are supported. Expected salary never creates an income transaction.
- [x] **Settings → Dashboard** controls the category list and warnings
  separately from **Data & account**. The list starts expanded. Existing
  warning choices are preserved. The landing page has eight questions
  in each language, covering the demo, pay cycles, daily estimates,
  optional features and data controls.
- [x] Reviewed the following screenshots using synthetic records.

  | Screen | Desktop | Mobile |
  | --- | --- | --- |
  | Category editor | [Desktop](screenshots/category-limit-desktop.png) | [Mobile](screenshots/category-limit-mobile.png) |
  | Pay cycle | [Desktop](screenshots/regular-payday-desktop.png) | [Mobile](screenshots/regular-payday-mobile.png) |
  | Dashboard settings | [Desktop](screenshots/dashboard-settings-desktop.png) | [Mobile](screenshots/dashboard-settings-mobile.png) |
  | Landing FAQ | [Desktop](screenshots/landing-faq-desktop.png) | [Mobile](screenshots/landing-faq-mobile.png) |

- [x] `npm run db:validate`, `npm run db:generate`, `npm run lint`,
  `npm run typecheck`, `npm test -- --maxWorkers=3` (821 checks in 27 files)
  and `npm run build` passed locally. Tests include migration from the
  prior schema, manual and automatic limits, cross-user access, stale
  approvals, Telegram reminders and saved salary exceptions.
- [x] `npm run test:e2e -- --workers=3 --timeout=65000` passed all 125
  desktop, mobile and system-control cases in one run. The first run
  exposed two test issues. The salary test now checks the save message
  separately from the date preview. The synthetic accounts for the
  admin test are on the first page again. No live accounts were used.

## Finance review — 2 January 2027

- [x] The owner approved [the finance review](FINANCE_UX_REVIEW.md).
  The owner approved pushing and deploying the tested release. The
  `20270102000000_finance_flow` migration upgrades existing data in place.
- [x] New web visitors and new Telegram connections default to English.
  Explicit BM choices, pre-existing links, category IDs and MYR dates remain
  supported. Landing examples, FAQ, offline copy and demo use the new flow.
- [x] The current Dashboard leads with spending wallets and shows the
  remaining flexible allocation, suggested daily spend and unallocated
  balance below. Expand the wallet total for accounts or the breakdown
  for the daily calculation. Future pay does not fund today's daily amount.
  Savings contributions appear under recent activity. The default alert
  highlights reached limits. Settings can hide or expand alerts.
- [x] Wallet snapshot, prior-date and same-day reporting, external savings,
  internal transfers, transfer matching, no-goal deposits and reversals.
  Chat-only deposits require no wallet. New savings history lists the
  latest 100 entries. Linking offers the 50 most recent unused transfers.
  Undated legacy totals remain monthly. A previous day-level aggregate
  becomes a single reversible history entry without moving money.
- [x] Income & payday under Budgets, optional salary template, shared
  category preview, individual tracking and old salary links.
- [x] Variable statements by scheduled date, next bill review, skip or end,
  multi-occurrence reserves, monthly and current-day estimates, category
  appearance, transaction ranges and recovery from an empty last page.
- [x] Account-scoped reset and deletion require fresh sign-in and typed
  confirmation. Reset keeps the provider connection and restores the
  seeded categories. Both revoke sessions, disconnect Telegram and
  remove private finance records. Closed registration and maintenance
  block deletion by the single administrator.
- [x] `npm run db:validate`, `npm run typecheck`, `npm run lint`,
  `npm test -- --maxWorkers=3` (818 checks, 27 files) and `npm run build`
  passed locally. The PGlite upgrade case preserves previous daily
  contributions and salary inheritance. A deliberate final-step failure
  rolls back the reset including session revocation.
- [x] All 121 Playwright cases passed in one two-worker run, covering
  desktop, mobile and system controls. The English wallet scenario verifies
  RM3,000 recorded salary, RM2,500 spending balance, RM500 saved and no
  external balance. Other checks cover two bill payments without leaving
  the list, icon selection, an invalid reset phrase, and a second signed-in
  tab redirect after deletion. See [mobile wallet](screenshots/finance-wallet-mobile.png).
- [x] The wallet-first layout is also on the landing page and read-only demo
  with synthetic data. See the [desktop](screenshots/finance-budget-desktop.png)
  and [mobile](screenshots/finance-budget-mobile.png) Dashboard examples.
  Lint, typecheck, the production build and 818 unit and integration checks
  passed locally. All 123 browser cases passed across runs. After 118 passed,
  four privacy checks caught a currency prefix in the fixed help text.
  Spelling out zero removed it. All 24 targeted cases then passed, including
  those four, and the remaining system-controls case passed separately.
- Production does not require new provider settings. Local browser checks
  use synthetic accounts to exercise the signed-in workflows.

## Dashboard pay-cycle headings — 30 December 2026

- [x] The upper card shows **Kitaran gaji aktif**, with separate wording
  for future and finished cycles. The lower **Bajet bersepadu** card keeps
  the budget month and inclusive dates even when the Dashboard filter
  has moved to another month. See the synthetic [phone](screenshots/budget-cycle-compact.png)
  and [desktop](screenshots/budget-cycle-dashboard-desktop.png) captures.
- [x] Local lint, TypeScript, production build, 799 unit and integration
  tests and 14 targeted desktop and mobile browser tests passed. Checks
  included Malay and English headings, cross-year dates, the January
  budget, early salary and surplus decisions. Calculations are unchanged.
- The owner approved release through the connected GitHub main branch
  after reviewing the local update. This release uses the existing schema
  and provider settings.

## Integrated budget periods — 30 December 2026

- [x] Each integrated budget offers **Bulan kalendar** and **Kitaran gaji**.
  Existing budgets retain their calendar period until edited. A date-only
  edit keeps the same plan, groups, item IDs, amounts and links. The editor
  previews spending and requests confirmation before changing related dates.
- [x] The current Dashboard and default budget view follow the active
  cycle. The Dashboard shows its dates, remaining days, daily flexible
  amount and links for early or late salary and closing review. The
  transaction calendar and cash summaries remain calendar-based. Telegram
  uses the active range for current budgets and daily estimates.
- [x] Local integration cases cover a December starting balance, January
  1–3 expenses and income, a January 4–February 3 pay cycle, a February
  4–28 cycle, Malaysian midnight, one-time surplus, stale and closed
  neighbours, ownership, bills, receipts, goal deposits and repayments.
  A disposable PostgreSQL upgrade through `20261230000001_budget_cycles`
  preserved a seeded January plan, its group, item, receipt and undated
  contribution. The existing plan started in calendar mode.
- [x] Prisma validation and generation, lint, TypeScript, production build
  and 798 unit and integration tests across 27 files passed locally. The
  final Playwright run passed all 115 tests with two workers and a 65-second
  default timeout. A short-screen regression was corrected and an intermittent
  quick-entry day check passed in isolation and on the full rerun.
  See the synthetic [phone editor](screenshots/budget-cycle-mobile.png),
  [desktop editor](screenshots/budget-cycle-desktop.png) and
  [active cycle](screenshots/budget-cycle-dashboard.png).
- [x] The owner subsequently requested a [compact card](screenshots/budget-cycle-compact.png)
  with an accessible pencil. The [arrival shortcut](screenshots/budget-cycle-dashboard.png)
  appears only on the three Malaysian dates before a payday. The pencil
  still offers early arrival. A desktop and mobile test reschedules the
  next payday from four days to three, confirms the change and checks
  that the shortcut disappears when the cycle ends.
- [x] The owner authorized production Neon checks, both migrations and
  a release through GitHub main. The direct and pooled connections matched
  the expected production compute. Six hours of recovery history were
  available and the 26 previously applied checksums matched. Existing
  January budgets retain their original calendar settings.
- [x] The production WAL position before migration was `0/516E4F0`.
  Prisma applied `20261230000000_payday_decisions` followed by
  `20261230000001_budget_cycles`. A read-only check confirmed all 28
  migration checksums, both tables, the two nullable date columns and
  the validated date constraint. Prisma reported no pending migrations.

## Pre-payday surplus — 30 December 2026

- [x] The owner requested **Lebihan sebelum gaji** on payday. The current Dashboard displays
  any positive surplus until the owner confirms the full amount for the
  integrated plan covering payday, one goal or the existing wallet.
  Closing the dialog keeps the card available. The **Baki hari ini**
  setup links back to the pending review before a new estimate can start.
- [x] Local integration tests cover the Malaysian midnight cutoff from
  3 to 4 January, a delayed February review, income received early, salary
  received on payday, late and partial bill payments, insufficient funds,
  backdated changes, a closed budget, two goal sources, Telegram unlink,
  stale reviews, user isolation and replay protection.
- [x] Prisma validation and generation, lint, type checking, production
  build and 786 tests in 27 files passed locally. Disposable PostgreSQL
  tests apply `20261230000000_payday_decisions` and verify its checks,
  unique owner and revision pair and cascade on account deletion.
- [x] All 111 Playwright tests passed locally with two workers and a
  65-second default timeout. Six new cases cover all three destinations
  on desktop and mobile Chromium, cancellation, privacy masks, persistence
  after refresh and unchanged income and wallet balances. See the synthetic
  [phone card](screenshots/payday-surplus-mobile.png),
  [confirmation dialog](screenshots/payday-surplus-review.png) and
  [desktop dashboard](screenshots/payday-surplus-desktop.png).
- [x] The owner initially requested local testing only and subsequently
  authorized this migration and deployment with the budget period release.

## Dashboard V2 — 29 December 2026

- [x] The [mobile](screenshots/dashboard-v2-mobile.png) and
  [desktop](screenshots/dashboard-v2-desktop.png) dashboards lead with
  safe spending for an integrated month. The [explanation](screenshots/dashboard-v2-calculation.png)
  compares the plan with recorded funds after reservations. An active
  payday estimate retains its own daily basis. Closed months show the
  reviewed closing figure.
- [x] Urgent links appear before the monthly budget. The summary includes
  savings contributions. Users can collapse the list independently of
  individual groups. Long lists start folded.
- [x] The six-month trend includes a [spending comparison](screenshots/dashboard-v2-insights.png)
  and a category link. Current-month comparisons use matching local days.
  Tests cover February 29, missing baselines, different categories,
  unreceived salary, a partial payment and the zero floor.
- [x] An iPhone 13 WebKit profile displayed the expected safe amount,
  comparison and privacy masks. With both the explanation and item list
  open, the page fit 320, 375, 390, 430, 768 and 1024 CSS pixels.
  Browser checks used synthetic sessions and an isolated database.
- [x] Lint, type checking, the production build, 777 unit and integration
  tests in 27 files and all 105 Playwright tests passed locally. One
  desktop CRUD test timed out in the first targeted run. It passed in
  isolation with the standard timeout, then in the full run using two
  workers and a 65-second default timeout.
- [x] The owner approved production publishing through the connected
  main branch. This change uses the existing production schema and
  configuration.

## Landing page, monthly demo and PWA — 29 December 2026

- [x] Retained the illustrated wallet, colour palette, typography and
  appearance controls. The [landing page](screenshots/landing-mobile.png)
  highlights daily spending, planning and optional Telegram entry.
  The [demo](screenshots/demo-mobile.png) renders the integrated dashboard
  with invented records, expandable items and a past surplus example.
  It has no write controls, session or connected services.
- [x] The standalone app starts at the existing protected dashboard.
  Installation is available on the landing page and in Settings. The
  [iPhone instructions](screenshots/pwa-iphone.png) show the Safari path.
  The [offline page](screenshots/pwa-offline.png) uses no account data.
  See the [installation guide](../README.md#install-duitflow).
- [x] In a local production build, Chromium’s installability check returned
  no errors. A Pixel 7 Chromium profile and an iPhone 13 WebKit profile
  showed the BM and English instructions and followed the estimate link
  to the matching demo. Expanded items fit at 320, 375, 390, 430, 768 and
  1024 CSS pixels in both engines.
- [x] Browser fixtures verified the icon and launch image dimensions,
  simulated a one-time install prompt and standalone detection, and
  exercised offline quick entry, navigation and retry. The worker had
  no Cache Storage entries and a session removed before reconnecting
  was redirected to sign-in.
- [x] WebKit also returned the offline screen with HTTP 503 and sent
  an anonymous retry to sign-in. After restoring clearance for the
  sticky Save button at 390 × 410, the production build, lint, type
  checking, 775 unit and integration tests in 27 files and all 103
  Playwright tests passed locally with disposable fixtures.
- [x] The owner approved the GitHub push and production deployment
  through the existing Vercel connection. This release adds no migrations
  and uses the existing provider configuration. Follow the [GitHub checks](https://github.com/shahrilyusoff11/duitflow/actions?query=branch%3Amain)
  and [Vercel deployment](https://vercel.com/sy-74fc/duitflow/deployments).
- [x] The canonical domain served [commit db994c4](https://github.com/shahrilyusoff11/duitflow/commit/db994c40fb8387c69417aa3b1a16c68973ffb49e)
  from [deployment dpl_F9Tfi92xLtYgoJ8rRE5eiP9BVL3u](https://vercel.com/sy-74fc/duitflow/F9Tfi92xLtYgoJ8rRE5eiP9BVL3u).
  Readiness returned 200. Anonymous dashboard and Settings requests
  redirected to sign-in. The profile and webhook missing-secret checks
  returned 401. The manifest, icon dimensions and service worker headers
  passed on the public origin.
- [x] Hosted desktop Chromium and iPhone 13 WebKit emulation opened the
  updated demo from the landing page, showed the data-free offline screen
  and reached sign-in on retry. Chromium reported no installability errors.
  Neither browser reported a client exception. The Vercel runtime error
  query returned zero entries in the five-minute check window.
- [x] [GitHub Actions run 52497985695](https://github.com/shahrilyusoff11/duitflow/actions/runs/52497985695)
  passed installation, schema validation and migrations on disposable
  PostgreSQL, lint, type checking, 775 unit and integration tests, the
  production build and all 103 Playwright tests.
- [ ] Physical home screen installation, launch screen rendering and
  GitHub sign-in from the installed app remain unverified.

## Compact integrated Dashboard and surplus contributions — 29 December 2026

- [x] Dashboard highlights safe spending and keeps the projected balance
  in the same panel. On mobile a compact three-row table precedes the item
  list. **Lihat pecahan bajet** opens the full figures. In the 390 px
  synthetic example the first item label moved from about 688 px to
  398 px below the top of the panel. See the [phone](screenshots/dashboard-items-mobile.png)
  and [desktop](screenshots/dashboard-items-desktop.png) views.
- [x] **Simpan lebihan** is available for past integrated months from
  Dashboard and **Tutup bulan**. It records a contribution to a web or
  linked Telegram goal, closes the month and lets the user keep or carry
  the remaining balance. Reopening preserves confirmed savings. See
  [month-end instructions](../README.md#bill-settlement-and-month-end).
- [x] Local tests covered saving RM 500 from RM 850, carrying RM 350 to
  the next month, reopening, saving the remainder, amount masking, goal
  capacity, stale submissions, user isolation and Telegram unlinking. See
  [phone review](screenshots/dashboard-surplus-mobile.png) and
  [desktop review](screenshots/dashboard-surplus-desktop.png).
- [x] Prisma validation and generation, lint, type checking, 771 unit and
  integration tests in 26 files, the production build and all 95 Playwright
  tests passed locally. The migration tests verified positive amounts,
  month boundaries, per-user uniqueness and account deletion on disposable data.
- [x] The owner approved migration, GitHub push and Vercel release.
  Preflight matched the 25 previous migration checksums and confirmed six
  hours of Neon recovery history. The WAL position before applying the
  migration was `0/4BB5C20`.
- [x] Prisma applied `20261229000001_surplus_contributions` to the direct
  production connection. All 26 checksums and the new table constraints
  matched after migration. The migration adds a table without rewriting
  existing plans, monthly savings or goals.
- Follow the [commit checks](https://github.com/shahrilyusoff11/duitflow/actions?query=branch%3Amain)
  and [production deployment](https://vercel.com/sy-74fc/duitflow/deployments)
  for this release.

## Integrated dashboard items and shared categories — 29 December 2026

- [x] Multiple items can select one expense category. The shared calculation
  allocates category spending once in item order and combines the category
  limits. Individual bill, debt and savings links remain unique.
- [x] Integrated Dashboard shows standalone items and independently expandable
  groups. Each row shows planned, actual and remaining amounts. Actions allow
  name and amount edits, payment review, goal contributions and category
  expense entry. See [usage](../README.md#integrated-monthly-plans).
- [x] Prisma validation, lint, type checking, 767 unit and integration tests
  in 26 files and the production build passed locally. Quick edits check
  ownership, revision and closed months. The dashboard links bill payments
  to the due month even when a transaction falls in another month.
- [x] All 93 Playwright tests passed on disposable data. Both desktop and
  mobile fixtures saved two loans in one category, verified a single limit,
  split RM 125 into RM 100 and RM 25 and checked near and over-budget states.
  The fixtures also covered partial payment, a linked receipt, a savings
  contribution, multiple expanded groups, hidden amounts and English labels.
  See [desktop](screenshots/dashboard-items-desktop.png) and
  [phone](screenshots/dashboard-items-mobile.png) with synthetic data.
- [x] The owner approved the production migration, GitHub push and Vercel
  deployment. Preflight matched all 24 applied migration checksums and
  identified `20261229000000_shared_monthly_item_categories` as the sole
  pending migration. Neon reported six hours of recovery history. The
  database reported WAL position `0/4A044E0` during preflight.
- Release status is tracked on [GitHub Actions](https://github.com/shahrilyusoff11/duitflow/actions)
  and [Vercel](https://vercel.com/sy-74fc/duitflow/deployments).

## Monthly items in the main budget editor — 29 December 2026

- [x] **Bajet** opens the monthly editor with a blank item. Group headings,
  salary and connections are optional. New months default to Integrated.
  Saved plans and reviewed copies keep their existing mode. Separate tabs
  show category limits and history. Old monthly links retain the month.
- [x] Add or reuse an expense category, recurring bill or savings goal in the
  editor. The plan and its new sources save together. Payments still require
  a separate confirmation. Review scheduled bills, goals and earlier items
  before preparing a month. See [usage](../README.md#monthly-budget-notes).
- [x] Tested the `20261228000005_monthly_items` migration on a disposable
  database with pre-existing grouped items. Items now belong directly to
  their owner's month. Savings classification, checkmarks, receipts and
  plan revisions survived the upgrade.
  Dashboard and Telegram summaries show standalone allocations by name.
- [x] Node 26.11.1 passed Prisma validation, lint, type checking, 763 unit
  and integration tests in 26 files and the production build. The release
  regression test covers a savings item written by the outgoing app during
  the Vercel build.
- [x] All 93 Playwright tests passed against disposable data. The new flow
  covers direct entry, paste, grouping, staged sources, payment confirmation,
  history, copying across the year boundary and English labels. Checked
  the first input above mobile navigation at 320 × 568 and 390 × 844.
  See the [phone editor](screenshots/monthly-items-mobile.png),
  [bill setup](screenshots/monthly-bill-mobile.png) and
  [desktop budget](screenshots/monthly-items-desktop.png).
- [x] Applied only `20261228000005_monthly_items` on the approved direct
  Neon production connection before publishing to GitHub. Preflight
  confirmed 23 previous checksums, a six-hour recovery window and WAL
  position `0/49A7C48`. After migration, 24 checksums matched, the plan
  foreign key was valid and Prisma reported an up-to-date schema.
- [x] GitHub `main` and the canonical production domain serve
  [`9373151`](https://github.com/shahrilyusoff11/duitflow/commit/93731511cf919577283fbc862da462b877283e02).
  Vercel deployed `dpl_GFo2k96idJD84Uw46tunNdBByGsc` in 2m 10s.
  Hosted health, sign-in and demo returned 200. Dashboard, all three budget
  pages and the old planning entry redirected anonymous visitors to sign-in.
  Profile and the Telegram webhook without its secret returned 401.
  The smoke test recorded zero browser errors. The production error query
  returned zero entries for this deployment during the smoke window.
- [x] [GitHub CI run 52407283599](https://github.com/shahrilyusoff11/duitflow/actions/runs/52407283599)
  passed on `9373151`, including migration on disposable PostgreSQL,
  lint, type checking, unit and integration tests, build and Playwright.
- [ ] Verify the monthly editor in an owner-authenticated production session.

## Integrated allocation breakdown — 28 December 2026

- [x] Split fixed obligations, flexible spending and savings across the
  dashboard, category and salary views, monthly notes, closing review and
  Telegram. Only fixed items can appear in the unpaid list. See
  [usage](../README.md#integrated-monthly-plans).
- [x] Node 26.11.1 passed schema validation, lint, type checking, all 755
  unit and integration tests in 26 files, production build and 91 Playwright
  checks. Reviewed desktop and 320px synthetic dashboards. Covered type
  changes, masking, mixed fixed and flexible items, savings, unused funds at
  close, shared excess, manual marks and Telegram approval replay. Checked
  Malay and English bot responses with synthetic transactions.
- [x] Verified the existing production alias at `86ecd07`. This release
  requires no migration, provider change or update to saved plans.

## Monthly settlements and close — 28 December 2026

- [x] Added actual bill settlement and duplicate review on web and
  Telegram, due-month tracking, fixed and flexible envelopes, guarded
  copy and month-end allocation, safe spending and category daily amounts.
  See [usage](../README.md#bill-settlement-and-month-end).
- [x] Node 26.11.1 passed Prisma validation, lint, type checking, unit and
  integration tests, production build and all 91 local Playwright checks.
  After refining everyday spending defaults, repeated lint, type checking,
  751 tests in 26 files, build and all 16 monthly and bill browser checks.
  Reviewed desktop and 320px synthetic screens. Verified that a discount,
  partial payments, undo, a permanent price, a prior ordinary transaction,
  early payment, Telegram replay and month-end carry do not post duplicates.
- [x] Verified the prior production commit `0b188ed`, direct and pooled
  endpoints, six-hour recovery window and all 22 prior migration checksums.
  Applied only `20261228000004_monthly_settlements`. Verified all seven new
  columns and 23 checksums, with no pending migration. Pre-migration WAL position was
  `0/465D578`. No provider change.

## Monthly connection controls — 28 December 2026

- [x] Moved category tracking, item connections and suggestions into one
  **Sambungkan** dialog per eligible group. Added Malay and English labels,
  a selection count and the active source beside the relevant totals.
  See [usage](../README.md#monthly-budget-notes).
- [x] Node 26.11.1 passed lint, type checking, 740 tests in 26 files,
  production build and all 89 Playwright checks. Reviewed synthetic
  desktop and 320px phone captures. Covered Manual and Integrated months,
  cancel and Escape, group fallback, duplicate source prevention, masked
  amounts, scrolling, saving, reloading and removing connections.
  No schema, provider or account changes.

## Monthly draft navigation — 28 December 2026

- [x] Reproduced a false Save state after toggling a payment twice on
  desktop and phone. Clean navigation alone did not reproduce it. Also
  tested untouched templates across language changes. The editor now
  compares the data that would be saved, ignores empty rows and equivalent
  amounts, and guards incomplete input. Save is inactive without a valid
  change. Deletion, group removal, duplicate notes and leaving a draft use
  localized dialogs. See [usage](../README.md#monthly-budget-notes).
- [x] Node 26.11.1 passed lint, type checking, 740 tests in 26 files and
  a production build. All 87 Playwright tests passed locally. After the
  final template localization fix, repeated lint, type checking, all 740
  tests, build and all eight monthly browser checks. Covered December and
  January, English and Malay, cancel, discard, save before leaving, pending
  pasted text, concurrent stale saves and a 320px viewport. Reviewed
  synthetic captures in both layouts. No database or provider change.

## Integrated monthly budgets — 28 December 2026

- [x] Added a per-month Manual / Bersepadu switch, optional item links,
  suggestion review, duplicate paste warnings, native payments and shared
  projections across Dashboard, category budgets, salary planning, annual
  report links and private Telegram queries. See [usage](../README.md#integrated-monthly-plans).
- [x] Node 26.11.1 passed schema validation, lint, type checking, all
  737 unit and integration tests in 26 files, production build and all 83
  Playwright tests. Reviewed synthetic desktop and 320px screens. Tests
  include switching modes, duplicate confirmations, partial payments, user
  isolation, wallet totals, independent category overrides, Telegram
  approvals and linked category balances.
- [x] Verified the baseline production deployment and GitHub CI at
  `4d16e25`. Verified the direct and pooled hosts against the existing
  production branch and six-hour history retention. Checked all 21 prior
  migration checksums and applied only `20261228000003_integrated_monthly`
  via Prisma. Pre-migration WAL position was `0/43FFD30`. All 22 checksums
  match, expected columns are present and no migrations are pending.
- [ ] Verify the integrated month and chat reply with a real signed-in
  account. Local tests used synthetic fixtures and mocked chat transport.

## Monthly budget notes — 28 December 2026

- [x] Added **Perancangan → Bajet Bulanan** and a shortcut from the
  selected month in **Bajet**. Reviewed pasted notes, inline entry,
  group order, salary scenarios, checklist totals, ledger comparisons,
  linking and confirmed posting. See [usage](../README.md#monthly-budget-notes).
- [x] Node 26.11.1 passed Prisma schema validation, lint, type checking,
  729 unit and integration tests in 25 files, the production build and all
  81 Playwright tests. Reviewed synthetic desktop and 320px Chromium
  captures. Tests covered invalid lines, copying across a year boundary,
  account isolation, stale revisions, duplicate payment rejection,
  ledger deletion and undo, language switching and amount masking.
- [x] Confirmed production baseline `aed41a8` on Vercel and GitHub.
  Matched the direct and pooled database connections to the approved
  production branch, checked six-hour history retention and verified all
  20 prior migration checksums. Applied only `20261228000002_monthly_plan`
  via Prisma on the direct connection after review. All 21 checksums match.
  Confirmed three new tables, four foreign keys and no pending migrations.
  The pre-migration WAL position was `0/43AE0A0`.
- [ ] Verify monthly planning in a real signed-in hosted session. No personal
  notes or real payment data were entered during automated checks.

## Single Super Admin and Telegram cost controls — local only, 28 December 2026

- [x] Matched the connected GitHub owner's numeric ID to the value loaded
  from ignored local configuration. The same session can open the personal
  dashboard and **Profil → Pentadbir sistem**. Missing, invalid, non-owner,
  demo and revoked identities fail the admin checks. An admin cannot
  suspend their own account or access another person's ledger.
- [x] The additive migration `20261228000000_system_admin` passed on
  disposable PostgreSQL. New registration, maintenance, suspension and
  restoration, session revocation, bot access, notices and audit history
  were exercised with synthetic accounts. The two-browser test verified
  that the administrator can restore service during maintenance.
- [x] Migration `20261228000001_telegram_ai_modes` defaults to
  **Super Admin sahaja** and preserves an explicit OFF. Tests covered
  the GitHub identity of the linked owner, missing configuration, a wrong
  provider and individual consent. Mocked Telegram and DeepSeek checks
  verified denial before quota reservation across interpretation,
  conversation and free chat, local commands and proposals, rejection of
  a result after access changed, preservation of voluntary preferences
  and a single project count for a failed AI request.
  Two browser sessions verified all three modes, the settings shown to a
  member, persistence on reload, the owner's consent link and audit entries.
  A mocked Telegram status check verified URL matching and pending counts.
- [x] Node 26.11.1 passed schema validation, lint with zero warnings,
  typecheck, `npm test -- --reporter=dot --maxWorkers=3` (723 tests in
  24 files), `npm run build`, `npm run test:e2e -- --workers=3
  --reporter=dot` (79 passed) and `git diff --check`. Chromium covered
  desktop and phone, Malay and English, light and dark including 320px.
  [Synthetic desktop overview](screenshots/admin-desktop.png)
- [x] The isolated localhost launcher returned a connected health check,
  the GitHub sign-in screen, an anonymous redirect from `/admin`, 401 for
  an anonymous profile and 503 for the intentionally disconnected webhook.
  Restarting that launcher discards the temporary database and sessions.

No real account sign-in was performed for this change. Tests used synthetic
database sessions and mocked provider responses. No live Neon migration,
real Telegram or DeepSeek call, hosted configuration, push or deployment.

## Desktop workspace — local only, 27 December 2026

- [x] On a 1366 × 768 laptop, the overview fixture shows all four recent
  records, the spending chart and the profile without scrolling. The
  previous layout showed two complete records. The same visibility checks
  passed at 1025 × 720 and 1920 × 1080. The 390 × 844 phone dashboard
  screenshots matched byte for byte before and after the change.
- [x] The desktop ledger keeps the submit button in view with Multi-Wallet
  enabled. A third wallet switches the dashboard to an expandable list.
  The keyboard test opens it and checks the link to the filtered ledger.
- [x] Local Chromium checks covered 14 signed-in views at seven desktop
  widths from 1025 to 1920px in Malay light mode and English dark mode.
  The pages fit horizontally and the sidebar fit the window in all 196
  cases. All records were synthetic. No hosted or physical device test.
- [x] Node 26.11.1 passed `npm run lint`, `npm run typecheck`, `npm test
  -- --reporter=dot` (712 tests across 24 files), `npm run build` and
  `npm run test:e2e -- --workers=3 --reporter=dot` (74 tests).

[Laptop dashboard](screenshots/dashboard-laptop.png) ·
[Full dashboard](screenshots/dashboard-desktop.png) ·
[Dark mode](screenshots/dashboard-dark-desktop.png) ·
[Ledger and entry form](screenshots/transactions-desktop.png)

## Starting mid-month and salary allocation layout — 27 December 2026

- [x] The current dashboard links to **Mula dengan baki hari ini** when
  there is no saved salary plan. **Perancangan → Pelan gaji → Baki hari
  ini** works with or without an existing salary plan or wallets. A saved
  estimate shows the amount left until payday, a daily average and any
  shortfall. It can be replaced or removed without changing the ledger.
- [x] Starting after the first leads with **Baki semasa**, its start date
  and income and spending since then. **Rekod separa bulan** expands to
  the calendar totals. Tests cover the first, second, fifteenth and last
  day, a leap-year February, same-day cutoffs, and a payday on either
  side of month end. An open tab requested a refresh when the test
  browser clock crossed midnight. Database tests independently verified
  the server's switch at Malaysian midnight.
- [x] Synthetic integration checks cover existing same-day transactions,
  edits, undo, backdated and future records, overdue bills, bill payment,
  loans, repayments, zero funds, stale forms, ownership and a year boundary.
  Mocked private Telegram delivery covers a purchase simulation, confirmed
  spending and the corresponding change to `/ramal`.
- [x] The salary planner uses the width of the form to lay out each
  allocation. On narrow phones the name, amount and wallet have their
  own lines. The remove button stays beside the name.
- [x] The additive migration `20261227000000_payday_balance` passed on
  disposable PostgreSQL and is required before deploying this version.
- [x] Local Node 26.11.1 checks passed with `npm run db:validate`,
  `npm run lint`, `npm run typecheck`, `npm test -- --reporter=dot`
  (712 tests across 24 files), `npm run build` and
  `npm run test:e2e -- --workers=3 --reporter=dot` (74 tests).
  Desktop and mobile Chromium covered setup, quick entry, hidden amounts,
  replacement, a shortfall, English, dark mode and removal. The mobile test
  also checked a 320px viewport. [Mobile dashboard](screenshots/payday-mobile.png)

## Landing page, dashboard and demo — production, 26 December 2026

Vercel built commit `b8472d557f73c8810fbce6fdfacbe85b8bcb0786` from
GitHub `main` through the existing Git integration. The canonical domain
points to `dpl_k6vAzVchipryZPL9Mnk7FbvtVjVv`. The preceding production
deployment was `dpl_G1UQx7CCLqotikr4EexVbJD3jG6b`.
[Production](https://duitflow-lyart.vercel.app) ·
[Vercel deployment](https://vercel.com/sy-74fc/duitflow/k6vAzVchipryZPL9Mnk7FbvtVjVv) ·
[GitHub Actions](https://github.com/shahrilyusoff11/duitflow/actions/runs/51957033394)

- GitHub Actions completed successfully for this commit. The job passed
  installation, schema validation and migrations on disposable PostgreSQL,
  lint, typecheck, unit and integration tests, build and browser tests.
- Desktop and 320px mobile Chromium passed the landing preview, demo
  navigation, split details, language switch and dark mode. Both runs
  confirmed anonymous dashboard redirects, profile denial and zero
  client exceptions.
- Real GitHub sign-in completed in Chrome and opened the production
  dashboard. The quick-entry form opened, and Planning showed its
  salary and savings tabs. No financial transaction was saved.
- The production health endpoint reported Neon connected. Telegram
  reported the expected webhook URL and update types, with zero pending
  updates. The authenticated empty update returned 200. This release
  smoke did not send a Telegram chat message or call AI.
- The eight-minute Vercel log sample contained no HTTP 5xx requests
  or runtime entries at error or fatal level.

- [x] Linked the interactive monthly preview and three finance examples to
  the read-only demo. Illustrated a Telegram approval and an optional AI
  conversation without dispatching any messages.
- [x] Added synthetic examples for salary, bills, wallets, savings, debt,
  a shared meal, annual totals and a tagged trip. Expand the calculations
  and examples with the keyboard or touch. The sample uses 15 November
  2026 as its current day.
- [x] The current dashboard uses the saved pay cycle, displays up to two
  active goals and shows outstanding debts after repayments. The alert
  links include overdue debts, upcoming or overdue bills and budget
  warnings. The mobile wallet total expands to individual wallet links.
  The comparison with last month moved to the trend chart.
- [x] Reviewed synthetic Chromium screenshots in Malay and English, light
  and dark themes. With a salary plan, two wallets and three warnings,
  the 390 × 844 view shows two full recent transactions above the bottom
  bar. The 320 × 568 view shows the totals, daily estimate, wallet total
  and warnings before scrolling. No physical device or Safari check.

[Landing](screenshots/landing-mobile.png) ·
[Dashboard](screenshots/dashboard-mobile.png) ·
[Demo](screenshots/demo-mobile.png)

Local checks on Node 26.11.1 passed with `npm run lint`, `npm run typecheck`,
`npm test -- --reporter=dot` (702 tests in 24 files), `npm run build` and
`npm run test:e2e -- --workers=3 --reporter=dot` (70 tests, desktop and
mobile Chromium). Earlier runs caught a displaced transaction row on a
short screen, wrapping amounts, two desktop timeouts and a wallet test
that needed to expand the new list. The final full run passed in 1.9 minutes.

This release required no schema migration or configuration change in production.

## Telegram follow-up fixes — local only, 26 December 2026

**Release boundary** · The production deployment below predates these fixes.
This follow-up has not been deployed. No migration, account change, new
permission, quota increase or environment change is required.

- [x] Short period totals could miss both the monthly query and history
  parsers when the message omitted the metric. The general-chat fallback
  then described several distinct outcomes as an AI outage. The original
  message alone cannot establish whether the provider failed.
- [x] Resolve totals locally and re-read the linked owner's ledger. An
  unfiltered request for this year shows recorded income, expenses and
  net from 1 January through the current Malaysian day. A short follow-up
  can keep the category, merchant, wallet and tag. An explicit overall
  request resets previous filters. The interpreter can also use a valid
  metric for a non-monthly range without dropping the user's dates.
- [x] Free chat differentiates minute and daily limits, timeout, service
  failure and unclear or rejected interpretations. Local reads and edits
  remain available with no inference. The provider deadline stays at five
  seconds.
- [x] Replaced the fixed Edit instructions with a short field picker.
  A batch asks for the item first. Reply with an amount, date or name,
  or choose a category or wallet. Wallet changes apply to the batch. The
  first six choices have buttons and other names can be typed. Editable
  amount-only proposals ask directly for the new value. Going back or
  finishing an edit requires a new confirmation within the original expiry.

### Verification of the local follow-up

- `npm run lint` and `npm test -- --reporter=dot` passed. All 701 tests
  in 24 files passed, including quota and timeout fallbacks, Malaysian New
  Year, filtered totals, cross-owner isolation, English prompts, changing
  options, invalid dates, topic changes mid-edit, expiry and replay.
- The manual `npm run verify:assistant -- --silent=false` replay passed
  all 18 steps with a disposable PGlite ledger, simulated Telegram and
  the approved DeepSeek Flash account. Eleven model calls returned
  schema-valid results. Seven steps ran locally, including two annual
  totals and the Edit → Amaun → price sequence. The final ledger still had
  the three seeded transactions and no budget.
- `npm run typecheck` and `npm run build` passed. Next.js generated 19
  static pages. All 10 desktop and mobile Telegram settings checks passed
  via `npm run test:e2e -- tests/e2e/telegram.spec.ts --workers=4`.
- The checks used synthetic data. The hosted webhook and real Telegram
  chat have not been exercised with this follow-up.

## Telegram assistant production release — 26 December 2026

The owner approved the release in chat. Vercel built and staged the tested
working tree based on `c67b755e2ead49f216fe3e95defd5c774e9c8de8` with
Production settings. The staged deployment reached READY in 2m 2s and passed
database readiness and the webhook's missing-secret check before promotion.
The production domain now resolves to `dpl_GPbTyU7Anr6UwzHHB2u2FyDuTL4Y`.
The previous production deployment was `dpl_FttPsh89k9Ty3sqVmZQCZi8rmvRc`.
The release required no schema migration or environment change.
[Production](https://duitflow-lyart.vercel.app) · [Deployment](https://vercel.com/sy-74fc/duitflow/GPbTyU7Anr6UwzHHB2u2FyDuTL4Y)

### Hosted verification

| Check | Observed result |
| --- | --- |
| Public app and database readiness | Landing and health returned 200. The anonymous dashboard redirected to sign-in and the profile endpoint returned 401. Headless Chromium recorded zero client errors. |
| Webhook registration | Telegram reported the canonical endpoint, both expected update types, a maximum of one connection, zero pending updates and no reported delivery error. |
| Webhook authentication | Missing and incorrect secrets returned 401. A correctly authenticated empty update returned 200 with `Cache-Control: no-store`. |
| Linked private chat | Telegram delivered a synthetic tagged comparison. A colloquial month reply preserved the tag and category, then a short category reply switched to transport while keeping the tag and month. |
| Live general chat | The same chat switched to a general question in Malay. The bot answered with the Malay planet name and translated its prior answer to “Jupiter” in one word on the next turn. |
| Live synthetic draft | Telegram displayed a tagged expense preview with the exact synthetic amount and an unsaved status. A natural-language correction updated the amount and kept the tag. The bot acknowledged `/cancel`, and a fresh search for the tag returned zero matching transactions. |
| Synthetic data and real DeepSeek | The separate deployment-day replay passed all 13 turns with a disposable PGlite ledger and stub Telegram transport. Eleven turns used live DeepSeek and two ran locally. The replay covered wallet disambiguation and correction, debt and savings checks, price simulation, translation and a budget preview. |
| Runtime observation | The deployment's sampled webhook requests returned 200 or 401. Vercel reported zero error or fatal log groups for the checked release window. |

### What changed

- [x] Added a single consent-aware routing step for ambiguous messages.
  The model selects a validated read plan, clarification or allowed masked
  draft. The app binds amounts, dates, categories and private filters and
  renders account facts. Clear entries, commands, corrections and confirmation
  callbacks still work locally. No second model call receives results.
- [x] Added account checks for wallets, debts in either direction, both
  sources of savings goals, salary planning, daily allowance, calendar years,
  projects and equal split estimates. A plan can combine up to three checks.
  Web and Telegram share the same core planning and report calculations.
- [x] Preserved period, wallet, tag and category across follow-ups. Supported
  comparison of two non-overlapping periods, a specific contributor, brief
  summaries and changing one filter. General dialogue and private financial
  topics have separate retention and reset rules.
- [x] Added local wallet aliases and typo handling, owner category matching,
  reuse of consistent historical descriptions, stable numbered choices and
  wallet corrections on drafts. Transaction batches support one project
  tag. A clear budget instruction can use a masked classification to create
  a preview. Only the current confirmation button authorizes a change.
- [x] Added the manual `npm run verify:assistant` script. It uses the real
  DeepSeek Flash adapter, migrated disposable PGlite, synthetic records and
  a stub Telegram transport. No new database migration, package, environment
  variable or consent level is required.

### Local verification

| Check | Observed result |
| --- | --- |
| `npm run lint`, `npm run typecheck`, `npm run build` | Passed. Next.js generated 19 static pages. |
| `npm test -- --reporter=dot` | 691 passed in 24 files, including migrations and synthetic webhook tests. |
| `npm run test:e2e -- --workers=4` | 68 passed in desktop and mobile Chromium with disposable PostgreSQL. All 10 Telegram settings checks passed again on the final build. |
| Manual `scripts/verify-deepseek-chat.ts` against DeepSeek Flash | Final run passed 5 filtered and 9 conversation checks. |
| Manual `npm run verify:assistant -- --silent=false` | Final run passed all 13 turns, including 11 schema-valid live responses and 2 local turns. No transaction or budget was saved. |

The conversation covered rojak spending with wallet and category, an earlier
month, a different wallet, the largest contributor, a switch to receivables,
a combined goals and debts question, an educational explanation, a topic
change and translation, a purchase simulation, a masked expense, a corrected
wallet and a budget preview. Separate integration tests exercised replay,
changes to the original options, expiry, cross-owner isolation, disabled
wallets, stale consent and unseen data changes between turns.

Earlier iterations exposed a salary plan mistaken for a description search,
a free-chat prompt split into individual characters, ambiguous references to
earlier spending, rejected definitions and occasional malformed model plans.
The fixes separate private scope binding from tool selection, generate query
signatures from the validation schema and distinguish a fresh ledger request
from reuse. The stricter live check fails malformed plans even if local
fallback returns the expected answer. Synthetic test runs used metered
inference on the existing balance. Local test quota tables are disposable.

### Limits and remaining checks

- Model behavior can vary. Invalid responses, quota limits and timeouts
  still fall back to local handling or clarification. General chat has no
  live search. Free chat can share personal details typed into the message.
- One wallet and one hashtag per transaction batch. Split estimates do not
  create debts. CSV files, group split creation and edits to web-only plans
  stay in the authenticated web app. No bank access or real money movement.
- The hosted checks exercised real webhook delivery and read-only database
  readiness. The releasable source was built by Vercel from the working tree.
  The automated approval and replay checks used disposable storage. The
  production chat smoke did not approve a financial change.

See [routing and consent](AI_SETUP.md), [chat examples](TELEGRAM_SETUP.md)
and [architecture decisions](DECISIONS.md).

## Production release — 26 December 2026

- [x] Promoted [the mobile release](https://vercel.com/sy-74fc/duitflow/DH2QUpZfF5UrwsBNVRznE2N4jPi2)
  to [DuitFlow](https://duitflow-lyart.vercel.app). Vercel MCP and CLI
  both resolved the canonical domain at promotion to READY deployment
  `dpl_DH2QUpZfF5UrwsBNVRznE2N4jPi2`. The prior live target was
  `dpl_HK1k4fM8rAhm9Md5CM2go8g9e29h`.
- [x] Source was the tested local working tree based on
  `0226bd0948e34cd3aca75cfaf72c35f4b82a5f8b`, including uncommitted
  mobile changes. CLI staging kept the public domain on the prior
  version during checks. All 292 uploaded files matched the reviewed
  manifest. This CLI release preceded the GitHub push. No migration
  or environment change was needed.
- [x] All 11 staged HTTP checks and 15 public checks passed. Public
  landing, demo, sign-in and health returned 200. Anonymous private
  pages redirected to sign-in. Profile and CSV export returned 401.
  Hosted `npm run verify:app` confirmed database connectivity through
  the health endpoint and zero browser runtime errors.
- [ ] Signed-in phone testing remains with the owner. Production checks
  did not sign in or create, edit or delete any financial records.

## Mobile dashboard and quick entry — 26 December 2026

Shipped in the 26 December release. Functional tests used synthetic data.

- On phones the month picker shares the title row and the monthly
  figures share one card. The header keeps amount visibility and the
  profile menu contains language, theme and sign-out. The bill shortcut
  opens the list directly.
- The central **+** uses categories loaded by the signed-in layout. On
  the same Malaysian day, opening and reopening the dialog needs no
  extra server action. If the device and server dates disagree, the
  server checks the date while the amount field stays editable.
  Quick entry suggests the selected category's stored
  name until the description is edited. Changing category preserves
  manual text and sentence drafts. Saving remains explicit. In narrow
  ledger rows, identical descriptions and category names appear once
  when there is no associated wallet or tag.
- The mobile dialog keeps Save reachable while scrolling. Short-height
  Chromium checks simulate the space taken by an on-screen keyboard.
  Physical device keyboards and Safari were not tested.

Local checks passed with `npm run lint`, `npm run typecheck`, `npm test`
(657 tests across 23 files), `npm run build` and
`npm run test:e2e -- --workers=4` (68 desktop and mobile Chromium tests).
Using synthetic records, the dashboard showed at least three complete
rows above the bar at 412 × 839 and 390 × 844, two at 375 × 740 and
one at 320 × 568. The smallest test used a single expense. Other
checks covered the amount error above Save at 390 × 410, keyboard
navigation, a category outside the three shortcuts, wallets and tags.

Follow-up checks blocked POST requests while opening the form twice on
each of Dashboard, Transactions, Budgets, Bills, Planning and Settings.
All 24 opens across both Chromium profiles focused the amount with zero
POST attempts. On mobile, the amount also received focus while the
dashboard page response was held back. A separate test held the date check open and verified
that the amount survived the response. Another checked that renaming
a category updated the choices without reloading the page.

[Dashboard](screenshots/dashboard-mobile.png) ·
[Quick expense](screenshots/quick-entry-mobile.png)

## Mobile navigation and transaction entry — 25 December 2026

This navigation is included in the 26 December production release.

- **Bottom bar.** At widths up to 1024px, the signed-in workspace shows
  **Utama**, **Transaksi**, **+**, **Bajet** and **Lagi**. The orange plus
  opens one transaction dialog. **Lagi** groups bills, planning, reports,
  categories, settings and the optional wallet. Sign-out stays in the
  profile menu.
- **Dashboard and ledger.** Mobile shows the monthly summary before
  wallets and keeps the bill and budget links above recent transactions.
  The ledger has no second visible entry form on mobile. The desktop
  dashboard button and side-by-side ledger form remain available.
  The quick dialog supports optional project tags on both layouts.

Local checks passed on Node 26.11.1 with `npm run lint`, `npm run typecheck`,
`npm test` (657 tests in 23 files), `npm run build`,
`npm run test:e2e -- --workers=4` (62 desktop and mobile Chromium tests)
and `git diff --check`. Synthetic sessions used disposable PostgreSQL.
Browser checks cover navigation across pages, the 1024px breakpoint,
the 320px English dark layout, keyboard focus, wallet visibility, tag
storage and a selected report year across tools. The tests caught a
duplicate action after navigation and an amount field that missed
focus while categories loaded. Both are fixed. Record links advertise
the dialog once its handler is ready and keep the full-page fallback.

[Dashboard](screenshots/dashboard-mobile.png) ·
[More menu](screenshots/more-mobile.png) ·
[Transaction entry](screenshots/quick-entry-mobile.png)

## Local consistency fixes — 25 December 2026

The following changes are in the working tree after the production release
below. They need no schema, dependency or provider changes.

- **Planning forms and links.** Client-managed financial forms use POST.
  Planning and Wallet controls wait for their handlers. Salary allocations
  keep hidden links on rename. Web and chat goals with matching names
  accept independent deposits and retain their own revision checks.
- **Transactions.** Undated sentences keep the selected form date. Explicit
  dates take precedence. Both transaction detail views show tags and
  respect wallet visibility. CSV and Telegram compare the same fields and
  include wallet identity when enabled, including at approval.
- **Bills and budgets.** Active name checks cover web and bot writes,
  resumption and reopening a completed schedule. Upcoming bills use today
  through day 29. Period-based balance questions work with or without
  wallets. Percentages stay below the next warning or limit until reached.
- **Reports and presentation.** Planning tabs retain a valid year. Invalid
  years show a reset link and invalid exports return 400. Split and CSV
  previews use masked or formatted MYR. English counts include singular
  forms in both channels. Annual net follows the dashboard palette and
  narrow charts stagger month labels. The mobile profile highlights Wallet.

Local verification passed with `npm run lint`, `npm run typecheck`,
`npm test` (657 tests across 23 files), `npm run build`,
`npm run test:e2e -- --workers=4` (60 Chromium tests, desktop and mobile)
and `git diff --check`. Reviewed the annual report on desktop and mobile,
including 320px English dark mode. The browser tests also cover blocked
JavaScript, masked CSV previews and the selected year in the download.
All finance data was synthetic. This pass did not publish changes, run
live Neon checks, contact the model provider or deliver real bot messages.

## Production release — 25 December 2026

- [x] Published the seven planning tools and optional Multi-Wallet to
  [DuitFlow](https://duitflow-lyart.vercel.app) from commit
  `b12044b28e99c1f4bd1e408b1740292b30c4f066`. Vercel resolved the public
  domain to [the READY production deployment](https://vercel.com/sy-74fc/duitflow/3RscKeyrWnK7UHd2SobVJH5Z2dhk)
  (`dpl_3RscKeyrWnK7UHd2SobVJH5Z2dhk`). The preceding live deployment was
  `dpl_AdyaNVS9KRdcZ36e2txXuGqaggJh` at `74bd0e4`. CLI staging and promotion
  used the existing project and production environment. No Git push,
  environment change or new service was needed.
- [x] Verified the Neon project, production branch, pooled/direct target,
  six-hour history setting and a matching historical schema at LSN
  `0/38B18E0` before migration. No separate snapshot was taken. All 15
  previously applied migration checksums matched. Applied
  `20261225000000_finance_planning` followed by `20261225000001_multi_wallet`
  through Prisma over the direct connection. All 17 checksums matched
  afterward with no pending migrations. Verified seven new tables,
  nine owner-scoped wallet references, both tag columns, the default
  OFF setting, the signup trigger, movement check and both partial indexes.
- [x] All 11 checks on the staged deployment and 15 on the public origin
  passed. Verified health, robots exclusions, redirects on protected pages,
  and anonymous denial for CSV export, profile, scheduled notifications
  and webhook. The hosted browser rendered the landing page, reached
  Neon and verified anonymous access controls with zero browser errors.
  Vercel reported no runtime errors in the five-minute window checked.
- [x] The Telegram webhook matched the canonical URL, accepted messages
  and callbacks and reported zero pending updates and no last error.
  An authenticated empty update returned 200. No real chat was sent.
- [ ] A live signed-in test of the new modules and real private bot
  delivery remain unverified. Automated tests used synthetic sessions
  and mocked delivery. Production checks left users' financial records
  untouched.

## Multi-Wallet — 25 December 2026

- [x] Added the per-user switch in Settings, disabled by default. The
  signed-in wallet page and dashboard use manually entered balances.
  Users can choose a default wallet, record a transfer, reconcile a
  balance, filter transactions and review annual totals by wallet.
  OFF hides the controls and keeps earlier links. New records have
  no wallet until it is enabled again.
- [x] Tested `20261225000001_multi_wallet` on disposable PostgreSQL after
  the planning migration. The migration leaves historical entries
  unassigned. Composite keys protect linked records across users.
  Tests cover bill payments, splits, loan repayment, CSV, edits, undo,
  transfers, corrections, stale reviews and replayed Telegram approvals.
- [x] The linked private bot handles `/wallet`, named spending and income,
  scheduled bill payments, loans and reviewed transfer or correction
  records with local parsing. No additional provider or permission is
  required. See [the examples](TELEGRAM_SETUP.md#manual-wallets).
- [x] Prisma validation, lint, TypeScript checks and production build
  passed. All 646 tests across 23 Vitest files and all 58 Chromium tests
  passed locally. The initial full browser run caught a click before the
  Settings handler was ready. The switch and forms now stay disabled
  until hydration. The full rerun passed with four workers, covering
  desktop, mobile, English, dark mode and hidden amounts.
  [Settings preview](screenshots/multi-wallet-settings.png) ·
  [Mobile preview](screenshots/multi-wallet-mobile.png)

## Planning tools — 25 December 2026

- [x] Added a signed-in bilingual `/planning` page for loans and repayments,
  equal bill splitting, savings goals, salary allocation, annual reports,
  project tags and transaction CSV import/export. The public demo remains
  read-only.
- [x] Added local Telegram loan and repayment proposals, `/hutang` and
  `/debts`, plus optional private due-day reminders. The web goal editor
  supports independent web records and versioned linked Telegram goals.
  No new API key, dependency, subscription, cron or bot permission is needed.
- [x] Tested migration `20261225000000_finance_planning` with disposable
  PostgreSQL. It adds owner-scoped records and empty tag arrays on existing
  transactions and undo snapshots. Existing deployment credentials and live
  records were not used for fixture migrations.
- [x] Prisma schema validation, ESLint, type checking, production build,
  640 unit and integration tests in 23 files and 56 Chromium tests passed
  locally. Browser tests used four workers and disposable PostgreSQL with
  synthetic sessions. Checked the desktop and mobile workflows, private
  export responses, English labels, hidden amounts and a 320 px dark layout.
  Integration tests cover concurrent repayments, split retries, permissions,
  CSV conflicts and escaping, pay-cycle boundaries, tags and Telegram delivery
  deduplication with mocked transport. [Desktop preview](screenshots/planning-debts-desktop.png)
- [x] Production migrations, publication and hosted checks are recorded
  in the 25 December release above.

## Signed-in workspace — 24 December 2026

- [x] Added amount masking, animated summary values and charts, comparisons
  between categories' monthly totals, and a celebration for completed
  Telegram savings goals on the current dashboard. Percentages and user
  text remain visible while amounts are hidden.
- [x] Added a mobile quick action between the four main destinations.
  Profile holds sign-out, plus categories and settings on smaller screens.
  Both transaction forms can prepare a single editable draft with the
  deterministic parser and offer three frequent category shortcuts.
- [x] The ledger groups rows by Malaysian calendar date. Selecting a row
  opens details without leaving the list. The wallet waves at an empty list
  and reacts to the warning threshold and limit on a budget.
- [x] The latest web transaction deletion can be restored for 60 seconds.
  Local migration tests cover owner checks, competing restores, expired
  snapshots, category removal and changed bill schedules. The approved
  Telegram notification job also clears expired snapshots in batches.
- [x] Prisma validation, lint, typecheck, 634 unit and integration tests,
  production build and 54 Chromium tests passed locally using synthetic
  data. The navigation test waits for the layout prefetch to finish before
  delaying dashboard records. Checked English navigation at eight widths
  from 320 to 1280 pixels with motion reduced, and reviewed Malay light and
  dark screenshots of dashboard, quick entry and record details.
- [x] Applied `20261224000001_transaction_undo` over the direct connection
  to the approved Neon production branch. All 14 previous migration checksums
  matched before deployment and all 15 matched afterward. Verified 16 columns,
  the amount check, the owner foreign key, the primary and unique keys and the
  expiry index. The previous Vercel target was `dpl_6K992uhytCB5sCotSsGm7bWCaLxS`
  at `1a6fe04`.
- [x] Staged local commit `ed934f0025f99d8d00022a6b7205f3441afbe586`
  with the Vercel CLI in Production. All six staged checks passed before
  promotion. Both the CLI and Vercel API resolved the public
  [DuitFlow domain](https://duitflow-lyart.vercel.app) to READY deployment
  [`dpl_AkzAJAxLzNoLo5cX1jFqU77gjYHQ`](https://vercel.com/sy-74fc/duitflow/AkzAJAxLzNoLo5cX1jFqU77gjYHQ).
  No GitHub push or environment changes were made for this release.
- [x] Public landing, demo, sign-in and uncached database health returned
  200. Dashboard, transactions and settings redirected anonymous visitors to
  sign-in. Profile and the notification job returned 401 without credentials.
  Hosted browser verification reported zero runtime errors. No live sign-in
  or writes to users' financial records were performed for this release.

## Workspace loading screen — 24 December 2026

- [x] Replaced the grey placeholders with the wallet, miniature income and
  expense cards and a striped indicator. Tested delayed navigation in Malay
  and English with synthetic records. The animation stops with reduced motion
  and the dashboard replaces the loading message when the response arrives.
- [x] Lint, typecheck, 628 unit and integration tests, a production build and
  all 52 Chromium tests passed locally. Checked the layout at 14 viewport
  sizes from 320 to 1600 CSS pixels wide. The workspace release above includes
  this loading screen.

## Financial follow-ups in Telegram — 24 December 2026

- [x] Pushed `80e9b2d` to `main`. [CI passed](https://github.com/shahrilyusoff11/duitflow/actions/runs/51582516967).
  Vercel promoted `dpl_DDUBGGG8oRWg1NxFJoRej3qLhgfY` to
  [production](https://duitflow-lyart.vercel.app) in about two minutes.
  Previous production was `91ff41f` (`dpl_23juKGn2vdKmtzJmKwsu8gsURsZD`).
  The landing page, demo, sign-in page, database readiness and anonymous
  access checks passed. The browser reported zero errors. The bot identity,
  webhook URL, update types and connection count matched. Empty webhook
  probes returned 401 without authentication and 200 with it.
- [x] Sent five read-only test messages from an existing linked Telegram
  Desktop account. The bot answered a Malay general question and kept the
  category across a month change. A short summary retained the period and
  amount but expanded the date range. The English translation follow-up
  asked for clarification unnecessarily. No financial action was approved.
- [x] Reproduced the missed translation using synthetic turns on Flash.
  Prompt wording alone still failed with an older unrelated turn. The
  adapter now separates the latest general pair from older context within
  the same validated payload and consent limit. All 14 manual provider
  checks passed after the change, including the new regression case.
  Short category summaries now use the compact monthly renderer with a
  fresh read. No migration, provider setting or package changed.

### Local verification before the first release

- [x] Short follow-ups work with or without AI. Explanations use a fresh
  scoped read and preserve the requested period, including multi-month
  trends and month-to-date analysis. A price reply can finish a budget
  simulation without saving an expense. Draft replies keep priority.
- [x] Rechecked permission, connection and update order after inference.
  Tested cancellation and consent withdrawal during a call, older offers,
  different subjects, invalid model output and unavailable AI. Telegram
  transport was mocked and all database records were synthetic.
- [x] The first live Flash run passed eight conversation checks and four
  of five intake cases. The masked Malay month follow-up returned a
  clarification. Preserved the word `untuk`, clarified period routing
  and added local parsing and regression tests. All 13 cases passed on
  the second run (362–939 ms per request). These two runs used 26
  metered calls on the approved balance, without Telegram or a database.
- [x] Prisma validation, lint, typecheck, 628 tests across 23 files and
  the production build passed on Node 26.11.1. All 50 desktop and mobile
  Chromium checks passed with three workers, including Telegram linking
  and consent settings. The diff passed whitespace checks.

## AI-first Telegram conversation — 24 December 2026

- [x] The owner requested an AI-first upgrade and production release.
  Confirmed the prior production deployment `dpl_F6bpNSncDkW2m7yd4uwbcwXUG7eh`
  from `d0bd0fc` and [passing CI](https://github.com/shahrilyusoff11/duitflow/actions/runs/51534231980).
  No migration, secret, provider, package, consent flag or plan changes.
- [x] Added conversational routing under Free chat, a typing indicator,
  read-only offers and topic-aware explanations. Tests exercise changing
  subjects, exact figures, privacy, older offers, permission boundaries
  and safe fallback using disposable records and mocked external services.
- [x] In two manual rounds of eight synthetic DeepSeek calls, a shorthand
  spending question first timed out and then failed validation. Updated
  shorthand month markers and the example, verified that one case, then
  passed all eight conversation cases (364–854 ms) and all five intake
  cases (408–535 ms). These 30 requests used the existing metered Flash
  account outside CI. No Telegram chat or database was used for those calls.
- [x] Prisma validation, lint, typecheck, all 602 tests across 23 files,
  the local production build and all 50 desktop and mobile Chromium checks
  passed on Node 26.
- [x] Tested a real private conversation on the subsequent release above.

## Everyday Telegram messages — 24 December 2026

- [x] Added Malay shorthand, English and mixed-language entries, more
  currency forms, quantity handling, Malaysian calendar dates and short
  category replies. Added budget and bill wording, category follow-ups,
  combined monthly questions, local chat help and draft price corrections.
- [x] On Node 26.11.1, a clean install, Prisma validation, lint, typecheck,
  all 597 unit and integration tests across 23 files, the production build
  and 50 Chromium desktop and mobile checks passed. The test suite includes
  84 new language examples and four additional webhook conversations using
  disposable records and mocked external services.
- [x] The first manual DeepSeek check classified the Malay question about
  where money went as one category. After clarifying the routing instructions,
  all five synthetic cases passed in 363–529 ms each. These ten metered
  requests used the existing Flash account outside CI, without a Telegram
  account or database. The local parser also recognises this question.
- [x] Confirmed the previous production deployment was
  `dpl_99mqyLXphj47UX1EBJTZSn2dFY6Y` from `49d0ffa`. The owner requested
  publication of the tested update. No migration, provider setting or
  package change is needed.
- [ ] Confirm real private chat replies with a linked account after release.

## Malay and English — 24 December 2026, local checkout

- [x] Added a browser language switch across the public site, read-only
  demo and authenticated workspace. Malay is the default. The EN/BM switch
  keeps the current route, filters, MYR amounts and user-entered text.
- [x] Added separate Telegram language preferences for linked chats. Users
  confirm `/language en` or `/bahasa ms` before the bot saves the setting.
  Bot help, confirmations, reports and scheduled messages use that setting.
  Clearing all planning memory or unlinking restores the Malay default.
- [x] On Windows with Node 26.11.1, lint, typecheck, production build and
  all 509 unit and integration tests across 22 files passed. All 50 desktop
  and mobile Chromium tests passed with three workers. The desktop finance
  CRUD test had timed out in the initial six-worker run and passed on rerun.
  Additional layout checks covered nine pages in both languages at ten
  widths from 320 to 1280 CSS pixels.

These checks used synthetic records and mocked Telegram transport. No live
Neon or provider checks, deployment, new packages or database migrations
were needed for this change.

## Appearance and wallet feedback — 24 December 2026, local checkout

- [x] Added device-aware light and dark themes across the web app. The
  manual choice persists in the browser. The read-only demo has the
  appearance switch in its header and still has no finance controls.
- [x] Added [wallet illustrations](screenshots/dashboard-empty-dark.png)
  for empty lists and filtered results. The wallet [winks after a confirmed
  save](screenshots/saved-dark-mobile.png). Reduced motion disables the wink
  animation, button movement and month transitions. See the
  [dark dashboard](screenshots/dashboard-dark-desktop.png).
- [x] ESLint, typecheck, the production build, 501 unit and integration
  tests and 46 desktop and mobile Chromium tests passed on Node 26.11.1.
  Additional checks verified the open, closed and reopened eye states and
  checked the signed-in layouts at 14 widths from 320 to 1440 CSS pixels.
  Both quick-entry tests passed again after adjusting screenshot position.
  All browser accounts and records were synthetic. No deployment, live
  provider calls, database changes or bot changes.

## Web interface redesign — 24 December 2026, local checkout

- [x] Redesigned the landing page, sign-in, read-only demo and signed-in
  pages. Added a desktop sidebar, mobile bottom navigation, category icons,
  a shared monthly summary and a wider dashboard category breakdown.
  The ledger comes first on the transaction page. Submission errors keep
  the draft available for correction. See [design notes](DESIGN.md).
- [x] On Windows with Node 26.11.1, ESLint, typecheck and the production
  build passed. All 501 unit and integration tests across 21 files and
  42 desktop and mobile Chromium tests passed with disposable fixtures.
  Browser checks include keyboard FAQ navigation, correcting a rejected
  amount and switching between the mobile entry form and the ledger.
- [x] Checked the landing page, demo, sign-in and missing-page recovery
  at 24 viewport widths from 320 to 1600 CSS pixels. Updated the local
  [landing](screenshots/landing-desktop.png), [desktop dashboard](screenshots/dashboard-desktop.png)
  and [mobile dashboard](screenshots/dashboard-mobile.png) screenshots.
  No deployment, live provider checks, schema changes or new packages.

## Monthly budget planning — 24 December 2026, local checkout

- [x] Added a review step for copying selected limits and warning thresholds
  from the previous month. Existing categories keep their budgets. A stale
  selection or conflicting insert cancels the whole copy. Older tabs cannot
  edit or delete a budget after another tab changes it.
- [x] Added combined limits, spending, remaining amounts and warning counts.
  Listed spending without limits separately, with links to the transactions
  and a form to set each limit. Saving a budget opens its month and category.
- [x] ESLint, typecheck, production build, 501 unit and integration tests
  across 21 suites and 42 desktop and mobile Chromium tests passed locally.
  Tested December to January, leap day, ownership checks, concurrent requests,
  stale forms in two tabs, keyboard selection and horizontal fit down to
  320 CSS pixels. Reviewed [desktop](screenshots/budget-copy-desktop.png)
  and [mobile](screenshots/budgets-mobile.png) previews using synthetic data.
  No schema changes, new dependencies, live database checks or deployment.

## Kuala Lumpur illustrations — 22 December 2026, local checkout

- [x] Kept the sunset on the landing page. Sign-in now shows the city at
  night. The dashboard and read-only demo share a sunrise view of KL Tower.
  All three illustrations are local WebP files. Refreshed the README's
  desktop and mobile previews using synthetic records.
- [x] Lint, typecheck, production build, 496 unit and integration tests
  and 40 desktop and mobile Chromium tests passed. Additional local checks
  verified image loading, horizontal fit and sign-in button visibility at
  ten widths from 320 to 1440 CSS pixels. No deployment or live data access.

## Signed-in dashboard — 17 December 2026, local checkout

- [x] Added a monthly overview with comparisons to the previous month,
  a full transaction count and links to recent records, bills, budget
  warnings and the category breakdown. The list shows the five latest records.
- [x] Added a dashboard transaction form using the existing scoped finance
  action. It keeps invalid entries editable, refreshes totals on success,
  and links to the saved month when it differs from the selected month.
- [x] Prioritized budgets at their limit and warnings, linked each category
  to its expenses and paired bill due dates with days remaining. The
  six-month chart can rescale to expenses alone and its table links to months.
- [x] Local ESLint, typecheck, production build, 496 unit and integration
  tests and 40 Chromium browser tests passed. Covered keyboard navigation,
  invalid input, interrupted saves, cross-month entry and chart rescaling.
  Reviewed synthetic previews at widths from 320 to 1280 CSS pixels.
  The public demo remains read-only. No deployment, live database check,
  provider change or new dependency.

## Web interface — 17 December 2026, local checkout

- [x] Added a six-month synthetic preview to the landing page and shared
  the summary layout across the landing page, demo and dashboard. The demo
  remains a read-only November snapshot. Spending charts show exact amounts
  and category shares, with a ring for two to six categories.
- [x] Dashboard and budget month controls support previous and next month,
  year selection, and returning to the current Malaysian month. Bill forecasts
  keep their own 30-day window. Settings separates Telegram and the three AI
  permissions with section links and individual status labels.
- [x] Local ESLint, typecheck, production build, 496 unit and integration
  tests and 38 desktop/mobile Chromium tests passed. Reviewed synthetic
  screenshots including the landing page at 320 CSS pixels. No deployment,
  live database check, provider change or new dependency.

## Review corrections — 16 December 2026, local checkout

- [x] Reproduced and fixed all 13 review findings. Duplicate overrides now
  match the displayed warning set. Actual bill payments reject future dates.
  Stale web edits and deletes fail, and bill list positions stay separate
  from payment amounts.
- [x] Recognized personal finance questions require a local calculation or
  clarification. Mocked free-chat responses and review greetings cannot
  supply the affordability verdict in the reported cases.
- [x] Pending Telegram changes check the current link and update order.
  Covered cancellation retries, delayed messages, callbacks, a reset sequence,
  invalid month follow-ups, the original draft expiry and saved-record edits.
- [x] Checked sen and quantity parsing, matched-day comparisons after February,
  daily recorded net and reminders and digests for overdue recurring schedules.
- [x] Prisma validation, ESLint, typecheck, **488 unit/integration tests in
  21 suites**, production build and **36 desktop/mobile Chromium tests** passed.
  The browser suite ran the migrations on disposable PostgreSQL and exercised
  two-tab edit conflicts and payment date limits. External services were mocked.
- [x] Preserved the pending-update ordering checks while integrating the
  new purchase, savings and notification flows. The planning migration
  was already present on production during the 16 December preflight.

## Telegram conversations, savings, alerts and charts — 16 December 2026, release

- [x] Added short-lived purchase conversations, adjustable savings terms
  and confirmed independent plans for up to eight goals. The pay-cycle
  projection now shows the remaining allowance after planned contributions.
- [x] General free chat can retain eight encrypted pairs after confirmation
  of `/konteks 8`. Four remains the default. Per-turn expiry is 24 hours.
- [x] Added opt-in spending spikes via the existing delivery ledger and
  daily job. Added `/carta` with protected multipart upload, a summary and
  a text fallback for rendering failures or permanent upload rejection.
- [x] Prisma validation, lint, typecheck, 496 unit and integration tests
  across 21 files, production build and 36 desktop/mobile browser tests passed.
- [x] Reviewed a synthetic five-category PNG locally. Verified the webhook
  build includes the bundled font and rendering assets. Updated the Malay
  Telegram guide and settings. All provider and transport calls in tests
  used synthetic data and mocks.
- [x] Pulled and integrated main `ad2bd5f` before release. Its existing
  production deployment was `dpl_4mH6sxkGPQcc8WxV36MMxKc7zaQF`.
- [x] Applied `20261216000000_telegram_pending_order` followed by
  `20261216000001_spending_alerts` on the existing Neon production branch.
  All 14 migration checksums match. Verified both ordering fields, the
  validated constraint and the non-null alert flag defaulting to false.
- [ ] Real private chat delivery, AI inference and the first opted-in alert
  still require live user activity.

## Telegram planning and transaction drafts — 13 December 2026, production

- [x] Added confirmed planning preferences, one savings goal, selective
  deletion and `/memori`. Unlink removes the profile. A saved language
  style can accompany free chat, with disclosure in the proposal.
- [x] Added pay-cycle daily limits, purchase and subscription comparisons
  and savings timelines. Use current scoped records and actual bill schedules.
- [x] Added the Edit button and draft revisions, including multi-item choices.
  Matching transactions require a distinct confirmation. The approval path
  checks for a new match after preview. `/undo` previews deletion of the
  latest recorded transaction.
- [x] Prisma validation, lint, typecheck, production build, 472 tests in
  21 suites and 36 desktop/mobile Chromium checks passed locally.
  Integration tests used synthetic data and mocked external services.
- [x] Applied `20261213000002_telegram_planning_memory` on Neon. Prisma
  reported all 12 migrations current. Verified the two new columns and the
  validated planning memory constraint.
- [x] [Production](https://duitflow-lyart.vercel.app) resolves to READY
  deployment `dpl_ChwekdCyjYkJUv5jn9x4uQibtYmc` from main commit
  `c5761d2d07ea7d4057e3f5c43219ebf49e54ff88`.
- [x] Landing, demo, sign-in and uncached database health returned 200.
  Anonymous settings and dashboard redirected to sign-in, profile returned
  401 and the browser check passed without runtime errors. A PostgreSQL SSL
  mode compatibility warning appeared on the successful health check.
- [x] Telegram reported the canonical webhook, message and callback updates,
  no backlog and no recent delivery error. Empty requests returned 401
  without the secret and 200 with it.
- [ ] Private chat delivery and signed-in interactions remain unverified on
  this release. No user messages or financial records were created in checks.
  No GitHub Actions run was returned for the commit during verification.

## Production release — 13 December 2026

- [x] Vercel built GitHub main commit `de027bf34a4cffb18ef658c3a2b3e1e069f05475`
  for production. The protected build returned HTTP 200 with database connected
  before promotion. Verified that [DuitFlow](https://duitflow-lyart.vercel.app)
  resolves to READY deployment `dpl_BVx7YeFLjy7iNZ3oMmedyQXP6GSE`.
- [x] Applied the two reviewed December migrations through the direct connection.
  Prisma reported all 11 migrations current. Verified both default-off columns,
  both consent constraints, three memory columns and the expiry index.
- [x] Public landing, demo, sign-in and uncached health returned 200. Dashboard
  and Settings redirected to sign-in. Anonymous profile returned 401.
  Hosted browser verification passed with zero browser runtime errors.
- [x] Telegram confirmed the canonical webhook for messages and callbacks,
  zero pending updates and no recent delivery error. Empty webhook probes
  returned 401 without the secret and 200 with the secret. No message sent.
- Two runtime error-level entries observed in the five-minute window ending
  at 12:32 UTC were PostgreSQL driver SSL mode compatibility warnings on
  health checks. The checks passed. No credential or environment change.
- [ ] Live consent, private chat delivery and DeepSeek response quality remain
  unverified. No GitHub Actions run was returned for this SHA during release.

## Free Telegram chat — 13 December 2026, local checkout

- [x] Added distinct consent for free text, general answers, conversational
  financial reviews and follow-up offers. Free chat uses a separate PostgreSQL
  usage bucket with 10 calls/minute per user and 300/24 hours project-wide.
- [x] Four encrypted general chat pairs per link with individual 24-hour
  expiry. Tested withdrawal, cancellation, cross-link isolation, invalid
  output, account calculations, explicit confirmation and local fallback.
- [x] Local schema validation, lint, typecheck and production build passed.
  458 tests across 20 suites and 36 desktop/mobile Chromium checks passed.
  DeepSeek and Telegram were mocked. No live inference or provider changes.
- [x] Production applied the consent migration followed by
  `20261213000001_telegram_dialogue` before the domain switched.

## Optional Telegram conversation mode — 13 December 2026, local checkout

- [x] Added a separate, default-off conversation permission, a bounded set of
  qualitative signals for DeepSeek, up to three checks per review, and a
  restricted model-written question for an optional read-only follow-up.
  The latest topic lasts up to 24 hours in this mode. Numbered selections
  and proposals still expire after ten minutes.
- [x] Added month-end purchase simulations with open bill occurrences,
  three-month budget suggestions with one-category confirmation, and
  expense correction by day with disambiguation.
- [x] Local lint, schema validation, typecheck, production build, 432 tests
  across 19 suites and 36 Chromium desktop/mobile checks passed. Tests used
  synthetic data, local PostgreSQL-compatible fixtures and mocked DeepSeek.
  See the [Malay Notepad guide](DUITFLOW_TELEGRAM.txt).
- [x] Production applied `20261213000000_telegram_assistant_consent`.
  Existing accounts retain their original permissions.

## Telegram account conversations — 13 December 2026, local checkout

- [x] The linked bot can combine the current month's analysis and upcoming
  bills, find individual transactions, calculate totals and averages, and
  reuse search parameters for period and ranking follow-ups.
- [x] Added confirmed transaction description, category and date changes,
  budget deletion, bill amount changes, pause, resume and schedule deletion,
  plus listing, creating, renaming and removing unused categories.
- [x] Updated Settings, `/help` and the [Telegram guide](TELEGRAM_SETUP.md).
  The opt-in interpreter supports masked description searches.
- [x] Local lint, typecheck, build, 412 unit and integration tests in 18 files,
  and 36 desktop and mobile Chromium tests passed. Webhook tests cover linked
  account isolation, stale records, cancellation, replay, cross-account
  callbacks, month and week boundaries, and follow-ups using current data.

The webhook suite used disposable PostgreSQL, synthetic sessions and mocked
Telegram and DeepSeek transport. No new schema, credentials or service were
required. These changes shipped in the 13 December release above. Live
model accuracy and Telegram delivery remain unverified.

## Monthly review — 13 December 2026, local checkout

- [x] Dashboard income, expenses, recent records and expense categories link to
  the selected month's records. Budget links show the category's actual expenses.
- [x] The expandable calendar starts on the highest-spending date. Keyboard and
  touch selection show the day's total and record count and link to its expenses.
- [x] The ledger totals all matching pages, handles literal description searches,
  and offers Malaysian date shortcuts and removable filters. Returning from
  transaction details or deleting a transaction preserves filters and pagination.
- [x] Lint, typecheck and production build passed on Windows with Node 26.11.1.
  All 385 unit and integration tests across 17 files and all 36 desktop and
  mobile Chromium tests passed. The browser suite ran with four workers and
  disposable PostgreSQL fixtures. Reviewed synthetic desktop and 320 px previews
  for the spending calendar and filtered records.

This change requires no new dependency or migration. No remote CI, deployment,
live database or provider check ran for this local revision.

## Production release — 19 November 2026

- [x] [DuitFlow production](https://duitflow-lyart.vercel.app) serves
  `d3432f269cdf80b1ecebfbbb8867af3fa4bdbeb7` from the READY deployment
  `dpl_53K7V5Vwjb65oq6sDCThae9KsLtB`. The protected CLI build
  `dpl_3Cx2zEBVwhvdXP3fEuV35couMW5A` was checked before promotion.
  Vercel resolved the public domain to the Git-sourced deployment for the same
  commit after promotion. The previous live deployment was
  `dpl_6VhVZRVKVeFuBF2nRzLQzRxf7uou`.
- [x] Prisma applied `20261118000002_telegram_privacy`,
  `20261119000000_telegram_finance_topic`, `20261119000001_telegram_finance_tools`
  and `20261119000002_deepseek_chat_consent` to the existing Neon `production`
  branch. `npm run db:status` confirmed all nine migrations are up to date.
- [x] Public browser readiness returned 200 through Prisma and Neon, with zero
  client errors. The demo returned 200, anonymous Settings redirected to
  sign-in, and the profile route denied anonymous access.
- [x] The production webhook returned 401 without a secret and 200 for an
  authenticated empty update. Telegram reported the canonical URL, both
  expected update types, one connection and zero pending updates.
- [x] Vercel has a Production-only `CRON_SECRET` and registered the daily
  `0 1 * * *` notifications job against the active deployment. The public cron
  endpoint returned 401 without authorization.
- [ ] The first scheduled delivery and the new signed-in chat flows still
  need live functional verification. Local mocks cover bill confirmation,
  replay, consent, follow-ups and notification delivery.

## DeepSeek Telegram message interpretation — 19 November 2026

- [x] The local parser handles commands, clear messages, clarification replies
  and Sahkan callbacks. For an unclear message from an opted-in, linked private
  chat, DeepSeek Flash can choose a finance query, follow-up, bill list or
  lookup, bill payment proposal, or transaction intake. Provider failure or a
  reached quota uses local handling.
- [x] The provider receives recognized Malay and English words in order, with
  placeholders for names and values, plus generic category labels. DuitFlow
  keeps the account, placeholder values, chat context, records and answers.
  It matches actual records, resolves Malaysian dates, validates parameters
  and uses Decimal arithmetic.
- [x] The last monthly topic and numbered record references support follow-ups
  for 10 minutes on the linked chat. Ambiguous payments ask which bill to use.
  Version checks and atomic Sahkan approvals protect against stale proposals,
  cross-account callbacks, double taps and webhook redelivery.
- [x] Tetapan explains the data sent and requires fresh consent. The additive
  `20261119000002_deepseek_chat_consent` migration defaults off even for
  earlier category-only opt-ins.
- [x] The owner authorized the production release and migration. See the
  deployment and hosted checks above.

### Local automated checks

| Check on Windows and Node 26.11.1 | Result |
| --- | --- |
| `npm run db:validate` | Passed |
| `npm run lint` | Passed |
| `npm run typecheck` | Passed |
| `npm test` | 379 passed across 17 files |
| `npm run build` | Passed. Settings and the webhook remain dynamic |
| `npm run test:e2e` | 36 passed on desktop and mobile Chromium |
| `git diff --check` | Passed |

Webhook integration tests used mocked DeepSeek and Telegram transport, real
session checks and disposable PostgreSQL. They cover BM, mixed Malay and
English, and English phrasing distinct from the model prompt, cross-account
context and category lookup, consent withdrawal, provider failures,
cancellation during inference, ambiguous bill selection, stale versions and
repeat approvals. Migration tests verify default-off consent for an account
with a prior DeepSeek category opt-in.
Playwright applied the reviewed migrations to its disposable database and
verified the signed-in consent notice, enable and disable flows on both
browser projects.

### Live DeepSeek Flash smoke

The final manual run passed all five synthetic cases in 543–1,170 ms per case,
within the app's five-second deadline. The BM, mixed-language and English
spending questions all selected `top_categories`. The month follow-up resolved
to `last_month` and the installment reference selected a contextual payment
proposal. This check used the real adapter and local validation outside CI,
with no database, Telegram delivery or production release. The command is
recorded in [AI setup](AI_SETUP.md).

## Telegram finance tools and notifications — 19 November 2026

- [x] Transaction amount edits and undo use the existing Sahkan/Batal
  approval. Ambiguous searches show numbered results. Undo of the latest
  tracked bill payment removes its expense and reopens the due date atomically
  if the bill is still at the payment's version.
- [x] Telegram creates and changes expense-category budget limits by Malaysian
  month. Proposals show the previous and new limit and preserve the current
  budget warning setting.
- [x] Recent results support references such as `bil yang tadi`, `yang kedua`
  and `transaksi tu`. The 10-minute context is scoped to the linked private
  chat, uses record IDs, and clears on cancellation or unlink.
- [x] One-off bills and counted or date-bounded installment plans share one
  schedule across web and Telegram. Both payment paths use the same database
  transaction and expose due dates, progress and completion.
- [x] Spending explanations compare equivalent Malaysian calendar days and
  rank contributing categories by recorded change. They show actual
  transactions and label the spending review suggestion separately.
- [x] Opt-in bill lead times, budget threshold reminders and weekday selection
  for weekly summaries are editable from Telegram with confirmation. Weekly
  summaries show the prior complete week's expenses and leading category,
  current budget balances and upcoming bills.
- [x] The local scheduler uses one Vercel Hobby cron at `0 1 * * *`, in the
  9:00–9:59 a.m. Malaysia window. Database delivery receipts deduplicate
  concurrent runs and replays. A Telegram 429 can retry while the event is
  still eligible. An ambiguous failure can leave a message undelivered because
  resending could duplicate it. [Vercel Cron plan limits](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing) · [Vercel retry behavior](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs#error-handling)
- [x] Disposable PostgreSQL upgrade coverage verifies that
  `20261119000001_telegram_finance_tools` keeps existing connections, bills and
  expenses, and defaults notifications off. Telegram declines legacy undo
  where historical bill associations cannot be established.
- [x] The finance-tools migration and app are live. Vercel registered the
  schedule using the Production-only `CRON_SECRET`. See the release above
  for hosted checks and remaining functional verification.

The webhook tests use synthetic records, disposable PostgreSQL and mocked
Telegram transport. They cover the example phrases, wrong or ambiguous matches,
cross-account access, expired references and approvals, web changes after a
proposal, double taps and redelivery. Scheduler tests cover opt-in, Malaysian
week boundaries, overlapping invocations, explicit rate limits and uncertain
delivery. This work was local and made no production migration, deployment,
live Telegram/DeepSeek request or billing change.

| Local check on Windows and Node 26.11.1 | Result |
| --- | --- |
| `npm run db:validate` | Passed |
| `npm run lint` | Passed |
| `npm run typecheck` | Passed |
| `npm test` | 364 passed across 16 files |
| `npm run build` | Passed with the notification and webhook routes dynamic |
| `npm run test:e2e` | 36 passed on desktop and mobile Chromium |
| `git diff --check` | Passed |

Playwright applied the migrations with `prisma migrate deploy` against its
disposable PostgreSQL fixture. The new browser flow confirms a final installment,
shows the completed bill, and reopens it when deleting the linked expense. The
first run found a not-found page for the fixture bill ID containing a colon.
The route-compatible fixture and explicit wait for the payment page passed on
both browser projects and in the full rerun.

## Telegram financial discussion — 19 November 2026

- [x] Natural-language analysis summarizes recorded income, expenses and
  net, compares equivalent days for the current month, and identifies the
  largest expense category and budgets at their warning thresholds.
- [x] The bot suggests where to review spending, shows trends for two to six
  months, and simulates how a prospective purchase affects a category budget.
  Simulations use the ledger and do not create financial records.
- [x] A validated topic on the linked Telegram connection supports month,
  suggestion and amount follow-ups for ten minutes. Expiry, cancellation and
  unlink stop reuse. Context and financial answers stay within DuitFlow.
- [x] Prisma validation, lint, typecheck, production build, 352 unit/integration
  tests, and 34 desktop/mobile Chromium tests passed locally. The tests cover
  existing-link migration, Malaysian month boundaries, owner isolation, expired
  topics, cancellation followed by an older update, and simulated purchases with
  an active approval. Provider and Telegram delivery were mocked in webhook tests.
- [x] The finance-topic migration and app are live. See the release above.

## Telegram conversation and bills — 19 November 2026

- [x] The bot handles greetings, casual meal questions, colloquial Malay and
  English, multiple purchases, missing-value follow-ups, and recorded income
  or spending totals. Users can resume a pending clarification after small talk.
  Complete examples run locally. The optional provider still receives only
  allowlisted vocabulary and generic categories.
- [x] Natural-language monthly spending reports show actual totals and a
  category breakdown. Linked users can ask for the next active due date or
  list upcoming and overdue bills.
- [x] Linked users can add a monthly or yearly bill and report payment for an
  existing bill in chat. The bot asks which bill was paid when the message
  leaves out the name. Approval advances the schedule and records the expense
  in the same database transaction.
- [x] Prisma validation, lint, typecheck, production build, 349 unit/integration
  tests, and 34 desktop/mobile Chromium tests passed locally. Webhook tests used
  mocked Telegram transport and disposable PostgreSQL. They covered casual
  queries, multi-purchase approval, owner isolation, bill clarification,
  repeat taps, and stale payment proposals.
- [x] The conversation update is live. See the release above for operational
  checks and remaining live functional verification.

## Signed-in workspace refresh — 18 November 2026

- The main navigation includes **Bil** on desktop and mobile. The bill list
  groups overdue, scheduled, and paused bills. The dashboard links directly
  to overdue bills and still shows the rolling 30-day forecast.
- The dashboard groups monthly totals, recent records, bills, and budgets.
  The trend chart follows recent activity even when the bills column grows.
  Hovering, tapping, or focusing a month on the dashboard shows its exact income
  and expense values in MYR. The monthly figures table remains available.
  The forecast shows three payments first and expands to the full 30-day list.
  Settings contains account details alongside Telegram and AI options.
- Local lint, typecheck, production build, 338 unit/integration tests, and 34
  desktop/mobile browser tests passed. Browser coverage includes the active
  bill tab on the payment page, the overdue link, and chart values on desktop
  and at 320 px.
  These results apply to the local checkout.

## Telegram and DeepSeek privacy hardening — 18 November 2026

- [x] Optional DeepSeek requests use validated app-owned words and generic
  categories. The backend handles amounts, dates, descriptions, custom category
  names, and supported financial questions locally.
- [x] New links require a code from the Telegram chat and confirmation in
  signed-in Settings. Finance reads lock the connection and sensitive replies
  recheck the same connection immediately before sending.
- [x] PostgreSQL limits new messages, approvals, and link attempts per sender and
  project. Terminal actions clear their payloads and retain replay receipts.
  Bounded cleanup ages out abandoned update metadata.
- [x] Telegram transport bypasses Next.js fetch tracing and uses bounded HTTPS
  responses. Settings provides links to the provider terms and caching policy.
- [x] Schema validation, lint, typecheck, 338 unit/integration tests, production
  build, and 34 desktop/mobile Chromium tests passed using disposable storage and
  synthetic data. The migration test covered active and terminal legacy rows.
- [x] The privacy migration and app are live. The release above records
  webhook authorization and registration checks.
- [ ] Verify hosted telemetry redaction with synthetic traffic.

## Recurring bills — 18 November 2026

- [x] Owner approved recurring bills, the 30-day dashboard forecast and manual
  recording of payments.
- [x] Implemented monthly and yearly schedules, editing and pausing, plus a
  prefilled expense form. Confirmation advances the bill and records the expense
  atomically. The existing transaction ledger continues to track actual spending.
- [x] Lint, typecheck, Prisma validation and the production build passed. All 323
  unit/integration and 32 desktop/mobile browser tests passed with disposable
  PostgreSQL. Verified month-end projection, account isolation, duplicate payment
  protection, dashboard layout and the payment confirmation flow.
- [x] Applied `20261118000001_recurring_bills` on the configured Neon branch.
  Prisma reported the schema up to date, and the pooled connection sees the new
  table. Restarted the localhost development server and verified DB readiness.
- [x] Fixed development hot reload reusing a Prisma client created before the
  new model was generated. The client cache now checks the generated constructor
  in development. The regression verifies the bill delegate after replacement.
  Lint, typecheck, production build, 324 unit/integration tests and 32 browser
  tests passed after the fix. The restarted localhost passed `verify:app`.
- [x] Recurring bills are live on Vercel. See the production release above.

## DeepSeek Flash provider change — 18 November 2026

- [x] Replaced Gemini with the direct `deepseek-flash` adapter in the checkout.
  Verified JSON mode and per-token billing against official DeepSeek docs.
- [x] Added a migration for DeepSeek-specific consent. Existing users start with
  DeepSeek consent off. The Telegram attempt reservation checks that consent
  before dispatch. A disposable PostgreSQL check applied the migration to an
  existing account with the legacy flag enabled and verified DeepSeek stayed off.
- [x] Lint, typecheck, Prisma validation, production build, 320 unit/integration
  tests and 30 desktop/mobile browser tests passed. The browser rerun used the
  updated consent assertions and waited for the finance deletion redirect.
- [x] The owner approved metered DeepSeek on the existing account. Removed the
  granted-credits-only configuration requirement.
- [x] Local setup verification, lint, typecheck, Prisma validation, production
  build, 320 unit/integration tests and 30 browser tests passed with the metered
  configuration change. A direct live Flash request returned 200 and extracted
  two synthetic expenses within the five-second application deadline.
- [x] Applied `20261118000000_deepseek_consent` to the existing Neon production
  branch and verified migration status is up to date. Vercel stores
  `DEEPSEEK_API_KEY` as a Production-only Secret and `AI_PROVIDER=deepseek` as
  Production Config.
- [x] Vercel deployment `dpl_5J1Rreuw1QFwEd123ojA3CiMmtiK` passed staged
  database readiness and was promoted to the canonical URL. The public browser
  readiness and anonymous auth checks then passed with zero client errors.
  Telegram returned 401 for a missing secret and 200 for a secret-authenticated
  empty update. Official webhook info returned the canonical URL.
- [ ] Live signed-in Telegram parsing requires the account owner's DeepSeek
  opt-in. This release verified a direct live model call and the hosted webhook
  independently. The browser tool stopped at Chrome URL verification.

## Frontend redesign — 18 November 2026

- [x] The Transaksi entry and edit forms show categories for the selected type.
  Record filters retain compatible category selections across type changes.
  Verified expense/income switching, clearing invalid selections, editing a
  saved expense, applying/resetting filters and consecutive saves on desktop
  and mobile. Lint, typecheck, build, 317 unit/integration tests and 30
  browser tests passed.

- [x] Fixed a dashboard development error reported as Prisma P2028. Holding
  the application's single connection for three seconds reproduced the same
  transaction acquisition timeout on a disposable database. Prisma now waits
  up to the driver's ten-second acquisition limit. The regression passed,
  four concurrent signed-in fixture dashboard loads rendered in development,
  and the local dev server served a subsequent dashboard request. Lint,
  typecheck, build, all 317 unit/integration tests and 30 browser tests passed.

- [x] Revised the dashboard cards after owner feedback. The selected month's
  recorded net leads the summary, followed by income and spending with the
  previous month's totals. Verified the synthetic demo at 320, 390, 768 and
  1440 pixels and reviewed signed-in empty and negative-net fixtures.

- [x] Updated the Malay landing page, sign-in, read-only demo and signed-in
  finance UI. The dashboard links directly to transaction entry. Categories
  are grouped by type and edited on demand.
- [x] Verified precise summary values, keyboard access to the chart's monthly
  figures, read-only demo behavior, finance CRUD and settings flows using the
  disposable browser database.
- [x] Local lint, typecheck and production build passed. All 316 unit and
  integration tests and all 30 desktop/mobile Chromium tests passed. The
  activity checks cover five linked transactions, signed income and expenses,
  an empty budget for the selected month and keyboard access to details.
- [x] Checked the landing page, sign-in and demo from 320 to 1440 pixels for
  horizontal overflow. Reviewed desktop/mobile screenshots and refreshed the
  two public synthetic demo images in the README.

The redesign is available locally. The production release evidence below
refers to the 15 November deployment.

## Phase 5 polish and deployment — complete

- [x] Public `/demo` is a read-only, clearly labeled synthetic November 2026
  snapshot with exact Decimal totals, sample transactions, category breakdown,
  budgets, warnings and six-month trend. No user, session, DB access, mutation,
  Telegram connection or AI call is created. Real protected routes stay gated.
- [x] Landing/sign-in demo links, active accessible navigation, loading skeleton,
  contextual empty states, Malay 404 recovery, installed Next.js `retry()` error
  recovery, accessible busy/error/success feedback, larger targets, mobile money
  keyboard and long-text/narrow-screen wrapping.
- [x] Response headers deny framing, suppress referrers, prevent MIME sniffing
  and disable unused camera/microphone/location permissions. Account/sign-in/API
  paths request no indexing; robots rules are crawl guidance, never access control.
  Session checks, DAL scoping and webhook authentication are preserved.
- [x] Portfolio README with architecture, local setup, privacy/rotation/limits,
  screenshots and [exact deployment/approval runbook](DEPLOYMENT.md).
- [x] Synthetic desktop/mobile demo and finance screenshots visually inspected.
  Saved screenshot artifacts show only the public invented demo data.
- [x] Auth, Neon configuration, finance, Telegram and optional AI regression
  suites pass. All three reviewed migrations and signup trigger are unchanged.
- [x] Owner approves provider/dashboard setup and publishing for Vercel Hobby,
  production OAuth and Telegram. The Hobby project `duitflow` in
  `SY` / `sy-74fc` is deployed to [the canonical origin](https://duitflow-lyart.vercel.app).
- [x] Public HTTPS landing/demo, anonymous access denial and hosted headless
  browser → health → Prisma → existing Neon readiness verified.
- [x] Owner confirmed real production GitHub sign-in, sign-out/re-login and
  synthetic web expense add/edit/delete.
- [x] Production bot credentials configured; webhook registered and its secret
  behavior verified. Owner confirmed Settings link → private Start → Sahkan →
  exactly one web expense, with no duplicate on re-tap.

Executed on Windows / Node 26.11.1, npm 11.20.0:

| Phase 5 check | Actual result |
| --- | --- |
| npm run db:validate | Passed |
| npm run setup:check | Passed; format only, no values/connectivity claim |
| npm run lint | Passed, no warnings |
| npm run typecheck | Passed |
| npm test | **316 passed** across 15 files after the CI fixture repair, including **45/45 mocked AI golden cases** |
| npm run build | Passed; `/demo` and robots static, account/API routes dynamic |
| npx playwright install chromium | Passed |
| npm run test:e2e | **28 passed**, desktop/mobile Chromium, 6 workers |
| Final demo CSS/screenshot refinement | Rebuild and scoped ESLint passed; **2/2 demo browser checks** passed again |
| npm audit --omit=dev | **0 vulnerabilities** |
| npm run db:status (existing Neon, read-only) | Passed, exit 0; **3 migrations found**, database schema up to date; no migration applied or data written |
| Targeted secret scan | No matches in current non-ignored source or 162 local Git-history blobs; `.env`/generated client ignored |
| git diff --check | Passed |

### Phase 5 release CI and fixture repair

The initial release commit `b1df6a3125788a40caa2f99c06a0934a05a109fd` was pushed
to `main`. [CI run 43700269014](https://github.com/shahrilyusoff11/duitflow/actions/runs/43700269014)
completed with **failure**: install, schema validation, disposable PostgreSQL
migrations, lint and typecheck passed; `npm test` reported **314 passed, 1 failed**
across 15 files. Production build and browser checks were skipped. The failed
finance budget test received `Failed to get session`, caused by `Connection
terminated unexpectedly`, rather than an incorrect financial assertion.

The disposable integration socket allowed only one TCP connection. `pg` retires
a pooled connection after expected SQL constraint errors, and a replacement can
arrive before the old socket's deferred close cleanup finishes. The fixture now
allows two socket slots for that overlap while the Prisma pool remains limited
to **one** connection, preserving serialized PGlite work. Production code,
authorization, connection configuration and browser DB URL overrides are
unchanged. No assertion or authorization test was removed.

A new regression performs twenty expected duplicate-budget failures, each
followed by a real owner-session read and cross-user denial, then verifies that
session revocation still denies access. The timing-dependent CI failure was not
reproduced deterministically on Windows. After the repair, targeted auth/finance
tests passed **22/22**; lint, typecheck, the full **316-test** suite, production
build and all **28** desktop/mobile browser tests passed locally.

The repair was committed as `ade424e3575464738a3e926a748ef5be81a74981`.
[CI run 43701079034](https://github.com/shahrilyusoff11/duitflow/actions/runs/43701079034)
completed with **success** on 15 November 2026 at 09:51:30 UTC. The foundation
job passed install, schema validation, disposable PostgreSQL migrations, lint,
typecheck, **316/316 tests across 15 files**, production build, Chromium install
and **28/28 browser tests** (two CI workers). Cleanup passed and the
failure-artifact upload was skipped as intended.

The final deployed source is the docs-only successor
`9bd3995bc28f21530a440ea7f59d34048343598a`.
[CI run 43702137694](https://github.com/shahrilyusoff11/duitflow/actions/runs/43702137694)
also completed with **success**: every required step passed, including
**316/316 tests across 15 files**, production build and **28/28 browser tests**
(two workers, 24.0 seconds). Cleanup passed; failure-artifact upload was skipped.

The separately authorized, read-only `npm run db:status` against the existing
Neon configuration exited 0 and reported three migrations with the schema up to
date. No reset, new migration, schema change or synthetic data write was run by
that check.

### Actual Vercel release and hosted verification

| Release detail | Observed value |
| --- | --- |
| Plan / scope | **Hobby**, `SY` / `sy-74fc`; no paid service enabled |
| Project | `duitflow` / `prj_3N2G8nhG2CQIMOaMGFSPxwLhStRQ` |
| Deployed source | `9bd3995bc28f21530a440ea7f59d34048343598a` |
| Deployment | `dpl_F4skacS8mqYwV3KKr8WdsXChoCsL`, **READY**, promoted |
| Build | Basic, 2 vCPU / 8 GB; **1m 46s** |
| Runtime / function region | **Node 26.x**, `cle1` |
| Canonical origin | [duitflow-lyart.vercel.app](https://duitflow-lyart.vercel.app) |
| Public synthetic demo | [Read-only demo](https://duitflow-lyart.vercel.app/demo) |
| Generated deployment URL | `https://duitflow-2wdmuqaex-sy-74fc.vercel.app`; deployment protection remains enabled |
| Release method | Reviewed manual CLI staging and promotion; **no Git auto-deploy integration configured** |

Historical first web release: source `ade424e3575464738a3e926a748ef5be81a74981`,
deployment `dpl_r7u4LcdzNNBGdrcrjbbPHQCxggEA`, build 1m 53s. The final release
above uses unchanged application code and enables the approved Production bot
configuration.

Authenticated CLI checks against the protected staged URL passed: `/`, `/demo`
and `/sign-in` returned 200, `/api/profile` returned 401, `/dashboard` returned
307 and `/api/health` returned 200. The deployment was then promoted. Raw
unauthenticated checks against the canonical public origin returned the same
expected statuses, including health 200, `Cache-Control: no-store` and the
configured security headers. CLI access used platform protection authorization;
application session checks were not bypassed. The CLI automatically created a
deployment-protection bypass secret; its value was never printed or committed.
Retain deployment protection on generated/preview URLs.

`npm run verify:app`, with `APP_VERIFY_URL` set to the canonical origin, passed
using a real headless browser: landing rendered, health → Prisma → Neon returned
200, anonymous dashboard redirected to sign-in, profile returned 401 and there
were **zero client runtime errors**. This establishes hosted web/database
readiness and anonymous denial, not real OAuth consent or bot delivery.

A five-minute runtime-log review observed one `pg` warning about future SSL-mode
semantics on a healthy `/api/health` request, with no observed request failures.
No zero-log or production-load/latency claim is made. The release introduced no
schema change, paid service or live Gemini configuration.

### Production webhook and owner-confirmed live smoke

Production GitHub credentials are scoped to Production. The owner confirmed
adding `https://duitflow-lyart.vercel.app/api/auth/callback/github` while
retaining localhost, then opening the real production dashboard. Computer-use
safety stopped Windows browser URL verification, so the agent did not operate
the owner's UI. Real UI evidence below is the owner's explicit confirmation;
no fake session or impersonation was used.

The owner saved Telegram credentials in ignored `.env` (never in chat).
An official `getMe` request validated `duitflow00bot`. A random webhook secret
was generated locally, and all three bot variables are scoped to Vercel
Production. The public bot is [@duitflow00bot](https://t.me/duitflow00bot).
On the final deployment, missing-secret `POST {}` returned **401** and the same
empty update with the correct secret returned **200**. Official `setWebhook`
and `getWebhookInfo` confirmed:

- URL `https://duitflow-lyart.vercel.app/api/telegram/webhook`.
- `allowed_updates`: `message`, `callback_query`; `max_connections`: **1**.
- At registration: **0 pending updates**, **no delivery error**.

After the owner-confirmed smoke below, a fresh `getWebhookInfo` check still
matched that canonical URL, both update types and one connection, with
**0 pending updates** and **no delivery error**.

The owner then replied **“ALL CHECKS PASSED”** to the exact requested smoke:

| Owner-performed live check | Owner-confirmed result |
| --- | --- |
| Settings generates Telegram link; private bot Start | Passed |
| Synthetic RM12 expense → Sahkan | Exactly one expense visible on the web |
| Re-tap the same approval | No duplicate expense |
| Separate synthetic web expense | Add, edit and delete passed |
| Production authentication | Sign-out and re-login passed |

These were approved real production auth and synthetic finance/bot writes,
distinct from automated HTTP/headless/CI checks. No personal finance data was
inspected for this record. A live unlink check was not requested or claimed;
unlink/expiry/cross-account/clarification/cancel protections retain their existing
local automated evidence. Gemini setup and live calls remain unapproved and
disabled. See [the Vercel setup record](VERCEL_SETUP.md).

Final bounded verification after the smoke:

- Hosted `verify:app` passed again with **0 browser errors**.
- The final deployment's request-log scan over the recent **five-minute**
  window found **0 requests with HTTP status ≥500**, with no excluded intervals.
- A targeted scan of **14 deployed public HTML/JavaScript files** found none of
  the configured application credential values. No values were printed.
- Vercel project metadata confirmed `DATABASE_URL`, `BETTER_AUTH_SECRET`,
  `GITHUB_CLIENT_SECRET`, `TELEGRAM_BOT_TOKEN` and `TELEGRAM_WEBHOOK_SECRET` are
  Secret/sensitive variables scoped only to Production. Hosting has no
  `GEMINI_API_KEY`, `DATABASE_URL_UNPOOLED` or `DIRECT_URL`. API reads also
  confirmed the final source commit and current promoted production target.

These are observations of the checked window/files, not an uptime guarantee,
exhaustive secret audit or security certification.

The production browser suite now verifies precise public demo values, no forms
or mutation requests, keyboard navigation, no horizontal overflow, same-browser
anonymous profile denial and protected redirects. It also verifies response
headers, Malay 404 recovery and active finance navigation, alongside all previous
OAuth/session, finance CRUD, budget, Telegram Settings and consent flows.
Browser migrations use disposable PostgreSQL-compatible storage with every DB
URL alias and AI credential/provider explicitly overridden. Integration tests
cover real Prisma/session boundaries with mocked provider transport.

Automated readiness alone does not establish real OAuth/bot delivery; the owner
confirmation above supplies that live smoke evidence. No hosted cold-start,
load, exhaustive live-regression or Gemini-accuracy claim is made. Phase 5 is
complete; Stretch remains unstarted. The shared Vercel MCP tools have now loaded
and passed documentation search, authenticated SY team listing and explicit
DuitFlow project access after the owner granted workspace access. CLI and MCP
account/scope verification are complete; see VERCEL_SETUP.md.

## Phase 4 free-tier AI — implemented and verified locally

- [x] Verified current public Gemini eligibility/terms from official sources on
  15 November 2026; selected gemini-3.5-flash-lite standard text with structured
  output. Malaysia is supported. Exact project quotas require approved AI Studio
  inspection; no universal allowance or owner account eligibility is claimed.
- [x] AI_PROVIDER abstraction defaults to deterministic. Direct bounded fetch
  adapter uses a fixed endpoint/model and key header; no SDK, gateway account,
  tools, caching, paid fallback or automatic upgrade. Missing key/Free-project
  attestation/config, quota/permission failure or invalid output falls back.
- [x] Protected per-user consent, default off; actions and DAL independently
  check real database sessions and derive user identity. Demo users cannot opt
  in. Malay notice describes minimal payload, human review/product improvement,
  sensitive-data prohibition, adult Malaysia use and withdrawal limits.
- [x] Strict bounded Zod schemas validate intent, transactions, confirmation,
  uncertainty and query parameters, rejecting extra fields and fabricated money.
  Money stays strings/Decimal. Dates resolve locally; amount/category/date
  clarification and multiple transactions retain explicit atomic approval.
- [x] Five fixed owner-scoped query operations render exact stored DB values.
  The model never supplies SQL, identities, totals, financial answers or writes.
  Category matching is bounded; unclear query categories ask for a new request.
- [x] Atomic Postgres per-user and shared project rate limits with no Redis.
  Defaults: 2/minute and 30/rolling 24 hours/user; 4/minute and 30/24 hours/project.
  Attempts count before dispatch, including failures. These are application
  safety caps, not a statement of Google quota. Five-second network/read/parse
  deadline and bounded HTTP/model/input sizes fail to deterministic intake.
- [x] Revisited Telegram timing: immediate feedback, bounded AI before HTTP
  success, unchanged 30-second route and retryable leases; after() cleanup only.
  Existing stable pending-action UUIDs, atomic approvals, tombstones, live
  connection checks and cross-user denials remain active. No raw inbox added.
- [x] Minimal provider payload: original message, server's Malaysian today and
  category names only. No profile identity, tokens, IDs, history or query results.
- [x] [45/45 mocked golden cases (100%)](AI_GOLDEN_REPORT.md). CI makes no live AI
  requests. This is application safety/extraction-contract evidence, not live
  model accuracy. Provider and integration mocks use only synthetic values.
- [x] Existing auth, finance, Neon configuration, three migrations, ownership
  constraints, signup trigger, Telegram linking/commands and CI remain intact.
- [x] README, AGENTS, decisions, acceptance checklist, optional env validation,
  [setup/approval proposal](AI_SETUP.md) and Telegram timing docs updated.

Executed on Windows / Node 26.11.1, npm 11.20.0:

| Phase 4 check | Actual result |
| --- | --- |
| npm run db:validate | Passed |
| npm run setup:check | Passed; format only, no values/connectivity claim |
| npm run lint | Passed, no warnings |
| npm run typecheck | Passed |
| npm test | **315 passed** across 15 files (88 new Phase 4 tests) |
| npm run build | Passed; settings/webhook remain dynamic |
| npm run test:e2e | **20 passed**, desktop/mobile Chromium, 6 workers |
| Visual review | Synthetic consent Settings desktop/mobile screenshots inspected; no overflow |
| git diff --check | Passed |

The integration suite exercises real browser consent/session authorization and
webhook -> mocked provider -> parser -> scoped DAL -> Prisma/pg/PostgreSQL,
including no-key/off fallback, failed/malicious output, shared minute/day windows,
query totals, Malaysian periods, private-chat restrictions, unlink during parse,
multi-row approval, casual-yes denial, duplicate callback and intake replay.
All browser DB URL aliases and AI provider credentials are explicitly overridden.

Initial verification caught test-only missing database environment setup and
type mismatches; corrected fixtures and matchers now pass. No app auth checks
were weakened. Final review also added money-token completeness regressions
(including sen/ringgit units and separated signs) and exact custom-category
precedence over aliases. Consent checkbox layout was reviewed at desktop/mobile widths.

No live Gemini request/model-quality benchmark, Gemini key setup, AI Studio
dashboard action, production consent change, real Telegram delivery, new live
Neon/OAuth check or new remote CI run is claimed. An unbilled Free project and
actual quotas must be verified after approval before credentials are configured.
Free-tier terms prohibit sensitive/personal input: use synthetic portfolio
examples only. Phase 5 and Stretch were unstarted at that checkpoint; see the
Phase 5 local-work/deployment gate above.

## Phase 3 Telegram — implemented and verified locally

- [x] Protected Settings with ephemeral ten-minute URL-safe link payloads;
  only SHA-256 hashes persist. Tokens are single-use and replaced atomically.
  Telegram identity/account conflicts preserve the existing connection.
- [x] Unlink removes the connection and consumes all outstanding actions/tokens.
  User row locks serialize unlink, link redemption, scoped bot reads and approval.
  Browser actions/DAL retain independent real session checks. Bot DAL operations
  require userId and recheck the live private-sender connection themselves.
- [x] Webhook authenticates its secret with constant-time digest comparison
  before streamed body-size/JSON/Zod validation. Private sender/chat IDs must
  match. Authentic malformed/unsupported/non-private updates return 200 without
  financial processing; missing/wrong secrets return 401.
- [x] PostgreSQL update leases handle RECEIVED/PROCESSING/DONE/FAILED, attempts,
  stale locks and fenced completion. DONE replays return 200. Active leases and
  transient failures return 503 so a killed invocation cannot lose its retry.
- [x] Phase 3 uses the spec's immediate processing-message alternative: bounded
  deterministic work runs before HTTP success, with four-second Telegram fetch
  deadlines and a 30-second route duration. Next.js after() handles cleanup only.
  No update payload inbox, slow AI work or paid service is introduced.
- [x] Commands /start, /help, /link, /balance, /budget, /report, /cancel.
  Financial commands are fixed scoped queries over stored records and accept an
  optional YYYY-MM. Recorded net is clearly labeled income minus expenses.
- [x] Deterministic single/multiple explicit purchases, exact money parsing,
  Malaysian dates and amount/category clarification. Unknown language receives
  guidance; no inferred write or casual-yes approval exists.
- [x] Inline Sahkan/Batal callbacks contain only an action code and UUID; all
  callback paths attempt answerCallbackQuery. Approval validates owner/sender,
  kind, expiry and categories, consumes once and writes all transactions in one
  transaction; success replies use actual committed DB values.
- [x] Stable action UUIDs per sender/update reuse the persisted proposal on
  message retry, including after approval committed. Cancelled/expired actions
  cannot become new approvable proposals. No duplicate financial writes.
- [x] Bounded lazy cleanup retains DONE update IDs and action tombstones for
  seven days (actions: seven days after expiry), and expired link tokens for one
  day. At most 100 rows per table per successful update; no cron dependency.
- [x] Auth, Neon configuration, finance behavior, three migrations, composite
  constraints, partial index and atomic signup trigger preserved. No new package.
- [x] README, AGENTS, decisions, specification checklist, optional env validation
  and [Telegram setup/rotation/live-check guide](TELEGRAM_SETUP.md) updated.

Executed on Windows / Node 26.11.1, npm 11.20.0:

| Phase 3 check | Actual result |
| --- | --- |
| npm run db:validate | Passed |
| npm run setup:check | Passed; no values printed; no connectivity claim |
| npm run lint | Passed, no warnings |
| npm run typecheck | Passed |
| npm test | **227 passed** across 12 files (126 new Phase 3 tests) |
| npm run build | Passed; settings and webhook dynamic |
| npm run test:e2e | **18 passed**, desktop/mobile Chromium, 6 workers |
| Visual review | Synthetic Settings desktop/mobile screenshots inspected; overflow assertions passed |
| git diff --check | Passed |
| Secret/config preservation | .env/generated artifacts ignored; no auth/finance/schema/Neon/package changes |

The disposable-database integration suite executes webhook -> real processor ->
scoped DAL -> Prisma/pg/PostgreSQL with mocked Telegram transport. It verifies
single-use/expired/replaced/conflicting links, real web session and action
authorization, unlink invalidation, private/unlinked denial, clarification and
commands, failed/stale/busy leases, callback expiry/cross-account checks, atomic
multi-row rollback, double taps, and a simulated completion failure followed by
approval and message retry. The last case preserves one action and one financial
write. Unit tests exercise streamed size limits, secret ordering, schemas,
bounded/redacted transport, parser cases and callback-error preservation.

Browser checks exercise actual Settings server actions, deep-link format and
replacement, explicit unlink confirmation, reload token removal and anonymous
redirects, alongside all existing auth/finance flows. All three DB URL aliases
are explicitly overridden to disposable test storage; synthetic Telegram config
also overrides the host environment. No live credentials are used in fixtures.

Initial integration checks exposed Prisma's void advisory-lock return type;
using executeRaw fixed it. Review additionally found and fixed active-lease retry
loss, callback acknowledgment error masking and proposal replacement on message
retry. These are covered by regression tests.
Final input review also added regressions for negative/signed or word-embedded
money suffixes and an uppercase cancel code that must never trigger approval.

No Phase 3 remote CI run, real bot delivery, public HTTPS registration, hosting
duration measurement, new live OAuth or live Neon check is claimed. Outbound
messages can be repeated/uncertain after network timeouts, while financial writes
stay atomic and idempotent. Provider setup and a live synthetic Telegram smoke
check remain necessary before public use. Phase 4 and Stretch were unstarted at
that checkpoint; see Phase 4 evidence above.

## Phase 2 finance MVP — implemented and verified locally

- [x] Protected category create/list/edit/delete, including seeded personal
  categories. PostgreSQL blocks deleting/changing the type of in-use categories.
- [x] Income/expense transaction create/list/detail/edit/delete. Filters support
  inclusive date range, category, type and description search, with stable
  pagination (20 records in UI, maximum 50 through the DAL).
- [x] Exact money-string parsing and Decimal arithmetic; all money serializes
  as fixed two-decimal strings. MYR formatting never converts money to a float.
- [x] Malaysian local calendar DATE handling, server-resolved current day and
  relative dates, and exclusive next-month boundaries.
- [x] Server-side monthly income/expenses/recorded net, category breakdown,
  recent five records and a six-month trend chart, with zero-filled empty months.
- [x] Monthly expense-category budget create/read/edit/delete, spent/limit/
  remaining/progress, configurable warning threshold (default 80%) and fixed
  100% warning. Overspending retains a negative remaining amount.
- [x] Every finance DAL entry independently verifies a real database session
  and required userId. Actions derive identity from the session. Owner-scoped
  queries, category owner/type checks, demo write denial and revoked sessions
  are tested. No cross-user finance cache exists.
- [x] Malay UI, functional navigation, labeled forms, pending/success/error
  feedback, deletion confirmation and loading/empty states.
- [x] Existing auth, Neon config, migrations and signup trigger preserved.
- [x] README, decisions, AGENTS.md and specification acceptance checklist updated.

Executed on Windows / Node 26.11.1, npm 11.20.0:

| Phase 2 check | Actual result |
| --- | --- |
| npm run lint | Passed, no warnings |
| npm run typecheck | Passed |
| npm test | **101 passed** across 6 files (58 new Phase 2 tests) |
| npm run build | Passed; finance routes are dynamic |
| npm run test:e2e | **12 passed**, desktop/mobile Chromium, 6 workers |
| git diff --check | Passed |
| Visual review | Synthetic desktop/mobile finance dashboard screenshots inspected; mobile overflow assertion passed |

Integration tests execute the actual DAL/actions, real Prisma/pg and persisted
signed sessions against disposable PGlite. They cover CRUD, owner denial on all
finance entry points, foreign object IDs, missing userId, category/type mismatch,
revocation, demo write rejection, input limits, filtering/pagination, budget
uniqueness and thresholds, exact totals, October/November, December/January and
leap-day boundaries. Existing SQL-migration/auth tests continue to pass.

The production browser suite exercises real category rename/deletion, transaction
create/detail/edit/deletion, date/type/search filters, budget creation/edit/deletion,
80%/100% warnings, dashboard updates, in-use category rejection, and anonymous
access denial on all finance pages. Finance fixtures have separate users/sessions
from sign-out fixtures. All database URL aliases are explicitly test-only.
An initial test navigated too quickly and edited the preceding page's form;
the final tests wait for the transaction detail heading before entering edits.

No Phase 2 remote CI run or live Neon finance CRUD verification is claimed.
Phase 1 real OAuth/Neon evidence below remains valid; no credentials, provider
settings or production financial records were changed. Telegram, AI, deployment
and Stretch were not implemented at that checkpoint; see Phase 3 above.

## Phase 1 completion record

Real OAuth, Neon, local checks and
[GitHub CI](https://github.com/shahrilyusoff11/duitflow/actions/runs/43630396318)
passed at the Phase 1 checkpoint.

See [the full Neon setup/change record](NEON_SETUP.md).

The owner approved Better Auth + GitHub-only OAuth + database sessions in chat.
No repeat approval of that approach is needed. The owner also authorized Neon
CLI setup; the existing Free production branch is connected and migrated.
GitHub OAuth credentials are configured in ignored .env. The owner pushed the
repository to GitHub and remote CI passed. Vercel, Telegram and Gemini remain unset.

## Implemented

- [x] Strict TypeScript, Next.js 16.4.6 App Router, React, Tailwind, npm lockfile.
- [x] Responsive Malay landing/sign-in/account pages, accessible keyboard links,
  loading/error feedback and protected layout.
- [x] Better Auth 1.7.24 + official Prisma adapter, GitHub only, database sessions.
- [x] Real signed-cookie/session checks in each protected page/API/DAL entry.
  The DAL requires userId and independently rejects cross-user profile access.
- [x] Sign-out deletes persisted sessions. Expired/deleted tokens cannot be reused.
- [x] OAuth state/PKCE storage, fixed callbacks, same-origin POST checks, bounded
  Zod-validated sign-in input, blocked password/account-linking endpoints.
- [x] Provider tokens encrypted; cookie cache, raw IP tracking, auth telemetry
  and sensitive auth logging disabled.
- [x] Prisma 7.10.1 + pg adapter, pooled runtime/direct migration URLs, lazy
  server-only client, one connection per instance for the small personal MVP.
- [x] Three reviewed migrations: domain, constraints, auth/atomic category seed.
- [x] Ten per-user defaults seeded by a PostgreSQL trigger inside signup's
  transaction. Rollback tests verify no partial user/category writes remain.
- [x] Positive DECIMAL money, local DATE, UTC audit timestamps, category owner/type
  composite foreign keys, budget checks, pending-action partial unique index.
- [x] Shared Postgres OAuth rate limits with HMAC keys and advisory transaction
  locks, bounded lazy cleanup, no Redis or process-local fallback.
- [x] Configuration validation, safe error messages, .env.example, setup scripts,
  AGENTS.md, practical README, technical decisions and exact provider setup guide.
- [x] Ignored .env created with a generated auth secret, never printed. Neon variables
  were pulled into that existing file; GitHub credentials are now configured locally and verified.
- [x] Repository pushed to github.com/shahrilyusoff11/duitflow on main.
- [x] CI defined for Node 24, disposable PostgreSQL migration, checks and browsers.

## Phase 1 actual local results (historical)

Executed on Windows using Node 26.11.1 and npm 11.20.0.

| Check | Result |
| --- | --- |
| npm ci | Passed after restoring a fresh dependency directory |
| npm run db:validate | Passed |
| prisma generate | Passed |
| npm run lint | Passed, no warnings |
| npm run typecheck | Passed |
| npm test | **43 passed** across 4 files |
| npm run build | Passed; / static; sign-in, dashboard and API routes dynamic |
| npm run test:e2e | **8 passed**, desktop/mobile Chromium, 6 workers |
| Prisma migrate deploy | Passed on temporary Neon validation branch and production, plus the disposable test socket |
| Visual review | Sign-in and dashboard screenshots inspected at desktop/mobile widths |
| npm run setup:check | Passed: required configuration is present and valid; no secret values printed |
| npm audit --omit=dev | **0 vulnerabilities** |
| Full dependency audit | 7 existing moderate development-only findings in typescript-eslint/minimatch |
| Secret ignore checks | .env ignored; .env.example visible; real Neon credentials remain ignored |

Tests exercise real Prisma/pg operations and SQL in test-only PGlite, session
signature rejection, expiry, revocation, cross-user denial, concurrent session
isolation, atomic signup/rollback, OAuth initiation/callback/state replay with
mocked GitHub HTTP responses, encrypted token storage, origin/input limits,
Postgres rate caps, and existing domain constraints.

Browser tests use signed cookies for real persisted test sessions, with no
application bypass or deployed test endpoint. They verify protected access,
owner-only profile results, actual sign-out, rejection of old-cookie replay,
OAuth-button navigation with the external GitHub screen intercepted, keyboard
navigation, and mobile overflow.

The embedded database has one underlying PostgreSQL connection. Parallel browser
verification initially exposed its multi-connection multiplexing limitation.
With the application's bounded one-connection pool, all eight concurrent browser
tests pass, along with a 20-lookup concurrent identity-isolation integration
test. Separate live Neon migration, rollback/round-trip and browser-to-database
checks now pass; see NEON_SETUP.md.

A separate npm ci interrupted node_modules during this session. The partial
directory was retained as ignored .node_modules-interrupted-20261115, and a fresh
npm ci completed successfully. No user source files or credentials were removed.

## Phase 1 acceptance gate

- [x] Owner approves authentication approach.
- [x] Approved auth/session implementation and reviewed schema.
- [x] Protected access and cross-user denial covered by automated tests.
- [x] Default categories seed atomically and AI consent defaults off.
- [x] Lint, typecheck, tests and production build pass.
- [x] Migrations execute through Prisma on the local compatible test server.
- [x] Existing Neon Free database configured via authorized CLI setup.
- [x] Real GitHub OAuth App credentials configured locally.
- [x] Reviewed migrations applied to real Neon production; schema up to date.
- [x] Browser -> app -> Prisma -> live Neon readiness check returns HTTP 200.
- [x] Real browser GitHub sign-in, own-data display, sign-out, protected redirect and re-login verified.
- [x] GitHub Actions run 43630396318 completed successfully on the pushed commit.

Live Neon checks now verify connectivity/TLS, pooled Prisma round-trips and
migrations. Autosuspend behavior was not load-tested. Automated GitHub fixtures remain separate from the now-successful real OAuth
browser verification.

## Real OAuth verification evidence

After setup:check passed, the user's existing Chrome tab showed the real account
dashboard with ten categories and AI off. Clicking Log keluar returned to
/sign-in. Direct navigation to /dashboard while signed out also returned to
/sign-in. Clicking Teruskan dengan GitHub completed the real OAuth callback and
restored the same account/categories. The browser was left signed in.

No credentials, cookies, tokens, names or email addresses are included in this
record. No application change or new test account was needed for these checks.

## Remote CI evidence and Phase 1 completion

Repository: https://github.com/shahrilyusoff11/duitflow

Commit: 108874011e8af3f8fe733297b650ef3ee20749ba

Run: https://github.com/shahrilyusoff11/duitflow/actions/runs/43630396318

Conclusion: **success**.

The foundation job passed installation, schema validation, PostgreSQL migrations,
lint, typecheck, unit/integration tests, production build and browser tests.
The GitHub connector confirmed the completed run and every required step.

All Phase 1 acceptance checks now pass. Completion/status documents were updated
locally after this verified run; no application or workflow code changed.

At that checkpoint Phases 2–5 and Stretch were unstarted. Phases 2 and 3 have
since been implemented and verified locally as recorded above. Phase 4 is now
implemented with mocked golden-set evidence. Phase 5 local polish/demo work is
now implemented; hosted/live deployment acceptance, live Gemini setup and Stretch
remain outstanding as recorded above.
