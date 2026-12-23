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

export const metadata = { title: "Rekod bayaran — DuitFlow" };

export default async function BillPaymentPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageUser();
  const id = idSchema.safeParse((await params).id);
  if (!id.success) notFound();
  const bill = await getBill(user.id, id.data);
  if (!bill?.active) notFound();
  return <>
    <header className="workspace-heading">
      <h1 className="account-title">Rekod bayaran</h1>
      <Link className="inline-link" href="/bills">← Bil dan ansuran</Link>
    </header>
    <div className="detail-layout">
      <section className="account-card record-summary" aria-labelledby="payment-heading">
        <CategoryMark name={bill.categoryName} />
        <h2 id="payment-heading">{bill.name}</h2>
        <strong>{formatMyr(bill.amount)}</strong>
        <dl>
          <div><dt>Tarikh bil</dt><dd><time dateTime={bill.nextDueOn}>{displayDate(bill.nextDueOn)}</time></dd></div>
          <div><dt>Kategori</dt><dd>{bill.categoryName}</dd></div>
          <div><dt>Jadual</dt><dd>{billScheduleLabel(bill)}</dd></div>
        </dl>
      </section>
      <section className="account-card">
        <h2>Semak bayaran</h2>
        <p>Semak amaun dan tarikh bayaran sebenar. Pengesahan ini menambah satu perbelanjaan dan mengemas kini jadual bil.</p>
        <MutationForm operation="recordBillPayment" id={bill.id} version={bill.version} label="Sahkan bayaran">
          <TransactionDetailsFields payment value={{ amount: bill.amount, description: bill.name, occurredOn: todayInMalaysia() }} />
        </MutationForm>
      </section>
    </div>
  </>;
}
