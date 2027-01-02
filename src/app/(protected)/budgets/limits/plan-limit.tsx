"use client";

import { useState } from "react";
import { useTranslations } from "@/components/language";
import { MutationForm } from "@/components/finance/mutation-form";
import { AmountInput, PrivateAmount } from "@/components/finance/privacy";
import { formatMyr } from "@/lib/finance/money";
import type { getBudgetPlan } from "@/lib/finance/dal";

type Limit = Extract<Awaited<ReturnType<typeof getBudgetPlan>>["budgets"][number], { fromPlan: true }>;

export function PlanLimit({ budget }: { budget: Limit }) {
  const t = useTranslations();
  const [follow, setFollow] = useState(budget.follows);
  return <div className="budget-tools">
    <details>
      <summary>{t("Ubah had dan amaran")}</summary>
      <MutationForm operation="updateMonthlyLimit" version={budget.version} label={t("Simpan had")}>
        <input type="hidden" name="categoryId" value={budget.categoryId} />
        <input type="hidden" name="period" value={budget.period} />
        <label>{t("Sumber had")}
          <select name="mode" value={follow ? "follow" : "custom"} onChange={e => setFollow(e.target.value === "follow")}>
            <option value="follow">{t("Ikut peruntukan bulanan")}</option>
            <option value="custom">{t("Had tersendiri")}</option>
          </select>
        </label>
        {!follow && <label>{t("Had (MYR)")}<AmountInput name="limitAmount" inputMode="decimal"
          defaultValue={budget.limitAmount} maxLength={80} required /></label>}
        <label>{t("Ambang amaran (%)")}<input type="number" name="warningAt" min={1} max={99} required defaultValue={budget.warningAt} /></label>
        <p>{t("Peruntukan bulanan")} · <PrivateAmount>{formatMyr(budget.allocation)}</PrivateAmount>.{" "}
          {t("Had ini mengikut tempoh bajet. Mengubah had tidak mengubah peruntukan.")}</p>
      </MutationForm>
    </details>
  </div>;
}
