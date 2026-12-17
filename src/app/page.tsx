import Image from "next/image";
import Link from "next/link";
import { Brand } from "@/components/brand";
import { Icon } from "@/components/icon";
import { Summary } from "@/components/finance/summary";
import { MonthPreview } from "@/components/finance/month-preview";
import { Decimal } from "@/lib/finance/money";
import { getDemoSnapshot } from "@/lib/demo/snapshot";
import "./landing.css";

const features = [
  { icon: "book", title: "Catat transaksi", text: "Pilih kategori, masukkan amaun dan tarikh, kemudian simpan rekod anda." },
  { icon: "chat", title: "Guna Telegram", text: "Pautkan Telegram di Tetapan. Taip “Makan RM12” dalam chat peribadi, semak butiran dan tekan Sahkan." },
  { icon: "chart", title: "Pantau bajet", text: "Tetapkan had bulanan untuk setiap kategori. Semak baki dan lihat kategori yang hampir mencapai had." },
] as const;

export default function Home() {
  const demo = getDemoSnapshot();
  return <>
    <a className="skip-link" href="#kandungan">Langkau ke kandungan</a>
    <header className="site-header wrap">
      <Brand />
      <nav className="header-nav" aria-label="Navigasi utama">
        <a className="nav-link" href="#cara">Cara kerja</a>
        <Link className="nav-link" href="/demo">Demo</Link>
        <Link className="button" href="/sign-in">Log masuk <Icon name="arrow" size={16} /></Link>
      </nav>
    </header>
    <main id="kandungan" tabIndex={-1} className="wrap">
      <section className="hero" aria-labelledby="hero-title">
        <Image className="hero-art" src="/senja-kl.webp" alt="" fill sizes="(max-width: 1200px) 100vw, 1280px" preload />
        <div className="hero-copy">
          <p className="hero-label"><span aria-hidden="true" /> Jurnal kewangan peribadi</p>
          <h1 id="hero-title">Kewangan harian,<br /><em>lebih teratur.</em></h1>
          <p className="hero-description">Catat belanja di web atau Telegram. Semak bajet, bil akan datang dan aliran duit setiap bulan.</p>
          <div className="hero-actions">
            <Link className="button button-peach" href="/demo">Teroka demo <Icon name="arrow" /></Link>
            <a className="hero-secondary" href="#cara">Lihat cara ia berfungsi <Icon name="down" size={15} /></a>
          </div>
        </div>
        <p className="art-caption"><Icon name="pin" size={14} /> Kuala Lumpur, Malaysia</p>
      </section>
      <section className="home-section" aria-labelledby="snapshot-heading">
        <div className="section-bar">
          <div><p className="kicker"><span className="sample-dot" /><span>Demo portfolio</span> · Data rekaan</p><h2 id="snapshot-heading">Ringkasan bulanan</h2></div>
          <Link className="inline-link" href="/demo">Lihat demo penuh <Icon name="outward" size={15} /></Link>
        </div>
        <MonthPreview months={demo.trend.map(({ month, income, expense }, index) => ({
          period: month,
          summary: <Summary level={3} period={month} totals={{
            income, expense, net: new Decimal(income).minus(expense).toFixed(2),
            trend: demo.trend.slice(0, index + 1),
          }} />,
        }))} />
      </section>
      <section id="cara" className="home-section how" aria-labelledby="how-title">
        <h2 id="how-title">Tabiat kecil. <em>Gambaran lebih jelas.</em></h2>
        <div className="step-grid">{features.map(({ icon, title, text }) => <article key={icon}>
          <span><Icon name={icon} size={23} /></span><h3>{title}</h3><p>{text}</p>
        </article>)}</div>
        <Link className="button" href="/sign-in">Mulakan dengan GitHub <Icon name="arrow" /></Link>
      </section>
    </main>
    <footer className="site-footer wrap"><Brand /><span>MYR · Malaysia</span></footer>
  </>;
}
