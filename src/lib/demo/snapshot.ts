import "server-only";
import { budgetProgress, Decimal } from "@/lib/finance/money";
import { projectMonth } from "@/lib/finance/monthly-projection";
import { dailyAmount } from "@/lib/finance/payday-balance";
import { translations } from "@/lib/i18n/web";

// Public, invented portfolio examples only. This module never reads a session,
// database, user input or provider configuration.
const period = "2026-11";
const records = [
  { occurredOn: "2026-11-15", description: "Nasi ayam contoh", categoryName: "Makanan", type: "EXPENSE", amount: "12.50", source: "TELEGRAM" },
  { occurredOn: "2026-11-14", description: "Kopi contoh", categoryName: "Makanan", type: "EXPENSE", amount: "8.00", source: "TELEGRAM" },
  { occurredOn: "2026-11-13", description: "Petrol contoh", categoryName: "Pengangkutan", type: "EXPENSE", amount: "75.00", source: "WEB" },
  { occurredOn: "2026-11-10", description: "Barang dapur contoh", categoryName: "Makanan", type: "EXPENSE", amount: "360.00", source: "WEB" },
  { occurredOn: "2026-11-07", description: "Kerja sambilan contoh", categoryName: "Pendapatan lain", type: "INCOME", amount: "240.00", source: "WEB" },
  { occurredOn: "2026-11-05", description: "Bil utiliti contoh", categoryName: "Bil", type: "EXPENSE", amount: "120.00", source: "WEB" },
  { occurredOn: "2026-11-04", description: "Bekalan makanan contoh", categoryName: "Makanan", type: "EXPENSE", amount: "60.00", source: "WEB" },
  { occurredOn: "2026-11-01", description: "Gaji contoh", categoryName: "Gaji", type: "INCOME", amount: "3500.00", source: "WEB" },
] as const;

const priorMonths = [
  { month: "2026-06", income: "3200.00", expense: "1840.30" },
  { month: "2026-07", income: "3500.00", expense: "2100.00" },
  { month: "2026-08", income: "3500.00", expense: "1950.75" },
  { month: "2026-09", income: "3650.00", expense: "2270.10" },
  { month: "2026-10", income: "3500.00", expense: "2030.50" },
];

const sampleLabels = new Map([
  ["Nasi ayam contoh", "Chicken rice"], ["Kopi contoh", "Coffee"], ["Petrol contoh", "Petrol"],
  ["Barang dapur contoh", "Groceries"], ["Kerja sambilan contoh", "Part-time work"],
  ["Bil utiliti contoh", "Utility bill"], ["Bekalan makanan contoh", "Food supplies"], ["Gaji contoh", "Salary"],
  ["Makanan", "Food"], ["Bil", "Bills"], ["Pengangkutan", "Transport"], ["Gaji", "Salary"], ["Pendapatan lain", "Other income"],
  ["Dana kecemasan", "Emergency fund"], ["Percutian", "Holiday"], ["Tunai", "Cash"], ["E-dompet", "E-wallet"],
  ["Internet rumah", "Home internet"],
]);

export function getDemoSnapshot(language: "ms" | "en" = "ms") {
  const t = translations[language];
  const label = (value: string) => language === "en" ? sampleLabels.get(value) ?? value : value;
  const sum = (type: "INCOME" | "EXPENSE") => records
    .filter((record) => record.type === type)
    .reduce((total, record) => total.plus(record.amount), new Decimal(0));
  const income = sum("INCOME");
  const expense = sum("EXPENSE");
  const trend = [...priorMonths, { month: period, income: income.toFixed(2), expense: expense.toFixed(2) }];
  const annual = (key: "income" | "expense") => trend.reduce((sum, m) => sum.plus(m[key]), new Decimal(0));
  // The sample pay cycle starts on 1 November. Include 15 November in the remaining days.
  const today = "2026-11-15";
  const end = "2026-12-01";
  const days = (Date.parse(end) - Date.parse(today)) / 86_400_000;
  const goals = [
    { name: "Dana kecemasan", saved: "2250.00", target: "3000.00", monthly: "300.00" },
    { name: "Percutian", saved: "400.00", target: "1000.00", monthly: "150.00" },
  ].map(g => ({ ...g, name: label(g.name), telegram: false,
    percent: new Decimal(g.saved).mul(100).div(g.target).floor().toFixed(0) }));
  const bill = { name: label("Internet rumah"), date: "2026-11-20", amount: "89.90" };
  const salary = records.find(row => row.categoryName === "Gaji")!.amount;
  const limits = [
    { categoryName: "Makanan", limitAmount: "500.00" },
    { categoryName: "Pengangkutan", limitAmount: "200.00" },
    { categoryName: "Bil", limitAmount: "100.00" },
  ];
  // Use the dashboard calculation. The separate bill category warning does
  // not reserve a second allocation for an already linked utility payment.
  const report = projectMonth({ salary, integrated: true, groups: [
    { name: t("Komitmen tetap"), saving: false, categoryId: null, items: [
      { id: "utilities", name: label("Bil utiliti contoh"), amount: "120.00", paid: false, link: { kind: "bill", id: "utilities" } },
      { id: "internet", name: bill.name, amount: bill.amount, paid: false, link: { kind: "bill", id: "internet" } },
      { id: "rent", name: t("Sewa rumah"), amount: "950.00", paid: false },
      { id: "debt", name: t("Bayaran hutang"), amount: "115.50", paid: false, link: { kind: "debt", id: "loan" } },
    ] },
    { name: t("Bajet fleksibel"), saving: false, categoryId: null, items: limits.slice(0, 2).map(({ categoryName, limitAmount }) => ({
      id: categoryName, name: label(categoryName), amount: limitAmount, paid: false,
      link: { kind: "category", id: categoryName },
    })) },
    { name: t("Simpanan"), saving: true, categoryId: null, items: goals.map((goal, index) => ({
      id: "goal-" + index, name: goal.name, amount: goal.monthly, paid: false,
      link: { kind: "goal", id: "goal-" + index },
    })) },
  ] }, {
    income: income.toFixed(2), salary, receipts: [], debts: [],
    deposits: [{ id: "goal-0", amount: goals[0].monthly }],
    expenses: records.filter(r => r.type === "EXPENSE").map(r => ({
      categoryId: r.categoryName, amount: r.amount, billId: r.categoryName === "Bil" ? "utilities" : null,
    })),
  });
  const plan = { ...report, month: period, days, start: period + "-01", end, cycle: undefined, closeAmount: null, daily: dailyAmount(new Decimal(report.everyday), days) };
  const october = priorMonths.at(-1)!;
  const surplus = new Decimal(october.income).minus(october.expense);
  const saved = "500.00";
  const categorySpend = (name: string) => records
    .filter((record) => record.type === "EXPENSE" && record.categoryName === name)
    .reduce((total, record) => total.plus(record.amount), new Decimal(0)).toFixed(2);

  return {
    period,
    today, bill, goals, plan,
    closing: { surplus: surplus.toFixed(2), saved, remaining: surplus.minus(saved).toFixed(2) },
    debts: { outgoing: "150.00", incoming: "25.00", overdue: 0 },
    wallets: [
      { name: "Bank", balance: "3810.00" }, { name: label("E-dompet"), balance: "164.50" },
      { name: label("Tunai"), balance: "100.00" },
    ],
    annual: { income: annual("income").toFixed(2), expense: annual("expense").toFixed(2),
      net: annual("income").minus(annual("expense")).toFixed(2) },
    income: income.toFixed(2),
    expense: expense.toFixed(2),
    net: income.minus(expense).toFixed(2),
    records: records.map((row) => ({ ...row, categoryName: label(row.categoryName), description: label(row.description),
      tag: row.description === "Petrol contoh" || row.description === "Kopi contoh" ? "#Melaka" : null })),
    breakdown: ["Makanan", "Bil", "Pengangkutan"].map((name) => ({ name: label(name), amount: categorySpend(name) })),
    trend,
    budgets: limits.map((budget) => {
      const spent = categorySpend(budget.categoryName);
      return {
        ...budget, categoryName: label(budget.categoryName), id: `sample-${budget.categoryName}`, categoryId: `sample-${budget.categoryName}`,
        period, spent, warningAt: 80, ...budgetProgress(spent, budget.limitAmount, 80),
      };
    }),
  };
}
