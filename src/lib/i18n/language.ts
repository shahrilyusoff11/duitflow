export type Language = "ms" | "en";
export const languageCookie = "duitflow-language";

export function readLanguage(value: unknown): Language {
  return value === "en" ? "en" : "ms";
}

export function isSingular(count: unknown) {
  return count === 1 || count === "1";
}

// Substitute only in the trusted template. Never interpret user text as a message key.
export function formatMessage(template: string, values: readonly unknown[]) {
  return template.replace(/\{(\d+)\}/g, (_, index) => String(values[index]));
}

// Only localise the original name of a seeded category. Edited names and the
// actual values submitted on the category management form stay untouched.
const seededCategories = [
  ["food", "Makanan & Minuman", "Food & Drinks"],
  ["transport", "Pengangkutan", "Transport"],
  ["bills", "Bil & Utiliti", "Bills & Utilities"],
  ["home", "Keperluan Rumah", "Household"],
  ["health", "Kesihatan", "Health"],
  ["leisure", "Hiburan", "Entertainment"],
  ["expense-other", "Lain-lain", "Other"],
  ["salary", "Gaji", "Salary"],
  ["side-income", "Pendapatan Sampingan", "Side Income"],
  ["income-other", "Lain-lain", "Other"],
] as const;

export function categoryLabel(language: Language, name: string, id?: string) {
  if (language === "ms" || !id) return name;
  return seededCategories.find(([key, original]) => original === name && id.endsWith(`:default:${key}`))?.[2] ?? name;
}
