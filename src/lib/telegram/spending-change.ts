import "server-only";
import { botCategory, botText } from "@/lib/i18n/bot";
import { getDatabase } from "@/lib/db";
import { matchedMonthRanges, todayInMalaysia } from "@/lib/finance/dates";
import { Decimal, formatMyr } from "@/lib/finance/money";
import { authorizeTelegram } from "./access";

export function asksWhySpendingChanged(text: string) {
  return /^(?:kenapa|mengapa|why)\b/i.test(text) && /\b(?:belanja|perbelanjaan|spending|expenses)\b/i.test(text)
    && /\b(?:naik|tinggi|meningkat|turun|berkurang|higher|increase|decrease|up|down)\b/i.test(text);
}

export async function explainSpendingChange(userId: string, sender: string, now = new Date()) {
  const today = todayInMalaysia(now);
  const matched = matchedMonthRanges(today);
  if (!matched) return { text: botText("Tiada bulan sebelumnya untuk dibandingkan."), ids: [] };
  const { current, previous, days } = matched;
  const through = (value: Date) => value.toISOString().slice(0, 10);
  const range = ({ start, end }: typeof current) => ({ gte: start, lt: end });
  const label = ({ start }: typeof current) => botText("{0} hingga {1}{2}", through(start), through(start).slice(0, 8), String(days).padStart(2, "0"));
  const where = { userId, type: "EXPENSE" as const };
  return getDatabase().$transaction(async (tx) => {
    await authorizeTelegram(tx, userId, sender);
    const first = await tx.transaction.groupBy({ by: ["categoryId"], where: { ...where, occurredOn: range(current) }, _sum: { amount: true } });
    const second = await tx.transaction.groupBy({ by: ["categoryId"], where: { ...where, occurredOn: range(previous) }, _sum: { amount: true } });
    const zero = new Decimal(0);
    const latest = new Map(first.map((row) => [row.categoryId, row._sum.amount ?? zero]));
    const before = new Map(second.map((row) => [row.categoryId, row._sum.amount ?? zero]));
    const total = [...latest.values()].reduce((sum, amount) => sum.plus(amount), zero);
    const oldTotal = [...before.values()].reduce((sum, amount) => sum.plus(amount), zero);
    const delta = total.minus(oldTotal);
    const contributors = [...new Set([...latest.keys(), ...before.keys()])].map((id) => ({
      id, amount: latest.get(id) ?? zero, old: before.get(id) ?? zero,
    })).map((item) => ({ ...item, change: item.amount.minus(item.old) }))
      .filter((item) => delta.isZero() ? !item.change.isZero() : item.change.cmp(0) === delta.cmp(0))
      .sort((a, b) => b.change.abs().cmp(a.change.abs()) || a.id.localeCompare(b.id)).slice(0, 3);
    const categories = await tx.category.findMany({ where: { userId, id: { in: contributors.map((item) => item.id) } }, select: { id: true, name: true } });
    const names = new Map(categories.map((item) => [item.id, botCategory(item.name, item.id)]));
    const isDecrease = delta.isNegative();
    const examples = await tx.transaction.findMany({
      where: { ...where, categoryId: { in: contributors.map((item) => item.id) }, occurredOn: range(isDecrease ? previous : current) },
      orderBy: [{ amount: "desc" }, { occurredOn: "desc" }, { id: "asc" }], take: 5,
      select: { id: true, description: true, amount: true, occurredOn: true, categoryId: true },
    });
    const money = (amount: Decimal) => formatMyr(amount.toFixed(2));
    const change = delta.isZero() ? botText("Jumlah belanja sama.") : botText("Belanja {0} {1}.", isDecrease ? botText("turun") : botText("naik"), money(delta.abs()));
    const rows = [
      botText("Belanja direkod · tempoh sepadan"),
      `${label(current)}: ${money(total)}`,
      `${label(previous)}: ${money(oldTotal)}`, change,
    ];
    if (contributors.length) rows.push(botText("Kategori yang paling menyumbang kepada perubahan:"),
      ...contributors.map((item) => `• ${names.get(item.id)}: ${money(item.old)} → ${money(item.amount)} (${item.change.isNegative() ? "−" : "+"}${money(item.change.abs())})`));
    if (examples.length) rows.push(isDecrease ? botText("Contoh transaksi daripada tempoh sebelumnya:") : botText("Contoh transaksi daripada tempoh semasa:"),
      ...examples.map((item, index) => `${index + 1}. ${item.description} · ${names.get(item.categoryId)} · ${money(item.amount)} · ${through(item.occurredOn)}`));
    if (contributors.length) rows.push(botText("Cadangan semakan: Semak transaksi {0} dan asingkan bil wajib daripada belian yang boleh ditangguh.", names.get(contributors[0].id)));
    if (!first.length || !second.length) rows.push(botText("Sekurang-kurangnya satu tempoh tiada belanja direkod."));
    return { text: rows.join("\n"), ids: examples.map((item) => item.id) };
  }, { isolationLevel: "RepeatableRead" });
}
