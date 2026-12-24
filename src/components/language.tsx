"use client";

import { createContext, useContext, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { languageCookie, type Language } from "@/lib/i18n/language";
import { translations } from "@/lib/i18n/web";

const LanguageContext = createContext<Language>("ms");

export function LanguageProvider({ language, children }: { language: Language; children: ReactNode }) {
  return <LanguageContext.Provider value={language}>{children}</LanguageContext.Provider>;
}

export function useTranslations() {
  return translations[useContext(LanguageContext)];
}

export function LanguageToggle() {
  const { language } = useTranslations();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const next = language === "ms" ? "en" : "ms";
  const label = next === "en" ? "English" : "Bahasa Melayu";
  function switchLanguage() {
    const secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${languageCookie}=${next}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
    startTransition(() => router.refresh());
  }

  return <button className="language-toggle" type="button" lang={next} aria-label={label}
    title={label} onClick={switchLanguage} disabled={pending}>
    <span>{next === "en" ? "EN" : "BM"}</span>
    <span>{label}</span>
  </button>;
}
