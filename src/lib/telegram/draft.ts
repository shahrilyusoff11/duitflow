import { botText } from "@/lib/i18n/bot";
import { pendingProposalSchema, type Proposal } from "./schemas";
import { matchCategory } from "@/lib/ai/interpret";
import { resolveTransactionDate, type TelegramCategory } from "./parser";
import { parseChatAmount, sensitiveInput } from "./text";

export const editHelp = () => botText("Balas ‘Eh silap, RM25 sebenarnya’, ‘Edit tarikh semalam’, ‘Edit kategori Pengangkutan’ atau ‘Edit nama Tambang’. Untuk senarai, sebut nombor seperti ‘Edit 2 RM25’ atau ‘Buang item 2’.");
const amountHelp = () => botText("Balas ‘Edit RM25’ untuk menukar amaun cadangan.");
type Payload = ReturnType<typeof pendingProposalSchema.parse>;

export function editHint(payload: Payload) {
  if ("transactions" in payload) return editHelp();
  if (payload.operation === "set_budget" || payload.operation === "create_bill" || payload.operation === "pay_bill"
    || (payload.operation === "change_transaction" && payload.change.mode === "edit")
    || (payload.operation === "manage_bill" && payload.change.mode === "amount")) return amountHelp();
  return null;
}

function reviseItem(items: Proposal["transactions"], index: number, input: string, categories: TelegramCategory[], now: Date) {
  const row = items[index];
  const field = /^(tarikh|date|kategori|category|nama|name|description)\s+(?:(?:ke|kepada|to)\s+)?(.+)$/i.exec(input);
  if (field) {
    const value = field[2].trim();
    if (!value || sensitiveInput.test(value)) return false;
    if (/^(tarikh|date)$/i.test(field[1])) {
      try { row.occurredOn = resolveTransactionDate(value, now); } catch { return false; }
    } else if (/^(kategori|category)$/i.test(field[1])) {
      const category = matchCategory(value, categories, row.type);
      if (!category) return false;
      row.categoryId = category.id;
    } else row.description = value;
  } else {
    const amount = parseChatAmount(input);
    if (!amount) return false;
    row.amount = amount;
  }
  return true;
}

// Parse a correction against a copy of the active preview. A missing or
// ambiguous reference must never fall through to a fresh transaction.
export function reviseDraft(text: string, payload: unknown, categories: TelegramCategory[], now: Date) {
  const body = text.trim().replace(/[.!]+$/, "");
  const remove = /^(?:buang|remove|padam) item (\d{1,2})$/i.exec(body);
  const correction = /^(?:(?:eh|oops|sorry|maaf)[, ]+)?(?:silap|salah|tersilap|sepatutnya|actually|maksud (?:aku|saya)|i meant|betulkan draf)(?:[, ]+(?:sepatutnya|jadi|actually))?[, ]+(.+)$/i.exec(body);
  const edit = /^edit(?: (?:draf|draft))?(?: (.*))?$/i.exec(body);
  const amountOnly = /^rm\s*[\d.,]+k?(?: sebenarnya)?$/i.test(body);
  const savedTarget = /^(?:(?:amaun|amount|kategori|category|date|tarikh|nama|description|keterangan)\s+(?:of\s+)?)?(?:transaksi|transaction|catatan|bill|bil|budget|bajet)\b/i;
  if (!remove && !correction && !amountOnly && (!edit || savedTarget.test(edit[1] ?? "") || /\b(?:kepada|jadi|to)\b/i.test(edit[1] ?? ""))) return null;
  const parsed = pendingProposalSchema.safeParse(payload);
  if (!parsed.success) return amountOnly && !payload ? null : { error: botText("Tiada draf aktif. Untuk ubah rekod disimpan, taip /report kemudian ‘Tukar transaksi 1 kepada RM25’.") };
  const draft = parsed.data;
  const hint = editHint(draft);
  if (!hint) return { error: botText("Cadangan ini tidak boleh disunting di sini. Gunakan /cancel dan hantar semula.") };
  const input = (correction?.[1] ?? edit?.[1] ?? body).replace(/\s+(?:sebenarnya|actually)$/i, "").trim();
  if ("transactions" in draft) {
    const target = /^(?:(?:item|yang|no\.?)\s+)?(\d{1,2})\s+(?:(?:ke|kepada|jadi|to)\s+)?(.+)$/i.exec(input);
    const number = remove?.[1] ?? target?.[1];
    if (!number && draft.transactions.length !== 1) return { error: botText("Item mana yang nak diubah? Contoh ‘Edit 2 RM25’.") };
    const index = number ? Number(number) - 1 : 0;
    if (!draft.transactions[index]) return { error: botText("Nombor item tiada dalam draf. ") + hint };
    if (remove) {
      if (draft.transactions.length === 1) return { error: botText("Hanya satu item tinggal. Taip /cancel untuk batal.") };
      draft.transactions.splice(index, 1);
    } else if (!reviseItem(draft.transactions, index, target?.[2] ?? input, categories, now)) return { error: hint };
    delete draft.duplicates;
  } else {
    const amount = parseChatAmount(input);
    if (!amount) return { error: hint };
    if (draft.operation === "set_budget") draft.amount = amount;
    else if (draft.operation === "create_bill") draft.bill.amount = amount;
    else if (draft.operation === "pay_bill") draft.payment.amount = amount;
    else if (draft.operation === "manage_bill" && draft.change.mode === "amount") draft.change.amount = amount;
    else if (draft.operation === "change_transaction" && draft.change.mode === "edit") draft.change.amount = amount;
    else return { error: hint };
  }
  const result = pendingProposalSchema.safeParse(draft);
  return result.success ? { payload: result.data } : { error: hint };
}
