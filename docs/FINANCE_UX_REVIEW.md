# DuitFlow finance and usability review

Approved for local implementation. Baseline `91e8337`. The observations below
describe that baseline. See [status](STATUS.md) for the implementation and checks.

## Local examples after the changes

- [Mobile wallet screenshot](screenshots/finance-wallet-mobile.png) shows
  a synthetic salary of RM3,000 already in a current balance. A RM500
  contribution to external savings leaves RM2,500 in spending wallets.
  Expenses remain RM0 and recorded net income stays RM3,000.
- The [desktop](screenshots/finance-budget-desktop.png) and
  [mobile](screenshots/finance-budget-mobile.png) budget examples show
  RM3,000 in spending wallets, RM120 of flexible budget left and RM1,280
  unallocated. The suggestion divides RM120 by the days left, including
  today. A separate RM4,000 savings wallet is excluded from the total.

## Reproduced locally

The review used 110 existing monthly and finance tests and 11 temporary
diagnostic cases. All passed against the original behaviour. The diagnostic
cases captured the original behaviour, including defects. Permanent
regression tests now check the corrected expectations in
`tests/integration/finance.test.ts`. The integration harness used disposable PGlite, synthetic
users and the existing auth test setup. No production records were inspected.

| Case | Observed behaviour | Proposed outcome |
| --- | --- | --- |
| Salary already in opening balance | RM3,000 opening plus the same salary gives RM6,000. A RM500 goal deposit leaves the wallet unchanged. | Record salary once in reports. Keep RM3,000 in the wallet, then show RM2,500 after a confirmed external contribution. |
| Blank integrated budget | After deleting the plan and all transactions the editor still projects the separate RM3,000 salary. Removing that salary returns the projection to zero. | Show a clean start with optional sources. Label each amount by source before applying it. |
| Deleted goal | The goal disappears, but its RM500 dated contribution remains in the monthly calculation. | Preserve history with a visible description and a reviewed reversal. A full reset clears it. |
| Unreceived salary | With 18 days left, RM3,000 planned, RM300 committed and no receipts, the dashboard calculation yields RM0/day. The Telegram monthly message gives RM150/day. | Keep the forecast in planning. Show one funded daily estimate across channels, or say that income is pending. |
| Future transaction | On 14 March, income dated 29 March already funds the spending calculation. | Use actuals through today in Malaysia for available cash. Keep later entries visible in the forecast. |
| Underfunded bill | A RM240 bill linked to RM100 reserves RM100. Paying RM20 as a partial payment suddenly makes the remaining RM220 visible. | Cover the full known obligation before the first payment. Show the RM140 gap and keep the planned amount intact. |
| Two due dates in a cycle | In a 1 March to 3 April cycle, paying 2 March releases the allocation for 2 April and prevents paying it from that budget row. | Track settlement by bill and due date. Keep the next unpaid occurrence accessible. |
| Unlinked bills | A separate RM240 bill does not reduce the integrated plan's available amount. | Surface uncovered bills and offer to match an existing provision. Avoid counting a manual provision twice. |
| Variable payment | Recording RM93 against RM180 with the one-time settlement leaves next month at RM180. | Keep that option and let the user set the actual amount before payment. |
| Shared category | RM125 of ordinary spending fills RM100 and RM25 in row order. A linked RM80 bill is counted separately once. | Retain allocation order. Preview the split and show each row's source. |
| Pagination | 21 matches yield pages of 20 and 1. Totals cover all 21. Deleting the last row can leave an empty second page. | Return to the last populated page with filters intact and show the visible range. |

## Approved product direction

### 1. Show the money people actually have

- For today, lead with recorded spending wallets when enabled and configured.
  Exclude wallets designated as savings. Keep the wallet list one tap away.
  With wallets off, prefer a valid starting balance. Otherwise lead with the
  everyday budget remaining, or recorded monthly net for users without a
  budget. Historical pages use the selected period and its closing figures.
- Show one daily amount with the applicable end date. When there is an
  everyday budget, divide its remaining funded amount by remaining days,
  including today, rounding down to sen. Protect unpaid commitments and
  planned savings. Cap by available funds. Avoid subtracting the same
  everyday allocation twice. Keep unallocated money separate. Preserve
  the one-off start-until-payday flow and distinguish a shortfall from a
  missing starting balance. Never turn a forecast into money received.
- Use the same calculation for the dashboard, private chat, salary view,
  purchase simulations, landing sample and read-only demo. Distinguish the
  active pay cycle from calendar reports. Maintain privacy masking.
- Collapse category details. Default to one short alert for exceeded
  limits only. Offer all warnings, exceeded only, or hidden. Retain full
  detail under Category limits. Keep bill reminders and Telegram settings
  independent. Show contributions in a small budget row instead of a large
  savings tile. Keep total goal progress in Savings.

### 2. Record each cash movement once

- Ask for current balance or opening balance before recording transactions.
  For a current snapshot, show the Malaysian date and which transactions
  are already included. Let users record salary already included in that
  snapshot for reporting. Preview wallet effects on both sides of the
  cutoff, including same-day and backdated entries. Offer to match existing
  entries and correct earlier double counting explicitly. Equal amounts
  alone never determine duplicates.
- Keep manual wallets optional. For a real-world saving already made,
  select a source wallet and an external destination label such as ASB,
  or another tracked wallet. An external destination needs no account
  balance or investment details. Allow a contribution without a target.
  Offer progress-only entries for prior savings and when wallets are off.
- Save a confirmed movement, goal contribution and budget attribution
  atomically with a single event identity. A wallet transfer changes the
  relevant wallet balances and leaves income and expenses intact. A paid
  contribution releases the matching reservation once. Avoid double
  deductions from the daily estimate. Link an already recorded transfer
  instead of posting it again. Undo restores all linked effects once.
- Cover deposits from Goals, the budget, dashboard and Telegram. Keep
  surplus decisions as allocations until a wallet movement is explicitly
  confirmed. Preserve prior amounts without manufacturing historical
  transfers, including on wallet toggles, goal deletion or Telegram unlink.

### 3. Make one budget the starting point

- Fold the recurring salary plan into optional **Income & payday** defaults
  under Budgets. Preserve existing salaries, extra reserves and links.
  Keep **Start from today's balance** available for mid-month starts. Existing
  links should open the corresponding controls. A salary template never posts
  income. Changing a payday alone never creates a transaction.
- Show the source of salary, recorded income, carry and pre-payday decisions
  separately. Present a saved salary as a suggestion for a new plan. Let
  the user start empty or explicitly apply it. Keep historical plan
  calculations stable. A month with no active inputs shows an empty state.
- Default to individual items. Use **Track this item** for a specific bill,
  debt, category or goal. Offer **Shared category** in group options.
  Show inherited sources on affected rows and explain the allocation order
  with a live example. Retain manual mode and the review before saving.

### 4. Finish routine tasks in place

- Record a bill from the current list with an inline review. Return to the
  same position and offer **Review next bill** and **View transaction**.
  Each payment requires confirmation, including when a duplicate is found.
- Support fixed and variable bills. A PayLater occurrence can have an estimate,
  a confirmed statement value and one or more payments. Allow the user to
  enter future statements, skip a month with nothing due, or end an instalment
  series. Flag unknown amounts as estimates or pending. Never roll a changed
  price forward without an explicit choice. Reconcile bill due dates with
  cash payment dates for budgets, forecasts, reminders and undo.
- Show transaction ranges and total pages, retain search and filters, and
  recover after deleting the last match on a page. Add an icon and colour
  picker for categories with a suggested default. Store the choice against
  the category identity so it survives renaming and translation.
- Default to English across web, sign-in, landing, demo, PWA and new Telegram
  chats. Preserve explicit BM preferences, stored descriptions, category
  names, MYR and Malaysian dates. Update the landing example, FAQ and demo
  to explain manual tracking and the revised daily estimate.

### 5. Separate starting over from leaving DuitFlow

- **Reset my data** retains the account and its GitHub identity. Restore
  default categories, wallet mode and personal preferences. Clear the
  owner's ledger, undo records, plans, savings history, debts, bills,
  wallets, tags, carry decisions, Telegram linkage, pending actions,
  chat context and AI consents. Clear local drafts and refresh other tabs.
  Keep system-wide settings, access controls and anti-replay protections.
- **Delete my account** removes the DuitFlow identity, provider link,
  sessions and personal data. Show the scope, including the distinction
  from the external GitHub account. Guard the sole administrator against
  lockout when maintenance or closed registration would prevent recovery.
- For both, preview the affected records, offer the existing ledger-only
  CSV export with its limits, require fresh GitHub verification and typed
  confirmation, and apply the change in one owner-scoped transaction.
  Reject stale tabs, repeated submissions and old Telegram approvals.
  Test rollback and prove a second synthetic account remains unchanged.

## Implementation order and checks

1. Add regression cases for present cash, future records, salary fallback,
   bill occurrences and payment reversals. Centralize the calculation.
2. Add reviewed migrations for wallet snapshots, contributions, variable
   bills, category appearance and preferences. Test upgrades with existing
   data and keep the current signup trigger, ownership constraints and
   deduplication rules. No blanket database reset is needed.
3. Wire up budgets, dashboard, transaction history, bills and Telegram.
   Finish the settings actions, English fallback, public demo and docs.
4. Run schema validation, generation, lint, type checking, unit and
   integration tests, a production build and isolated browser tests at
   phone and desktop widths. Verify both languages, masks, keyboard
   navigation, month boundaries, stale actions and multi-user isolation.
   Keep release and real-data operations separate from local verification.

## Code references

- [Budget projection](../src/lib/finance/monthly-projection.ts), [monthly reads](../src/lib/finance/monthly-read.ts) and [editor](../src/app/%28protected%29/planning/monthly/editor.tsx)
- [Dashboard](../src/app/%28protected%29/dashboard/dashboard-balance.tsx), [Telegram summary](../src/lib/telegram/monthly.ts) and [forecast](../src/lib/telegram/forecast.ts)
- [Wallet calculation](../src/lib/finance/wallet-core.ts), [goal deposits](../src/lib/finance/planning.ts) and [payment sources](../src/lib/finance/monthly-sources.ts)
- [Bill settlement](../src/lib/finance/bill-payments.ts), [navigation after payment](../src/app/%28protected%29/actions.ts) and [transaction list](../src/app/%28protected%29/transactions/page.tsx)
