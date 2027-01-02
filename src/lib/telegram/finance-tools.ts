import { botText, botCategory, botLanguage } from "@/lib/i18n/bot";
import { describeMemory, memoryNotice } from "./planning";
import { matchCategory } from "./categories";
import { shiftMonth, todayInMalaysia } from "@/lib/finance/dates";
import { projectedBalance } from "@/lib/finance/wallet-core";
import { Decimal, formatMyr } from "@/lib/finance/money";
import { monthSchema } from "@/lib/finance/validation";
import { resolveTransactionDate, type TelegramCategory } from "./parser";
import type { FinanceMutation, NotificationSettings, TransactionChoice } from "./schemas";
import { findChatAmounts, parseChatAmount, sensitiveInput } from "./text";

const ordinals = ["pertama", "kedua", "ketiga", "keempat", "kelima", "keenam", "ketujuh", "kelapan", "kesembilan", "kesepuluh"];
const englishOrdinals = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];
const englishDays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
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
  const error = { error: botText("Cuba ‘Tukar tol tadi kepada RM10’, ‘Ubah tarikh transaksi 1 ke semalam’ atau ‘Padam transaksi terakhir’.") };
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
      catch { return { error: botText("Tarikh tidak sah. Cuba ‘Ubah tarikh transaksi 1 ke 2026-11-05’.") }; }
    } else if (/^(?:kategori|category)$/i.test(field)) {
      const matches = (["EXPENSE", "INCOME"] as const).map((type) => matchCategory(value, categories, type)).filter((item) => item !== undefined);
      if (matches.length !== 1) return { error: botText("Pilih nama kategori yang jelas daripada /kategori.") };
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
  if (/[?？\n]/.test(text)) return null;
  const remove = /^(?:padam|hapus|delete|remove)\s+(?:bajet|budget)\s+(.+)$/i.exec(text);
  const instruction = text.replace(/^(?:tetapkan|set|ubah|tukar|tambah|change|update)\s+(?:my )?/i, "");
  const prefix = /^(?:bajet|budget)\s+(.+)$/i.exec(instruction);
  const suffix = /^(.+?)\s+(?:bajet|budget)\s+(.+)$/i.exec(instruction);
  if (!remove && !prefix && !suffix) return null;
  let details = remove?.[1] ?? prefix?.[1] ?? (suffix![1] + " " + suffix![2]);
  const dates = [...details.matchAll(/\b(?:bulan (?:depan|ini|ni|lepas)|(?:next|this|last) month|\d{4}-\d{2})\b/gi)];
  const period = dates[0]?.[0].toLowerCase();
  if (period) details = details.replace(dates[0][0], " ").trim();
  const numbers = findChatAmounts(details);
  if (!remove && !numbers.length) return null;
  const current = todayInMalaysia(now).slice(0, 7);
  const month = !period || /ini|\bni$|this month/.test(period) ? current
    : /depan|next/.test(period) ? shiftMonth(current, 1) : /lepas|last/.test(period) ? shiftMonth(current, -1) : period;
  const literal = numbers[0];
  const amount = remove ? null : parseChatAmount(literal[0]);
  const name = (remove ? details : details.replace(literal[0], " ")).trim()
    .replace(/^(?:untuk|for|kategori|category)\s+/i, "").replace(/\s+(?:kepada|jadi|ke|to|of|at|sebanyak|for)$/i, "").trim();
  const category = matchCategory(name, categories, "EXPENSE");
  if (!category || dates.length > 1 || (!remove && numbers.length !== 1) || amount === undefined || !monthSchema.safeParse(month).success) {
    return { error: botText("Pilih nama kategori belanja daripada /kategori dan semak bulan. Cuba ‘Bajet makan bulan depan RM400’ atau ‘Padam bajet makan bulan ini’.") };
  }
  return { category, amount, month };
}

export function categoryList(categories: TelegramCategory[]) {
  return (["EXPENSE", "INCOME"] as const).map((type) => {
    const names = categories.filter((row) => row.transactionType === type).map((row) => botCategory(row.name, row.id));
    return (type === "EXPENSE" ? botText("Perbelanjaan") : botText("Pendapatan")) + "\n" + (names.slice(0, 40).join(" · ") || botText("Tiada")) + (names.length > 40 ? " …" : "");
  }).join("\n\n") + botText("\n\nContoh: Tambah kategori belanja Sukan");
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
      return { error: botText("Cuba ‘Ubah bil internet kepada RM90’ atau ‘Jeda bil internet’.") };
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
  const error = { error: botText("Nyatakan jenis dan nama kategori. Contoh ‘Tambah kategori belanja Sukan’ atau ‘Tukar nama kategori Sukan kepada Gim’. Taip /kategori untuk semak.") };
  if ((rename && !pair) || sensitiveInput.test(target) || name.length > 80 || (pair && pair[2].length > 80)) return error;
  const matches = categories.filter((item) => (!type || item.transactionType === type) && [item.name, botCategory(item.name, item.id)].some((label) => label.toLowerCase() === name.toLowerCase()));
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

export const notificationHelp = () => botText("Tetapan Telegram\n• /peringatan bil 3 — ingatkan sehingga 3 hari sebelum matang (0–30)\n• /peringatan bajet 80 — ingatkan apabila belanja capai 80% had (1–100)\n• /peringatan bil off · /peringatan bajet off · /peringatan off\n• /mingguan Isnin — ringkasan pada hari pilihan, sekitar 9–10 pagi waktu Malaysia\n• /mingguan off — hentikan ringkasan\n• /amaran on atau /amaran off — kenaikan belanja ≥50% dan ≥RM50 berbanding hari yang sama bulan lepas, maksimum sekali sebulan");

export function describeNotifications(settings: NotificationSettings) {
  return [
    botText("Bil: {0}", settings.billReminderDays === null ? botText("mati") : settings.billReminderDays === 0 ? botText("hari matang") : botText("{0} hari sebelum matang", settings.billReminderDays)),
    botText("Bajet: {0}", settings.budgetReminderPercent === null ? botText("mati") : botText("{0}% daripada had", settings.budgetReminderPercent)),
    ...(settings.budgetReminderPercent === null ? [] : [botText("Ambang khusus dalam Bajet Bulanan diutamakan.")]),
    botText("Amaran belanja: {0}", settings.spendingAlerts ? botText("hidup (sekali sebulan jika naik sekurang-kurangnya 50% dan RM50)") : botText("mati")),
    botText("Ringkasan: {0}", settings.weeklyDigestDay === null ? botText("mati") : (botLanguage() === "en" ? englishDays : weekdayNames)[settings.weeklyDigestDay - 1]),
  ].join("\n");
}

export function notificationChange(command: string, input: string) {
  const value = input.trim().toLowerCase().replace(/^bill\s/, "bil ").replace(/^budget\s/, "bajet ");
  if (command === "amaran") return value === "on" || value === "off" ? { spendingAlerts: value === "on" } : undefined;
  if (command === "mingguan") {
    const day = weekdayNames.findIndex((name, index) => name.toLowerCase() === value || englishDays[index].toLowerCase() === value) + 1;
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
  if (proposal.operation === "wallet_movement") {
    const target = proposal.destination;
    return [botText(target ? "Rekod pindahan · {0}" : "Pelarasan baki · {0}", formatMyr(proposal.amount)),
      proposal.account.name + " · " + formatMyr(proposal.account.balance) + " → " + formatMyr(projectedBalance(proposal)),
      ...(target ? [target.name + " · " + formatMyr(target.balance) + " → " + formatMyr(new Decimal(target.balance).plus(proposal.amount).toFixed(2))] : []),
      botText("Rekod sahaja. Tiada wang sebenar dipindahkan.")].join("\n");
  }
  if (proposal.operation === "open_debt") {
    const d = proposal.debt;
    return [botText("Hutang & piutang"), botText(d.receivable ? "Saya terima" : "Saya bayar"), d.person, formatMyr(d.amount), d.openedOn].join(" · ");
  }
  if (proposal.operation === "repay_debt") {
    return [botText(proposal.receivable ? "Saya terima" : "Saya bayar"), proposal.person,
      formatMyr(proposal.amount), proposal.paidOn, botText("Baki selepas bayaran {0}", formatMyr(new Decimal(proposal.remaining).minus(proposal.amount).toFixed(2)))].join(" · ");
  }
  if (proposal.operation === "planning_memory") {
    if (proposal.field === "language") return proposal.next.language === "en"
      ? "Switch this Telegram chat to English? Use /bahasa ms to switch back. Unlinking or clearing all planning memory resets the language."
      : "Tukar bahasa chat Telegram ini kepada Bahasa Melayu? Taip /language en untuk English. Pilihan bahasa ditetapkan semula apabila sambungan diputuskan atau semua memori perancangan dipadam.";
    if (proposal.field === "all") return botText("Padam semua memori perancangan, semua tabung dan sejarah sembang sementara? Rekod transaksi, bil dan bajet kekal.");
    if (proposal.field === "extendedChat") return proposal.next.extendedChat
      ? botText("Benarkan sehingga 8 pasang soalan dan jawapan umum (24 jam) disimpan secara tersulit dan dihantar kepada DeepSeek apabila Sembang bebas aktif? /konteks 4 untuk kembali.")
      : botText("Kembali kepada 4 pasang soalan dan jawapan umum dan kosongkan sejarah sembang sementara?");
    if (proposal.field === "funds") {
      const fund = proposal.fundChange;
      const title = fund?.remove ? botText("Padam tabung “{0}” bersama jumlah terkumpul dan kadar bulanannya?", fund.name)
        : botText("Kemas kini tabung {0}", fund?.name ?? botText("simpanan"));
      return [title, botText("Memori selepas pengesahan"), describeMemory(proposal.next), botText("Hanya catatan perancangan. Tiada wang dipindahkan."), memoryNotice()].join("\n");
    }
    const labels = { payday: botText("hari gaji"), goal: botText("sasaran"), saved: botText("jumlah terkumpul"), monthly: botText("simpanan bulanan"), priority: botText("keutamaan"), style: botText("gaya bahasa") };
    const remove = !(proposal.field in proposal.next);
    const notice = proposal.field === "style" && !remove ? botText("\nDalam Sembang bebas, hanya pilihan gaya ini turut dihantar kepada DeepSeek.") : "";
    return botText("{0} {1}\nMemori selepas pengesahan\n{2}\n{3}{4}", remove ? botText("Padam") : botText("Tetapkan"), labels[proposal.field], describeMemory(proposal.next), memoryNotice(), notice);
  }
  if (proposal.operation === "manage_category" || proposal.operation === "create_category") {
    const label = botText("kategori {0} “{1}”", proposal.category.transactionType === "INCOME" ? botText("pendapatan") : botText("belanja"), proposal.category.name);
    if (proposal.operation === "create_category") return botText("Tambah {0}", label);
    return proposal.change.mode === "rename" ? botText("Tukar nama {0} → “{1}”\nNama baharu akan dipaparkan pada semua rekod berkaitan.", label, proposal.change.name)
      : botText("Padam {0}\nHanya kategori yang tidak digunakan boleh dipadam.", label);
  }
  if (proposal.operation === "manage_bill") {
    const { change, amount, name, nextDueOn } = proposal;
    const label = botText("bil {0} · {1} · {2}", name, nextDueOn, formatMyr(amount));
    const action = change.mode === "amount" ? botText("Ubah amaun {0} → {1}", label, formatMyr(change.amount))
      : `${change.mode === "pause" ? botText("Jeda") : change.mode === "resume" ? botText("Aktifkan") : botText("Padam jadual")} ${label}`;
    return botText("{0}\nTransaksi lama kekal. Perubahan jadual menutup pilihan undo bagi bayaran lama.", action);
  }
  if (proposal.operation === "delete_budget") return botText("Padam bajet {0} · {1} · {2}\nTransaksi kekal.", botCategory(proposal.categoryName, proposal.categoryId), proposal.period, formatMyr(proposal.amount));
  if (proposal.operation === "set_budget") {
    const previous = proposal.linked ?? proposal.previous;
    const before = previous ? formatMyr(previous.amount) : botText("belum ditetapkan");
    const summary = botText("Bajet {0} · {1}\nHad lama: {2}\nHad baharu: {3}", botCategory(proposal.categoryName, proposal.categoryId), proposal.period, before, formatMyr(proposal.amount));
    return proposal.linked ? summary + "\n" + botText("Had tersendiri · Amaran pada {0}%. Peruntukan bulanan kekal.", proposal.linked.warningAt) : summary;
  }
  if (proposal.operation === "set_notifications") {
    return botText("Tetapan lama\n{0}\n\nTetapan baharu\n{1}", describeNotifications(proposal.previous), describeNotifications(proposal.next));
  }
  const { record, change, restore } = proposal;
  const details = `${record.description} · ${botCategory(record.categoryName, record.categoryId)} · ${record.occurredOn} · ${record.type === "EXPENSE" ? botText("belanja") : botText("pendapatan")}`;
  if (change.mode === "undo") return botText("Padam transaksi\n{0} · {1}{2}", details, formatMyr(record.amount), restore ? botText("\nBil {0} akan dibuka semula untuk tarikh {1}.", restore.name, restore.dueOn) : "");
  if (change.mode === "edit") return botText("Ubah amaun transaksi\n{0}\n{1} → {2}", details, formatMyr(record.amount), formatMyr(change.amount));
  const field = change.mode === "date" ? botText("Tarikh: {0} → {1}", record.occurredOn, change.occurredOn)
    : change.mode === "category" ? botText("Kategori: {0} → {1}", botCategory(record.categoryName, record.categoryId), botCategory(change.categoryName, change.categoryId))
    : botText("Keterangan: {0} → {1}", record.description, change.description);
  return botText("Ubah transaksi\n{0} · {1}\n{2}", details, formatMyr(record.amount), field);
}
