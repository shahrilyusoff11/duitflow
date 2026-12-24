import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { botMessages } from "./bot-messages";
import { categoryLabel, formatMessage, type Language } from "./language";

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

export function botText(key: keyof typeof botMessages, ...values: unknown[]) {
  return formatMessage(botLanguage() === "en" ? botMessages[key] : key, values);
}

export function botCategory(name: string, id: string) {
  return categoryLabel(botLanguage(), name, id);
}
