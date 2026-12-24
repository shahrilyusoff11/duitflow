"use client";

import { useState, type ReactNode } from "react";

const shortMonth = new Intl.DateTimeFormat("ms-MY", { month: "short", timeZone: "UTC" });
const longMonth = new Intl.DateTimeFormat("ms-MY", { month: "long", year: "numeric", timeZone: "UTC" });

export function MonthPreview({ months }: { months: { period: string; summary: ReactNode }[] }) {
  const [selected, setSelected] = useState(months.length - 1);
  return <>
    <div className="preview-months" role="group" aria-label="Pilih bulan demo">
      {months.map(({ period }, index) => {
        const date = new Date(`${period}-01T00:00:00Z`);
        return <button type="button" key={period} aria-pressed={index === selected}
          aria-label={longMonth.format(date)} onClick={() => setSelected(index)}>
          {shortMonth.format(date)}
        </button>;
      })}
    </div>
    <div aria-live="polite" aria-atomic="true">
      <div key={months[selected].period} className="month-change">{months[selected].summary}</div>
    </div>
  </>;
}
