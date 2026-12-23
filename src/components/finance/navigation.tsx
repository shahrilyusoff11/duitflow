"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icon";

const links = [
  ["/dashboard", "Dashboard", "overview"],
  ["/transactions", "Transaksi", "net"],
  ["/bills", "Bil", "receipt"],
  ["/budgets", "Bajet", "chart"],
  ["/categories", "Kategori", "tag"],
  ["/settings", "Tetapan", "settings"],
] as const;

export function FinanceNavigation() {
  const pathname = usePathname();
  return <nav className="workspace-nav" aria-label="Navigasi kewangan">
    {links.map(([href, label, icon]) => (
      <Link key={href} href={href} aria-label={label} aria-current={pathname === href || pathname.startsWith(`${href}/`) ? "page" : undefined}>
        <Icon name={icon} size={20} />
        {href === "/dashboard" ? <><span className="nav-home">Dashboard</span><span className="nav-short">Utama</span></> : label}
      </Link>
    ))}
  </nav>;
}
