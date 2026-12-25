import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { botMessages } from "./bot-messages";
import { categoryLabel, formatMessage, isSingular, type Language } from "./language";

// Every webhook and scheduled recipient gets a fresh scope. No identity,
// message or financial result is kept here. Standalone formatters default to BM.
const scope = new AsyncLocalStorage<{ language: Language }>();

export function withBotLanguage<T>(language: Language, work: () => T) {
  return scope.run({ language }, work);
}

export function setBotLanguage(language: Language) {
  const current = scope.getStore();
  if (current) current.language = language;
}

export function botLanguage(): Language {
  return scope.getStore()?.language ?? "ms";
}

// Telegram templates put counts in different slots. Only select trusted templates.
type Message = keyof typeof botMessages;
const singular: Partial<Record<Message, [slot: number, template: string]>> = {
  "{0} hari sebelum matang": [0, "1 day before the due date"],
  "{0}/bulan · {1} bulan lagi": [1, "{0}/month · 1 month left"],
  "Pada kadar {0} sebulan, perlu {1} bulan{2}.": [1, "At {0} a month, you need 1 month{2}."],
  "Sebelum gaji {0} · {1} hari termasuk hari ini": [1, "Until payday on {0} · 1 day including today"],
  "Hingga akhir bulan · {0} hari termasuk hari ini. Untuk kira sampai gaji, taip ‘Gaji aku masuk setiap 25 hari bulan’.": [0, "Until month end · 1 day including today. To calculate until payday, type “Payday 25”."],
  "Pilihan lain · kumpul {0} sebulan selama {1} bulan dalam tabung {2} yang berasingan. Tabung sedia ada kekal.": [1, "Another option · set aside {0} for 1 month in a separate {2} fund. Existing goals stay as they are."],
  "Jumlah {0}: {1} · {2} rekod": [2, "Total {0}: {1} · 1 record"],
  "{0} transaksi {1} daripada {2}:": [2, "Showing {0} of 1 transaction ({1} first):"],
};

export function botText(key: Message, ...values: unknown[]) {
  if (botLanguage() !== "en") return formatMessage(key, values);
  const one = singular[key];
  return formatMessage(one && isSingular(values[one[0]]) ? one[1] : botMessages[key], values);
}

export function botCategory(name: string, id: string) {
  return categoryLabel(botLanguage(), name, id);
}
