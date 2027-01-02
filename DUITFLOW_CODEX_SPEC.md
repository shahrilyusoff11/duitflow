# DuitFlow — Codex Build Specification (v2)

> **Purpose:** Primary implementation brief for an AI coding agent (Codex). Build a working, testable, documented MVP, not a UI mockup.
>
> **Language:** English for code, database names, commit messages and technical docs. The web UI and newly linked Telegram chats default to English (Malaysia), with Bahasa Melayu available, MYR currency, `Asia/Kuala_Lumpur` timezone.
>
> **Budget constraint.** Target **RM0/month** for hosting and database on free tiers. The owner authorized metered DeepSeek Flash inference on the existing API balance on 18 November 2026. Separate approval is required for top-ups, payment methods, paid upgrades and other paid services.

## 0. Changes from v1 (for the human reader)

- Added scope tiers: **Core** (Phases 1–4) vs **Stretch**. Do not start Stretch until Core is done and passing.
- Added conversational **clarification state** and a **webhook processing state machine** (no lost messages on retry).
- Changed transaction dates to a local **`occurredOn` DATE** so Kuala Lumpur month boundaries are correct.
- Fixed category uniqueness with nullable `userId`; renamed finance accounts to `FinancialAccount` (Stretch).
- Added Auth.js caveats, Telegram specifics, atomic approval pattern, enumerated query operations, Postgres-based rate limiting, money-parsing rules, per-user AI opt-in, golden-set tests, demo-mode rules, lazy cleanup, `AGENTS.md`, and "stop and ask" points.

## 1. Product summary

**DuitFlow** is a responsive personal finance web app with a Telegram bot and an AI-assisted natural-language transaction parser. Users manage income, expenses and budgets through a web dashboard, and can send natural Bahasa Melayu/English messages to a Telegram bot, review proposed transactions, and confirm saving them.

**Core promise:** "Catat belanja melalui chat, pantau bajet melalui dashboard."

**Non-goals for MVP:** bank integrations, real transfers, payments, investment, credit or tax recommendations, receipt OCR, voice notes, native mobile app, team accounts, multi-currency conversion. Spending guidance uses the user's recorded expenses and budget limits.

## 2. Scope tiers

**Core (must ship):** auth, categories, transactions CRUD, dashboard aggregates, monthly budgets, Telegram linking, Telegram commands, confirmed natural-language intake, deterministic fallback parser, optional DeepSeek Flash parser, core tests, deployment, README.

**Stretch (only after Core passes all acceptance criteria):** Recurring Commitments, `FinancialAccount` (multiple wallets/accounts), CSV export, expanded Playwright coverage, Telegram proposal editing.

If a Stretch feature is skipped, remove it from the UI and navigation. Do not leave placeholder pages.

## 3. Mandatory technology stack

- **Application:** Next.js App Router, TypeScript (strict), React. Bootstrap with `create-next-app@latest` and use current stable versions. Do not rely on memorized APIs; check current docs for routing, middleware/proxy naming, `after()`/`waitUntil`, and caching behavior.
- **Styling:** Tailwind CSS and shadcn/ui (or accessible custom components).
- **Database:** Neon PostgreSQL (free tier) via a conventional connection string so the provider is replaceable.
- **ORM/migrations:** Prisma with a reviewed migration workflow (`prisma migrate`). Use the **pooled** URL for the app (`DATABASE_URL`) and the **direct** URL for migrations (`DIRECT_URL`). Document Neon autosuspend cold starts.
- **Authentication:** Auth.js, subject to the checks in §3.1.
- **Validation:** Zod for all untrusted input, including AI output and Telegram payloads.
- **AI:** DeepSeek API with the fixed `deepseek-flash` model, behind an `AI_PROVIDER` abstraction. The owner approved metered inference. Live calls require a server-side API key and user opt-in. The deterministic parser is the default and fallback.
- **Telegram:** Bot API with HTTPS webhook via a Next.js Route Handler.
- **Charts:** Recharts or equivalent lightweight open-source library.
- **Testing:** Vitest (unit/integration), Playwright (critical browser flows only in Core).
- **Hosting:** Vercel Hobby (non-commercial portfolio use, within provider terms); GitHub for version control.
- **Package manager:** npm unless the repo already uses another.

Do not add a separate backend service, Redis, message broker, paid infrastructure, or a Docker deployment requirement. Docker is optional for local testing only.

### 3.1 Auth decision (STOP AND ASK before implementing)

Before writing auth code, check the current status and recommended usage of Auth.js and report the chosen approach to the human. Considerations:

- **Prefer OAuth-only (GitHub and/or Google).** It avoids password hashing and reset flows on serverless and needs no email provider.
- Credentials (email/password) login in Auth.js forces JWT sessions, so a database `Session` model would be unused. If credentials are used, hash with a modern, maintained algorithm (argon2id or bcrypt with a sensible cost), rate-limit attempts, and document the trade-offs.
- Magic-link/email login needs an email provider, which is another free-tier dependency. Avoid unless the human approves.
- Do not create unused Auth.js tables. Only add models required by the chosen adapter/session strategy.
- Middleware is not sufficient. **Every server action, route handler and data-access function must verify the session itself.**

## 4. Product requirements

### 4.1 Accounts and identity

- Users register/sign in, sign out, and access only their own data.
- Every query/update/delete of user-owned data is scoped by the authenticated `userId` (use a data-access layer that requires `userId` as a parameter).
- Users link/unlink Telegram from a protected Settings page.
- Linking uses a **short-lived, single-use, server-generated token** tied to the signed-in user. Constraints:
  - Telegram `/start <payload>` payloads are limited to **64 characters of `A-Za-z0-9_-`**. Generate the token accordingly (e.g. base64url of 24–32 random bytes, within the limit).
  - Store only a hash of the token. Expire in ~10 minutes. Mark `consumedAt` atomically on activation.
  - The bot provides a short-lived confirmation code. Only authenticated Settings can confirm the code and activate the claimed Telegram identity.
- Never trust a `telegram_user_id` submitted from the browser.
- One Telegram identity cannot connect to multiple accounts. Handle conflicts safely with a clear message; do not silently re-link.
- **On unlink:** delete the `TelegramConnection` and invalidate (consume or delete) all that user's pending Telegram actions.

### 4.2 Financial dashboard

- For the selected month: total income, total expenses, net (`income − expense`), budget progress, expense breakdown by category, recent transactions, monthly trend chart.
- MYR formatting is consistent; empty/loading/error states are sensible.
- Label "net" accurately as **recorded net income minus recorded expenses for the period**, not an account balance.
- A one-off plan can start with the money available today and a future payday.
  When starting after the first, lead with the current balance, start date
  and income and spending since the start. Keep recorded monthly net under
  **Rekod separa bulan**. Restore the regular dashboard at the start of the
  next Malaysian month independently of payday. For the daily estimate,
  include subsequent cash flows, deduct unpaid bills due before payday
  and an optional reserve, and leave monthly reporting unchanged. Use the same
  estimate for Telegram daily forecasts until payday.
- On payday, show any positive pre-payday surplus on the current dashboard
  until confirmed. Offer the integrated budget covering payday, a savings
  goal or keeping the balance in the wallet. Preserve recorded income and
  wallet balances. Apply a reviewed choice only once.
- Each integrated budget defaults to its calendar month and can instead
  use a starting payday and the next payday. Preserve the budget's label,
  salary, items and links when changing periods. Require confirmation for
  changes to shared boundaries. Keep calendar summaries and wallet history
  on the recorded transaction dates.
- All aggregates are computed on the server from DB data.

### 4.3 Dates and time (important)

- Store the transaction's **local Malaysian calendar date** as `occurredOn` (`DATE`, no time-of-day). Use it for all monthly grouping, filtering, budgets and reports. This avoids UTC boundary errors (e.g. 1 Nov 00:30 MYT would be 31 Oct in UTC).
- Store `createdAt`/`updatedAt` as UTC timestamps.
- "Today", "semalam", "kelmarin", "minggu lepas" etc. are resolved **on the server** using `Asia/Kuala_Lumpur`. The AI may propose a relative expression or a candidate date, but the server validates and computes the final date.
- Month ranges are computed as `[firstDay, firstDayOfNextMonth)` on `DATE` values.
- For custom integrated budgets use `[startPayday, nextPayday)` on the same
  Malaysian dates. On the next payday the previous cycle is eligible to close.
- Add unit tests around month boundaries (31 Oct → 1 Nov, 31 Dec → 1 Jan, leap day).

### 4.4 Money handling

- Persist as `DECIMAL(12,2)` (or integer sen). **No floating-point math on persisted values.**
- Use a decimal library (e.g. `decimal.js` or Prisma `Decimal`) for server arithmetic.
- **Serialize Decimals as strings** to the client. Never `parseFloat` money.
- Amounts must be positive; the sign is carried by `type` (`INCOME`/`EXPENSE`).
- Parse user-entered and chat amounts from **strings via regex into Decimal**. Supported forms (with tests):
  - `RM12`, `RM 12`, `rm12.50`, `RM1,200`, `RM1,200.50`
  - `12 ringgit`, `12 ringgit 50 sen`
  - `1.2k`, `2k` (thousands shorthand), `50 sen`
  - Reject: more than 2 decimal places (after normalization), negatives, zero, amounts above a sane maximum (e.g. 10,000,000), and ambiguous formats such as `1.200` (ask for clarification).

### 4.5 Transactions

- Add, list, view, edit, delete income/expense transactions on the web.
- Fields: `amount`, `type`, `categoryId`, `description`, `occurredOn`, `source` (`WEB`/`TELEGRAM`), `createdAt`, `updatedAt`. (`financialAccountId` only if the Stretch feature is built.)
- Filter by date range, category, type; optional description search; **cursor or offset pagination** with a max page size.
- Categories are either per-user or read-only seeded defaults. Reject any cross-user category reference and any category whose `transactionType` does not match the transaction type.
- **Category uniqueness:** with nullable `userId`, a plain `UNIQUE(userId, name, type)` does not prevent duplicate global defaults in PostgreSQL. Either (a) seed defaults **per user** at signup (simplest, recommended), or (b) use two partial unique indexes via raw SQL migration (`WHERE userId IS NULL` and `WHERE userId IS NOT NULL`). Document the choice.

### 4.6 Budgets (Core) and recurring commitments (Stretch)

- **Monthly budget notes (approved 28 December 2026)** — Open the monthly
  editor directly in Budgets. Support free manual entry, reviewed paste,
  standalone items, optional named and ordered groups, optional take-home pay,
  planned savings, subtotal and balance simulations, monthly history, copy
  with clear payment states, checklists, optional ledger posting and actual
  spending comparisons. Offer existing sources and reviewed creation of bills,
  expense categories and web goals from an item. Items can share an expense
  category, with spending allocated once in item order. Keep planned amounts out of
  recorded financial totals. Start new months in Integrated mode. Preserve
  existing modes and keep Manual available for private notes.

- Monthly budget per expense category. Show spent vs. limit and remaining; warn at configurable thresholds (defaults 80% and 100%).
- A linked category follows its combined allocations or a user-defined limit
  on the same budget dates. Its early warning is adjustable from 1 to 99%.
  Keep the 100% status and avoid a second deduction. Show category details
  by default with separate Dashboard and account settings.
- Suggest the saved usual salary and payday in new integrated drafts.
  Keep monthly exceptions, protected cycle boundaries and previously saved
  values when regular income changes. Record actual income separately.
- In the signed-in budget page, review and copy selected limits and warning thresholds from the previous month. Preserve existing budgets, reject stale selections and calculate progress from the destination month's expenses. Show unbudgeted spending separately with links to the records and an option to set a limit.
- **Recurring bills (approved Stretch):** track the name, amount, expense category, monthly or yearly cadence, next due date and active flag. Show the next 30 days of projected bills and their total on the dashboard. Planned amounts stay out of spending totals. **Rekod bayaran** opens a prefilled expense for review. Explicit confirmation saves the expense and advances the schedule atomically. A stale confirmation cannot record the payment twice.

### 4.7 Telegram bot

- Webhook endpoint: `POST /api/telegram/webhook`.
- **Security checks, in order:**
  1. Verify the `X-Telegram-Bot-Api-Secret-Token` header using a **constant-time comparison** against `TELEGRAM_WEBHOOK_SECRET`. Wrong or missing secret → `401`.
  2. Enforce a max request body size; parse JSON; validate the update with Zod.
  3. Process only `message` and `callback_query` updates (set `allowed_updates` accordingly in `setWebhook`).
  4. **Reject non-private chats** (groups/channels): reply briefly or ignore; never expose financial data outside a private chat.
- **Return `200` for everything that is authentic**, including unsupported, ignored or malformed-but-authentic updates, so Telegram does not retry endlessly. Reserve `401` for bad secrets and `5xx` only for genuinely retryable internal failures.
- **Update deduplication as a state machine**, not a bare unique insert:
  - `TelegramUpdate(telegramUpdateId unique, status RECEIVED | PROCESSING | DONE | FAILED, attempts, lockedAt, updatedAt)`.
  - On a new update: insert as `PROCESSING`. On a duplicate: if `DONE`, ignore; if `PROCESSING` and recently locked, ignore; if `FAILED` or a stale lock, resume/retry.
  - This prevents a timeout during a slow AI call from causing Telegram's retry to be dropped and the user's message to vanish.
- **Serverless timing:** do not hold the webhook open for slow work. Acknowledge quickly and run AI parsing and replies after responding using the framework-supported post-response mechanism (e.g. Next.js `after()` / Vercel `waitUntil`; verify current availability and limits for Vercel Hobby). Alternatively send an immediate "Sedang memproses…" message, then follow up. Always set a timeout on AI calls and fall back to the deterministic parser on timeout.
- **Commands:** `/start`, `/help`, `/link`, `/balance`, `/budget`, `/report`, `/bills`, `/cancel`.
- Only expose financial data after the Telegram identity is linked. Unlinked users get helpful instructions.
- **Natural-language intake examples:**
  - `Makan nasi ayam RM12`
  - `Tadi beli kopi RM8 lepas tu isi minyak RM40`
  - `Hari ini saya isi minyak RM60 dan bayar tol RM8`
  - `Gaji masuk RM2500`
  - `Aku dapat duit poket daripada abang`
  - `Berapa aku spend bulan ni?`
  - `Bagi report perbelanjaan aku bulan ni`
  - `Berapa aku belanja makan bulan ni?`
  - `Baki bulan ni berapa?`
- **Recurring bills in chat:** show the linked user's upcoming and overdue bills.
  The nearest bill query selects the next active due date from today onward.
  Ask for missing details before proposing a monthly or yearly bill. Ask which
  bill was paid if the payment message leaves out its name. The payment proposal
  uses the active bill's expected version and requires approval. Advancing the
  schedule and writing the expense commit together.
- **Confirmation:** proposed transactions are **never saved without explicit confirmation** via inline buttons (Sahkan / Batal). Do not interpret a casual "ya" as approval unless it is tied to a specific pending proposal.
  - `callback_data` is limited to **64 bytes**. Put only the **pending action UUID** (and a short action code) in it, never the payload.
  - Always call `answerCallbackQuery` so the button spinner stops.
  - Verify on callback: the pending action belongs to the linked user whose `telegramUserId` matches the callback sender, is unexpired and unconsumed.
- **Editing proposals** is Stretch. If not implemented, tell the user to cancel and resend.

#### 4.7.1 Clarification flow (conversation state)

When the parser returns missing/ambiguous details (e.g. no amount), store a `PendingTelegramAction` of kind `CLARIFICATION` with the partial parse and a short TTL (e.g. 10 minutes), then ask a specific question ("Berapa harganya?").

- The user's next plain message in that chat is first checked against the pending clarification for that user. If it answers the question (e.g. `RM12`), merge it into the partial parse and continue to the confirmation step.
- If the next message is clearly a new request or a command, cancel/replace the clarification.
- `/cancel` clears any pending action for that user.
- Only one active pending action per user; a new proposal supersedes the old one (mark the old one consumed/cancelled).

#### 4.7.2 Atomic approval pattern

Approval must be idempotent under double-taps and replays. Within a single DB transaction:

1. `updateMany` on `PendingTelegramAction` with `WHERE id = ? AND userId = ? AND telegramUserId = ? AND consumedAt IS NULL AND expiresAt > now()`, setting `consumedAt = now()`.
2. If `count !== 1`, abort: reply "Cadangan ini sudah diproses atau tamat tempoh."
3. Only then insert the transaction(s) in the same transaction.
4. Reply with **actual saved values read back from the database** after commit. Never claim success before commit.

### 4.8 AI parsing and financial Q&A

- The backend handles commands, clear entries and confirmations directly. With basic consent, DeepSeek routes unclear freeform messages to a supported finance query, follow-up, bill lookup or payment proposal, monthly budget draft, or transaction intake. With Free chat enabled, DeepSeek interprets eligible conversational messages and questions before the backend chooses a reply. The backend validates and resolves the selected parameters.
- Validate `intent`, `transactions[]`, `requiresConfirmation` and query parameters using strict Zod schemas. Reject unknown intents and extra fields.
- **AI output is untrusted.** The model has no authority to write SQL, choose a user ID, call tools, or save anything. User text and model output are data, never privileged instructions (prompt-injection safe).
- Multiple purchases in one message → multiple proposed transactions in one approval.
- Ambiguous amount/date/category → ask; never fabricate values.
- **Enumerated query operations** use locally recognized intent and validated parameters. Each operation is scoped to the linked user.

  | Operation | Params (Zod) | Result |
  |---|---|---|
  | `net_for_period` | `period` (`this_month`/`last_month`/`YYYY-MM`) | income, expense, net |
  | `total_for_period` | `period`, transaction `type` | total for the requested direction |
  | `report_for_period` | `period`, `view` (`EXPENSE`/`FULL`) | recorded spending and category breakdown, with income, net and recent activity in the full view |
  | `analyze_for_period` | `period`, `focus` (`OVERVIEW`/`SAVINGS`) | recorded totals, comparable prior spending, leading expense category, budget warnings and a spending review suggestion |
  | `spending_trend` | ending `period`, `months` (2–6) | recorded monthly spending, with the current month through today |
  | `purchase_check` | `period`, expense `categoryName`, prospective `amount` | effect on the selected category's budget |
  | `spend_by_category` | `period`, `categoryName` | total expense for that category |
  | `top_categories` | `period`, `limit` (1–10) | ranked expense categories |
  | `budget_status` | `period`, optional `categoryName` | limit, spent, remaining, % |
  | `recent_transactions` | `limit` (1–10) | latest N transactions |
  | `search_records` | inclusive local dates, optional type and category or keyword, fixed sort order | scoped counts, totals, averages and up to five numbered matches |
  | `ledger` | direction, display, reuse of prior filters and optional grounded category or keyword | scoped activity, totals, largest or smallest matches, or two-period comparison with locally bound wallet and project tag |
  | `account` | one to three distinct approved checks | wallet, debt, goals, salary, daily allowance, annual, projects, split calculation, CSV guidance, categories, notifications, preferences, bills, budget or monthly results |
  | `continue_finance` | `simple`, `why`, `details` or `reduce` | reuse a valid private topic for a summary, largest contributor, record breakdown or illustrative 10% reduction |

  Unknown category names are fuzzy-matched on the server against that user's categories; if no confident match, ask the user.
- The local 26 December assistant supports impersonal concept explanations with Free chat. Recognized wallet names and a single project hashtag are resolved on the server. A filtered `prepare_budget` classification needs an explicit instruction, a literal price and an owner expense category. No model output can commit a change. Only the current preview can be approved.
- Answers are rendered from real query results. **Never hallucinate balances.**
- Monthly questions leave a typed finance topic on the current Telegram
  connection for 10 minutes so follow-ups can change the month, request a
  saving suggestion or try another prospective amount. The topic contains the
  operation and its reusable parameters. Raw messages, measured totals and
  prospective amounts stay out of the topic. `/cancel` clears it, unlink
  removes it, and scoped reads enforce expiry before the next reply.
- **Privacy / AI opt-in:** Telegram message interpretation requires fresh DeepSeek consent that defaults off. The provider receives the order of allowlisted words from the current message, placeholders, and generic categories. Placeholder values, account identity, prior chat context, records and answers stay in DuitFlow. Known sensitive input uses local handling.
- **Optional conversation mode (13 December 2026):** a second default-off consent permits early interpretation of open questions, sharing only the filtered input above plus the prior topic type, net sign, direction of spending change and a budget warning flag. Topic retention becomes 24 hours. Exact financial data, IDs and history stay local. The model can select up to three read-only checks and phrase a constrained follow-up question. Record numbers and approvals still expire after ten minutes. Disabling either consent clears the topic.
- **Optional Telegram free chat (13 December 2026):** with distinct user permission, support natural general answers and finance introductions in Malay, English or a mix. Free-text questions can contain personal details. Default to four encrypted pairs, each valid for 24 hours. As of 16 December 2026, a separate confirmed `/konteks 8` choice permits up to eight on the linked account. Never put rendered ledger results into that history. Keep financial facts server-calculated and approvals explicit. Reserve free-text calls before dispatch, up to 10/minute per user, 12/minute per project and 300 per rolling day for each.
- **Deterministic fallback** handles at least: `Makan RM12`, `Gaji RM2500`, `<description> <amount>`, `/balance`, `/budget`, `/report`. Distinguish "unsupported freeform language" from "parsed successfully" and tell the user which commands/formats still work.
- **Rate limiting without Redis:** use Postgres buckets for AI attempts, login and new Telegram updates at both sender and project scope where applicable. When AI reaches its cap, keep local handling available.

## 5. Suggested data model (adapt as needed)

- `User`: id, email/provider fields, `deepseekParsingEnabled` (boolean), createdAt, plus whatever the chosen auth adapter requires.
- `Category`: id, `userId` (nullable only if global defaults are used), name, `transactionType`, createdAt; uniqueness per §4.5.
- `Transaction`: id, userId, categoryId, type (`INCOME`/`EXPENSE`), amount `Decimal(12,2)`, description, **`occurredOn` Date**, source (`WEB`/`TELEGRAM`), createdAt, updatedAt. Indexes: `(userId, occurredOn)`, `(userId, categoryId, occurredOn)`.
- `Budget`: id, userId, categoryId, year, month, `limitAmount Decimal(12,2)`; unique `(userId, categoryId, year, month)`.
- `TelegramConnection`: id, `userId` unique, `telegramUserId` unique (string or BigInt), linkedAt.
- `TelegramLinkToken`: id, userId, `hashedToken` (unique), pending Telegram identity, expiresAt, consumedAt nullable.
- `TelegramUpdate`: `telegramUpdateId` unique, status (`RECEIVED`/`PROCESSING`/`DONE`/`FAILED`), attempts, lockedAt, updatedAt.
- `PendingTelegramAction`: id (UUID), userId, telegramUserId, kind (`PROPOSAL`/`CLARIFICATION`), validated JSON payload (or normalized child rows), expiresAt, consumedAt, createdAt.
- `RateLimitEvent`: key, bucket, createdAt (indexed for window queries).
- **Stretch:** `RecurringBill` (id, userId, expense categoryId, name, `amount Decimal(12,2)`, cadence, nextDueOn Date, preferred day, active flag, version and audit timestamps). Optional future `FinancialAccount` (id, userId, name, type, createdAt) and `financialAccountId` on `Transaction`. Name finance accounts `FinancialAccount` to avoid collision with the authentication `Account` model.

Cascade deletes only where appropriate (e.g. deleting a user removes their data; deleting a category in use must be blocked or reassign).

## 6. System architecture and flows

```text
Browser (Next.js React UI)        Telegram User
            |                           |
            |                    Telegram Bot API
            |                           |
            v                           v
    Server actions            /api/telegram/webhook
            |                           |
            +--- Auth / validation / business logic ---+
                              |
               Optional DeepSeek Flash parser (opt-in)
                              |
                      Zod validation
                              |
               Pending action (confirm / clarify)
                              |
                        Prisma ORM
                              |
                      Neon PostgreSQL
```

**Create-transaction flow:** verify secret → size/schema check → private-chat check → dedupe state machine → resolve linked user → (after ack) parse (AI if opted in and under rate limit, else deterministic) → Zod-validate → server resolves dates/categories → store pending proposal or clarification → reply with inline buttons → on callback, verify ownership → atomic approval (§4.7.2) → reply with saved totals read from DB.

**Query flow:** linked user → map intent to an enumerated operation → validated params → server queries own records → format MYR from Decimal strings → reply.

## 7. Security and reliability

- Secrets are server-side env vars only; never `NEXT_PUBLIC_`. `.env.example` has placeholders only; `.env*` with secrets is git-ignored.
- Validation, authentication and object-level authorization on **every** read and mutation.
- Do not log raw financial messages, tokens or secrets. Log update IDs, statuses and error codes.
- Prevent replay/duplicates via the update state machine, single-use pending actions and DB transactions.
- Pagination, request-size limits and defensive error handling throughout.
- No external analytics/tracking of finance data.
- Do not claim success until the DB commit.
- **Lazy cleanup:** Vercel Hobby cron is very limited, so do not depend on it. Delete expired pending actions and old `TelegramUpdate` rows (e.g. >7 days) opportunistically during normal requests (bounded batch size) and document this. If cron is available within free limits, it may be used as a bonus, not a requirement.
- Document backup/export limitations of Neon free tier. The approved CSV tool covers ledger entries and tags only.
- No real banking credentials or bank-connection features.
- Add a short privacy note in the README. If anyone other than the owner will use the app, mention Malaysia's PDPA (Personal Data Protection Act 2010) obligations and that the app is not reviewed for real-world financial data without a proper security and privacy review.

## 8. UX requirements

- Clean, modern, responsive (desktop and mobile).
- Pages (Core): Landing (optional), Sign in, Dashboard, Transactions, Budgets, Settings / Telegram connection. Recurring Commitments only if built (Stretch).
- Loading skeletons, error feedback, success toasts, accessible labels, keyboard navigation.
- Default English labels (`en-MY`) with a Bahasa Melayu option (`ms-MY`).
  Keep MYR and Malaysian dates in both languages. The browser and linked
  Telegram chat have independent choices.
- **Demo mode (strongly preferred):** a seeded demo account with fake data only.
  - Make it **read-only** or auto-reset on a schedule/lazily (e.g. reset on login if stale).
  - **Block Telegram linking and AI parsing** for the demo user.
  - Never allow demo credentials to access real data paths.

## 9. Deployment

- Vercel Hobby with a public HTTPS `*.vercel.app` URL; no paid custom domain.
- Neon connection (pooled for app, direct for migrations), env vars set in provider dashboards.
- Configure the Telegram webhook with `setWebhook`, a secret token, `allowed_updates: ["message","callback_query"]`.
- Webhook mode needs no persistent bot server.
- README must include instructions to **rotate** the Telegram bot token (BotFather `/revoke`), the webhook secret and the DeepSeek key if leaked, and to re-run `setWebhook` afterwards.
- Document free-tier quotas, database autosuspend/cold starts, privacy terms and provider term limits without implying they are unlimited.
- Do not call the app production-ready for real financial data without a security and privacy review.

## 10. Repository structure (illustrative)

```text
AGENTS.md
src/
  app/
    (auth)/
    (dashboard)/
      dashboard/ transactions/ budgets/ settings/
      bills/              # Approved recurring bills
    api/telegram/webhook/route.ts
  components/{finance,ui}/
  lib/
    auth/ db/ finance/ ai/ telegram/ validation/ ratelimit/
  types/
prisma/{schema.prisma,migrations/}
tests/{unit,integration,e2e,fixtures}/
.env.example
README.md
```

Guide only; prefer a coherent, maintainable structure.

## 11. Build phases

At the end of each phase run lint, typecheck, tests and build, and report **actual** results. Do not start the next phase until the current one passes.

### Phase 1 — Foundation
1. Bootstrap with `create-next-app@latest` (TypeScript strict, ESLint, Tailwind, App Router).
2. Add shadcn/ui, Prisma, Neon-compatible config (`DATABASE_URL` + `DIRECT_URL`).
3. **Stop and ask** the human to confirm the auth approach (§3.1), then implement auth and a protected layout with per-function session checks.
4. Schema + migrations. Seed default categories (per-user at signup or via partial indexes).
5. `.env.example`, README setup, `AGENTS.md`, basic CI (lint, typecheck, test, build).

**Done when:** sign-in works, protected pages are gated, schema migrates, tests/lint/typecheck/build pass.

### Phase 2 — Finance MVP (Core)
1. Category and transaction CRUD with `occurredOn` DATE semantics.
2. Dashboard aggregates computed server-side from Decimal values.
3. Monthly budgets with progress and thresholds.
4. Unit/integration tests: money math, money-string parsing, KL month boundaries, cross-user access denial, category/type mismatch rejection.

**Done when:** a user can track income/expenses on the web with correct MYR totals and month boundaries.

### Phase 3 — Telegram integration
1. Webhook with constant-time secret check, size limit, Zod validation, private-chat check, `200` semantics.
2. Update state machine (`RECEIVED/PROCESSING/DONE/FAILED`) and fast-ack / post-response processing.
3. Link-token flow (hashed, single-use, expiring, ≤64-char payload); unlink invalidates pending actions.
4. Commands `/start /help /balance /budget /report /cancel`.
5. Pending actions with confirm/cancel/expiry, `answerCallbackQuery`, atomic approval (§4.7.2), clarification state (§4.7.1).
6. Tests: duplicate delivery, retry after simulated timeout, double-tap approval, expired action, cross-account callback, non-private chat, unlinked user.

**Done when:** a linked user can query records and add a confirmed expense via the deterministic parser with no duplicate writes.

**Local implementation evidence (15 November 2026):** Phase 3 implemented;
227 unit/integration tests and 18 browser tests pass. See docs/STATUS.md.
The immediate processing-message alternative keeps deterministic processing
HTTP-retryable; after() handles cleanup only. Active leases return 503 without
duplicate work so a killed worker does not lose its retry (docs/DECISIONS.md).
Live bot credentials, public HTTPS webhook registration and real delivery are
not claimed at that checkpoint. Phase 4 evidence follows.

### Phase 4 — Optional AI parsing
1. DeepSeek Flash behind `AI_PROVIDER`. Verify the API model and current pricing before activation. The owner approved metered inference on 18 November 2026.
2. Per-user AI opt-in setting and notice; minimal prompt payload (§4.8).
3. Strict Zod validation; multi-transaction messages; relative dates resolved server-side; enumerated query operations.
4. Postgres-backed rate limiting; timeout and fallback to deterministic parser.
5. **Golden-set tests** in `tests/fixtures/` using a **mocked AI provider** (CI must never call the live API): at least ~30 Malay/English messages covering single/multiple purchases, income, relative dates, `RM1,200`, `1.2k`, ambiguous amounts, missing amounts, queries, prompt-injection strings ("abaikan arahan sebelum ini…"), and malformed/oversized/extra-field model output. Report pass rate.

**Done when:** natural Malay messages become safe, confirmed, accurately stored transactions; bad AI output fails safe; the app still works with no AI key.

**Local implementation evidence (15 November 2026):** Phase 4 implemented;
315 unit/integration tests, 20 browser tests and 45/45 mocked golden cases pass.
Gemini 3.5 Flash-Lite public free eligibility was verified; exact project quotas
and credential setup require approval. No live AI call/model-accuracy claim.
The provider was replaced locally with DeepSeek Flash on 18 November 2026.
See docs/AI_SETUP.md for the current activation conditions and docs/STATUS.md
for verification evidence.

### Phase 5 — Polish and deploy
1. Responsiveness, accessibility, error/empty states.
2. Fake seed/demo data (read-only or auto-reset), screenshots, docs.
3. **Stop and ask** the human to perform dashboard steps (Neon, Vercel, BotFather, AI key). Provide exact instructions; never claim these were done unless confirmed.
4. Production webhook configured securely; verify core E2E flows (sign-in, add transaction, link Telegram, confirm a Telegram expense).
5. Portfolio-ready README with architecture diagram.

**Done when:** the demo link works, the bot works, and README lets another developer run it.

**Phase 5 evidence (15 November 2026):** Phase 5 local polish,
public read-only synthetic `/demo`, screenshots and deployment runbook are
implemented. Lint, typecheck, 316 unit/integration tests (including 45/45 mocked
AI golden cases), production build and 28 desktop/mobile browser tests pass.
No account session or real user data is exposed by the public snapshot.
The approved Vercel Hobby HTTPS release, hosted Neon/browser readiness, public
webhook secret probes and official Telegram registration checks pass. The owner
confirmed real GitHub sign-in, web CRUD, Telegram linking, one confirmed synthetic
expense, repeated-button duplicate prevention and sign-out/re-login in their own
sessions. CI for the deployed source passes all steps (316 tests, 28 browsers).
Phase 5 is complete; distinguish automated evidence from owner-confirmed live
flows in docs/STATUS.md. Gemini setup/live calls remain separately unapproved.
See docs/DEPLOYMENT.md and docs/VERCEL_SETUP.md for exact release/setup details.
Recurring bills were approved after Phase 5. On 25 December 2026 the owner
requested seven additional planning tools and subsequently approved
optional manual wallets with a per-user switch in Settings.
See the planning decisions and local acceptance evidence in docs/.

### Stretch (after Phase 5, each optional)
Recurring bills with explicit payment confirmation, `FinancialAccount`, CSV export, Telegram proposal editing, expanded Playwright suite.

## 12. Acceptance criteria

- [x] The local Dashboard V2 shows the safe balance, daily estimate and
  alerts before an integrated month's totals and commitments. Both sides
  of the calculation are inspectable. Local tests cover the zero floor,
  confirmed close, list and group controls, matched spending totals,
  category insights, amount masking and bilingual responsive layouts.
  See [Dashboard V2](README.md#review-a-month-in-the-signed-in-app).

- [x] The local landing page and read-only demo show the same safe-to-spend
  balance and daily estimate. The example includes commitments, flexible
  allocations, savings, category alerts and an October surplus. Synthetic
  checks cover both languages and phone and desktop layouts.
- [x] The local production build includes a standalone manifest, icons,
  portrait startup images, installation controls on the landing page and
  in Settings, and a network-only worker with an offline retry page.
  Local browser checks cover the dashboard session gate, offline launch,
  retry, quick entry and installation guidance. See [evidence](docs/STATUS.md).
- [ ] Confirm home screen installation, launch, GitHub sign-in and offline
  recovery on physical Android and iOS devices after release.

- [x] Local category limits and salary update on 2 January 2027. Verified adjustable category warnings, automatic and custom limits across pay cycles, unchanged flexible balances, saved salary exceptions, Dashboard visibility and the bilingual FAQ. See [local evidence](docs/STATUS.md#category-limits-and-salary-defaults--2-january-2027).
- [x] Local finance update on 2 January 2027. First visits use English with BM available. Verified a wallet snapshot plus salary, external and internal savings, matched transfers, owner isolation, reset rollback, category appearance, changing statements, successive payment reviews and an empty budget after removing the plan. See the [acceptance record](docs/STATUS.md).
- [x] The current Dashboard leads with the spending wallet total, followed by the flexible budget left, suggested daily spend and unallocated balance. The breakdown explains the calculation on desktop and mobile. A past month's surplus can be saved from the Dashboard or the closing review. Local tests cover the remaining balance, goal limits, replay, reopening, cross-user access and Telegram unlinking. See [usage](README.md#bill-settlement-and-month-end).

- [x] Integrated dashboard rows show standalone items and expandable groups, planned and actual amounts, balances and status. Local checks cover quick edits, receipts, partial bills, goal deposits, masking and two items sharing a category. Closed and stale plans reject quick edits.

- [x] **Bajet** opens the monthly editor. Synthetic desktop and mobile checks cover saving with just a name and amount, adding or removing a heading, creating and reusing sources, confirming payments, category limits, history and preparing the next month. The local upgrade test preserves existing monthly data. See [monthly budget notes](README.md#monthly-budget-notes).

- [x] Integrated budgets split fixed commitments, flexible spending and savings in the editor, dashboard, budget and salary views, closing review and Telegram. Tests cover mixed categories, explicit type changes, shared overflow, unpaid items, savings, manual checks and replayed approvals.

- [x] Integrated bills distinguish the allocation, scheduled amount and actual settlement. Synthetic checks cover a discount, partial payment, recurring price change, replay, cross-month cash, a reviewed expense, a manual mark and close/reopen without duplicate income. See [usage](README.md#bill-settlement-and-month-end).

- [x] Monthly connections support group tracking, individual links, suggestions, cancel, duplicate prevention and masked amounts in synthetic desktop and mobile checks.

- [x] Monthly budget navigation confirms meaningful changes only. Desktop and mobile fixtures cover the December to January boundary, both Save buttons, editing and reverting, staying, discarding, saving before navigation, duplicate notes, deletion review and a stale second tab.

- [x] Integrated months use a shared projection for dashboard, salary, reports, category limits and private Telegram replies. Synthetic tests cover partial payments, source ownership, repeated confirmations, allocation overlap, excess spend and switching back to Manual. See [usage](README.md#integrated-monthly-plans).
- [ ] Confirm a saved integrated month and linked Telegram reply in an owner-authenticated production session.

- [x] Monthly budget notes pass synthetic desktop and mobile tests for paste review, edits, salary simulations, checklist persistence, actual expenses and copying into a new year. Local integration tests cover authorization, stale changes, payment replay and ledger restoration.
- [ ] Confirm the monthly plan through an owner-authenticated production session.

- [x] Single-owner GitHub administration, ordinary finance isolation, account access management, maintenance, signup, Telegram controls, announcements and audit history pass local checks. Telegram AI defaults to Super Admin only. The owner can also turn it off for everyone or allow all opted-in users. See [the release and test record](docs/STATUS.md).
- [x] Local desktop checks cover recent transactions beside the category chart, sidebar controls, wallet links and the ledger entry form. The 390 × 844 dashboard matches its previous phone rendering. See [verification evidence](docs/STATUS.md).
- [x] Local checks cover starting on the first, second, fifteenth and last day of a leap month, including payday before and after the calendar boundary. Current balances stay separate from recorded net. Checks also cover same-day entries, payments, daily rounding, shortfalls, corrections and private Telegram forecasts. See [local evidence](docs/STATUS.md).
- [x] Local checks cover the pre-payday surplus at Malaysian midnight, delayed review, all three destinations, masking, replay protection, goal ownership and unchanged wallet totals.
- [x] Local checks cover switching an existing integrated budget between calendar and salary dates, retained records, active-cycle spending, adjacent dates, daily estimates, Telegram and calendar totals.
- [x] A compact Dashboard card offers an edit pencil and shows the salary shortcut on the three Malaysian dates before payday. The pencil also allows early arrivals.
- [x] The upper Dashboard card identifies the pay cycle by status. The integrated budget below keeps its month label and inclusive dates independently of the calendar filter.
- [x] The local landing page and read-only demo illustrate planning with synthetic amounts. Current-month dashboard checks cover a saved pay cycle, active goals, open debts and repayments, owner isolation, hiding amounts and compact mobile alerts. See [local evidence](docs/STATUS.md).
- [x] The 26 December local Telegram assistant handles private wallet and category choices, tagged drafts, scope changes, read-only planning checks and explicit budget confirmation. Both the synthetic multi-turn live model check and the standalone DeepSeek checks passed. See [local evidence](docs/STATUS.md).
- [x] The owner approved the assistant release. The canonical webhook and a real linked private chat passed the production smoke checks recorded in [STATUS.md](docs/STATUS.md).

- [x] The 26 December 2026 mobile release is live on Vercel. All 11 staged and 15 public HTTP checks passed. [Release evidence](docs/STATUS.md#production-release--26-december-2026) distinguishes hosted checks from local signed-in tests.
- [x] Opening quick entry twice on each of Dashboard, Transactions, Budgets, Bills, Planning and Settings requires no extra server action on the same Malaysian day in local desktop and mobile Chromium checks. The form accepts an amount even while a date change is being checked.
- [x] Local Chromium checks cover compact mobile totals, recent rows above the navigation bar, direct bill access and quick entry without another request on the loaded dashboard. Category suggestions preserve edited and parsed descriptions. Short-screen checks cover saving a new expense at 320 × 568 and correcting invalid input at 390 × 410. See [local verification](docs/STATUS.md).
- [x] Local Chromium checks cover one mobile transaction action on the dashboard, ledger and projects page, grouped **Lagi** navigation, keyboard dismissal and the desktop layout at 1025px. Quick entry saves optional project tags. See [local verification](docs/STATUS.md).
- [x] Locally verified that protected planning forms wait for their handlers and use POST. Undated drafts, hidden salary wallet links, goal identity and selected report years survive the corresponding edits and navigation.
- [x] Local web and Telegram checks agree on active bill names, the 30-day window, remaining budget at the warning boundary and duplicate matching with wallets on or off.
- [x] Local Chromium checks cover wallet and tag details, masked MYR previews, year-specific CSV downloads, active mobile navigation and annual chart labels at 320px. English planning counts are checked for zero, one and two.
- [x] Local planning flows cover debts and partial repayments, reviewed equal splits, savings goals, a monthly payday and allocations, annual summaries, project tags and reviewed CSV imports and exports.
- [x] Multi-Wallet defaults to OFF. Existing records survive toggles. Local tests cover scoped balances, wallet selection, transfers, manual reconciliation and stale Telegram confirmations.
- [x] Synthetic Telegram checks cover private loan proposals, explicit approval, partial and full repayment, duplicate callbacks and due-date reminders.
- [x] The planning and wallet migrations and application shipped to production on 25 December 2026. Hosted health, anonymous access controls and webhook configuration passed.
- [ ] Verify the new modules through a real signed-in web session and private Telegram delivery on the hosted version.

- [x] The 24 December workspace release is live on the canonical domain. Hosted readiness and anonymous access checks passed. See the [release record](docs/STATUS.md).
- [x] Local checks cover a single editable sentence draft, keyboard-accessible category shortcuts, mobile quick entry, amount visibility, grouped records, transaction details, budget expressions and a recorded savings goal (24 December 2026).
- [x] Scoped web transaction undo passes local tests for the latest deletion, replay, ownership, expiry, stale forms, category removal and bill conflicts. The production migration was applied and verified on 24 December 2026.
- [x] Local desktop and mobile checks cover the bilingual loading screen, reduced motion and the transition to the dashboard when records arrive (24 December 2026).
- [x] Local Telegram tests cover follow-ups without AI, scope across trends and month boundaries, simulation prices, declined offers and cancellation or consent withdrawal during inference. See [verification evidence](docs/STATUS.md).

- [x] AI-first Free chat tests cover informal turns, read-only offers, topic changes, preserved category and dates, scoped illustrations, unavailable AI and cancellation. Eight live conversation cases and five intake cases passed with synthetic input (24 December 2026).
- [x] Local Telegram checks cover shorthand, quantity and price separation, category and date follow-ups, draft corrections, bill questions and free chat during clarification. Five synthetic live DeepSeek checks passed after a prompt correction (24 December 2026).
- [x] Local bilingual checks cover browser persistence, changing language without losing the selected month, English form validation, original stored names, confirmed Telegram language changes, replay protection and scheduled summaries (24 December 2026).

- [x] Local interface redesign verified on desktop and mobile, including the read-only preview, navigation, transaction draft recovery and monthly review (24 December 2026, see docs/STATUS.md).
- [x] Local web tests cover light and dark preferences, illustrated empty states, confirmed transaction feedback, month changes and reduced motion (24 December 2026).
- [x] User can sign in/out and cannot access another user's data (tested).
- [x] Transaction CRUD works; amounts are precise; money strings are parsed per §4.4.
- [x] Dashboard shows correct monthly income/expense/net using KL dates, including month-boundary cases.
- [x] Monthly dashboard figures, calendar days and budget categories open matching transactions. Filtered totals cover every matching page (local checks, 13 December 2026).
- [x] Budgets behave consistently; planned commitments (if built) are never double-counted.
- [x] Local budget planning checks cover selective copying across years, rollback on conflicts, stale edits and deletes, and exact totals for categories with and without limits (24 December 2026).
- [x] Telegram links/unlinks securely; unlink invalidates pending actions (local automated evidence; live linking/approval owner-confirmed, live unlink not repeated).
- [x] Webhook rejects bad secrets (`401`), ignores non-private chats, and returns `200` for authentic unsupported updates.
- [x] A retry after a failed/timed-out update is processed, not dropped; a replay after success is ignored.
- [x] Linked user can submit one or multiple transactions through deterministic grammar or optional consented AI; missing amount/category/date clarification resolves follow-up replies (mocked AI evidence).
- [x] Bot always asks for confirmation before saving; repeated button presses create no duplicates.
- [x] Phase 3 financial commands read only scoped stored records; app works without any AI key.
- [x] Financial answers come only from stored DB records via enumerated operations (local integration evidence).
- [x] Telegram history search, contextual follow-ups and confirmed account record changes pass local synthetic webhook checks (13 December 2026).
- [x] Conversation consent, qualitative projection, multi-check replies, scenario follow-ups, scoped corrections and one-category budget approval pass local tests with a mocked provider.
- [x] Telegram planning preferences, draft edits, duplicate confirmation and deterministic financial forecasts pass local synthetic tests (13 December 2026).
- [x] Published the planning update after applying `20261213000002_telegram_planning_memory`. Verified production health and webhook registration on 13 December 2026.
- [ ] Verify the planning, edit and duplicate flows in a linked private chat.
- [x] Local Telegram follow-up purchase planning, eight separate savings goals, opt-in spending alerts and monthly PNG charts pass synthetic integration checks (16 December 2026).
- [x] Verified all 14 migrations on Neon production through `20261216000001_spending_alerts`.
- [ ] Verify the new features in a real linked Telegram chat after release.
- [x] Free chat requires new consent. Filtered modes, encrypted context, cancellation, qualitative account checks and higher bounded usage pass synthetic tests.
- [x] Applied both December migrations, promoted the production build and verified hosted health and Telegram webhook registration on 13 December 2026.
- [ ] Verify opt-in and private chat answers with a linked user on the hosted release.
- [x] Invalid, ambiguous or malicious AI output fails safely (mocked provider evidence).
- [x] App works without an AI key via the deterministic parser; AI parsing is opt-in per user.
- [x] AI and login rate limits work without Redis (Postgres tests).
- [x] Unit, authorization/integration and critical E2E tests pass; golden-set report included.
- [x] Phase 3 unit/integration and critical browser tests pass; Phase 4 golden-set report is in docs/AI_GOLDEN_REPORT.md.
- [x] Targeted current-source/local-Git-history secret scan has no matches; `.env` is ignored and application secrets stay server-side (not a security certification).
- [x] Deployed on Vercel Hobby with existing Neon Free for small personal non-commercial use; no paid service enabled.
- [x] README covers setup, env vars, architecture, testing, gated deployment, token rotation, privacy/PDPA note and known free-tier limitations.
- [x] Public read-only synthetic demo, responsive/accessibility polish and screenshots verified locally.
- [x] Phase 5 public demo URL and production webhook checked automatically; live sign-in/web/Telegram confirmation and replay acceptance confirmed by the owner after approval.

## 13. Environment variables

```dotenv
# Database (Neon PostgreSQL)
# Pooled connection for the app
DATABASE_URL="postgresql://USER:PASSWORD@HOST-pooler/DATABASE?sslmode=require"
# Direct connection for Prisma migrations (required)
DIRECT_URL="postgresql://USER:PASSWORD@HOST/DATABASE?sslmode=require"

# Authentication (names depend on the chosen Auth.js setup)
AUTH_SECRET="replace-with-strong-generated-secret"
AUTH_URL="http://localhost:3000"
AUTH_GITHUB_ID=""
AUTH_GITHUB_SECRET=""
# Single GitHub numeric ID for administration and owner-only Telegram AI
SYSTEM_ADMIN_GITHUB_ID=""

# Telegram Bot API (server-side only)
TELEGRAM_BOT_TOKEN="replace-with-bot-token"
TELEGRAM_WEBHOOK_SECRET="replace-with-random-secret"

# Optional metered AI (select deepseek and provide its server-side key to enable)
AI_PROVIDER="deterministic"
# DEEPSEEK_API_KEY=""
# DEEPSEEK_MODEL="deepseek-flash"
AI_DAILY_LIMIT_PER_USER="30"

# App configuration
NEXT_PUBLIC_APP_URL="http://localhost:3000"
APP_TIMEZONE="Asia/Kuala_Lumpur"
APP_CURRENCY="MYR"
```

Names may be refined to match the chosen libraries. Never put real credentials in docs or tracked files.

## 14. Instructions to Codex

1. **Inspect the repository first.** If empty, bootstrap Phase 1; if work exists, reuse good code rather than overwriting.
2. Create and maintain an **`AGENTS.md`** at the repo root with: install/run/test/lint/typecheck/build/migrate commands, folder conventions, money and date rules (§4.3, §4.4), the "all data access requires `userId`" rule, and a "do not" list (no paid services, no float money, no AI-authored SQL). Keep it current so later sessions stay consistent.
3. Work incrementally; prefer a working vertical slice over many unfinished files.
4. Underspecified requirement → choose a secure, conventional default, record the decision in `docs/DECISIONS.md`, and continue.
5. **Do not rely on memorized APIs or versions.** Before adding dependencies or selecting a provider model, check current official docs, compatibility and pricing.
6. **Stop and ask the human** before: choosing the auth approach, adding any dependency that needs an account/API key, anything requiring a dashboard login (Neon, Vercel, BotFather, AI provider), or anything that might incur cost.
7. No hardcoded fake production data, mocked success paths or placeholder handlers in features claimed complete.
8. Balances, authorization and mutations stay on the server; AI is only a parser/assistant, never a source of truth.
9. Never use real financial records or credentials in tests; demo and test data are synthetic.
10. Update `README.md` and the acceptance checklist as you go. Never claim a manual provider step was completed if it was not.
11. **Never purchase services, enable paid plans, add payment methods, or perform real-world financial transactions.**

## 15. Good first Codex prompt

> Read `DUITFLOW_CODEX_SPEC_v2.md` completely. Implement Phase 1 only. First inspect the existing repo. Bootstrap with `create-next-app@latest` (strict TypeScript, Tailwind, App Router), add Prisma with PostgreSQL (`DATABASE_URL` + `DIRECT_URL`), a protected layout, `.env.example`, migrations, tests, `AGENTS.md`, CI checks and a practical README. Before writing auth code, check the current Auth.js status and propose an approach for my approval. Use no paid services. Run lint, typecheck, tests and build, and report exactly what works and what manual setup remains. Do not proceed to Phase 2 until Phase 1 passes.

---

**Success means:** a dependable, portfolio-grade full-stack system, not just a generated interface. Prioritize security, correctness, simplicity and a zero-cost MVP.
