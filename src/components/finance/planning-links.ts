// Desktop tabs and the mobile menu share the same destinations and default tab.
export const planningTabs = [
  ["debts", "Hutang & piutang", "net", "money"],
  ["split", "Pecah bil", "pie", "money"],
  ["goals", "Tabung", "sparkle", "planning"],
  ["salary", "Gaji dan hari gaji", "briefcase", "planning"],
  ["annual", "Laporan tahunan", "chart", "reports"],
  ["projects", "Projek & tag", "tag", "planning"],
  ["files", "Import & eksport", "book", "reports"],
] as const;

export function selectedPlanningTab(tab: unknown) {
  return planningTabs.find(([id]) => id === tab) ?? planningTabs[0];
}

export function planningHref(tab: typeof planningTabs[number][0], year?: string) {
  if(tab==="salary")return "/budgets/income?year="+(year && /^(?:20\d\d|2100)$/.test(year)?year:"");
  return `/planning?tab=${tab}${year && /^(?:20\d\d|2100)$/.test(year) ? `&year=${year}` : ""}`;
}
