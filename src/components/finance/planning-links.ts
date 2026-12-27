// Desktop tabs and the mobile menu share the same destinations and default tab.
export const planningTabs = [
  ["debts", "Hutang & piutang", "net", "money"],
  ["split", "Pecah bil", "pie", "money"],
  ["monthly", "Bajet Bulanan", "calendar", "planning"],
  ["goals", "Tabung", "sparkle", "planning"],
  ["salary", "Pelan gaji", "briefcase", "planning"],
  ["annual", "Laporan tahunan", "chart", "reports"],
  ["projects", "Projek & tag", "tag", "planning"],
  ["files", "Import & eksport", "book", "reports"],
] as const;

export function selectedPlanningTab(tab: unknown) {
  return planningTabs.find(([id]) => id === tab) ?? planningTabs[0];
}

export function planningHref(tab: typeof planningTabs[number][0], year?: string) {
  return `/planning?tab=${tab}${year && /^(?:20\d\d|2100)$/.test(year) ? `&year=${year}` : ""}`;
}
