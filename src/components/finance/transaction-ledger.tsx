import { getTranslations } from "@/lib/i18n/server";
import Link from "next/link";
import { CategoryMark } from "./category-mark";
import { displayDate } from "@/lib/finance/dates";
import { formatMyr } from "@/lib/finance/money";
import type { listTransactions } from "@/lib/finance/dal";
import "./transaction-ledger.css";

export async function TransactionLedger({ rows, query }: { rows: Awaited<ReturnType<typeof listTransactions>>["rows"]; query?: string }) {
  const t = await getTranslations();
  return <div className="transaction-ledger">
    <div className="ledger-columns" aria-hidden="true"><span>{t("Transaksi")}</span><span>{t("Kategori")}</span><span>{t("Tarikh")}</span><span>{t("Amaun")}</span></div>
      <ul className="ledger-list">{rows.map((row) => {
        const income = row.type === "INCOME";
        return <li key={row.id}>
          <Link href={`/transactions/${row.id}${query ? `?${query}` : ""}`} className="ledger-row" data-flow={row.type} aria-labelledby={`record-name-${row.id}`} aria-describedby={`record-category-${row.id} record-date-${row.id} record-amount-${row.id}`}>
            <CategoryMark name={row.categoryName} income={income} />
            <strong id={`record-name-${row.id}`} className="ledger-name">{row.description}</strong>
            <span id={`record-category-${row.id}`} className="ledger-category">{t.category(row.categoryName, row.categoryId)}</span>
            <time id={`record-date-${row.id}`} className="ledger-date" dateTime={row.occurredOn}>{displayDate(row.occurredOn, t.locale)}</time>
            <strong id={`record-amount-${row.id}`} className="ledger-money"><span className="sr-only">{income ? t("Pendapatan") : t("Perbelanjaan")} </span>{income ? "+" : "−"}{formatMyr(row.amount)}</strong>
          </Link>
        </li>;
      })}</ul>
  </div>;
}
