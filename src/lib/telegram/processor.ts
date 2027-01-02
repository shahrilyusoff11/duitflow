import "server-only";
import { walletAnswer, walletChoices, walletPreview } from "./wallets";
import { resolveMention } from "./entities";
import { isComparison, scopedPlan, resolveLedger, type LedgerRead } from "./ledger";
import { billList, readAccount } from "./account-tools";
import { expenseCategoriesIn, matchCategory } from "./categories";
import { debtAnswer } from "./debts";
import { englishHelp } from "./english-help";
import { conversationalReply, conversationalTurn, localContinuation } from "./conversation";
import { categoryFollowup, currentReviewPeriod, normalizeQuestion } from "./questions";
import { explicitCurrency, questionOrRequest, replyAmount, explicitChatAmount, plannedWrite, findChatAmounts } from "./text";
import { botText, botCategory, botLanguage, setBotLanguage, withBotLanguage } from "@/lib/i18n/bot";
import { editHint, reviseDraft } from "./draft";
import { editMenu, editQuestion, finishEdit, startEdit } from "./draft-editor";
import { purchaseQuestion, purchaseTurn } from "./purchase";
import { purchaseSchema } from "./schemas";
import { planRequest } from "./planning";
import { getPlanningMemory, planAnswer } from "./forecast";
import { budgetWarning, telegramMonthly } from "./monthly";
import { localReview, scenarioAmount, type Focus, type Review } from "@/lib/ai/assistant";
import { budgetInstruction } from "@/lib/ai/chat";
import { financialLanguage } from "@/lib/ai/dialogue";
import { clarificationText, conversationFallback, isFinancial, localTools, routeTurn } from "./router";
import { dialogueMemory } from "./dialogue-memory";
import { withoutOffer } from "./turn";
import { budgetIdeas, buildReview, monthlyAnalysis } from "./review";
import { dailyAmount } from "@/lib/finance/payday-balance";
import { monthRange, parseDate, resolveRelativeDate, shiftMonth, todayInMalaysia } from "@/lib/finance/dates";
import { Decimal, formatMyr } from "@/lib/finance/money";
import { monthSchema } from "@/lib/finance/validation";
import { approvePendingAction, cancelPendingAction, duplicateApprovalCode, getActionForUpdate, getPendingAction, getTelegramBills, getTelegramBudgets, getTelegramCategories, getTelegramFinanceTopic, getTelegramFinanceTurn, getTelegramReport, queryTelegramFinance, redeemLinkToken, replacePendingAction, resolveTelegramUser, setTelegramFinanceTopic, TelegramAccessError } from "./dal";
import { clarificationQuestion, continueClarification, finishParse, parseTelegramText, type TelegramCategory } from "./parser";
import { answerCallbackQuery, sendMessage, sendPhoto, showTyping, TelegramTransportError } from "./transport";
import { billClarificationSchema, billPaymentClarificationSchema, draftEditSchema, pendingClarificationSchema, pendingProposalSchema, transactionSelectionSchema, type BillProposal, type FinanceMutation, type RecordContext } from "./schemas";
import { billQuestion, continueBillDraft, describeBillProposal, parseBillIntent, prepareBillDraft, readBillNameReply, type BillIntent } from "./bills";
import type { TelegramUpdate } from "./update";
import { continueFinanceTopic, parseFinanceFollowup, parseFinanceQuestion, type FinanceFollowup } from "@/lib/ai/question";
import { financeTopicQuerySchema, type AccountTool, type DetailOffer, type FinanceQuery, type FinanceTopicQuery, type HistoryQuery } from "@/lib/ai/schemas";
import { renderFinanceAnswer, renderMonthlyReport } from "@/lib/ai/render";
import { categoryList, parseManagement, describeFinanceMutation, describeNotifications, notificationChange, notificationHelp, parseBudgetChange, parseLedgerChange, recordReference } from "./finance-tools";
import { parseHistory, historyFollowup, continueHistory, categoryHistory, revisit, hasHistoryPeriod, totalRequest, ledgerTotal } from "./history";
import { completeCategories, searchHistory, proposeBillChange, findLedgerRecords, getNotificationSettings, proposeBudget, proposeLedgerChange, readRecordContext, rememberRecords } from "./records";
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
• Total untuk tahun ni
• Banding belanja makan Januari 2026 vs Februari 2026
• Semak pelan gaji
• Kopi RM6 guna TNG #Trip (jika dompet aktif)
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
• Tekan Edit untuk pilih bahagian yang nak diubah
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

/balance · /budget · /komitmen · /report · /bills · /kategori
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
    if (!("operation" in payload.data) && payload.data.field === "wallet") {
      const accounts = await walletChoices(linked.id, chatId, linked.connectionId);
      const names = choiceLines(payload.data.choices ?? [], accounts, row => row.name);
      question = botText("Dompet mana yang anda maksudkan? {0}", "\n" + names + "\n/wallet · /cancel");
    }
    else if (!("operation" in payload.data)) question = clarificationQuestion(payload.data, categories);
    else if (payload.data.operation === "edit_draft") {
      const wallets = payload.data.field === "wallet" ? await walletChoices(linked.id, chatId, linked.connectionId) : [];
      const { text, inline_keyboard } = editQuestion(pending.id, payload.data, categories, wallets);
      await reply(chatId, text, { inline_keyboard }, linked);
      return;
    }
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
  const duplicates = "transactions" in payload.data && payload.data.duplicates?.length ? payload.data.duplicates : null;
  const details = "operation" in payload.data
    ? payload.data.operation === "create_bill" || payload.data.operation === "pay_bill" ? describeBillProposal(payload.data, categories) : describeFinanceMutation(payload.data)
    : payload.data.transactions.map((item, index, items) =>
    `${items.length > 1 || duplicates ? (index + 1) + ". " : ""}${item.description}\n${item.type === "INCOME" ? botText("Pendapatan") : botText("Belanja")}: ${formatMyr(item.amount)} · ${byId.get(item.categoryId) ?? botText("kategori tidak tersedia")} · ${item.occurredOn}`).join("\n");
  const tags = "transactions" in payload.data && payload.data.tags ? "\n#" + payload.data.tags.join(" #") : "";
  const hint = editHint(payload.data);
  const proposal = payload.data;
  const candidate = "transactions" in proposal && proposal.billMatch;
  if ("operation" in proposal && proposal.operation === "pay_bill" && proposal.amountDue &&
      !new Decimal(proposal.amountDue).eq(proposal.payment.amount) && !proposal.payment.settlement) {
    const less = new Decimal(proposal.payment.amount).lt(proposal.amountDue);
    const option = (text: string, code: string) => ({ text, callback_data: code + ":" + pending.id });
    await reply(chatId, details + walletPreview(proposal) + "\n" + botText("Baki bil {0} · Belum disimpan.",formatMyr(proposal.amountDue)),
      { inline_keyboard: [
        ...(less ? [[option(botText("Diskaun bulan ini"),"es1"),option(botText("Sebahagian"),"es2")]] : []),
        ...(proposal.amountDue === proposal.regular ? [[option(botText("Harga baharu kekal"),"es3")]] : []),
        [option(botText("Lain-lain · selesai"),"es4"),option(botText("Batal"),"c")],
      ] },linked);
    return;
  }
  const buttons = [
    { text: duplicates ? botText("Sahkan juga") : candidate ? botText("Belanja biasa") : botText("Sahkan"), callback_data: `${duplicates ? duplicateApprovalCode(pending.id, duplicates) : "a"}:${pending.id}` },
    ...(hint ? [{ text: botText("Edit"), callback_data: `e:${pending.id}` }] : []),
    { text: botText("Batal"), callback_data: `c:${pending.id}` },
  ];
  const warning = duplicates
    ? botText("\n⚠️ Item {0} mungkin berganda. Jenis, tarikh, amaun dan keterangan sepadan dengan rekod atau item lain. Jika Multi-Wallet aktif, dompet juga sepadan. Tekan Sahkan juga hanya jika transaksi ini berasingan.", duplicates.join(", "))
    : "";
  const minutes = Math.max(1, Math.ceil((pending.expiresAt.getTime() - Date.now()) / 60_000));
  await reply(chatId, botText("Semak cadangan ini sebelum simpan:\n{0}{1}\nBelum disimpan. Luput dalam {2} minit.{3}", details + tags + walletPreview(payload.data), warning + (candidate ? "\n" + botText("Padanan bil {0} · {1}. Semak sebelum simpan.",candidate.name,candidate.nextDueOn) : ""), minutes, hint ? botText(" Tekan Edit atau balas terus untuk ubah.") : ""),
    { inline_keyboard: candidate ? [[{ text: botText("Bayar bil ini"),callback_data: "ex:" + pending.id }], buttons] : [buttons] }, linked);
}

type Proposed = { kind: "PROPOSAL" | "CLARIFICATION"; payload: unknown };
async function present(user: LinkedUser, chatId: string, result: Proposed, categories: TelegramCategory[], updateId: number, clarificationId?: string, expectedPendingId?: string | null) {
  // A single exact bill name can supply the missing category, but it is
  // still only a proposal. The user chooses a bill or a separate expense.
  if (result.kind === "CLARIFICATION") {
    const partial = pendingClarificationSchema.safeParse(result.payload).data;
    if (partial && "transactions" in partial && partial.field === "category" && partial.transactions.length === 1) {
      const entry = partial.transactions[0];
      if (entry.type === "EXPENSE" && entry.description.length <= 80 && entry.amount && entry.occurredOn) {
        const rows = await getTelegramBills(user.id,chatId,{ name:entry.description });
        if (rows.length === 1 && rows[0].active) result = { kind:"PROPOSAL", payload:{
          transactions:[{ ...entry, categoryId:rows[0].categoryId }], ...(partial.wallet && { wallet:partial.wallet }),
          ...(partial.tags && { tags:partial.tags }) } };
      }
    }
  }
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
    scheduleAfter: match.scheduleAfter, amountDue: match.amount, regular: match.regular,
    payment: { amount: bill.payment.amount ?? match.amount, occurredOn: bill.payment.occurredOn, description: match.name },
  };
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
    const data = /^([ac]|e(?:[iatcnwv]\d|b|x|s[1-4])?|d(?:[0-9a-f]{16})?):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(callback.data ?? "");
    if (!data) return;
    const turn = { connectionId: user.connectionId, updateId: update.update_id };
    if (data[1].toLowerCase() === "c") {
      const cancelled = await cancelPendingAction(user.id, telegramUserId, turn, data[2]);
      if (cancelled.count !== 1) return;
      notification = botText("Cadangan dibatalkan.");
      await reply(chatId, botText("Cadangan dibatalkan."));
      return;
    }
    const code = data[1].toLowerCase();
    if (code.startsWith("e")) {
      const categories = await getTelegramCategories(user.id, telegramUserId);
      const previous = await getActionForUpdate(user.id, telegramUserId, update.update_id);
      if (previous) {
        await presentStored(chatId, previous, categories, user);
        notification = "";
        return;
      }
      const current = await getPendingAction(user.id, telegramUserId);
      if (current?.id !== data[2]) return;
      if (current.kind === "CLARIFICATION") {
        const edit = draftEditSchema.safeParse(current.payload).data;
        if (!edit || !(code === "eb" || code.startsWith("ev"))) return;
        const wallets = edit.field === "wallet" ? await walletChoices(user.id, chatId, user.connectionId) : [];
        const payload = code === "eb" ? edit.draft : finishEdit(edit, "", categories, wallets, new Date(), Number(code[2]));
        if (payload) await present(user, chatId, { kind: "PROPOSAL", payload }, categories, update.update_id, current.id);
        else await presentStored(chatId, current, categories, user);
        notification = "";
        return;
      }
      const parsed = pendingProposalSchema.safeParse(current.payload);
      if (!parsed.success) return;
      if (code === "ex" || code.startsWith("es")) {
        const draft = parsed.data;
        let proposal: BillProposal;
        if (code === "ex") {
          if (!("transactions" in draft) || draft.transactions.length !== 1) return;
          const entry = draft.transactions[0];
          if (entry.type !== "EXPENSE" || entry.description.length > 80 || entry.occurredOn > todayInMalaysia()) return;
          const matches = await getTelegramBills(user.id,telegramUserId,{ name: entry.description });
          if (matches.length !== 1 || !matches[0].active || matches[0].id !== draft.billMatch?.id) return;
          proposal = { ...paymentProposal(matches[0], { kind: "PAY", payment: { occurredOn: entry.occurredOn, amount: entry.amount } }),
            ...(draft.wallet ? { wallet: draft.wallet } : {}) };
        } else {
          if (!("operation" in draft) || draft.operation !== "pay_bill" || !draft.amountDue || draft.payment.settlement) return;
          const settlement = code === "es1" ? "discount" : code === "es2" ? "partial" : code === "es3" ? "permanent" : "other";
          if ((settlement === "partial" || settlement === "discount") && new Decimal(draft.payment.amount).gte(draft.amountDue)) return;
          if (settlement === "permanent" && draft.amountDue !== draft.regular) return;
          proposal = { ...draft, payment: { ...draft.payment, settlement },
            scheduleAfter: settlement === "partial" ? undefined : draft.scheduleAfter };
        }
        const reviewed = await replacePendingAction(user.id,telegramUserId,"PROPOSAL",proposal,turn,{ pendingId: current.id, revision: true });
        if (reviewed) await presentStored(chatId,reviewed,categories,user);
        notification = "";
        return;
      }
      if ("transactions" in parsed.data && (code === "e" || code.startsWith("ei"))) {
        const menu = editMenu(current.id, parsed.data, code === "e" ? undefined : Number(code[2]));
        if (!menu) return;
        await reply(chatId, menu.text, { inline_keyboard: menu.inline_keyboard }, user);
      } else {
        const wallets = code.startsWith("ew") ? await walletChoices(user.id, chatId, user.connectionId) : [];
        const edit = startEdit(parsed.data, code, categories, wallets);
        if (!edit) return;
        const stored = await replacePendingAction(user.id, telegramUserId, "CLARIFICATION", edit, turn, { pendingId: current.id, revision: true });
        if (!stored) return;
        await presentStored(chatId, stored, categories, user);
      }
      notification = "";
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
        case "PAYMENT_MATCH":
          notification = botText("Semak kemungkinan rekod berganda.");
          await reply(chatId,botText("Bayaran serupa ditemui. Tiada rekod baharu. Semak dan pautkan melalui Bil dalam DuitFlow."),undefined,user);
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
          await replyWithRecords(chatId, botText("Bayaran {0} untuk {1} direkod pada {2}.{3}", formatMyr(saved.payment.amount), saved.payment.description, saved.payment.occurredOn, saved.remaining ? botText(" Baki bil {0}.",formatMyr(saved.remaining)) : saved.nextDueOn ? botText(" Bil seterusnya pada {0}.", saved.nextDueOn) : botText(" Jadual bil sudah tamat.")),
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
    const feedback = saved.find(item => item.feedback)?.feedback;
    await replyWithRecords(chatId, botText("Disimpan:\n{0}", saved.map((item, index) => `${index + 1}. ${item.description}: ${formatMyr(item.amount)} · ${item.categoryName} · ${item.occurredOn}`).join("\n")) + (feedback ? "\n\n" + feedback : ""),
      user, update.update_id, "transaction", saved.map((item) => item.id));
  } catch (error) {
    processingFailed = true;
    throw error;
  } finally {
    // Telegram requires this even for invalid, stale, unlinked and group taps.
    // An expired callback's permanent400 must not replace a retryable database
    // or delivery failure and make the webhook incorrectly mark its work DONE.
    try { await answerCallbackQuery(callback.id, notification || undefined); }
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
    if (user && pending?.kind === "CLARIFICATION" && !draftEditSchema.safeParse(pending.payload).success)
      await cancelPendingAction(user.id, telegramUserId, { connectionId: user.connectionId, updateId: update.update_id }, pending.id);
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
    else if (typeof wallet === "string") await replyWithRecords(chatId, wallet, user, update.update_id, "transaction", []);
    else await present(user, chatId, { kind: "PROPOSAL", payload: wallet.movement }, categories, update.update_id);
    return;
  }
  if (command && /^(?:hutang|debts)$/i.test(command[1])) {
    const debt = await debtAnswer(user.id, telegramUserId, user.connectionId, text, new Date());
    if (typeof debt === "string") await replyWithRecords(chatId, debt, user, update.update_id, "transaction", []);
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
    if (pending?.kind === "CLARIFICATION" && !draftEditSchema.safeParse(pending.payload).success)
      await cancelPendingAction(user.id, telegramUserId, turn, pending.id);
    if (operation === "kategori" || operation === "categories") {
      await reply(chatId, categoryList(await getTelegramCategories(user.id, telegramUserId)), undefined, user);
      return;
    }
    if (operation === "bills") {
      const bills = await getTelegramBills(user.id, telegramUserId);
      await replyWithRecords(chatId, billList(bills, todayInMalaysia()), user, update.update_id, "bill", bills.slice(0, 10).map((bill) => bill.id));
      return;
    }
    if (!["balance", "budget", "report", "carta", "chart", "monthly", "komitmen"].includes(operation)) { await reply(chatId, help()); return; }
    const periodResult = monthSchema.safeParse(command[2]?.trim() ?? todayInMalaysia().slice(0, 7));
    if (!periodResult.success) { await reply(chatId, botText("Bulan tidak sah. Cuba /balance atau /balance 2026-11 (YYYY-MM, tahun 2000–2100).")); return; }
    const period = periodResult.data;
    const activeDay = command[2]?.trim() ? undefined : todayInMalaysia();
    if (operation === "monthly" || operation === "komitmen") {
      const content = await telegramMonthly(user.id, telegramUserId, user.connectionId, period, false, activeDay);
      await reply(chatId, content ?? botText("Tiada bajet bersepadu untuk {0}.", period), undefined, user);
      return;
    }
    let delivered: boolean;
    const rememberCommand = () => setTelegramFinanceTopic(user.id, telegramUserId, user.connectionId, update.update_id,
      operation === "budget" ? { operation: "budget_status", period }
        : operation === "balance" ? { operation: "net_for_period", period }
        : { operation: "report_for_period", period, view: "FULL" }, new Date());
    if (operation === "budget") {
      const budgets = await getTelegramBudgets(user.id, telegramUserId, period, activeDay);
      const integrated = await telegramMonthly(user.id, telegramUserId, user.connectionId, period, true, activeDay);
      const labels = Array.from(new Set(budgets.map(row => row.cycle?.month ?? period)));
      const limits = budgets.length ? botText("Bajet {0}:\n{1}", labels.join(" / "), budgets.map(row =>
        botText("{0}: belanja {1} / {2}; baki {3}", row.categoryName, formatMyr(row.spent), formatMyr(row.limitAmount), formatMyr(row.remaining)) +
        budgetWarning(row.spent, row.limitAmount, row.warningAt)).join("\n")) : "";
      delivered = await reply(chatId, [limits, integrated].filter(Boolean).join("\n\n") || botText("Tiada bajet untuk {0}. Cuba ‘Bajet makan {1} RM400’.", period, period), undefined, user);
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
      const extra = operation === "report" && await telegramMonthly(user.id, telegramUserId, user.connectionId, period, true);
      const content = renderMonthlyReport(report, period, operation === "balance" ? "BALANCE" : "FULL") + (extra ? "\n\n" + extra : "");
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
  const now = new Date();
  const accounts = user.walletsEnabled ? await walletChoices(user.id, telegramUserId, user.connectionId) : [];
  const mention = resolveMention(greeted, accounts, now);
  const chatText = mention.body.replace(/^(?:please )?(?:add|record|log) (?:an? )?(?!category\b|bill\b|budget\b)(?:transaction )?/i, "")
    .replace(/^(?:(?:boleh(?:\s+tolong)?|tolong|(?:aku|saya)\s+(?:nak|mahu))\s+)?(?:catat(?:kan)?|rekod(?:kan)?)\s+/i, "");

  const categories = await getTelegramCategories(user.id, telegramUserId);
  if (/\b(sehari|setiap hari|per day|daily)\b/i.test(chatText) &&
      /\b(berapa|boleh|bajet|budget|how much|remaining|allowance)\b/i.test(chatText) && !/\d/.test(chatText)) {
    const names = expenseCategoriesIn(chatText,categories);
    if (names.length === 1) {
      const today = todayInMalaysia(now);
      const period = today.slice(0,7);
      const limits = await getTelegramBudgets(user.id,telegramUserId,period,today);
      const row = limits.find(l => l.categoryName === botCategory(names[0].name,names[0].id));
      if (row) {
        const days = row.cycle?.days ?? (monthRange(period).end.getTime()-parseDate(today).getTime())/86400000;
        await reply(chatId,botText("{0} · Baki {1} · {2} sehari untuk {3} hari.",row.categoryName,formatMyr(row.remaining),
          formatMyr(dailyAmount(new Decimal(row.remaining),days)),days),undefined,user);
        return;
      }
    }
  }
  const previousDelivery = await getActionForUpdate(user.id, telegramUserId, update.update_id);
  if (previousDelivery) { await presentStored(chatId, previousDelivery, categories, user); return; }
  const pending = await getPendingAction(user.id, telegramUserId);
  const clarification = pending?.kind === "CLARIFICATION" ? pending : undefined;
  const editing = clarification && draftEditSchema.safeParse(clarification.payload).data;
  if (editing && !totalRequest(normalizeQuestion(chatText, now), categories)) {
    const payload = /^(?:kembali|back)$/i.test(text) ? editing.draft : finishEdit(editing, text, categories, accounts, now);
    if (payload) {
      await present(user, chatId, { kind: "PROPOSAL", payload }, categories, update.update_id, clarification.id);
      return;
    }
    if (!questionOrRequest.test(text)) {
      await presentStored(chatId, clarification, categories, user);
      return;
    }
  }
  if (mention.error) {
    const entry = mention.body && mention.choices?.length && !parseBillIntent(mention.body, now)
      ? parseTelegramText(mention.body, categories, now) : null;
    if (entry && entry.kind !== "UNSUPPORTED" && entry.payload.transactions.some(item => item.amount)) {
      await present(user, chatId, { kind: "CLARIFICATION", payload: {
        field: "wallet", transactions: entry.payload.transactions, index: 0, choices: mention.choices?.slice(0, 20),
        ...(mention.tag && { tags: [mention.tag] }),
      } }, categories, update.update_id, undefined, pending?.id ?? null);
    } else await reply(chatId, mention.error, undefined, user);
    return;
  }
  const waiting = pendingClarificationSchema.safeParse(clarification?.payload).data;
  const walletQuestion = waiting && "transactions" in waiting && waiting.field === "wallet" ? waiting : null;
  const number = walletQuestion && /^\d{1,2}$/.test(chatText) && walletQuestion.choices?.[Number(chatText) - 1];
  const account = mention.account ?? (number ? accounts.find(row => row.id === number) : undefined);
  if (walletQuestion && clarification && (/^\d+$/.test(chatText) || mention.account && !chatText)) {
    const entry = finishParse(walletQuestion.transactions);
    if (entry.kind !== "UNSUPPORTED" && account) {
      await present(user, chatId, { kind: entry.kind, payload: { ...entry.payload, wallet: account } }, categories, update.update_id, clarification.id);
    } else await presentStored(chatId, clarification, categories, user);
    return;
  }
  const attach = (draft: Proposed): Proposed => {
    const payload = draft.payload;
    if (typeof payload !== "object" || !payload) return draft;
    if ("transactions" in payload) return { ...draft, payload: { ...payload,
      ...(account && { wallet: account }), ...(mention.tag && { tags: [mention.tag] }) } };
    if (account && "operation" in payload && ["open_debt", "repay_debt", "pay_bill"].includes(String(payload.operation)))
      return { ...draft, payload: { ...payload, wallet: account } };
    return draft;
  };
  const debt = questionOrRequest.test(greeted) ? undefined : await debtAnswer(user.id, telegramUserId, user.connectionId, chatText, now);
  if (debt && (typeof debt !== "string" || !user.assistant)) {
    if (typeof debt === "string") await replyWithRecords(chatId, debt, user, update.update_id, "transaction", []);
    else await present(user, chatId, attach({ kind: "PROPOSAL", payload: debt }), categories, update.update_id);
    return;
  }
  const dismissClarification = async () => {
    if (clarification && !editing) await cancelPendingAction(user.id, telegramUserId, turn, clarification.id);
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
  const purchase = !account && purchaseTurn(greeted, activePurchase);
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
    await replyWithRecords(chatId, categoryList(categories), user, updateId, "transaction", []);
    return;
  }
  // A wallet-only correction supersedes the displayed preview. Approval
  // still uses a new UUID, the original expiry and revalidated balances.
  const walletOnly = account && request.replace(/[.!]+$/, "").split(/[, ]+/).every(
    word => !word || /^(?:eh|oops|sorry|maaf|actually|sebenarnya|guna|pakai|use|tukar|change|switch|to|ke|draf|draft|yang|tu|tadi|instead|please|lah|je|ya|dompet|wallet|silap|salah)$/i.test(word));
  if (walletOnly && pending && !walletQuestion) {
    const draft = (clarification ? pendingClarificationSchema : pendingProposalSchema).safeParse(pending.payload).data;
    if (draft && ("transactions" in draft || draft.operation === "pay_bill" || draft.operation === "open_debt" || draft.operation === "repay_debt")) {
      const updated = await replacePendingAction(user.id, telegramUserId, pending.kind, { ...draft, wallet: account }, turn,
        clarification ? { clarificationId: clarification.id } : { pendingId: pending.id, revision: true });
      if (updated) await presentStored(chatId, updated, categories, user);
      else await reply(chatId, botText("Draf telah berubah atau luput. Semak cadangan terkini dahulu."), undefined, user);
      return;
    }
  }
  if (pending?.kind === "PROPOSAL" && /^(?:edit|ubah|tukar)(?: draf| draft)?[.!]?$/i.test(request)) {
    const draft = pendingProposalSchema.safeParse(pending.payload).data;
    const menu = draft && editMenu(pending.id, draft);
    if (menu) {
      await reply(chatId, menu.text, { inline_keyboard: menu.inline_keyboard }, user);
      return;
    }
  }
  const revision = !clarification && reviseDraft(request, pending?.payload, categories, now);
  if (revision) {
    if ("error" in revision) await reply(chatId, revision.error!, undefined, user);
    else {
      const updated = await replacePendingAction(user.id, telegramUserId, "PROPOSAL", attach({ kind: "PROPOSAL", payload: revision.payload }).payload, turn,
        { pendingId: pending!.id, revision: true });
      if (updated) await presentStored(chatId, updated, categories, user);
      else await reply(chatId, botText("Draf telah berubah atau luput. Semak cadangan terkini dahulu."), undefined, user);
    }
    return;
  }
  const planning = !account && planRequest(request);
  if (planning) {
    const result = await planAnswer(user.id, telegramUserId, user.connectionId, planning, now);
    if (typeof result === "string") {
      if (activePurchase && clarification && (planning.kind === "purchase" || planning.kind === "subscription"))
        await dismissClarification();
      await replyWithRecords(chatId, result, user, updateId, "transaction", []);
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
  const budgetDraft = budgetInstruction(request);
  if (budget || budgetDraft) {
    const hint = () => reply(chatId, botText("Pilih nama kategori belanja daripada /kategori dan semak bulan. Cuba ‘Bajet makan bulan depan RM400’ atau ‘Padam bajet makan bulan ini’."), undefined, user);
    if (account || mention.tag) { await hint(); return; }
    let values = budget && !("error" in budget)
      ? { categoryId: budget.category.id, month: budget.month, amount: budget.amount } : undefined;
    if (!values && budgetDraft) {
      const planned = await routeTurn({
        user, sender: telegramUserId, now, updateId, categories, message: request, original: request,
        local: null, basic: true, feedback: () => showTyping(chatId),
      });
      if (!planned) return;
      if (planned.intent?.kind === "BUDGET") values = planned.intent;
    }
    if (!values) { await hint(); return; }
    const today = todayInMalaysia(now);
    const proposal = await proposeBudget(user.id, telegramUserId, values.categoryId, values.month, values.amount,
      today.startsWith(values.month) && !request.includes(values.month) ? today : undefined);
    if ("error" in proposal) await reply(chatId, proposal.error!, undefined, user);
    else await present(user, chatId, { kind: "PROPOSAL", payload: proposal }, categories, updateId, undefined, pending?.id ?? null);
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

  const answerHistory = async (request: LedgerRead) => {
    if ("error" in request) { await reply(chatId, request.error, undefined, user); return; }
    await dismissClarification();
    const answer = await searchHistory(user.id, telegramUserId, request.query, request.focus, request.compare);
    if (await replyWithRecords(chatId, answer.text, user, updateId, "transaction", answer.ids))
      await setTelegramFinanceTopic(user.id, telegramUserId, user.connectionId, updateId, request.query, now);
  };
  const questionText = normalizeQuestion(request, now);
  const total = totalRequest(questionText, categories);
  if (total) {
    const result = ledgerTotal(total, questionText, await latestTopic(), { walletId: account?.id, tag: mention.tag }, now);
    await answerHistory({ ...result, focus: "simple" });
    return;
  }
  const answerAccount = async (tools: AccountTool[], walletId?: string, previousPeriod?: string, brief = false) => {
    const result = await readAccount(user.id, telegramUserId, user.connectionId, tools, {
      text: request, question: questionText, categories, now, walletId, previousPeriod, brief,
    });
    if ("error" in result) { await reply(chatId, result.error!, undefined, user); return; }
    await dismissClarification();
    if (await replyWithRecords(chatId, result.text, user, updateId, "bill", result.ids))
      await setTelegramFinanceTopic(user.id, telegramUserId, user.connectionId, updateId,
        { operation: "account_view", period: result.period, tools, walletId }, now);
  };
  if (!account && !mention.tag && !clarification && localTools(questionText)?.[0] === "monthly_plan") {
    await answerAccount(["monthly_plan"]);
    return;
  }
  const next = !account && !mention.tag && !clarification && historyFollowup(questionText, now);
  const namedCategory = !account && !mention.tag && !clarification && !next && categoryFollowup(questionText, categories);
  // A price alone can answer a hypothetical check. Never steal a pending
  // draft's answer or a numbered record selection to complete a simulation.
  const price = !pending && !account && explicitCurrency.test(request) && replyAmount(request);
  const bareCategory = !pending && !next && !account && !mention.tag && !namedCategory &&
    matchCategory(questionText.replace(/[?!.,？]+$/, "").replace(/ (?:je|only|sahaja)$/i, ""), categories, "EXPENSE")?.name;
  const previousTopic = next || namedCategory || bareCategory || price ? await latestTopic() : null;
  const nextCategory = namedCategory || (previousTopic && previousTopic.operation !== "account_view" && bareCategory);
  if (price && previousTopic?.operation === "account_view" && previousTopic.walletId) {
    await answerAccount(["wallet_scenario"], previousTopic.walletId);
    return;
  }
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
    if ("error" in proposal || proposal.previous || proposal.linked) {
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
    } else if (previousTopic && previousTopic.operation !== "search_records" && previousTopic.operation !== "account_view" &&
      !(previousTopic.operation === "total_for_period" && previousTopic.type === "INCOME")) {
      const budget = previousTopic.operation === "budget_status" || previousTopic.operation === "purchase_check" ||
        (previousTopic.operation === "assistant_review" && previousTopic.tools[0] === "budgets");
      await answerFinance({ operation: budget ? "budget_status" : "spend_by_category", period: previousTopic.period, categoryName: nextCategory }, null);
    } else await reply(chatId, botText("Sebut tempoh dan kategori dahulu, contohnya “Berapa belanja makan minggu lepas?”"));
    return;
  }
  const local = await completeCategories(user.id, telegramUserId, user.connectionId, parseTelegramText(chatText, categories, now));
  const review = localReview(questionText);
  const directQuestion = parseFinanceQuestion(questionText, categories);
  const followup = directQuestion ? null : parseFinanceFollowup(questionText);
  const localAccount = localTools(questionText);
  const namedSearch = /\b(?:cari|find|search|transaksi|transactions?|entries|rekod|records?)\b/i.test(questionText);
  const history = localAccount && !namedSearch && !account && !mention.tag ? null : parseHistory(questionText, categories, now);
  const comparing = isComparison(questionText) && (isFinancial(questionText) || !!account || !!mention.tag ||
    hasHistoryPeriod(questionText) || expenseCategoriesIn(questionText, categories).length > 0);
  if (history && "error" in history && !comparing) { await answerHistory(history); return; }
  const explicitHistory = history && "query" in history ? history.query : undefined;
  const combined = local.kind === "UNSUPPORTED" && /\b(?:dan|and|serta|plus)\b/i.test(request);
  const cue = !clarification && localContinuation(questionText);
  const change = asksWhySpendingChanged(questionText);
  if (change && !currentReviewPeriod(questionText) && !comparing) {
    await reply(chatId, botText("Saya boleh bandingkan belanja bulan ini dengan tempoh yang sama bulan lepas. Untuk bulan lain, cuba “Analisis kewangan 2024-02”."), undefined, user);
    return;
  }
  const billIntent = parseBillIntent(request, now);
  const billRead = billIntent?.kind === "NEXT" || billIntent?.kind === "LIST";
  const transactionFollowup = clarification ? continueClarification(clarification.payload, chatText, categories, now) : null;
  if (transactionFollowup && transactionFollowup.kind !== "UNSUPPORTED") {
    await present(user, chatId, attach(transactionFollowup), categories, updateId, clarification?.id);
    return;
  }
  if (clarification && waiting && "field" in waiting && waiting.field === "category" && /^\d{1,2}$/.test(chatText)) {
    await presentStored(chatId, clarification, categories, user);
    return;
  }
  const scoped = !!(account || mention.tag);
  const asks = questionOrRequest.test(greeted) || hasHistoryPeriod(questionText) ||
    /\b(?:tinggal|left|belen|pulak|pula|plak|instead|total|jumlah|breakdown|remaining)\b/i.test(greeted);
  const accountRead = localAccount && (asks || local.kind === "UNSUPPORTED" || localAccount[0] === "split" || localAccount[0] === "annual");
  const periodRead = /\b(?:bulan|minggu|tahun|week|month|year|\d{4}-\d{2}(?!-))\b/i.test(questionText) &&
    hasHistoryPeriod(questionText) && !findChatAmounts(request).length;
  const readScope = scoped && (periodRead || walletOnly || !request || questionOrRequest.test(greeted) || plannedWrite.test(request) ||
    asks && (local.kind === "UNSUPPORTED" || !findChatAmounts(request).length && local.kind !== "CLARIFICATION"));
  const knownRead = Boolean(history || directQuestion || review || change || billRead || accountRead || readScope || comparing);
  const financeLanguage = knownRead || scoped || isFinancial(request) || isFinancial(questionText);
  const aside = clarification && !financeLanguage && !/\d/.test(request) && /[?？]$/.test(request);
  const eligible = !reference && (!followup || scoped) && (!billIntent || billRead) && (!clarification || aside || knownRead)
    && (knownRead || mealSmallTalk.test(request) || conversationalTurn(greeted, local));
  const open = Boolean(review || combined || change || cue || comparing || directQuestion?.operation === "analyze_for_period" ||
    !directQuestion && !history && (questionOrRequest.test(request) || financeLanguage));
  const routed = await routeTurn({
    user, sender: telegramUserId, now, updateId, local, categories, eligible, knownRead, open,
    financial: financeLanguage, namedLookup: Boolean(explicitHistory?.keyword),
    original: mention.masked !== greeted ? mention.masked : text,
    message: (scoped && knownRead || !scoped && mention.masked !== greeted) ? mention.masked : chatText,
    basic: !knownRead && !followup && !reference && !billIntent && (!clarification || local.kind !== "UNSUPPORTED") && !friendly,
    feedback: conversational => conversational ? showTyping(chatId) : reply(chatId, botText("Sedang memproses…"), undefined, user),
  });
  if (!routed) return;
  const { intent, dispatched, snapshot, freeText } = routed;
  const topic = routed.topic ?? (readScope || comparing || intent?.kind === "LEDGER" || cue ? await latestTopic() : null);
  if ((accept || decline) && intent?.kind !== "ANSWER") {
    await reply(chatId, botText("Baik. Beritahu saya apa yang nak dicatat atau disemak."));
    return;
  }
  const concept = !scoped && !hasHistoryPeriod(questionText) && !explicitHistory && !directQuestion &&
    !/\b(?:berapa|brp|how much|how many|what's left|remaining|cukup|mampu|overdue)\b/i.test(questionText) && !/\d|\b(?:my|me|mine|i|aku|saya|ku|kau|anda|awak|duitflow)\b/i.test(questionText);
  if (freeText && !freeText.includes("[AMOUNT]") && ((!financeLanguage && intent?.kind === "ANSWER")
    || concept && intent?.kind === "EXPLAIN")) {
    const delivered = await reply(chatId, intent.text, undefined, user);
    if (delivered) await dialogueMemory(user.id, telegramUserId, user.connectionId, updateId, now, { question: freeText, answer: intent.text });
    return;
  }
  if (friendly) { await reply(chatId, friendly); return; }
  if (aside) { await presentStored(chatId, clarification!, categories, user); return; }

  // Filters are hard constraints on any selected tool. A broad answer
  // cannot silently drop a wallet, category, project or date range.
  const plan = intent?.kind === "LEDGER" ? intent.request : undefined;
  const selected = intent?.kind === "ACCOUNT" ? intent.tools : undefined;
  const filters = expenseCategoriesIn(questionText, categories);
  const hasPeriod = hasHistoryPeriod(questionText);
  const impliedBreakdown = topic?.operation === "search_records" && !hasPeriod && !filters.length && !scoped && !accountRead &&
    /\b(?:that|those|it|yang (?:tu|itu|tadi))\b/i.test(questionText) &&
    /\b(?:mostly|most|mainly|largest|terbesar|paling|banyak|punca|contribut\w*)\b/i.test(questionText);
  if (impliedBreakdown && await answerContinuation(topic, "why")) return;
  const walletScenario = account && !mention.tag && explicitChatAmount(request) &&
    !/\b(?:paid|spent|did|have i|bought|dah|sudah|tadi|semalam|belum|never|not|jangan)\b/i.test(request) &&
    (plannedWrite.test(request) || selected?.includes("wallet_scenario") || /\b(?:afford|mampu|cukup|left|tinggal|can i|could i)\b/i.test(request));
  const swapping = topic?.operation === "search_records" && /\b(?:pula|instead|same|sama|what about|how about)\b/i.test(questionText);
  const semanticQuery = intent?.kind === "FINANCE" || intent?.kind === "HISTORY" ? intent.query : undefined;
  const categorized = filters.length || semanticQuery && "categoryName" in semanticQuery && semanticQuery.categoryName;
  const walletBalance = account && !mention.tag && !categorized && !explicitChatAmount(request) && !/\b(?:spen[dt]|spending|belanja|expenses?|income|pendapatan|transaksi|transactions?)\b/i.test(questionText)
    && (/\b(?:baki|balance|left|tinggal|berbaki|duit|money|remaining)\b/i.test(questionText)
      || !swapping && !hasPeriod && selected?.includes("wallets") || (!hasPeriod && topic?.operation !== "search_records" && !plan && !semanticQuery));
  if (readScope && (walletScenario || walletBalance)) {
    await answerAccount([walletScenario ? "wallet_scenario" : "wallets"], account?.id);
    return;
  }
  if (readScope || comparing || plan && !billRead && !review && !change &&
      (!directQuestion || plan.inherit || plan.display !== "total" && ["total_for_period", "spend_by_category"].includes(directQuestion.operation))) {
    const ledger = scopedPlan(questionText, topic, mention, swapping ? undefined : plan ?? directQuestion ?? semanticQuery);
    await answerHistory(resolveLedger(ledger, questionText, mention, categories, topic, now, explicitHistory));
    return;
  }
  if (cue && topic?.operation === "account_view" && !knownRead) {
    await answerAccount(topic.tools, topic.walletId, topic.period, cue === "simple");
    return;
  }
  if (selected && !scoped && !billRead && !change && !explicitHistory?.keyword && !filters.length &&
      (!directQuestion && !review || combined || accountRead)) {
    const priorWallet = topic?.operation === "account_view" || topic?.operation === "search_records" ? topic.walletId : undefined;
    await answerAccount(selected, selected.includes("wallet_scenario") ? priorWallet : undefined);
    return;
  }
  const specific = history || billRead || (directQuestion && directQuestion.operation !== "analyze_for_period" && !combined);
  const focus = cue || (intent?.kind === "CONTINUE" && intent.focus);
  if (focus && !specific && !hasPeriod && !/\d/.test(questionText) && (cue || !knownRead)) {
    if (topic?.operation === "account_view") { await answerAccount(topic.tools, topic.walletId, topic.period, focus === "simple"); return; }
    if (await answerContinuation(topic, focus)) return;
    if (!knownRead) { await askScope(); return; }
  }
  if (!specific && intent?.kind === "REVIEW" &&
      (!directQuestion || "period" in directQuestion && directQuestion.period === "this_month")) {
    const chosen = intent.review;
    const tools = [...new Set([...(review?.tools ?? []), ...chosen.tools])].slice(0, 3);
    await answerReview({ ...chosen, tools, amount: review?.amount ?? chosen.amount, offer: chosen.offer ?? review?.offer }, snapshot);
    return;
  }
  if (review) { await answerReview(review, snapshot); return; }
  if (change) { await explainSpending(); return; }
  if (history) { await answerHistory(history); return; }
  if (accountRead && !directQuestion && !billIntent) { await answerAccount(localAccount); return; }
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
    const offer = intent?.kind === "FINANCE" && directQuestion?.operation === intent.query.operation ? intent.offer : undefined;
    await answerFinance(directQuestion, followup, offer);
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
      : present(user, chatId, attach(result), categories, updateId, continuingPayment ? clarification?.id : undefined);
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
    const stored = await replacePendingAction(user.id, telegramUserId, result.kind, attach(result).payload, turn, { pendingId: pending?.id ?? null });
    if (stored) await presentStored(chatId, stored, categories, user);
  };
  const bill = paymentFollowup ?? billIntent;
  if (bill) {
    await handleBill(bill, Boolean(paymentFollowup));
    return;
  }

  switch (intent?.kind) {
    case "HISTORY": await answerHistory(intent); return;
    case "FINANCE": await answerFinance(intent.query, null, intent.offer); return;
    case "FOLLOWUP": await answerFinance(null, intent.followup); return;
    case "SPENDING_CHANGE": await explainSpending(); return;
    case "BILL": await handleBill(intent.bill, false, true); return;
    case "CLARIFY":
      if (clarification) await presentStored(chatId, clarification, categories, user);
      else await reply(chatId, clarificationText(intent.field), undefined, user);
      return;
    case "TRANSACTIONS":
      if (intent.result.kind !== "UNSUPPORTED") { await presentAi(intent.result); return; }
      break;
  }
  if (freeText && !financeLanguage && !clarification) {
    await reply(chatId, mealSmallTalk.test(chatText) ? botText("Kalau bot boleh makan, saya dah pesan nasi lemak 😄")
      : conversationFallback(intent?.kind === "AI_FAILURE" ? intent.reason : undefined));
    return;
  }
  if (local.kind === "UNSUPPORTED") {
    if (clarification) await presentStored(chatId, clarification, categories, user);
    else if (freeText && (financeLanguage || freeText.includes("[AMOUNT]"))) {
      await reply(chatId, botText("Saya perlukan maklumat lanjut untuk menyemak rekod. Cuba /balance, /bills atau /ramal."), undefined, user);
    }
    else if (user.aiEnabled === false && !financeLanguage && questionOrRequest.test(request))
      await reply(chatId, botText("AI Telegram tidak tersedia untuk akaun ini. Cuba /report, /bills atau /balance."));
    else if (!user.freeChat && !financeLanguage && questionOrRequest.test(request))
      await reply(chatId, botText("Untuk soalan umum, anda boleh pilih Sembang bebas di Tetapan DuitFlow. Mod ini berkongsi teks sembang dengan DeepSeek. Untuk semak rekod tanpa AI, cuba /report atau /bills."));
    else await reply(chatId, local.message);
    return;
  }
  if (dispatched) await presentAi(local);
  else await present(user, chatId, attach(local), categories, update.update_id);
}

export async function processTelegramUpdate(update: TelegramUpdate) {
  // The Telegram client language helps during linking. Once linked, the
  // connection’s confirmed preference takes precedence.
  const sender = update.message?.from ?? update.callback_query?.from;
  const initial = /^ms(?:-|$)/i.test(sender?.language_code ?? "") ? "ms" : "en";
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
