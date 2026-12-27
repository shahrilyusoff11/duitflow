# Telegram integration — Phase 3

Phase 3 uses Telegram's Bot API, the existing Next.js app and PostgreSQL. No AI
provider, separate bot server, Redis, broker or paid service is required.
The web app continues to work when Telegram configuration is absent.

The following examples describe the local checkout. See [release status](STATUS.md)
for the production version and [the deployment runbook](DEPLOYMENT.md) for
provider setup. Running the automated suite never sends a message to Telegram.

## Conversations in the local checkout

Send one message at a time. Each row is an independent example.

| Try this | What to expect |
| --- | --- |
| `Total untuk tahun ni` | Without an active filter, the bot calculates recorded income, expenses and net from 1 January through today in Malaysia. A specific year such as `total 2025` covers that calendar year. |
| `Total makan #Trip bulan ni` → `Jmlh utk thn ni?` → `total semua tahun ni` | Keep food and the tag for the second answer. The third asks for the overall figures. No AI quota is needed for these reads. |
| `Kopi RM6.80` → **Edit** → **Amaun** → `7.10` | Review the new amount before confirming. A multi-item draft asks which item to edit first. |
| `Brp aku spend utk mkn guna TNG bln ni?` → `Bln lps plak?` → `Maybank pula?` | With both wallets enabled, the second message keeps food and TNG. The third changes just the wallet. |
| `Compare makan via TNG #Trip 2024-02 vs 2024-01` → `Yang paling mahal?` | A difference for two non-overlapping periods, then the largest match in the later period. Missing records are labelled. |
| `Kopi RM6 guna Travel #Trip` → `2` | If two wallets match Travel, the bot can keep the purchase while asking which one. Only use a number from the displayed list. |
| `Eh pakai Maybank instead` | For an active transaction draft, review the new wallet and projected balance. The previous button is retired. |
| `Semak pelan gaji` or `Annual report 2024` | The salary cycle or the selected calendar year, using the same calculations as the web app. |
| `How are my goals doing and does anyone owe me money?` | The opted-in assistant can combine web and Telegram goal progress with unpaid receivables. |
| `Split RM10.01 antara 3 orang` | An estimate of RM3.34, RM3.34 and RM3.33. Use the web split form to create debts. |
| `Can you cap my dining at RM238.75 next month?` | With interpretation enabled, review a monthly budget draft. The local shorthand is `Bajet makan bulan depan RM238.75`. |

When the category is unclear, reply with a number from the prompt, a name
or a short form. A repeated description can use the category from earlier
records of the same type if they agree. When a prompt is stale or a label has
disappeared, check the new preview or start again. Use `/cancel` to clear the
temporary context. Answers to general questions require separate Free chat
consent. An aside can leave a draft available for the next answer.

Use one wallet and one single-word project tag per transaction batch.
A comparison accepts two distinct, non-overlapping periods for a single
income or spending filter. Use explicit dates when the period is unclear.
A wallet balance includes recorded movements. A month’s recorded net is
income minus expenses. Neither represents a live bank balance. The web app
handles file import and export and changes to web-only planning settings.

## One-off payday estimate

After saving **Pelan gaji → Baki hari ini** on the web, use `/ramal` in
the linked private chat. Daily estimates and purchase simulations use the
same starting balance, scheduled bills, reserve and payday as the dashboard
until the selected payday. A confirmed purchase updates the calculation.
The simulation alone changes nothing. The normal chat forecast resumes
on payday or when you remove the estimate on the web. Use `/balance` for
monthly net and `/wallet` for manually tracked wallet balances.

## Manual wallets

Enable **Tetapan → Multi-Wallet** and add named wallets in the web app.
Type `/wallet` or `/dompet` in a linked private chat to see balances.
The star marks the default. Use full names for commands and transfers. In conversation, a unique alias such as TNG can match Touch ’n Go eWallet.
`Baki bulan ni berapa?` asks about this month's net income even with wallets on.
Use `/wallet Bulan ni` if a wallet itself is named “Bulan ni”. The estimate
after bills and savings includes overdue bills plus the 30-day window
starting today, matching the dates used for upcoming bills on the dashboard.

| Message | Result |
| --- | --- |
| `Makan nasi ayam RM12 guna TNG` | Review an expense against TNG. |
| `Gaji masuk Maybank RM3500` | Review an income entry. |
| `Dah bayar bil Internet RM80 guna TNG` | Review a scheduled payment using TNG. |
| `Ali pinjam duit aku RM50 guna Maybank` | Review a loan to Ali. |
| `Topup TNG RM100 dari Maybank` | Review both sides of one transfer record. |
| `Baki Maybank sekarang RM2300` | Review a correction to the recorded balance. |
| `Baki Maybank berapa?` | Read the current recorded balance. |
| `Berapa aku spend guna TNG bulan ni?` | Read recorded expenses in the selected calendar month. |
| `Kalau aku beli kasut RM300 guna Maybank, tinggal berapa?` | Estimate the remaining balance without saving a purchase. |

An ordinary entry uses the default wallet unless a bill or debt already
specifies one. Review the wallet name and balance before confirming.
These commands use the owner's records only. No bank access is involved.

## Owner setup

1. In Telegram, open the official [BotFather](https://t.me/BotFather), use
   `/newbot` and choose a bot name/username. Store its token only in the ignored
   `.env` or a hosting secret store. Never paste it into chat, Git, screenshots,
   issue descriptions or browser URLs. Bot creation is documented in Telegram's
   [official introduction](https://core.telegram.org/bots#how-do-i-create-a-bot).
2. Set the following server-side variables. These are placeholders:

   ```dotenv
   TELEGRAM_BOT_TOKEN="<token from BotFather>"
   TELEGRAM_WEBHOOK_SECRET="<32–256 random A-Z, a-z, 0-9, underscore or hyphen characters>"
   TELEGRAM_BOT_USERNAME="<username without @>"
   ```

   Use a password manager to generate a strong webhook secret. The token and
   secret must never use a `NEXT_PUBLIC_` prefix. The username is used only to
   build the public bot link; credentials remain server-side.
3. Use a public HTTPS app URL for a live webhook and set `NEXT_PUBLIC_APP_URL`
   accordingly. Telegram cannot deliver to `http://localhost`. Hosting setup is
   outside this phase; use an already approved free HTTPS deployment when ready.
   Preserve the existing GitHub OAuth callback configuration for that deployment.
4. Register the webhook from a trusted local shell after saving the variables.
   This PowerShell example loads the ignored `.env`, submits credentials in the
   HTTPS request and prints only a success message:

   ```powershell
   @'
   const base = process.env.NEXT_PUBLIC_APP_URL;
   const token = process.env.TELEGRAM_BOT_TOKEN;
   const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
   if (!base || !token || !secret) throw new Error("Missing Telegram configuration");
   const url = new URL("/api/telegram/webhook", base);
   if (url.protocol !== "https:") throw new Error("A public HTTPS app URL is required");
   const response = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
     method: "POST",
     headers: { "Content-Type": "application/json" },
     body: JSON.stringify({
       url: url.toString(), secret_token: secret,
       allowed_updates: ["message", "callback_query"],
       max_connections: 1,
     }),
     signal: AbortSignal.timeout(10000),
   });
   const result = await response.json();
   if (!response.ok || result.ok !== true) throw new Error("Telegram webhook registration failed");
   console.log("Telegram webhook registered");
   '@ | node --env-file=.env --input-type=module
   ```

   Run this only when the owner is ready to connect the real bot. Never add the
   token to the command text or enable shell HTTP tracing. Telegram documents
   the secret header, HTTPS delivery and update filters in
   [`setWebhook`](https://core.telegram.org/bots/api#setwebhook).
   `max_connections: 1` preserves delivery order for this small personal bot.

## Account management in the local checkout

Use the private chat linked in Settings. The bot answers supported questions
about your own DuitFlow records. It has no access to bank accounts. Read
requests use current database records and never save a transaction. Changes
are proposed one at a time. Review the exact target and values, then tap
**Sahkan** to commit or **Batal** to discard. A casual reply cannot approve.

| What to do | Try this in chat |
| --- | --- |
| Compare spending and budgets | `Aku rasa boros bulan ni, kenapa?` |
| Check month-end commitments | `Kalau aku beli kasut RM300, cukup tak duit sampai hujung bulan?` then `Kalau RM150 pula?` |
| Suggest a budget | `Susun bajet ikut tiga bulan lepas` then `Ikut cadangan tadi` to preview the first category |
| Correct yesterday's expense | `Aku tersalah masuk belanja semalam. Sepatutnya RM15.` then choose a match if asked |
| Review income, spending and bills | `Macam mana kewangan saya?` |
| Find purchases and totals | `Berapa kali saya beli kopi minggu ni?` or `Cari transaksi Grab minggu lepas` |
| Continue a search | `Yang paling mahal?`, `The cheapest one?`, `Semalam pula?` or `2026-11 pula?` |
| Inspect a monthly category total | Ask `Berapa belanja makan bulan ni?` then `Tunjuk transaksi tu` |
| Correct one result | `Tukar transaksi 1 kepada RM12`, `Ubah tarikh transaksi 1 ke semalam`, `Tukar nama transaksi 1 kepada Tambang` or `Ubah kategori transaksi 1 ke Pengangkutan` |
| Remove an entry | `Padam transaksi 1` or `Delete the first one` |
| Manage a budget | `Bajet makan bulan depan RM400`, `Ubah bajet makan bulan depan kepada RM450`, `Padam bajet makan bulan depan` |
| Manage a category | `/kategori`, `Tambah kategori belanja Sukan`, `Tukar nama kategori Sukan kepada Gim`, `Padam kategori Gim` |
| Manage a bill schedule | `Ubah bil internet kepada RM90`, `Jeda bil internet`, `Aktifkan bil internet`, `Padam bil internet` |

Only unused categories can be removed. Category changes must match the
transaction type. Removing a budget or bill schedule keeps existing expenses.
Changing a bill's version prevents undo of payments against an older version.
Use the web app for schedule dates, cadence, transaction type changes or the
complete transaction list. Search results contain at most five rows, ordered
by date or amount. Each new numbered result replaces the previous selection.
The current week runs from Monday through today in Malaysia.

The [Malay text guide](DUITFLOW_TELEGRAM.txt) includes examples to copy into
Notepad. The optional [conversation mode](AI_SETUP.md) extends topic memory to
24 hours. Proposals and numbered selections still expire after ten minutes.

After basic AI consent, **Sembang bebas** in Settings enables open-ended
general chat with separate text-sharing permission. Try `Kenapa langit biru?`,
then `Terangkan dengan lebih ringkas`. Up to four recent general exchanges
can be shared with DeepSeek for 24 hours by default. Confirm `/konteks 8`
to raise this to eight or `/konteks 4` to restore the default and clear
temporary history. See the [privacy details](AI_SETUP.md)
before enabling this. Use `/cancel` to forget local context.

## Planning and editable previews in the local checkout

Use the [Notepad guide](DUITFLOW_TELEGRAM.txt) sections 8 to 11. Planning
preferences persist on the connection after approval. A confirmed
`Lupakan gaji` removes the payday only. A confirmed `Padam semua memori`
removes the entire planning profile. Unlink also deletes the profile.
Only a confirmed style selection can be sent to DeepSeek in free chat.

The 25 December 2026 production update adds private debt tracking.
Use `/hutang` or `/debts` for open balances. Try `Ali pinjam duit aku RM200
semalam` followed after approval by `Ali dah bayar RM50`. For the opposite
direction use `Aku hutang Mei RM30` and `Aku bayar hutang Mei RM10`. English
examples include `Ali owes me RM200` and `Ali paid me back RM50`. Review and
confirm each change. For multiple open matches with the same name, choose
the record on the web. You can opt into a due-day reminder on each web debt.
Reminders use the existing daily notification window and require the same
active link. Unlinking clears reminders and Telegram goals. The web keeps
its own savings goals, debts and repayments.

The daily estimate uses recorded net since the last payday or the first
of the month, less unpaid scheduled amounts due before the next cycle.
It does not model an opening bank balance. For purchases, supply one price.
The savings estimate uses a user-provided saved total and monthly amount.
Use `/tabung` for up to eight plans. The forecast shows the effect of
reserving one monthly contribution per open goal, capped at what remains.
`/carta` sends a private PNG and caption without storing a public URL.
`/amaran on` adds a monthly spike alert to the daily job. Apply
`20261216000001_spending_alerts` before releasing this version.
The subscription simulation uses an exact active bill name and honours the
end date and installment limit.

Tap **Edit** on a transaction preview, pick the item if needed, then choose
the amount, date, category or name. When the preview has a wallet, its
selector applies to the entire batch. Tap a suggested category or wallet
or type its name. The bot shows up to six choices. Other editable proposals
ask for the amount directly. **Kembali ke draf** restores the unchanged
preview. You can also send a direct correction such as `Eh silap, RM25`.

Selecting a field retires the old approval button. The updated preview
keeps the original ten-minute deadline and requires its own confirmation.
A duplicate warning covers matching dates, amounts,
transaction directions and descriptions within the batch or ledger.
With Multi-Wallet enabled the wallet must also match. Hidden wallet
links are ignored when the switch is off. CSV applies the same comparison.
Approve with **Sahkan juga** only for an intentional separate transaction.

## Link, use and unlink

Sign in through GitHub, open **Tetapan** and choose **Jana pautan Telegram**.
Open the link, press Telegram's **Start** button, and enter the bot's code in
signed-in **Tetapan** to activate the connection. Only use the code from your own
bot chat. The link expires after ten minutes and a new link invalidates it.
DuitFlow stores the link hash and the Telegram identity awaiting confirmation.
The code is derived on the server and can only activate the pending link once.

A Telegram identity cannot attach to two web accounts, and a connected web
account cannot silently switch identities. Unlink first when changing the
connection. Demo accounts cannot link Telegram.

Use private chat only. The bot ignores groups and channels, and financial
commands require a live connection. Supported commands are:

| Command | Result |
| --- | --- |
| `/start`, `/link` | Link instructions, or return the confirmation code for a valid Settings link |
| `/help` | Supported formats and commands |
| `/balance` | Current Malaysian month's recorded income, expense and net |
| `/budget` | Current month's limits, spending and remaining amounts |
| `/report` | Current month's stored-record summary |
| `/cancel` | Cancel the current proposal or clarification |

The three financial commands also accept a specific month, for example
`/report 2026-11`. Monthly boundaries use Malaysia's calendar.
Replies are bounded: reports show the top ten expense categories and five recent
records; `/budget` lists up to twenty category budgets. Use the web app to inspect
the complete lists. Income/expense/net totals aggregate all records in the month.

Send `Makan RM12` or `Gaji RM2500`. The deterministic parser asks for missing
details and shows an inline **Sahkan / Batal** proposal. Financial records are
written only by **Sahkan**, within the same transaction that consumes the
unexpired pending action. A casual `ya` does not authorize a write. Double taps
and replays cannot create another transaction. Editable previews also have
an **Edit** button. Use **Batal** to discard the preview.

In Settings choose **Putuskan sambungan Telegram**, then explicitly confirm.
This removes the connection and invalidates outstanding proposals and link
tokens. Existing finance records remain available on the web. Old confirmation
buttons no longer authorize writes, even if that identity reconnects later.

## Live verification still required

After owner setup, use synthetic records for these checks:

- Sign in, open a link, verify that finance commands are denied until the bot
  code is entered in Settings, then check that replay/expired codes are rejected.
- Run `/balance`, `/budget` and `/report`; compare with the same web month.
- Send `Makan RM12`; verify no finance write before **Sahkan**, then confirm and
  check exactly one `TELEGRAM` transaction on the web. Tap again and verify no
  duplicate.
- Send a message without an amount, supply the amount when asked, then confirm.
- Cancel a proposal, and verify the old **Sahkan** button cannot save it.
- Unlink in Settings and verify old buttons and financial commands are denied.
- Send an unsupported update and a message from a group; verify no financial
  data is returned to a group. A wrong webhook secret receives `401`.

Automated tests use disposable databases, synthetic sessions and mocked Telegram
HTTP responses. They are not evidence of a deployed webhook or real Telegram
delivery. No live provider verification is claimed by Phase 3 documentation.

## Rotation, privacy and limits

If a bot token leaks, use BotFather `/revoke`, save the replacement in each
approved secret store and restart/redeploy the app. If the webhook secret
leaks, generate a new one and update the app. Re-run `setWebhook` after either
change so Telegram sends the current secret. Unlink affected accounts and
generate fresh links if a linking URL was exposed.

Messages and bot replies pass through Telegram; bot chats are not a place for
bank passwords, authentication secrets or banking credentials. No messages are
sent to an AI service without Phase 4 provider configuration and explicit user
consent. See [AI setup and privacy](AI_SETUP.md) before enabling the optional
parser. Application logs must not contain raw messages, link credentials,
webhook secrets or bot tokens. Telegram requests use Node HTTPS to bypass
Next.js fetch tracing. Before a production rollout, use synthetic data to
check enabled runtime logs and traces for token-bearing URL paths, authorization
headers and request or response bodies. Check exports as well as the hosting UI.

Telegram's free platform still has [API limits](https://core.telegram.org/bots/faq#my-bot-is-hitting-limits-how-do-i-avoid-this).
Neon autosuspend and hosting cold starts may delay replies. Free hosting and
database quotas are not unlimited; this phase enables no paid broadcast mode,
billing, purchases or upgrades. Delivery of an outbound message is not
transactional with a database commit, so a network timeout can leave a reply
uncertain even though duplicate financial writes remain blocked.

## Processing and retry behavior

Phase 3 sends an immediate “Sedang memproses…” chat response for linked-user
intake and runs bounded deterministic work before HTTP success. Each outbound
API call has a four-second timeout and the route declares a 30-second duration.
Next.js `after()` performs cleanup only; it is not a durable job queue. This uses
the brief's immediate-message alternative and keeps real processing failures
retryable through Telegram. Phase 4 retains this alternative with a five-second
AI deadline and deterministic fallback; after() still only handles cleanup.

DONE deliveries return 200 without processing again. FAILED/stale updates resume.
An active PROCESSING lease returns 503 without duplicate work until the first
worker finishes or its lease expires; returning 200 here could lose the retry
of a killed worker. Approval and message-level stable action IDs both prevent
duplicate financial writes. A callback-acknowledgment failure cannot mask a
prior retryable processing error. Explicit permanent request/chat rejections
stop retries; uncertain network/configuration/upstream failures remain retryable.

New authenticated traffic is limited per rolling minute. Message and callback
buckets each allow 12 updates per sender and 120 project-wide. Link attempts
allow 5 per sender and 60 project-wide. Already admitted updates retain their
retry behavior. Excess fresh updates are acknowledged without processing.

Approval, cancellation, replacement and unlink clear proposal contents in the
same database transaction. Bounded cleanup removes contents of expired actions,
retains replay identifiers until seven days after expiry, and clears update
metadata after seven days, including abandoned attempts. It also clears link
tokens one day after expiry and old Telegram throttle events. Cleanup runs
after successful processing and may lag on an idle bot.
