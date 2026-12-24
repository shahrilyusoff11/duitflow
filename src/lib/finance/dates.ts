export function todayInMalaysia(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function parseDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("INVALID_DATE");
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value || value < "2000-01-01" || value > "2100-12-31") throw new Error("INVALID_DATE");
  return date;
}

export function monthRange(month: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error("INVALID_MONTH");
  const start = parseDate(`${month}-01`);
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 1);
  return { start, end };
}

export function shiftMonth(month: string, offset: number): string {
  const date = monthRange(month).start;
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}

// For comparisons only. Keep month-to-date cash flow inclusive of today
// even if the prior month has fewer calendar days.
export function matchedMonthRanges(today: string) {
  const current = monthRange(today.slice(0, 7));
  const previousMonth = shiftMonth(today.slice(0, 7), -1);
  if (previousMonth < "2000-01") return null;
  const previous = monthRange(previousMonth);
  const lastPrevious = new Date(previous.end);
  lastPrevious.setUTCDate(0);
  const days = Math.min(parseDate(today).getUTCDate(), lastPrevious.getUTCDate());
  const through = (start: Date) => {
    const end = new Date(start);
    end.setUTCDate(days + 1);
    return { start, end };
  };
  return { current: through(current.start), previous: through(previous.start), days };
}

export function resolveRelativeDate(expression: "today" | "semalam" | "kelmarin" | "minggu lepas", now = new Date()): string {
  const date = parseDate(todayInMalaysia(now));
  const days = { today: 0, semalam: 1, kelmarin: 2, "minggu lepas": 7 }[expression];
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

export function displayDate(date: string, locale = "ms-MY"): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(parseDate(date));
}
