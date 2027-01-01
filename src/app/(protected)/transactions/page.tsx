import { redirect } from "next/navigation";
import { WalletSelect } from "@/components/finance/wallet-select";
import { PrivateAmount } from "@/components/finance/privacy";
import { getTranslations } from "@/lib/i18n/server";
import Link from "next/link";
import { requirePageUser } from "@/lib/auth/session";
import { getWalletOptions } from "@/lib/finance/wallets";
import { listEntryCategories, listTransactions } from "@/lib/finance/dal";
import { displayDate, shiftMonth, todayInMalaysia } from "@/lib/finance/dates";
import { ledgerHref, ledgerQuery, monthDates, readLedgerFilters } from "@/lib/finance/ledger-links";
import { formatMyr } from "@/lib/finance/money";
import { invalidFiltersMessage, type SearchParams } from "@/lib/finance/page-params";
import { MutationForm } from "@/components/finance/mutation-form";
import { TransactionFields } from "@/components/finance/views";
import { TypeCategoryFields } from "@/components/finance/type-category-fields";
import { TransactionLedger } from "@/components/finance/transaction-ledger";
import { UndoDelete } from "@/components/finance/undo-delete";
import { WalletMascot } from "@/components/finance/wallet-mascot";
import { Icon } from "@/components/icon";
import "./transactions.css";

export async function generateMetadata() {
  const t = await getTranslations();
  return { title: t("Transaksi — DuitFlow") };
}

export default async function TransactionsPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations();
  const user = await requirePageUser();
  const parsed = readLedgerFilters(await searchParams);
  if (!parsed.success) return <p role="alert">{t(invalidFiltersMessage)} <Link className="text-link" href="/transactions">{t("Tetapkan semula")}</Link></p>;
  const filters = parsed.data;
  const wallet = filters.walletId ? (await getWalletOptions(user.id)).choices.find(w => w.id === filters.walletId) : null;
  if (filters.walletId && !wallet) return <p role="alert">{t(invalidFiltersMessage)} <Link href="/transactions">{t("Tetapkan semula")}</Link></p>;
  const [categories, result] = await Promise.all([listEntryCategories(user.id), listTransactions(user.id, filters)]);
  const pages=Math.max(1,Math.ceil(result.total/result.pageSize));
  if(result.page>pages)redirect(ledgerHref({...filters,page:pages}));
  const category = categories.find((row) => row.id === filters.categoryId);
  if (filters.categoryId && (!category || (filters.type && category.transactionType !== filters.type))) {
    return <p role="alert">{t(invalidFiltersMessage)} <Link className="text-link" href="/transactions">{t("Tetapkan semula")}</Link></p>;
  }
  const { from, to, type, search } = filters;
  const dateLabel = from && to ? (from === to ? displayDate(from, t.locale) : `${displayDate(from, t.locale)} – ${displayDate(to, t.locale)}`)
    : from ? t("Dari {0}", displayDate(from, t.locale)) : to ? t("Hingga {0}", displayDate(to, t.locale)) : "";
  const active = [
    { key: "wallet", label: wallet?.name, clear: { walletId: undefined } },
    { key: "tag", label: filters.tag && `#${filters.tag}`, clear: { tag: undefined } },
    { key: "date", label: dateLabel, clear: { from: undefined, to: undefined } },
    { key: "type", label: type === "INCOME" ? t("Pendapatan") : type === "EXPENSE" ? t("Perbelanjaan") : "", clear: { type: undefined } },
    { key: "category", label: category && t.category(category.name, category.id), clear: { categoryId: undefined } },
    { key: "search", label: search && `“${search}”`, clear: { search: undefined } },
  ].filter((entry) => entry.label);
  const today = todayInMalaysia();
  const month = today.slice(0, 7);
  const ranges = [
    { label: t("Hari ini"), from: today, to: today },
    { label: t("Bulan ini"), ...monthDates(month) },
    { label: t("Bulan lalu"), ...monthDates(shiftMonth(month, -1)) },
  ];
  const direction = type ?? category?.transactionType;
  return <>
    <header className="workspace-heading"><h1 className="account-title">{t("Transaksi")}</h1></header>
    <div className="transactions-layout">
      <section className="transaction-records" id="rekod" tabIndex={-1} aria-labelledby="records-heading">
        <UndoDelete undo={result.undo} />
        <header className="records-heading"><h2 id="records-heading">{t("Rekod anda")}</h2><span>{result.total} {t("rekod", result.total)}{result.total > result.pageSize && t(" · semua halaman")}</span></header>
        {active.length > 0 && <div className="active-filters">
          {active.map(({ key, label, clear }) =>
            <Link key={key} prefetch={false} aria-label={t("Buang penapis {0}", label)}
              href={ledgerHref({ ...filters, ...clear, page: 1 })}>{label} <span aria-hidden="true">×</span></Link>)}
          {active.length > 1 && <Link className="clear-filters" href="/transactions#rekod">{t("Kosongkan penapis")}</Link>}
        </div>}
        <details className="record-filters" key={ledgerQuery(filters)}>
          <summary><Icon name="search" size={17} />{t("Cari dan tapis")} <Icon name="chevron" size={15} /></summary>
          <div className="date-presets">{ranges.map(({ label, from, to }) =>
            <Link key={label} prefetch={false} href={ledgerHref({ ...filters, from, to, page: 1 })}>{label}</Link>
          )}</div>
          <form className="filter-form" method="get" action="/transactions#rekod">
            <label className="record-search">{t("Cari keterangan")}<input name="search" type="search" placeholder={t("Contoh: Petrol")} defaultValue={filters.search} maxLength={100} /></label>
            <TypeCategoryFields categories={categories} initialType={filters.type ?? ""} initialCategory={filters.categoryId} filter />
            <WalletSelect filter initial={filters.walletId} />
            <label>{t("Projek & tag")}<input name="tag" defaultValue={filters.tag} maxLength={40} /></label>
            <label>{t("Dari")}<input name="from" type="date" defaultValue={filters.from} /></label>
            <label>{t("Hingga")}<input name="to" type="date" defaultValue={filters.to} /></label>
            <div className="filter-actions"><button className="button">{t("Tapis")}</button><Link className="inline-link" href="/transactions#rekod">{t("Tetapkan semula")}</Link></div>
          </form>
        </details>
        {result.total > 0 && <dl className="ledger-totals" aria-label={t("Jumlah bagi semua rekod sepadan")}>
          {direction !== "EXPENSE" && <div><dt>{t("Pendapatan")}</dt><dd><PrivateAmount>{formatMyr(result.income)}</PrivateAmount></dd></div>}
          {direction !== "INCOME" && <div><dt>{t("Perbelanjaan")}</dt><dd><PrivateAmount>{formatMyr(result.expense)}</PrivateAmount></dd></div>}
          {!direction && <div><dt>{t("Pendapatan bersih")}</dt><dd><PrivateAmount>{formatMyr(result.net)}</PrivateAmount></dd></div>}
        </dl>}
        {result.rows.length ? <TransactionLedger grouped rows={result.rows} query={ledgerQuery(filters)} /> :
          <div className="records-empty">
            <WalletMascot mood={result.total || active.length ? "searching" : "welcome"} />
            <p>{result.total ? t("Tiada rekod pada halaman ini.") : active.length ? t("Tiada transaksi sepadan dengan penapis anda.") : <>
              <span className="desktop-only">{t("Belum ada transaksi. Mulakan dengan catatan pertama anda.")}</span>
              <span className="mobile-only">{t("Belum ada transaksi. Tekan + di bawah untuk catatan pertama anda.")}</span>
            </>}</p>
            {result.total > 0 ? <Link className="text-link" href={ledgerHref({ ...filters, page: 1 })}>{t("Halaman pertama")}</Link> :
              active.length > 0 && <Link className="text-link" href="/transactions#rekod">{t("Papar semua transaksi")}</Link>}
          </div>}
        {(result.page > 1 || result.total > result.pageSize) && <nav className="records-pages" aria-label={t("Halaman transaksi")}>
          <span>{t("Halaman {0} daripada {1}",result.page,pages)} · {(result.page-1)*result.pageSize+1}–{Math.min(result.total,result.page*result.pageSize)} / {result.total}</span>
          {result.page > 1 && <Link href={ledgerHref({ ...filters, page: result.page - 1 })}>{t("Sebelumnya")}</Link>}
          {result.page * result.pageSize < result.total && <Link href={ledgerHref({ ...filters, page: result.page + 1 })}>{t("Seterusnya")}</Link>}
        </nav>}
      </section>
      <section className="transaction-entry desktop-only" id="tambah" tabIndex={-1} aria-labelledby="entry-heading">
        <header><span className="entry-icon"><Icon name="plus" size={20} /></span><h2 id="entry-heading">{t("Tambah transaksi")}</h2></header>
        {categories.length ? <MutationForm operation="createTransaction" label={t("Tambah transaksi")}><TransactionFields categories={categories} /></MutationForm> :
          <p className="entry-no-categories"><Link className="text-link" href="/categories">{t("Tambah kategori dahulu")}</Link></p>}
      </section>
    </div>
  </>;
}
