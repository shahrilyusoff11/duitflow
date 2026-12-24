import { getTranslations } from "@/lib/i18n/server";
import Link from "next/link";

export default async function NotFound() {
  const t = await getTranslations();
  return <main className="auth-screen"><section className="auth-card" aria-labelledby="not-found-title">
    <p className="kicker">{t("HALAMAN TIDAK DITEMUI")}</p>
    <h1 id="not-found-title" className="account-title">{t("Tiada di sini.")}</h1>
    <p className="auth-description">{t("Halaman atau rekod ini tidak tersedia. Semak alamat atau kembali ke halaman utama.")}</p>
    <Link className="button" href="/">{t("Kembali ke halaman utama")}</Link>
    <p><Link className="text-link" href="/demo">{t("Teroka demo baca sahaja")}</Link></p>
  </section></main>;
}
