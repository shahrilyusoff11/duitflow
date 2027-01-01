import "server-only";
import { botText } from "@/lib/i18n/bot";
import { getDatabase } from "@/lib/db";
import { parseDate, shiftMonth, todayInMalaysia } from "@/lib/finance/dates";
import { literalMatch } from "@/lib/finance/duplicates";
import { amountsDue } from "@/lib/finance/bill-payments";
import { billsDueBetween } from "@/lib/finance/bill-schedule";
import { billsBefore, dailyAmount, readBalanceWindow } from "@/lib/finance/payday-balance";
import { monthlyBreakdown } from "./monthly";
import { readIntegrated } from "@/lib/finance/monthly-read";
import { activeBudgetMonth } from "@/lib/finance/budget-cycles";
import { Decimal, formatMyr } from "@/lib/finance/money";
import { authorizeTelegram, TelegramAccessError } from "./access";
import { planningSchema, type PlanningMemory } from "./schemas";
import { funds, manageFund, progress, reservedSavings } from "./funds";
import { describeMemory, memoryGuide, type PlanRequest } from "./planning";

const iso = (d: Date) => d.toISOString().slice(0, 10);
const money = (n: Decimal) => formatMyr(n.toFixed(2));
function paymentDay(today: Date, day: number, offset: number) {
  const year = today.getUTCFullYear(), month = today.getUTCMonth() + offset;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(day, last)));
}

export function payWindow(date: string, payday: number) {
  const today = parseDate(date);
  const offset = today < paymentDay(today, payday, 0) ? -1 : 0;
  const start = paymentDay(today, payday, offset);
  const end = paymentDay(today, payday, offset + 1);
  return { start, end, days: (end.getTime() - today.getTime()) / 86_400_000 };
}

export function savingsProjection(memory: PlanningMemory, today: string, target?: string) {
  const goal = target ?? memory.goal?.target;
  if (!goal) return botText("Berapa sasaran anda? Cuba ‘Aku nak kumpul RM5000 untuk kahwin’.");
  const amount = new Decimal(goal);
  const saved = new Decimal(memory.saved ?? "0");
  const left = amount.minus(saved);
  const label = !target && memory.goal ? memory.goal.name : botText("simpanan");
  const lines = [botText("Sasaran {0} · {1}", label, money(amount)), botText("Terkumpul {0}{1}.", money(saved), memory.saved ? botText(" mengikut memori") : botText(" (andaian kerana belum ditetapkan)"))];
  if (left.lte(0)) return [...lines, botText("Sasaran sudah dicapai berdasarkan jumlah ini.")].join("\n");
  lines.push(botText("Masih perlu {0}.", money(left)));
  if (!memory.monthly) return [...lines, botText("Berapa nak disimpan sebulan? Tetapkan dengan ‘Simpan RM300 sebulan’ kemudian tanya semula.")].join("\n");
  const monthly = new Decimal(memory.monthly);
  const count = left.div(monthly).ceil();
  const day = parseDate(today);
  const monthsLeft = (2100 - day.getUTCFullYear()) * 12 + 11 - day.getUTCMonth();
  const when = count.lte(monthsLeft) ? botText(" · sekitar {0}", shiftMonth(today.slice(0, 7), count.toNumber())) : "";
  lines.push(botText("Pada kadar {0} sebulan, perlu {1} bulan{2}.", money(monthly), count.toFixed(0), when),
    botText("Andaian simpanan bermula bulan depan dan kekal setiap bulan, tanpa pulangan atau pengeluaran."));
  return lines.join("\n");
}

export async function getPlanningMemory(userId: string, sender: string, connectionId: string) {
  return getDatabase().$transaction(async (tx) => {
    const link = await authorizeTelegram(tx, userId, sender);
    if (link.id !== connectionId) throw new TelegramAccessError();
    const row = await tx.telegramConnection.findUniqueOrThrow({
      where: { id: connectionId, userId }, select: { planningMemory: true, planningVersion: true },
    });
    return { memory: planningSchema.parse(row.planningMemory ?? {}), version: row.planningVersion };
  });
}

export async function planAnswer(userId: string, sender: string, connectionId: string, request: PlanRequest, now: Date) {
  if (request.kind === "help") return request.message;
  const { memory, version } = await getPlanningMemory(userId, sender, connectionId);
  if (request.kind === "view") return [describeMemory(memory), "", memoryGuide(), botText("Bil dan ansuran diambil daripada /bills. /cancel tidak memadam memori perancangan.")].join("\n");
  if (request.kind === "funds") return [botText("Tabung simpanan"), ...funds(memory).map(progress),
    botText("Contoh ‘Aku nak kumpul RM2300 untuk PS5’, ‘Simpan RM230 sebulan untuk PS5’, ‘Tambah RM50 ke tabung PS5’ atau ‘Padam tabung PS5’."),
    botText("Anggaran ikut catatan anda. Tiada wang dipindahkan.")].join("\n\n");
  if (request.kind === "change" && request.field === "goal" && request.change?.goal) {
    const { name, target } = request.change.goal;
    request = { kind: "fund", action: "target", name, amount: target };
  }
  if (request.kind === "fund") {
    const next = manageFund(memory, request);
    if (typeof next === "string") return next;
    return { operation: "planning_memory" as const, version, next, field: "funds" as const,
      fundChange: { name: request.name, remove: request.action === "remove" } };
  }
  if (request.kind === "change") {
    if (memory.funds?.length && ["saved", "monthly", "goal"].includes(request.field))
      return botText("Tabung mana? Contoh ‘Dah simpan RM100 untuk kahwin’, ‘Simpan RM30 sebulan untuk PS5’ atau ‘Padam tabung PS5’. Semak /tabung.");
    const next = request.field === "all" ? {} : { ...memory, ...request.change };
    if (!request.change && request.field !== "all") delete next[request.field];
    if (request.field !== "extendedChat" && JSON.stringify(memory) === JSON.stringify(next)) return botText("Tiada perubahan pada memori. Taip /memori untuk semak.");
    return { operation: "planning_memory" as const, version, next, field: request.field };
  }
  const date = todayInMalaysia(now);
  if (request.kind === "goal" && memory.funds?.length) return botText("Sebut nama tabung, contoh ‘Bila boleh capai sasaran PS5?’ atau lihat /tabung.");
  if (request.kind === "goal") return savingsProjection(memory, date, request.target);
  const today = parseDate(date);
  return getDatabase().$transaction(async (tx) => {
    const link = await authorizeTelegram(tx, userId, sender);
    if (link.id !== connectionId) throw new TelegramAccessError();
    const schedules = { userId, active: true, completed: false };
    if (request.kind === "subscription") {
      const rows = await tx.recurringBill.findMany({
        where: { ...schedules, name: literalMatch(request.name) }, take: 2,
      });
      if (rows.length !== 1) return botText("Saya perlukan satu bil aktif yang sepadan. Semak nama penuh di /bills.");
      const bill = rows[0];
      const end = paymentDay(today, today.getUTCDate(), 12);
      const dates = billsDueBetween(bill, today, end);
      const count = dates.length;
      const due = await amountsDue(tx,userId,[bill]);
      const first = due.get(bill.id)!;
      const partial = dates.some(d => d.getTime() === bill.nextDueOn.getTime()) && !first.eq(bill.amount);
      const total = dates.reduce((sum,d) => sum.plus(due.atDate(bill,d)),new Decimal(0));
      return [botText("Jika hentikan {0} hari ini, potensi penjimatan 12 bulan ialah {1}.", bill.name, money(total)),
        partial || bill.variable ? botText("Baki bil semasa {0}. Bayaran berikutnya mengikut jadual.",money(first)) : botText("{0} bayaran × {1} mengikut jadual mulai {2}. Tunggakan dan caj pembatalan tidak termasuk.", count, money(bill.amount), date),
        botText("Ini simulasi sahaja. Langganan dan jadual bil masih aktif.")].join("\n");
    }
    const purchase = request.kind === "purchase" ? request.amount : undefined;
    const { estimate: plan } = await readBalanceWindow(tx, userId, date);
    if (plan) {
      const after = new Decimal(plan.remaining).minus(purchase ?? "0");
      const daily = formatMyr(dailyAmount(after, plan.days));
      const lines = [
        botText("Sebelum gaji {0} · {1} hari termasuk hari ini", plan.end, plan.days),
        botText("Baki semasa daripada pelan sekali guna · {0}", formatMyr(plan.balance)),
        botText("Bil belum dibayar termasuk tunggakan · {0}", formatMyr(plan.due)),
        botText("Wang diasingkan · {0}", formatMyr(plan.reserved)),
      ];
      if (purchase) {
        lines.push(botText("Simulasi belian · {0}", formatMyr(purchase)));
        lines.push(botText("Had harian sebelum dan selepas belian · {0} → {1}", formatMyr(plan.daily), daily));
      }
      lines.push(after.lt(0)
        ? botText("Tidak cukup mengikut rekod ini. Kekurangan {0} sebelum belanja harian.", money(after.abs()))
        : botText("Tinggal {0} · sehingga {1} sehari.", money(after), daily));
      return lines.join("\n");
    }
    const label = await activeBudgetMonth(tx, userId, date);
    const integrated = label && await readIntegrated(tx, userId, label, date);
    if (integrated) {
      const after = new Decimal(integrated.projected).minus(purchase ?? 0);
      const available = Decimal.min(integrated.everyday, new Decimal(integrated.liquid).plus(integrated.flexibleLeft)
        .minus(integrated.unlinked).minus(purchase ?? 0), after.plus(integrated.flexibleLeft));
      return [monthlyBreakdown(integrated, true),
        purchase && botText("Simulasi belian di luar bajet · {0}", formatMyr(purchase)),
        botText("Baki bebas dijangka {0}", money(after)),
        botText(integrated.cycle ? "Sehingga {0} sehari hingga akhir kitaran." : "Sehingga {0} sehari hingga akhir bulan.", formatMyr(dailyAmount(available, integrated.days)))].filter(Boolean).join("\n");
    }
    const { start, end, days } = payWindow(date, memory.payday ?? 1);
    const totals = await tx.transaction.groupBy({
      by: ["type"], where: { userId, occurredOn: { gte: start, lte: today } }, _sum: { amount: true },
    });
    const sum = (type: "INCOME" | "EXPENSE") => totals.find((item) => item.type === type)?._sum.amount ?? new Decimal(0);
    const net = sum("INCOME").minus(sum("EXPENSE"));
    const due = await billsBefore(tx, userId, end);
    const after = net.minus(due).minus(purchase ?? "0");
    const cap = Decimal.max(after, 0).div(days).toDecimalPlaces(2, Decimal.ROUND_FLOOR);
    const lines = [
      memory.payday ? botText("Sebelum gaji {0} · {1} hari termasuk hari ini", iso(end), days) : botText("Hingga akhir bulan · {0} hari termasuk hari ini. Untuk kira sampai gaji, taip ‘Gaji aku masuk setiap 25 hari bulan’.", days),
      botText("Bersih direkod {0} hingga {1} · {2}", iso(start), date, money(net)),
      botText("Bil belum dibayar termasuk tunggakan · {0}", money(due)),
    ];
    if (purchase) {
      lines.push(botText("Simulasi belian · {0}", formatMyr(purchase)));
      const before = Decimal.max(net.minus(due), 0).div(days).toDecimalPlaces(2, Decimal.ROUND_FLOOR);
      lines.push(botText("Had harian sebelum dan selepas belian · {0} → {1}", money(before), money(cap)));
    }
    if (after.lt(0)) lines.push(botText("Tidak cukup mengikut rekod ini. Kekurangan {0} sebelum belanja harian.", money(after.abs())));
    else lines.push(botText("Tinggal {0} · sehingga {1} sehari.", money(after), money(cap)));
    const reserve = reservedSavings(memory);
    if (reserve.total.gt(0)) {
      const remaining = after.minus(reserve.total);
      const reserved = Decimal.max(remaining, 0).div(days).toDecimalPlaces(2, Decimal.ROUND_FLOOR);
      lines.push(botText("Jika masih perlu asingkan {0} untuk {1}, had jadi {2} sehari.", money(reserve.total), reserve.names, money(reserved)));
      if (remaining.lt(0)) lines.push(botText("Kurang {0} untuk kekalkan rancangan ini.", money(remaining.abs())));
    }
    if (!sum("INCOME").gt(0)) lines.push(botText("Tiada pendapatan direkod dalam tempoh ini. Semak rekod gaji dahulu."));
    lines.push(botText("Anggaran berdasarkan rekod DuitFlow sahaja. Baki awal, pendapatan akan datang dan belanja yang belum direkod tidak termasuk."));
    const headline = memory.style === "santai" ? botText("Jom kira ruang belanja.") : botText("Unjuran perbelanjaan");
    return [headline, ...lines].join("\n");
  }, { isolationLevel: "RepeatableRead" });
}
