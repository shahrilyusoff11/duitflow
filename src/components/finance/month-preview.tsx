"use client";

import { useTranslations } from "@/components/language";
import { useState, type ReactNode } from "react";

export function MonthPreview({ months }: { months: { period: string; summary: ReactNode }[] }) {
  const t = useTranslations();
  const [selected, setSelected] = useState(months.length - 1);
  return <>
    <div className="preview-months" role="group" aria-label={t("Pilih bulan demo")}>
      {months.map(({ period }, index) => {
        const date = new Date(`${period}-01T00:00:00Z`);
        return <button type="button" key={period} aria-pressed={index === selected}
          aria-label={t.month.format(date)} onClick={() => setSelected(index)}>
          {t.shortMonth.format(date)}
        </button>;
      })}
    </div>
    <div aria-live="polite" aria-atomic="true">
      <div key={months[selected].period} className="month-change">{months[selected].summary}</div>
    </div>
  </>;
}
