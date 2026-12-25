"use client";

import { useTranslations } from "@/components/language";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { SignOutButton } from "@/components/auth/auth-buttons";
import { useWallets } from "./wallet-select";
import { QuickTransaction } from "./quick-transaction";
import { Icon } from "@/components/icon";

export function FinanceNavigation() {
  const t = useTranslations();
  const { enabled } = useWallets();
  const links = [
    ["/dashboard", "Dashboard", "overview"],
    ["/transactions", t("Transaksi"), "net"],
    ["/bills", t("Bil"), "receipt"],
    ["/budgets", t("Bajet"), "chart"],
    ...(enabled ? [["/wallets", t("Dompet"), "wallet"]] as const : []),
    ["/planning", t("Perancangan"), "briefcase"],
    ["/categories", t.language === "en" ? "Categories" : "Kategori", "tag"],
    ["/settings", t("Tetapan"), "settings"],
  ] as const;
  const pathname = usePathname();
  return <><nav className="workspace-nav" aria-label={t("Navigasi kewangan")}>
    {links.map(([href, label, icon]) => (
      <Link key={href} href={href} aria-label={label} aria-current={pathname === href || pathname.startsWith(`${href}/`) ? "page" : undefined}>
        <Icon name={icon} size={20} />
        {href === "/dashboard" ? <><span className="nav-home">Dashboard</span><span className="nav-short">{t("Utama")}</span></> : label}
      </Link>
    ))}
  </nav><QuickTransaction key={pathname} /></>;
}

export function ProfileMenu({ name }: { name: string }) {
  const t = useTranslations();
  const pathname = usePathname();
  const { enabled } = useWallets();
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const node = menu.current!;
    const dismiss = (event: Event) => {
      if (node.open && !node.contains(event.target as Node)) node.open = false;
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, []);
  const close = () => { if (menu.current) menu.current.open = false; };
  return <details className="profile-menu" ref={menu}
    onKeyDown={event => {
      if (event.key === "Escape") {
        close();
        menu.current?.querySelector("summary")?.focus();
      }
    }}>
    <summary aria-label={t("Profil")} title={t("Profil")}>
      <span aria-hidden="true">{Array.from(name.trim())[0]?.toUpperCase() ?? "?"}</span>
      <strong>{name}</strong><Icon name="chevron" size={16} />
    </summary>
    <div className="profile-panel">
      <strong>{name}</strong>
      {enabled && <Link href="/wallets" onClick={close} aria-current={pathname === "/wallets" ? "page" : undefined}><Icon name="wallet" />{t("Dompet")}</Link>}
      <Link href="/planning" onClick={close} aria-current={pathname === "/planning" ? "page" : undefined}>
        <Icon name="briefcase" />{t("Perancangan")}
      </Link>
      <Link href="/categories" onClick={close} aria-current={pathname === "/categories" ? "page" : undefined}>
        <Icon name="tag" />{t.language === "en" ? "Categories" : "Kategori"}
      </Link>
      <Link href="/settings" onClick={close} aria-current={pathname === "/settings" ? "page" : undefined}>
        <Icon name="settings" />{t("Tetapan")}
      </Link>
      <SignOutButton />
    </div>
  </details>;
}
