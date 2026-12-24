"use client";

import { useTranslations } from "@/components/language";
import Link from "next/link";

export default function ErrorPage({ retry }: { retry: () => void }) {
  const t = useTranslations();
  return <main className="auth-screen"><section className="auth-card" aria-labelledby="error-title">
    <p className="kicker">{t("SAMBUNGAN TERGANGGU")}</p>
    <h1 id="error-title" className="account-title">{t("Ada masalah")}<br /><span>{t("buat sementara.")}</span></h1>
    <p className="auth-description">{t("Kami tidak dapat memuatkan halaman ini. Sila cuba lagi sebentar.")}</p>
    <button className="button" type="button" onClick={retry}>{t("Cuba lagi")}</button>
    <p className="auth-note">{t("Jika masalah berterusan, kembali kemudian. Semak rekod sebelum menghantar semula sebarang perubahan.")}</p>
    <Link className="text-link" href="/">{t("← Kembali ke halaman utama")}</Link>
  </section></main>;
}
