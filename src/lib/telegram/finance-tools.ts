import { describeMemory, memoryNotice } from "./planning";
import { matchCategory } from "@/lib/ai/interpret";
import { shiftMonth, todayInMalaysia } from "@/lib/finance/dates";
import { formatMyr } from "@/lib/finance/money";
import { monthSchema } from "@/lib/finance/validation";
import { resolveTransactionDate, type TelegramCategory } from "./parser";
import type { FinanceMutation, NotificationSettings, TransactionChoice } from "./schemas";
import { parseChatAmount, sensitiveInput } from "./text";

const ordinals = ["pertama", "kedua", "ketiga", "keempat", "kelima", "keenam", "ketujuh", "kelapan", "kesembilan", "kesepuluh"];
const englishOrdinals = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];
export const weekdayNames = ["Isnin", "Selasa", "Rabu", "Khamis", "Jumaat", "Sabtu", "Ahad"];
export function recordReference(text: string) {
  const english = /^(?:the )?(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|this|that|it)(?: (one|transaction|bill))?[.!?]*$/i.exec(text.trim());
  if (english) {
    const index = englishOrdinals.indexOf(english[1].toLowerCase());
    const target = english[2]?.toLowerCase();
    return { kind: target === "bill" ? "bill" as const : target === "transaction" ? "transaction" as const : null, index: index < 0 ? null : index };
  }
  const match = /^(?:(bil|bill|transaction|transaksi|catatan)\s+)?(?:yang\s+)?(?:no(?:mbor)?\.?\s*)?(ke[- ]?\d{1,2}|\d{1,2}|pertama|kedua|ketiga|keempat|kelima|keenam|ketujuh|kelapan|kesembilan|kesepuluh|tadi|tu|itu|ini|ni|tersebut)[.!?]*$/i.exec(text.trim());
  if (!match) return null;
  const value = match[2].toLowerCase();
  const ordinal = ordinals.indexOf(value);
  const index = /\d/.test(value) ? Number(value.replace(/^ke[- ]?/, "")) - 1 : ordinal >= 0 ? ordinal : null;
  const kind = match[1] ? /^bill?$/i.test(match[1]) ? "bill" as const : "transaction" as const : null;
  return { kind, index };
}

export function parseLedgerChange(text: string, categories: TelegramCategory[], now: Date) {
  const edit = /^(tukar|ubah|edit|change|update|rename|namakan semula)\s+(?:(amaun|amount|kategori|category|date|tarikh|nama|description|keterangan)\s+(?:of\s+)?)?(.+?)\s+(?:kepada|jadi|ke|to)\s+(.+)$/i.exec(text);
  const undo = /^(?:undo|batalkan catatan|padam|hapus|delete|remove)\s+(.+)$/i.exec(text);
  if (!edit && !undo) return null;
  const rawTarget = (edit?.[3] ?? undo![1]).trim().replace(/[.!?]+$/, "");
  const error = { error: "Cuba ‘Tukar tol tadi kepada RM10’, ‘Ubah tarikh transaksi 1 ke semalam’ atau ‘Padam transaksi terakhir’." };
  if (/^(?:category|kategori|bill|bil|bajet|budget)(?:\s|$)/i.test(rawTarget)) return error;
  if (!rawTarget || rawTarget.length > 100 || sensitiveInput.test(rawTarget) || /[?？\n]|\b(?:semua|all|everything)\b/i.test(text)) return error;
  const reference = recordReference(rawTarget);
  const last = /^(?:catatan |transaksi |transaction )?(?:terakhir|last|latest)(?: transaction)?$/i.test(rawTarget);
  const today = !reference && /\s+tadi$/i.test(rawTarget);
  const name = rawTarget.replace(/^(?:catatan|transaksi|transaction)\s+/i, "").replace(/\s+tadi$/i, "");
  let change: TransactionChoice = { mode: "undo" };
  if (edit) {
    const field = edit[2] ?? edit[1];
    const value = edit[4].trim();
    if (/^(?:tarikh|date)$/i.test(field)) {
      try { change = { mode: "date", occurredOn: resolveTransactionDate(value, now) }; }
      catch { return { error: "Tarikh tidak sah. Cuba ‘Ubah tarikh transaksi 1 ke 2026-11-05’." }; }
    } else if (/^(?:kategori|category)$/i.test(field)) {
      const matches = (["EXPENSE", "INCOME"] as const).map((type) => matchCategory(value, categories, type)).filter((item) => item !== undefined);
      if (matches.length !== 1) return { error: "Pilih nama kategori yang jelas daripada /kategori." };
      change = { mode: "category", categoryId: matches[0].id, categoryName: matches[0].name };
    } else if (/^(?:nama|description|keterangan|rename|namakan semula)$/i.test(field)) {
      if (!value || value.length > 500 || sensitiveInput.test(value)) return error;
      change = { mode: "rename", description: value };
    } else {
      const amount = parseChatAmount(value);
      if (!amount) return error;
      change = { mode: "edit", amount };
    }
  }
  return { reference, last, today, name, change };
}

export function parseBudgetChange(text: string, categories: TelegramCategory[], now: Date) {
  const remove = /^(?:padam|hapus|delete|remove)\s+(?:bajet|budget)\s+(.+?)(?:\s+(bulan (?:depan|ini|ni|lepas)|(?:next|this|last) month|\d{4}-\d{2}))?$/i.exec(text);
  const match = remove ?? /^(?:(?:tetapkan|set|ubah|tukar|tambah|change|update)\s+)?(?:bajet|budget)\s+(.+?)\s+(?:(bulan (?:depan|ini|ni|lepas)|(?:next|this|last) month|\d{4}-\d{2})\s+)?(?:(?:kepada|jadi|to)\s+)?((?:rm\s*[+-]?\s*\d|\d).*)$/i.exec(text);
  if (!match || /[?？]/.test(text)) return null;
  const period = match[2]?.toLowerCase();
  const current = todayInMalaysia(now).slice(0, 7);
  const month = !period || /ini|\bni$|this month/.test(period) ? current
    : /depan|next/.test(period) ? shiftMonth(current, 1) : /lepas|last/.test(period) ? shiftMonth(current, -1) : period;
  const category = matchCategory(match[1], categories, "EXPENSE");
  const amount = remove ? null : parseChatAmount(match[3]);
  if (!category || amount === undefined || !monthSchema.safeParse(month).success) {
    return { error: "Pilih nama kategori belanja daripada /kategori dan semak bulan. Cuba ‘Bajet makan bulan depan RM400’ atau ‘Padam bajet makan bulan ini’." };
  }
  return { category, amount, month };
}

export function categoryList(categories: TelegramCategory[]) {
  return (["EXPENSE", "INCOME"] as const).map((type) => {
    const names = categories.filter((row) => row.transactionType === type).map((row) => row.name);
    return (type === "EXPENSE" ? "Perbelanjaan" : "Pendapatan") + "\n" + (names.slice(0, 40).join(" · ") || "Tiada") + (names.length > 40 ? " …" : "");
  }).join("\n\n") + "\n\nContoh: Tambah kategori belanja Sukan";
}

export function parseManagement(text: string, categories: TelegramCategory[]) {
  if (/[?？\n]/.test(text)) return null;
  const bill = /^(padam|delete|remove|jeda|pause|aktifkan|sambung|resume|ubah|tukar|change|update|edit)\s+(?:amaun |amount )?(bil|bill)\s+(.+)$/i.exec(text);
  if (bill) {
    const [, verb, , target] = bill;
    const edit = /^(.+?)\s+(?:kepada|jadi|ke|to)\s+(.+)$/i.exec(target);
    const name = edit?.[1] ?? target;
    const amount = edit && parseChatAmount(edit[2]);
    const mode = /^(padam|delete|remove)$/i.test(verb) ? "delete" : /^(jeda|pause)$/i.test(verb) ? "pause"
      : /^(aktifkan|sambung|resume)$/i.test(verb) ? "resume" : "amount";
    if ((mode === "amount" ? !amount : edit) || name.length > 80 || /^(?:semua|all)$/i.test(name)) {
      return { error: "Cuba ‘Ubah bil internet kepada RM90’ atau ‘Jeda bil internet’." };
    }
    const change: Extract<FinanceMutation, { operation: "manage_bill" }>["change"] = mode === "amount" ? { mode, amount: amount! } : { mode };
    return { bill: { name, change } };
  }

  const category = /^(tambah|cipta|create|add|padam|delete|hapus|remove|rename|ubah nama|tukar nama)\s+(?:kategori|category)\s+(?:(belanja|perbelanjaan|pendapatan|expense|income)\s+)?(.+)$/i.exec(text);
  if (!category) return null;
  const [, verb, direction, target] = category;
  const rename = /^(?:rename|ubah nama|tukar nama)$/i.test(verb);
  const pair = rename && /^(.+?)\s+(?:kepada|ke|to)\s+(.+)$/i.exec(target);
  const name = pair ? pair[1] : target;
  const type = direction ? /^(?:pendapatan|income)$/i.test(direction) ? "INCOME" as const : "EXPENSE" as const : undefined;
  const error = { error: "Nyatakan jenis dan nama kategori. Contoh ‘Tambah kategori belanja Sukan’ atau ‘Tukar nama kategori Sukan kepada Gim’. Taip /kategori untuk semak." };
  if ((rename && !pair) || sensitiveInput.test(target) || name.length > 80 || (pair && pair[2].length > 80)) return error;
  const matches = categories.filter((item) => (!type || item.transactionType === type) && item.name.toLowerCase() === name.toLowerCase());
  if (/^(?:tambah|cipta|create|add)$/i.test(verb)) {
    if (!type || matches.length) return error;
    return { proposal: { operation: "create_category", category: { name, transactionType: type } } satisfies FinanceMutation };
  }
  if (matches.length !== 1) return error;
  const { id, transactionType, name: original } = matches[0];
  if (pair && categories.some((item) => item.transactionType === transactionType && item.name.toLowerCase() === pair[2].toLowerCase())) return error;
  return { proposal: { operation: "manage_category", id, category: { transactionType, name: original },
    change: pair ? { mode: "rename", name: pair[2] } : { mode: "delete" } } satisfies FinanceMutation };
}

export const notificationHelp = "Tetapan Telegram\n• /peringatan bil 3 — ingatkan sehingga 3 hari sebelum matang (0–30)\n• /peringatan bajet 80 — ingatkan apabila belanja capai 80% had (1–100)\n• /peringatan bil off · /peringatan bajet off · /peringatan off\n• /mingguan Isnin — ringkasan pada hari pilihan, sekitar 9–10 pagi waktu Malaysia\n• /mingguan off — hentikan ringkasan\n• /amaran on atau /amaran off — kenaikan belanja ≥50% dan ≥RM50 berbanding hari yang sama bulan lepas, maksimum sekali sebulan";

export function describeNotifications(settings: NotificationSettings) {
  return [
    `Bil: ${settings.billReminderDays === null ? "mati" : settings.billReminderDays === 0 ? "hari matang" : `${settings.billReminderDays} hari sebelum matang`}`,
    `Bajet: ${settings.budgetReminderPercent === null ? "mati" : `${settings.budgetReminderPercent}% daripada had`}`,
    `Amaran belanja: ${settings.spendingAlerts ? "hidup (sekali sebulan jika naik sekurang-kurangnya 50% dan RM50)" : "mati"}`,
    `Ringkasan: ${settings.weeklyDigestDay === null ? "mati" : weekdayNames[settings.weeklyDigestDay - 1]}`,
  ].join("\n");
}

export function notificationChange(command: string, input: string) {
  const value = input.trim().toLowerCase();
  if (command === "amaran") return value === "on" || value === "off" ? { spendingAlerts: value === "on" } : undefined;
  if (command === "mingguan") {
    const day = weekdayNames.findIndex((name) => name.toLowerCase() === value) + 1;
    if (value === "off" || day) return { weeklyDigestDay: day || null };
  } else {
    if (value === "off") return { billReminderDays: null, budgetReminderPercent: null };
    const match = /^(bil|bajet)\s+(off|\d{1,3})$/.exec(value);
    if (match) {
      const amount = match[2] === "off" ? null : Number(match[2]);
      if (match[1] === "bil" && (amount === null || amount <= 30)) return { billReminderDays: amount };
      if (match[1] === "bajet" && (amount === null || (amount >= 1 && amount <= 100))) return { budgetReminderPercent: amount };
    }
  }
  return null;
}

export function describeFinanceMutation(proposal: FinanceMutation) {
  if (proposal.operation === "planning_memory") {
    if (proposal.field === "all") return "Padam semua memori perancangan, semua tabung dan sejarah sembang sementara? Rekod transaksi, bil dan bajet kekal.";
    if (proposal.field === "extendedChat") return proposal.next.extendedChat
      ? "Benarkan sehingga 8 pasang soalan dan jawapan umum (24 jam) disimpan secara tersulit dan dihantar kepada DeepSeek apabila Sembang bebas aktif? /konteks 4 untuk kembali."
      : "Kembali kepada 4 pasang soalan dan jawapan umum dan kosongkan sejarah sembang sementara?";
    if (proposal.field === "funds") {
      const fund = proposal.fundChange;
      const title = fund?.remove ? `Padam tabung “${fund.name}” bersama jumlah terkumpul dan kadar bulanannya?`
        : `Kemas kini tabung ${fund?.name ?? "simpanan"}`;
      return [title, "Memori selepas pengesahan", describeMemory(proposal.next), "Hanya catatan perancangan. Tiada wang dipindahkan.", memoryNotice].join("\n");
    }
    const labels = { payday: "hari gaji", goal: "sasaran", saved: "jumlah terkumpul", monthly: "simpanan bulanan", priority: "keutamaan", style: "gaya bahasa" };
    const remove = !(proposal.field in proposal.next);
    const notice = proposal.field === "style" && !remove ? "\nDalam Sembang bebas, hanya pilihan gaya ini turut dihantar kepada DeepSeek." : "";
    return `${remove ? "Padam" : "Tetapkan"} ${labels[proposal.field]}\nMemori selepas pengesahan\n${describeMemory(proposal.next)}\n${memoryNotice}${notice}`;
  }
  if (proposal.operation === "manage_category" || proposal.operation === "create_category") {
    const label = `kategori ${proposal.category.transactionType === "INCOME" ? "pendapatan" : "belanja"} “${proposal.category.name}”`;
    if (proposal.operation === "create_category") return `Tambah ${label}`;
    return proposal.change.mode === "rename" ? `Tukar nama ${label} → “${proposal.change.name}”\nNama baharu akan dipaparkan pada semua rekod berkaitan.`
      : `Padam ${label}\nHanya kategori yang tidak digunakan boleh dipadam.`;
  }
  if (proposal.operation === "manage_bill") {
    const { change, amount, name, nextDueOn } = proposal;
    const label = `bil ${name} · ${nextDueOn} · ${formatMyr(amount)}`;
    const action = change.mode === "amount" ? `Ubah amaun ${label} → ${formatMyr(change.amount)}`
      : `${change.mode === "pause" ? "Jeda" : change.mode === "resume" ? "Aktifkan" : "Padam jadual"} ${label}`;
    return `${action}\nTransaksi lama kekal. Perubahan jadual menutup pilihan undo bagi bayaran lama.`;
  }
  if (proposal.operation === "delete_budget") return `Padam bajet ${proposal.categoryName} · ${proposal.period} · ${formatMyr(proposal.amount)}\nTransaksi kekal.`;
  if (proposal.operation === "set_budget") {
    const before = proposal.previous ? formatMyr(proposal.previous.amount) : "belum ditetapkan";
    return `Bajet ${proposal.categoryName} · ${proposal.period}\nHad lama: ${before}\nHad baharu: ${formatMyr(proposal.amount)}`;
  }
  if (proposal.operation === "set_notifications") {
    return `Tetapan lama\n${describeNotifications(proposal.previous)}\n\nTetapan baharu\n${describeNotifications(proposal.next)}`;
  }
  const { record, change, restore } = proposal;
  const details = `${record.description} · ${record.categoryName} · ${record.occurredOn} · ${record.type === "EXPENSE" ? "belanja" : "pendapatan"}`;
  if (change.mode === "undo") return `Padam transaksi\n${details} · ${formatMyr(record.amount)}${restore ? `\nBil ${restore.name} akan dibuka semula untuk tarikh ${restore.dueOn}.` : ""}`;
  if (change.mode === "edit") return `Ubah amaun transaksi\n${details}\n${formatMyr(record.amount)} → ${formatMyr(change.amount)}`;
  const field = change.mode === "date" ? `Tarikh: ${record.occurredOn} → ${change.occurredOn}`
    : change.mode === "category" ? `Kategori: ${record.categoryName} → ${change.categoryName}`
    : `Keterangan: ${record.description} → ${change.description}`;
  return `Ubah transaksi\n${details} · ${formatMyr(record.amount)}\n${field}`;
}
