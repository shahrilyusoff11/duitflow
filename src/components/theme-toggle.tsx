"use client";

import { useTranslations } from "@/components/language";
import { Icon } from "./icon";

function toggleTheme() {
  const root = document.documentElement;
  const dark = root.dataset.theme ? root.dataset.theme === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
  root.dataset.theme = dark ? "light" : "dark";
  try {
    localStorage.setItem("duitflow-theme", root.dataset.theme);
  } catch {
    // The choice still applies to this document when storage is blocked.
  }
}

export function ThemeToggle() {
  const t = useTranslations();
  return <button type="button" className="theme-toggle" onClick={toggleTheme}>
    <span className="to-dark" title={t("Mod gelap")}><Icon name="moon" size={20} /><span>{t("Mod gelap")}</span></span>
    <span className="to-light" title={t("Mod terang")}><Icon name="sun" size={20} /><span>{t("Mod terang")}</span></span>
  </button>;
}
