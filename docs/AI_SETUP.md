# DeepSeek Flash setup

DuitFlow uses the local parser by default. The optional adapter uses
`deepseek-flash` with JSON output and thinking disabled. DeepSeek's current
Flash model and API contract were checked on 18 November 2026.
[DeepSeek model pricing](https://api-docs.deepseek.com/quick_start/pricing/),
[Chat Completions API](https://api-docs.deepseek.com/api/create-chat-completion/)

## Activation with an API key

Open **Profil → Pentadbir sistem → AI Telegram** from the Super Admin account.
Choose a mode and confirm the change. The audit log records the new mode.

| Mode | Who can use DeepSeek in Telegram |
| --- | --- |
| OFF | Nobody, including the owner |
| Super Admin sahaja (default) | The linked owner matching the configured GitHub account |
| Semua pengguna | All eligible linked users |

These modes cover interpretation, conversation and free chat. Each still
requires the corresponding individual permission under **Tetapan**, including
for the owner. An unconfigured or invalid `SYSTEM_ADMIN_GITHUB_ID` grants
no owner access. The bot must be active, DeepSeek configured, maintenance
off and quota available. Mode changes preserve saved preferences and
local commands. Previously authorized calls may still incur charges.
`npm run start:local` deliberately disconnects both providers.

The DeepSeek API bills by token, deducting granted balance before topped-up
balance. On 18 November 2026 the owner approved metered inference on the existing
API account. The owner manages any balance top-up or payment changes.
[DeepSeek deduction rules](https://api-docs.deepseek.com/quick_start/pricing/#deduction-rules)

Place the existing API key in an ignored local `.env` file. In Vercel, use a sensitive
Production-only Vercel variable. Keep the key out of chat, tracked files,
screenshots and `NEXT_PUBLIC_` variables.

```dotenv
AI_PROVIDER="deepseek"
DEEPSEEK_API_KEY="<save in secret storage>"
DEEPSEEK_MODEL="deepseek-flash"
AI_DAILY_LIMIT_PER_USER="30"
AI_MINUTE_LIMIT_PER_USER="2"
```

Set `AI_PROVIDER=deterministic` to pause API calls. If the balance runs out,
DeepSeek returns HTTP 402 and DuitFlow uses the local parser. [DeepSeek API errors](https://api-docs.deepseek.com/quick_start/error_codes/)

The reviewed `20261119000002_deepseek_chat_consent` migration adds a flag
that defaults off for every account. Earlier opt-ins for category suggestions
remain in the legacy column. After applying the migration to the authorized
target and running `npm run setup:check`, open **Tetapan → Tafsiran mesej
Telegram oleh DeepSeek** to opt in with a signed-in account. Consent persists
independently of availability and can be withdrawn from Tetapan.

## Optional planning preferences in the local checkout

The planning update adds one optional field to the free-text payload.
An explicitly saved style is one of `ringkas`, `santai` and `formal`.
The bot discloses this when previewing the style change. The saved payday,
goal, saved amount, monthly contribution and financial priority are used in
DuitFlow only. The planning profile is separate from expiring chat history.
Use `/memori` to inspect it and confirm `Padam semua memori` to clear it.
Disconnecting Telegram deletes the profile.

## Routing in the 26 December local checkout

`src/lib/telegram/router.ts` selects the least permissive available path
for the turn and checks consent and ordering again after inference. Commands,
known drafts, callbacks and numbered replies have local handlers. The
interpreter can return one structured plan. DuitFlow rejects extra fields,
unknown tools, unbound markers and unauthorized actions. It runs the
selected reads itself and sends the result directly to Telegram. There is no
provider tool execution, second call with results or automatic retry.

The local follow-up fix handles short totals before model dispatch. A
valid prior ledger query contributes filters, never a cached amount. An
overall total uses the scoped database sums for income, expenses and net.
If the interpreter selects a monthly total with no month marker for one
explicit week, day or year, the server can bind that metric to a ledger
range. Unsupported marker references still fail validation.

Free chat now distinguishes a minute or rolling daily limit, the five-second
deadline, provider or reservation failure, and a response that could not be
validated or understood. Local handlers still take precedence. The user sees
no provider errors, raw output, or quota identifiers. No extra attempt is made.

| Plan | Server responsibility |
| --- | --- |
| `ledger` | Resolve income, expense, recorded net or activity for a date range. Preserve or replace individual filters including category or keyword, wallet and one project tag. Compute totals, details, extrema or a comparison. |
| `account` | Check up to three distinct features. Options include wallet balances and scenarios, debts by direction, web and chat goals, salary and daily plans, projects, annual reports, split estimates, CSV guidance, notifications, preferences, categories, bills, budgets and monthly totals. |
| `continue_finance`, `follow_up`, `review` | Re-read a valid topic, change a supported parameter or assemble related checks. The app supplies every number and the wording of personal financial results. |
| `answer`, `explain` | Free chat only. General conversation and impersonal definitions have separate checks. Reject account claims, action confirmations, prices and unsafe content. Definitions also exclude numbers and personal recommendations. |
| `add_transactions`, `pay_bill`, `prepare_budget` | Filtered intake only. Bind to the original message and the owner's categories and records. Budget requests need a clear instruction, one marked price and a valid month. The only possible action is a reviewable draft. |

The bot resolves enabled wallet names, unambiguous aliases and simple
misspellings locally. It replaces recognized wallet labels and the project
tag in eligible conversations. Category selection can reuse the owner's
single consistent category for the same description and direction.
DuitFlow never supplies a wallet directory, matching historical transactions
or prior amounts to the model. Free chat can still contain personal text
the user typed. Avoid sensitive details in all modes.

The account, ledger and draft structures extend existing validated JSON
fields. This revision adds no migration, package, provider permission or
environment setting.

## Free chat in the December checkout

Apply both December migrations in order before publishing this code.
`20261213000001_telegram_dialogue` adds a separate default-off permission
and expiring ciphertext on the private Telegram connection. A signed-in
owner first enables DeepSeek interpretation, then explicitly selects
**Hidupkan sembang bebas**. This includes the conversation permission below.
Neither earlier opt-in grants free-text access. Disabling either parent
permission also disables free chat. Disabling only free chat leaves the
filtered conversation mode on.

With this permission, the provider can receive the user's current free
text, including any personal details typed into it, and up to four recent
general question/answer pairs by default (eight after separate confirmation).
The latest pair is marked separately from older turns within that limit.
The message filter attempts to hide explicit
currency amounts, custom category names, recognized wallet names, project
tags, long numbers and credential patterns.
It cannot guarantee anonymity. Avoid sending private information. Personal
finance questions may include the same coarse signals described below.
DuitFlow does not send profile data, ledger rows or the financial reports
that it renders. In the local checkout, reviews can select an introduction
from a fixed list. Personal financial requests and masked amounts cannot
receive general answer text. An impersonal concept can use a separately
validated explanation. For example, an affordability check asks for
the amount or simulates the purchase using the linked owner's records.
General knowledge replies have no live web search.

With Free chat enabled, eligible greetings, conversational statements
and financial questions go to DeepSeek before a local reply is chosen.
The latest private result can contribute its topic type alone. A newer
general answer takes precedence over that result for ambiguous replies.
DeepSeek can request a shorter answer, the underlying entries, the largest
contributor, or an illustrative 10% reduction. The server reuses the saved
period and filters and computes every amount. A read-only follow-up offer
can be accepted with `yes` when no proposal is pending. A new subject
disarms the offer. The AI never sees the contents of the ledger.

After a provider call, the server rechecks the live connection, consent
and update order. It discards stale results when a cancellation or newer
result has already taken effect. Short follow-ups such as `Ringkaskan`
and `Break it down` also have local handling. A trend keeps its full
range and an analysis of the current month runs through today in
Malaysia. A ranking needs a category before the bot can explain individual
expenses. A price reply to a simulation stays local and out of topic memory.

General dialogue memory uses AES-256-GCM with a per-connection key derived
from the existing server auth secret. By default, only the last four eligible
pairs are retained. Confirming `/konteks 8` allows up to eight on this
connection, with free chat still independently required. Confirming
`/konteks 4` resets the limit and clears the encrypted conversation. A turn is excluded after 24 hours even if later turns
remain active. Expired storage is lazily removed. Rotating the secret
invalidates encrypted memories. Unlink, consent withdrawal and `/cancel`
clear the local dialogue. Telegram and provider retention are independent.

The owner authorized increased metered usage on the existing balance for
this mode on 13 December 2026. Free-text calls reserve a separate PostgreSQL
bucket with 10 calls per minute per user, 12 across the project, and 300 per
rolling 24 hours for both. The existing parser limits still apply to requests
without a free-text payload. An assistant turn uses at most one provider call
per processing attempt. No automatic top-ups or new services are involved.

## Optional conversation mode in the December checkout

Apply `20261213000000_telegram_assistant_consent` before deploying this version.
The additive migration defaults the second consent to off and requires the
base consent to remain on. After enabling message interpretation, a signed-in
owner can separately enable **Mod perbualan Telegram** in **Tetapan**. Turning
off either permission clears the topic. Disabling the base permission also
disables conversation mode.

For open-ended questions the opted-in bot can consult DeepSeek first, using
the existing projection plus four bounded signals. These are the previous topic
type, the sign of recorded net income this month, whether spending increased or
decreased against the comparable prior period, and whether a budget warning is
present. Missing comparisons are marked unknown. It sends no raw chat history,
custom category labels, unmasked amounts, query rows, IDs or account profile.

The model may select up to three distinct read-only checks and phrase a short
question offering another read. The app restricts that question to a small
vocabulary and recognizable topics. It ignores unrecognized wording. All
figures and financial statements come from the app. An affirmative text reply
only triggers the offered read when there is no pending change. The same
five-second provider deadline and shared quotas apply to both modes.

## Runtime boundaries and limits

- Local interpretation handles commands, callbacks, clear entries, named
  record searches and known clarifications first. Clear questions are also
  answered locally under the basic consent. When a message needs interpretation,
  optional DeepSeek selects a supported finance query, follow-up, bill list or
  lookup, bill payment proposal, or transaction intake. The local checkout also
  accepts a read-only `search_records` intent. A description keyword must refer
  to a NAME marker in the current message. DuitFlow resolves the date range,
  runs the scoped search, and renders the answer locally. A masked budget instruction
  can also request a preview. Category changes, transaction edits and undo,
  bill schedule changes and notification commands are handled locally.
- The provider payload preserves the order of allowlisted Malay and English
  words, including ordinary conversational words. Placeholders replace
  amounts, dates, numbers, custom category names and unrecognized text.
  The app's static generic category names accompany the message. Common
  credential, contact and bank patterns bypass AI. The phrasing can reveal the
  intent of the message. DeepSeek documents its default API disk caching.
  [DeepSeek context caching](https://api-docs.deepseek.com/guides/kv_cache/)
- Strict schemas reject unknown choices, extra fields, tool calls, partial
  responses and unbound or mistyped references. The server maps placeholders
  from the current message, resolves account scope and Malaysian dates,
  matches actual records and categories, and computes totals using Decimal.
  Search terms, date filters, sort order and numbered record references remain
  local to the linked connection. Topic filters expire after 10 minutes by
  default, or 24 hours in conversation mode. Numbered references always
  expire after 10 minutes.
  Lazy cleanup clears expired context. A bill payment or transaction becomes a
  preview. The owner-scoped approval checks the bill version and consumes the
  proposal atomically after the user taps **Sahkan**.
- For the filtered parser and conversation mode without free text, Postgres
  rate events and an advisory transaction lock enforce at most 2 calls
  per rolling minute and 30 per rolling 24 hours per user (configurable downward),
  plus 4/minute and 30/24 hours across the application project. These are local
  safety caps. Attempts reserve capacity before network
  dispatch, including failed calls. No Redis or process-local limit fallback.
- The network, body read and parsing deadline is five seconds. Bounds include a
  32 KB HTTP envelope, 20 KB model text, 4,000 input characters and 4,096 output tokens.
  One direct request per attempt, with tools and app-side caching disabled.
  Missing key, opt-out, cap, DB permission failure, timeout, upstream
  error or invalid output falls back to the deterministic parser. Unsupported
  language gets guidance rather than a fake success.
- Telegram shows a transient typing indicator for conversational calls or
  sends a processing message for the masked intake parser. It finishes bounded work
  before HTTP success within its existing 30-second route. after() only cleans
  up. It does not own the AI work; a killed worker remains retryable via 503 and
  lease expiry. Persisted proposals reuse stable update UUIDs. Retried queries
  may be answered again from stored results.
- Consent withdrawal blocks subsequent dispatch permission checks. A request
  already sent cannot be recalled. Unlink prevents a later proposal/write/query
  because every scoped DAL operation rechecks the live connection.

Use synthetic messages when verifying the deployment. The Settings notice names
the provider and explains what is sent. Review the provider's applicable
retention and processing terms before approving wider real-data use.
[DeepSeek Open Platform terms](https://cdn.deepseek.com/policies/en-US/deepseek-open-platform-terms-of-service.html)

## Verification and rotation

See the [local check results](STATUS.md). Automated checks use synthetic data,
disposable PostgreSQL and mocked AI or an explicitly disabled provider.
The manual check calls the configured Flash adapter with five synthetic
intake messages and nine conversation cases, then checks the validated
routes. Append `--intake` or `--conversation` to run one group. These are
metered requests outside CI and use no database or Telegram account.

```sh
npm exec -- tsx --conditions=react-server --env-file=.env scripts/verify-deepseek-chat.ts
```

For a multi-turn check with the actual model, run `npm run verify:assistant`
manually with the existing ignored local DeepSeek configuration. This separate
Vitest configuration refuses CI. It routes 13 synthetic turns through the
Telegram processor with a disposable migrated PGlite database and stubbed
Telegram transport. It checks outgoing payloads for private fixture values,
verifies answers against seeded records, and checks that no financial write
occurred. Inference is metered. This manual test uses its own empty quota
tables, so its charges are outside the production database's usage counts.
It requires no deployed app, real Telegram recipient or Neon connection.

Use only synthetic messages for a live smoke check
(e.g. `Paid RM8 for breakfast then paid RM40 for petrol`). Review all proposed values, cancel or
explicitly confirm once, then verify no duplicate on re-tap. Check opt-out and
no-key fallback too. Do not use real financial records for this check.

For a leaked key, disable AI, revoke the key with DeepSeek, and update approved
secret storage with an approved replacement before restarting or redeploying.
