import { displayDate, monthRange, parseDate } from "./dates";

// The next payday belongs to the following budget. All DB ranges are [start, end).
export type BudgetCycle = { start: string; end: string };
export const isoDay = (date: Date) => date.toISOString().slice(0, 10);

export function calendarPeriod(month: string): BudgetCycle {
  const { start, end } = monthRange(month);
  return { start: isoDay(start), end: isoDay(end) };
}

export function storedCycle(plan: { cycleStart: Date | null; cycleEnd: Date | null }) {
  return plan.cycleStart && plan.cycleEnd ? { start: isoDay(plan.cycleStart), end: isoDay(plan.cycleEnd) } : undefined;
}

export function validCycle(month: string, cycle: BudgetCycle) {
  const calendar = calendarPeriod(month);
  try {
    return parseDate(cycle.start) < parseDate(cycle.end) && cycle.start < calendar.end && cycle.end > calendar.start;
  } catch { return false; }
}

export function inPeriod(range: BudgetCycle, day?: string | null) {
  return !!day && day >= range.start && day < range.end;
}

export function periodDays(range: BudgetCycle) {
  return (Date.parse(range.end) - Date.parse(range.start)) / 86400000;
}

// The first cycle can be visible while the opening balance runs down.
// On payday itself the dashboard moves on to the new cycle.
export function approachingPayday(cycle: BudgetCycle, today: string) {
  const payday = today < cycle.start ? cycle.start : cycle.end;
  const days = periodDays({ start: today, end: payday });
  return days >= 1 && days <= 3 ? payday : null;
}

export function periodDates(range: BudgetCycle) {
  const last = new Date(range.end + "T00:00:00Z");
  last.setUTCDate(last.getUTCDate() - 1);
  return { from: range.start, to: isoDay(last) };
}

// A budget label already supplies its year. Show any different year explicitly.
export function displayCycleDates(cycle: BudgetCycle, locale: string, budgetMonth?: string) {
  const { from, to } = periodDates(cycle);
  const short = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" });
  const year = budgetMonth?.slice(0, 4);
  const start = from.slice(0, 4) === (year ?? to.slice(0, 4)) ? short.format(parseDate(from)) : displayDate(from, locale);
  const end = to.slice(0, 4) === year ? short.format(parseDate(to)) : displayDate(to, locale);
  return start + " – " + end;
}

export function suggestCycle(start: string): BudgetCycle {
  const date = parseDate(start);
  const next = new Date(date);
  next.setUTCMonth(next.getUTCMonth() + 2, 0);
  next.setUTCDate(Math.min(date.getUTCDate(), next.getUTCDate()));
  return { start, end: isoDay(next) };
}

export function paymentDay(today: Date, day: number, offset: number) {
  const year = today.getUTCFullYear(), month = today.getUTCMonth() + offset;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(day, last)));
}

// Clamp each date independently. A February payday on the 28th must
// still return to the 31st in March when that is the saved preference.
export function regularCycle(month: string, payday?: number, context?: CycleContext): BudgetCycle | undefined {
  if (!payday || month === "2100-12") return;
  const first = monthRange(month).start;
  const previous = context?.before;
  const opening = context?.opening;
  const start = previous?.cycle && previous.end.startsWith(month) ? previous.end
    : opening && !opening.decided && opening.payday.startsWith(month) ? opening.payday
    : isoDay(paymentDay(first, payday, 0));
  return { start, end: isoDay(paymentDay(first, payday, 1)) };
}

export type Neighbour = BudgetCycle & { month: string; revision: string; cycle: boolean; closed: boolean };
export type CycleContext = {
  before: Neighbour | null;
  after: Neighbour | null;
  opening: { revision: string; start: string; payday: string; decided: boolean } | null;
};

// The editor and the server compute the same adjustments. Moving an adjoining
// boundary requires explicit review of each affected revision.
export function cycleChanges(month: string, current: BudgetCycle | undefined, next: BudgetCycle | undefined, context: CycleContext) {
  const range = next ?? calendarPeriod(month);
  const { before, after, opening } = context;
  const moveBefore = before && before.end !== range.start && (before.end > range.start ||
    (before.cycle && current && before.end === current.start));
  const moveAfter = after && after.start !== range.end && (after.start < range.end ||
    (after.cycle && current && after.start === current.end));
  const openingBoundary = opening && next && (
    opening.payday === current?.end || (moveAfter && opening.payday === after.start) ? next.end :
    opening.payday === current?.start || (!current && opening.payday.startsWith(month) &&
      (opening.start < month + "-01" || opening.start < next.start)) ? next.start : null);
  const moveOpening = opening && openingBoundary && opening.payday !== openingBoundary;
  const invalid = !!(next && !validCycle(month, next));
  const conflict = !invalid && (
    (moveBefore && (before.closed || !validCycle(before.month, { start: before.start, end: range.start }))) ||
    (moveAfter && (after.closed || !validCycle(after.month, { start: range.end, end: after.end }))) ||
    (moveOpening && (opening.decided || openingBoundary <= opening.start))
  );
  return { invalid, conflict: !!conflict, openingBoundary, review: {
    ...(moveBefore && { before: before.revision }),
    ...(moveAfter && { after: after.revision }),
    ...(moveOpening && { opening: opening.revision }),
  } };
}
