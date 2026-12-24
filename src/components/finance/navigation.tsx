"use client";

import { useTranslations } from "@/components/language";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icon";

export function FinanceNavigation() {
  const t = useTranslations();
  const links = [
    ["/dashboard", "Dashboard", "overview"],
    ["/transactions", t("Transaksi"), "net"],
    ["/bills", t("Bil"), "receipt"],
    ["/budgets", t("Bajet"), "chart"],
    ["/categories", t.language === "en" ? "Categories" : "Kategori", "tag"],
    ["/settings", t("Tetapan"), "settings"],
  ] as const;
  const pathname = usePathname();
  return <nav className="workspace-nav" aria-label={t("Navigasi kewangan")}>
    {links.map(([href, label, icon]) => (
      <Link key={href} href={href} aria-label={label} aria-current={pathname === href || pathname.startsWith(`${href}/`) ? "page" : undefined}>
        <Icon name={icon} size={20} />
        {href === "/dashboard" ? <><span className="nav-home">Dashboard</span><span className="nav-short">{t("Utama")}</span></> : label}
      </Link>
    ))}
  </nav>;
}
