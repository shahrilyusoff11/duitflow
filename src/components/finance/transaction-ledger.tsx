import { WalletName } from "./wallet-select";
import { getTranslations } from "@/lib/i18n/server";
import { RecordLink } from "./record-panel";
import { PrivateAmount } from "./privacy";
import { CategoryMark } from "./category-mark";
import { displayDate, resolveRelativeDate, todayInMalaysia } from "@/lib/finance/dates";
import { formatMyr } from "@/lib/finance/money";
import type { listTransactions } from "@/lib/finance/dal";
import "./transaction-ledger.css";

export async function TransactionLedger({ rows, query, grouped = false }: {
  rows: Awaited<ReturnType<typeof listTransactions>>["rows"]; query?: string; grouped?: boolean;
}) {
  const t = await getTranslations();
  const now = new Date();
  const today = todayInMalaysia(now);
  const yesterday = resolveRelativeDate("semalam", now);
  const created = new Intl.DateTimeFormat(t.locale, { timeZone: "Asia/Kuala_Lumpur", dateStyle: "medium", timeStyle: "short" });
  return <div className="transaction-ledger" data-grouped={grouped}>
    <ul className="ledger-list">{rows.map((row, index) => {
      const income = row.type === "INCOME";
      const category = t.category(row.categoryName, row.categoryId);
      const repeated = row.description === category && !row.financialAccountId && !row.tags?.length;
      const date = displayDate(row.occurredOn, t.locale);
      const money = (income ? "+" : "−") + formatMyr(row.amount);
      const heading = row.occurredOn === today ? t("Hari ini") : row.occurredOn === yesterday ? t("Semalam") : date;
      return <li key={row.id}>
        {grouped && rows[index - 1]?.occurredOn !== row.occurredOn &&
          <h3 className="ledger-day"><time dateTime={row.occurredOn}>{heading}</time></h3>}
        <RecordLink query={query} row={{
          id: row.id, type: row.type, description: row.description, categoryName: row.categoryName,
          categoryId: row.categoryId, source: row.source, updatedAt: row.updatedAt,
          financialAccountId: row.financialAccountId, tags: row.tags,
          money, date, created: created.format(new Date(row.createdAt)),
        }}>
          <CategoryMark style={row} name={row.categoryName} income={income} />
          <strong id={`record-name-${row.id}`} className="ledger-name">{row.description}</strong>
          <span id={`record-category-${row.id}`} className="ledger-category" data-repeated={repeated}>
            {category}<WalletName id={row.financialAccountId} />{row.tags?.map(tag => " #" + tag)}
          </span>
          <time id={`record-date-${row.id}`} className={grouped ? "sr-only" : "ledger-date"} dateTime={row.occurredOn}>{date}</time>
          <strong id={`record-amount-${row.id}`} className="ledger-money"><span className="sr-only">{income ? t("Pendapatan") : t("Perbelanjaan")} </span><PrivateAmount>{money}</PrivateAmount></strong>
        </RecordLink>
      </li>;
    })}</ul>
  </div>;
}
