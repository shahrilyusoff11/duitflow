import Link from "next/link";
import { requirePageUser } from "@/lib/auth/session";
import { listCategories, listTransactions } from "@/lib/finance/dal";
import { displayDate, shiftMonth, todayInMalaysia } from "@/lib/finance/dates";
import { ledgerHref, ledgerQuery, monthDates, readLedgerFilters } from "@/lib/finance/ledger-links";
import { formatMyr } from "@/lib/finance/money";
import { invalidFiltersMessage, type SearchParams } from "@/lib/finance/page-params";
import { MutationForm } from "@/components/finance/mutation-form";
import { TransactionFields } from "@/components/finance/views";
import { TypeCategoryFields } from "@/components/finance/type-category-fields";
import { TransactionLedger } from "@/components/finance/transaction-ledger";
import { WalletMascot } from "@/components/finance/wallet-mascot";
import { Icon } from "@/components/icon";
import "./transactions.css";

export const metadata = { title: "Transaksi — DuitFlow" };

export default async function TransactionsPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await requirePageUser();
  const parsed = readLedgerFilters(await searchParams);
  if (!parsed.success) return <p role="alert">{invalidFiltersMessage} <Link className="text-link" href="/transactions">Tetapkan semula</Link></p>;
  const filters = parsed.data;
  const [categories, result] = await Promise.all([listCategories(user.id), listTransactions(user.id, filters)]);
  const category = categories.find((row) => row.id === filters.categoryId);
  if (filters.categoryId && (!category || (filters.type && category.transactionType !== filters.type))) {
    return <p role="alert">{invalidFiltersMessage} <Link className="text-link" href="/transactions">Tetapkan semula</Link></p>;
  }
  const { from, to, type, search } = filters;
  const dateLabel = from && to ? (from === to ? displayDate(from) : `${displayDate(from)} – ${displayDate(to)}`)
    : from ? `Dari ${displayDate(from)}` : to ? `Hingga ${displayDate(to)}` : "";
  const active = [
    { key: "date", label: dateLabel, clear: { from: undefined, to: undefined } },
    { key: "type", label: type === "INCOME" ? "Pendapatan" : type === "EXPENSE" ? "Perbelanjaan" : "", clear: { type: undefined } },
    { key: "category", label: category?.name, clear: { categoryId: undefined } },
    { key: "search", label: search && `“${search}”`, clear: { search: undefined } },
  ].filter((entry) => entry.label);
  const today = todayInMalaysia();
  const month = today.slice(0, 7);
  const ranges = [
    { label: "Hari ini", from: today, to: today },
    { label: "Bulan ini", ...monthDates(month) },
    { label: "Bulan lalu", ...monthDates(shiftMonth(month, -1)) },
  ];
  const direction = type ?? category?.transactionType;
  return <>
    <header className="workspace-heading transactions-title"><h1 className="account-title">Transaksi</h1><a className="button" href="#tambah"><Icon name="plus" size={16} />Tambah transaksi</a></header>
    <div className="transactions-layout">
      <section className="transaction-records" id="rekod" tabIndex={-1} aria-labelledby="records-heading">
        <header className="records-heading"><h2 id="records-heading">Rekod anda</h2><span>{result.total} rekod{result.total > result.pageSize && " · semua halaman"}</span></header>
        {active.length > 0 && <div className="active-filters">
          {active.map(({ key, label, clear }) =>
            <Link key={key} prefetch={false} aria-label={`Buang penapis ${label}`}
              href={ledgerHref({ ...filters, ...clear, page: 1 })}>{label} <span aria-hidden="true">×</span></Link>)}
          {active.length > 1 && <Link className="clear-filters" href="/transactions#rekod">Kosongkan penapis</Link>}
        </div>}
        <details className="record-filters" key={ledgerQuery(filters)}>
          <summary><Icon name="search" size={17} />Cari dan tapis <Icon name="chevron" size={15} /></summary>
          <div className="date-presets">{ranges.map(({ label, from, to }) =>
            <Link key={label} prefetch={false} href={ledgerHref({ ...filters, from, to, page: 1 })}>{label}</Link>
          )}</div>
          <form className="filter-form" method="get" action="/transactions#rekod">
            <label className="record-search">Cari keterangan<input name="search" type="search" placeholder="Contoh: Petrol" defaultValue={filters.search} maxLength={100} /></label>
            <TypeCategoryFields categories={categories} initialType={filters.type ?? ""} initialCategory={filters.categoryId} filter />
            <label>Dari<input name="from" type="date" defaultValue={filters.from} /></label>
            <label>Hingga<input name="to" type="date" defaultValue={filters.to} /></label>
            <div className="filter-actions"><button className="button">Tapis</button><Link className="inline-link" href="/transactions#rekod">Tetapkan semula</Link></div>
          </form>
        </details>
        {result.total > 0 && <dl className="ledger-totals" aria-label="Jumlah bagi semua rekod sepadan">
          {direction !== "EXPENSE" && <div><dt>Pendapatan</dt><dd>{formatMyr(result.income)}</dd></div>}
          {direction !== "INCOME" && <div><dt>Perbelanjaan</dt><dd>{formatMyr(result.expense)}</dd></div>}
          {!direction && <div><dt>Pendapatan bersih</dt><dd>{formatMyr(result.net)}</dd></div>}
        </dl>}
        {result.rows.length ? <TransactionLedger rows={result.rows} query={ledgerQuery(filters)} /> :
          <div className="records-empty">
            <WalletMascot mood={result.total || active.length ? "searching" : "welcome"} />
            <p>{result.total ? "Tiada rekod pada halaman ini." : active.length ? "Tiada transaksi sepadan dengan penapis anda." : "Belum ada transaksi. Mulakan dengan catatan pertama anda."}</p>
            {result.total > 0 ? <Link className="text-link" href={ledgerHref({ ...filters, page: 1 })}>Halaman pertama</Link> :
              active.length > 0 && <Link className="text-link" href="/transactions#rekod">Papar semua transaksi</Link>}
          </div>}
        {(result.page > 1 || result.total > result.pageSize) && <nav className="records-pages" aria-label="Halaman transaksi">
          <span>Halaman {result.page}</span>
          {result.page > 1 && <Link href={ledgerHref({ ...filters, page: result.page - 1 })}>Sebelumnya</Link>}
          {result.page * result.pageSize < result.total && <Link href={ledgerHref({ ...filters, page: result.page + 1 })}>Seterusnya</Link>}
        </nav>}
      </section>
      <section className="transaction-entry" id="tambah" tabIndex={-1} aria-labelledby="entry-heading">
        <header><span className="entry-icon"><Icon name="plus" size={20} /></span><h2 id="entry-heading">Tambah transaksi</h2></header>
        {categories.length ? <MutationForm operation="createTransaction" label="Tambah transaksi"><TransactionFields categories={categories} /></MutationForm> :
          <p className="entry-no-categories"><Link className="text-link" href="/categories">Tambah kategori dahulu</Link></p>}
        <a className="inline-link back-records" href="#rekod">Lihat rekod <Icon name="down" size={16} /></a>
      </section>
    </div>
  </>;
}
