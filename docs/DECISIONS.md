# Decisions

## 2027-01-02 — Linked category limits, pay defaults and Dashboard settings

The owner approved local work only. A monthly limit belongs to the plan
label, owner and expense category. A null amount follows the combined
allocation. A custom amount uses the same allocation of actual spending,
including the original payday boundaries. Neither changes available cash.
The plan revision protects edits from stale web forms and Telegram approvals.
Independent calendar limits keep their existing precedence. Category reminder
percentages only apply to scheduled messages after the user opts in.

Regular income and payday supply suggestions for new integrated drafts.
The editor retains calendar mode, manual edits and review for affected
neighbours. Preserve legacy salary values when changing the source template.
Opening a salary tab from a specific month retains that budget label.

List visibility is independent of warning preferences. Expand lists by
default, keep existing warning settings and enable all warnings on new
or reset accounts. Keep account controls in a separate final card.
The public FAQ covers the product, demo, bank access, pay periods, daily
estimates, optional integrations, privacy and data management in both languages.

## 2027-01-02 — Personal finance workflows

- Owner approved local implementation of the [finance review](FINANCE_UX_REVIEW.md).
  Use an additive migration. Preserve the signup trigger and existing wallet
  links. New budgets use salary templates only when applied. Preserve legacy
  implicit salary use on previously integrated plans.
- Keep balance snapshots, recorded income and budget allocations distinct.
  A wallet snapshot covers earlier dates. Same-day inclusion is explicit.
  Keep contributions outside expense totals. Store reversals against a
  contribution ID and preserve previously linked wallet transfers.
- Put the spending wallet total first on the current Dashboard. Show
  the unused flexible allocation, one funded daily suggestion and unallocated
  balance separately. The one-off balance until payday takes priority for
  the daily suggestion. Keep current wallet totals out of historical reports.
- Key statement prices by owner, bill and scheduled date. Keep scheduled
  dates separate from cash dates. Do not replace a future estimate with
  this month's payment. Use funded everyday cash for the daily estimate.
- New web visitors and Telegram links start in English. Keep existing
  language choices and stored text. Dashboard warnings default to limits
  reached. Users can hide them or include threshold warnings.
- Reset and deletion operate on the signed-in owner in a serializable
  transaction. Review counts, session freshness, user access and system
  settings again before acting. Retain system controls and global update
  deduplication. Prevent deletion of the only administrator while sign-up
  is closed or maintenance is active. Neither operation affects GitHub.

## 2026-12-30 — Per-budget pay cycles

The owner requested a choice of calendar month or variable paydays for
each integrated budget, including January's existing plan. After local
testing the owner approved production checks, both additive migrations,
the GitHub push and deployment. Keep the calendar month as a stable lookup key. Two nullable
DATE columns store a custom period. It must include at least one day of
the labelled month. The next payday is exclusive, so 4 January to 4 February
covers 4 January through 3 February, including both days.

Keep the original groups, items, receipt IDs and source links on date-only
edits. Resolve the active budget using the Malaysian date, including when
it belongs to the previous month's plan. Keep ledger reports, wallet history
and separate category limits on the calendar. Allocate linked bills by due
date and calculate cash flow by actual payment date. Keep pre-payday income
out of the overlap deduction when it falls outside the selected period.
Group new regular goal contributions by owner, day and goal in `SavingDay`.
Historical `MonthlySaving` rows have no day, so they retain the original label.

Serialize period changes under the owner's row lock. Check the prior and
next integrated plans in month order. An overlap or a moved shared payday
requires explicit review of the affected plan revisions. Changing a linked
initial payday also requires review. Update all affected dates atomically.
Reject stale, invalid and closed-period changes. The arrival shortcut only
proposes a date. Recording salary and distributing surplus remain separate
user decisions.

The compact Dashboard shows an accessible edit pencil on open cycles.
Offer the salary arrival shortcut only during the three local dates before
the first or next payday. Outside that window the owner can still review
early payment through the pencil. The editor never books income on arrival.

## 2026-12-30 — Pre-payday surplus

The owner requested a persistent Dashboard card with three destinations
on the selected payday. The local date in Malaysia controls eligibility,
independently of when the user records salary. Reuse the one-off balance
cutoff through the day before payday. Deduct the explicit reserve, unpaid
bills due before payday and late payments against those same bills. A zero
or negative amount offers no allocation. The current Dashboard continues
to show a pending positive amount across months. Protect the starting
balance from replacement while it has a pending decision.

The owner confirms one destination for the full reviewed amount. Recalculate
under the user lock in a serializable transaction. A unique decision per
owner and source revision survives a replacement balance. A budget decision
checks the open integrated plan covering payday and advances its
revision. The projection includes this carry while accounting for any
income already included in the window and in the selected budget period.
A goal decision verifies ownership, capacity and version. It records
extra savings separately from monthly targets and clears the goal reference
on Telegram unlink. Keeping the money in the wallet only resolves the card.
All three leave transactions, bank accounts and wallet movements untouched.

## 2026-12-29 — Dashboard V2

Keep the existing theme and show the integrated spending estimate above
alerts and monthly totals. Reuse the monthly projection for both sides of
the balance explanation. Display the cash available after reservations
before applying the zero floor. Exclude the previous month's earmarked
savings from this month's deductions. Keep the confirmed closing figure
for a closed month and the existing payday estimate when active.

Fold lists longer than five visible rows by default. The list switch and
individual group controls operate independently. Keep the surplus action
and monthly report accessible while the list is folded.

Use the same scoped expense maps for the total and category comparisons.
Include all categories in the total. Require records in both windows and
preserve the matched local dates for the current month. The top category
link covers the full selected month. These summaries use local arithmetic
without an external service, schema change or additional database query.

## 2026-12-29 — Public monthly plan and installable web app

Use the same monthly projection and daily rounding for the November public
sample as for the integrated dashboard. Only the invented snapshot supplies
the inputs. The demo uses native disclosures for item groups, a separate
October close example and an explanation of category alerts. Keep the
existing artwork, colour tokens, bilingual text and read-only boundary.

Launch the installed app at `/dashboard` through the existing session checks.
Reuse the brand mark for standard, maskable and Apple icons and portrait
launch screens. Capture the optional browser install prompt at the root
so it survives client navigation. Only show it after a user action.
Offer manual instructions in other browsers and hide the invitation
in standalone windows.

Serve a self-contained bilingual retry page from the worker on failed
same-origin document GETs. Pass HTTP statuses and redirects through unchanged.
Skip API routes, framework requests, writes and cross-origin traffic.
The worker keeps no response cache or queue. Never replay a transaction
on reconnect. The owner approved publishing through the connected
`main` branch. The release uses the existing schema and provider settings.

## 2026-12-29 — Dashboard balances and saving a monthly surplus

Lead the integrated Dashboard with safe spending. Use the same balance
for its daily estimate and keep the projection as a secondary figure.
Show the reviewed balance for a closed month. On narrow screens the
three allocation types share a compact table above the items. The full
breakdown stays available through an expandable control.

Only a past integrated month can contribute surplus. The server checks
the live session, plan revision, reviewed available amount, goal owner,
version and remaining capacity in the same serializable transaction as
the goal credit and close. The reviewed revision identifies one contribution
per user and month. Reopening releases only the closing decision. Count
surplus separately from ordinary deposits to preserve regular savings
reservations even when both use the same goal. Removing the Telegram
profile clears its goal references while retaining the web close amounts.
The existing option to earmark next month's savings remains a planning
decision. No bank, wallet or ledger transfer occurs.

## 2026-12-29 — Shared categories on monthly items

Multiple budget items can use the same expense category. Count its spending
once by allocating it in editor order after matching receipts and separately
linked sources. The last eligible item takes any excess. Derive a single
category limit from the combined allocations. Individual bills, debts and
goals still have one link per month, backed by a partial unique index.

## 2026-12-29 — Integrated dashboard items

Show standalone rows immediately. Keep groups collapsed until opened and
calculate their figures from the same monthly projection as the editor.
The balance column is planned minus actual. A bill can still be due when
its scheduled price differs from the plan. Show payment status separately.
Category allocations follow the editor order, so only source payments and
linked receipts identify individual payments. Quick edits change the item
name and amount under the open plan's revision. Use the existing confirmation
flows for payments and deposits. Keep the revision and transaction links in
the dashboard response, separate from financial totals.

## 2026-12-29 — Monthly items in the main budget editor

The owner approved the budget-first flow and retained the existing theme,
components and visual style. Use `/budgets` for the monthly editor,
`/budgets/limits` for expense category caps and `/budgets/history` for
saved months. Preserve the selected month on older planning links. New
months open in Integrated mode. Keep the stored flag and the source mode
of a reviewed previous-month copy. Manual remains private.

An item belongs directly to the same owner's calendar plan. Its optional
group still requires the same owner and period. Backfill the savings flag
from each existing heading. The editor represents standalone rows together
for ordering, stores a null group reference and never invents a heading.
Keep identity, paid marks and receipts when regrouping. Removing a heading
ends its shared category tracking after review and preserves individual
links. Use item savings flags in the common projection and show standalone
items by name in web and private Telegram reports.

Only explicit choices stage new expense categories, recurring bills or web
goals. Validate the month and all sources under the owner lock after claiming
the plan revision. Save them in the same transaction as the plan. Do not infer
a payment, deposit or wallet from the plan. Reuse the existing bill schedule
calculation when preparing a month, including instalment limits and annual
dates. A projected later occurrence cannot bypass the next open payment.

The owner approved the production migration, GitHub push and Vercel release
after local testing. Apply the migration before pushing to the connected
main branch. A null savings flag inherits the group type for writes from the
outgoing deployment. The new editor sets an explicit flag.

## 2026-12-28 — Separate integrated monthly allocations

The owner requested the same fixed, flexible and savings breakdown in the
dashboard and Telegram, with a push and production release. Classify each line
once in the shared projection. A single group can contain multiple types.
Only fixed payments belong in the paid and unpaid totals. Protect remaining
flexible funds until close and count confirmed goal deposits separately.
Keep manual checks out of posted amounts. Allocate shared spending in order,
including any excess on the last eligible item. Spending without an eligible
item stays outside the plan. No migration or changes to stored notes.

## 2026-12-28 — Bill settlements and month-end planning

The owner approved the web, Telegram and dashboard changes and release.
Keep the scheduled amount, monthly allocation and posted amount separate.
Use the existing bill occurrence and the payment date for separate purposes.
Only an explicitly partial entry keeps the occurrence open. Discount, permanent
price and other complete settlements advance it once. Only a permanent price
decision updates the next bill. Preserve the prior price in the undo snapshot.
A manual check stays separate from the amount paid. Category envelopes keep
unused funds until month end unless the user completes a fixed category.
Future savings allocations do not count as actual savings deposits.

Use one shared projection and a single schedule version for concurrent
payments. A reviewed, reusable ordinary entry is updated in place under
the same owner and wallet. Do not silently merge ambiguous payments.
Review duplicate Telegram payments on the web. Use the existing session
and connection guards. Monthly close uses an explicitly confirmed snapshot,
not an automatic rolling transfer. Keep copy and payment details in dialogs.

## 2026-12-28 — Monthly connection controls

The owner requested a cleaner Notes-style editor. One **Sambungkan**
button per eligible group opens the existing dialog style. Manual mode
offers category comparison on expense groups. Integrated mode also
offers individual sources and suggestions, with goal links for savings.
An unlinked item follows the group category when one is set. The default
otherwise reads **Manual (tanpa pautan)**. Only **Guna dalam draf** applies
choices to the edited group. Keep payment actions, receipt ownership,
monthly uniqueness checks, projections and the save boundary unchanged.

## 2026-12-28 — Monthly draft navigation

The owner reported repeated leave prompts and an apparently active Save
button on unchanged months. Derive pending edits from the same fields
submitted to the server. Compare trimmed names and decimal amounts while
preserving item identity, order, mode, checklist state and associations.
Ignore empty editing rows. Keep incomplete input guarded and disable saving
until the required names and amounts are present.

Use localized modal dialogs for links, month changes, group removal,
duplicate pastes and budget deletion. Continue after saving only if the
versioned server action succeeds. Keep pasted text in memory and keep
browser-controlled unload protection attached only to changed drafts.
No schema, payment or provider changes are required.

## 2026-12-28 — Integrated monthly plans

The owner requested keeping Manual mode, integrating selected months with
the rest of DuitFlow and publishing the change. Existing plans default to
Manual. Editing and accepting suggestions stay local until save. Switching
mode preserves source choices and leaves ledger history intact.

Use one projection for the editor, dashboard, salary planning, reports and
authorized Telegram reads. Allocate receipts, bill payments and remaining
category expenses in that order. Limit each source to one assignment per
user and month. Recheck ownership on save. Group limits consume category
spending in row order. Read-only category limits yield to explicit budgets.
Count outgoing debt repayments and new goal deposits separately. Keep
recorded net, planned free amounts and projected free amounts distinct.
Preserve the active payday window for daily advice.

Native payments require the saved plan revision and the reviewed source
version. Apply the claim and source mutation in one transaction. Preserve
the normal wallet and bill schedule checks. No budget or salary row is
written by saving a plan. Deposit totals start at release. The stable key
for a Telegram goal depends on connection and name. A rename needs a new
link. Clearing all chat planning data or unlinking removes its deposit
totals. Never infer prior contributions from an opening balance.

## 2026-12-28 — Monthly budget notes

The owner approved manual monthly planning, pasted notes and production
publication. Keep calendar plans separate from the repeating salary estimate
and existing category limits. A salary is optional. A structured edit is a
simulation until explicitly saved. Parse pasted notes in the browser and
send only reviewed structured fields to the session-checked server action.
Recompute saved totals from validated amounts. Preserve group order, emoji
and user text. Each month has a fresh revision on every change. Verify the
source revision when copying to an empty month.

Each expense category can feed one group per month. A linked transaction
takes precedence over its category in the comparison. A manual checkmark
has no ledger effect. Posting or linking a payment claims the current
revision and updates the checklist in the same transaction. Keep receipt
IDs server-owned and unique per user. Resolve them against current scoped
expenses in the same month so that deleted payments drop out of actuals
and can reappear when undone. Unlinking leaves the original expense intact.
Loans, savings goals, scheduled bills and salary reserves remain independent.
No new providers, live AI calls or financing operations are involved.

## 2026-12-28 — Single GitHub Super Admin

Keep the existing Better Auth database session and the ordinary dashboard.
After verification, match the user to the unique GitHub provider and
account ID from the server-only `SYSTEM_ADMIN_GITHUB_ID`. A GitHub
[numeric ID](https://docs.github.com/en/rest/users/users#get-a-user-using-their-id)
survives renames. Reject lists, missing IDs, demo accounts, other providers
and suspended users. There is no editable role, implicit first-user grant,
impersonation or second sign-in. Each page, server action and admin DAL
entry verifies its caller, following the
[OWASP authorization guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html).
The session check is shared only within the request.

The management layer reads operational counts and paginated account
metadata. A target ID selects one non-demo account other than the caller.
The caller always comes from the verified session. Guard changes by
settings or account version and commit the audit event atomically. End
sessions without suspending, or suspend and invalidate outstanding web
sessions, Telegram approvals and link tokens. Restoration preserves
financial data, the linked chat and user consent. The normal finance DAL
continues to require the caller's own ID for all reads and writes.

An additive migration seeds one settings row. Database triggers serialize
signup and session insertion against policy changes while preserving the
existing category trigger. Maintenance closes registration, restricts the
web workspace to the owner and pauses Telegram including scheduled delivery.
Existing sessions remain valid after maintenance. The bot switch also blocks
linking, while users can still unlink. Skipped inbound updates retain DONE
tombstones for the usual dedupe window. Announcements render as escaped
text when the signed-in workspace loads.

Telegram AI defaults to `SUPER_ADMIN_ONLY`. The bot uses the linked
account's GitHub identity and the same server-side check as the web app.
`OFF` excludes everyone, including the owner. `ALL_USERS` makes all linked
users eligible. Personal consent, provider setup and quota still apply.
Preserve consent when switching modes. The migration restricts an old
global ON or untouched default to the owner, keeps an explicit OFF and
retains the original audience for historical audit entries.

Check eligibility on chat resolution, at quota reservation and before
consuming results. A shared lock on the settings row orders reservations
against mode changes. Once a change commits, excluded users cannot reserve
more quota. Requests already authorized can incur charges. Never hold a
database lock over the provider call. Count only project quota
events to avoid double counting the matching user rows. Use the rolling
24-hour window for quota and failures and Malaysian midnight for today.
Read provider configuration locally. An explicit webhook check calls
[getWebhookInfo](https://core.telegram.org/bots/api#getwebhookinfo) and
returns only an address match and the pending count.

Audit rows keep internal actor and target references, a fixed action code,
the selected AI mode or switch state when applicable and a timestamp. Keep administrative
history. Operational diagnostics store a fixed error code and timestamp
without user identifiers and expire lazily in batches after 30 days.
Reporting errors is best effort and cannot cause a second paid call.

## 2026-12-27 — Desktop workspace

Keep the desktop breakpoint at 1025 CSS pixels. Use the existing summary,
category chart and ledger links in two activity columns. Put the category
breakdown beside recent records and keep the six-month chart independent
of bill expansion. Give multiple budgets the full width below both columns.
Keep phone warnings and recent records ahead of the charts.

Show the daily estimate and wallets together. With three or more wallets
reuse the phone disclosure so every link is reachable without horizontal
scrolling. Keep amount visibility, language and theme directly accessible
above the desktop profile. The ledger and quick dialog both start with
the amount. All screens use the existing server calculations and actions.

## 2026-12-27 — Starting from today's balance

Keep one optional balance per owner with a Malaysian start date, a next
payday chosen by the user and an optional reserve. A missing money value
represents zero. The opening amount is a planning input. It creates no
ledger entry and leaves the monthly salary plan, goals and wallets intact.
This also works when Multi-Wallet is off.

Count new money in and out, including debt principal and repayments. Use
the date of each record through today. On the starting date only, count
records created after the balance was saved. The database supplies both
timestamps. Earlier dates stay excluded even when added later. Future
entries start counting on their recorded day. Transfers and wallet
corrections are separate. A new balance can reconcile missing activity.

Deduct unresolved scheduled occurrences before payday, including arrears.
Use a single explicit reserve for other commitments because a mid-cycle
balance may already exclude some monthly savings or allocations. Divide
the result over today through the day before payday, rounding down to sen.
Show a shortfall with a zero daily amount when commitments exceed funds.

Use the explicit balance start date to decide whether the current month is
partial. A first transaction late in the month alone does not tell us the
user's balance or whether earlier activity is missing. From day two through
month end, show the current balance first, with income and expenses since
the start. Loans and repayments affect cash only. The expandable monthly
totals retain all calendar-month entries and their ledger links.

Keep the dashboard period and payday independent. The regular summary
returns on the first in Malaysia, or immediately when the user removes the
starting balance. An estimate can continue below the regular summary until
payday. When payday comes first, keep the balance visible and removable
until the end of the start month. Only an active estimate replaces the
salary allowance and private Telegram daily and purchase forecasts.
Replacing or deleting checks the Malaysian day and revision under the
owner lock. Once both windows close the row has no effect. The next start
replaces it. An open dashboard requests fresh server data at midnight,
deferring while hidden or a quick-entry dialog is open.

## 2026-12-26 — Current planning on the dashboard

Only the current Malaysian month shows the saved salary plan, active goals
and outstanding debts. The existing wallet and bill views keep their explicit
today and 30-day horizons. Compare monthly spending beside the trend chart
to keep recent records close to the top of small screens.

Read the planning summary inside the authorized dashboard transaction.
Reuse the salary planner and goal calculations and aggregate outstanding
debt after repayments in PostgreSQL. Return up to two unfinished goals,
ranked by progress, with the source shown for Telegram goals. Keep the
completion message for reached goals. Never send the planning profile,
payment history or contact names to these overview components.

The landing page and demo share synthetic records and translated labels.
Demo sections use non-editable renderings of the planning components.
The sample conversation is static. No session or service connection is
required for either public page.

## 2026-12-26 — Period totals and interactive draft edits

The previous fallback conflated unrecognised requests with provider
failures. Resolve an explicit total and its time range locally before
dispatch. Without a specific metric, use the current ledger selection or
show all three recorded figures. Recalculate from the linked account and
label the period and filters. Use coarse failure reasons for general chat.

An Edit menu is read-only. Selecting a field atomically replaces the
proposal with a non-approvable clarification containing the validated draft.
Bind item positions to the proposal UUID and category or wallet options to
the original owned IDs. A reply or Back produces a fresh preview with the
original expiry and duplicate checks. Only a current confirmation can write
to the ledger. This fits the existing pending-action JSON and replay model.

## 2026-12-26 — Telegram intent selection and private calculations

The earlier bot often committed to a wallet, merchant or monthly query before
it understood the rest of a message. A second question could lose the original
filters. The model also had no way to ask for several planning features.
A larger keyword list would leave the same conflicts in place.

- Select one consented interpretation per attempt. The model can choose a
  ledger operation, several account checks, a review, a contextual follow-up
  or a clarification. Keep direct commands, corrections and unambiguous
  intake local. Filtered intake can propose a category for a budget instruction
  with one literal price. Free chat cannot propose writes.
- Bind labels and reference markers on the server. The linked owner’s enabled
  wallet list and transaction history stay private. A finance topic holds a
  reusable query. Each follow-up reads current data. Encrypted general chat
  keeps only validated general exchanges. No tool result is sent back to the model.
- Share the query implementations for salary plans, savings goals, projects
  and annual reports. The web session check and the locked Telegram link check
  remain separate entry points. Reuse decimal calculations and the web split
  allocation rule. Leave files, creating a split and web-only planning edits
  in the web interface.
- Resolve numbered choices against the original IDs. A corrected preview
  supersedes the old one. Approval still checks ownership, versions,
  duplicates and expiry inside the transaction. Existing JSON fields support
  the new optional filters and choices without a migration.
- Prefer one bounded model call over a loop. This keeps the five-second
  deadline, existing opt-ins and usage limits, and avoids sending financial
  results for a second round of writing. It limits the scope of compound
  requests. Unsupported combinations can require clarification.

[Local verification and limitations](STATUS.md) are separate from the mobile
release earlier on the same day.

## 2026-12-26 — Mobile dashboard and faster entry

Keep amount visibility in the header and move language and theme to the
mobile profile menu. Group phone totals and keep the month picker beside
the title so more recent records fit above the bottom bar. Open recurring
bills directly from the mobile dashboard.

The signed-in layout loads the user's ranked categories alongside the
wallet options and passes the Malaysian server date to the navigation.
The ledger and layout share one category read within a server render
using React's request-scoped memoization, keyed by user ID. The desktop
dashboard retains its own consistent snapshot. No entry choices are
persisted in browser storage or shared across requests.

Open the form and focus the amount immediately. Dashboard and Budgets
respect the selected month. If the Malaysian date on the device differs
from the supplied day, recheck the server date while the user can type.
The selected category suggests its stored name until the user edits the
description. Parsed descriptions take precedence. Saving still requires
explicit submission and the existing authenticated server checks.

## 2026-12-25 — Mobile navigation and transaction entry

Keep one transaction entry point in the signed-in bottom bar through
1024 CSS pixels. Open the existing quick dialog from **+**, including
optional project tags, the selected month on Dashboard and Budgets, and
the wallet selector when enabled. Keep the desktop dashboard action and
the form beside the desktop ledger. Actions for adding bills, categories,
wallets and budgets still belong to their respective pages.

Use **Lagi** for grouped links to tools and settings. Keep sign-out in
the profile menu. The mobile links and desktop planning tabs share their
destinations and carry a selected report year between planning pages.
The mobile dashboard keeps bill and budget warnings above recent activity.

## 2026-12-25 — Consistency across web, CSV and Telegram

- Compare transactions by owner, Malaysian date, direction, exact MYR,
  trimmed case-insensitive description and, while enabled, wallet. CSV
  skips matches. Telegram requires explicit confirmation of the warning.
- Active bill names are unique per owner ignoring case for creation,
  rename, resumption and reopening after payment deletion. Check under
  the same owner lock on both channels. Preserve existing records and
  allow legacy duplicates to be paused or renamed. Forecast today through
  day 29 inclusive. The wallet estimate adds arrears separately.
- Web and Telegram goals have separate name scopes and balances. Deposits
  use source, owned ID and revision. Preserve a salary allocation's wallet
  by its original key in that plan revision when the wallet field is hidden.
  A new row cannot inherit a removed row's link by reusing its name.
- Use the form date for undated sentences. Keep financial forms that need
  client handlers disabled until hydration and give them POST semantics.
  Keep the exact amount for calculations, CSV data and review digests.
  Display budget percentages without rounding up across a whole-number
  warning or limit.

## 2026-12-25 — Optional manual wallets

After the initial planning request, the owner approved Multi-Wallet with a
per-user switch in Settings. It defaults to OFF for existing and new users.
OFF hides the wallet UI and leaves new entries unassigned. Existing links
survive toggling. Users can assign prior transactions explicitly. The first
wallet is the default until changed. Bank access and actual transfers remain
outside scope.

Each account has an optional positive opening amount. A missing opening
means zero. Derive balances through the current Malaysian date from linked
income, expenses, loans and repayments plus movement endpoints. A single
movement with two distinct endpoints records a transfer. A single endpoint
records a balance correction. Neither changes reported income or expenses.
A web savings goal or salary allocation can reference a wallet without
moving money. The linked Telegram planning profile stays independent.

Composite foreign keys enforce common ownership. A partial unique index
limits defaults to one per owner. Serialize writes on the owner row and
check the wallet settings revision. Recheck reviewed balances before
posting a movement or approving a linked Telegram proposal. Resolve names
and calculate balances locally. Keep the AI transaction schema unchanged.

## 2026-12-25 — Seven planning tools

The owner initially requested the seven modules separately from wallets.
All new web data lives behind the existing scoped authorization checks.

Debt principal and repayment history stay separate from income and expenses.
The payment transaction validates dates and the outstanding amount and
claims a revision shared by web and Telegram approvals. A composite key
enforces payment ownership. A split assumes the user paid in full. Divide
integer sen equally, giving one spare sen to the payer first and then to
each guest in order. Commit the receivables and optional expense together.
Derive the guest IDs from the preview UUID and row position. Repeating that
preview while its guest records exist rolls back the duplicate batch.
An optional reminder uses the existing daily job, is bound to the selected
connection and goes only to the owner. Unlinking clears reminder choices.

Web goals belong to the user. The separate Telegram choice uses the existing
versioned profile and its unlink lifecycle. Editing goals leaves language,
payday and consent settings intact. The dashboard checks both sets.
The web pay cycle uses the saved payday, defaulting to the linked payday
or day one. A short month clamps the day to month end. The selected salary
replaces recorded income in the estimate. Deduct actual spending to date,
all open occurrences before next payday including arrears, capped monthly
savings and manual outstanding reserves. Floor a nonnegative daily figure
to sen over the remaining days including today. Manual reserves repeat
until changed. The existing chat forecast still uses the chat profile.

Annual metrics cover the complete selected Malaysian calendar year. With
zero recorded income the savings rate is undefined. Tags are exact labels
on the transaction and its short-lived undo snapshot. Project totals can
overlap. Removing a tag leaves the underlying ledger intact.

CSV import accepts the documented UTF-8 layout and existing category names.
The server validates all rows and previews duplicates. Confirmation locks
the owner, rechecks the file, categories, wallet names and duplicates and compares a
digest of the scoped review before a single batch insert. A changed review
requires a fresh preview. Export quotes each cell and escapes leading
spreadsheet formula markers. The ledger CSV is a partial data export.

## 2026-12-24 — Reviewing and restoring web transactions

Run the deterministic parser on a single sentence with the signed-in user's
categories. Return only an editable draft. Saving still uses the ordinary
validated web action. Rank category shortcuts by that user's transaction
counts. Keep all currency values in decimal arithmetic on the server.
For category comparisons, use closed months in full and compare the current
month through the same Malaysian calendar day in each month. Skip future
months, missing baselines and zero changes. Only a boolean indicating that
a recorded savings goal was reached leaves the dashboard's planning check.

Web deletion removes the transaction from the ledger immediately and keeps
one recovery snapshot per user in the same database transaction. The latest
deletion replaces the previous snapshot. The server accepts a matching
single-use UUID for 60 seconds, checks category ownership and type again,
and rejects changed bill schedules. Restore the original record ID, source
and creation time with an advanced edit version. Restoring a bill payment
also advances the schedule and its version atomically.

Expiry blocks recovery even if cleanup has yet to run. The existing daily
job removes up to 500 expired snapshots per run, including those of users
without Telegram. It sends no snapshot data to the bot. Deleting an account
also removes its snapshot. Apply the migration before releasing the code.

## 2026-12-24 — Loading signed-in pages

All signed-in pages share one loading state. Reuse the inline wallet and
show two small income and expense cards with no figures. The moving stripe
indicates activity without implying a completion percentage. Keep the status
in the browser's language and let Next.js replace it as soon as the page
is ready. No timer, client script or additional data request is needed.

## 2026-12-24 — Grounded Telegram follow-ups

Use the private connection's update IDs to choose the latest applicable
financial topic for both local replies and AI interpretation. Check the
connection, consent level and ordering again after inference. A newer
general answer, record list or draft disarms an older offer. Editing one
of the displayed search results preserves the search until its original
expiry. An acknowledgement alone cannot open an unoffered financial check.

Use a single date range for contextual explanations, rankings of individual
entries and changes of category. Trends cover every requested month.
Current-month analysis and trends end today in Malaysia. Full monthly
reports retain the entire calendar month. Ask for a category before
drilling into a category ranking or a list of budgets. Apply a price reply
only to an applicable simulation when no draft is waiting. Keep the
prospective price out of the stored financial topic.

## 2026-12-24 — AI-first Telegram conversation

The owner requested AI-first conversation, testing and publication. Keep
the existing consent levels. Only Free chat can send eligible text to
DeepSeek, including everyday conversation and direct questions. Filtered
conversation mode still uses a masked projection for open questions.
Local parsing supplies fallback answers and protects explicit filters.
Commands, named record lookups, draft responses and confirmation controls
stay local. Show a transient typing indicator on conversational dispatch.

Separate the general conversation from the typed financial topic. Compare
update IDs to decide which is newer. A financial follow-up can ask for an
explanation, a shorter result, a breakdown or a hypothetical reduction.
Only the type of the previous financial topic can accompany the current
message as context for those follow-ups. Resolve the original filters on
the linked account, query again and calculate locally. Describe the largest
item’s contribution to the total without guessing why someone bought it.
Use a 10% illustration with Decimal rounding to cents and no write. An
affirmative message may accept one read-only offer when no draft is
pending. Changing subject disarms the offer. Preserve the existing
consent checks, usage caps and five-second deadline.

## 2026-12-24 — Everyday Telegram language

Use a separate copy of a message to expand shorthand and resolve calendar
months for local questions. Use Malaysian day/month/year order with a
four-digit year for slash dates. An unqualified “bulan Januari” refers
to January of the current Malaysian year. A quantity with a recognised
unit stays in the description when a single explicit price accompanies it.
Money still goes through the Decimal parser. Use the same currency markers
for both provider projections.

Use the linked account's categories for aliases, with exact names first.
Keep merchant and product keywords separate from category aliases so a
search for coffee still finds the individual purchases. Require a follow-up
cue to carry a period to another category. Use existing expiring topics
after a delivered monthly command. Keep draft corrections bound to the
preview and its original deadline. If someone quotes an old price, check
it against the draft before offering the new one.

Handle short help questions locally. With free chat enabled, a clear
general question can interrupt a clarification. Only the ordinary filtered
chat input and permitted general context go to DeepSeek. The pending entry
stays local. No new consent, storage, quota, provider or schema is needed.

## 2026-12-24 — Malay and English

Default to Bahasa Melayu. Use the browser's `duitflow-language` cookie for
the web interface and keep URLs, filters and OAuth callbacks stable.
Only `en` selects English. Server-rendered pages, metadata and actions read
the request cookie. Client components receive the same language through
React context. Reading the cookie makes the landing page, demo and missing
page dynamic. The public snapshot still has no session or database dependency.

Keep the Telegram preference on the versioned connection profile. A language
command uses the existing proposal, confirmation and replay checks. Each
update and scheduled recipient has an isolated language context. During
linking, an English Telegram client can receive instructions in English.
Clearing the profile or unlinking removes the preference. No new fields
are sent to DeepSeek. Free chat continues to follow the incoming language.

Keep the original Malaysian calendar and currency rules. Translate seeded
category names for display only when the seed ID and original name both
match. The editor retains the saved name. Interpolate dynamic values once
into known templates so a description cannot act as a translation key.

## 2026-12-24 — Web interface redesign

Use a shared monthly summary on the landing page, public demo and dashboard.
Only a signed-in dashboard links the financial amounts to private records.
Keep chart coordinates derived from server-side decimal calculations and
preserve the exact MYR values and accessible chart table. Move primary
navigation to the bottom on small screens, put the transaction list first
and separate the saved details from the edit or payment form. Use local
fonts and artwork as documented in [the design notes](DESIGN.md).
The data model, OAuth flow, Telegram approvals and AI permissions are unchanged.

## 2026-12-24 — Monthly budget planning

The selected month is the destination. Offer limits from the immediately
preceding calendar month for categories without a budget in the destination.
Copy up to 100 selected limits and warning thresholds per confirmation.
The DAL matches each selection against the signed-in owner's previous budgets
in a repeatable-read transaction, including the reviewed revision and category
name. Only the stored values supply the new limits. The existing unique key
prevents replacement. If any insert conflicts, roll back the entire batch.
Web edits and deletes also match the original `updatedAt` in the write filter.

Read expense groups, limits and categories in one snapshot. The combined
remaining amount includes negative category balances. Show spending on
categories without limits separately, ordered by amount. Keep individual
warnings visible even when other categories have room left. Both the dashboard
and budget page show categories at their limit first, then warnings. Copying
never moves transactions, unpaid bills or unused funds between months.

## 2026-12-16 — Review fixes

- Keep the message UUID stable for retries. Bind **Sahkan juga** to that UUID
  and the warning list. A wider list needs a new tap. Draft revisions get
  a new UUID but retain their original deadline.
- Record the latest pending-action update ID and timestamp under the same
  connection lock as the mutation. A cancellation sets the order even with
  no pending action and clears older temporary context atomically. Allow a
  lower ID after seven days of inactivity to accommodate Telegram reseeding.
- Check the transaction's `updatedAt` under the ledger row lock on web edits
  and deletion. Web and Telegram edits advance it by at least one millisecond.
  Actual bill payments cannot move beyond today's Malaysian date.
- Compare only calendar days present in both months for current-month
  spending changes. Keep the full month-to-date net for forecasts. Historical
  comparisons use whole months. Project reminder and weekly summary dates
  from the same schedule rules as the dashboard.
- Route recognized financial questions to local calculations or clarification.
  Financial review greetings come from a fixed list. Require a monetary unit
  for prices embedded in scenarios so item counts cannot be priced as MYR.

## 2026-12-16 — Planning conversations, savings and alerts

Keep the existing primary goal fields for compatibility and store up to
seven additional goals on the versioned Telegram profile. Named changes
are confirmed against that version. Purchases use expiring clarification
state. Only confirmed plans become goals. Keep prices and goal data out
of general chat history. Free chat defaults to four pairs. Extending the
window to eight requires a separate confirmed choice on the connection.

Use the existing daily notification job and delivery ledger. A false-by-default
flag controls spending alerts separately from reminders. Compare equal day
counts, require prior activity and both a relative and absolute increase,
then send at most one alert per calendar month. Render charts locally with
Next ImageResponse and upload the bytes directly to the private chat.

## 2026-12-13 — Planning memory, forecasts and Telegram corrections

Store a small validated profile on the private Telegram connection. Each
change, including deletion, requires an explicit proposal and a matching
profile version. Keep one goal, an overall saved amount and a monthly
contribution. Changing the goal leaves the two amounts visible for review.
Read scheduled commitments from existing bills. Unlinking removes the profile.
The only saved preference added to the free-chat payload is the selected
language style. Explain this in the proposal. Personalization of financial
reviews and all calculations run locally.

Use the current Malaysian pay cycle, with short months clamped to their
last day. Include the current day and exclude the next payday. Use recorded
net through today and outstanding bills, including arrears, due before the
next cycle. Round nonnegative daily amounts down to cents. Treat a monthly
savings reserve as an alternative if it still needs to be set aside.
For a savings target, round the number of monthly contributions up and start
next month. Subscription estimates count future scheduled occurrences only.

Draft changes bind to the pending UUID and connection, issue a fresh preview
and invalidate the earlier buttons. Duplicate detection checks the current
owner's records and earlier items in the same proposal for the same direction,
date, amount and case-insensitive description. Recheck in the approval
transaction, including category ownership. A duplicate requires a separate
explicit confirmation. Keep the original expiry and replay checks.

## 2026-12-13 — General Telegram chat with separate consent

The owner requested general conversation and accepted higher DeepSeek usage
on the existing balance. Allow a third explicit permission for sharing actual
free text and up to four recent general question/answer pairs. Never infer it
from earlier opt-ins. Keep exact account data on the server. The provider may
supply a conversational introduction and select a further read. The normal
proposal and confirmation flow still handles changes.

Limit each pair to 24 hours, encrypt the stored context per connection, and
clear it on cancellation, unlink or withdrawal. Limit this mode separately to
10 calls/minute per user, 12/minute per project and 300/24 hours for both.
Use the existing server-only key, five-second deadline and local fallback.

## 2026-12-13 — Optional Telegram conversation mode

Keep provider choice and limits unchanged. A separate default-off permission
covers early interpretation of open questions and a small set of qualitative
signals. The legacy consent alone cannot authorize that dispatch. Check both
flags under the user lock when reserving quota for a conversation. DeepSeek
can select up to three read-only sections and phrase an optional question
from a restricted vocabulary. The application owns all calculations, factual
copy, record selection, proposal versions and confirmation handling.

Keep the most recent validated finance topic for 24 hours only in this mode.
Store tool names, an optional follow-up operation and an optional candidate
category ID locally. Never persist the model's free text, simulated price or
snapshot in the topic. Protect numbered references and approvals with the
existing ten-minute expiry. Turning off either consent clears the topic.

Purchase simulations use month-to-date net and all active open occurrences
due before the first day of the next Malaysian month, including overdue
instalments. Suggested limits use the preceding three complete calendar
months, require some expense activity in each, and exclude existing budgets.
Recompute the selected average on request and recheck the category and prior
budget when previewing. Only the regular button can commit that one budget.

## 2026-12-13 — Linked Telegram account conversations

Use a read-only `search_records` operation for a date range, optional transaction
direction, category or description term, and a fixed sort order. Resolve dates
in Malaysia. Weeks begin on Monday. The server calculates totals and counts
over all matching rows, averages within each direction, and returns up to five
numbered rows in the same repeatable-read snapshot. Each search reauthorizes
the linked private sender. Reuse the existing ten-minute finance topic for
validated search parameters and the existing record context for numbered IDs.
Expiry prevents reuse and the existing cleanup removes expired context.

The opt-in interpreter can request a search with a placeholder for an unknown
merchant. The provider never receives ledger results, saved context or IDs.
Handle the new edit and delete requests locally. Reuse the signed-in account's
category names and the existing proposal lifecycle. Check the transaction
snapshot and category names, bill version or budget snapshot at approval.
Reject deletion of categories with dependents. A schedule change keeps earlier
expenses and invalidates undo for older payment versions.

## 2026-12-13 — Monthly review in the signed-in workspace

Use the dashboard's existing six-month daily groups for the monthly totals
and expense calendar. Add counts to those groups and reuse the category
aggregation for the dashboard's budgets. Only dates with recorded expenses
are selectable. The first day tied for highest spending is selected initially.
The calendar displays formatted server values and links to the existing ledger.

The ledger groups all matches by type for sums and counts in the same
repeatable-read snapshot as the requested page. Description searches treat
PostgreSQL pattern characters literally. Build links from the allowed ledger
parameters, converting the exclusive end of a Malaysian month to the inclusive
last date. Revalidate those filters on return from a detail page or deletion.
The server always builds the destination under `/transactions`. The public
demo stays independent of these signed-in links and controls.

## 2026-11-19 — DeepSeek Telegram message interpretation

Use the local parser first. For low-confidence messages, an opted-in DeepSeek
request preserves the order of allowlisted conversational vocabulary and masks
values and unknown names. DeepSeek selects from an enumerated set of existing
DuitFlow operations. DuitFlow resolves the placeholders and applies the same
scoped queries, context and approval flow used by local interpretation.

The broader payload requires fresh consent. Add `deepseekChatEnabled` with a
false default and retain the earlier category-only flag for compatibility.
Keep the five-second deadline and shared PostgreSQL caps. Test deployment and
migration separately from local development.

## 2026-11-19 — Telegram financial discussion

The owner requested conversational analysis and spending guidance. Use
recorded income and expenses, category totals, configured budget thresholds
and prospective budget calculations. For the current month, compare spending
through today with the same calendar days of the previous month. Historical
months use their complete ranges. Purchase checks use the selected month's
recorded category spending and budget.

Keep the latest successful natural-language monthly query's topic on the linked Telegram
connection for ten minutes. Store validated query parameters so replies can
reuse the period or category. Omit the prospective amount, message text,
ledger results and reply text. Expiry, unlink and cancellation prevent
continued use. These queries run within DuitFlow with the same scoped reads
as the bot's other financial answers.

## 2026-11-19 — Telegram conversation and recurring bills

Casual Malay and English intake, monthly reports and totals, and bill requests
use local interpretation. DeepSeek can still suggest
categories from the existing allowlisted projection for cases the local parser
cannot categorize. The Settings consent and provider payload policy apply.

Bill creation and payment reuse the existing pending-action store, callback
protocol and schedule rules. Bill creation collects the amount, due date,
monthly or yearly cadence, and expense category. Payment proposals bind to an
active owned bill and its current version and next due date. Approval advances
the schedule atomically with the expense. A newer pending action or an expired
clarification cannot be overwritten by a delayed clarification reply.
An unnamed payment keeps its date and amount in a short-lived clarification.
The user names the active bill before the bot prepares an approval.

## 2026-11-18 — Recurring bills

Add monthly and yearly expense schedules in `/bills`. The dashboard uses the
Malaysian calendar date and shows all active occurrences in the 30-day window
starting today. Overdue schedules remain in the management list, so an old due
date can still be recorded when paid. Monthly and annual schedules preserve the
chosen day when a shorter month temporarily shifts it to the last day.

Only confirming the prefilled payment form saves a transaction. A version check
claims the outstanding occurrence and advances the schedule in the same database
transaction that records the expense. Changes to the schedule, including deletion,
leave saved transactions in the ledger. To reopen a due date after correcting a
payment in the ledger, adjust the schedule from `/bills`.

## 2026-11-18 — Frontend redesign

The landing page, public demo and signed-in dashboard share a server-rendered
monthly summary. Public pages use the fixed demo snapshot. A grouped bar chart
shows six months of income and expenses with a keyboard-accessible table of
exact amounts. Category editors use native disclosure controls to shorten the
page on mobile. The Kuala Lumpur illustration is served locally as WebP.

## 2026-11-15 — Phase 1 scope

The original repository contained only DUITFLOW_CODEX_SPEC.md. Work begins with
the foundation. Phase 2 and all Stretch work remain gated. A public, clearly
marked coming-soon landing page can render without credentials. Finance and auth
routes are absent until a real approved authentication implementation exists.

## Versions and runtime

Bootstrapped with create-next-app 16.4.6 (the current stable npm release), strict
TypeScript, React 19.3.0, App Router, ESLint and Tailwind 4.3.3. Use accessible
custom components as permitted by the spec. System fonts avoid build-time Google
font downloads and third-party font requests. No external assets or analytics.
Node 24 LTS is the CI/deployment target; local Node 26.11.1 is compatible.

Prisma is pinned to stable 7.10.1. The latest tag currently resolves to an 8.x
release candidate and Better Auth's adapter does not support Prisma 8 yet.
Prisma's current config filename is prisma7.config.ts. The CLI uses DIRECT_URL;
the standard PostgreSQL pg driver adapter uses pooled DATABASE_URL at runtime.
This retains provider portability and requires no Neon-specific SDK or account
to install or run offline checks. Provider provisioning remains owner-approved;
the brief's explicit approval gates take precedence over generic auto-provision
instructions in Vercel skills. No marketplace resource is created in this step.

Cache Components are explicitly not enabled. No finance data is cached or served.
Next.js 16 uses proxy.ts if optional redirects are later added. Post-response
after() work is supported by the installed docs, but Phase 3 must verify live
hosting duration limits and retry semantics before using it for Telegram.

## Initial domain identity (superseded by approved auth below)

The first migration contained only an application ID, timestamps, demo marker
and AI consent (default false). It was deliberately authored before the auth
decision. The approved third migration now adds the required auth schema.

## Categories and database integrity

Seed defaults per user at approved signup; no nullable global owners. Composite
foreign keys bind a transaction to its owner's category and matching type.
Budgets are expense-only and similarly owner-scoped. Raw reviewed SQL adds money
ranges, budget period/threshold checks and one unconsumed Telegram action per
user. Consume expired/superseded actions transactionally before creating another.
These constraints supplement required session and DAL ownership checks.

Local migration tests execute the real SQL in ephemeral PGlite (PostgreSQL WASM).
It is a test-only dependency, never the app backend or a Neon fallback. CI also
applies the migrations to a disposable PostgreSQL 17 service using Prisma Migrate.
Neither local PGlite success nor a CI definition is proof of a Neon migration or
an executed GitHub Actions run. Provider verification must be reported separately.

## Authentication

**Approved and implemented**: the owner confirmed Better Auth + GitHub-only OAuth
+ PostgreSQL database sessions on 15 November 2026. Better Auth and its Prisma
adapter are version 1.7.24. Live OAuth credentials and Neon setup remain owner
actions; see SETUP.md. Do not request this same approval again.

The initially minimal User model now has required identity fields. Session and
Account persist login/identity; Verification stores single-use OAuth state/PKCE,
not email login. No password field exists. Provider tokens are encrypted. Cookie
cache and raw IP tracking are disabled. All protected pages/API/DAL entries check
database sessions. Default categories are seeded by a User INSERT trigger in the
signup transaction, rather than an after-commit hook. Adapter transactions are on.

The auth HTTP route allows only GitHub start/callback, session lookup, sign-out
and health/error responses. It validates bounded JSON, origin and fixed callback
destinations. Profile data is always scoped to the verified user; the DAL also
rejects cross-user IDs. OAuth start/callback limits use Postgres advisory locks
and HMAC identity keys, with bounded lazy event cleanup. Vercel's platform header
is trusted only on Vercel; other hosts share a conservative bucket. No Redis.

Tests use PGlite 0.5.16 and matching socket adapter 0.2.19 through real Prisma/pg.
The browser launcher applies migrations with Prisma Migrate and starts the real
production Next.js server. Session fixtures are signed cookies for persisted
test sessions. No test route or app bypass is deployed. GitHub network responses
are mocked in automation; live provider verification remains separate.

## 2026-11-15 — Authorized Neon CLI setup

The owner explicitly authorized Neon CLI installation, linking the existing
organization org-withered-mountain-16883150 / project solitary-hill-74765097 /
production branch, deployment, service wiring and live verification. This
supersedes the earlier manual-only Neon setup note; no repeat approval is needed.
The organization is Free. neon deploy reported no infrastructure changes and
pulled managed variables into the existing ignored .env.

Keep Prisma with pg on the existing Node runtime, as recommended by the installed
Neon Postgres skill. Migrations use DATABASE_URL_UNPOOLED before DIRECT_URL;
application queries stay pooled through DATABASE_URL. Preserve the legacy alias
and existing Better Auth setup; do not migrate to Neon Managed Auth or add other
services. The generated neon.ts was retained after init.

Validate migrations on a temporary child first, then apply the reviewed SQL to
production. This completed successfully; the temporary branch/env were removed.
Live Prisma round-trips use synthetic data in an always-rolled-back transaction.
The uncached /api/health route provides a real read-only database readiness probe
without exposing identities or credentials. A real headless browser verified the
running production Next.js app against Neon. Details: NEON_SETUP.md.

The exact requested overview skill was fetched and matched the installed skill.
The enabled global Codex Neon plugin supplies all seven skills and its URL-only
MCP server to this project; no duplicate project config was installed. No unrelated
agent configuration was manually rewritten. All CLI-reported global changes are
recorded in NEON_SETUP.md.

## 2026-11-15 — Real OAuth verification complete

After the owner saved GitHub credentials locally, setup:check passed without
printing values. The existing Chrome tab showed the real signed-in dashboard.
Verified logout -> /sign-in, direct navigation to /dashboard -> /sign-in while
signed out, and the GitHub button -> real OAuth callback -> dashboard again.
The same ten personal categories remained, and AI was off. No new authorization
prompt needed automation; the user's existing GitHub consent was reused.
The browser was left signed in. No name, email, secret or token is recorded here.

At this checkpoint no remote existed; the owner subsequently selected and
pushed the repository as recorded below.

## 2026-11-15 — Phase 1 complete

The owner pushed main to https://github.com/shahrilyusoff11/duitflow, commit
108874011e8af3f8fe733297b650ef3ee20749ba. GitHub Actions run 43630396318 completed
with success. Its foundation job passed npm ci, schema validation, PostgreSQL
migrations, lint, typecheck, unit/integration tests, build and browser tests.
The result was read from the GitHub connector, including per-step conclusions.
Together with the already verified real GitHub OAuth and Neon flows, this closes
Phase 1. Phase 2 remains unstarted.

## 2026-11-15 — Phase 2 authorized web finance scope

The owner requested Phase 2 only. Implement category/transaction CRUD, monthly
server-side dashboard totals and expense-category budgets. Do not implement
Telegram, AI, deployment, demo accounts or Stretch. Retain Better Auth, existing
Neon configuration, all three migrations and the atomic signup trigger.
No dependency, schema migration, provider action or paid service was needed.

Every exported finance DAL entry independently verifies the real database
session against its required userId. Server actions independently verify the
session too and derive userId from it. All object reads, edits and deletes are
owner-scoped; category checks reject both foreign owners and mismatched types.
The existing composite foreign keys retain protection during concurrent changes.
In-use category deletion/type changes are restricted, never cascaded. Mutations
reject demo users. Action errors disclose no record contents or database details.
Next.js supplies same-origin Server Action protection and its default 1 MB body
limit; Zod further bounds every persisted field and pagination input.

Prisma's existing Decimal runtime parses complete money strings, performs all
arithmetic and serializes fixed two-decimal strings. No extra decimal dependency
is needed. MYR formatting groups string digits without converting money to a
JavaScript number. The only numeric conversion is a clamped 0–100 progress bar.
Calendar inputs support 2000–2100. Store local dates as UTC-midnight carriers for
PostgreSQL DATE, never convert an entered local day through the host timezone.
Resolve the current day/relative dates in Asia/Kuala_Lumpur. Date filters include
both entered days; monthly queries use [first day, next month's first day).

Dashboard and budget reads use repeatable-read snapshots. Prisma groupBy/SUM
computes monthly totals and category breakdown in PostgreSQL. A bounded six-month
daily aggregate supplies a zero-filled server-rendered trend chart; no complete
transaction history is transferred for aggregation. Recent records are capped
at five, paginated transaction lists at 50 per request (20 in the UI). Finance
results remain uncached. Accessible HTML/CSS charts avoid a new chart dependency.

Budget warning thresholds are configurable from 1–99%, default 80%, with a fixed
100% limit warning. Exact Decimal comparisons determine warnings before display
rounding. Overspending preserves negative remaining amounts. One budget per
expense category/month is enforced by the existing unique index. Planned entries
are absent and never count as spending.

Tests extend the existing real signed-session/PGlite pattern. Browser finance
identities are isolated from sign-out tests. All three database URL variables
remain explicitly overridden in the browser launcher. No live Neon checks or
real financial writes were performed for Phase 2; live auth/Neon evidence remains
the Phase 1 record. Phase 3 remains unstarted.

## 2026-11-15 — Phase 3 Telegram scope and identity boundary

The owner requested Phase 3 only. Retain Better Auth, Neon, finance and the three
reviewed migrations. Existing Telegram models support this phase without schema
changes or new npm packages. No AI/provider client, account creation, dashboard
operation, hosting deployment or paid service was introduced. Phase 4 stays gated.

Browser Settings and its actions independently verify real database sessions;
the Settings DAL also verifies its required userId. A bot request has a different
identity boundary: a constant-time verified webhook secret, bounded Zod update,
non-bot sender and private chat whose ID matches that sender. The bot resolves
userId from the persisted unique connection, and every bot DAL entry rechecks
that connection inside its own transaction. It never creates a browser session
or calls the web finance DAL with an auth bypass. Browser-supplied Telegram IDs
and user IDs do not authorize anything.

Generate 32 random bytes as a 43-character base64url link token. Store SHA-256,
expire after ten minutes and consume atomically. New tokens invalidate older
tokens. Redemption also takes a Telegram-identity advisory lock and user row
lock; unique constraints preserve one identity per account with no silent relink.
The shared user row lock serializes unlink, approval and scoped reads/mutations.
Unlink deletes the connection and consumes outstanding links and pending actions.
Demo users cannot link or operate the bot.

## Telegram timing, retry and idempotency choices

Read the installed Next.js route-handler, Server Action and after() guides before
coding. Next.js after() extends an invocation only within its configured platform
duration; it is not a durable queue. Telegram retries unsuccessful webhook HTTP
responses. Returning 200 before an in-memory worker completes would lose work if
the invocation dies, because the existing state table has no durable raw inbox.

Use §4.7's immediate “Sedang memproses…” alternative in Phase 3: execute only
bounded deterministic work before returning HTTP success. Fetch calls time out
after four seconds; the route declares maxDuration=30. after() runs housekeeping
only. This preserves genuine 503/Telegram retry semantics without storing raw
updates, adding a broker or provisioning a service. No hosted timing benchmark
is claimed. Phase 4 must revisit slow parsing/post-response durability before
adding any AI work; this phase adds no AI infrastructure in anticipation.

Official sources checked on 15 November 2026:
[Telegram setWebhook](https://core.telegram.org/bots/api#setwebhook),
[deep links](https://core.telegram.org/bots/features#deep-linking),
[callback data](https://core.telegram.org/bots/api#inlinekeyboardbutton), and
[Vercel function duration](https://vercel.com/docs/functions/configuring-functions/duration).
The current Vercel Fluid Compute Hobby maximum is 300 seconds; our 30-second
setting is conservative and does not activate a plan, deployment or billing.

Update claims use PostgreSQL advisory locks and incrementing attempt leases.
Failed/stale/received updates resume; DONE replays are ignored with 200. Recent
PROCESSING duplicates do no extra work but return retryable 503 rather than 200:
this deliberately tightens the brief's “ignore recent processing” response to
avoid acknowledging the retry of a worker killed before its 60-second lease
expires. Completion checks the attempt and lock timestamp; a stale worker cannot
complete a newer lease. Permanent Telegram request/chat rejections (400/403)
stop retrying; transient/uncertain upstream, configuration and DB failures do not.

Each intake update uses a stable UUID derived from its sender/update ID as the
pending action key, with ownership checked separately. A retry reuses the
persisted proposal/clarification and exact original buttons. An already consumed
or expired receipt cannot create another proposal, including when approval
committed before the original intake's completion failed. Callback approval
atomically consumes the unexpired owner/sender-scoped PROPOSAL and inserts all
rows. Category owner/type checks and composite foreign keys remain active. Reply
with saved DB values only after commit. A callback-acknowledgment failure cannot
mask an earlier retryable processing failure. Replies can repeat or be uncertain
after network timeouts; finance writes remain idempotent.

Normal successful webhook requests opportunistically delete at most 100 DONE
updates older than seven days, 100 pending actions expired more than seven days
ago and 100 link tokens expired more than one day ago. Action tombstones cover
the update replay window; failed/processing updates remain retryable. No cron,
shared finance cache or raw-message logs. Deployment/live Telegram verification
is explicitly separate from disposable PostgreSQL and mocked-transport evidence.

The deterministic grammar supports explicit money suffixes, a conservative
category keyword map, server-resolved Malaysian dates and explicit purchase
separators. Unknown categories ask for an exact personal category name; ambiguous
or missing money asks for an amount. Unsupported language gets guidance. There
is no AI, casual-yes approval, proposal editing or arbitrary financial query
language. Commands select only fixed scoped database reads. AI Q&A, provider
consent, rate caps and the mocked AI golden set remain Phase 4.

## 2026-11-15 — Phase 4 free-only AI implementation

The owner requested Phase 4 only and required current Gemini free-tier
verification plus approval before credential setup. Implementation is authorized;
account/project/key/dashboard steps, live requests and Phase 5 are not.
No paid service, schema change or dependency was added. Existing Neon config,
Better Auth/session checks, finance DAL and Telegram identity boundary remain.

Google's public pricing lists gemini-3.5-flash-lite standard text input/output
as free, supports structured output and includes Malaysia. Current rate-limit
docs refer to project-specific AI Studio quotas, so we do not invent universal
RPM/TPM/RPD. Free data-use terms allow improvement/human review and prohibit
sensitive/personal input. See the dated sources and approval proposal in
AI_SETUP.md. This experiment is for synthetic, non-sensitive adult Malaysia
portfolio examples; per-user consent does not override provider terms.

Use native fetch behind an AiProvider interface and AI_PROVIDER configuration.
A small direct parser needs no tool loop, SDK or gateway account. The model and
endpoint are fixed; owner Free-project attestation, a server key and current
per-user consent are all required before dispatch. Attestation cannot inspect
billing; an unbilled Free project is the owner's necessary setup condition.
No implicit paid-model failover or automatic alias change is allowed.

Prompt input contains only message, Malaysian today and category names; no
identity/history/DB output. System instructions treat both strings and category
names as data. Strict local Zod schemas validate bounded JSON, including nested
extra-field rejection, required confirmation semantics, null/missing values and
enumerated query parameters. Monetary strings must be original complete source
substrings, then parse with existing Decimal rules. Relative dates resolve on
the server; missing/ambiguous dates extend existing clarification state. Only
the existing explicit callback approval can consume a proposal and write rows.

Fixed scoped ORM query dispatch implements all five specified operations. Each
requires userId and rechecks the sender connection under a user row lock, using
a consistent database snapshot. Exact/alias or unique one-character category
matches are local. Ambiguous/unknown query categories ask for an exact resend.
Responses are templates over actual database results, never model prose.

Consent actions and the consent DAL independently verify real sessions, enforce
owner identity and deny demos. A user row lock serializes consent updates with
bot dispatch permission. Withdrawal blocks subsequent permission checks; a
request already sent cannot be recalled. No consent toggle implicitly approves
provider account setup. Store consent even when AI is unavailable, while clearly
displaying that local rules are being used.

A project advisory transaction lock protects both per-user and project rate
windows, then the live connection/consent is rechecked under the user row lock.
Reserve events before network dispatch; failed/invalid calls consume quota.
User caps default 2/minute, 30/rolling 24 hours, configurable downward; project
caps 4/minute, 30/24 hours. These local caps supplement unknown provider quotas.
An unavailable DB permission/quota check fails closed to local parsing; any
later persistence still independently checks its own identity boundary.

Keep the spec's immediate-processing-message alternative: a five-second AI
deadline covers fetch, bounded streaming read and interpretation; synchronous
work finishes before webhook success within the existing 30-second setting.
after() remains cleanup only, preserving real HTTP retry behavior on killed
invocations without a raw inbox or extra service. A persisted proposal bypasses
AI on retry and retains its stable UUID. Queries may be reparsed/replied after
delivery failure within caps; they have no financial write effects. No hosted
latency guarantee is claimed. Limit violations, missing configuration, model
errors and timeout fall back to the existing deterministic grammar.

The 45-case mocked golden set passes 100%; it measures the application contract
and fail-safe behavior, not real Gemini language accuracy. Provider HTTP is
mocked, database integration uses disposable PostgreSQL-compatible storage and
real sessions, browsers run production Next.js with all DB/AI env overridden.
No live key, provider call, production write, hosting or new remote CI run.

## 2026-11-15 — Phase 5 local polish and gated deployment

The owner requested Phase 5 only, preserving auth, Neon, finance, Telegram and
AI, with explicit approval before provider/dashboard setup or publishing. Local
implementation and documentation are authorized. Gemini setup/live calls remain
unapproved, no paid service is allowed, and Stretch remains outside scope.

Use an immutable public `/demo` snapshot with invented records, exact Decimal
aggregates and visibly labeled sample periods. This gives visitors a read-only
portfolio without a shared account, credentials, fake session or real user data.
It imports no database/session/provider modules and exposes no mutation, linking
or consent controls. Existing demo-user mutation restrictions remain. No live DB
seed or schema change is needed. Only this public synthetic page may be static;
authenticated finance results remain uncached and independently session-scoped.

Polish includes keyboard/active navigation, labeled feedback, touch targets,
wrapping, loading/empty/error/404 states and the installed Next.js recovery API.
The current error-boundary guide documents `retry()` for refetching failed
segments. Next's installed deployment, headers, robots and accessibility guides
were also consulted. Conservative response headers add framing/referrer/MIME and
unused-permission protection. Crawl/noindex controls do not authorize access.

Keep deployment separate from the application build: `npm run build` does not
migrate or seed a database. The runbook orders owner approval, stable free HTTPS
origin, production-scoped configuration/OAuth, migration status, deployment and live
synthetic verification. Existing Neon config and local OAuth credentials are
preserved. Reusing the auth database requires preserving its encryption secret;
do not silently rotate it and strand encrypted provider tokens. Start hosted AI
in deterministic mode with no Gemini key/attestation;
consent cannot approve provider setup. Previews must not inherit production
database or bot credentials. No hosting/project/webhook/publish action was taken.

Record passing local regressions and synthetic screenshots in STATUS.md and
README. The overall Phase 5 done condition still requires an approved public
deployment, secure live webhook and real sign-in/web/Telegram confirmation flow.
No public URL, real bot result, new live Neon/OAuth result or remote CI run is
claimed from local checks. See DEPLOYMENT.md for exact gated owner steps.

## 2026-11-15 — Deployment approval received

The owner explicitly approved completing Vercel deployment/setup and publication
in chat. This authorizes the previously proposed free-only hosting, production
OAuth/Telegram setup and synthetic live verification with the existing Neon
database. Gemini setup/live calls and paid services remain excluded. Connector
access/login actions may still require the owner's own authentication; do not
confuse that technical requirement with a new request for deployment approval.

Add explicit `.vercelignore` exclusions for all environment files, local Neon
configuration, interrupted dependencies, generated clients, build output and
test/browser artifacts before any CLI source upload. Git ignore rules alone do
not define CLI upload contents. No production DB migration or demo seed is added.

## 2026-11-15 — Vercel release and agent setup

Followed the owner's explicitly requested official get-started guide: installed
global Vercel CLI 65.16.0, confirmed the existing globally enabled Vercel plugin,
and added/authenticated the shared user-wide https://mcp.vercel.com server with
Codex's additive configuration command. Other server entries remain. The new
server requires a fresh desktop tool catalogue for its authenticated list_teams
check; do not claim that current-session check passed. The pre-existing desktop
connector has a different account scope, so release operations use the owner's
explicitly authenticated CLI account and verified Hobby workspace `sy-74fc`.

Created and linked `duitflow`, configured Next.js, basic Hobby builds and cle1
functions near the existing Ohio Neon database. Production env uses the same auth
encryption secret and existing pooled DB, with no secret values in arguments or
output. Direct migration credentials and production secrets stay out of previews.
Validated CLI upload inputs and secret exclusions. Git publishing remains manual.

The initial Linux CI run exposed a test-only socket reconnect race after expected
SQL errors. Add two draining TCP slots while keeping the actual Prisma pool at
one connection and retain all identity checks; a repeated-error/session regression
passes. The repaired commit passed all GitHub CI steps (316 tests/28 browsers).
Staged production checks then passed and the public canonical deployment was
promoted. Unauthenticated public HTTP and browser/Neon readiness checks passed.
Record exact IDs and later bot enablement in STATUS.md; no live Gemini calls.

Owner browser actions remain distinct from automation evidence. The owner reports
the extra GitHub callback is added and saved bot credentials locally. Computer
use stopped on unverifiable Windows browser URL, so do not automate around that
safeguard or fabricate a session. Validate/register Telegram through its official
API with bounded, secret-redacted requests and verify real owner flows separately.

## 2026-11-15 — Phase 5 complete

The final Telegram-enabled production deployment is READY and promoted:
`dpl_F4skacS8mqYwV3KKr8WdsXChoCsL`, source
`9bd3995bc28f21530a440ea7f59d34048343598a`. Its source CI run 43702137694
passed every step, including 316 unit/integration tests and 28 browser tests.
Public readiness and anonymous authorization checks passed again after release;
fourteen deployed public HTML/JS resources contain none of the configured app
credentials checked. This is bounded verification, not a security certification.

Telegram's official API validated the owner's bot credentials and registered
the canonical HTTPS webhook with a generated secret, message/callback filters
and one connection. Public missing-secret/valid-secret unsupported-body probes
returned 401/200. After the owner's live smoke, getWebhookInfo still reported
zero pending updates and no delivery error; the recent five-minute request scan
contained no 5xx records. Credentials stayed in ignored local/server secret
storage and never appeared in command arguments, output or screenshots.

The owner explicitly confirmed their real production dashboard opened, then
reported all requested live checks passed: web create/edit/delete, Telegram
link/Start, one synthetic confirmed expense, re-tap without duplicates, and
sign-out/re-login. These are owner-confirmed UI results, separate from the
agent's automated HTTP/browser/provider-status checks. Real auth and authorized
synthetic finance writes naturally occurred during those flows; no production
fixture migration, auth bypass or account impersonation was used. Live unlink
was not repeated; its authorization/invalidation regressions remain automated.

Phase 5 closes with the free deterministic parser. Gemini credentials, dashboard
setup and live calls remain unapproved; free-tier provider terms and project
quotas must be rechecked if a later request authorizes them. No Stretch feature,
paid service, automatic Git publishing or extra backend was introduced.

## 2026-11-15 — Shared MCP verification complete

On the subsequent chat turn the new shared Vercel tools loaded and confirmed
the same `shahrilyusoff11` account and Hobby workspace used by the CLI. A team
grant was still required independently of account login. The owner completed
the SY grant; an immediate read remained forbidden, and a bounded later retry
on that same connection succeeded. The brief 403's cause was not established.
Documentation search, authenticated `list_teams` returning SY and explicit
known-team `get_project` for DuitFlow now pass. The earlier tool-catalogue/access
limitation is closed without reconnecting, removing other servers, exposing
tokens or weakening mutation confirmations. Vercel agent setup is complete.

## 2026-11-18 — DeepSeek Flash replaces the planned Gemini provider

Use `deepseek-flash` on DeepSeek's direct Chat Completions API. It supports
JSON mode and disabling thinking. The model receives the existing minimal
payload and a schema in the system prompt. Local Zod validation, the five-second
deadline, PostgreSQL quotas and explicit Telegram approval still apply.
[Chat Completions API](https://api-docs.deepseek.com/api/create-chat-completion/)

DeepSeek bills by token and deducts granted credits first. Keep the local parser
as the default. The owner subsequently approved metered usage on the existing
DeepSeek balance. The app requires a key and user opt-in, and keeps its existing
PostgreSQL call caps. [DeepSeek pricing](https://api-docs.deepseek.com/quick_start/pricing/)

Consent names the data recipient, so DeepSeek uses a new flag that defaults off
for every account. Retain the legacy column for compatibility with the previous
release. Deploy the additive migration before the updated app. Settings consent
and the Telegram dispatch check both use the new flag.

## 2026-11-18 — Telegram privacy hardening

The backend handles money, dates, descriptions and supported financial
questions locally. DeepSeek can suggest generic categories using numbered
clauses containing app-owned vocabulary. The adapter validates that projection
before network I/O. The bot requires web confirmation for new links, locks the
connection during scoped reads and checks its identity before sensitive replies.
Postgres throttles new messages, link attempts and callbacks independently.
Terminal action rows retain their replay identity while dropping their payload.
