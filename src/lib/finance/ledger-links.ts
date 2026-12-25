import type { z } from "zod";
import { monthRange } from "./dates";
import { filterSchema } from "./validation";

const keys = ["from", "to", "type", "categoryId", "search", "tag", "walletId", "page"] as const;
type Filters = Partial<Pick<z.output<typeof filterSchema>, typeof keys[number]>>;

export function readLedgerFilters(params: Record<string, string | string[] | undefined>) {
  const entries = keys.filter((key) => params[key] !== undefined && params[key] !== "");
  return filterSchema.safeParse(Object.fromEntries(entries.map((key) => [key, params[key]])));
}

export function ledgerQuery(filters: Filters) {
  const query = new URLSearchParams();
  for (const key of keys) {
    const value = filters[key];
    if (value && !(key === "page" && value === 1)) query.set(key, String(value));
  }
  return query.toString();
}

export function ledgerHref(filters: Filters) {
  const query = ledgerQuery(filters);
  return `/transactions${query ? `?${query}` : ""}#rekod`;
}

export function monthDates(period: string) {
  // Ledger filters include both endpoints, while monthRange ends at next month.
  const { end } = monthRange(period);
  end.setUTCDate(0);
  return { from: `${period}-01`, to: end.toISOString().slice(0, 10) };
}

export function categoryHref(period: string, categoryId: string) {
  return ledgerHref({ ...monthDates(period), type: "EXPENSE", categoryId });
}
