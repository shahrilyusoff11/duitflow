import "server-only";
import { getDatabase } from "@/lib/db";
import { authorize } from "./dal";
import { readProjects, readYear } from "./insights";
import { yearDates } from "./insights";

export { yearSchema, yearDates } from "./insights";

export async function annualReport(userId: string, year: string) {
  await authorize(userId);
  return getDatabase().$transaction(async tx => {
    const plans = await tx.monthlyPlan.findMany({ where: { userId, integrated: true, period: yearDates(year) },
      select: { period: true }, orderBy: { period: "asc" } });
    return { ...await readYear(tx, userId, year), plans: plans.map(p => p.period.toISOString().slice(0, 7)) };
  }, { isolationLevel: "RepeatableRead" });
}

export async function projectReport(userId: string) {
  await authorize(userId);
  return readProjects(getDatabase(), userId);
}
