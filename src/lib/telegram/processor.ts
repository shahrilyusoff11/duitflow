import "server-only";
import { walletAnswer, walletPreview } from "./wallets";
import { debtAnswer } from "./debts";
import { englishHelp } from "./english-help";
import { conversationalReply, conversationalTurn, localContinuation } from "./conversation";
import { categoryFollowup, currentReviewPeriod, normalizeQuestion } from "./questions";
import { explicitCurrency, questionOrRequest, replyAmount } from "./text";
import { botText, botCategory, botLanguage, setBotLanguage, withBotLanguage } from "@/lib/i18n/bot";
import { editHint, reviseDraft } from "./draft";
import { purchaseQuestion, purchaseTurn } from "./purchase";
import { purchaseSchema } from "./schemas";
import { planRequest } from "./planning";
import { getPlanningMemory, planAnswer } from "./forecast";
import { localReview, scenarioAmount, signalsFor, type Focus, type Review } from "@/lib/ai/assistant";
import { financialLanguage, prepareDialogue } from "@/lib/ai/dialogue";
import { dialogueContext, dialogueMemory } from "./dialogue-memory";
import { withoutOffer } from "./turn";
import { prepareAiInput } from "@/lib/ai/input";
import { getAiConfig } from "@/lib/config/ai";
import { budgetIdeas, buildReview, monthlyAnalysis, previousSignal } from "./review";
import { resolveRelativeDate, shiftMonth, todayInMalaysia } from "@/lib/finance/dates";
import { formatMyr } from "@/lib/finance/money";
import { monthSchema } from "@/lib/finance/validation";
import { approvePendingAction, cancelPendingAction, canUseAiResult, duplicateApprovalCode, getActionForUpdate, getPendingAction, getTelegramBills, getTelegramBudgets, getTelegramCategories, getTelegramFinanceTopic, getTelegramFinanceTurn, getTelegramReport, queryTelegramFinance, redeemLinkToken, replacePendingAction, resolveTelegramUser, setTelegramFinanceTopic, TelegramAccessError } from "./dal";
import { clarificationQuestion, continueClarification, parseTelegramText, type TelegramCategory } from "./parser";
import { answerCallbackQuery, sendMessage, sendPhoto, showTyping, TelegramTransportError } from "./transport";
import { billClarificationSchema, billPaymentClarificationSchema, pendingClarificationSchema, pendingProposalSchema, transactionSelectionSchema, type BillProposal, type FinanceMutation, type RecordContext } from "./schemas";
import { billQuestion, continueBillDraft, describeBillProposal, parseBillIntent, prepareBillDraft, readBillNameReply, type BillIntent } from "./bills";
import type { TelegramUpdate } from "./update";
import { interpretTelegramWithAi } from "@/lib/ai/parser";
import { continueFinanceTopic, parseFinanceFollowup, parseFinanceQuestion, type FinanceFollowup } from "@/lib/ai/question";
import { financeTopicQuerySchema, type DetailOffer, type FinanceQuery, type FinanceTopicQuery, type HistoryQuery } from "@/lib/ai/schemas";
import { renderFinanceAnswer, renderMonthlyReport } from "@/lib/ai/render";
import { categoryList, parseManagement, describeFinanceMutation, describeNotifications, notificationChange, notificationHelp, parseBudgetChange, parseLedgerChange, recordReference } from "./finance-tools";
import { parseHistory, historyFollowup, continueHistory, categoryHistory, revisit, type HistoryRequest } from "./history";
import { searchHistory, proposeBillChange, findLedgerRecords, getNotificationSettings, proposeBudget, proposeLedgerChange, readRecordContext, rememberRecords } from "./records";
import { asksWhySpendingChanged, explainSpendingChange } from "./spending-change";

const linkInstructions = () => botText("Log masuk ke DuitFlow dan buka Tetapan > Telegram. Jana pautan, buka chat bot ini dan masukkan kod yang diberi dalam Tetapan. Pautan luput selepas 10 minit.") + "\nEnglish → /language en · Bahasa Melayu → /bahasa ms";
const help = () => botLanguage() === "en" ? englishHelp : `Saya boleh semak rekod DuitFlow anda dan sediakan perubahan untuk disahkan. Cuba tanya seperti biasa.

Bahasa · /language en untuk English · /bahasa ms untuk BM

Sembang bebas (pilihan di Tetapan)
• Kenapa langit biru?
• Terangkan dengan lebih ringkas
• Berapa belanja makan bulan lepas?
• Kenapa macam tu?
• Macam mana nak kurangkan sikit?
• Bro, rasa macam pokai bulan ni. Tolong tengok?

Memori dan ramalan
• /memori · /ramal · /tabung · /hutang · /wallet
• /konteks 8 atau /konteks 4 · sejarah Sembang bebas
• Bro aku rasa nak beli PS5 lah
• Tambah RM50 ke tabung kahwin
• Gaji aku masuk setiap 25 hari bulan
• Aku nak kumpul RM5000 untuk kahwin
• Dah simpan RM800
• Simpan RM300 sebulan
• Bila aku boleh capai sasaran?
• Kalau beli kasut RM300, cukup sampai gaji?
• Kalau berhenti langgan Netflix, berapa jimat setahun?
• Padam semua memori

Semak akaun
• Macam mana kewangan saya?
• Aku rasa boros bulan ni, kenapa?
• Kalau beli kasut RM300, cukup sampai hujung bulan?
• Susun bajet ikut tiga bulan lepas
• Ikut cadangan tadi
• Berapa aku spend kat Grab minggu lepas?
• Yang paling mahal?
• Bulan lepas pula?
• Boleh saya belanja RM100 untuk makan?

Catat dan betulkan
• Smlm mkn RM12
• Bukan RM12, RM15
• Hari ini saya isi minyak RM60 dan bayar tol RM8
• Cari transaksi Grab minggu lepas
• Tukar transaksi 1 kepada RM10
• Ubah kategori transaksi 1 ke Pengangkutan
• Ubah tarikh transaksi 1 ke semalam
• Tukar nama transaksi 1 kepada Tambang
• Edit 2 RM25 (draf semasa)
• Padam transaksi terakhir atau /undo (semak sebelum sahkan)

Bajet dan kategori
• Bajet makan bulan depan RM400
• Padam bajet makan bulan depan
• Tambah kategori belanja Sukan
• Tukar nama kategori Sukan kepada Gim
• Padam kategori Gim

Bil dan ansuran
• Bil tiket RM70 sekali bayar esok
• Ansuran komputer riba RM100, 6 kali bayar bermula esok
• Bil yang tadi sudah dibayar
• Ubah bil internet kepada RM90
• Jeda bil internet
• Aktifkan bil internet
• Padam bil internet

/balance · /budget · /report · /bills · /kategori
/peringatan · /mingguan · /amaran · /carta · /link
/cancel — batal cadangan dan kosongkan konteks

Semak butiran dahulu. Hanya butang Sahkan menyimpan perubahan.`;
const mealSmallTalk = /^(?:(?:kau|awak|anda|bot)\s+)?(?:dah|sudah)\s+makan(?:\s+(?:ke|kah|belum|tak)[.?!？]*|\s*[?？]+)$|^(?:have you eaten|did you eat)(?: yet)?[.?!？]*$/i;

type Markup = { inline_keyboard: Array<Array<{ text: string; callback_data: string }>> };
type LinkedUser = NonNullable<Awaited<ReturnType<typeof resolveTelegramUser>>>;
type Pending = NonNullable<Awaited<ReturnType<typeof replacePendingAction>>>;

async function reply(chatId: string, text: string, markup?: Markup, linked?: LinkedUser) {
  // Telegram's message limit is 4096 characters. Preserve every proposal value
  // across bounded messages; only the last part carries confirmation buttons.
  const chunks: string[] = [];
  let chunk = "";
  for (const line of text.split("\n")) {
    if (chunk && chunk.length + line.length + 1 > 3900) { chunks.push(chunk); chunk = ""; }
    // Defensive bound even if a future caller introduces one very long line.
    let remainder = line;
    while (remainder.length > 3900) { chunks.push(remainder.slice(0, 3900)); remainder = remainder.slice(3900); }
    chunk += `${chunk ? "\n" : ""}${remainder}`;
  }
  if (chunk) chunks.push(chunk);
  for (const [index, content] of chunks.entries()) {
    if (linked) {
      const current = await resolveTelegramUser(chatId);
      if (!current || current.id !== linked.id || current.connectionId !== linked.connectionId) return false;
    }
    await sendMessage(chatId, content, index === chunks.length - 1 ? markup : undefined);
  }
  return true;
}

async function replyWithRecords(chatId: string, text: string, linked: LinkedUser, updateId: number, kind: RecordContext["kind"], ids: string[], relatedBillId?: string) {
  const delivered = await reply(chatId, text, undefined, linked);
  if (delivered) {
    await rememberRecords(linked.id, chatId, linked.connectionId, updateId, ids.length ? { kind, ids, ...(relatedBillId ? { relatedBillId } : {}) } : null);
  }
  return delivered;
}

function choiceLines<T extends { id: string }>(ids: string[], rows: T[], render: (row: T) => string) {
  return ids.map((id, index) => {
    const row = rows.find((item) => item.id === id);
    return `${index + 1}. ${row ? render(row) : botText("Rekod sudah tiada")}`;
  }).join("\n");
}

function ledgerLine(row: { description: string; amount: string; categoryId: string; categoryName: string; occurredOn: string }) {
  return `${row.description} · ${formatMyr(row.amount)} · ${botCategory(row.categoryName, row.categoryId)} · ${row.occurredOn}`;
}

async function presentStored(chatId: string, pending: Pending, categories: TelegramCategory[], linked: LinkedUser) {
  if (pending.consumedAt || pending.expiresAt <= new Date()) { await reply(chatId, botText("Cadangan ini sudah diproses atau tamat tempoh. Hantar mesej baharu untuk membuat cadangan lain.")); return; }
  if (pending.kind === "CLARIFICATION") {
    const payload = pendingClarificationSchema.safeParse(pending.payload);
    if (!payload.success) {
      await reply(chatId, botText("Cadangan tidak tersedia. Gunakan /cancel dan hantar semula."), undefined, linked);
      return;
    }
    let question: string;
    if (!("operation" in payload.data)) question = clarificationQuestion(payload.data, categories);
    else if (payload.data.operation === "plan_purchase") {
      const forecast = payload.data.amount && await planAnswer(linked.id, chatId, linked.connectionId, { kind: "purchase", amount: payload.data.amount }, new Date());
      question = purchaseQuestion(payload.data, typeof forecast === "string" ? forecast : undefined);
    }
    else if (payload.data.operation === "create_bill") question = botText("{0} /cancel untuk batal.", billQuestion(payload.data.bill, categories));
    else if (payload.data.operation === "choose_transaction") {
      const ids = payload.data.choices;
      const rows = await findLedgerRecords(linked.id, chatId, { ids });
      question = botText("Transaksi mana? Balas dengan nombor dalam senarai. /cancel untuk batal.\n{0}", choiceLines(ids, rows, ledgerLine));
    } else {
      const ids = payload.data.choices;
      const bills = ids ? await getTelegramBills(linked.id, chatId, { ids }) : [];
      question = botText("Bil mana yang dah dibayar? Balas dengan nama atau nombor dalam senarai bil. /cancel untuk batal.");
      if (ids) question += `\n${choiceLines(ids, bills, (bill) => `${bill.name} · ${formatMyr(bill.amount)} · ${bill.nextDueOn}`)}`;
    }
    await reply(chatId, question, undefined, linked);
    return;
  }
  const payload = pendingProposalSchema.safeParse(pending.payload);
  if (!payload.success) { await reply(chatId, botText("Cadangan tidak tersedia. Gunakan /cancel dan hantar semula.")); return; }
  if ("operation" in payload.data && payload.data.operation === "planning_memory" && payload.data.field === "language") {
    setBotLanguage(payload.data.next.language ?? "ms");
  }
  const byId = new Map(categories.map((category) => [category.id, botCategory(category.name, category.id)]));
  const details = "operation" in payload.data
    ? payload.data.operation === "create_bill" || payload.data.operation === "pay_bill" ? describeBillProposal(payload.data, categories) : describeFinanceMutation(payload.data)
    : payload.data.transactions.map((item, index) =>
    `${index + 1}. ${item.description}\n${item.type === "INCOME" ? botText("Pendapatan") : botText("Belanja")}: ${formatMyr(item.amount)} · ${byId.get(item.categoryId) ?? botText("kategori tidak tersedia")} · ${item.occurredOn}`).join("\n");
  const duplicates = "transactions" in payload.data && payload.data.duplicates?.length ? payload.data.duplicates : null;
  const hint = editHint(payload.data);
  const buttons = [
    { text: duplicates ? botText("Sahkan juga") : botText("Sahkan"), callback_data: `${duplicates ? duplicateApprovalCode(pending.id, duplicates) : "a"}:${pending.id}` },
    ...(hint ? [{ text: botText("Edit"), callback_data: `e:${pending.id}` }] : []),
    { text: botText("Batal"), callback_data: `c:${pending.id}` },
  ];
  const warning = duplicates
    ? botText("\n⚠️ Item {0} mungkin berganda. Jenis, tarikh, amaun dan keterangan sepadan dengan rekod atau item lain. Jika Multi-Wallet aktif, dompet juga sepadan. Tekan Sahkan juga hanya jika transaksi ini berasingan.", duplicates.join(", "))
    : "";
  const minutes = Math.max(1, Math.ceil((pending.expiresAt.getTime() - Date.now()) / 60_000));
  await reply(chatId, botText("Semak cadangan ini sebelum simpan:\n{0}{1}\nBelum disimpan. Luput dalam {2} minit.{3}", details + walletPreview(payload.data), warning, minutes, hint ? botText(" Tekan Edit atau balas terus untuk ubah.") : ""),
    { inline_keyboard: [buttons] }, linked);
}

type Proposed = { kind: "PROPOSAL" | "CLARIFICATION"; payload: unknown };
async function present(user: LinkedUser, chatId: string, result: Proposed, categories: TelegramCategory[], updateId: number, clarificationId?: string, expectedPendingId?: string | null) {
  const guard = clarificationId ? { clarificationId } : expectedPendingId === undefined ? undefined : { pendingId: expectedPendingId };
  const pending = await replacePendingAction(user.id, chatId, result.kind, result.payload,
    { connectionId: user.connectionId, updateId }, guard);
  // The DAL can return an existing action for a replay. Render its persisted
  // values and status, never a newly parsed interpretation of the same update.
  if (!pending) { await reply(chatId, botText("Soalan tadi sudah berubah atau tamat tempoh. Hantar butiran penuh semula.")); return; }
  await presentStored(chatId, pending, categories, user);
}

function paymentProposal(match: Awaited<ReturnType<typeof getTelegramBills>>[number], bill: Extract<BillIntent, { kind: "PAY" }>): BillProposal {
  return {
    operation: "pay_bill", billId: match.id, version: match.version, name: match.name, nextDueOn: match.nextDueOn,
    scheduleAfter: match.scheduleAfter,
    payment: { amount: bill.payment.amount ?? match.amount, occurredOn: bill.payment.occurredOn, description: match.name },
  };
}

function billList(bills: Awaited<ReturnType<typeof getTelegramBills>>, today: string) {
  if (!bills.length) return botText("Tiada bil tertunggak atau perlu dibayar dalam 30 hari akan datang.");
  return botText("Bil tertunggak dan bil dalam 30 hari akan datang:\n{0}{1}", bills.slice(0, 10).map((bill, index) =>
    `${index + 1}. ${bill.name} · ${formatMyr(bill.amount)} · ${bill.nextDueOn}${bill.nextDueOn < today ? botText(" (tertunggak)") : ""}${bill.progress ? ` · ${bill.progress}` : ""}`).join("\n"), bills.length > 10 ? botText("\nBuka DuitFlow untuk semua bil.") : "");
}

function describeBillLookup(bills: Awaited<ReturnType<typeof getTelegramBills>>) {
  if (!bills.length) return botText("Saya tak jumpa bil aktif dengan nama itu. Taip /bills untuk semak senarai atau ‘catat bil’ untuk tambah.");
  if (bills.length > 1) return botText("Ada beberapa padanan. Balas dengan nombor bil.\n{0}", choiceLines(bills.slice(0, 10).map((bill) => bill.id), bills,
    (bill) => `${bill.name} · ${formatMyr(bill.amount)} · ${bill.nextDueOn}${bill.completed ? botText(" (selesai)") : ""}`));
  const [bill] = bills;
  if (bill.completed) return botText("Bil {0} sudah selesai. Tarikh bil terakhir {1}.{2}", bill.name, bill.nextDueOn, bill.progress ? ` ${bill.progress}.` : "");
  return botText("Bil {0} perlu dibayar {1} pada {2}.{3} Jika sudah bayar, beritahu saya ‘dah bayar bil {4}’.", bill.name, formatMyr(bill.amount), bill.nextDueOn, bill.progress ? ` ${bill.progress}.` : "", bill.name);
}

function referenceIds(context: RecordContext | null, kind: RecordContext["kind"]) {
  if (context?.kind === kind) return context.ids;
  return kind === "bill" && context?.relatedBillId ? [context.relatedBillId] : [];
}

function chosenId(ids: string[], reference: NonNullable<ReturnType<typeof recordReference>>) {
  return reference.index === null ? ids.length === 1 ? ids[0] : undefined : ids[reference.index];
}

async function processCallback(update: TelegramUpdate) {
  const callback = update.callback_query;
  if (!callback) return;
  let notification = botText("Cadangan ini sudah diproses atau tamat tempoh.");
  let processingFailed = false;
  try {
    const message = callback.message;
    if (callback.from.is_bot || !message || message.chat.type !== "private" || message.chat.id !== callback.from.id) return;
    const chatId = String(message.chat.id), telegramUserId = String(callback.from.id);
    const user = await resolveTelegramUser(telegramUserId);
    if (!user) { notification = botText("Sambungkan akaun di Tetapan dahulu."); return; }
    setBotLanguage(user.language);
    notification = botText("Cadangan ini sudah diproses atau tamat tempoh.");
    const data = /^([ace]|d(?:[0-9a-f]{16})?):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(callback.data ?? "");
    if (!data) return;
    const turn = { connectionId: user.connectionId, updateId: update.update_id };
    if (data[1].toLowerCase() === "c") {
      const cancelled = await cancelPendingAction(user.id, telegramUserId, turn, data[2]);
      if (cancelled.count !== 1) return;
      notification = botText("Cadangan dibatalkan.");
      await reply(chatId, botText("Cadangan dibatalkan."));
      return;
    }
    if (data[1].toLowerCase() === "e") {
      const current = await getPendingAction(user.id, telegramUserId);
      if (current?.id !== data[2] || current.kind !== "PROPOSAL") return;
      const parsed = pendingProposalSchema.safeParse(current.payload);
      const hint = parsed.success && editHint(parsed.data);
      if (hint) {
        notification = botText("Balas dalam chat untuk ubah draf.");
        await reply(chatId, hint, undefined, user);
      }
      return;
    }
    const saved = await approvePendingAction(user.id, telegramUserId, turn, data[2],
      data[1].toLowerCase().startsWith("d") ? data[1] : undefined);
    if (!saved) return;
    if (!Array.isArray(saved)) {
      switch (saved.kind) {
        case "DUPLICATE_REVIEW":
          notification = botText("Semak kemungkinan rekod berganda.");
          await presentStored(chatId, saved.pending, await getTelegramCategories(user.id, telegramUserId), user);
          break;
        case "BILL_NAME_IN_USE":
          notification = botText("Nama bil sudah digunakan.");
          await reply(chatId, botText("Nama bil aktif ini sudah digunakan. Pilih nama lain atau jeda bil sedia ada."), undefined, user);
          break;
        case "BILL_CHANGED":
          notification = botText("Butiran bil sudah berubah.");
          await reply(chatId, botText("Butiran bil sudah berubah. Semak bil dan hantar permintaan semula."), undefined, user);
          break;
        case "RECORD_CHANGED":
          notification = botText("Butiran sudah berubah.");
          await reply(chatId, botText("Butiran sudah berubah sejak cadangan ditunjukkan. Semak rekod dan hantar permintaan semula."), undefined, user);
          break;
        case "BILL_CREATED":
          notification = botText("Bil disimpan.");
          await replyWithRecords(chatId, botText("Bil {0} disimpan. Perlu dibayar {1} pada {2}.", saved.name, formatMyr(saved.amount), saved.nextDueOn), user, update.update_id, "bill", [saved.id]);
          break;
        case "BILL_PAID":
          notification = botText("Bayaran direkod.");
          await replyWithRecords(chatId, botText("Bayaran {0} untuk {1} direkod pada {2}.{3}", formatMyr(saved.payment.amount), saved.payment.description, saved.payment.occurredOn, saved.nextDueOn ? botText(" Bil seterusnya pada {0}.", saved.nextDueOn) : botText(" Jadual bil sudah tamat.")),
            user, update.update_id, "transaction", [saved.payment.id], saved.billId);
          break;
        case "MANAGED":
          if ("language" in saved && saved.language) setBotLanguage(saved.language);
          notification = botText("Semakan selesai.");
          await reply(chatId, saved.message, undefined, user);
          break;
        case "TRANSACTION_EDITED":
          notification = botText("Transaksi dikemas kini.");
          await replyWithRecords(chatId, botText("Transaksi dikemas kini: {0}", ledgerLine(saved)), user, update.update_id, "transaction", [saved.id]);
          break;
        case "TRANSACTION_UNDONE":
          notification = botText("Transaksi dipadam.");
          await replyWithRecords(chatId, botText("Transaksi {0} dipadam.{1}", saved.description, saved.restore ? botText(" Bil {0} dibuka semula untuk {1}.", saved.restore.name, saved.restore.dueOn) : ""),
            user, update.update_id, "transaction", []);
          break;
        case "BUDGET_SAVED":
          notification = botText("Bajet disimpan.");
          await reply(chatId, botText("Bajet {0} untuk {1} disimpan dengan had {2}.", saved.label, saved.period, formatMyr(saved.amount)), undefined, user);
          break;
        case "NOTIFICATIONS_SAVED":
          notification = botText("Tetapan disimpan.");
          await reply(chatId, botText("Tetapan disimpan.\n{0}", describeNotifications(saved.settings)), undefined, user);
          break;
      }
      return;
    }
    notification = botText("Transaksi disimpan.");
    await replyWithRecords(chatId, botText("Disimpan:\n{0}", saved.map((item, index) => `${index + 1}. ${item.description}: ${formatMyr(item.amount)} · ${item.categoryName} · ${item.occurredOn}`).join("\n")),
      user, update.update_id, "transaction", saved.map((item) => item.id));
  } catch (error) {
    processingFailed = true;
    throw error;
  } finally {
    // Telegram requires this even for invalid, stale, unlinked and group taps.
    // An expired callback's permanent400 must not replace a retryable database
    // or delivery failure and make the webhook incorrectly mark its work DONE.
    try { await answerCallbackQuery(callback.id, notification); }
    catch (error) { if (!processingFailed) throw error; }
  }
}

async function processMessage(update: TelegramUpdate) {
  const message = update.message;
  if (!message || message.from.is_bot || message.chat.type !== "private" || message.chat.id !== message.from.id || !message.text?.trim()) return;
  const chatId = String(message.chat.id), telegramUserId = String(message.from.id);
  const shortcuts = new Map([["/funds", "semua tabung"], ["/tabung", "semua tabung"], ["/memori", "memori saya"], ["/memory", "memori saya"], ["/ramal", "berapa boleh belanja sehari"], ["/forecast", "berapa boleh belanja sehari"], ["/undo", "undo transaksi terakhir"]]);
  const raw = message.text.trim().replace(/^\/context (?=[48]$)/i, "/konteks ");
  const chart = /^(?:(?:tolong |boleh )?(?:tunjuk(?:kan)?|bagi|lihat|buat|show) )?(?:carta|graf|chart)(?: (?:belanja|kewangan))?(?: (bulan (?:ini|ni|lepas|lalu)|\d{4}-\d{2}))?[?.!]*$/i.exec(raw);
  const period = chart?.[1];
  const chartPeriod = period && /lepas|lalu/i.test(period) ? shiftMonth(todayInMalaysia().slice(0, 7), -1) : period && /^\d/.test(period) ? period : "";
  const text = chart ? `/carta ${chartPeriod}`.trim() : /^(?:batal|cancel|tak jadi|cancel (?:this|draft)|batalkan draf)[.!]*$/i.test(raw)
    ? "/cancel" : shortcuts.get(raw.toLowerCase()) ?? raw;
  const command = /^\/konteks (?:4|8)$/i.test(text) ? null : /^\/([a-z]+)(?:@\w+)?(?:\s+(.+))?$/i.exec(text);
  if (command && command[1].toLowerCase() === "start" && command[2]) {
    const token = command[2].trim();
    const result = /^[A-Za-z0-9_-]{32,64}$/.test(token) ? await redeemLinkToken(token, telegramUserId) : "INVALID";
    await reply(chatId, result === "CONFLICT" ? botText("Pautan atau identiti Telegram ini sudah digunakan. Semak sambungan dalam Tetapan DuitFlow.") : result === "INVALID" ? botText("Pautan tidak sah, sudah digunakan atau tamat tempoh. Jana pautan baharu dalam Tetapan DuitFlow.") : botText("Kod pengesahan DuitFlow: {0}\nMasukkan kod ini dalam Tetapan DuitFlow untuk melengkapkan sambungan. Jangan kongsi kod ini.", result.code));
    return;
  }
  const user = await resolveTelegramUser(telegramUserId);
  if (user) setBotLanguage(user.language);
  if (command && /^(?:language|bahasa)$/i.test(command[1])) {
    const choice = command[2]?.trim().toLowerCase();
    const language = choice === "en" || choice === "english" ? "en"
      : choice && /^(?:ms|bm|malay|melayu|bahasa melayu)$/.test(choice) ? "ms" : null;
    if (!language) {
      await reply(chatId, "English → /language en\nBahasa Melayu → /bahasa ms");
      return;
    }
    setBotLanguage(language);
    if (!user) { await reply(chatId, linkInstructions()); return; }
    const previous = await getActionForUpdate(user.id, telegramUserId, update.update_id);
    if (previous) { await presentStored(chatId, previous, [], user); return; }
    if (language === user.language) {
      await reply(chatId, language === "en" ? "English is already selected." : "Bahasa Melayu sudah dipilih.", undefined, user);
      return;
    }
    const result = await planAnswer(user.id, chatId, user.connectionId,
      { kind: "change", field: "language", change: { language } }, new Date());
    if (typeof result === "string") await reply(chatId, result, undefined, user);
    else await present(user, chatId, { kind: "PROPOSAL", payload: result }, [], update.update_id);
    return;
  }
  if (command && ["start", "help", "link"].includes(command[1].toLowerCase())) {
    const pending = user && await getPendingAction(user.id, telegramUserId);
    if (user && pending?.kind === "CLARIFICATION") await cancelPendingAction(user.id, telegramUserId, { connectionId: user.connectionId, updateId: update.update_id }, pending.id);
    await reply(chatId, command[1].toLowerCase() === "link" || !user ? linkInstructions() : help());
    return;
  }
  if (!user) { await reply(chatId, botText("Akaun Telegram belum disambungkan. {0}", linkInstructions())); return; }
  const turn = { connectionId: user.connectionId, updateId: update.update_id };
  const wallet = await walletAnswer(user.id, telegramUserId, user.connectionId, text);
  if (wallet !== undefined) {
    const previous = await getActionForUpdate(user.id, telegramUserId, update.update_id);
    const categories = await getTelegramCategories(user.id, telegramUserId);
    if (previous) await presentStored(chatId, previous, categories, user);
    else if (typeof wallet === "string") await reply(chatId, wallet, undefined, user);
    else if (wallet.movement) await present(user, chatId, { kind: "PROPOSAL", payload: wallet.movement }, categories, update.update_id);
    else {
      const bill = parseBillIntent(wallet.body, new Date());
      if (bill) {
        if (bill.kind === "MESSAGE") { await reply(chatId, bill.message, undefined, user); return; }
        const matches = bill.kind === "PAY" && bill.name && !recordReference(bill.name)
          ? await getTelegramBills(user.id, telegramUserId, { name: bill.name }) : [];
        if (bill.kind === "PAY" && matches.length === 1) {
          await present(user, chatId, { kind: "PROPOSAL", payload: {
            ...paymentProposal(matches[0], bill), wallet: wallet.account,
          } }, categories, update.update_id);
        } else await reply(chatId, botText("Semak nama bil di /bills. Contoh bayaran, ‘Dah bayar bil Internet RM80 guna TNG’."), undefined, user);
        return;
      }
      const loan = await debtAnswer(user.id, telegramUserId, user.connectionId, wallet.body, new Date());
      if (typeof loan === "string") await reply(chatId, loan, undefined, user);
      else {
        const parsed = loan ? { kind: "PROPOSAL" as const, payload: loan } : parseTelegramText(wallet.body, categories);
        if (parsed.kind === "UNSUPPORTED") await reply(chatId, parsed.message, undefined, user);
        else await present(user, chatId, { kind: parsed.kind, payload: { ...parsed.payload, wallet: wallet.account } }, categories, update.update_id);
      }
    }
    return;
  }
  const debt = await debtAnswer(user.id, telegramUserId, user.connectionId, text, new Date());
  if (debt !== undefined) {
    const previous = await getActionForUpdate(user.id, telegramUserId, update.update_id);
    if (previous) await presentStored(chatId, previous, [], user);
    else if (typeof debt === "string") await reply(chatId, debt, undefined, user);
    else await present(user, chatId, { kind: "PROPOSAL", payload: debt }, [], update.update_id);
    return;
  }
  if (command) {
    const name = command[1].toLowerCase();
    const operation = name === "reminders" ? "peringatan" : name === "weekly" ? "mingguan" : name === "alerts" ? "amaran" : name;
    if (operation === "peringatan" || operation === "mingguan" || operation === "amaran") {
      const previous = await getActionForUpdate(user.id, telegramUserId, update.update_id);
      if (previous) { await presentStored(chatId, previous, [], user); return; }
      const setting = await getNotificationSettings(user.id, telegramUserId);
      const change = notificationChange(operation, command[2] ?? "");
      if (!change) { await reply(chatId, `${describeNotifications(setting.settings)}\n\n${notificationHelp()}`, undefined, user); return; }
      const next = { ...setting.settings, ...change };
      if (Object.entries(next).every(([key, value]) => setting.settings[key as keyof typeof next] === value)) {
        await reply(chatId, botText("Tetapan semasa\n{0}", describeNotifications(next)), undefined, user);
        return;
      }
      await present(user, chatId, { kind: "PROPOSAL", payload: { operation: "set_notifications", version: setting.version, previous: setting.settings, next } }, [], update.update_id);
      return;
    }
    if (operation === "cancel") {
      const result = await cancelPendingAction(user.id, telegramUserId, turn);
      if ("stale" in result) return;
      await reply(chatId, botText("Cadangan atau soalan dibatalkan."));
      return;
    }
    const pending = await getPendingAction(user.id, telegramUserId);
    if (pending?.kind === "CLARIFICATION") await cancelPendingAction(user.id, telegramUserId, turn, pending.id);
    if (operation === "kategori" || operation === "categories") {
      await reply(chatId, categoryList(await getTelegramCategories(user.id, telegramUserId)), undefined, user);
      return;
    }
    if (operation === "bills") {
      const bills = await getTelegramBills(user.id, telegramUserId);
      await replyWithRecords(chatId, billList(bills, todayInMalaysia()), user, update.update_id, "bill", bills.slice(0, 10).map((bill) => bill.id));
      return;
    }
    if (!["balance", "budget", "report", "carta", "chart"].includes(operation)) { await reply(chatId, help()); return; }
    const periodResult = monthSchema.safeParse(command[2]?.trim() ?? todayInMalaysia().slice(0, 7));
    if (!periodResult.success) { await reply(chatId, botText("Bulan tidak sah. Cuba /balance atau /balance 2026-11 (YYYY-MM, tahun 2000–2100).")); return; }
    const period = periodResult.data;
    let delivered: boolean;
    const rememberCommand = () => setTelegramFinanceTopic(user.id, telegramUserId, user.connectionId, update.update_id,
      operation === "budget" ? { operation: "budget_status", period }
        : operation === "balance" ? { operation: "net_for_period", period }
        : { operation: "report_for_period", period, view: "FULL" }, new Date());
    if (operation === "budget") {
      const budgets = await getTelegramBudgets(user.id, telegramUserId, period);
      delivered = await reply(chatId, budgets.length ? botText("Bajet {0}:\n{1}", period, budgets.map((row) => botText("{0}: belanja {1} / {2}; baki {3}", row.categoryName, formatMyr(row.spent), formatMyr(row.limitAmount), formatMyr(row.remaining))).join("\n")) : botText("Tiada bajet untuk {0}. Cuba ‘Bajet makan {1} RM400’.", period, period), undefined, user);
    } else {
      const report = await getTelegramReport(user.id, telegramUserId, period);
      if (operation === "carta" || operation === "chart") {
        const image = await import("./chart").then(({ renderChart }) => renderChart(report, period)).catch(() => null);
        if (image) {
          const current = await resolveTelegramUser(chatId);
          if (current?.id !== user.id || current.connectionId !== user.connectionId) return;
          const caption = [`DuitFlow · ${period}`, botText("Pendapatan {0} · Belanja {1} · Bersih {2}", formatMyr(report.income), formatMyr(report.expense), formatMyr(report.net)),
            ...report.breakdown.slice(0, 5).map((item) => `${item.categoryName} · ${formatMyr(item.amount)}`), `/report ${period}`].join("\n");
          try { await sendPhoto(chatId, image, caption); await rememberCommand(); return; }
          catch (error) {
            if (!(error instanceof TelegramTransportError) || error.retryable) throw error;
          }
        }
        if (await reply(chatId, renderMonthlyReport(report, period, "FULL"), undefined, user)) await rememberCommand();
        return;
      }
      const content = renderMonthlyReport(report, period, operation === "balance" ? "BALANCE" : "FULL");
      delivered = operation === "report"
        ? await replyWithRecords(chatId, content, user, update.update_id, "transaction", report.recent.map((row) => row.id))
        : await reply(chatId, content, undefined, user);
    }
    if (delivered) await rememberCommand();
    return;
  }
  if (/^(?:help|what can you do|apa (?:yang )?(?:kau|awak|anda|bot) boleh buat|apa fungsi (?:kau|awak|bot)|boleh bantu)[?!.]*$/i.test(text)) {
    await reply(chatId, help());
    return;
  }
  const greeting = /^(?:hi|hai|helo|hello|hey|salam|assalamualaikum)(?:[,.!]+\s*|\s+|$)/i;
  const greeted = text.replace(greeting, "").trim() || (user.freeChat ? text : "");
  if (!greeted) {
    await reply(chatId, botText("Hai! Nak catat apa hari ini? Boleh juga tanya ‘berapa aku spend bulan ni?’ atau ‘ada bil kena bayar tak?’"));
    return;
  }
  if (!user.freeChat && mealSmallTalk.test(greeted)) {
    await reply(chatId, botText("Kalau bot boleh makan, saya dah pesan nasi lemak 😄"));
    return;
  }
  const friendly = conversationalReply(greeted) ??
    (/^(?:terima kasih|tq|thanks|thank you)[.!]*$/i.test(greeted) ? botText("Sama-sama!") : null);
  if (friendly && (!user.freeChat || financialLanguage.test(greeted) || /\b(?:duitflow|edit|rekod|record|catat|tambah|ubah|tukar|delete|padam)\b/i.test(greeted))) { await reply(chatId, friendly); return; }
  const chatText = greeted.replace(/^(?:please )?(?:add|record|log) (?:an? )?(?!category\b|bill\b|budget\b)(?:transaction )?/i, "")
    .replace(/^(?:(?:boleh(?:\s+tolong)?|tolong|(?:aku|saya)\s+(?:nak|mahu))\s+)?(?:catat(?:kan)?|rekod(?:kan)?)\s+/i, "");

  const now = new Date();
  const categories = await getTelegramCategories(user.id, telegramUserId);
  const previousDelivery = await getActionForUpdate(user.id, telegramUserId, update.update_id);
  if (previousDelivery) { await presentStored(chatId, previousDelivery, categories, user); return; }
  const pending = await getPendingAction(user.id, telegramUserId);
  const clarification = pending?.kind === "CLARIFICATION" ? pending : undefined;
  const dismissClarification = async () => {
    if (clarification) await cancelPendingAction(user.id, telegramUserId, turn, clarification.id);
  };
  const updateId = update.update_id;
  const latestTopic = () => getTelegramFinanceTopic(user.id, telegramUserId, user.connectionId, updateId, now);
  const askScope = () => reply(chatId, botText("Semakan mana yang anda maksudkan? Cuba “Berapa saya belanja minggu lepas?” atau sebut kategori dan tempoh."), undefined, user);
  const askCategory = () => reply(chatId, botText("Kategori mana yang anda maksudkan? Balas dengan nama kategori dan “pula”, contohnya “Makan pula?”."), undefined, user);
  const answerReview = async (review: Review, analysis?: Awaited<ReturnType<typeof monthlyAnalysis>>) => {
    await dismissClarification();
    const answer = await buildReview(user.id, telegramUserId, review, now, analysis);
    if (review.tools.includes("summary") || review.tools.includes("budgets")) {
      const { memory } = await getPlanningMemory(user.id, telegramUserId, user.connectionId);
      const hints = [];
      if (memory.priority === "bil") hints.push(botText("Keutamaan anda ialah bil. Semak /bills sebelum belanja pilihan."));
      if (memory.priority === "hutang") hints.push(botText("Keutamaan anda ialah hutang. Semak tarikh ansuran di /bills."));
      if (memory.funds?.length) hints.push(botText("Anda ada {0} tabung. Semak kemajuan di /tabung.", memory.funds.length + 1));
      else if (memory.goal) hints.push(botText("Sasaran {0} · {1}. Tanya ‘Bila boleh capai sasaran?’", memory.goal.name, formatMyr(memory.goal.target)));
      else if (memory.priority === "simpanan") hints.push(botText("Keutamaan anda ialah simpanan. Tetapkan sasaran melalui /memori."));
      if (hints.length) answer.text = hints.join("\n") + "\n\n" + answer.text;
    }
    if (await replyWithRecords(chatId, answer.text, user, updateId, "transaction", answer.ids))
      await setTelegramFinanceTopic(user.id, telegramUserId, user.connectionId, updateId, answer.topic, now);
  };
  const answerContinuation = async (topic: FinanceTopicQuery | HistoryQuery | null, focus: Focus) => {
    const query = revisit(topic, focus, now);
    if (!topic) return false;
    if (!query) {
      if (topic.operation === "top_categories" || topic.operation === "budget_status" ||
          (topic.operation === "assistant_review" && topic.tools[0] === "budgets")) await askCategory();
      else await askScope();
      return true;
    }
    // A monthly category total already fits on one line. Re-read it using
    // the compact format instead of expanding it into a history report.
    const answer = focus === "simple" && topic.operation === "spend_by_category"
      ? { text: renderFinanceAnswer(await queryTelegramFinance(user.id, telegramUserId, topic, now)), ids: [] }
      : await searchHistory(user.id, telegramUserId, query, focus);
    const delivered = await replyWithRecords(chatId, answer.text, user, updateId, "transaction", answer.ids);
    if (delivered) await setTelegramFinanceTopic(user.id, telegramUserId, user.connectionId, updateId, withoutOffer(topic), now);
    return true;
  };
  const activePurchase = purchaseSchema.safeParse(clarification?.payload).data;
  const purchase = purchaseTurn(greeted, activePurchase);
  if (purchase) {
    if (typeof purchase === "string") {
      if (purchase === "cancel") await dismissClarification();
      await reply(chatId, purchase === "cancel" ? botText("Simulasi dibatalkan.") : purchase, undefined, user);
    } else if ("operation" in purchase) {
      await present(user, chatId, { kind: "CLARIFICATION", payload: purchase }, categories, updateId, clarification?.id, pending?.id ?? null);
    } else {
      const result = await planAnswer(user.id, chatId, user.connectionId, purchase, now);
      if (typeof result === "string") await reply(chatId, result, undefined, user);
      else await present(user, chatId, { kind: "PROPOSAL", payload: result }, categories, updateId, clarification?.id, pending?.id ?? null);
    }
    return;
  }
  const accept = /^(?:(?:ha|haa|haah)[ ,]+)?(?:ya|yes|ok|okay|boleh|sahkan|go ahead)(?:[, ]+(?:buatlah|buat la|teruskan|please))?[.!]*$/i.test(chatText);
  const decline = /^(?:tak|tidak|tak perlu|tak payah|no|nope|not now)(?:[, ]+(?:thanks|thank you|terima kasih))?[.!]*$/i.test(chatText);
  if ((accept || decline) && !pending && user.assistant && !/^sahkan/i.test(chatText)) {
    const last = await getTelegramFinanceTurn(user.id, telegramUserId, user.connectionId, updateId, now);
    const topic = last?.query;
    const nextCheck = topic?.operation === "assistant_review" && topic.nextCheck;
    if (decline && topic && (last?.offer || nextCheck)) {
      await setTelegramFinanceTopic(user.id, telegramUserId, user.connectionId, updateId, withoutOffer(topic), now);
      await reply(chatId, botText("Baik, kita berhenti di sini dulu."), undefined, user);
      return;
    }
    if (last?.offer && await answerContinuation(topic ?? null, last.offer)) return;
    if (nextCheck) {
      await answerReview({ tools: [nextCheck] });
      return;
    }
  }
  if (decline && pending) {
    await reply(chatId, botText("Draf masih belum disimpan. Taip /cancel untuk batalkan draf."), undefined, user);
    return;
  }
  if (accept) {
    const response = pending?.kind === "PROPOSAL" ? botText("Tekan butang Sahkan pada cadangan tertentu untuk menyimpan. /cancel untuk batal.") : botText("Baik. Beritahu saya apa yang nak dicatat atau disemak.");
    if (pending || !user.freeChat || /^sahkan/i.test(chatText)) {
      if (clarification) await presentStored(chatId, clarification, categories, user);
      else await reply(chatId, response);
      return;
    }
  }
  const contextForChat = () => readRecordContext(user.id, telegramUserId, user.connectionId, updateId, now);
  const showBills = (bills: Awaited<ReturnType<typeof getTelegramBills>>, content = describeBillLookup(bills)) =>
    replyWithRecords(chatId, content, user, updateId, "bill", bills.slice(0, 10).map((bill) => bill.id));
  const ledgerSelection = transactionSelectionSchema.safeParse(clarification?.payload);
  const payState = billPaymentClarificationSchema.safeParse(clarification?.payload);
  const reference = recordReference(chatText.replace(/^yg /i, "yang "));
  const request = chatText.replace(/^(?:tolong|boleh(?: tak)?(?: tolong)?|please|(?:can|could) you(?: please)?)\s+(?=(?:tukar|ubah|padam|hapus|jeda|aktifkan|tambah|tetapkan|delete|change|edit|update|remove|set|add|rename)\b)/i, "")
    .replace(/^(?:tolong|boleh tolong|please|can you please|can you|could you)\s+/i, "").trim();
  if (/^(?:(?:senarai(?:kan)?|tunjuk(?:kan)?|show|list)\s+)?(?:semua |my )?(?:kategori|categories)(?: saya| aku)?[.?!]*$/i.test(request)) {
    await reply(chatId, categoryList(categories), undefined, user);
    return;
  }
  const revision = !clarification && reviseDraft(request, pending?.payload, categories, now);
  if (revision) {
    if ("error" in revision) await reply(chatId, revision.error!, undefined, user);
    else {
      const updated = await replacePendingAction(user.id, telegramUserId, "PROPOSAL", revision.payload, turn,
        { pendingId: pending!.id, revision: true });
      if (updated) await presentStored(chatId, updated, categories, user);
      else await reply(chatId, botText("Draf telah berubah atau luput. Semak cadangan terkini dahulu."), undefined, user);
    }
    return;
  }
  const planning = planRequest(request);
  if (planning) {
    const result = await planAnswer(user.id, telegramUserId, user.connectionId, planning, now);
    if (typeof result === "string") {
      if (activePurchase && clarification && (planning.kind === "purchase" || planning.kind === "subscription"))
        await dismissClarification();
      await reply(chatId, result, undefined, user);
    } else await present(user, chatId, { kind: "PROPOSAL", payload: result }, categories, updateId, clarification?.id, pending?.id ?? null);
    return;
  }
  const management = parseManagement(request, categories);
  if (management) {
    if (management.error) await reply(chatId, management.error, undefined, user);
    else if (management.proposal) await present(user, chatId, { kind: "PROPOSAL", payload: management.proposal }, categories, updateId);
    else if (management.bill) {
      const { name, change } = management.bill;
      const target = recordReference(name);
      const id = target && target.kind !== "transaction" ? chosenId(referenceIds(await contextForChat(), "bill"), target) : undefined;
      if (target && !id) { await reply(chatId, botText("Pilih satu bil daripada /bills atau sebut nama penuhnya.")); return; }
      const proposal = await proposeBillChange(user.id, telegramUserId, id ? { id } : { name }, change);
      if ("error" in proposal) await reply(chatId, proposal.error!, undefined, user);
      else await present(user, chatId, { kind: "PROPOSAL", payload: proposal }, categories, updateId);
    }
    return;
  }
  const budget = parseBudgetChange(request, categories, now);
  if (budget) {
    if ("error" in budget) await reply(chatId, budget.error!, undefined, user);
    else {
      const proposal = await proposeBudget(user.id, telegramUserId, budget.category.id, budget.month, budget.amount);
      if ("error" in proposal) await reply(chatId, proposal.error!, undefined, user);
      else await present(user, chatId, { kind: "PROPOSAL", payload: proposal }, categories, updateId);
    }
    return;
  }
  const ledgerChange = parseLedgerChange(request, categories, now);
  const proposeTransaction = async (id: string, change: Extract<FinanceMutation, { operation: "change_transaction" }>["change"], clarificationId?: string) => {
    const proposal = await proposeLedgerChange(user.id, telegramUserId, id, change);
    if ("error" in proposal) await reply(chatId, proposal.error!, undefined, user);
    else await present(user, chatId, { kind: "PROPOSAL", payload: proposal }, categories, updateId, clarificationId);
  };
  if (/\b(?:salah|tersalah|silap|wrong|mistake|sepatutnya|should have been)\b/i.test(request)
    && /\b(?:belanja|perbelanjaan|expense|spending)\b/i.test(request)) {
    const dates = request.match(/\b(?:semalam|yesterday|hari ini|today)\b/gi);
    const amount = scenarioAmount(request);
    if (!amount || dates?.length !== 1 || /\b(?:jangan|bukan|padam|delete|not|ignore|abaikan)\b/i.test(request)) {
      await reply(chatId, botText("Belanja hari mana dan berapa amaun yang betul? Cuba ‘Belanja semalam sepatutnya RM15’."));
      return;
    }
    const expenseDate = resolveRelativeDate(/semalam|yesterday/i.test(dates[0]) ? "semalam" : "today", now);
    const rows = await findLedgerRecords(user.id, telegramUserId, { expenseDate });
    const change = { mode: "edit" as const, amount };
    if (rows.length === 1) await proposeTransaction(rows[0].id, change);
    else if (rows.length > 1 && rows.length <= 10) {
      await present(user, chatId, { kind: "CLARIFICATION", payload: { operation: "choose_transaction", change, choices: rows.map((row) => row.id) } }, categories, updateId);
    } else await reply(chatId, rows.length ? botText("Terlalu banyak padanan. Cari transaksi mengikut nama dahulu.") : botText("Tiada belanja direkod pada tarikh itu."), undefined, user);
    return;
  }
  if (ledgerChange) {
    if ("error" in ledgerChange) { await reply(chatId, ledgerChange.error!, undefined, user); return; }
    const target = ledgerChange.reference;
    const contextIds = target && target.kind !== "bill" ? referenceIds(await contextForChat(), "transaction") : [];
    const matches = target
      ? await findLedgerRecords(user.id, telegramUserId, { ids: contextIds })
      : await findLedgerRecords(user.id, telegramUserId, ledgerChange.last ? { last: true }
        : { name: ledgerChange.name, occurredOn: ledgerChange.today ? todayInMalaysia(now) : undefined });
    const ids = matches.map((row) => row.id);
    if (target && target.index !== null) {
      // Resolve against the original numbered list, even if a row disappeared.
      const chosen = chosenId(contextIds, target);
      if (chosen && ids.includes(chosen)) await proposeTransaction(chosen, ledgerChange.change);
      else await reply(chatId, botText("Nombor transaksi itu tidak tersedia. Gunakan /report atau sebut nama transaksi."), undefined, user);
    } else if (matches.length === 1 && (!target || contextIds.length === 1)) {
      await proposeTransaction(matches[0].id, ledgerChange.change);
    } else if (matches.length) {
      await present(user, chatId, { kind: "CLARIFICATION", payload: { operation: "choose_transaction", change: ledgerChange.change, choices: ids.slice(0, 10) } }, categories, updateId);
    } else {
      await reply(chatId, botText("Saya tak jumpa transaksi anda yang sepadan. Gunakan /report untuk pilih rekod atau sebut nama transaksi."), undefined, user);
    }
    return;
  }
  if (ledgerSelection.success && reference && reference.kind !== "bill") {
    const id = chosenId(ledgerSelection.data.choices, reference);
    if (id) await proposeTransaction(id, ledgerSelection.data.change, clarification?.id);
    else await presentStored(chatId, clarification!, categories, user);
    return;
  }
  const explainSpending = async () => {
    await dismissClarification();
    const answer = await explainSpendingChange(user.id, telegramUserId, now);
    await replyWithRecords(chatId, answer.text, user, updateId, "transaction", answer.ids);
  };

  const answerHistory = async (request: HistoryRequest) => {
    if ("error" in request) { await reply(chatId, request.error, undefined, user); return; }
    await dismissClarification();
    const answer = await searchHistory(user.id, telegramUserId, request.query);
    if (await replyWithRecords(chatId, answer.text, user, updateId, "transaction", answer.ids))
      await setTelegramFinanceTopic(user.id, telegramUserId, user.connectionId, updateId, request.query, now);
  };
  const questionText = normalizeQuestion(request, now);
  const next = !clarification && historyFollowup(questionText, now);
  const nextCategory = !clarification && !next && categoryFollowup(questionText, categories);
  // A price alone can answer a hypothetical check. Never steal a pending
  // draft's answer or a numbered record selection to complete a simulation.
  const price = !pending && explicitCurrency.test(request) && replyAmount(request);
  const previousTopic = next || nextCategory || price ? await latestTopic() : null;
  if (next && previousTopic) {
    const continuation = continueHistory(previousTopic, next, now);
    if (continuation) { await answerHistory(continuation); return; }
    if (next.order) { await answerContinuation(previousTopic, "details"); return; }
  }

  const answerFinance = async (directQuestion: FinanceQuery | null, followup: FinanceFollowup | null, offer?: DetailOffer) => {
    if (followup?.kind === "PERIOD" && !["this_month", "last_month"].includes(followup.period) && !monthSchema.safeParse(followup.period).success) {
      await reply(chatId, botText("Bulan tidak sah. Cuba YYYY-MM, contohnya 2026-11 (tahun 2000–2100)."));
      return;
    }
    const topic = !followup ? null : next || price ? previousTopic : await latestTopic();
    if (topic?.operation === "search_records") {
      if (followup?.kind === "PERIOD") {
        const period = historyFollowup(followup.period.replace("_", " "), now);
        const continuation = period && continueHistory(topic, period, now);
        if (continuation) { await answerHistory(continuation); return; }
      }
      await reply(chatId, botText("Nak tukar tempoh carian? Cuba ‘minggu lepas pula?’ atau sebut soalan penuh."));
      return;
    }
    if (topic?.operation === "assistant_review" && topic.tools.includes("scenario") && followup?.kind === "AMOUNT") {
      await answerReview({ tools: ["scenario"], amount: followup.amount });
      return;
    }
    const question = directQuestion ?? (topic && followup ? continueFinanceTopic(topic, followup) : null);
    if (!question) {
      await reply(chatId, botText("Sebut soalan penuh supaya saya tahu apa yang nak disemak. Nak semak belanja, bajet atau laporan?"));
      return;
    }
    await dismissClarification();
    const answer = await queryTelegramFinance(user.id, telegramUserId, question, now);
    const suggestion = !pending && offer && (answer.kind === "SPEND" || answer.kind === "NET" ||
      (answer.kind === "TOTAL" && answer.type === "EXPENSE")) ? offer : undefined;
    const prompts = {
      why: botText("Nak tengok belanja mana yang paling besar?"),
      details: botText("Nak saya tunjuk transaksi di sebalik jumlah ini?"),
      reduce: botText("Nak contoh cara kurangkan belanja ini?"),
    };
    const content = renderFinanceAnswer(answer, user.assistant) + (suggestion ? "\n\n" + prompts[suggestion] : "");
    const records = answer.kind === "RECENT" ? answer.rows : answer.kind === "REPORT" && answer.view === "FULL" ? answer.report.recent : null;
    const delivered = records
      ? await replyWithRecords(chatId, content, user, updateId, "transaction", records.map((row) => row.id))
      : await reply(chatId, content, undefined, user);
    if (delivered && "month" in answer) {
      const remembered = financeTopicQuerySchema.safeParse(answer.kind === "PURCHASE" || answer.kind === "PURCHASE_AMOUNT"
        ? { operation: "purchase_check", categoryName: answer.categoryName, period: answer.month }
        : { ...question, period: answer.month });
      if (remembered.success) await setTelegramFinanceTopic(user.id, telegramUserId, user.connectionId, updateId, remembered.data, now, suggestion);
    }
  };
  if (price && (previousTopic?.operation === "purchase_check" ||
      (previousTopic?.operation === "assistant_review" && previousTopic.tools.includes("scenario")))) {
    await answerFinance(null, { kind: "AMOUNT", amount: price });
    return;
  }
  if (/^(?:(?:ok|okay|baik)[ ,]+)?(?:ikut cadangan tadi|buat macam yang (?:kau |awak )?cadangkan tadi|guna cadangan pertama|use (?:that|the first) suggestion)[.!]*$/i.test(request)) {
    const topic = await latestTopic();
    const target = topic?.operation === "assistant_review" && topic.period === todayInMalaysia(now).slice(0, 7) && topic.tools.includes("plan") && topic.suggestionCategory;
    const ideas = target && await budgetIdeas(user.id, telegramUserId, now);
    const idea = ideas && ideas.find((row) => row.category.id === target);
    if (!idea || topic?.operation !== "assistant_review") {
      await reply(chatId, botText("Minta cadangan baharu dengan ‘Susun bajet ikut tiga bulan lepas’."), undefined, user);
      return;
    }
    const proposal = await proposeBudget(user.id, telegramUserId, idea.category.id, topic.period, idea.amount);
    if ("error" in proposal || proposal.previous) {
      await reply(chatId, botText("Bajet sudah berubah. Semak /budget dahulu."), undefined, user);
      return;
    }
    await present(user, chatId, { kind: "PROPOSAL", payload: proposal }, categories, updateId);
    return;
  }
  if (nextCategory) {
    const query = categoryHistory(previousTopic, nextCategory, now);
    if (query) {
      await answerHistory({ query });
    } else if (previousTopic && previousTopic.operation !== "search_records" &&
      !(previousTopic.operation === "total_for_period" && previousTopic.type === "INCOME")) {
      const budget = previousTopic.operation === "budget_status" || previousTopic.operation === "purchase_check" ||
        (previousTopic.operation === "assistant_review" && previousTopic.tools[0] === "budgets");
      await answerFinance({ operation: budget ? "budget_status" : "spend_by_category", period: previousTopic.period, categoryName: nextCategory }, null);
    } else await reply(chatId, botText("Sebut tempoh dan kategori dahulu, contohnya “Berapa belanja makan minggu lepas?”"));
    return;
  }
  const local = parseTelegramText(chatText, categories, now);
  const review = localReview(questionText);
  const directQuestion = parseFinanceQuestion(questionText, categories);
  const followup = directQuestion ? null : parseFinanceFollowup(questionText);
  const history = parseHistory(questionText, categories, now);
  if (history && "error" in history) { await answerHistory(history); return; }
  const combined = local.kind === "UNSUPPORTED" && /\b(?:dan|and|serta|plus)\b/i.test(request)
    && /\b(?:bajet|budgets?|trend|bil|bills|cashflow|cash flow|komitmen|commitments|kewangan)\b/i.test(request);
  const cue = !clarification && localContinuation(questionText);
  const change = asksWhySpendingChanged(questionText);
  if (change && !currentReviewPeriod(questionText)) {
    await reply(chatId, botText("Saya boleh bandingkan belanja bulan ini dengan tempoh yang sama bulan lepas. Untuk bulan lain, cuba “Analisis kewangan 2024-02”."), undefined, user);
    return;
  }
  const openQuestion = review || combined || cue || change || (!directQuestion && !history && questionOrRequest.test(request)) ||
    /\b(?:review|explain|macam mana|bagaimana|check|cuba|tengok|bandingkan|compare|mana|bocor|cashflow|rasa|risau|nasihat|cadang(?:kan|an)?|jimat|berjimat|boros|kenapa|kewangan|mampu|cukup|patut|bantu|help|finances|financial|advice|afford|worried|should|why|save|overspend(?:ing)?)\b/i.test(request);
  let dispatched = false;
  const feedback = () => {
    dispatched = true;
    return triedAssistant ? showTyping(chatId) : reply(chatId, botText("Sedang memproses…"), undefined, user);
  };
  let assistantBill: BillIntent | undefined;
  const billIntent = parseBillIntent(request, now);
  const billRead = billIntent?.kind === "NEXT" || billIntent?.kind === "LIST";
  const knownRead = Boolean(history || directQuestion || review || change || billRead);
  const financeLanguage = knownRead || financialLanguage.test(request) || financialLanguage.test(questionText);
  // Never pass pending answers, named bill targets or a completed entry to free chat.
  const aside = clarification && !financeLanguage && !/\d/.test(request) && /[?？]$/.test(request)
    && /^(?:kenapa|mengapa|apa|bagaimana|siapa|why|how|what|who|can you explain)\b/i.test(request);
  const eligible = !reference && !followup && (!billIntent || billRead) && (!clarification || aside)
    && (knownRead || mealSmallTalk.test(request) || conversationalTurn(greeted, local));
  // Free chat is the only mode allowed to interpret the full conversational
  // turn. Keep named ledger searches and literal entry details on the server.
  const freeText = user.freeChat && eligible && !history?.query.keyword
    ? prepareDialogue(text, categories, financeLanguage) : null;
  const projectedReview = !freeText && user.assistant && eligible && !clarification && openQuestion && !history
    && (!directQuestion || review || combined || directQuestion.operation === "analyze_for_period")
    && prepareAiInput(chatText, categories);
  const triedAssistant = Boolean((freeText || projectedReview) && getAiConfig(process.env));
  if (triedAssistant) {
    const context = freeText ? await dialogueContext(user.id, telegramUserId, user.connectionId, updateId, now) : undefined;
    if (context === null) return;
    const topic = context ? context.latest : await latestTopic();
    const previous = previousSignal(topic);
    const snapshot = !freeText || (financeLanguage && (!knownRead || review || combined || directQuestion?.operation === "analyze_for_period"))
      ? await monthlyAnalysis(user.id, telegramUserId, now) : undefined;
    const signals = snapshot ? signalsFor(snapshot, previous) : undefined;
    const dialogue = freeText && context ? {
      text: freeText, history: context.history, ...(context.style ? { style: context.style } : {}),
      ...(!signals && previous !== "none" ? { previous } : {}),
    } : undefined;
    const intent = await interpretTelegramWithAi(user.id, telegramUserId, user.connectionId, chatText, categories, local, now,
      feedback, signals, dialogue);
    if (dispatched && !await canUseAiResult(user.id, telegramUserId, turn, dialogue ? "free" : "assistant")) return;
    // A whole-message cue is more specific than a model guess. A new
    // financial question or time window takes precedence over either.
    const focus = cue || (intent?.kind === "CONTINUE" && intent.focus);
    if ((accept || decline) && intent?.kind !== "ANSWER") {
      await reply(chatId, botText("Baik. Beritahu saya apa yang nak dicatat atau disemak."), undefined, user);
      return;
    }
    const specific = history || billRead || (directQuestion && directQuestion.operation !== "analyze_for_period" && !combined);
    const newScope = /\d|\b(?:yesterday|semalam|hari ini|today|bulan|months?|minggu|weeks?|tahun|years?)\b/i.test(questionText);
    if (!aside && focus && !specific && !newScope && (cue || !knownRead)) {
      if (await answerContinuation(topic, focus)) return;
      if (!knownRead && intent?.kind !== "ANSWER") {
        await askScope();
        return;
      }
    }
    if (freeText && !financeLanguage && !freeText.includes("[AMOUNT]") && intent?.kind === "ANSWER") {
      const delivered = await reply(chatId, intent.text, undefined, user);
      if (delivered) await dialogueMemory(user.id, telegramUserId, user.connectionId, updateId, now, { question: freeText, answer: intent.text });
      return;
    }
    if (friendly) { await reply(chatId, friendly); return; }
    if (aside) { await presentStored(chatId, clarification!, categories, user); return; }
    // The provider may select a read or a combination. Preserve a specific
    // user-supplied date, amount, type or filter even if the model missed it.
    if (!specific && intent?.kind === "REVIEW" &&
        (!directQuestion || "period" in directQuestion && directQuestion.period === "this_month")) {
      const selected = intent.review;
      const tools = [...new Set([...(review?.tools ?? []), ...selected.tools])].slice(0, 3);
      await answerReview({ ...selected, tools, amount: review?.amount ?? selected.amount, offer: selected.offer ?? review?.offer }, snapshot);
      return;
    }
    if (review) { await answerReview(review, snapshot); return; }
    if (history) { await answerHistory(history); return; }
    if (directQuestion && !change) {
      const offer = intent?.kind === "FINANCE" && intent.query.operation === directQuestion.operation ? intent.offer : undefined;
      await answerFinance(directQuestion, null, offer);
      return;
    }
    if (!billRead && !change) {
      if (intent?.kind === "FINANCE") { await answerFinance(intent.query, null, intent.offer); return; }
      if (intent?.kind === "FOLLOWUP") { await answerFinance(null, intent.followup); return; }
      if (intent?.kind === "HISTORY") { await answerHistory(intent); return; }
      if (intent?.kind === "SPENDING_CHANGE") { await explainSpending(); return; }
      if (intent?.kind === "BILL") assistantBill = intent.bill;
      if (intent?.kind === "CLARIFY" || intent?.kind === "CONTINUE") {
        await reply(chatId, botText("Boleh jelaskan sikit? Kalau tentang rekod DuitFlow, sebut kategori atau tempoh yang nak disemak."));
        return;
      }
    }
  }
  if (!triedAssistant && cue) {
    if (await answerContinuation(await latestTopic(), cue)) return;
    if (!knownRead) { await askScope(); return; }
  }
  if (friendly) { await reply(chatId, friendly); return; }
  if (review) { await answerReview(review); return; }
  if (change) { await explainSpending(); return; }
  if (history) { await answerHistory(history); return; }
  if (/^(?:how am i doing(?: financially)?|how are my finances|what(?:'s| is) my financial (?:situation|status)|(?:semak|ringkasan|status|macam mana|bagaimana)(?: keadaan)? (?:akaun|kewangan|duit)(?: aku| saya|ku)?(?: sekarang| hari ini)?)[?!.,]*$/i.test(request)) {
    await dismissClarification();
    const period = todayInMalaysia(now).slice(0, 7);
    const query = { operation: "analyze_for_period", period, focus: "OVERVIEW" } as const;
    const analysis = await queryTelegramFinance(user.id, telegramUserId, query, now);
    const bills = await getTelegramBills(user.id, telegramUserId, undefined, now);
    const summary = renderFinanceAnswer(analysis) + "\n\n" + billList(bills, todayInMalaysia(now));
    if (await replyWithRecords(chatId, summary, user, updateId, "bill", bills.slice(0, 10).map((row) => row.id)))
      await setTelegramFinanceTopic(user.id, telegramUserId, user.connectionId, updateId, query, now);
    return;
  }
  if (directQuestion || followup) {
    await answerFinance(directQuestion, followup);
    return;
  }
  const transactionFollowup = clarification ? continueClarification(clarification.payload, chatText, categories, now) : null;
  if (transactionFollowup && transactionFollowup.kind !== "UNSUPPORTED") {
    await present(user, chatId, transactionFollowup, categories, update.update_id, clarification?.id);
    return;
  }
  const billState = billClarificationSchema.safeParse(clarification?.payload);
  const billFollowup = billState.success ? continueBillDraft(billState.data.bill, chatText, categories, now) : null;
  if (billFollowup) {
    // Resolve a bill name supplied in the follow-up just like an initial name.
    if (!billState.data?.bill.name && billFollowup.name) {
      const matches = await getTelegramBills(user.id, telegramUserId, { name: billFollowup.name }, now);
      if (matches.length) {
        await dismissClarification();
        await showBills(matches);
        return;
      }
    }
    await present(user, chatId, prepareBillDraft(billFollowup, categories), categories, update.update_id, clarification?.id);
    return;
  }
  const paymentName = payState.success ? readBillNameReply(chatText) : undefined;
  const paymentFollowup = payState.success && (paymentName || (reference && reference.kind !== "transaction"))
    ? { kind: "PAY" as const, name: paymentName ?? chatText, payment: payState.data.payment } : undefined;
  if (reference && !paymentFollowup) {
    const context = await contextForChat();
    const kind = reference.kind ?? context?.kind;
    const ids = kind ? referenceIds(context, kind) : [];
    const id = chosenId(ids, reference);
    if (kind === "bill" && ids.length) {
      if (reference.index !== null && !id) { await reply(chatId, botText("Pilih nombor bil dalam senarai."), undefined, user); return; }
      const bills = await getTelegramBills(user.id, telegramUserId, { ids: id ? [id] : ids }, now);
      if (id) await showBills(bills);
      else await reply(chatId, botText("Bil mana? Balas dengan nombor.\n{0}", choiceLines(ids, bills, (row) => `${row.name} · ${formatMyr(row.amount)} · ${row.nextDueOn}`)), undefined, user);
    } else if (kind === "transaction" && ids.length) {
      const rows = await findLedgerRecords(user.id, telegramUserId, { ids: id ? [id] : ids });
      if (id && rows.length) await replyWithRecords(chatId, ledgerLine(rows[0]), user, updateId, kind, [id]);
      else await reply(chatId, botText("Pilih nombor transaksi yang masih tersedia.\n{0}", choiceLines(ids, rows, ledgerLine)), undefined, user);
    } else await reply(chatId, botText("Saya perlukan rekod yang dimaksudkan. Gunakan /bills atau /report dan pilih nombor daripada senarai."), undefined, user);
    return;
  }
  const handleBill = async (bill: BillIntent, continuingPayment = false, fromAi = false) => {
    const presentBill = (result: Proposed) => fromAi ? presentAi(result)
      : present(user, chatId, result, categories, updateId, continuingPayment ? clarification?.id : undefined);
    if (bill.kind === "MESSAGE") { await reply(chatId, bill.message); return; }
    if (bill.kind === "PAY") {
      const target = bill.name ? recordReference(bill.name) : null;
      const ids = target && target.kind !== "transaction"
        ? (continuingPayment && payState.success ? payState.data.choices : undefined) ?? referenceIds(await contextForChat(), "bill")
        : [];
      const chosen = target ? chosenId(ids, target) : undefined;
      if (target?.index != null && !chosen && continuingPayment) {
        await presentStored(chatId, clarification!, categories, user);
        return;
      }
      const filter = target ? { ids: chosen ? [chosen] : ids }
        : bill.name ? { name: bill.name } : { all: true as const };
      const matches = (await getTelegramBills(user.id, telegramUserId, filter, now)).filter((match) => match.active);
      if (matches.length === 1 && (chosen || (!target && bill.name))) {
        const [match] = matches;
        await presentBill({ kind: "PROPOSAL", payload: paymentProposal(match, bill) });
      } else if ((!target && bill.name) || chosen) {
        if (matches.length > 1) {
          await presentBill({ kind: "CLARIFICATION", payload: { operation: "pay_bill", payment: bill.payment, choices: matches.slice(0, 10).map((item) => item.id) } });
        } else await reply(chatId, describeBillLookup([]), undefined, user);
      } else {
        const choices = matches.length ? matches : await getTelegramBills(user.id, telegramUserId, { all: true }, now);
        await presentBill({ kind: "CLARIFICATION", payload: { operation: "pay_bill", payment: bill.payment, ...(choices.length ? { choices: choices.slice(0, 10).map((item) => item.id) } : {}) } });
      }
      return;
    }
    const name = bill.kind === "DRAFT" ? bill.bill.name : bill.kind === "LOOKUP" ? bill.name : undefined;
    const target = name ? recordReference(name) : null;
    if (target) {
      const ids = target.kind === "transaction" ? [] : referenceIds(await contextForChat(), "bill");
      const id = chosenId(ids, target);
      if (target.index !== null && !id) { await reply(chatId, botText("Pilih nombor daripada senarai /bills."), undefined, user); return; }
      await showBills(await getTelegramBills(user.id, telegramUserId, { ids: id ? [id] : ids }, now));
      return;
    }
    const filter = bill.kind === "NEXT" ? { next: true as const, installmentsOnly: bill.installmentsOnly } : name ? { name, includeCompleted: bill.kind === "LOOKUP" } : undefined;
    const matches = filter || bill.kind === "LIST" ? await getTelegramBills(user.id, telegramUserId, filter, now) : [];
    if (bill.kind === "DRAFT" && !matches.length) {
      await present(user, chatId, prepareBillDraft(bill.bill, categories), categories, update.update_id);
    } else {
      await dismissClarification();
      const response = bill.kind === "LIST" ? billList(matches, todayInMalaysia(now))
        : bill.kind === "NEXT" ? (matches.length ? `${bill.installmentsOnly ? botText("Ansuran seterusnya") : botText("Bil terdekat")}\n${describeBillLookup(matches)}` : botText("Tiada jadual sepadan mulai hari ini. Taip /bills untuk semak bil tertunggak."))
        : describeBillLookup(matches);
      await showBills(matches, response);
    }
  };
  const presentAi = async (result: Proposed) => {
    const stored = await replacePendingAction(user.id, telegramUserId, result.kind, result.payload, turn, { pendingId: pending?.id ?? null });
    if (stored) await presentStored(chatId, stored, categories, user);
  };
  const bill = paymentFollowup ?? assistantBill ?? billIntent;
  if (bill) {
    await handleBill(bill, Boolean(paymentFollowup));
    return;
  }

  // Spend at most one provider call on an incoming message.
  const intent = triedAssistant ? null : await interpretTelegramWithAi(user.id, telegramUserId, user.connectionId, chatText, categories, local, now, feedback);
  if (!triedAssistant && dispatched && !await canUseAiResult(user.id, telegramUserId, turn, "chat")) return;
  switch (intent?.kind) {
    case "HISTORY": await answerHistory(intent); return;
    case "FINANCE": await answerFinance(intent.query, null); return;
    case "FOLLOWUP": await answerFinance(null, intent.followup); return;
    case "SPENDING_CHANGE": await explainSpending(); return;
    case "BILL": await handleBill(intent.bill, false, true); return;
    case "CLARIFY":
      if (clarification) await presentStored(chatId, clarification, categories, user);
      else await reply(chatId, botText("Nak semak belanja, semak bil, atau catat sesuatu? Beritahu satu perkara dulu."), undefined, user);
      return;
    case "TRANSACTIONS":
      if (intent.result.kind !== "UNSUPPORTED") { await presentAi(intent.result); return; }
      break;
  }
  if (freeText && !financeLanguage && !clarification) {
    await reply(chatId, mealSmallTalk.test(chatText) ? botText("Kalau bot boleh makan, saya dah pesan nasi lemak 😄")
      : botText("Saya tak dapat jawab melalui AI sekarang. Cuba lagi sebentar nanti. Arahan seperti /balance, /report dan /bills masih boleh digunakan."));
    return;
  }
  if (local.kind === "UNSUPPORTED") {
    if (clarification) await presentStored(chatId, clarification, categories, user);
    else if (freeText && (financeLanguage || freeText.includes("[AMOUNT]"))) {
      await reply(chatId, botText("Saya perlukan maklumat lanjut untuk menyemak rekod. Cuba /balance, /bills atau /ramal."), undefined, user);
    }
    else if (!user.freeChat && !financeLanguage && questionOrRequest.test(request))
      await reply(chatId, botText("Untuk soalan umum, anda boleh pilih Sembang bebas di Tetapan DuitFlow. Mod ini berkongsi teks sembang dengan DeepSeek. Untuk semak rekod tanpa AI, cuba /report atau /bills."));
    else await reply(chatId, local.message);
    return;
  }
  if (dispatched) await presentAi(local);
  else await present(user, chatId, local, categories, update.update_id);
}

export async function processTelegramUpdate(update: TelegramUpdate) {
  // The Telegram client language helps during linking. Once linked, the
  // connection's confirmed preference takes precedence (Malay by default).
  const sender = update.message?.from ?? update.callback_query?.from;
  const initial = /^en(?:-|$)/i.test(sender?.language_code ?? "") ? "en" : "ms";
  return withBotLanguage(initial, () => handleUpdate(update));
}

async function handleUpdate(update: TelegramUpdate) {
  try {
    if (update.callback_query) await processCallback(update);
    else await processMessage(update);
  } catch (error) {
    if (!(error instanceof TelegramAccessError)) throw error;
    const chat = update.message?.chat ?? update.callback_query?.message?.chat;
    const sender = update.message?.from ?? update.callback_query?.from;
    if (chat?.type === "private" && chat.id === sender?.id) await reply(String(chat.id), botText("Sambungan atau kategori tidak tersedia. Semak Tetapan dan hantar semula cadangan; tiada perubahan baharu disimpan."));
  }
}
