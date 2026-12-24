import { categoryLabel, formatMessage, type Language } from "./language";
import { webMessages } from "./web-messages";

type Message = keyof typeof webMessages;
const singular: Partial<Record<Message, string>> = {
  "{0} transaksi": "1 transaction",
  "{0} bil tertunggak": "1 overdue bill",
  "{0} bil akan datang": "1 upcoming bill",
  "{0} amaran bajet": "1 budget warning",
  "{0} amaran": "1 warning",
  "{0} bajet": "1 budget",
  "Salin {0} bajet": "Copy 1 budget",
  "{0} bajet disalin. Had dan ambang amaran dikekalkan.": "Copied 1 budget with its limit and warning threshold.",
  "kategori": "category",
  "kategori ·": "category ·",
  "kategori tersedia": "category available",
  "rekod": "record",
  "bil tertunggak": "overdue bill",
};

function translator(language: Language) {
  const locale = language === "en" ? "en-MY" : "ms-MY";
  const translate = (key: Message, ...values: unknown[]) => {
    const english = values[0] === 1 ? singular[key] ?? webMessages[key] : webMessages[key];
    return formatMessage(language === "en" ? english : key, values);
  };
  return Object.assign(translate, {
    language, locale,
    category: (name: string, id?: string) => categoryLabel(language, name, id),
    month: new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }),
    shortMonth: new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }),
  });
}

export const translations = { ms: translator("ms"), en: translator("en") };
