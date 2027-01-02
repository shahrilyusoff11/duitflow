# DuitFlow

**Dari hari gaji hingga hujung bulan.**

DuitFlow helps people in Malaysia track spending, plan their salary, set
savings goals, manage debts and split bills. Users can log transactions
on the web or confirm them in a private Telegram chat. AI is optional.
DuitFlow supports Bahasa Melayu and English, with MYR and Malaysian
calendar dates in both languages.

**Landing page and PWA update, 29 December 2026.** The updated
[public demo](#explore-the-read-only-demo) shows a full monthly budget and
daily spending estimate. The landing page and Settings offer
[home screen installation](#install-duitflow). See the
[release checks](docs/STATUS.md#landing-page-monthly-demo-and-pwa--29-december-2026).

**Monthly budget update, 29 December 2026.** The monthly editor opens
directly from **Bajet**. The release uses the reviewed
`20261228000005_monthly_items` migration. See the
[monthly editor guide](#monthly-budget-notes).

**Live on Vercel Hobby:** [DuitFlow](https://duitflow-lyart.vercel.app) ·
[read-only demo](https://duitflow-lyart.vercel.app/demo).
**Phase 5 is complete.** Local/CI checks and hosted browser-to-Neon readiness
pass. The owner confirmed real GitHub sign-in/out/re-login, synthetic web CRUD,
Telegram linking and one confirmed bot expense with no duplicate on re-tap.
Bot: [@duitflow00bot](https://t.me/duitflow00bot). DeepSeek Flash is available
in Production for Telegram users who opt in from Settings. The 19 November
release includes the expanded bill schedules and Telegram finance tools.
The 24 December workspace release adds quick entry from a sentence, amount
masking, a redesigned mobile menu and 60-second recovery for the latest
web transaction deletion.

**Live since 25 December 2026.** [Planning](#planning) and
[Multi-Wallet](#multi-wallet) are available after sign-in. Wallets are
optional and default to OFF. Turn them on under **Tetapan → Multi-Wallet**.

**Live since 26 December 2026.** The [mobile dashboard](https://duitflow-lyart.vercel.app/dashboard)
has one central **+** for transactions. The form opens with the amount
field focused and categories ready to use.

**Live since 26 December 2026.** The landing page links to matching
examples in the read-only demo. The sample pay cycle, wallets, savings
goals, split bill, debts, annual totals and project use invented data
through 15 November 2026. The Telegram conversation on the landing page is
an illustration. It makes no requests to the bot or an AI service.

- [Implementation evidence and acceptance status](docs/STATUS.md)
- [Actual Vercel setup and release record](docs/VERCEL_SETUP.md)
- [Deployment plan and approval checklist](docs/DEPLOYMENT.md)
- [Specification](DUITFLOW_CODEX_SPEC.md) and [technical decisions](docs/DECISIONS.md)

## System administration

Sign in with GitHub and choose **Profil → Pentadbir sistem** to open
`/admin`. The personal dashboard stays the default. Only the single linked
GitHub account matching the server variable `SYSTEM_ADMIN_GITHUB_ID` gets
this menu and permission. Use a numeric GitHub ID in ignored `.env.local`.
An empty, invalid or unmatched value grants nobody access.

- **Ringkasan** shows account and session counts, new registrations today
  in Malaysia, linked chats, webhook activity, failed updates, AI quota
  reservations and failures. **Semak webhook** checks the configured URL
  and pending count on demand. Opening the page never calls DeepSeek.
- **AI Telegram** defaults to **Super Admin sahaja**. Only the administrator's
  linked Telegram chat is eligible. **OFF** blocks everyone, including the
  administrator. **Semua pengguna** allows any eligible linked user who
  has opted in. The bot must be active, the server configured and the user
  within quota. Each user, including the owner, must give individual consent
  in **Tetapan**. Switching modes preserves preferences and local commands.
  Previously authorized requests can incur charges. Counts are not invoices.
- Separate controls pause the bot, suspend new registrations, publish or
  withdraw a plain-text notice, or restrict the workspace to the administrator
  during maintenance. Maintenance pauses the bot and registration. Paused
  updates are acknowledged and skipped. The public demo stays read-only.
- **Pengguna** lists account names, email addresses, registration dates,
  suspension status and active web session counts. End sessions or
  suspend and restore other accounts. Super Admin retains ordinary access
  to their own finances only. The panel cannot inspect other people's
  transactions, balances, tokens or conversations.
- **Log audit** lists administrative actions and service error categories.
  See [decisions](docs/DECISIONS.md) for authorization and retention details.

## Local finance update

The [finance review](docs/FINANCE_UX_REVIEW.md) uses
`20270102000000_finance_flow`. The subsequent local changes below require
`20270102000001_monthly_limits` before a future release. This migration
has only been tested against disposable data.

- **Settings → Dashboard** lets you show the full category list (default),
  collapse it or hide it. Choose all warnings, reached limits only, or none
  separately. New and reset accounts start with all warnings. Existing
  accounts retain their saved warning setting. Hidden lists remain available
  under **Budgets → Category Limits**.
- **Categories** offers suggested icons and a manual icon and colour picker.
  **Transactions** shows 20 rows per page with totals across all matches.
- **Settings → Data & account** offers a personal reset and account
  deletion. Both require a session created within five minutes, a review
  and typed confirmation. Reset restores the initial categories and keeps
  your GitHub identity. Deletion removes your DuitFlow identity. Both
  revoke all sessions, unlink Telegram and clear financial data and AI
  preferences. CSV exports cover the ledger and tags only.

## Language options

This checkout starts in English. Choose **EN** for English or **BM** for
Bahasa Melayu. After signing in, tap your profile on mobile or use the
desktop sidebar. Public pages keep the switch in the header.
The choice stays in this browser for up to one year and applies to
the landing page, sign-in, demo and signed-in pages. The month, filters and
currency stay the same. The category editor shows the original saved name.

Telegram uses a separate preference. In a linked private chat, send
`/language en` or `/bahasa ms`, then tap **Confirm** or **Sahkan**.
Use `/language` to see both options and `/help` for examples. You can still
log `Lunch RM12` or `Makan RM12` in either mode. Reminders follow the chat
preference. New links start in English. Existing chats without an explicit
language keep their earlier Malay replies.
With **Free chat** enabled, DeepSeek interprets everyday conversation and
financial questions first. It can reply in the language of your message.
Try `mkn brp bln lps`, then `Why was that so high?` or
`Macam mana nak kurangkan sikit?`. DuitFlow keeps the month and category
locally and recalculates the answer from your records. These examples
also work with AI off. For a budget simulation, try `Can I spend on food?`
then reply `RM50`. The bot shows how the purchase would affect the budget
without creating an expense.

## Interface preview

See the [design notes and artwork](docs/DESIGN.md)
and the [mobile landing page](docs/screenshots/landing-mobile.png).

The web app follows the device theme until you choose **Mod gelap** or
**Mod terang**. The theme button sits beside the language controls.
The browser remembers your choice. Preview the
[dark dashboard](docs/screenshots/dashboard-dark-desktop.png) and
[wallet illustrations](docs/screenshots/dashboard-empty-dark.png).
While a signed-in page loads, the wallet tosses a coin between two
miniature cards. The illustration stays still with reduced motion enabled.

![DuitFlow local landing page](docs/screenshots/landing-desktop.png)

## Explore the read-only demo

Open [the live demo](https://duitflow-lyart.vercel.app/demo), or run the app and
open [the local demo](http://localhost:3000/demo). It displays
clearly labeled synthetic transactions and budgets without a database or
provider credentials. It has no session, account, write access, Telegram linking
or AI dispatch, and never reads anyone's financial records. Sign in separately
through GitHub to use the real application. The owner confirmed the production
callback and real sign-in; demo data remains separate from their account.

![Read-only synthetic demo on desktop](docs/screenshots/demo-desktop.png)

<details>
<summary>Mobile screenshot</summary>

![Read-only synthetic demo on mobile](docs/screenshots/demo-mobile.png)

</details>

The screenshots use synthetic data from the local checkout. On the landing
page, choose a month from June through November 2026 to compare the sample
totals. **Lihat demo penuh** opens the November snapshot. Its six-month
chart includes an expandable table of exact MYR values.

The November example sets aside RM 1,275.40 for commitments, RM 700 for
flexible spending and RM 450 for savings from RM 3,500 in planned pay.
The remaining RM 1,074.60 gives RM 67.16 a day over 16 days, rounded down.
Open each group to compare actual payments, expenses and goal contributions
with the plan. The separate category alert for utilities leaves the plan
unchanged. Under **Perancangan**, expand **Simpan lebihan** to see how
RM 500 of October’s surplus counted towards a savings goal.

## Install DuitFlow

Run a production build on localhost with `npm run build` and
`npm run start:local` for a disposable database, or use an HTTPS deployment
that includes this update. Open **Pasang DuitFlow** on the landing page
or in **Tetapan**.

- On Android, confirm the install prompt or use Chrome’s **Add to Home screen** menu.
- On iPhone or iPad, use Safari’s **Share → Add to Home Screen**. Enable
  **Open as Web App** when offered, then tap **Add**.
- On desktop, use the browser’s installation option where available.

The icon launches the protected dashboard. A valid session is required,
so a new installation may ask you to sign in. The app needs an internet
connection to read or save records. After the first online visit, a
failed page load can show a [retry screen](docs/screenshots/pwa-offline.png).
Reconnect and tap **Cuba lagi**. Quick entry keeps the unsent amount in the
open form if the browser reports it is offline. Submit it yourself after
reconnecting. No background sync, transaction queue or push notifications
are enabled. The service worker never saves pages or records to Cache Storage.

The worker runs in production builds only. To regenerate the wallet icons
and portrait launch screens from the existing logo, install Playwright’s
Chromium and run `npx tsx scripts/render-app-icons.tsx`.

## Review a month in the signed-in app

See the Dashboard on [desktop](docs/screenshots/finance-budget-desktop.png)
and [mobile](docs/screenshots/finance-budget-mobile.png) with synthetic records.
**Wallet balance** adds up your spending wallets. Tap the amount to view each
wallet and open its transactions. Savings wallets stay out of this total.
With an active integrated budget you’ll also see **Flexible budget left**,
**Suggested daily spend** and **Unallocated balance**, in that order.
Without a spending wallet, the budget card leads with the remaining flexible
allocation, or the unallocated balance if you have no flexible budget.
The alerts link to bills, overdue debts and category limits.
The summary separates recorded net income, income and expenses.
A smaller link under recent activity shows savings contributions. Contributions are kept separate from recorded net income.

The desktop sidebar has seven destinations, or eight with **Dompet** enabled.
In the local desktop layout, the eye, language and theme controls share
one row above your profile. Compare recent transactions with the category
breakdown beside them. When Multi-Wallet is on, up to two wallets appear
beside the daily estimate. With more wallets, open **Baki hari ini** to
see the individual links.
At widths up to 1024px, the bottom bar shows **Utama**, **Transaksi**,
**+**, **Bajet** and **Lagi**. Tap **+** from any signed-in page to add
income or spending. **Lagi** opens recurring bills, planning tools,
reports, categories, settings and, when enabled, **Dompet**.
Open your profile to sign out.

**Sembunyi amaun** masks currency figures across the signed-in interface.
The browser remembers the choice. Percentages, chart shapes, descriptions
and names remain visible. Sign out when leaving a shared device.

On compact phones **Utama** opens the dashboard. Use the arrows on **Dashboard** or **Bajet** to change
months. Select the month name to pick a year and month or choose **Bulan ini**
to return to the current month in Malaysia. The 30-day forecast covers today and
the following 29 Malaysian dates. Overdue bills are listed separately. Open **Pendapatan**,
**Perbelanjaan** or an expense category to see its records. **Semua transaksi**
shows the whole selected month. From **Bajet → Had Kategori**, use **Lihat perbelanjaan** to
check the expenses behind a category limit.

For a linked category choose **Ubah had dan amaran**. **Ikut peruntukan
bulanan** adds up all linked items and follows future edits to those
items. **Had tersendiri** sets a separate warning limit for the same
budget period. For example, a 60% warning on a RM 400 limit starts at
RM 240, even if the planned allocation is RM 500. The allocation and
daily calculation stay unchanged. Set any whole percentage from 1 to 99
(default 80). Reaching 100% always counts as reaching the limit. Switching
back to the allocation keeps the chosen percentage.

To copy limits in **Bajet → Had Kategori**, choose the destination month and open
**Salin bajet dari**. Review the previous month's limits and warning percentages,
select the categories you want and confirm the copy. Categories that already
have a budget stay as they are. DuitFlow calculates spending from the selected
month's transactions. If a selected budget changes during review, reload and
review the selection again.

**Baki bajet** subtracts spending in budgeted categories from their combined
limits. Check individual warnings even when the total is positive. Choose
**Belanja tanpa bajet** to see expenses excluded from that calculation. Open
a category to check its records or choose **Tetapkan had** to add a budget
there. Saving a limit opens its month and highlights the category.

Use **+** on mobile or **Tambah transaksi** on the desktop dashboard.
The signed-in workspace loads categories ahead of time so you can type
the amount as soon as you open the form. Saving requires a connection.
The date starts at today in Malaysia. On Dashboard and Budgets, selecting
another month sets the date to its first day. You can change it.
If you save to another month,
**Lihat bulan tersebut** opens that month's dashboard.

In the quick dialog, enter the amount and choose a frequent category.
On mobile, **Semua kategori** opens the full list. The saved category
name fills the description until you edit it. Check the date and tap
**Simpan transaksi**. A description you type stays in place when you
change the category.

You can also use **Isi dengan ayat** for one transaction such as
`Makan nasi ayam RM12 tadi`. DuitFlow prepares an editable draft
using its local parser. The draft keeps the date in the form unless the
sentence supplies a date. Expand **Projek & tag** to include optional
comma-separated tags. Review the amount, category and date, then save.

Under **Trend enam bulan**, **Perbandingan belanja** compares total
recorded spending and shows the difference in MYR and percent. For the
current month the comparison runs through the same day in both months,
capped at the end of the shorter month. Past months use full calendar
months. The comparison needs spending on both sides and skips future
months. The dashboard also highlights the largest change in MYR among
categories with spending in both periods. Select the leading category
to see its records for the selected month. A completed savings goal
appears when a web or linked Telegram goal reaches its recorded target.

On the dashboard, select the current month to see an estimated
daily allowance from your saved salary plan. Tap it to check the calculation.
Below recent activity, the two active savings goals with the highest
progress and the outstanding amounts in each debt direction link to Planning.
These sections only appear when there is data. Debt balances include split
bills and deduct recorded repayments. They stay separate from monthly net.

**Starting mid-month.** Open **Mula dengan
baki hari ini** on the current dashboard, or choose **Perancangan → Pelan
gaji → Baki hari ini**. Enter the cash available now, the next payday and
optionally what you still need to set aside, excluding scheduled bills.
Select **Simpan dan kira**. No salary history or wallet setup is needed.

- The opening amount stays out of income, expenses and wallet balances.
  Record changes from now on. Earlier entries on the starting date are
  already covered. New entries on that date count, so avoid entering
  purchases already included in the opening amount.
- The estimate deducts overdue and unpaid scheduled bills due before payday.
  Use **Rekod bayaran** when paying one. Include outstanding savings and
  other commitments in the optional amount yourself. Monthly savings and
  salary allocations are not deducted again.
- For example, RM800 available on the 15th, RM100 due in bills and RM50
  set aside leave RM650 for the 10 days before payday on the 25th, or
  RM65 per day. The dashboard and Telegram `/ramal` use this estimate.
- Start on any date after the first to see **Baki semasa** in the summary, with
  the start date and income and spending since then. For example, starting
  with RM800 and spending RM50 leaves RM750. Bills and reserves reduce the
  daily estimate only. Expand **Rekod separa bulan** to check recorded
  monthly net and open the full month's income or expense records.
- Tap the estimate to review it or restart with a corrected balance. Starting
  over preserves the ledger. The estimate expires on payday and any saved
  salary plan resumes. The current balance stays in the summary until month end,
  even if payday arrives earlier. Tap it to review or remove the starting
  balance.

Starting on the first uses the regular dashboard. The regular monthly
summary also returns automatically on the first day of the next Malaysian
month. An active estimate continues until payday.

**On payday.** The current Dashboard replaces the daily estimate with
**Lebihan sebelum gaji** when funds remain. For a 30 December start and
4 January payday, the card covers 30 December through 3 January. It excludes
payday income and spending, reserves and bills due before payday. A correction
dated inside the window can change the amount before confirmation.

Select **Urus lebihan** to review the full amount. Closing the dialog or
leaving the page keeps the choice pending, even into the next month.

- **Tambah ke bajet** adds the surplus to the open integrated budget covering
  payday, even if you decide later. The balance explanation shows
  the surplus separately. Set up or reopen that integrated plan
  first if needed.
- **Masuk tabung** credits one web or linked Telegram goal with enough room.
  See **Tabung → Sejarah simpanan lebihan** for the contribution. The regular
  monthly savings target stays intact.
- **Kekalkan dalam dompet** leaves the plan and goals unchanged.

Use **Sahkan pilihan** once. No choice creates a transaction or moves
money between accounts. Record salary separately when it arrives. Resolve
a pending surplus before starting another one-off estimate.

Tap **Baki hari ini** in the wallet section to
reveal the individual wallets. Overdue debts, budget warnings
and bills due within two days or overdue appear together. Desktop also
offers shortcuts to recent activity and spending by category or the trend.
Budgets at or over their limit appear first, followed by warnings. Select a
budget category to inspect its expenses. In **Trend enam bulan**, choose
**Belanja sahaja** to rescale the chart around expenses. Expand **Lihat angka
bulanan** to compare exact values and open a month.

**Tetapan** has shortcuts to Telegram linking and the three AI preferences.
Each section shows its own status and explains what enabling it shares.

Expand **Kalendar perbelanjaan** under recent transactions to see which days
had expenses. The calendar starts on the highest-spending day. Tap a highlighted
date or use the arrow keys, then choose **Lihat rekod** to inspect that day's
expenses.

On **Transaksi**, review the records and filters. The desktop form is next
to the list, with the amount and transaction type side by side. On mobile,
**+** opens the same dialog as on the dashboard
without leaving the filtered list. A validation error keeps the draft
in place so you can correct it.
Totals cover all matching pages. **Cari dan tapis** offers
shortcuts for today, this month and last month in Malaysia. Remove a filter
individually or use **Kosongkan penapis**. Records are grouped by Malaysian
calendar date. Open a record to check its tags and, with Multi-Wallet
enabled, the wallet before editing or confirming deletion.
The list keeps its filters and page. **Pulihkan** can restore the latest web
deletion once within 60 seconds if the category and bill schedule still allow it.

The `20261224000001_transaction_undo` migration was applied to production
on 24 December 2026. An expired snapshot is ineligible
for restoration. A later deletion replaces it or the daily cleanup removes
it in batches. See [the design decisions](docs/DECISIONS.md).

<details>
<summary>Signed-in previews with synthetic records</summary>

![Dashboard on desktop](docs/screenshots/dashboard-desktop.png)

[Laptop dashboard with wallets](docs/screenshots/dashboard-laptop.png) ·
[Desktop transaction entry](docs/screenshots/transactions-desktop.png)

[Mobile dashboard](docs/screenshots/dashboard-mobile.png) ·
[More menu](docs/screenshots/more-mobile.png) ·
[Adding a transaction on mobile](docs/screenshots/quick-entry-mobile.png)

[Reviewing limits before copying on desktop](docs/screenshots/budget-copy-desktop.png) ·
[Category limits on mobile](docs/screenshots/budgets-mobile.png)

![Spending calendar on desktop](docs/screenshots/calendar-desktop.png)

![Filtered records on desktop](docs/screenshots/filtered-desktop.png)

![Spending calendar on mobile](docs/screenshots/calendar-mobile.png)
![Filtered records on mobile](docs/screenshots/filtered-mobile.png)

</details>

## Run locally

Use Node 24 LTS and npm. Node 26 is also supported for local development.

For this checkout's **isolated manual check** with the existing localhost
GitHub OAuth configuration, run `npm run build`, then `npm run start:local`
and open [localhost:3000](http://localhost:3000). This uses a fresh in-memory
database and a temporary session secret. It disables Telegram and DeepSeek
network access, even if a key is configured in `.env`. **All local records
and settings disappear when the process exits.** Use synthetic examples.
The regular development and migration commands below use the configured
database, which can be a live deployment.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). The landing page and `/demo` work
without credentials; builds and automated tests need no real provider keys.
For authenticated finance, follow [the setup guide](docs/SETUP.md):

```sh
npm run setup:init
# Save approved database/GitHub OAuth configuration in ignored .env.
npm run setup:check
npm run db:validate
npm run db:deploy
npm run db:status
npm run dev
```

`setup:check` validates formats without printing secrets; it does not verify
provider credentials or connectivity. Never paste credentials into chat or Git.
This workspace's Neon Free database and real local GitHub OAuth were configured
and verified in Phase 1; preserve them. A new environment needs its own approved
configuration. Authentication is **Better Auth, GitHub OAuth only, and database
sessions**: see [the auth decision](docs/AUTH_PROPOSAL.md) and
[Neon evidence](docs/NEON_SETUP.md).

## Multi-Wallet

Open **Tetapan → Multi-Wallet** and turn the switch ON. Each user starts
with it OFF. Add a wallet such as Maybank, TNG or Cash and enter its
starting balance in MYR. The first wallet becomes the default. You can
change it under **Dompet → Urus dompet**.

- Choose a wallet for income, expenses, bills, loans and repayments. Try
  `Makan RM12 guna TNG` in quick entry or a linked Telegram chat. Review
  the draft before saving. See [Telegram examples](docs/TELEGRAM_SETUP.md#manual-wallets).
- Open **Dompet** to see balances through today. Only assigned entries
  count. Starting balances, transfers, adjustments, loans and repayments
  stay separate from income and expense reports.
- Use **Rekod pindahan** to record a transfer between wallets. Use **Semak
  dan laraskan baki** to reconcile a wallet with your own records. Review
  the before and after amounts first. DuitFlow never accesses a bank or
  moves money. Salary allocations and starting goal balances are references.
- If your current balance includes today's pay, tick **Already included in
  opening balance** on that income record. Earlier dates automatically
  affect reports only for a wallet created with **Current balance**.
- In **Planning → Savings goals**, record a deposit against a goal or use
  **Record savings without a goal**. Choose a source wallet and an external
  destination such as ASB, another wallet, or a matching existing transfer.
  Tracking alone leaves wallets unchanged. A savings-only wallet stays
  outside spending cash. Undo from contribution history. A linked existing
  transfer survives reversal.
- Switch OFF to hide wallets. Existing links survive renaming a salary
  allocation while wallets are hidden. New transactions have no wallet.
  Re-enable to see the balances again. Assign older entries
  in the transaction editor only if the starting balance excludes them.

## Planning

Use **Bajet** for your monthly plan. For the other tools open **Perancangan**
in the desktop sidebar or select a tool under **Lagi** on mobile.
The pages require a signed-in session. They use Malaysian dates and MYR.
The public demo has no access to these tools.
[Preview the debt tracker with synthetic records](docs/screenshots/planning-debts-desktop.png).

| Tool | How to use it |
| --- | --- |
| [Bajet Bulanan](#monthly-budget-notes) | Type or paste a plan. Keep a private checklist or link a month to dashboard estimates, payments, reports and Telegram. |
| Hutang & piutang | Choose who owes whom, enter the original amount, and optionally set a due date and request a Telegram reminder. Record partial payments and review the remaining amount and history. |
| Pecah bil | Enter a bill you paid and up to 20 other people. Review equal shares before saving. Each friend gets a receivable. Pick a category to record just your own share as an expense. If you already entered the full bill, edit that entry instead. |
| Tabung | Set a target, amount saved and optional monthly contribution. Add contributions or edit the total. Web and Telegram goals with the same name count separately. Web goals survive unlinking. Choosing Telegram stores the goal in the linked profile, which is deleted on unlink. |
| Budgets → Income & payday | Set a monthly payday, take-home salary and extra amounts still to reserve. Review recorded expenses, outstanding bills, savings and daily allowance. Reduce manual reserves as you spend. |
| Laporan tahunan | Select a year to see monthly income, expenses and net, category totals and net as a percentage of income. Open a month or category for its transactions. The selected year follows you to **Import & eksport**. |
| Projek & tag | Add up to eight comma-separated tags in the transaction form or editor. A tag groups records across dates. Rename or remove tags and open the filtered ledger. |
| Import & eksport | Download a template or export transactions for one year or all years. Review a UTF-8 CSV of up to 500 records and 400 KB before confirming an import. |

### Monthly budget notes

Open **Bajet → Bajet Bulanan** on desktop or mobile. Type a name and
amount and choose **Simpan bajet**. Take-home pay, sources and group
headings are optional. Press Enter after an amount to start a new line.
**Had Kategori** opens category limits and warnings for the selected month.
**Sejarah Bulanan** opens saved plans, including private and closed months.
Old links to the monthly planning tab redirect to the selected budget.

[Start on a phone](docs/screenshots/monthly-items-mobile.png) ·
[Set up a bill](docs/screenshots/monthly-bill-mobile.png) ·
[Review a saved budget on desktop](docs/screenshots/monthly-items-desktop.png)

- **⋯** opens item options. Choose the type or move the item to a new or
  existing group. Choose **Tanpa kumpulan** to take it out. Removing a
  heading keeps its items, receipts and individual links. The confirmation
  explains when shared category tracking will stop.
- New months start in **Bersepadu**. Save a standalone item, accept a
  **Cadangan** beside the row, or choose an existing bill, expense category,
  outgoing debt or savings goal. Selecting a bill from an empty row fills
  in its name and regular amount. You can keep a different monthly amount.
- To create a source in the same draft, open **⋯ → Sambungkan item**.
  **Jadikan bil berulang** uses the item's name and amount. For names like
  **Internet** or **Bil air**, this shortcut can also appear below the item.
  Review the category, frequency and first due date within the selected month.
  **Kategori baharu** adds an expense category. **Tabung baharu** creates
  a web savings goal with a target and the item amount as its monthly plan.
  New sources have no wallet assigned. You can set one on their own pages.
  **Guna dalam draf** stages the choice. **Simpan bajet** saves the plan
  and creates the requested records together. It never posts a payment.

**Tampal dari Notes → Semak nota** reads up to 24,000 characters in the
browser. Use one item per line, for example

```text
BAJET MAC 2028
Gaji bersih RM 3,500
Makan RM 400
🏠 Rumah
- Sewa RM 850
- Air RM 32.50
💰 Simpanan
- Tabung buku RM 120
```

Check the month and preview. **Guna dalam draf** appends items and uses
the pasted salary if supplied. Original notes stay in memory. Printed totals
are ignored. Edit up to 40 groups and 200 items, then choose **Simpan bajet**
to keep the changes or **Batal** to discard them. In an empty month, copying
the previous month resets checkmarks and receipt links. Review the copied
mode and source selections before saving. Pasting an existing item with the
same group, name and amount asks for confirmation.

Both Save buttons stay inactive until there is a complete, changed plan.
Switching months, adding a blank line, restoring the original values or
typing the same amount with different formatting leaves a clean plan
unchanged. A named new group needs at least one item. Clearing a saved
budget replaces Save with **Padam bajet** and asks for confirmation.

When you use a month arrow, the month picker or another page link with
unsaved changes, choose **Teruskan menyunting** to stay or **Teruskan
tanpa simpan** to discard the changes. **Simpan dan teruskan** is available
for complete edits. A failed save keeps the draft and any open note review
on the current month. Refreshing or closing a tab may show the browser's
own warning for unsaved changes.

Checkmarks track the planned amounts. They never move money or create
ledger entries. Choose **Sambungkan** beside the group type, then
**Jejak belanja kumpulan** to compare expenses from one category. Leave
**Manual (tanpa pautan)** selected for a standalone list. Use **Guna dalam
draf** to apply your choices, then **Simpan bajet** to save the month.
**Batal**, Escape and the close button discard only the dialog edits.
After saving, use **Rekod bayaran** to link a
same-amount expense from that month or confirm a new expense. Linked
expenses count in their own group only. Unlinking keeps the transaction.
**Manual** remains available for private notes. Existing months keep their
saved mode. Manual leaves dashboard
and Telegram forecasts alone. Switching back to Manual pauses source
links and keeps all real transactions, repayments and goal balances.

#### Integrated monthly plans

**Budget periods.** Open **Bajet**, select
the saved month, then use **Bersepadu → Tempoh bajet**. Existing plans
use **Bulan kalendar**. To follow salary dates, select **Kitaran gaji**,
enter **Tarikh mula gaji** and **Tarikh gaji seterusnya**, check the date
range and spending preview, then save. A date change keeps the existing
salary, items, amounts, groups, payment links and checkmarks. Use the same
control to switch back.

| Budget label | Starting payday | Next payday | Spending included |
| --- | --- | --- | --- |
| January 2027 | 4 Jan | 4 Feb | 4 Jan – 3 Feb |
| February 2027 | 4 Feb | 1 Mar | 4 Feb – 28 Feb |

With a starting balance through 3 January, purchases on 1–3 January reduce
that balance and appear in the January ledger. The January pay cycle starts
on 4 January. The first day of the next cycle belongs to that cycle alone.
The Dashboard and budget editor follow the active plan when opened without
a specific month. On the Dashboard, **Kitaran gaji aktif** shows the current
cycle dates and days left. **Bajet bersepadu** keeps the saved budget name
and date range, even if the calendar filter has moved into the next month.
The Dashboard's transaction calendar, income, expenses,
monthly reports and independent category limits keep calendar dates.

Use the pencil (**Ubah tarikh gaji**) on the Dashboard to reschedule. The
**Gaji dah masuk** shortcut appears during the three Malaysian dates before
payday, such as 1–3 January for a 4 January payday. For an earlier arrival,
tap the pencil, then **Gaji masuk awal?** to select today as the starting
or next payday. Review any change to an adjoining budget or
the starting balance cutoff before confirming. Reopen closed periods first.
Changing dates does not record income. Enter the actual salary separately.
**Semak lebihan** opens the review for an ended cycle. New goal deposits
follow their recorded date. Older savings totals without day-level records
stay under the original month.

Use **⋯** for a single item. To edit several named group items in
**Bersepadu**, open **Shared category** on the group. Accept **Cadangan** or select an expense
category, recurring bill, outgoing debt or savings goal for each item.
Multiple items can share a category. Its transactions fill the items in order,
and **Had Kategori** shows their combined allocation. Link a distinct bill
or debt to each item when you want to track each payment by its source.
Expense items without their own selection follow the group category when set
(**Ikut kategori kumpulan**). Savings items can link to goals.
The number on the button counts active selections for that group.
A suggestion has no effect on its own.
Unlinked items can remain a checklist. For a recorded payment, select its
source or link the receipt so it can be identified within the plan.

- **Dashboard**, **Bajet Bulanan**, category budgets, the salary view and
  Telegram share three totals for an integrated month. **Komitmen tetap**
  shows payments and unpaid fixed items. **Bajet fleksibel** shows spending
  and the remaining allocation for everyday items such as Makan and Transport.
  **Simpanan** shows the target, recorded contributions and amount left to save.
  Expand **Laporan bulanan** for unpaid items, flexible balances and an
  income and spending comparison.
  **Laporan tahunan** links to each integrated month. Set a regular salary
  and payday under **Income & payday**. A new integrated draft suggests both.
  A previous cycle's closing payday or an agreed opening payday takes
  priority for the start. A payday on the 31st moves to the last day of
  shorter months and returns to the 31st where possible. You can choose
  a calendar month, adjust the dates, enter a different salary or clear
  it to use recorded income. Saving a budget never records income.
  A saved month keeps its own values when the regular settings change,
  including the previous salary for older plans with implicit inheritance.
  To update a saved month, apply the regular salary or dates in the editor,
  review affected neighbours and save. Closed budgets must be reopened first.
- **Dashboard** shows the daily amount funded by recorded income and carry
  after commitments and savings. It reserves outstanding unlinked bills,
  caps spending at the remaining flexible budget when one exists, and
  divides by remaining days including today, rounding down to the sen.
  A separate payday balance takes priority when active. Expand **Balance
  breakdown** to check the daily calculation. **Unallocated balance** is
  the smaller of projected free funds and the recorded balance after
  commitments, with a minimum of zero. It excludes the remaining flexible
  allocation. Closed months show their reviewed closing balance.
- On a phone, **Lihat pecahan bajet** expands the three-row summary to show
  unpaid amounts, remaining allocations and adjustments. Desktop shows
  these details by default. **Item bajet** collapses or expands the list.
  Lists with more than five standalone items or group headings combined
  start collapsed. Tap a group to expand it. Each row shows planned and recorded amounts
  and the difference. **Hampir habis** uses the linked category's warning
  percentage against the individual flexible item. The default is 80%.
  Tap the item for payment, goal contribution or transaction options.
  **Ubah item** edits its name and planned amount, leaving its source,
  group and receipts intact. Use **Ubah dalam Bajet Bulanan** to change
  a link. Closed months have no quick edit or payment controls.
- **Agihan kategori** shows how much category spending went to each item.
  For example, with Loan 1 at RM 100 and Loan 2 at RM 150, RM 125 of
  spending fills Loan 1 and uses RM 25 of Loan 2. **Catat belanja**
  preselects the category and suggests the item name. The allocation
  still follows item order even when the description mentions Loan 2.
- **Baki bebas dijangka** starts with salary and any free carry, less fixed
  commitments, flexible budgets and this month's savings allocation.
  A savings target carried from the last close is already funded separately.
  Savings from settled fixed bills increase it. Excess costs, amounts still
  due above the plan and unallocated outflows reduce it. Spending RM 18
  from an RM 75 food allocation leaves RM 57 for food. The free amount
  stays the same. The daily estimate covers today through month-end in
  Malaysia. An active **Baki hari ini** window takes priority for daily
  guidance. Recorded net still comes from ledger entries.
- Each receipt is allocated first, then linked bills, then remaining
  category spending. Group categories fill unlinked items in order. An
  explicit category budget takes priority in category views and alerts.
  Otherwise the linked category uses the allocation or a custom limit for
  the budget's dates. Neither creates an extra salary deduction. A confirmed
  Telegram amount change updates the same linked limit and preserves its
  warning percentage. Use the web editor to restore automatic tracking.
- Confirm bill payments, partial debt payments or goal deposits only
  once. Full settlement posts one expense or reuses an explicitly reviewed
  match, then advances the schedule. A repayment
  reduces the debt. A deposit increases the goal. No bank transfers occur.
  Only confirmed contributions tracked since this release count for goals.
  Opening balances and old deposits are excluded.
- In the linked private chat try `/komitmen`, `/monthly YYYY-MM`,
  `/budget`, `/report` and `/ramal`. Ask “Berapa baki fleksibel aku?”
  to check the remaining allocation. Manual notes stay out of Telegram replies.

#### Bill settlement and month end

- In **Sambungkan**, choose **Ikut amaun bil** to update the draft or
  **Kekalkan bajet** to keep the original allocation. Types live under
  **Jenis**. Bills and debts are fixed, savings stay separate and category
  allocations default to flexible. A fixed category can be explicitly
  finished after spending. Checkmarks alone never create money movements.
- Enter the amount actually paid under **Rekod bayaran**. A one-time
  discount settles the current bill and preserves the regular price.
  A partial payment leaves the schedule open and the remainder due.
  **Harga baharu kekal** also changes the recurring price, so choose this
  only for a lasting change. The final amount can exceed the allocation.
  The Dashboard counts recorded amounts under **Sudah dibayar**. It shows
  unused settled amounts and caps safe spending at the smaller of the
  uncommitted plan and available recorded income after reservations.
- Bill allocation uses the due month when linked. Wallets and transaction
  reports use the payment date. A similar expense can be reviewed on the
  web and reused if it is unlinked and in the same wallet. Exact active
  bill names prompt review for single expenses in the web form and bot.
  Telegram asks for explicit approval after selecting a settlement reason.
  Ask “Berapa boleh makan sehari?” for the active category's daily amount.
- In an empty month, **Sediakan bajet bulan ini** offers items from the
  previous month, active bills and instalments due in the chosen period,
  and savings goals with monthly targets. Review the selection and any
  changed bill amounts. Completed, inactive and off-schedule links are
  skipped by default. Checkmarks and payment receipts start fresh.
- Choose **Tutup bulan** on a saved past integrated plan to review
  **Boleh diperuntukkan**. The calculation releases unused flexible
  allocations while protecting outstanding commitments and planned savings.
  Recorded funds and the plan both limit the amount. Keeping it free,
  carrying it forward or earmarking it for next month's savings changes
  the plan only.
- To record a contribution, choose **Simpan lebihan** on the Dashboard for
  that past month or under **Tutup bulan → Gunakan lebihan**. Select a web
  or linked Telegram goal. Enter an amount or pick 25%, 50%, 75% or **Semua**.
  Review the remaining goal capacity and decide whether to carry the rest
  forward. For example, saving RM 500 of RM 850 leaves RM 350 to carry
  or keep free. **Sahkan simpanan** credits the goal and closes the month.
  No bank transfer, wallet movement or ledger transaction occurs.
- See **Perancangan → Tabung → Sejarah simpanan lebihan** for the recorded
  amounts. Reopen closed months starting with the latest to change what
  happens to the remainder. Confirmed contributions stay recorded and
  reduce the amount available on the next review. Clearing Telegram data
  removes the goal link from this history. A changed closing balance is
  flagged for review.
- Idle visible dashboard and monthly views request fresh data on focus and
  once per minute. Refresh waits during draft edits and open dialogs.

### CSV format

Use the columns `date,type,amount,category,description,tags` in that order.
The tags column is optional. With wallets enabled, exports and the
template append `wallet` after `tags`. Use an existing name or leave it
blank and optionally choose a fallback during import. Dates use `YYYY-MM-DD`. Use `INCOME` or
`EXPENSE`, a positive amount, and an existing category's original name
for that direction. Quote cells containing commas or newlines and double
embedded quotation marks. A repeated date, type, amount and case-insensitive
description is skipped even when the category or tags differ. With
wallets enabled the wallet must also match. Telegram uses the same fields
and asks for extra confirmation on a match. Review the
preview for legitimate repeats. Fix invalid rows and upload again.
Large exports must be split to meet import limits.

Exports include full amounts even with privacy mode on. Store them securely.
The CSV covers transaction values, tags and optional wallet names. It
cannot restore IDs, sources, payment links, bill schedules, goals, debts,
budgets, opening balances, transfers, corrections or settings.

## Features

| Area | Behavior |
| --- | --- |
| Authentication | Real GitHub sign-in/out; signed database sessions; independent page/action/API/DAL checks |
| Transactions | Income/expense CRUD, date/category/type/description filters, matching totals and bounded pagination |
| Categories | Personal defaults, atomic signup seeding, owner/type constraints and in-use deletion protection |
| Dashboard | Server-computed monthly totals, spending calendar, category breakdown, recent records and six-month trend |
| Budgets | Monthly items and optional groups, bills and savings links, history, category limits and configurable warnings |
| Bills | Monthly, yearly, one-off and installment schedules, a 30-day forecast, and atomic expense recording |
| Telegram | Private-chat linking, confirmed transaction edits and undo, budget limits, recent-record references, spending comparisons, reminders and weekly summaries |
| Optional AI | Consent off by default; bounded extraction, fixed scoped queries, Postgres caps and deterministic fallback |
| Public demo | Immutable synthetic snapshot isolated from real accounts and provider calls |

Recorded net means income minus recorded expenses for the selected period.
On mobile, tap the bill shortcut under the dashboard summary or choose
**Lagi → Bil berulang**. On desktop, open **Bil**. The list shows overdue,
scheduled, paused and completed bills.
Use a distinct name for each active bill, ignoring letter case. If older bills
share a name, use the web list to rename one or select a specific bill.
The dashboard shows a 30-day forecast with a link to the bill list.
Choose variable pricing for PayLater or utilities. Enter an estimate and
save each statement by due date. You can skip the next date or end a series.
After confirming a payment, review the next bill in place or open the
transaction. Each payment needs its own confirmation.
**Rekod bayaran**
prefills the bill's name, amount, and today's payment date. Confirming records
the actual expense and advances or completes the schedule. Planned bills
stay out of spending totals until a payment is confirmed. In this checkout,
actual payments and edits to payment dates cannot be later than today in
Malaysia. If a transaction changed in another tab or on Telegram, reload
and review it before saving or deleting.

Money accepts `RM12`, `RM1,200.50`, `12 ringgit 50 sen`, `1.2k` and `50 sen`.
Zero, negatives, ambiguous precision and amounts above RM10,000,000 are rejected.
Money stays Decimal on the server and strings on the client. `occurredOn` is a
Malaysian local DATE; month ranges exclude the next month's first day. Audit
timestamps use UTC.

## Architecture

```mermaid
flowchart TD
  Demo["Public /demo · synthetic snapshot"] --> Views["Shared display components"]
  Browser["Authenticated Next.js UI"] --> Web["Session checks · actions · scoped DAL"]
  GitHub["GitHub OAuth"] --> Sessions["Better Auth · database sessions"]
  Sessions --> Web
  Telegram["Telegram private chat"] --> Hook["Secret + size + schema checks · update leases"]
  Hook --> Bot["Live connection checks · scoped bot DAL"]
  Bot -->|Eligible messages with consent| AI["DeepSeek Flash · interpret intent"]
  AI --> Validate["Validate response and bind user-supplied values"]
  Validate -->|Free chat only| Chat["Filtered general reply"]
  Validate -->|Financial intent| Rules["DuitFlow rules · dates, categories and Decimal amounts"]
  Bot -->|Commands, drafts, AI off or unavailable| Rules
  Rules --> Pending["Clarify or Sahkan/Batal · atomic approval"]
  Rules --> Query["Fixed read operations · DB-rendered answers"]
  Pending --> DB["Prisma · Neon PostgreSQL"]
  Query --> DB
  Web --> DB
```

Every user-owned DAL entry requires `userId` and independently verifies its
identity boundary. Web requests verify real sessions; bot operations recheck the
persisted private-chat connection under a user lock. Layout protection alone is
insufficient. Authenticated finance results have no shared cache. AI cannot
authorize writes, choose identities, generate SQL or invent financial totals.

```text
src/app/                 Landing, demo, auth, finance, Settings and API routes
src/components/          Accessible auth, finance and Telegram UI
src/lib/auth/            Better Auth, sessions and scoped profile access
src/lib/finance/         Scoped DAL, Decimal money, dates and aggregates
src/lib/telegram/        Parser, transport, connection DAL and retry state
src/lib/ai/              Optional adapter, validation, consent and fixed answers
src/lib/demo/            Synthetic public demo data only
src/lib/i18n/            Web and Telegram messages, language preferences and display labels
prisma/migrations/       Reviewed, append-only SQL migrations
scripts/                Setup and verification utilities
tests/                  Unit, disposable DB integration, browser and golden cases
docs/                   Setup, approval plans, evidence and screenshots
```

## Configuration and database workflow

Use [.env.example](.env.example). Values belong in ignored `.env` or separately
approved hosting secret storage. Only `NEXT_PUBLIC_APP_URL` is intended to be
public; keep keys and connection strings server-side.

| Variables | Purpose |
| --- | --- |
| `DATABASE_URL` | Pooled runtime PostgreSQL URL, with TLS |
| `DATABASE_URL_UNPOOLED` or `DIRECT_URL` | Direct migration URL; first name takes precedence |
| `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` | Strong secret and exact app origin |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | Approved GitHub OAuth app |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `TELEGRAM_BOT_USERNAME` | Optional bot; configure all three after approval |
| `CRON_SECRET` | Separate server-only secret of at least 32 characters for Telegram notification checks |
| `AI_PROVIDER` | Defaults to `deterministic`. DeepSeek settings are in [AI_SETUP.md](docs/AI_SETUP.md) |
| `NEXT_PUBLIC_APP_URL`, `APP_TIMEZONE`, `APP_CURRENCY` | App URL, `Asia/Kuala_Lumpur`, `MYR` |

Prisma 7.10 uses `prisma7.config.ts`. The app uses pooled `DATABASE_URL`;
migrations prefer `DATABASE_URL_UNPOOLED`, falling back to `DIRECT_URL`.
Builds do not connect to a database. There is no public/shared database fallback.
Keep the existing `neon.ts` and agent configuration.

```sh
npm run db:generate
npm run db:validate
# Future changes: disposable development DB, never reset real records.
npm run db:migrate -- --name descriptive_name
# Review SQL, then apply reviewed migrations to the intended DB.
npm run db:deploy
npm run db:status
```

Preserve SQL money/period checks, category owner/type keys, the pending-action
partial index and User INSERT seed trigger. Drafting migrations may need a
shadow DB. Never accept a reset of real data or bypass migrations with `db push`.
Live checks are separate from automated tests and need their authorization:

```sh
npm run db:preflight
npm run verify:neon
# After npm run build and npm start:
npm run verify:app
```

`verify:neon` rolls back all synthetic writes. `verify:app` checks readiness and
anonymous denial; it does not perform real OAuth consent or bot delivery.

## Telegram and optional AI

### Assistant changes in the local checkout, 26 December 2026

In a linked private chat, try a sequence like `Brp aku spend utk mkn guna TNG bln ni?`
→ `Bln lps plak?` → `Maybank pula?` → `Yang paling mahal?`. With those two
wallets enabled, the bot can change the period, switch the wallet and show
the largest matching purchase. A short category reply can narrow the same
search. Try `Kopi RM6 guna TNG #Trip` followed by `Eh pakai Maybank instead`
to review a correction. The earlier confirmation button expires.

The opted-in assistant can combine related checks such as “How are my goals
doing and does anyone owe me money?” It can also explain general concepts
with Free chat. DuitFlow calculates financial results from the linked account.
Only a confirmation button saves a proposed change. File exchange and recording
a group split remain in the web app. See the [conversation guide](docs/TELEGRAM_SETUP.md#conversations-in-the-local-checkout)
and [AI permissions and live checks](docs/AI_SETUP.md). Production release
and verification are recorded in [STATUS.md](docs/STATUS.md).

### Everyday Malay, English and mixed messages

In a [private chat with DuitFlow](https://t.me/duitflow00bot), send each
example separately. The examples below work with AI off.

| Message | What happens |
| --- | --- |
| `Smlm beli 2 bungkus nasi RM10 pastu LRT 3.20` | Previews two expenses for yesterday. The quantity stays in the description. |
| `Yang kedua tukar jadi RM4` | Revises only the second item and replaces the earlier buttons. |
| `Dpt gaji RM2.5k` | Previews RM2,500 of salary income. |
| `Brp aku spend utk mkn minggu ni` → `Transport pulak?` | Switches the category while keeping the same Malaysian week. |
| `Duit aku bocor kat mana bln ni?` | Ranks the largest spending categories this month. |
| `Set my food budget to RM400 next month` | Previews a limit for next month. |
| `When is my Internet bill due?` | Looks up the linked user's matching bill. |
| `Apa tu bajet?` | Explains how a DuitFlow budget works. |

Use `DD/MM/YYYY` or `YYYY-MM-DD` for a particular date. A month name in
`bulan Januari` uses the current Malaysian year. Add the year to specify
another one, as in `December 2026`. Reply with a category name or an alias
like `food`. Only the confirmation button saves a change. `/cancel` clears
the temporary conversation, including any pending draft. For open-ended
general questions, Free chat is a separate opt-in in Settings.

**Telegram additions and reliability fixes, 16 December.** Apply
`20261216000000_telegram_pending_order` and `20261216000001_spending_alerts`
before deploying this checkout. `/amaran on` opts into the existing daily
scan after confirmation. A recurring expense description or category must
rise by both RM50 and 50% over the same number of days last month. The
largest qualifying increase can trigger one alert per month. `/amaran off`
stops it. `/carta YYYY-MM` sends a protected PNG and a text summary.

Try `Bro aku rasa nak beli PS5 lah`, `Dalam 2.3k kot`, then `12 bulan`.
The proposed plan keeps other savings goals separate. Review up to eight
goals with `/tabung`. Use `Tambah RM50 ke tabung PS5` to add to the saved
amount. `Dah simpan RM50 untuk PS5` sets the total. No funds move.

**Telegram planning is live.** Use `/memori` to inspect or manage persistent
preferences and `/ramal` for a daily spending estimate. Try `Gaji aku masuk
setiap 25 hari bulan`, `Aku nak kumpul RM5000 untuk kahwin`, `Dah simpan RM800`
and `Simpan RM300 sebulan`, confirming each in turn. Then ask `Bila boleh
capai sasaran?`. `Padam semua memori` clears planning preferences after
confirmation. `/cancel` clears temporary context. Removing the Telegram link
deletes both. Only the chosen style can accompany free chat as an additional
saved preference.

The local follow-up fix adds `Total untuk tahun ni` for recorded year-to-date
figures and an interactive **Edit** menu. Select **Amaun** and reply with
the amount alone. See [release status](docs/STATUS.md) for what is live.
You can also send `Eh silap, RM25 sebenarnya` or `Edit 2 RM25`.
Review the new preview. Edits keep the original ten-minute deadline.
Matching transactions require **Sahkan juga**. If the warning changes, use
the button on the new preview. A late or retried `/cancel` cannot clear a newer proposal.
Use `/undo` to preview deletion of the most recently entered transaction.

[Open the Malay Notepad guide](docs/DUITFLOW_TELEGRAM.txt) for setup, examples
and the confirmation flow. In the local version, try
`Kalau aku beli kasut RM300, cukup tak duit sampai hujung bulan?`, then
`Kalau RM150 pula?` to compare scenarios. Or ask `Susun bajet ikut tiga bulan
lepas` and reply `Ikut cadangan tadi` for a preview of the first category.
Only **Sahkan** applies a change.

Follow [Telegram setup](docs/TELEGRAM_SETUP.md) after provider setup is approved.
Settings generates a ten-minute link. Open it in Telegram and enter the bot's
code in signed-in Settings to activate the connection. Unlinking invalidates
pending links and proposals. Only linked private-chat users can query records.

### Account conversations in the local checkout

Ask `How am I doing?` for recorded income, spending, budget warnings and
upcoming or overdue bills. `Berapa baki hari ini?` shows today's recorded net.
After `/bills`, `Dah bayar bil 2` previews the listed amount for the second bill;
`Dah bayar bil 2 RM85` specifies a different amount. Use a currency unit in
planning questions, for example `Kalau beli 50 sen, cukup sampai gaji?`.
To find and correct an entry, try this sequence.

| Message | Result |
| --- | --- |
| `How much did I spend at Grab last week?` | Searches expense descriptions for Grab during the previous Malaysian Monday–Sunday week |
| `Yang paling mahal?` | Ranks the same matches by amount |
| `Bulan lepas pula?` | Changes the period and keeps the subject and sort order |
| `Ubah kategori transaksi 1 ke Pengangkutan` | Previews a category change for the first match in the latest list |
| `Padam transaksi 1` | Previews removal of one record |

The search shows up to five numbered entries. Counts, totals and average
transaction amounts cover all matches by direction. Try `Cari transaksi kopi
2026-11-01 hingga 2026-11-15` for an inclusive range. Without a date the search
uses the current Malaysian month. The linked chat can reuse search filters and
numbered references for ten minutes by default. Use `/cancel` to clear them.

Use `/kategori` to see your categories. More examples are in
[the Telegram guide](docs/TELEGRAM_SETUP.md#account-management-in-the-local-checkout).
These additions are local. The production release is recorded separately.

### Existing Telegram features

You can chat in casual Malay and English:

- `Hari ini saya isi minyak RM60 dan bayar tol RM8` proposes two expenses in
  one confirmation.
- `Aku dapat duit poket daripada abang` asks for the missing amount.
- `Berapa aku spend bulan ni?` reads the total from your recorded expenses.
- `Bagi report perbelanjaan aku bulan ni` shows the total and category breakdown.
- With DeepSeek enabled, `Duit aku bocor kat mana bulan ni?` and
  `Kategori apa paling banyak aku spend?` both show ranked spending categories.
  Follow with `Kalau bulan lepas?` to see the same answer for the previous month.
- `Tukar tol tadi kepada RM10` finds matching transactions dated today in
  Malaysia and previews the old and new amounts. Reply `yang kedua` if the bot
  lists several matches. `Undo catatan terakhir` previews removal of the most
  recently recorded transaction across web and Telegram.
- `Bajet makan bulan depan RM400` previews a new limit or shows the old and new
  limits for that category and Malaysian month.
- `Kenapa belanja aku naik?` compares the same number of elapsed calendar days
  this month and last month. It shows contributing categories, sample ledger
  entries, and a separate suggestion for reviewing spending.
- `Analisis kewangan aku bulan ni` summarizes recorded income, spending,
  budget warnings and how spending changed against the same days last month.
  Follow with `Kalau bulan lepas?` or `Ada cadangan?`.
- `Trend belanja tiga bulan` shows monthly spending. `Boleh spend RM100 untuk
  makan?` checks the effect on the selected category's budget. Follow with
  `Kalau RM50 pula?` to try a different amount.
- `Ada bil kena bayar tak?` lists overdue bills and bills due within 30 days.
- `Bil terdekat apa?` shows the next active bill due today or later.
- `Bil tiket RM70 sekali bayar 2026-11-20` adds a one-off schedule.
  `Ansuran laptop RM100 6 kali bayar pada 2026-11-30` adds a counted schedule.
  Use `hingga 2027-04-30` in place of the count to set an end date.
  `Ansuran seterusnya` and `Status ansuran laptop` show dates and progress.
  Web and Telegram use the same schedule. Confirming a payment records the
  expense and advances or completes the bill in one database transaction.
- `Dah bayar bil yang tadi` uses the bill just shown in that chat. `Transaksi tu`
  and `yang kedua` work with recent numbered results when the reference is
  unambiguous. The context lasts 10 minutes and `/cancel` clears it. When more
  than one record fits, the bot asks you to choose.

Only **Sahkan** saves a proposal. Commands include `/start`, `/help`, `/link`,
`/balance`, `/budget`, `/report`, `/bills`, `/peringatan`, `/mingguan`
and `/cancel`. Add `YYYY-MM`
after `/balance`, `/budget`, or `/report` to choose a month.

Undo of a tracked bill payment removes the expense and reopens its due date in
the same transaction. It requires the bill version from that payment. Records
from before the payment-tracking migration have no reliable bill association,
so Telegram declines undo for those legacy records.

### Optional Telegram notifications

Preferences default off. Telegram shows the proposed change before saving it.

| Command | Effect |
| --- | --- |
| `/peringatan bil 3` | Remind once per due date, up to 3 days ahead. Set 0–30 days |
| `/peringatan bajet 80` | Opt into one reminder per budget period. Set the default from 1 to 100%. A warning saved for a linked monthly category takes priority. |
| `/peringatan bil off`, `/peringatan bajet off`, `/peringatan off` | Stop one or both reminders |
| `/mingguan Isnin` | Choose a Malay weekday for one summary per week |
| `/mingguan off` | Stop weekly summaries |

The summary covers the last complete Monday–Sunday week, the highest expense
category, current monthly budget balances and bills due in the next seven days.
Vercel Hobby runs one daily check in the 9:00–9:59 a.m. Malaysia window. A
missed weekly run can catch up later in that same week. PostgreSQL claims each
delivery before sending. An explicit Telegram rate-limit rejection can be
retried on a later invocation while it is still eligible. An uncertain timeout
or interrupted send can leave a message undelivered. Telegram's Bot API has no
deduplication key for `sendMessage`. [Vercel Cron limits](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing) · [Telegram Bot API](https://core.telegram.org/bots/api#sendmessage)

Secret checks precede parsing. DONE updates deduplicate; failed/stale leases
retry; active leases return retryable 503 without duplicate work. Stable action
IDs and atomic approval prevent duplicate transactions. Telegram calls have
four-second deadlines; optional AI has five seconds; the route declares 30
seconds. Processing finishes before HTTP success; `after()` only cleans up.
Replies may be uncertain or repeat after a network timeout while writes remain
idempotent.

Enable **Tafsiran mesej Telegram oleh DeepSeek** in **Tetapan**. It defaults off
for every account, including prior category-only opt-ins. With this basic
permission, clear requests and commands run locally. DeepSeek Flash can interpret unclear financial questions,
follow-ups, bill lookups, completed bill payments and transaction entries.
It returns a structured function choice. DuitFlow matches records and categories,
resolves dates in Malaysia, calculates amounts with Decimal and previews any
proposed change. Topic memory defaults to 10 minutes. Numbered records and
confirmation buttons expire after 10 minutes in either mode.

For general conversation, enable **Sembang bebas** in **Tetapan** after the
basic DeepSeek consent. It also enables the financial conversation mode.
DeepSeek gets the first chance to interpret eligible messages, including
greetings, informal questions and direct spending totals. Commands, clear
entries, named record searches, draft replies, edits and approvals keep
their local handling. A financial reply may offer to show entries, explain
the largest one or illustrate a 10% reduction. A plain `yes` accepts a
read-only offer if no draft is pending. `No thanks` or `Tak perlu` declines
the offer. Only the confirmation button can save a change. The bot uses
a typing indicator while waiting for the AI.
Try `Kenapa langit biru?`, then `Explain that in English`. The bot has no
live web search. Free chat can send actual message text and up to four
previous general question/answer pairs to DeepSeek by default. Confirm
`/konteks 8` to allow eight or `/konteks 4` to reset to four and clear history. Names and personal details
in free text may be visible. Avoid sensitive information. The app encrypts
eligible pairs and excludes each after 24 hours. Use `/cancel` to clear the
local memory. The free-text allowance is 10 calls/minute and 300/24 hours per
user, with a shared ceiling of 12/minute and 300/24 hours.

The separate **Mod perbualan Telegram** checkbox enables early interpretation
of open questions, up to three checks in one answer, and a 24-hour latest
topic. A short follow-up question can offer another read. A plain `ya` can
request that read when no action is pending. Use `/cancel` to forget the topic.

For filtered requests, DeepSeek receives the order of recognized Malay and English words from the
current message, placeholders for values and names, and the app's generic
category labels. DuitFlow retains the placeholder values, account identity,
detailed context, ledger and exact query results. Conversation mode also shares
the previous topic type, monthly net sign, spending direction and presence of
a budget warning. Messages with recognized sensitive
patterns use local processing.
The filtered AI caps are 2/minute and 30/24 hours per user, plus 4/minute and 30/24 hours
across the app. Missing configuration, opt-out, cap, invalid output or timeout
uses local handling. See the [AI setup guide](docs/AI_SETUP.md) and
[local verification results](docs/STATUS.md).

## Checks and evidence

```sh
npm run db:validate
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Integration tests use synthetic data and disposable PGlite through real
Prisma/pg. Browser tests run the production build with persisted signed test
sessions and explicitly override all three DB URL aliases and AI configuration.
Provider HTTP is mocked; CI makes no live AI calls. The app contains no test
login endpoint or session bypass.

The 16 December 2026 merged Telegram release passed Prisma validation, lint,
typecheck, **496 unit and integration tests**, the production build and
**36 desktop and mobile Chromium tests**. Prisma applied the reviewed migrations
to a disposable database for the browser suite. [Local test results](docs/STATUS.md#telegram-conversations-savings-alerts-and-charts--16-december-2026-release)

[Release CI run 43702137694](https://github.com/shahrilyusoff11/duitflow/actions/runs/43702137694)
passed on deployed source `9bd3995bc28f21530a440ea7f59d34048343598a`: install,
schema validation, disposable PostgreSQL migrations, lint, typecheck,
**316 tests**, production build and **28 browser tests**. CI uses Node 24;
the Vercel release uses Node 26.x. [STATUS.md](docs/STATUS.md) records the initial
CI fixture failure, repair, local checks and hosted evidence separately.

## Deployment, privacy and limits

The latest documented release is 13 December on Vercel Hobby. The public landing,
demo and sign-in return 200; anonymous profile access returns 401 and dashboard
access redirects to sign-in. The hosted headless `verify:app` check passed
browser → readiness handler → Prisma → existing Neon, with zero client errors.
Generated deployment URLs remain protected. An earlier five-minute
runtime-log window contained a `pg` SSL-mode
future-deprecation warning on a healthy readiness request, with no observed
request failures. After the owner smoke, hosted readiness passed again with
zero browser errors; the final deployment's recent five-minute request-log
window had zero HTTP ≥500 requests, and a targeted check of 14 public HTML/JS
files found no configured app credential values. These bounded results are not
an uptime guarantee, exhaustive audit or claim of zero runtime log entries.

The [deployment runbook](docs/DEPLOYMENT.md) covers env scopes, secure webhook
registration, live synthetic acceptance and rollback. Production webhook
authentication probes passed (missing secret 401, correct secret/empty update
200), and Telegram confirmed its canonical URL and update filters. The owner
separately confirmed actual production OAuth, web CRUD, private Telegram linking,
Sahkan saving exactly one expense and re-tap creating no duplicate. This owner
report is distinct from headless readiness/CI evidence. Live unlink was not part
of that smoke check; its existing automated tests pass. See
[the setup record](docs/VERCEL_SETUP.md).

Hosting and database target RM0/month on Vercel Hobby and Neon Free for this
personal, non-commercial portfolio. Optional DeepSeek Flash inference is metered
separately. Neon autosuspend and hosting cold starts
can delay requests. Free capacity/history/recovery are limited; there is no
automatic backup. Do not keep the only copy of important records
here. Telegram notifications use Vercel Cron and the existing
PostgreSQL database.

The 16 December production database includes all 14 migrations through
`20261216000001_spending_alerts`. New permissions default to off.
Vercel registered the daily Telegram notification job and uses a
Production-only `CRON_SECRET`. The first scheduled delivery and the new
signed-in Telegram flows still need live verification. Vercel does not
automatically retry failed cron runs.
[Production release](docs/STATUS.md#telegram-conversations-savings-alerts-and-charts--16-december-2026-release) · [Vercel cron management](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs#error-handling)

Use synthetic portfolio data. Bot messages pass through Telegram. See the
[optional AI disclosure](docs/AI_SETUP.md) for the provider payload. No credentials,
linking URLs, cookies or
real financial messages belong in logs, tests, screenshots or Git. Before wider
use, obtain a security/privacy review and assess Malaysian PDPA obligations.
This app has no bank connections, payments, transfers or financial advice.

For leaks, revoke credentials at the provider, replace only in approved stores,
and restart/redeploy. Use BotFather `/revoke`; rotate the webhook secret and
repeat `setWebhook`. Revoke exposed DeepSeek, database or OAuth credentials.
Auth-secret rotation invalidates session signatures and affects encrypted
provider tokens; plan re-authentication. See [rotation and rollback](docs/DEPLOYMENT.md).
