"use client";

import { useState } from "react";
import { Icon } from "@/components/icon";
import { useTranslations } from "@/components/language";
import { displayDate, monthRange } from "@/lib/finance/dates";
import { calendarPeriod, cycleChanges, periodDates, periodDays, regularCycle, suggestCycle, type BudgetCycle, type CycleContext } from "@/lib/finance/budget-period";
import type { MonthlyView } from "@/lib/finance/monthly-plan";

export function suggestedStart(month: string, context: CycleContext) {
  const previous = context.before;
  if (previous?.cycle && previous.end.startsWith(month)) return previous.end;
  if (context.opening?.payday.startsWith(month)) return context.opening.payday;
  return month + "-01";
}

export function CycleFields({ data, cycle, today, arrival, change, confirm, confirmed }: {
  data: MonthlyView; cycle?: BudgetCycle; today: string; arrival?: "today" | "edit";
  change: (cycle?: BudgetCycle) => void; confirm: (checked: boolean) => void; confirmed: boolean;
}) {
  const t = useTranslations();
  const { month, context } = data;
  const usual = regularCycle(month, data.activity.payday, data.draft ? undefined : context);
  const [previous, setPrevious] = useState<BudgetCycle>();
  const range = cycle ?? calendarPeriod(month);
  const { invalid, conflict, review, openingBoundary } = cycleChanges(month, data.draft?.integrated ? data.draft.cycle : undefined, cycle, context);
  const date = (value: string) => displayDate(value, t.locale);
  const label = (value: string) => t.month.format(monthRange(value).start);
  const adjacent = !!Object.keys(review).length;
  return <section className="budget-cycle" id="tempoh" aria-label={t("Tempoh bajet")}>
    <div className="cycle-heading">
      <h3><Icon name="calendar" size={18} />{t("Tempoh bajet")}</h3>
      <div className="cycle-mode">
        <button type="button" aria-pressed={!cycle} onClick={() => {
          if (cycle) { setPrevious(cycle); change(); }
        }}>{t("Bulan kalendar")}</button>
        <button type="button" aria-pressed={!!cycle} onClick={() => {
          if (!cycle) change(previous ?? usual ?? suggestCycle(suggestedStart(month, context)));
        }}>{t("Kitaran gaji")}</button>
      </div>
    </div>
    {usual && (cycle?.start !== usual.start || cycle.end !== usual.end) &&
      <button type="button" className="inline-link" onClick={() => change(usual)}>
        {t("Gunakan tarikh gaji biasa")} · {date(usual.start)} – {date(periodDates(usual).to)}
      </button>}
    {cycle && <>
      {arrival && data.draft?.cycle && today < data.draft.cycle.end && !data.activity.closeChoice &&
      <details className="cycle-arrival" open={arrival === "today"}>
        <summary>{t("Gaji masuk awal?")} · {date(today)}</summary>
        <p>{t("Pilih tarikh yang hendak dikemas kini, kemudian simpan bajet. Rekod gaji secara berasingan.")}</p>
        <button type="button" disabled={today >= cycle.end} onClick={() => change({ ...cycle, start: today })}>{t("Mula hari ini")}</button>
        <button type="button" disabled={today <= cycle.start} onClick={() => change({ ...cycle, end: today })}>{t("Gaji seterusnya hari ini")}</button>
      </details>}
      <div className="cycle-dates">
        <label>{t("Tarikh mula gaji")}<input type="date" min="2000-01-01" max="2100-12-30"
          value={cycle.start} onChange={e => change({ ...cycle, start: e.target.value })} /></label>
        <label>{t("Tarikh gaji seterusnya")}<input type="date" min="2000-01-02" max="2100-12-31"
          value={cycle.end} onChange={e => change({ ...cycle, end: e.target.value })} /></label>
      </div>
      {!invalid && <p><b>{date(range.start)} – {date(periodDates(range).to)} · {t("{0} hari", periodDays(range))}</b>
        <br />{t("Bajet seterusnya bermula pada {0}.", date(range.end))}</p>}
    </>}
    {invalid ? <p role="alert">{t("Pilih tempoh yang meliputi bulan ini. Gaji seterusnya mesti selepas tarikh mula.")}</p>
      : conflict ? <p role="alert">{t("Tempoh bertindih atau telah ditutup. Semak tarikh bajet bersebelahan.")}</p>
      : adjacent && <div className="cycle-affected">
        {((review.before && !context.before?.cycle) || (review.after && !context.after?.cycle)) &&
          <p>{t("Bajet bulan kalendar yang terlibat akan bertukar kepada kitaran gaji.")}</p>}
        {review.before && context.before && <p>{t("Bajet {0} berakhir pada {1}.", label(context.before.month), date(periodDates({ ...context.before, end: range.start }).to))}</p>}
        {review.after && context.after && <p>{t("Bajet {0} bermula pada {1}.", label(context.after.month), date(range.end))}</p>}
        {review.opening && openingBoundary && <p>{t("Baki hingga gaji akan dikira sehingga {0}.", date(periodDates({ ...range, end: openingBoundary }).to))}</p>}
        <label><input type="checkbox" checked={confirmed} onChange={e => confirm(e.target.checked)} />{t("Saya setuju untuk mengemas kini tarikh berkaitan.")}</label>
      </div>}
  </section>;
}
