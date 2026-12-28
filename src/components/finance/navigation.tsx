"use client";

import { LanguageToggle, useTranslations } from "@/components/language";
import { ThemeToggle } from "@/components/theme-toggle";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, type ComponentProps } from "react";
import { SignOutButton } from "@/components/auth/auth-buttons";
import { useWallets } from "./wallet-select";
import { useFormReady } from "./use-form-ready";
import { QuickTransaction } from "./quick-transaction";
import type { Categories } from "./views";
import { planningHref, planningTabs, selectedPlanningTab } from "./planning-links";
import { Icon } from "@/components/icon";

type IconName = ComponentProps<typeof Icon>["name"];

function matches(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function FinanceNavigation({ entryCategories, today }: { entryCategories: Categories; today: string }) {
  const t = useTranslations();
  const { enabled } = useWallets();
  const pathname = usePathname();
  const search = useSearchParams();
  const month = pathname === "/dashboard" || matches(pathname, "/budgets") ? search.get("month") : null;
  const current = (href: string) => matches(pathname, href) ? "page" : undefined;
  const categories = t.language === "en" ? "Categories" : "Kategori";
  return <nav className="workspace-nav" aria-label={t("Navigasi kewangan")}>
    <span className="nav-group desktop-only">{t("Menu utama")}</span>
    <Link href="/dashboard" aria-current={current("/dashboard")}>
      <Icon name="overview" size={20} />
      <span className="desktop-only">Dashboard</span><span className="mobile-only">{t("Utama")}</span>
    </Link>
    <Link href="/transactions" aria-current={current("/transactions")}><Icon name="net" size={20} />{t("Transaksi")}</Link>
    <QuickTransaction key={`entry:${pathname}:${month ?? ""}`} floating categories={entryCategories} today={today} period={month} />
    <Link className="desktop-only" href="/bills" aria-current={current("/bills")}><Icon name="receipt" size={20} />{t("Bil")}</Link>
    <Link href={month && /^\d{4}-\d{2}$/.test(month) ? "/budgets?month=" + month : "/budgets"} aria-current={current("/budgets")}><Icon name="chart" size={20} />{t("Bajet")}</Link>
    {enabled && <Link className="desktop-only" href="/wallets" aria-current={current("/wallets")}><Icon name="wallet" size={20} />{t("Dompet")}</Link>}
    <span className="nav-group desktop-only">{t("Pengurusan")}</span>
    <Link className="desktop-only" href="/planning" aria-current={current("/planning")}><Icon name="briefcase" size={20} />{t("Perancangan")}</Link>
    <Link className="desktop-only" href="/categories" aria-current={current("/categories")}><Icon name="tag" size={20} />{categories}</Link>
    <Link className="desktop-only" href="/settings" aria-current={current("/settings")}><Icon name="settings" size={20} />{t("Tetapan")}</Link>
    <MoreMenu key={`more:${pathname}:${search.get("tab") ?? ""}`} categories={categories} />
  </nav>;
}

function MoreMenu({ categories }: { categories: string }) {
  const t = useTranslations();
  const ready = useFormReady();
  const { enabled } = useWallets();
  const pathname = usePathname();
  const search = useSearchParams();
  const dialog = useRef<HTMLDialogElement>(null);
  const planning = pathname === "/planning";
  const [tab] = selectedPlanningTab(search.get("tab"));
  const year = planning && search.getAll("year").length === 1 ? search.get("year") : null;
  const active = ["/bills", "/wallets", "/planning", "/categories", "/settings"].some(href => matches(pathname, href));

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1025px)");
    const close = () => dialog.current?.close();
    desktop.addEventListener("change", close);
    return () => desktop.removeEventListener("change", close);
  }, []);

  const close = () => dialog.current?.close();
  const item = (href: string, label: string, icon: IconName, current = matches(pathname, href)) =>
    <Link key={href} href={href} prefetch={false} onNavigate={close} aria-current={current ? "page" : undefined}>
      <Icon name={icon} size={20} />{label}
    </Link>;
  const tools = (group: typeof planningTabs[number][3]) => planningTabs
    .filter(([, , , section]) => group === section)
    .map(([id, label, icon]) => item(planningHref(id, year ?? undefined),
      id === "files" ? t("Import & eksport CSV") : t(label), icon, planning && tab === id));

  return <>
    <button type="button" className="nav-more mobile-only" disabled={!ready} aria-haspopup="dialog" aria-controls="more-menu"
      aria-current={active ? "true" : undefined} onClick={() => dialog.current?.showModal()}>
      <Icon name="menu" size={20} />{t("Lagi")}
    </button>
    <dialog ref={dialog} id="more-menu" className="more-menu" aria-labelledby="more-heading" closedby="any">
      <header>
        <h2 id="more-heading">{t("Lagi")}</h2>
        <button type="button" aria-label={t("Tutup")} onClick={close}><Icon name="close" size={22} /></button>
      </header>
      <section>
        <h3>{t("Pengurusan kewangan")}</h3>
        {enabled && item("/wallets", t("Dompet"), "wallet")}
        {item("/bills", t("Bil berulang"), "receipt")}
        {tools("money")}
      </section>
      <section>
        <h3>{t("Perancangan")}</h3>
        {tools("planning")}
      </section>
      <section>
        <h3>{t("Laporan & pengurusan")}</h3>
        {tools("reports")}
        {item("/categories", categories, "tag")}
        {item("/settings", t("Tetapan"), "settings")}
      </section>
    </dialog>
  </>;
}

export function ProfileMenu({ name, admin }: { name: string; admin: boolean }) {
  const t = useTranslations();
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
  function dismissMenu() {
    if (!menu.current) return;
    menu.current.open = false;
    menu.current.querySelector("summary")?.focus();
  }
  return <details className="profile-menu" ref={menu}
    onKeyDown={event => { if (event.key === "Escape") dismissMenu(); }}>
    <summary aria-label={t("Profil")} title={t("Profil")}>
      <span aria-hidden="true">{Array.from(name.trim())[0]?.toUpperCase() ?? "?"}</span>
      <strong>{name}</strong><Icon name="chevron" size={16} />
    </summary>
    <div className="profile-panel">
      <strong>{name}</strong>
      {admin && <Link className="profile-admin" href="/admin" prefetch={false} onNavigate={dismissMenu}>
        <Icon name="lock" size={16} />{t("Pentadbir sistem")}
      </Link>}
      <div className="mobile-only" onClick={dismissMenu}>
        <LanguageToggle />
        <ThemeToggle />
      </div>
      <SignOutButton />
    </div>
  </details>;
}
