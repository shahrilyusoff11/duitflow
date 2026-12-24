import { botText } from "@/lib/i18n/bot";
import { pendingProposalSchema, type Proposal } from "./schemas";
import { matchCategory } from "./categories";
import { recordReference } from "./finance-tools";
import { resolveTransactionDate, type TelegramCategory } from "./parser";
import { parseChatAmount, replyAmount, sensitiveInput } from "./text";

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
  const body = text.trim().replace(/[.!]+$/, "").replace(/^(?:eh|oops|sorry|maaf)[, ]+/i, "");
  const replacement = /^(?:bukan|not)\s+(.+?)(?:,\s+(?:(?:tapi|but|sepatutnya|actually)\s+)?|\s+(?:tapi|but|sepatutnya|actually)\s+)(.+)$/i.exec(body);
  const adjust = /^(?:tukar|ubah|betulkan|change|make)(?: (?:amaun|harga|amount|it|tu|itu))? (?:ke|kepada|jadi|to) (.+)$/i.exec(body);
  const numbered = payload ? /^(?:(?:tukar|ubah|edit|change) )?((?:yang|item|no\.?|the) (?:ke-?\d+|\d+|pertama|kedua|ketiga|keempat|kelima|first|second|third|fourth|fifth)(?: one)?) (?:tukar |ubah |change )?(?:(?:ke|kepada|jadi|to|should be) )?(.+)$/i.exec(body) : null;
  const remove = /^(?:buang|remove|padam) item (\d{1,2})$/i.exec(body);
  const correction = /^(?:silap|salah|tersilap|sepatutnya|sebenarnya|actually|maksud (?:aku|saya)|i meant|betulkan draf|it should be|should be|correction)(?:[, ]+(?:sepatutnya|jadi|actually))?[, ]+(.+)$/i.exec(body);
  const edit = /^edit(?: (?:draf|draft))?(?: (.*))?$/i.exec(body);
  const amountOnly = /^rm\s*[\d.,]+k?(?: sebenarnya)?$/i.test(body);
  const savedTarget = /^(?:(?:amaun|amount|kategori|category|date|tarikh|nama|description|keterangan)\s+(?:of\s+)?)?(?:transaksi|transaction|catatan|bill|bil|budget|bajet)\b/i;
  if (!replacement && !adjust && !numbered && !remove && !correction && !amountOnly && (!edit || savedTarget.test(edit[1] ?? "") || /\b(?:kepada|jadi|to)\b/i.test(edit[1] ?? ""))) return null;
  const parsed = pendingProposalSchema.safeParse(payload);
  if (!parsed.success) return amountOnly && !payload ? null : { error: botText("Tiada draf aktif. Untuk ubah rekod disimpan, taip /report kemudian ‘Tukar transaksi 1 kepada RM25’.") };
  const draft = parsed.data;
  const hint = editHint(draft);
  if (!hint) return { error: botText("Cadangan ini tidak boleh disunting di sini. Gunakan /cancel dan hantar semula.") };
  const input = (replacement?.[2] ?? adjust?.[1] ?? numbered?.[2] ?? correction?.[1] ?? edit?.[1] ?? body)
    .replace(/^(?:it was|it['’]s|harga(?:nya)?|amaun(?:nya)?|amount|should be|sepatutnya)\s+/i, "")
    .replace(/\s+(?:sebenarnya|actually|je|only)$/i, "").trim();
  if (/[?？]/.test(body) || ((replacement || numbered) && !("transactions" in draft))) return { error: hint };
  if ("transactions" in draft) {
    const target = !parseChatAmount(input) ? /^(?:(?:item|yang|no\.?)\s+)?(\d{1,2})\s+(?:(?:ke|kepada|jadi|to)\s+)?(.+)$/i.exec(input) : null;
    const position = numbered && recordReference(numbered[1].replace(/^item /i, ""))?.index;
    if (numbered && (position == null || target)) return { error: hint };
    const number = position != null ? String(position + 1) : remove?.[1] ?? target?.[1];
    if (!number && draft.transactions.length !== 1) return { error: botText("Item mana yang nak diubah? Contoh ‘Edit 2 RM25’.") };
    const index = number ? Number(number) - 1 : 0;
    if (!draft.transactions[index]) return { error: botText("Nombor item tiada dalam draf. ") + hint };
    if (replacement && (replyAmount(replacement[1]) !== draft.transactions[index].amount || !parseChatAmount(input)))
      return { error: botText("Amaun asal tidak sepadan atau amaun baharu tidak jelas. Semak draf dan balas “Edit RM15”.") };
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
