import "server-only";
import { z } from "zod";
import { getDatabase } from "@/lib/db";
import { botText } from "@/lib/i18n/bot";
import { monthRange, parseDate, todayInMalaysia } from "@/lib/finance/dates";
import { disabledWallet, missingWallet } from "./entities";
import { billForecastWindow, billsDueBetween } from "@/lib/finance/bill-schedule";
import { Decimal, formatMyr } from "@/lib/finance/money";
import { prepareMovement, snapshot, walletBook, WalletError } from "@/lib/finance/wallet-core";
import { authorizeTelegram, TelegramAccessError } from "./access";
import { funds } from "./funds";
import { pendingProposalSchema, planningSchema } from "./schemas";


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

export async function walletChoices(userId: string, sender: string, connectionId: string) {
  return getDatabase().$transaction(async tx => {
    const link = await authorizeTelegram(tx, userId, sender);
    if (link.id !== connectionId) throw new TelegramAccessError();
    const book = await walletBook(tx, userId);
    return book.rows.map(row => snapshot(book, row.id)!);
  });
}

// Commands, explicit movements and local projections have no model input.
export async function walletAnswer(userId: string, sender: string, connectionId: string, text: string) {
  const phrase = text.trim().replace(/[.!?]+$/, "").replace(/\s+/g, " ");
  const all = /^(?:\/(?:wallets?|dompet)(?:@\w+)?|(?:berapa )?(?:duit|baki|jumlah duit)(?: aku| saya)? (?:semua(?: sekali)?|semua dompet|dalam (?:semua )?dompet)|wallet balances?)$/i.test(phrase);
  const available = /(?:belum diperuntukkan|lepas tolak bil|selepas tolak bil|after bills and savings)/i.test(phrase);
  const balance = /^\/(?:wallet|dompet) (.+)$/i.exec(phrase);
  const topup = /^(?:top ?up|tambah nilai) (.+?) (rm\s*[\d,.]+) (?:dari(?:pada)?|from) (.+)$/i.exec(phrase);
  const transfer = /^(?:pindah(?:kan)?|transfer) (rm\s*[\d,.]+) (?:dari(?:pada)?|from) (.+?) (?:ke|to) (.+)$/i.exec(phrase);
  const adjust = /^baki (.+?) (?:sekarang|kini) (rm\s*[\d,.]+)$/i.exec(phrase)
    ?? /^(.+?) balance now (rm\s*[\d,.]+)$/i.exec(phrase);
  const ranking = /^(?:wallet|dompet) mana paling banyak (?:aku |saya )?guna(?: bulan (?:ini|ni))?$/i.test(phrase);
  const move = topup || transfer || adjust;
  if (!(all || balance || move || ranking || available)) return;
  const hint = botText("Contoh: Makan RM12 guna TNG · Topup TNG RM100 dari Maybank · Baki TNG sekarang RM80");
  return getDatabase().$transaction(async tx => {
    const link = await authorizeTelegram(tx, userId, sender);
    if (link.id !== connectionId) throw new TelegramAccessError();
    const book = await walletBook(tx, userId);
    if (!book.rows.length) return disabledWallet();
    const find = (name?: string) => book.rows.find(r => r.name.toLowerCase() === name?.trim().toLowerCase());
    const missing = missingWallet();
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
    if (ranking) {
      const { start } = monthRange(book.today.slice(0, 7));
      const rows = await tx.transaction.groupBy({ by: ["financialAccountId"], where: { userId, type: "EXPENSE",
        occurredOn: { gte: start, lte: parseDate(book.today) }, financialAccountId: { not: null } }, _sum: { amount: true } });
      const amounts = book.rows.map(r => ({ name: r.name,
        amount: rows.find(t => t.financialAccountId === r.id)?._sum.amount ?? new Decimal(0) }));
      return [botText("Belanja bulan ini"), ...amounts.sort((a,b) => b.amount.cmp(a.amount)).map(r => r.name + " · " + formatMyr(r.amount.toFixed(2)))].join("\n");
    }
    const row = find(balance?.[1]);
    return row ? line(row) : missing;
  });
}
