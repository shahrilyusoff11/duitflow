import "server-only";
import { getDatabase } from "@/lib/db";
import { authorize } from "./dal";
import { readProjects, readYear } from "./insights";

export { yearSchema, yearDates } from "./insights";

export async function annualReport(userId: string, year: string) {
  await authorize(userId);
  return getDatabase().$transaction(tx => readYear(tx, userId, year), { isolationLevel: "RepeatableRead" });
}

export async function projectReport(userId: string) {
  await authorize(userId);
  return readProjects(getDatabase(), userId);
}
