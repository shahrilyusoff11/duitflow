import "server-only";
import { getDatabase } from "@/lib/db";
import { botText } from "@/lib/i18n/bot";
import { balance, debtProposal, repaymentProposal } from "@/lib/finance/debts";
import { resolveRelativeDate } from "@/lib/finance/dates";
import { formatMyr } from "@/lib/finance/money";
import { moneySchema } from "@/lib/finance/validation";
import { authorizeTelegram, TelegramAccessError } from "./access";
import { sensitiveInput } from "./text";

// Recognise only explicit loan wording. A regular bill payment still follows /bills.
export async function debtAnswer(userId: string, sender: string, connectionId: string, text: string, now: Date) {
  const normalized = text.trim().replace(/[.!?]+$/, "");
  const phrase = normalized.replace(/ (?:semalam|yesterday|hari ini|today)$/i, "");

  const list = /^(?:\/(?:hutang|debts)(?:@\w+)?|(?:semak |senarai |berapa )?(?:hutang|piutang)(?: aku| saya)?)$/i.test(phrase);
  const lend = /^(.+?) (?:pinjam (?:duit )?(?:aku|saya)|hutang (?:aku|saya)|owes me) (.+)$/i.exec(phrase);
  const borrow = /^(?:(?:aku|saya) (?:hutang|pinjam (?:daripada|dari))|i owe) (.+?) (rm\s*[\d.,]+k?)$/i.exec(phrase);
  const receive = /^(.+?) (?:dah bayar(?: hutang)?|bayar hutang|paid me back) (.+)$/i.exec(phrase);
  const repay = /^(?:(?:aku |saya )?(?:dah )?bayar hutang(?: kepada)?|i repaid) (.+?) (rm\s*[\d.,]+k?)$/i.exec(phrase);
  if (receive && !repay && !/bayar hutang/i.test(phrase)
    && (/^(?:aku|saya|i|kami|we|tadi|semalam|hari ini)$/i.test(receive[1]) || !/^(?:rm\s*)?\d/i.test(receive[2]))) return;
  const match = borrow ?? repay ?? lend ?? receive;
  if (!list && !match && !/\b(?:bayar hutang|pinjam duit|hutang aku|hutang saya|i owe|owes me)\b/i.test(phrase)) return;
  const hint = botText("Cuba ‘Ali pinjam duit aku RM200’, ‘Ali dah bayar RM50’, ‘Aku hutang Ali RM30’ atau /hutang.");
  if (sensitiveInput.test(text) || (!list && (!match || !/^[\p{L}][\p{L} '’-]{0,59}$/u.test(match[1])))) return hint;
  const date = resolveRelativeDate(/ (?:semalam|yesterday)$/i.test(normalized) ? "semalam" : "today", now);
  const amount = moneySchema.safeParse(match?.[2]);
  if (!list && !amount.success) return hint;
  return getDatabase().$transaction(async tx => {
    const link = await authorizeTelegram(tx, userId, sender);
    if (link.id !== connectionId) throw new TelegramAccessError();
    if (lend || borrow) {
      return debtProposal.parse({ operation: "open_debt", debt: { amount: amount.data, person: match![1],
        openedOn: date, note: "", receivable: !!lend } });
    }
    const rows = await tx.debt.findMany({ where: { userId,
      ...(!list ? { receivable: !repay, person: { equals: match![1], mode: "insensitive" as const } } : {}) },
      orderBy: [{ dueOn: "asc" }, { createdAt: "desc" }], include: { payments: { where: { userId } } } });
    const open = rows.filter(r => balance(r).gt(0));
    if (list) return [botText("Hutang & piutang"), ...open.slice(0, 20).map(r =>
      [botText(r.receivable ? "Saya terima" : "Saya bayar"), r.person, formatMyr(balance(r).toFixed(2)),
        r.dueOn?.toISOString().slice(0, 10)].filter(Boolean).join(" · ")),
      open.length > 20 ? botText("Lihat senarai penuh di DuitFlow.") : !open.length ? botText("Tiada baki hutang.") : "", hint].filter(Boolean).join("\n");
    const row = open[0];
    if (open.length !== 1 || row.openedOn.toISOString().slice(0, 10) > date || balance(row).lt(amount.data!)) {
      return botText("Tiada satu padanan yang sah. Semak nama, amaun dan tarikh di Perancangan → Hutang.");
    }
    return repaymentProposal.parse({ operation: "repay_debt", id: row.id, person: row.person, receivable: row.receivable,
      version: row.version, amount: amount.data, paidOn: date, remaining: balance(row).toFixed(2) });
  });
}
