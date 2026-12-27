import Link from "next/link";
import { getTranslations } from "@/lib/i18n/server";

export default async function Unavailable() {
  const t = await getTranslations();
  return <section className="account-card">
    <h1 className="account-title">{t("Tiada di sini.")}</h1>
    <p>{t("Halaman atau rekod ini tidak tersedia. Semak alamat atau kembali ke halaman utama.")}</p>
    <Link href="/dashboard" className="text-link">← Dashboard</Link>
  </section>;
}
