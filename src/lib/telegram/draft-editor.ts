import type { Snapshot } from "@/lib/finance/wallet-core";
import { formatMyr } from "@/lib/finance/money";
import { botCategory, botText } from "@/lib/i18n/bot";
import { matchCategory } from "./categories";
import { editHint, reviseDraft } from "./draft";
import { resolveMention } from "./entities";
import { resolveTransactionDate, type TelegramCategory } from "./parser";
import { pendingProposalSchema, type DraftEdit } from "./schemas";
import { questionOrRequest, replyAmount, sensitiveInput } from "./text";

type Draft = DraftEdit["draft"];
const fields = { a: "amount", t: "date", c: "category", n: "name", w: "wallet" } as const;
const button = (id: string, code: string, text: string) => ({ text, callback_data: "e" + code + ":" + id });
function rows<T>(items: T[], width: number) {
  return Array.from({ length: Math.ceil(items.length / width) }, (_, i) => items.slice(i * width, (i + 1) * width));
}

// A menu is read-only. Callback data contains only an action, position and
// the active UUID. Resolve every field and choice against that exact draft.
export function editMenu(id: string, draft: Draft, index?: number) {
  if (!("transactions" in draft)) return;
  const items = draft.transactions;
  if (items.length > 1 && index === undefined) {
    const options = items.map((row, i) => button(id, "i" + i, (i + 1) + ". " + row.description.slice(0, 25)));
    return { text: botText("Nak ubah item yang mana?"), inline_keyboard: rows(options, 3) };
  }
  const i = index ?? 0;
  const item = items[i];
  if (!item) return;
  const option = (code: keyof typeof fields, label: string) => button(id, code + i, label);
  const keyboard = [
    [option("a", botText("Amaun")), option("t", botText("Tarikh"))],
    [option("c", botText("Kategori")), option("n", botText("Nama"))],
  ];
  if (draft.wallet) keyboard.push([option("w", items.length > 1 ? botText("Dompet untuk semua item") : botText("Dompet"))]);
  return { text: botText("{0} · {1}\nApa yang nak diubah?", item.description, formatMyr(item.amount)), inline_keyboard: keyboard };
}

function choices(edit: DraftEdit, categories: TelegramCategory[], wallets: Snapshot[]) {
  if (!("transactions" in edit.draft)) return [];
  const item = edit.draft.transactions[edit.index];
  if (edit.field === "category") return categories.filter(c => c.transactionType === item.type)
    .map(c => ({ id: c.id, name: botCategory(c.name, c.id) }));
  return edit.field === "wallet" ? wallets : [];
}

export function startEdit(draft: Draft, code: string, categories: TelegramCategory[], wallets: Snapshot[]) {
  if (!editHint(draft)) return;
  const amountOnly = !("transactions" in draft);
  if (amountOnly ? code !== "e" : !/^e[atcnw]\d$/.test(code)) return;
  const field = amountOnly ? "amount" : fields[code[1] as keyof typeof fields];
  const index = amountOnly ? 0 : Number(code[2]);
  if (!amountOnly && (!draft.transactions[index] || field === "wallet" && !draft.wallet)) return;
  const edit: DraftEdit = { operation: "edit_draft", draft, field, index };
  const ids = choices(edit, categories, wallets).slice(0, 6).map(option => option.id);
  if (ids.length) edit.choices = ids;
  return edit;
}

export function editQuestion(id: string, edit: DraftEdit, categories: TelegramCategory[], wallets: Snapshot[]) {
  const item = "transactions" in edit.draft && edit.draft.transactions[edit.index];
  const questions = {
    amount: botText("Berapa amaun yang betul?"), date: botText("Bila transaksi ini berlaku?"),
    category: botText("Kategori mana? Pilih atau taip namanya."), name: botText("Nak tukar nama kepada apa?"),
    wallet: botText("Dompet mana? Pilih atau taip namanya."),
  };
  const options = choices(edit, categories, wallets);
  const buttons = (edit.choices ?? []).flatMap((key, i) => {
    const choice = options.find(option => option.id === key);
    return choice ? [button(id, "v" + i, choice.name)] : [];
  });
  const description = item ? item.description + " · " + formatMyr(item.amount) + "\n" : "";
  return { text: description + questions[edit.field],
    inline_keyboard: [...rows(buttons, 2), [button(id, "b", botText("Kembali ke draf"))]] };
}

// Only the chosen field can change. Plain replies never run through a
// model or get reinterpreted as approval, an item index or another field.
export function finishEdit(edit: DraftEdit, input: string, categories: TelegramCategory[], wallets: Snapshot[], now: Date, choice?: number) {
  const draft = pendingProposalSchema.parse(edit.draft);
  const id = choice !== undefined ? edit.choices?.[choice] : undefined;
  if (choice !== undefined && !id) return;
  if (edit.field === "amount") {
    const amount = replyAmount(input.replace(/^(?:eh[, ]+)?(?:silap|salah|edit|oops)[, ]+/i, ""));
    if (!amount) return;
    if (!("transactions" in draft)) return reviseDraft("Edit RM" + amount, draft, categories, now)?.payload;
    draft.transactions[edit.index].amount = amount;
  } else {
    if (!("transactions" in draft)) return;
    const row = draft.transactions[edit.index];
    if (edit.field === "date") {
      try { row.occurredOn = resolveTransactionDate(input.replace(/^(?:tarikh|date|pada|on) /i, ""), now); }
      catch { return; }
    } else if (edit.field === "category") {
      const category = id ? categories.find(c => c.id === id && c.transactionType === row.type)
        : matchCategory(input.replace(/^(?:kategori|category) /i, ""), categories, row.type);
      if (!category) return;
      row.categoryId = category.id;
    } else if (edit.field === "wallet") {
      const mention = resolveMention(input, wallets, now);
      const wallet = id ? wallets.find(w => w.id === id) : !mention.body && !mention.tag && !mention.error && mention.account;
      if (!wallet) return;
      draft.wallet = wallet;
    } else {
      if (sensitiveInput.test(input) || questionOrRequest.test(input) || /^(?:ya|ok|okay|yes|sahkan|confirm|skip|no|tak)$/i.test(input)) return;
      row.description = input;
    }
  }
  delete draft.duplicates;
  return pendingProposalSchema.safeParse(draft).data;
}
