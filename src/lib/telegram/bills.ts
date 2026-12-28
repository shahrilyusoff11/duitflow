import { botText, botCategory, botLanguage } from "@/lib/i18n/bot";
import { parseDate, todayInMalaysia } from "@/lib/finance/dates";
import { formatMyr } from "@/lib/finance/money";
import { billScheduleLabel } from "@/lib/finance/bill-schedule";
import { resolveTransactionDate, type TelegramCategory } from "./parser";
import { billDraftSchema, billProposalSchema, type BillDraft, type BillPaymentDraft, type BillProposal } from "./schemas";
import { matchCategory } from "./categories";
import { findChatAmounts, parseChatAmount, plannedWrite, replyAmount, unsupportedWrite } from "./text";

const cadencePattern = /\b(?:setiap bulan|tiap(?:-tiap)? bulan|sebulan|bulanan|monthly|every month|each month|setiap tahun|tiap(?:-tiap)? tahun|tahunan|yearly|every year|annually)\b/i;
const duePattern = /\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4}|harini|hari ni|hari ini|today|esok|tomorrow|semalam|smlm|yesterday|ytd|kelmarin)\b/i;
const billPrefix = /^(?:(?:aku|saya)\s+)?(?:(?:catat|tambah|simpan|rekod|ada|kena bayar|perlu bayar|nak bayar|belum bayar)\s+)?(?:bil|ansuran)\b\s*/i;
const paidPrefix = /^(?:(?:aku|saya)\s+)?(?:dah|dh|sudah|telah|baru|selesai)\s+(?:bayar|byr|settle)\s+(?:bil|ansuran)\b\s*/i;
const paidStatus = /^(?:(?:update|kemas\s?kini|tandakan|tanda)\s+)?bil(?:\s+(.+?))?\s+(?:dah|dh|sudah|telah)\s+(?:dibayar|bayar|byr|settle)\b(.*)$/i;
const billReference = /^(?:ni|ini|tu|itu|tadi|tersebut)$/i;
const oncePattern = /\b(?:sekali(?:\s+(?:bayar|sahaja|saja|je))?|one[- ]off)\b/i;
const countPattern = /\b(?:untuk\s+|selama\s+)?(\d+)\s*(?:kali(?:\s+bayar(?:an)?)?|bayaran|ansuran|bulan|payments?)\b/i;
const endPattern = /\b(?:sampai|hingga|sehingga|until|tamat(?:\s+pada)?)\s+(\d{4}-\d{2}-\d{2})\b/i;
const lookupPrefix = /^(?:(?:bila|berapa|brp|brpa)\s+(?:(?:aku|saya)\s+)?(?:(?:kena|perlu|nak)\s+(?:bayar|byr)\s+)?|(?:status|semak)\s+)(?:bil|ansuran)\b\s*/i;
const listPattern = /^(?:(?:apa|mana)\s+)?(?:bil(?:-bil)?\s+(?:apa\s+)?(?:(?:yang\s+)?(?:kena bayar|perlu dibayar|belum bayar|tertunggak)(?:\s+(?:apa|tak|ke))?|apa lagi)|(?:ada\s+)?bil(?:-bil)?\s+yang\s+akan datang|ada bil(?:\s+(?:kena bayar|belum bayar|tertunggak))?\s+(?:tak|ke)|(?:senarai|tunjuk)\s+bil(?: aku| saya)?)\s*[?.!]*$/i;
const nextBillPattern = /^(?:(?:(?:apa(?:kah)?|mana|bila|tunjuk(?:kan)?|semak|bagi|check)\s+)?bil(?:\s+(?:apa|mana|aku|saya|yang))*\s+(?:terdekat|seterusnya|paling\s+dekat)(?:\s+(?:kena bayar|perlu dibayar|apa|bila))?|(?:what(?:'s| is) (?:my|the) )?next bill)\s*[?.!？]*$/i;
const nextInstallmentPattern = /^(?:(?:bila|apa|mana|tunjuk(?:kan)?|semak)\s+)?ansuran\s+(?:seterusnya|terdekat)(?:\s+(?:apa|bila))?\s*[?.!？]*$/i;
const confidentialText = /@|https?:\/\/|\b(?:otp|kata laluan|password|cvv)\b/i;

export type BillIntent =
  | { kind: "LIST" }
  | { kind: "NEXT"; installmentsOnly?: boolean }
  | { kind: "LOOKUP"; name: string }
  | { kind: "DRAFT"; bill: BillDraft }
  | { kind: "PAY"; name?: string; payment: BillPaymentDraft }
  | { kind: "MESSAGE"; message: string };

export function resolveBillDate(text: string, now: Date, payment = false) {
  try {
    const today = todayInMalaysia(now);
    if (!payment && /^(?:esok|tomorrow)$/i.test(text)) {
      const date = parseDate(today);
      date.setUTCDate(date.getUTCDate() + 1);
      const tomorrow = date.toISOString().slice(0, 10);
      parseDate(tomorrow);
      return tomorrow;
    }
    const iso = resolveTransactionDate(text, now);
    return !payment || iso <= today ? iso : undefined;
  } catch { return undefined; }
}

function billCadence(text: string) { return /tahun|year|annually/i.test(text) ? "YEARLY" : "MONTHLY"; }

function finiteSchedule(text: string) {
  const count = countPattern.exec(text);
  const end = endPattern.exec(text);
  const once = oncePattern.exec(text);
  const invalidCount = count && (!Number.isSafeInteger(Number(count[1])) || Number(count[1]) < 2 || Number(count[1]) > 1200);
  return {
    paymentLimit: once ? 1 : count ? Number(count[1]) : undefined,
    endsOn: end?.[1], invalid: Boolean(invalidCount || Number(Boolean(count)) + Number(Boolean(end)) + Number(Boolean(once)) > 1),
    rest: text.replace(countPattern, " ").replace(endPattern, " ").replace(oncePattern, " "),
  };
}

export function parseBillIntent(text: string, now: Date): BillIntent | null {
  text = text.trim().replace(/^(?:bro|weh|wei)[, ]+/i, "");
  const question = text.replace(/[.?!？]+$/, "").replace(/’/g, "'").trim();
  if (/^(?:(?:what|which|any|show|show me|list|check|do i have any|are there any) )?(?:(?:are|my|the|all|upcoming|outstanding|overdue|unpaid) )*bills(?: (?:are |i have to |i need to )?(?:due|coming up|to pay|pay|overdue|left|outstanding|unpaid|soon)(?: soon| next)?)?$/i.test(question) ||
    /^(?:apa |ada |senarai(?:kan)? |tunjuk(?:kan)? |semak )?(?:semua )?bil(?:-bil)? (?:apa |mana |aku |saya |yg |yang )*(?:(?:masih |dah )?(?:belum|blm|kena|perlu|nak) (?:di)?(?:bayar|byr)|due|tertunggak|akan datang)(?: lagi| tak| ke| apa)?$/i.test(question))
    return { kind: "LIST" };
  if (/^(?:(?:when|what)(?:'s| is) (?:my |the )?)?next bill(?: due)?$|^(?:bila )?bil (?:aku |saya )?(?:yang |yg )?(?:next|paling awal)(?: due| bila)?$/i.test(question))
    return { kind: "NEXT" };
  if (/^(?:when|what)(?:'s| is) (?:my |the )?next (?:instalments?|installments?)(?: due)?$/i.test(question))
    return { kind: "NEXT", installmentsOnly: true };
  // Only the surrounding instruction is translated. Use the normal validation
  // and payment-date checks on the captured name, date and amount.
  const named = /^(?:when(?:'s| is)|how much is|what(?:'s| is) the due date for|check|show) (?:my |the )?(.+?) bill(?: due)?$/i.exec(question);
  const payment = /^(?:i |i've |i’ve )?(?:just |already )?(?:paid|settled) (?:my |the )?(.+?) bill\b(.*)$/i.exec(text);
  if (named) text = "semak bil " + named[1];
  else if (payment && !/^(?:that|this|previous|earlier)$/i.test(payment[1])) text = "dah bayar bil " + payment[1] + payment[2];
  text = text.replace(/^(?:i )?(?:just |already )?(?:paid|settled) (?:the |my )?bill\b/i, "dah bayar bil")
    .replace(/^(?:(?:add|record|log) )?bill\b/i, "bil")
    .replace(/^(?:show|list) (?:my )?bills$/i, "senarai bil")
    .replace(/^(?:check|show|when is|how much is) (?:my |the )?bill /i, "semak bil ")
    .replace(/^bil (.+?) (?:due bila|bila due|bila kena bayar|bila kena byr|bila nak bayar|due date bila)[?!.]*$/i, "semak bil $1");
  const paid = paidPrefix.exec(text);
  const status = paidStatus.exec(text);
  const isPayment = Boolean(paid || status);
  const lookup = lookupPrefix.exec(text);
  const prefix = paid ?? lookup ?? billPrefix.exec(text);
  const list = listPattern.test(text);
  if (nextInstallmentPattern.test(text)) return { kind: "NEXT", installmentsOnly: true };
  if (nextBillPattern.test(text)) return { kind: "NEXT" };
  if (!prefix && !list && !status) return null;
  const details = status ? `${status[1] ?? ""} ${status[2]}`.trim() : text.slice(prefix?.[0].length ?? 0);
  if (unsupportedWrite.test(status ? details : text) || confidentialText.test(text)) {
    return { kind: "MESSAGE", message: botText("Untuk semak atau catat bil, hantar nama bil dan butirannya sahaja. Perubahan pada bil sedia ada boleh dibuat di DuitFlow.") };
  }
  if (list) return { kind: "LIST" };
  const finite = finiteSchedule(isPayment ? "" : details);
  const scheduleText = isPayment ? details : finite.rest;
  const cadence = scheduleText.match(cadencePattern);
  const dates = [...scheduleText.matchAll(new RegExp(duePattern, "gi"))];
  const date = dates.length === 1 ? resolveBillDate(dates[0][0], now, isPayment) : undefined;
  const withoutDate = scheduleText.replace(new RegExp(duePattern, "gi"), " ").replace(cadencePattern, " ");
  if (/[;\n]|\b(?:dan|and)\s+(?:bil|bill|bayar|beli|belanja|pay|buy|spend)\b/i.test(withoutDate)) return { kind: "MESSAGE", message: botText("Hantar satu bil dalam satu mesej supaya saya boleh semak butiran setiap bil.") };
  // A bare list position after "bil" is a reference, unless it has a money unit.
  const numbered = isPayment ? /^(?:yang\s+)?(?:no(?:mbor)?\.?\s*|ke[- ]?)?(\d{1,2})(?!\s+(?:ringgit|sen)\b)(?=\s|[.!]?$)/i.exec(withoutDate.trim()) : null;
  const paymentDetails = numbered ? withoutDate.trim().slice(numbered[0].length) : withoutDate;
  const amounts = findChatAmounts(paymentDetails);
  const amount = amounts.length === 1 ? parseChatAmount(amounts[0][0]) : undefined;
  const name = paymentDetails.replace(/\b(?:kena bayar|perlu (?:di)?bayar|belum (?:di)?bayar|tarikh (?:akhir|mula)|due(?: date)?|bermula|mulai|pada|sebelum|bila|berapa)\b/gi, " ")
    .replace(amounts[0]?.[0] ?? "", "").replace(/\s+/g, " ").replace(/^[\s,.!?]+|[\s,.!?]+$/g, "");
  const parsed = billDraftSchema.safeParse({ name: name || undefined, amount, nextDueOn: date,
    cadence: cadence ? billCadence(cadence[0]) : finite.paymentLimit || finite.endsOn ? "MONTHLY" : undefined,
    paymentLimit: finite.paymentLimit, endsOn: finite.endsOn,
  });
  if (!parsed.success || finite.invalid || amounts.length > 1 || /\d|\brm\b/i.test(name)) {
    return { kind: "MESSAGE", message: botText("Semak nama, amaun dan tarikh jadual bil. Cuba ‘Bil ShopeePay RM30 setiap bulan, kena bayar esok’.") };
  }
  if (isPayment) {
    if (plannedWrite.test(details) || /[?？]|\b(?:belum|tak|tidak|nak|akan|kalau|kena|bila|berapa|mana|not|never|yet|if|when|how)\b/i.test(details) || (amounts.length && !amount) || (dates.length && !date)) return { kind: "MESSAGE", message: botText("Saya perlukan nama bil serta amaun dan tarikh bayaran yang sah jika dinyatakan. Contoh ‘Dah bayar bil ShopeePay RM30 semalam’.") };
    if (numbered && name) return { kind: "MESSAGE", message: botText("Beritahu nombor bil dan amaun bayaran, contohnya ‘Dah bayar bil yang ke-2 RM30’.") };
    return { kind: "PAY", name: numbered ? `yang ke-${numbered[1]}` : name || undefined, payment: { amount, occurredOn: date ?? todayInMalaysia(now) } };
  }
  if (lookup || /[?？]\s*$/.test(text) || /\b(?:bila|berapa)\b/i.test(details)) return name ? { kind: "LOOKUP", name } : { kind: "LIST" };
  return { kind: "DRAFT", bill: parsed.data };
}

export function readBillNameReply(text: string) {
  const reply = text.trim().replace(/[.!]$/, "");
  if (!reply || reply.startsWith("/") || /[?？]/.test(reply) || unsupportedWrite.test(reply) || confidentialText.test(reply) ||
    /^(?:aku|saya|i|makan|beli|belanja|bayar|dapat|terima|senarai|tunjuk|berapa|bila|ada|tambah|tolong|boleh|bagi|beri|show|how|what|status|top|jumlah)\b/i.test(reply) ||
    /\b(?:report|laporan|ringkasan)\b/i.test(reply) ||
    listPattern.test(reply) || nextBillPattern.test(reply) || paidPrefix.test(reply) || paidStatus.test(reply) || findChatAmounts(reply).length) return undefined;
  const name = billDraftSchema.shape.name.safeParse(reply.replace(/^(?:nama bil(?:nya)?|bil)\s+/i, "").replace(/\s+(?:kena|perlu) bayar$/i, ""));
  return name.success && name.data && !billReference.test(name.data) ? name.data : undefined;
}

export function missingBillField(bill: BillDraft) {
  if (!bill.name) return "name";
  if (!bill.amount) return "amount";
  if (!bill.nextDueOn) return "nextDueOn";
  if (!bill.cadence) return "cadence";
  if (!bill.categoryId) return "categoryId";
  return null;
}

export function billQuestion(bill: BillDraft, categories: TelegramCategory[]) {
  switch (missingBillField(bill)) {
    case "name": return botText("Bil apa yang perlu dibayar? Beritahu nama bil, contohnya ShopeePay.");
    case "amount": return botText("Berapa amaun bil {0}? Balas contohnya RM30.", bill.name);
    case "nextDueOn": return botText("Bila bil {0} perlu dibayar? Balas contohnya esok atau YYYY-MM-DD.", bill.name);
    case "cadence": return botText("Bil {0} ini bulanan atau tahunan? Balas ‘setiap bulan’, ‘setiap tahun’, ‘sekali bayar’, ‘6 kali bayar’ atau ‘hingga YYYY-MM-DD’.", bill.name);
    case "categoryId": return botText("Pilih kategori belanja untuk {0}. Balas nama kategori: {1}.", bill.name, categories.filter((item) => item.transactionType === "EXPENSE").slice(0, 20).map((item) => botCategory(item.name, item.id)).join(", ") || botText("tambah kategori di DuitFlow dahulu"));
    default: return botText("Butiran bil sudah lengkap. Hantar semula untuk semak cadangan.");
  }
}

export function continueBillDraft(bill: BillDraft, text: string, categories: TelegramCategory[], now: Date): BillDraft | null {
  const reply = text.trim().replace(/[.!]$/, "");
  if (!reply || reply.startsWith("/") || /[?？]/.test(reply) || unsupportedWrite.test(reply)) return null;
  switch (missingBillField(bill)) {
    case "name": {
      const name = readBillNameReply(reply);
      return name ? { ...bill, name } : null;
    }
    case "amount": {
      const amount = replyAmount(reply);
      return amount ? { ...bill, amount } : null;
    }
    case "nextDueOn": {
      const value = reply.replace(/^(?:kena bayar|perlu bayar|tarikh akhir|due|pada|bermula|mulai)\s+/i, "");
      const date = new RegExp("^" + duePattern.source + "$", "i").test(value) ? resolveBillDate(value, now) : undefined;
      const draft = billDraftSchema.safeParse({ ...bill, nextDueOn: date });
      return date && draft.success ? draft.data : null;
    }
    case "cadence": {
      const finite = finiteSchedule(reply);
      if (!finite.invalid && !finite.rest.trim() && (finite.paymentLimit || finite.endsOn)) {
        const result = billDraftSchema.safeParse({ ...bill, cadence: "MONTHLY", paymentLimit: finite.paymentLimit, endsOn: finite.endsOn });
        if (result.success) return result.data;
      }
      return new RegExp(`^${cadencePattern.source}(?:\$|\\s+(?:je|saja|sahaja)\$)`, "i").test(reply) ? { ...bill, cadence: billCadence(reply) } : null;
    }
    case "categoryId": {
      const category = matchCategory(reply, categories, "EXPENSE");
      return category ? { ...bill, categoryId: category.id } : null;
    }
    default: return null;
  }
}

export function prepareBillDraft(bill: BillDraft, categories: TelegramCategory[]) {
  const resolved = { ...bill, categoryId: bill.categoryId ?? categories.find((item) => item.transactionType === "EXPENSE" && item.name === "Bil & Utiliti")?.id };
  const proposal = billProposalSchema.safeParse({ operation: "create_bill", bill: resolved });
  return proposal.success
    ? { kind: "PROPOSAL" as const, payload: proposal.data }
    : { kind: "CLARIFICATION" as const, payload: { operation: "create_bill" as const, bill: resolved } };
}

export function describeBillProposal(proposal: BillProposal, categories: TelegramCategory[]) {
  if (proposal.operation === "pay_bill") {
    const after = proposal.scheduleAfter;
    const schedule = proposal.payment.settlement === "partial" ? botText("Bayaran sebahagian. Jadual kekal.") :
      proposal.payment.settlement === "permanent" ? botText("Amaun ini menjadi harga bil seterusnya.") :
      proposal.amountDue && proposal.amountDue !== proposal.payment.amount && !proposal.payment.settlement
        ? botText("Amaun berbeza. Pilih cara untuk merekod bayaran.") : !after ? botText("Jadual bil akan bergerak ke tarikh seterusnya.") : after.nextDueOn ? botText("Bil seterusnya pada {0}.", after.nextDueOn) : botText("Jadual bil akan selesai.");
    return botText("Rekod bayaran bil {0}\nBayaran {1} pada {2}\nBil untuk tarikh {3}. {4}{5}", proposal.name, formatMyr(proposal.payment.amount), proposal.payment.occurredOn, proposal.nextDueOn, schedule, after?.progress ? `\n${after.progress}` : "");
  }
  const { bill } = proposal;
  const category = categories.find((item) => item.id === bill.categoryId);
  const schedule = billScheduleLabel({ ...bill, paymentLimit: bill.paymentLimit ?? null, endsOn: bill.endsOn ?? null, paymentsMade: 0 }, botLanguage());
  return botText("Tambah bil {0}\n{1} · {2} · {3}\nTarikh perlu dibayar {4}.", bill.name, formatMyr(bill.amount), schedule, category ? botCategory(category.name, category.id) : botText("kategori tidak tersedia"), bill.nextDueOn);
}
