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
import { DailyAllowance, PlanningOverview } from "@/components/finance/planning-overview";
import { BudgetStatus, ExpenseBreakdown, TrendChart } from "@/components/finance/views";
import { getDemoSnapshot } from "@/lib/demo/snapshot";
import { displayDate } from "@/lib/finance/dates";
import { Decimal, formatMyr } from "@/lib/finance/money";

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
  const { salary, bill, annual } = demo;
  const project = demo.records.filter(row => row.tag === "#Melaka");
  const projectTotal = project.reduce((total, row) => total.plus(row.amount), new Decimal(0));
  const calculations = [
    [t("Gaji dirancang"), salary.salary], [t("Belanja direkod"), demo.expense],
    [bill.name + " · " + displayDate(bill.date, t.locale), bill.amount],
    [t("Simpanan bulanan"), salary.savings], [t("Peruntukan"), salary.reserved], [t("Baki bebas"), salary.remaining],
  ];
  return <>
    <a className="skip-link" href="#kandungan">{t("Langkau ke kandungan")}</a>
    <header className="masthead demo-head">
      <div className="site-header wrap">
        <Brand />
        <nav className="demo-nav" aria-label={t("Bahagian demo")}>
          <a href="#ringkasan"><Icon name="overview" />{t("Ringkasan")}</a>
          <a href="#perancangan"><Icon name="briefcase" />{t("Pelan")}</a>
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
        <DailyAllowance salary={salary} demo />
        <details className="demo-note">
          <summary>{t("Bagaimana anggaran ini dikira?")}<Icon name="chevron" /></summary>
          <dl>{calculations.map(([label, amount], index) => <div key={label}><dt>{label}</dt>
            <dd>{index > 0 && index < calculations.length - 1 && "− "}{formatMyr(amount)}</dd></div>)}</dl>
          <p>{t("Baki bebas dibahagi dengan {0} hari yang tinggal, termasuk hari ini. Bil akan datang belum dikira sebagai belanja.", salary.days)}</p>
        </details>
      </section>
      <section id="perancangan" className="demo-section" aria-labelledby="demo-planning">
        <h2 id="demo-planning" className="section-title">{t("Perancangan")} <small>{displayDate(demo.today, t.locale)}</small></h2>
        <div className="demo-plans">
          <section className="account-card demo-wallets">
            <h3><Icon name="wallet" size={20} />{t("Baki dompet")}</h3>
            <dl>{demo.wallets.map(w => <div key={w.name}><dt>{w.name}</dt><dd>{formatMyr(w.balance)}</dd></div>)}</dl>
          </section>
          <PlanningOverview data={demo} demo />
        </div>
        <details className="demo-note">
          <summary>{t("Contoh pecah bil")}<Icon name="chevron" /></summary>
          <p>{t("Anda bayar RM37.50 untuk tiga orang. Bahagian anda RM12.50 direkod sebagai belanja. Dua rakan masing-masing berhutang RM12.50, jadi anda akan terima RM25.00.")}</p>
        </details>
      </section>
      <section id="analisis" className="demo-section" aria-labelledby="demo-analysis">
        <h2 className="section-title" id="demo-analysis">{t("Corak perbelanjaan")}</h2>
        <div className="account-grid analytics-grid">
          <section className="account-card"><h3>{t("Trend enam bulan")}</h3><TrendChart rows={demo.trend} /></section>
          <section className="account-card"><h3>{t("Perbelanjaan mengikut kategori")}</h3><ExpenseBreakdown rows={demo.breakdown} total={demo.expense} /></section>
        </div>
        <details className="demo-note">
          <summary>{t("Laporan tahunan")} · 2026<Icon name="chevron" /></summary>
          <p>{t("Rekod contoh bermula pada bulan Jun dan berakhir pada 15 November 2026.")}</p>
          <dl>
            <div><dt>{t("Pendapatan")}</dt><dd>{formatMyr(annual.income)}</dd></div>
            <div><dt>{t("Perbelanjaan")}</dt><dd>{formatMyr(annual.expense)}</dd></div>
            <div><dt>{t("Pendapatan bersih direkod")}</dt><dd>{formatMyr(annual.net)}</dd></div>
          </dl>
        </details>
        <details className="demo-note">
          <summary>{t("Projek & tag")} · #Melaka<Icon name="chevron" /></summary>
          <dl>{project.map(row => <div key={row.description}><dt>{row.description}</dt><dd>{formatMyr(row.amount)}</dd></div>)}
            <div><dt>{t("Perbelanjaan")}</dt><dd>{formatMyr(projectTotal.toFixed(2))}</dd></div>
          </dl>
        </details>
      </section>
      <section id="bajet" aria-labelledby="bajet-title" className="demo-section">
        <h2 className="section-title" id="bajet-title">{t("Bajet contoh")}</h2>
        <div className="demo-budget-grid">{demo.budgets.map((budget) => <article className="account-card" key={budget.id}><h3><CategoryMark name={budget.categoryName} />{t.category(budget.categoryName, budget.categoryId)}</h3><BudgetStatus budget={budget} /></article>)}</div>
      </section>
      <section id="transaksi" aria-labelledby="transaksi-title" className="demo-section account-card">
        <h2 id="transaksi-title">{t("Transaksi contoh")}</h2><p>{demo.records.length} {t("rekod · November 2026")}</p>
        <ul className="record-list">{demo.records.map((record) => <li key={record.description}>
          <CategoryMark name={record.categoryName} income={record.type === "INCOME"} />
          <div><strong>{record.description}</strong><small>{record.categoryName} · {displayDate(record.occurredOn, t.locale)} · {record.source === "TELEGRAM" ? "Telegram" : "Web"} {record.tag}</small></div>
          <div className="record-amount" data-type={record.type}><strong>{record.type === "INCOME" ? "+" : "−"}{formatMyr(record.amount)}</strong><small>{record.type === "INCOME" ? t("Pendapatan") : t("Perbelanjaan")}</small></div>
        </li>)}</ul>
      </section>
      <section className="demo-cta" aria-labelledby="mula-title"><div>
        <h2 id="mula-title">{t("Mulakan rekod anda sendiri")}</h2><p>{t("Catat belanja pertama anda atau import transaksi daripada fail CSV.")}</p></div>
        <Link className="button" href="/sign-in">{t("Log masuk dengan GitHub")} <Icon name="arrow" /></Link>
      </section>
    </main>
    <footer className="site-footer wrap"><Brand /><span>MYR · Malaysia</span></footer>
  </>;
}
