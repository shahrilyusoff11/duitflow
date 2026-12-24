"use client";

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
  return <button type="button" className="theme-toggle" onClick={toggleTheme}>
    <span className="to-dark" title="Mod gelap"><Icon name="moon" size={20} /><span>Mod gelap</span></span>
    <span className="to-light" title="Mod terang"><Icon name="sun" size={20} /><span>Mod terang</span></span>
  </button>;
}
