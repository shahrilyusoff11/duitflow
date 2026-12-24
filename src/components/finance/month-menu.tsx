"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";

const fullMonth = new Intl.DateTimeFormat("ms-MY", { month: "long", year: "numeric", timeZone: "UTC" });
const shortMonth = new Intl.DateTimeFormat("ms-MY", { month: "short", timeZone: "UTC" });
const years = Array.from({ length: 101 }, (_, index) => 2000 + index);

export function MonthMenu({ period, current }: { period: string; current: string }) {
  const [year, setYear] = useState(period.slice(0, 4));
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDetailsElement>(null);
  const label = fullMonth.format(new Date(`${period}-01T00:00:00Z`));

  useEffect(() => {
    if (!open) return;
    function closeOutside(event: Event) {
      if (menu.current && !menu.current.contains(event.target as Node)) menu.current.open = false;
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
    };
  }, [open]);

  function dismiss() {
    if (!menu.current) return;
    menu.current.open = false;
    menu.current.querySelector("summary")?.focus();
  }

  return <details ref={menu} onToggle={(event) => {
    setOpen(event.currentTarget.open);
    if (!event.currentTarget.open) setYear(period.slice(0, 4));
  }} onKeyDown={(event) => {
    if (event.key === "Escape" && open) dismiss();
  }}>
    <summary aria-label={`Pilih bulan, ${label}`}><Icon name="calendar" /><span className="month-change">{label}</span><Icon name="chevron" size={15} /></summary>
    <div className="month-options">
      <label>Tahun
        <select value={year} onChange={(event) => setYear(event.target.value)}>
          {years.map((value) => <option key={value}>{value}</option>)}
        </select>
      </label>
      {Array.from({ length: 12 }, (_, index) => {
        const month = `${year}-${String(index + 1).padStart(2, "0")}`;
        const date = new Date(`${month}-01T00:00:00Z`);
        return <Link key={month} prefetch={false} href={`?month=${month}`} onNavigate={dismiss}
          aria-current={month === period ? "date" : undefined} aria-label={fullMonth.format(date)}>
          {shortMonth.format(date)}
        </Link>;
      })}
      <Link className="current-month" prefetch={false} href={`?month=${current}`} onNavigate={dismiss}>Bulan ini</Link>
    </div>
  </details>;
}
