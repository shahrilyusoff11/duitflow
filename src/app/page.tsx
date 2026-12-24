import { getTranslations } from "@/lib/i18n/server";
import Image from "next/image";
import Link from "next/link";
import { Brand } from "@/components/brand";
import { LanguageToggle } from "@/components/language";
import { ThemeToggle } from "@/components/theme-toggle";
import { Icon } from "@/components/icon";
import { Summary } from "@/components/finance/summary";
import { MonthPreview } from "@/components/finance/month-preview";
import { Decimal } from "@/lib/finance/money";
import { getDemoSnapshot } from "@/lib/demo/snapshot";
import "./landing.css";

export default async function Home() {
  const t = await getTranslations();
  const questions = [
    [t("Boleh cuba tanpa akaun?"), t("Boleh. Demo memaparkan rekod rekaan yang boleh anda terokai tanpa log masuk. Gunakan akaun GitHub untuk menyimpan rekod sendiri.")],
    [t("Perlu sambungkan akaun bank?"), t("Tidak. Anda sendiri yang merekodkan pendapatan dan perbelanjaan. DuitFlow tidak mengakses akaun bank anda atau membuat bayaran.")],
    [t("Adakah Telegram wajib?"), t("Tidak. Anda boleh mengurus semua transaksi, bajet dan bil di web. Jika anda lebih suka mencatat melalui chat, pautkan bot di Tetapan.")],
    [t("Bagaimana bil berulang dikira?"), t("Bil yang dijadualkan muncul dalam senarai bil akan datang. Amaun hanya dikira sebagai perbelanjaan selepas anda mengesahkan rekod bayaran.")],
  ];
  const features = [
    { icon: "book", title: t("Catat transaksi"), text: t("Masukkan amaun, tarikh dan kategori setiap kali gaji masuk atau anda berbelanja.") },
    { icon: "chat", title: t("Cuba di Telegram"), text: t("Pautkan Telegram di Tetapan dan taip “Makan RM12” dalam chat peribadi. Semak butiran sebelum tekan Sahkan.") },
    { icon: "chart", title: t("Pantau bajet"), text: t("Tetapkan had untuk setiap kategori. Semak baki dan lihat kategori yang hampir mencapai had.") },
  ] as const;
  const demo = getDemoSnapshot();
  return <>
    <a className="skip-link" href="#kandungan">{t("Langkau ke kandungan")}</a>
    <header className="masthead">
      <div className="site-header wrap">
        <Brand />
        <nav className="header-nav" aria-label={t("Navigasi utama")}>
          <a className="nav-link" href="#cara">{t("Cara kerja")}</a>
          <Link className="nav-link" href="/demo">Demo</Link>
          <a className="nav-link" href="#soalan">{t("Soalan lazim")}</a>
        </nav>
        <div className="header-actions">
          <LanguageToggle />
          <ThemeToggle />
          <Link className="button button-dark" href="/sign-in">{t("Log masuk")} <Icon name="outward" size={18} /></Link>
        </div>
      </div>
    </header>
    <main id="kandungan" tabIndex={-1} className="home">
      <section className="hero wrap" aria-labelledby="hero-title">
        <div className="hero-copy">
          <h1 id="hero-title">{t("Kewangan harian,")}<br /><em>{t("lebih")} <span>{t("teratur.")}
            <svg viewBox="0 0 300 24" preserveAspectRatio="none" aria-hidden="true">
              <path d="M2 19C42 5 183-5 280 7Q301 11 293 14C192 7 103 14 20 22Q-3 25 2 19Z" fill="currentColor"/>
            </svg>
          </span></em></h1>
          <p>{t("Catat belanja di web atau Telegram. Pantau bajet, bil dan aliran duit anda di satu tempat.")}</p>
          <div className="hero-actions">
            <Link className="button" href="/demo">{t("Teroka demo")} <Icon name="arrow" size={22} /></Link>
            <a className="hero-secondary" href="#cara"><Icon name="down" size={19} />{t("Lihat cara ia berfungsi")}</a>
          </div>
        </div>
        <Image className="hero-art" src="/wallet.png" alt="" width={1452} height={1083} sizes="(max-width: 760px) 80vw, (max-width: 1350px) 42vw, 555px" preload />
      </section>

      <section id="ringkasan" className="preview-band" aria-labelledby="snapshot-heading">
        <div className="wrap preview-layout">
          <div className="preview-title">
            <h2 id="snapshot-heading">{t("Ringkasan bulanan")}</h2>
            <span className="demo-label">{t("Demo portfolio")}</span>
          </div>
          <MonthPreview months={demo.trend.map(({ month, income, expense }, index) => ({
            period: month,
            summary: <Summary level={3} period={month} totals={{
              income, expense, net: new Decimal(income).minus(expense).toFixed(2),
              trend: demo.trend.slice(0, index + 1),
            }} />,
          }))} />
          <div className="preview-footer">
            <span>{t("Data rekaan · Jun – Nov 2026")}</span>
            <Link className="inline-link" href="/demo">{t("Lihat demo penuh")} <Icon name="outward" /></Link>
          </div>
        </div>
      </section>
      <section id="cara" className="how wrap" aria-labelledby="how-title">
        <h2 id="how-title">{t("Tabiat kecil.")} <em>{t("Gambaran lebih jelas.")}</em></h2>
        <div className="step-grid">{features.map(({ icon, title, text }) => <article key={icon}>
          <span><Icon name={icon} size={30} /></span><h3>{title}</h3><p>{text}</p>
        </article>)}</div>
        <Link className="button" href="/sign-in">{t("Mulakan dengan GitHub")} <Icon name="arrow" /></Link>
      </section>
      <section id="soalan" className="faq wrap" aria-labelledby="faq-title">
        <h2 id="faq-title">{t("Soalan lazim")}</h2>
        <div>{questions.map(([question, answer]) =>
          <details key={question}><summary>{question}<Icon name="plus" size={22} /></summary><p>{answer}</p></details>
        )}</div>
      </section>
    </main>
    <footer className="site-footer wrap"><Brand /><span>MYR · Malaysia</span></footer>
  </>;
}
