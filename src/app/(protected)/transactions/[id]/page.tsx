import { PrivateAmount } from "@/components/finance/privacy";
import { getTranslations } from "@/lib/i18n/server";
import { CategoryMark } from "@/components/finance/category-mark";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePageUser } from "@/lib/auth/session";
import { FinanceError, getTransaction, listCategories } from "@/lib/finance/dal";
import { displayDate } from "@/lib/finance/dates";
import { formatMyr } from "@/lib/finance/money";
import { ledgerHref, ledgerQuery, readLedgerFilters } from "@/lib/finance/ledger-links";
import type { SearchParams } from "@/lib/finance/page-params";
import { MutationForm } from "@/components/finance/mutation-form";
import { RecordAssociations } from "@/components/finance/record-panel";
import { TransactionFields } from "@/components/finance/views";

export async function generateMetadata() {
  const t = await getTranslations();
  return { title: t("Butiran transaksi — DuitFlow") };
}

export default async function TransactionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const t = await getTranslations();
  const user = await requirePageUser();
  const { id } = await params;
  let transaction;
  try { transaction = await getTransaction(user.id, id); }
  catch (error) { if (error instanceof FinanceError && error.code === "NOT_FOUND") notFound(); throw error; }
  const categories = await listCategories(user.id);
  const filters = readLedgerFilters(await searchParams);
  const query = filters.success ? ledgerQuery(filters.data) : "";
  const back = filters.success && query ? ledgerHref(filters.data) : null;
  return <>
    <header className="workspace-heading">
      <h1 className="account-title">{t("Butiran transaksi")}</h1>
      <Link className="inline-link" href={back ?? "/transactions#rekod"}>← {back ? t("Kembali ke rekod") : t("Semua transaksi")}</Link>
    </header>
    <div className="detail-layout">
      <section className="account-card record-summary">
        <CategoryMark style={transaction} name={transaction.categoryName} income={transaction.type === "INCOME"} />
        <h2>{transaction.description}</h2>
        <strong data-flow={transaction.type}>{transaction.type === "INCOME" ? "+" : "−"}<PrivateAmount>{formatMyr(transaction.amount)}</PrivateAmount></strong>
        <dl>
          <div><dt>{t("Tarikh")}</dt><dd>{displayDate(transaction.occurredOn, t.locale)}</dd></div>
          <div><dt>{t("Kategori")}</dt><dd>{t.category(transaction.categoryName, transaction.categoryId)}</dd></div>
          <RecordAssociations financialAccountId={transaction.financialAccountId} tags={transaction.tags} />
          <div><dt>{t("Sumber")}</dt><dd>{transaction.source === "WEB" ? "Web" : "Telegram"}</dd></div>
          <div><dt>{t("Dicipta")}</dt><dd><time dateTime={transaction.createdAt}>{new Intl.DateTimeFormat(t.locale, { timeZone: "Asia/Kuala_Lumpur", dateStyle: "medium", timeStyle: "short" }).format(new Date(transaction.createdAt))}</time></dd></div>
        </dl>
      </section>
      <section className="account-card">
        <h2>{t("Ubah transaksi")}</h2>
        <MutationForm operation="updateTransaction" id={transaction.id} version={transaction.updatedAt} label={t("Simpan transaksi")}><TransactionFields categories={categories} value={transaction} /></MutationForm>
        <MutationForm operation="deleteTransaction" id={transaction.id} version={transaction.updatedAt} label={t("Padam transaksi")} destructive ledgerQuery={query} />
      </section>
    </div>
  </>;
}
