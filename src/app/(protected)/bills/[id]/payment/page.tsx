import { Settlement } from "@/components/finance/bill-review";
import { WalletSelect } from "@/components/finance/wallet-select";
import { PrivateAmount } from "@/components/finance/privacy";
import { getTranslations } from "@/lib/i18n/server";
import { CategoryMark } from "@/components/finance/category-mark";
import { formatMyr } from "@/lib/finance/money";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePageUser } from "@/lib/auth/session";
import { getBill } from "@/lib/finance/dal";
import { displayDate, todayInMalaysia } from "@/lib/finance/dates";
import { idSchema } from "@/lib/finance/validation";
import { billScheduleLabel } from "@/lib/finance/bill-schedule";
import { MutationForm } from "@/components/finance/mutation-form";
import { TransactionDetailsFields } from "@/components/finance/views";

export async function generateMetadata() {
  const t = await getTranslations();
  return { title: t("Rekod bayaran — DuitFlow") };
}

export default async function BillPaymentPage({ params }: { params: Promise<{ id: string }> }) {
  const t = await getTranslations();
  const user = await requirePageUser();
  const id = idSchema.safeParse((await params).id);
  if (!id.success) notFound();
  const bill = await getBill(user.id, id.data);
  if (!bill?.active) notFound();
  return <>
    <header className="workspace-heading">
      <h1 className="account-title">{t("Rekod bayaran")}</h1>
      <Link className="inline-link" href="/bills">{t("← Bil dan ansuran")}</Link>
    </header>
    <div className="detail-layout">
      <section className="account-card record-summary" aria-labelledby="payment-heading">
        <CategoryMark style={bill} name={bill.categoryName} />
        <h2 id="payment-heading">{bill.name}</h2>
        <strong><PrivateAmount>{formatMyr(bill.amount)}</PrivateAmount></strong>
        <dl>
          <div><dt>{t("Tarikh bil")}</dt><dd><time dateTime={bill.nextDueOn}>{displayDate(bill.nextDueOn, t.locale)}</time></dd></div>
          <div><dt>{t("Kategori")}</dt><dd>{t.category(bill.categoryName, bill.categoryId)}</dd></div>
          <div><dt>{t("Jadual")}</dt><dd>{billScheduleLabel(bill, t.language)}</dd></div>
        </dl>
      </section>
      <section className="account-card">
        <h2>{t("Semak bayaran")}</h2>
        <p>{t("Semak amaun dan tarikh bayaran sebenar. Pengesahan ini menambah satu perbelanjaan dan mengemas kini jadual bil.")}</p>
        <MutationForm operation="recordBillPayment" id={bill.id} version={bill.version} label={t("Sahkan bayaran")}>
          <WalletSelect initial={bill.financialAccountId} />
          <TransactionDetailsFields payment value={{ amount: bill.outstanding, description: bill.name, occurredOn: todayInMalaysia() }} />
          <Settlement variable={bill.variable} expected={bill.amount} outstanding={bill.outstanding} />
        </MutationForm>
      </section>
    </div>
  </>;
}
