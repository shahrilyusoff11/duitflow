"use client";

import { PrivateAmount, useAmountsHidden } from "@/components/finance/privacy";
import { useTranslations } from "@/components/language";
import { useEffect, useState } from "react";

export type TrendPoint = {
  month: string;
  label: string;
  period: string;
  income: string;
  expense: string;
  incomeHeight: string;
  expenseHeight: string;
  expenseOnlyHeight: string;
};

export function InteractiveTrendPlot({ points, scale, expenseScale }: {
  points: TrendPoint[]; scale: string; expenseScale: string | null;
}) {
  const t = useTranslations();
  const hidden = useAmountsHidden();
  const [spendingOnly, setSpendingOnly] = useState(false);
  const focusedOnExpenses = spendingOnly && expenseScale !== null;
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const activeIndex = points.findIndex((point) => point.month === (hovered ?? focused));
  const active = points[activeIndex];

  useEffect(() => {
    if (!active) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setHovered(null);
        setFocused(null);
      }
    }
    window.addEventListener("keydown", dismiss);
    return () => window.removeEventListener("keydown", dismiss);
  }, [active]);

  return <>
    <figcaption className="trend-controls">
      <span className="legend">
        <span hidden={focusedOnExpenses}>{t("Pendapatan")}</span><span>{t("Perbelanjaan")}</span>
      </span>
      {expenseScale && <label>
        <input type="checkbox" checked={focusedOnExpenses} onChange={(event) => setSpendingOnly(event.target.checked)} />
        {t("Belanja sahaja")}
      </label>}
    </figcaption>
    <div className="chart-frame">
      <div className="plot-scale" aria-hidden="true"><span><PrivateAmount>{focusedOnExpenses ? expenseScale : scale}</PrivateAmount></span><span><PrivateAmount>RM 0</PrivateAmount></span></div>
      <div
        className="plot interactive-plot"
        onPointerLeave={() => setHovered(null)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setFocused(null);
        }}
      >
        {points.map((point) => (
          <button
            key={point.month}
            type="button"
            className="plot-month"
            aria-label={hidden ? point.period : focusedOnExpenses ? t("{0}, perbelanjaan {1}", point.period, point.expense) :
              t("{0}, pendapatan {1}, perbelanjaan {2}", point.period, point.income, point.expense)}
            data-active={point === active}
            onPointerMove={(event) => {
              if (event.pointerType !== "touch" && hovered !== point.month) setHovered(point.month);
            }}
            onFocus={() => setFocused(point.month)}
            onClick={() => setFocused(point.month)}
          >
            <span className="plot-pair" aria-hidden="true">
              <i hidden={focusedOnExpenses} style={{ height: point.incomeHeight }} />
              <i style={{ height: focusedOnExpenses ? point.expenseOnlyHeight : point.expenseHeight }} />
            </span>
            {point.label}
          </button>
        ))}
        {active && (
          <div
            className="plot-values"
            aria-hidden="true"
            style={{ left: `clamp(0px, calc(${(activeIndex + 0.5) / points.length * 100}% - var(--plot-values-width) / 2), calc(100% - var(--plot-values-width)))` }}
          >
            <strong>{active.period}</strong>
            <dl>
              {!focusedOnExpenses && <div><dt>{t("Pendapatan")}</dt><dd><PrivateAmount>{active.income}</PrivateAmount></dd></div>}
              <div><dt>{t("Perbelanjaan")}</dt><dd><PrivateAmount>{active.expense}</PrivateAmount></dd></div>
            </dl>
          </div>
        )}
      </div>
    </div>
  </>;
}
