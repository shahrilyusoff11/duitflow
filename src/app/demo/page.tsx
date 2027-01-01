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
import { DemoBalance } from "@/components/finance/demo-balance";
import { Summary } from "@/components/finance/summary";
import { PlanningOverview } from "@/components/finance/planning-overview";
import { MonthlyOverview } from "@/components/finance/monthly-overview";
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
  const { plan, bill, annual, closing } = demo;
  const project = demo.records.filter(row => row.tag === "#Melaka");
  const projectTotal = project.reduce((total, row) => total.plus(row.amount), new Decimal(0));
  const calculations = [
    [t("Gaji dirancang"), plan.salary], [t("Komitmen tetap"), plan.committed],
    [t("Bajet fleksibel"), plan.flexible], [t("Simpanan bulanan"), plan.savings], [t("Baki belum diperuntukkan"), plan.safe],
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
        <h2 className="section-title" id="ringkasan-title">{t("Ringkasan November 2026")} <small>{displayDate(demo.today, t.locale)}</small></h2>
        <DemoBalance demo={demo} />
        <MonthlyOverview plan={plan} demo>
          <div className="demo-items">
            {plan.groups.map(group => <details key={group.name}>
              <summary>{group.name}<Icon name="chevron" size={16} /></summary>
              <div className="integrated-table">
                <table aria-label={group.name}>
                  <thead><tr><th>{t("Item")}</th><th>{t("Dirancang")}</th><th>{t("Sebenar")}</th><th>{t("Baki peruntukan")}</th></tr></thead>
                  <tbody>{group.items.map(item => <tr key={item.id}>
                    <th scope="row">{item.name}
                      {item.id === "internet" && <small>{displayDate(bill.date, t.locale)}</small>}
                      {item.checked && <small><Icon name="check" size={14} />{item.saving ? t("Sudah disimpan") : t("Sudah dibayar")}</small>}
                    </th>
                    <td data-label={t("Dirancang")}>{formatMyr(item.planned)}</td>
                    <td data-label={t("Sebenar")}>{formatMyr(item.actual)}</td>
                    <td data-label={t("Baki peruntukan")}>{formatMyr(item.difference)}</td>
                  </tr>)}</tbody>
                </table>
              </div>
            </details>)}
          </div>
        </MonthlyOverview>
        <details className="demo-note">
          <summary>{t("Bagaimana anggaran ini dikira?")}<Icon name="chevron" /></summary>
          <dl>{calculations.map(([label, amount], index) => <div key={label}><dt>{label}</dt>
            <dd>{index > 0 && index < calculations.length - 1 && "− "}{formatMyr(amount)}</dd></div>)}</dl>
          <p>{t("Dalam contoh ini, belanja yang direkodkan sudah termasuk dalam peruntukan. Gaji yang dirancang kekal sama walaupun ada pendapatan sambilan.")}</p>
          <p>{t("Bajet harian menggunakan baki fleksibel yang dibiayai selepas bil dan simpanan.")} {t("Bahagikan {0} dengan baki {1} hari termasuk hari ini. Anggarannya {2} sehari hingga akhir bulan.", formatMyr(plan.everyday), plan.days, formatMyr(plan.daily))}</p>
        </details>
        <Summary totals={demo} period={demo.period} level={3} />
      </section>
      <section id="perancangan" className="demo-section" aria-labelledby="demo-planning">
        <h2 id="demo-planning" className="section-title">{t("Perancangan")}</h2>
        <div className="demo-plans">
          <section className="account-card demo-wallets">
            <h3><Icon name="wallet" size={20} />{t("Baki dompet")}</h3>
            <dl>{demo.wallets.map(w => <div key={w.name}><dt>{w.name}</dt><dd>{formatMyr(w.balance)}</dd></div>)}</dl>
          </section>
          <PlanningOverview data={demo} demo />
        </div>
        <details className="demo-note">
          <summary>{t("Simpan lebihan")} · {t("Oktober 2026")}<Icon name="chevron" /></summary>
          <p>{t("Selepas semua komitmen Oktober selesai, sebahagian lebihan direkodkan dalam tabung. DuitFlow tidak memindahkan wang.")}</p>
          <dl>
            <div><dt>{t("Lebihan Oktober")}</dt><dd>{formatMyr(closing.surplus)}</dd></div>
            <div><dt>{demo.goals[0].name}</dt><dd>− {formatMyr(closing.saved)}</dd></div>
            <div><dt>{t("Baki akhir bulan")}</dt><dd>{formatMyr(closing.remaining)}</dd></div>
          </dl>
        </details>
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
        <p className="demo-limits-note">{t("Had kategori ini memberi amaran tanpa menolak wang sekali lagi. Contohnya, bil utiliti sudah diperuntukkan dalam bajet bulanan tetapi melebihi had kategori Bil.")}</p>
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
