import { getTranslations } from "@/lib/i18n/server";
import Link from "next/link";

export default async function ProtectedNotFound() {
  const t = await getTranslations();
  return <section className="account-card" aria-labelledby="record-not-found-title">
    <p className="kicker">{t("REKOD TIDAK TERSEDIA")}</p>
    <h1 id="record-not-found-title" className="account-title">{t("Rekod tidak ditemui.")}</h1>
    <p>{t("Rekod ini mungkin telah dipadam atau tidak tersedia untuk akaun anda.")}</p>
    <Link className="text-link" href="/transactions">{t("← Semua transaksi")}</Link>
  </section>;
}
