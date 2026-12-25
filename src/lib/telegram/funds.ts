import { botText } from "@/lib/i18n/bot";
import { Decimal, formatMyr } from "@/lib/finance/money";
import { planningSchema, type Fund, type PlanningMemory } from "./schemas";
import { parseChatAmount, sensitiveInput } from "./text";

export type FundRequest = {
  kind: "fund";
  name: string;
  action: "show" | "remove" | "add" | "saved" | "monthly" | "create" | "target";
  amount?: string;
  monthly?: string;
};

export function fundRequest(text: string): FundRequest | undefined {
  const phrase = text.replace(/^(?:aku|saya) /i, "")
    .replace(/^delete fund /i, "padam tabung ")
    .replace(/^(?:show |check )?fund /i, "tabung ")
    .replace(/^when can i reach my (.+) goal$/i, "semak tabung $1")
    .replace(/^add (.+) to fund /i, "tambah $1 ke tabung ")
    .replace(/^saved (.+) for /i, "dah simpan $1 untuk ")
    .replace(/^save (.+) monthly for /i, "simpan $1 sebulan untuk ");
  const read = /^(?:bila .+? (?:sasaran |tabung )|(?:semak |tunjuk |lihat |progres )?tabung )(.+)$/i.exec(phrase);
  if (read && !/^rm\s*\d/i.test(read[1])) return { kind: "fund", action: "show", name: read[1] };
  const remove = /^(?:padam|buang|lupakan) tabung (.+)$/i.exec(phrase);
  if (remove) return { kind: "fund", action: "remove", name: remove[1] };
  const save = /^(tambah|dah simpan|sudah simpan|simpan) (.+?)( sebulan| setiap bulan)? (?:ke dalam|ke|untuk|dalam) (?:tabung )?(.+)$/i.exec(phrase);
  if (!save || !/^(?:rm\s*)?[\d,.]+(?:k| ringgit(?: \d+ sen)?| sen)?$/i.test(save[2])) return;
  const verb = save[1].toLowerCase();
  return { kind: "fund", name: save[4], amount: parseChatAmount(save[2]),
    action: save[3] ? "monthly" : verb === "tambah" || verb === "simpan" ? "add" : "saved" };
}

export function funds(p: PlanningMemory): Fund[] {
  return [...(p.goal ? [{ ...p.goal, saved: p.saved, monthly: p.monthly }] : []), ...(p.funds ?? [])];
}

export function progress(fund: Fund) {
  const saved = new Decimal(fund.saved ?? 0);
  const remaining = new Decimal(fund.target).minus(saved);
  const percent = saved.times(100).div(fund.target).clamp(0, 100).floor();
  const bars = percent.div(10).floor().toNumber();
  const eta = remaining.lte(0) ? botText("Selesai") : fund.monthly
    ? botText("{0}/bulan · {1} bulan lagi", formatMyr(fund.monthly), remaining.div(fund.monthly).ceil().toFixed(0))
    : botText("Belum tetapkan simpanan bulanan");
  return [`${fund.name} · ${formatMyr(saved.toFixed(2))} / ${formatMyr(fund.target)}`,
    `${"▰".repeat(bars)}${"▱".repeat(10 - bars)} ${percent.toFixed(0)}% · ${eta}`].join("\n");
}

export function reservedSavings(p: PlanningMemory) {
  const items = funds(p).map((fund) => ({
    name: fund.name,
    amount: Decimal.min(fund.monthly ?? 0, new Decimal(fund.target).minus(fund.saved ?? 0)),
  })).filter((item) => item.amount.gt(0));
  if (!p.goal && p.monthly) items.push({ name: botText("simpanan"), amount: new Decimal(p.monthly) });
  return { names: items.map((i) => i.name).join(", "), total: items.reduce((sum, i) => sum.plus(i.amount), new Decimal(0)) };
}

export function manageFund(p: PlanningMemory, req: FundRequest): string | PlanningMemory {
  const list = funds(p);
  const name = req.name.trim();
  const i = list.findIndex((item) => item.name.toLowerCase() === name.toLowerCase());
  const found = list[i];
  if (!found && req.action !== "create" && req.action !== "target") return botText("Tabung itu tiada. Semak nama di /tabung.");
  if (req.action === "show") return progress(found);
  if (req.action === "remove") list.splice(i, 1);
  else {
    if (!req.amount) return botText("Sebut satu amaun positif. Contoh ‘Tambah RM50 ke tabung kahwin’.");
    if (!found) {
      if (!name || name.length > 60 || sensitiveInput.test(name)) return botText("Pilih nama tabung ringkas tanpa maklumat sensitif.");
      if (list.length >= 8) return botText("Had 8 tabung dicapai. Semak /tabung dahulu.");
      if (req.action === "create" && !p.goal && (p.saved || p.monthly)) return botText("Simpanan lama belum bernama. Tetapkan sasaran lama dahulu melalui /memori supaya ia kekal berasingan.");
      list.push({ name, target: req.amount, ...(req.monthly ? { monthly: req.monthly } : {}),
        ...(!p.goal ? { saved: p.saved, monthly: p.monthly ?? req.monthly } : {}) });
    } else if (req.action === "create") return botText("Tabung ini sudah wujud. Semak /tabung dahulu. Tiada perubahan dibuat.");
    else if (req.action === "add") list[i] = { ...found, saved: new Decimal(found.saved ?? 0).plus(req.amount).toFixed(2) };
    else list[i] = { ...found, [req.action]: req.amount };
  }
  const parsed = planningSchema.safeParse(withFunds(p, list));
  return parsed.success ? parsed.data : botText("Semak semula amaun dan nama tabung.");
}

// Both editors must keep the first goal in the legacy primary slots.
export function withFunds(p: PlanningMemory, list: Fund[]) {
  const next = { ...p };
  delete next.goal;
  delete next.saved;
  delete next.monthly;
  delete next.funds;
  const [primary, ...others] = list;
  if (primary) {
    next.goal = { name: primary.name, target: primary.target };
    if (primary.saved) next.saved = primary.saved;
    if (primary.monthly) next.monthly = primary.monthly;
    if (others.length) next.funds = others;
  }
  return next;
}
