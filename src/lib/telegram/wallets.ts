import "server-only";
import { z } from "zod";
import { getDatabase } from "@/lib/db";
import { botText } from "@/lib/i18n/bot";
import { monthRange, parseDate, todayInMalaysia } from "@/lib/finance/dates";
import { walletEntry } from "@/lib/finance/wallet-entry";
import { billForecastWindow, billsDueBetween } from "@/lib/finance/bill-schedule";
import { Decimal, formatMyr } from "@/lib/finance/money";
import { prepareMovement, snapshot, walletBook, WalletError } from "@/lib/finance/wallet-core";
import { authorizeTelegram, TelegramAccessError } from "./access";
import { hasHistoryPeriod } from "./history";
import { normalizeQuestion } from "./questions";
import { funds } from "./funds";
import { pendingProposalSchema, planningSchema } from "./schemas";
import { parseChatAmount, sensitiveInput } from "./text";

export function walletPreview(p: z.output<typeof pendingProposalSchema>) {
  if (!("wallet" in p) || !p.wallet) return "";
  const today = todayInMalaysia();
  let after = new Decimal(p.wallet.balance);
  if ("transactions" in p) {
    for (const t of p.transactions) if (t.occurredOn <= today) {
      after = t.type === "EXPENSE" ? after.minus(t.amount) : after.plus(t.amount);
    }
  } else if (p.operation === "change_transaction") {
    const { record, change } = p;
    const prior = record.occurredOn <= today ? record.amount : "0";
    const date = change.mode === "date" ? change.occurredOn : record.occurredOn;
    const amount = change.mode === "edit" ? change.amount : record.amount;
    const delta = new Decimal(change.mode !== "undo" && date <= today ? amount : 0).minus(prior);
    after = record.type === "EXPENSE" ? after.minus(delta) : after.plus(delta);
  } else if (p.operation === "pay_bill") after = after.minus(p.payment.amount);
  else if (p.operation === "open_debt") after = p.debt.receivable ? after.minus(p.debt.amount) : after.plus(p.debt.amount);
  else if (p.operation === "repay_debt") after = p.receivable ? after.plus(p.amount) : after.minus(p.amount);
  return "\n" + botText("Dompet") + " · " + p.wallet.name + " · " + formatMyr(p.wallet.balance) + " → " + formatMyr(after.toFixed(2));
}

// Names resolve only against this linked user's wallets. A named but unknown
// wallet never silently redirects an entry to the default.
export async function walletAnswer(userId: string, sender: string, connectionId: string, text: string) {
  const phrase = text.trim().replace(/[.!?]+$/, "").replace(/\s+/g, " ");
  const all = /^(?:\/(?:wallets?|dompet)(?:@\w+)?|(?:berapa )?(?:duit|baki|jumlah duit)(?: aku| saya)? (?:semua(?: sekali)?|semua dompet|dalam (?:semua )?dompet)|wallet balances?)$/i.test(phrase);
  const available = /(?:belum diperuntukkan|lepas tolak bil|selepas tolak bil|after bills and savings)/i.test(phrase);
  const balance = /^(?:berapa )?baki (?:dompet )?(.+?)(?: (?:berapa|sekarang))?$/i.exec(phrase)
    ?? /^(?:balance (?:of )?|\/(?:wallet|dompet) )(.+)$/i.exec(phrase);
  const topup = /^(?:top ?up|tambah nilai) (.+?) (rm\s*[\d,.]+) (?:dari(?:pada)?|from) (.+)$/i.exec(phrase);
  const transfer = /^(?:pindah(?:kan)?|transfer) (rm\s*[\d,.]+) (?:dari(?:pada)?|from) (.+?) (?:ke|to) (.+)$/i.exec(phrase);
  const adjust = /^baki (.+?) (?:sekarang|kini) (rm\s*[\d,.]+)$/i.exec(phrase)
    ?? /^(.+?) balance now (rm\s*[\d,.]+)$/i.exec(phrase);
  const spend = /^(?:berapa |how much )?(?:aku |saya |did i )?(?:spend|spent|belanja) (?:guna|using|from) (.+?) (?:bulan (?:ini|ni)|this month)$/i.exec(phrase);
  const ranking = /^(?:wallet|dompet) mana paling banyak (?:aku |saya )?guna(?: bulan (?:ini|ni))?$/i.test(phrase);
  const scenario = /^(?:kalau|jika|if) .+? (rm\s*[\d,.]+) (?:guna|using) (.+?)[, ]+ *(?:tinggal berapa|how much is left)$/i.exec(phrase);
  const entry = walletEntry(phrase);
  const move = topup || transfer || adjust;
  // A wallet named after a period is still available via /wallet or "baki dompet".
  const explicitWallet = /^(?:\/|(?:berapa )?baki dompet |balance of )/i.test(phrase);
  if (balance && !move && !available && !all && !explicitWallet && hasHistoryPeriod(normalizeQuestion(phrase, new Date()))) return;
  if (!(all || balance || move || entry || scenario || ranking || spend || available)) return;
  const hint = botText("Contoh: Makan RM12 guna TNG · Topup TNG RM100 dari Maybank · Baki TNG sekarang RM80");
  return getDatabase().$transaction(async tx => {
    const link = await authorizeTelegram(tx, userId, sender);
    if (link.id !== connectionId) throw new TelegramAccessError();
    const book = await walletBook(tx, userId);
    if (!book.rows.length) {
      if (all || move || ranking || spend || /^\/(?:wallet|dompet)/i.test(phrase)) return botText("Buka Tetapan → Multi-Wallet untuk aktifkan dan tambah dompet dahulu.");
      return;
    }
    const find = (name?: string) => book.rows.find(r => r.name.toLowerCase() === name?.trim().toLowerCase());
    const missing = botText("Semak nama dompet dengan /wallet.");
    const line = (r: typeof book.rows[number]) => r.name + (r.isDefault ? " ★" : "") + " · " + formatMyr(r.balance);
    if (all) return [...book.rows.map(line), botText("Jumlah direkod") + " · " + formatMyr(book.total), "", hint].join("\n");
    if (move) {
      if (/[?？]/.test(text)) return hint;
      const origin = find(topup?.[3] ?? transfer?.[2] ?? adjust?.[1]);
      const destination = find(topup?.[1] ?? transfer?.[3]);
      if (!origin || (!adjust && !destination)) return missing;
      try {
        return { movement: prepareMovement(book, origin.id, destination?.id ?? null, topup?.[2] ?? transfer?.[1] ?? adjust![2]) };
      } catch (error) {
        if (!(error instanceof WalletError || error instanceof z.ZodError)) throw error;
        if (error instanceof WalletError && error.code === "MATCH") return botText("Baki sudah sepadan.");
        if (error instanceof WalletError && error.code === "FUNDS") return botText("Baki dompet asal tidak cukup.");
        return botText("Semak amaun dan pilih dua dompet berbeza untuk pindahan.");
      }
    }
    if (available) {
      const { end } = billForecastWindow(book.today);
      const bills = await tx.recurringBill.findMany({ where: { userId, active: true, nextDueOn: { lt: end } } });
      const due = bills.reduce((sum, b) => sum.plus(b.amount.mul(billsDueBetween(b, b.nextDueOn, end).length)), new Decimal(0));
      const web = await tx.savingsGoal.aggregate({ where: { userId }, _sum: { saved: true } });
      const chat = await tx.telegramConnection.findUniqueOrThrow({ where: { userId, id: connectionId }, select: { planningMemory: true } });
      const saved = funds(planningSchema.parse(chat.planningMemory ?? {})).reduce((sum, g) => sum.plus(g.saved ?? 0), new Decimal(web._sum.saved ?? 0));
      return botText("Baki direkod {0} − bil tertunggak dan bil dalam 30 hari mulai hari ini {1} − simpanan tabung {2} = {3}. Anggaran ini menganggap semua tabung termasuk dalam dompet.",
        ...[new Decimal(book.total), due, saved, new Decimal(book.total).minus(due).minus(saved)].map(x => formatMyr(x.toFixed(2))));
    }
    if (ranking || spend) {
      const selected = find(spend?.[1]);
      if (spend && !selected) return missing;
      const { start } = monthRange(book.today.slice(0, 7));
      const rows = await tx.transaction.groupBy({ by: ["financialAccountId"], where: { userId, type: "EXPENSE",
        occurredOn: { gte: start, lte: parseDate(book.today) }, financialAccountId: selected?.id ?? { not: null } }, _sum: { amount: true } });
      const amounts = (selected ? [selected] : book.rows).map(r => ({ name: r.name,
        amount: rows.find(t => t.financialAccountId === r.id)?._sum.amount ?? new Decimal(0) }));
      return [botText("Belanja bulan ini"), ...amounts.sort((a,b) => b.amount.cmp(a.amount)).map(r => r.name + " · " + formatMyr(r.amount.toFixed(2)))].join("\n");
    }
    if (balance) {
      const row = find(balance[1]);
      if (row) return line(row);
      if (explicitWallet || / berapa$/i.test(phrase)) return missing;
      return;
    }
    const row = find(scenario?.[2] ?? entry?.name);
    if (!row) return missing;
    if (scenario) {
      const amount = parseChatAmount(scenario[1]);
      return amount ? botText("Anggaran baki {0} selepas belian · {1}", row.name,
        formatMyr(new Decimal(row.balance).minus(amount).toFixed(2))) : hint;
    }
    const body = entry!.body;
    if (/[?？]/.test(text) || sensitiveInput.test(body) || /\b(?:guna|pakai|using)\b/i.test(body)) return hint;
    return { body, account: snapshot(book, row.id)! };
  });
}
