import { getTranslations } from "@/lib/i18n/server";
import type { Metadata } from "next";
import Link from "next/link";
import "../finance.css";
import "./demo.css";
import { CategoryMark } from "@/components/finance/category-mark";
import { Brand } from "@/components/brand";
import { LanguageToggle } from "@/components/language";
import { ThemeToggle } from "@/components/theme-toggle";
import { Icon } from "@/components/icon";
import { Summary } from "@/components/finance/summary";
import { BudgetStatus, ExpenseBreakdown, TrendChart } from "@/components/finance/views";
import { getDemoSnapshot } from "@/lib/demo/snapshot";
import { displayDate } from "@/lib/finance/dates";
import { formatMyr } from "@/lib/finance/money";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  return {
    title: t("Demo baca sahaja — DuitFlow"),
    description: t("Terokai dashboard DuitFlow dengan data rekaan. Tiada akaun atau sambungan perkhidmatan diperlukan."),
  };
}

export default async function DemoPage() {
  const t = await getTranslations();
  const demo = getDemoSnapshot(t.language);
  return <>
    <a className="skip-link" href="#kandungan">{t("Langkau ke kandungan")}</a>
    <header className="masthead demo-head">
      <div className="site-header wrap">
        <Brand />
        <nav className="demo-nav" aria-label={t("Bahagian demo")}>
          <a href="#ringkasan"><Icon name="overview" />{t("Ringkasan")}</a>
          <a href="#bajet"><Icon name="chart" />{t.language === "en" ? <><span>Sample </span>{t("Bajet")}</> : <>Bajet<span> contoh</span></>}</a>
          <a href="#transaksi"><Icon name="net" />{t.language === "en" ? <><span>Sample </span>{t("Transaksi")}</> : <>Transaksi<span> contoh</span></>}</a>
        </nav>
        <div className="header-actions">
          <LanguageToggle />
          <ThemeToggle />
          <Link className="button button-dark" href="/sign-in">{t("Log masuk")} <Icon name="outward" /></Link>
        </div>
      </div>
    </header>
    <main id="kandungan" className="account-main wrap demo-main" tabIndex={-1}>
      <div className="demo-banner">
        <h1 className="account-title">{t.language === "en" ? <>Read-only <span>demo.</span></> : <>Demo <span>baca sahaja.</span></>}</h1>
        <p>{t("Semua angka dan catatan di sini ialah data rekaan. Tiada akaun diperlukan.")}</p>
      </div>
      <section id="ringkasan" aria-labelledby="ringkasan-title" className="demo-section">
        <h2 className="section-title" id="ringkasan-title">{t("Ringkasan November 2026")}</h2>
        <Summary totals={demo} period={demo.period} level={3} />
        <div className="account-grid analytics-grid">
          <section className="account-card"><h3>{t("Trend enam bulan")}</h3><TrendChart rows={demo.trend} /></section>
          <section className="account-card"><h3>{t("Perbelanjaan mengikut kategori")}</h3><ExpenseBreakdown rows={demo.breakdown} total={demo.expense} /></section>
        </div>
      </section>
      <section id="bajet" aria-labelledby="bajet-title" className="demo-section">
        <h2 className="section-title" id="bajet-title">{t("Bajet contoh")}</h2>
        <div className="demo-budget-grid">{demo.budgets.map((budget) => <article className="account-card" key={budget.id}><h3><CategoryMark name={budget.categoryName} />{t.category(budget.categoryName, budget.categoryId)}</h3><BudgetStatus budget={budget} /></article>)}</div>
      </section>
      <section id="transaksi" aria-labelledby="transaksi-title" className="demo-section account-card">
        <h2 id="transaksi-title">{t("Transaksi contoh")}</h2><p>{demo.records.length} {t("rekod · November 2026")}</p>
        <ul className="record-list">{demo.records.map((record) => <li key={record.description}>
          <CategoryMark name={record.categoryName} income={record.type === "INCOME"} />
          <div><strong>{record.description}</strong><small>{record.categoryName} · {displayDate(record.occurredOn, t.locale)} · {record.source === "TELEGRAM" ? "Telegram" : "Web"}</small></div>
          <div className="record-amount" data-type={record.type}><strong>{record.type === "INCOME" ? "+" : "−"}{formatMyr(record.amount)}</strong><small>{record.type === "INCOME" ? t("Pendapatan") : t("Perbelanjaan")}</small></div>
        </li>)}</ul>
      </section>
      <section className="demo-cta" aria-labelledby="mula-title"><div>
        <h2 id="mula-title">{t("Mulakan rekod anda sendiri")}</h2><p>{t("Urus transaksi dan bajet dalam akaun peribadi anda.")}</p></div>
        <Link className="button" href="/sign-in">{t("Log masuk dengan GitHub")} <Icon name="arrow" /></Link>
      </section>
    </main>
    <footer className="site-footer wrap"><Brand /><span>MYR · Malaysia</span></footer>
  </>;
}
