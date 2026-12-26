import { categoryLabel } from "@/lib/i18n/language";
import type { TelegramCategory } from "./parser";

export const normalizeLabel = (value: string) => value.toLocaleLowerCase("ms-MY").normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const normalize = normalizeLabel;
// These are category names in conversation. Keep merchants and individual
// items out of this list so "cari kopi" still searches the description.
const aliases: Record<string, string[]> = {
  "Makanan & Minuman": ["makan", "mkn", "makanan", "minuman", "food", "food and drinks", "food and drink", "dining", "makan minum"],
  "Pengangkutan": ["transport", "transportation", "petrol", "minyak", "fuel", "tambang"],
  "Bil & Utiliti": ["utiliti", "utilities", "bills and utilities"],
  "Keperluan Rumah": ["groceries", "grocery", "household", "barang dapur", "barang rumah"],
  "Kesihatan": ["health", "medical", "perubatan"],
  "Hiburan": ["entertainment", "leisure"],
  "Gaji": ["salary", "paycheck"],
  "Pendapatan Sampingan": ["side income", "side hustle"],
};

export function expenseCategoriesIn(subject: string, categories: TelegramCategory[]) {
  return categoriesIn(subject, categories, "EXPENSE");
}

// Resolve overlapping phrases longest first. A saved "Food delivery" or
// "Food" must win over the English translation and aliases of a seed.
export function categoriesIn(subject: string, categories: TelegramCategory[], type: TelegramCategory["transactionType"]) {
  const words = " " + normalize(subject) + " ";
  const hits = categories.filter(item => item.transactionType === type).flatMap(item => {
    const terms = [item.name, categoryLabel("en", item.name, item.id),
      ...(Object.hasOwn(aliases, item.name) ? aliases[item.name] : [])];
    return terms.flatMap((term, priority) => {
      const name = normalize(term);
      const start = name ? words.indexOf(" " + name + " ") : -1;
      return start < 0 ? [] : [{ item, start, end: start + name.length, priority }];
    });
  });
  return [...new Set(hits.filter(hit => !hits.some(other =>
    other.start <= hit.start && other.end >= hit.end &&
    (other.start !== hit.start || other.end !== hit.end || other.priority < hit.priority)
  )).map(hit => hit.item))];
}

// One insertion, deletion, substitution or adjacent transposition.
// Keep matching linear even when the wallet or category list is long.
export function nearLabel(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length) return a.length > b.length
    ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
  return a.slice(i + 1) === b.slice(i + 1) ||
    a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
}

export function matchCategory(name: string, categories: TelegramCategory[], type: "INCOME" | "EXPENSE") {
  const eligible = categories.filter((item) => item.transactionType === type);
  const target = normalize(name);
  const exact = eligible.filter((item) => normalize(item.name) === target);
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return undefined;
  const translated = eligible.filter((item) => normalize(categoryLabel("en", item.name, item.id)) === target);
  if (translated.length === 1) return translated[0];
  if (translated.length > 1) return undefined;
  const matches = eligible.filter((item) => Object.hasOwn(aliases, item.name) && aliases[item.name].includes(target));
  if (matches.length || target.length < 5 || target.length > 80) return matches.length === 1 ? matches[0] : undefined;
  const close = eligible.filter(item => [item.name, categoryLabel("en", item.name, item.id),
    ...(Object.hasOwn(aliases, item.name) ? aliases[item.name] : [])].some(name =>
      nearLabel(normalize(name), target)));
  return close.length === 1 ? close[0] : undefined;
}
