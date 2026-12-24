"use client";

import { PrivateAmount, useAmountsHidden } from "@/components/finance/privacy";
import { useTranslations } from "@/components/language";
import { useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icon";

type Day = { date: string; label: string; count: number; amount: string; share: string; href: string };

export function SpendingCalendar({ days, peakDate, offset }: {
  days: (Day | null)[]; peakDate: string; offset: number;
}) {
  const t = useTranslations();
  const hidden = useAmountsHidden();
  const [date, setDate] = useState(peakDate);
  const selected = days.find((day) => day?.date === date) ?? days.find((day) => day?.date === peakDate);
  if (!selected) return null;
  return <div className="calendar-body">
    <fieldset>
      <legend>{t("Pilih tarikh untuk melihat jumlah perbelanjaan.")}</legend>
      <div className="calendar-grid">
        {[t("Isn"), t("Sel"), t("Rab"), t("Kha"), t("Jum"), t("Sab"), t("Ahd")].map((label) =>
          <span key={label} aria-hidden="true">{label}</span>)}
        {days.map((day, index) => {
          const style = index === 0 ? { gridColumnStart: offset + 1 } : undefined;
          return day ? <label key={index} style={style}>
            <input type="radio" name="spending-day" className="sr-only" checked={selected.date === day.date}
              onChange={() => setDate(day.date)} aria-label={hidden ? day.label : `${day.label}, ${day.amount}`} />
            {index + 1}<i style={{ width: day.share }} />
          </label> : <span key={index} style={style} aria-hidden="true">{index + 1}</span>;
        })}
      </div>
    </fieldset>
    <div className="calendar-selection">
      <div aria-live="polite" aria-atomic="true">
        <span>{selected.date === peakDate ? t("Perbelanjaan tertinggi") : t("Perbelanjaan harian")}</span>
        <strong><PrivateAmount>{selected.amount}</PrivateAmount></strong>
        <time dateTime={selected.date}>{selected.label}</time> · {selected.count} {t("rekod", selected.count)}
      </div>
      <Link className="activity-link" prefetch={false} href={selected.href}>{t("Lihat rekod")} <Icon name="arrow" size={16} /></Link>
    </div>
  </div>;
}
