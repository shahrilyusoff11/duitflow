import { StatementFields } from "./statement-fields";
import { WalletSelect } from "@/components/finance/wallet-select";
import { PrivateAmount, AmountInput } from "@/components/finance/privacy";
import { getTranslations } from "@/lib/i18n/server";
import Link from "next/link";
import { requirePageUser } from "@/lib/auth/session";
import { listBills, listCategories } from "@/lib/finance/dal";
import { displayDate, todayInMalaysia } from "@/lib/finance/dates";
import { formatMyr } from "@/lib/finance/money";
import { billScheduleLabel } from "@/lib/finance/bill-schedule";
import { MutationForm } from "@/components/finance/mutation-form";
import { CategorySelect, type Categories } from "@/components/finance/views";
import { CategoryMark } from "@/components/finance/category-mark";
import { WalletMascot } from "@/components/finance/wallet-mascot";
import { Icon } from "@/components/icon";
import "./bills.css";

export async function generateMetadata() {
  const t = await getTranslations();
  return { title: t("Bil dan ansuran — DuitFlow") };
}

type Bill = Awaited<ReturnType<typeof listBills>>[number];

async function BillFields({ categories, today, bill }: { categories: Categories; today: string; bill?: Bill }) {
  const t = await getTranslations();
  const cadenceLabels = { MONTHLY: t("Setiap bulan"), YEARLY: t("Setiap tahun") };
  return <>
    <label>{t("Nama bil")}<input name="name" defaultValue={bill?.name} maxLength={80} required /></label>
    <label>{t("Jenis amaun")}<select name="priceType" defaultValue={bill?.variable?"variable":"fixed"}>
      <option value="fixed">{t("Tetap")}</option><option value="variable">{t("Berubah setiap bulan · PayLater, utiliti")}</option>
    </select></label>
    <label>{t("Amaun (MYR)")}<AmountInput name="amount" inputMode="decimal" defaultValue={bill?.amount} placeholder="RM129.00" maxLength={80} required /></label>
    <small>{t("Untuk bil berubah, masukkan anggaran. Tetapkan amaun sebenar setiap penyata dalam senarai bil.")}</small>
    <CategorySelect categories={categories} value={bill?.categoryId} expenseOnly />
    <WalletSelect initial={bill?.financialAccountId} optional label={t("Dompet pilihan")} />
    <label>{t("Tarikh bil seterusnya")}<input name="nextDueOn" type="date" defaultValue={bill?.nextDueOn ?? today} min="2000-01-01" max={bill?.endsOn ?? "2100-12-31"} required /></label>
    {bill && (bill.paymentLimit || bill.endsOn) ? <input type="hidden" name="cadence" value={bill.cadence} /> : <label className="bill-short-field">{t("Kekerapan")}<select name="cadence" defaultValue={bill?.cadence ?? "MONTHLY"}>
      <option value="MONTHLY">{cadenceLabels.MONTHLY}</option><option value="YEARLY">{cadenceLabels.YEARLY}</option>
    </select></label>}
    <label className="bill-short-field">Status<select name="active" defaultValue={bill?.active === false ? "no" : "yes"}>
      <option value="yes">{t("Aktif")}</option><option value="no">{t("Dijeda")}</option>
    </select></label>
  </>;
}

export default async function BillsPage() {
  const t = await getTranslations();
  const user = await requirePageUser();
  const today = todayInMalaysia();
  const [categories, bills] = await Promise.all([listCategories(user.id), listBills(user.id)]);
  const groups = [
    { id: "tertunggak", title: t("Tertunggak"), rows: bills.filter((bill) => bill.active && bill.nextDueOn < today) },
    { id: "dijadualkan", title: t("Dijadualkan"), rows: bills.filter((bill) => bill.active && bill.nextDueOn >= today) },
    { id: "dijeda", title: t("Dijeda"), rows: bills.filter((bill) => !bill.active && !bill.completed) },
    { id: "selesai", title: t("Selesai"), rows: bills.filter((bill) => bill.completed) },
  ];

  return <>
    <header className="workspace-heading">
      <h1 className="account-title">{t("Bil dan ansuran")}</h1>
      <a className="button" href="#tambah-bil"><Icon name="plus" size={17} />{t("Tambah bil")}</a>
    </header>
    <div className="manage-layout">
      <div className="manage-records" id="senarai">
        {bills.length ? <div className="account-card bill-list">
          {groups.filter((group) => group.rows.length > 0).flatMap((group) => [
            <h2 className="bill-group-heading" key={group.id} id={group.id}>{group.title}</h2>,
            ...group.rows.map((bill) => <section key={bill.id} className="bill-record" aria-label={t("Bil {0}", bill.name)}>
              <div className="bill-record-heading">
                <CategoryMark style={bill} name={bill.categoryName} />
                <div>
                  <h3>{bill.name}</h3>
                  <p>{t.category(bill.categoryName, bill.categoryId)} · {billScheduleLabel(bill, t.language)}</p>
                </div>
                <strong>{bill.variable && <small>{bill.statement?t("Penyata"):t("Anggaran")} · </small>}<PrivateAmount>{formatMyr(bill.statement??bill.amount)}</PrivateAmount>
                  {bill.active && bill.outstanding !== (bill.statement??bill.amount) && <small> · {t("Baki bil")} <PrivateAmount>{formatMyr(bill.outstanding)}</PrivateAmount></small>}
                </strong>
              </div>
              <div className="bill-record-actions">
                <p>{bill.completed ? t("Tarikh bil terakhir") : t("Tarikh bil")} <time dateTime={bill.nextDueOn}>{displayDate(bill.nextDueOn, t.locale)}</time></p>
                {bill.active && <Link data-review-bill={bill.id} className="quiet-button" href={`/bills/${bill.id}/payment`}>{t("Rekod bayaran")} <Icon name="arrow" size={15} /></Link>}
              </div>
              {bill.active && <details className="bill-editor">
                <summary>{bill.variable?t("Penyata dan jadual"):t("Urus jadual")}</summary>
                {bill.variable && <MutationForm operation="statement" id={bill.id} version={bill.version} label={t("Simpan penyata")}>
                  <StatementFields dates={bill.dates} key={bill.version}/>
                </MutationForm>}
                <MutationForm operation="statement" id={bill.id} version={bill.version} label={t("Laksanakan")} destructive>
                  <input type="hidden" name="date" value={bill.nextDueOn}/>
                  <label>{t("Tindakan")}<select name="statementAction" defaultValue="" required>
                    <option value="" disabled>{t("Urus jadual")}</option>
                    {bill.statement && <option value="clear">{t("Kembali kepada anggaran")}</option>}
                    <option value="skip">{t("Langkau tarikh ini tanpa bayaran")}</option>
                    <option value="end">{t("Tamatkan bil atau ansuran")}</option>
                  </select></label>
                </MutationForm>
              </details>}
              <details className="bill-editor">
                <summary>{bill.completed ? t("Urus bil selesai") : t("Ubah bil")}</summary>
                {!bill.completed && <MutationForm operation="updateBill" id={bill.id} version={bill.version}>
                  <BillFields categories={categories} today={today} bill={bill} />
                </MutationForm>}
                <MutationForm operation="deleteBill" id={bill.id} version={bill.version} label={t("Padam bil")} destructive />
              </details>
            </section>),
          ])}
        </div> : <section className="account-card empty-card">
          <WalletMascot mood="resting" />
          <h2>{t("Belum ada bil")}</h2>
          <p>{t("Tambah bil bulanan atau tahunan untuk melihat tarikh bayaran di dashboard.")}</p>
        </section>}
      </div>
      <section className="account-card manage-create bill-create" id="tambah-bil" tabIndex={-1} aria-labelledby="add-bill-heading">
        <h2 id="add-bill-heading"><Icon name="plus" />{t("Tambah bil")}</h2>
        {categories.some((category) => category.transactionType === "EXPENSE") ?
          <MutationForm operation="createBill" label={t("Tambah bil")}><BillFields categories={categories} today={today} /></MutationForm> :
          <p><Link className="text-link" href="/categories">{t("Tambah kategori perbelanjaan dahulu")}</Link></p>}
      </section>
    </div>
  </>;
}
