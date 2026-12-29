import { getTranslations } from "@/lib/i18n/server";
import Image from "next/image";
import Link from "next/link";
import { Brand } from "@/components/brand";
import { LanguageToggle } from "@/components/language";
import { ThemeToggle } from "@/components/theme-toggle";
import { Icon } from "@/components/icon";
import { Summary } from "@/components/finance/summary";
import { WalletMascot } from "@/components/finance/wallet-mascot";
import { MonthPreview } from "@/components/finance/month-preview";
import { InstallApp } from "@/components/install-app";
import { Decimal, formatMyr } from "@/lib/finance/money";
import { getDemoSnapshot } from "@/lib/demo/snapshot";
import "./landing.css";

export default async function Home() {
  const t = await getTranslations();
  const questions = [
    [t("Boleh cuba tanpa akaun?"), t("Boleh. Demo memaparkan rekod rekaan yang boleh anda terokai tanpa log masuk. Gunakan akaun GitHub untuk menyimpan rekod sendiri.")],
    [t("Perlu sambungkan akaun bank?"), t("Tidak. Anda sendiri yang merekodkan pendapatan dan perbelanjaan. DuitFlow tidak mengakses akaun bank anda atau membuat bayaran.")],
    [t("Adakah Telegram wajib?"), t("Tidak. Anda boleh mengurus semua transaksi, bajet dan bil di web. Jika anda lebih suka mencatat melalui chat, pautkan bot di Tetapan.")],
    [t("Bagaimana anggaran harian dikira?"), t("Untuk bajet bersepadu, DuitFlow mengambil kira duit yang sudah diterima dan memperuntukkan wang untuk komitmen, belanja fleksibel dan simpanan. Baki selamat dibahagi dengan bilangan hari hingga akhir bulan, termasuk hari ini.")],
    [t("Boleh mula di tengah bulan?"), t("Boleh. Masukkan baki hari ini dan tarikh gaji seterusnya untuk menganggarkan belanja harian selepas menolak bil dan wang yang ingin diketepikan.")],
    [t("Bila AI digunakan?"), t("Jika tersedia untuk akaun anda, AI hanya digunakan selepas anda memberikan persetujuan di Tetapan. Anda boleh mencatat belanja dan menyemak bajet tanpa AI.")],
    [t("Bagaimana bil berulang dikira?"), t("Bil yang dijadualkan muncul dalam senarai bil akan datang. Amaun hanya dikira sebagai perbelanjaan selepas anda mengesahkan rekod bayaran.")],
  ];
  const demo = getDemoSnapshot(t.language);
  const wallet = demo.wallets[1];
  const features = [
    { icon: "calendar", title: t("Susun bajet bulanan"), text: t("Asingkan gaji untuk bil, belanja harian dan simpanan. Bandingkan jumlah yang dirancang dengan belanja sebenar."),
      label: demo.budgets[0].categoryName, value: formatMyr(demo.budgets[0].remaining), detail: t("Baki bajet"), href: "/demo#bajet" },
    { icon: "wallet", title: t("Jejak setiap dompet"), text: t("Rekod tunai, akaun bank dan e-dompet secara manual dengan Multi-Wallet. Pecah bil dengan rakan dan semak baki hutang."),
      label: wallet.name, value: formatMyr(wallet.balance), detail: t("Baki dompet"), href: "/demo#perancangan" },
    { icon: "chart", title: t("Tutup bulan"), text: t("Rekod lebihan ke dalam tabung. Semak belanja mengikut projek, bandingkan laporan tahunan atau eksport rekod ke CSV."),
      label: t("Pendapatan bersih"), value: formatMyr(demo.annual.net), detail: t("Laporan tahunan") + " · 2026", href: "/demo#analisis" },
  ] as const;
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
          <h1 id="hero-title">{t("Dari hari gaji")} <br /><em>{t("hingga hujung")} <span>{t("bulan.")}
            <svg viewBox="0 0 300 24" preserveAspectRatio="none" aria-hidden="true">
              <path d="M2 19C42 5 183-5 280 7Q301 11 293 14C192 7 103 14 20 22Q-3 25 2 19Z" fill="currentColor"/>
            </svg>
          </span></em></h1>
          <p>{t("Rancang bajet, urus komitmen dan lihat berapa yang boleh anda belanjakan setiap hari. Catat belanja di web atau Telegram.")}</p>
          <div className="hero-actions">
            <Link className="button" href="/demo">{t("Teroka demo")} <Icon name="arrow" size={22} /></Link>
            <Link className="hero-secondary" href="/sign-in">{t("Mula sekarang")}<Icon name="outward" size={19} /></Link>
          </div>
        </div>
        <Image className="hero-art" src="/wallet.png" alt="" width={1452} height={1083} sizes="(max-width: 760px) 80vw, (max-width: 1350px) 42vw, 555px" preload />
      </section>

      <section id="ringkasan" className="preview-band" aria-labelledby="snapshot-heading">
        <div className="wrap preview-layout">
          <div className="preview-title">
            <h2 id="snapshot-heading">{t("Ringkasan bulanan")}</h2>
            <span className="demo-label">{t("Data rekaan")}</span>
          </div>
          <MonthPreview months={demo.trend.map(({ month, income, expense }, index) => ({
            period: month,
            summary: <>
              {month === demo.period && <Link className="preview-safe" href="/demo#ringkasan">
                <Icon name="calendar" size={22} />
                <span>{t("Baki selamat dibelanjakan")} <b>{formatMyr(demo.plan.safe)}</b></span>
                <span><strong>{formatMyr(demo.plan.daily)}</strong> {t("sehari hingga akhir bulan")}</span>
                <Icon name="arrow" size={21} />
              </Link>}
              <Summary level={3} period={month} totals={{
                income, expense, net: new Decimal(income).minus(expense).toFixed(2),
                trend: demo.trend.slice(0, index + 1),
              }} />
            </>,
          }))} />
          <div className="preview-footer">
            <span>{t("Jun – Nov 2026")}</span>
            <Link className="inline-link" href="/demo">{t("Lihat demo penuh")} <Icon name="outward" /></Link>
          </div>
        </div>
      </section>
      <section id="cara" className="how wrap" aria-labelledby="how-title">
        <h2 id="how-title">{t("Satu gaji,")} <em>{t("banyak tujuan.")}</em></h2>
        <div className="step-grid">{features.map(({ icon, title, text, label, value, detail, href }) => <article key={icon}>
          <span><Icon name={icon} size={28} /></span>
          <h3>{title}</h3><p>{text}</p>
          <Link href={href}>
            <small>{detail}<Icon name="outward" size={16} /></small>
            <span>{label}<b>{value}</b></span>
          </Link>
        </article>)}</div>
      </section>
      <section className="chat-example wrap" aria-labelledby="chat-title">
        <div className="chat-copy">
          <span><Icon name="chat" size={21} /> Telegram</span>
          <h2 id="chat-title">{t("Baru lepas makan?")} {t("Terus catat.")}</h2>
          <p>{t("Taip dalam chat peribadi dan semak butiran sebelum tekan Sahkan. Anda juga boleh tanya berapa banyak yang sudah dibelanjakan.")}</p>
          <p>{t("Telegram ialah pilihan. Semua rekod juga boleh diurus di web.")}</p>
        </div>
        <figure className="sample-thread">
          <figcaption>{t("Contoh perbualan")}</figcaption>
          <p>{t("Tadi makan nasi ayam RM12.50")}</p>
          <p><b>DuitFlow</b>{t("Nasi ayam · Makanan · RM 12.50")}<small>{t("Semak dan tekan Sahkan untuk simpan.")}</small></p>
          <span><Icon name="check" size={14} />{t("Anda menekan Sahkan")}</span>
          <p>{t("Bulan ni dah belanja berapa?")}</p>
          <p><b>DuitFlow</b>{t("Anda dah belanja {0} bulan ini.", formatMyr(demo.expense))}</p>
        </figure>
      </section>
      <div className="wrap"><InstallApp /></div>
      <section id="soalan" className="faq wrap" aria-labelledby="faq-title">
        <h2 id="faq-title">{t("Soalan lazim")}</h2>
        <div>{questions.map(([question, answer]) =>
          <details key={question}><summary>{question}<Icon name="plus" size={22} /></summary><p>{answer}</p></details>
        )}</div>
      </section>
      <section className="home-start wrap" aria-labelledby="start-title">
        <WalletMascot mood="welcome" />
        <div><h2 id="start-title">{t("Mula dengan satu catatan.")}</h2>
          <Link className="inline-link" href="/demo">{t("Teroka demo baca sahaja")} <Icon name="outward" /></Link>
        </div>
        <Link className="button button-dark" href="/sign-in">{t("Mulakan dengan GitHub")} <Icon name="arrow" /></Link>
      </section>
    </main>
    <footer className="site-footer wrap"><Brand /><span>MYR · Malaysia</span></footer>
  </>;
}
