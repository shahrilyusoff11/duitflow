"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "@/components/language";
import { amountValue } from "@/lib/finance/monthly-draft";
import { formatMyr } from "@/lib/finance/money";
import { PrivateAmount } from "./privacy";

export type Review = { match?: { token: string; reusable: boolean }; billId?: string };
export function PaymentReview({ match, billId }: Review) {
  const t = useTranslations();
  if (billId) return <div className="bill-review">
    <Link className="inline-link" href={"/bills/" + encodeURIComponent(billId) + "/payment"}>{t("Bayar bil ini")}</Link>
    <label><input type="checkbox" required name="reviewedBill" value={billId} /> {t("Simpan sebagai belanja berasingan")}</label>
  </div>;
  if (!match) return null;
  return <label className="bill-review">{t("Amaun dan tarikh yang sama sudah direkod.")}
    <select key={match.token} required name="reviewedMatch" defaultValue="">
      <option disabled value="">{t("Semak transaksi")}</option>
      {match.reusable && <option value={"reuse:" + match.token}>{t("Guna transaksi ini dan ikut kategori bil")}</option>}
      <option value={"new:" + match.token}>{t("Bayaran lain, rekod sekali lagi")}</option>
    </select>
  </label>;
}

// Shared by the bill page and the monthly editor. The native amount field
// keeps its own privacy mask and keyboard behaviour.
export function Settlement({ expected, outstanding, variable=false }: { expected: string; outstanding: string; variable?:boolean }) {
  const t = useTranslations();
  const ref = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState(outstanding);
  useEffect(() => {
    const form = ref.current?.closest("form");
    const input = form?.querySelector<HTMLInputElement>('input[name="amount"]');
    if (!input) return;
    const sync = () => setValue(input.value);
    sync();
    input.addEventListener("input",sync);
    return () => input.removeEventListener("input",sync);
  }, []);
  const delta = amountValue(value)?.minus(outstanding);
  return <div ref={ref} className="bill-review">
    {delta && !delta.isZero() && <label>
      {delta.lt(0) ? t("Kurang daripada bil") : t("Lebih daripada bil")} · <PrivateAmount>{formatMyr(delta.abs().toFixed(2))}</PrivateAmount>
      <select key={delta.lt(0) ? "low" : "high"} required name="settlement" defaultValue="">
        <option disabled value="">{t("Pilih sebab perbezaan")}</option>
        {delta.lt(0) && <option value="discount">{t("Diskaun bulan ini · selesai")}</option>}
        {delta.lt(0) && <option value="partial">{t("Bayaran sebahagian · kekalkan baki")}</option>}
        {!variable && expected === outstanding && <option value="permanent">{t("Harga baharu kekal · ubah bil seterusnya")}</option>}
        <option value="other">{variable?t("Amaun sebenar penyata ini"):t("Lain-lain · selesai untuk bulan ini")}</option>
      </select>
    </label>}
  </div>;
}
