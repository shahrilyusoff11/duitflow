import { categoryLabel } from "@/lib/i18n/language";
import type { TelegramCategory } from "./parser";

const normalize = (value: string) => value.toLocaleLowerCase("ms-MY").normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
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
  const words = " " + normalize(subject) + " ";
  const includes = (term: string) => words.includes(" " + normalize(term) + " ");
  const eligible = categories.filter((item) => item.transactionType === "EXPENSE");
  return eligible.filter((item) =>
    includes(item.name) || (Object.hasOwn(aliases, item.name) && aliases[item.name].some((term) =>
      includes(term) && !eligible.some((other) => normalize(other.name) === term))));
}

function distance(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 0; i < a.length; i++) {
    const next = [i + 1];
    for (let j = 0; j < b.length; j++) next.push(Math.min(next[j] + 1, row[j + 1] + 1, row[j] + (a[i] === b[j] ? 0 : 1)));
    row = next;
  }
  return row[b.length];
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
  const close = eligible.filter((item) => distance(normalize(item.name), target) <= 1);
  return close.length === 1 ? close[0] : undefined;
}
