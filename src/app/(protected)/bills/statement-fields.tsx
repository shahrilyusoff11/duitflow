"use client";

import { useState } from "react";
import { useTranslations } from "@/components/language";
import { AmountInput, useAmountsHidden } from "@/components/finance/privacy";
import { displayDate } from "@/lib/finance/dates";
import { formatMyr } from "@/lib/finance/money";

export function StatementFields({ dates }: { dates: { day: string; amount?: string }[] }) {
  const t = useTranslations();
  const hidden = useAmountsHidden();
  const [day, select] = useState(dates[0]?.day ?? "");
  const amount = dates.find((d) => d.day === day)?.amount;
  return (
    <>
      <input type="hidden" name="statementAction" value="set" />
      <label>
        {t("Tarikh bil")}
        <select name={day ? "date" : undefined} value={day} onChange={(e) => select(e.target.value)}>
          {dates.map((d) => (
            <option key={d.day} value={d.day}>
              {displayDate(d.day, t.locale)} ·{" "}
              {d.amount ? (hidden ? t("Penyata") : formatMyr(d.amount)) : t("Anggaran")}
            </option>
          ))}
          {dates.length === 24 && <option value="">{t("Tarikh lain")}</option>}
        </select>
      </label>
      {!day && <input type="date" aria-label={t("Tarikh lain")} required name="date" min={dates[0]?.day} />}
      <label>
        {t("Amaun penyata (MYR)")}
        <AmountInput required key={day} name="amount" inputMode="decimal" defaultValue={amount ?? ""} />
      </label>
      <small>{t("Pilih tarikh mengikut jadual bil. Anggaran bulan lain kekal.")}</small>
    </>
  );
}
