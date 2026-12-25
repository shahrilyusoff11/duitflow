import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { getDatabase } from "@/lib/db";
import { authorize } from "./dal";
import { parseDate } from "./dates";
import { yearDates } from "./reports";
import { webTransactionSchema } from "./validation";

export const header = "date,type,amount,category,description,tags";
export class CsvError extends Error {
  constructor(public readonly row = 0) { super("CSV"); }
}

// Quoted commas, embedded line breaks, CRLF, UTF-8 BOM and literal double quotes.
export function parseCsv(text: string) {
  if (typeof text !== "string" || Buffer.byteLength(text) > 400_000 || text.includes("\0")) throw new CsvError();
  const rows: string[][] = [];
  const source = text.replace(/^\uFEFF/, "");
  let row: string[] = [], value = "", quoted = false, closed = false;
  for (let i = 0; i <= source.length; i++) {
    const c = source[i];
    if (quoted) {
      if (c === undefined) throw new CsvError(rows.length + 1);
      if (c !== '"') value += c;
      else if (source[i + 1] === '"') { value += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (c === "," || c === "\r" || c === "\n" || c === undefined) {
      row.push(value);
      if (row.length > 7) throw new CsvError(rows.length + 1);
      value = ""; closed = false;
      if (c !== ",") {
        if (row.length > 1 || row[0].trim()) rows.push(row);
        if (rows.length > 501) throw new CsvError();
        row = [];
        if (c === "\r" && source[i + 1] === "\n") i++;
      }
    } else if (closed || (c === '"' && value.length)) throw new CsvError(rows.length + 1);
    else if (c === '"') quoted = true;
    else value += c;
  }
  const fields = rows.shift();
  if (!fields || ![header + ",wallet", header, header.slice(0, -5)].includes(fields.map(s => s.trim().toLowerCase()).join(",")) || !rows.length) throw new CsvError();
  return rows.map((line, index) => {
    if (line.length !== fields.length) throw new CsvError(index + 2);
    const [occurredOn, type, amount, category, description, tags, wallet] = line;
    return { occurredOn: occurredOn.trim(), type: type.trim().toUpperCase(), amount: amount.trim(),
      wallet: unescapeCell(wallet ?? "").trim(), category: unescapeCell(category).trim(), description: unescapeCell(description), tags: unescapeCell(tags ?? "") };
  });
}

// Prefix spreadsheet formulas and leading apostrophes, then quote the entire field.
function cell(value: string) {
  const safe = /^(?:\s*[=+\-@＝＋－＠']|[\r\n\t])/u.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}
const unescapeCell = (s: string) => s.replace(/^'(?=\s*[=+\-@＝＋－＠']|[\r\n\t])/u, "");

export async function exportLedger(userId: string, year: string | null) {
  await authorize(userId);
  const [owner, rows] = await getDatabase().$transaction([
    getDatabase().user.findUniqueOrThrow({ where: { id: userId }, select: { walletsEnabled: true } }),
    getDatabase().transaction.findMany({
    where: { userId, ...(year ? { occurredOn: yearDates(year) } : {}) },
    select: { type: true, amount: true, occurredOn: true, description: true, tags: true, financialAccount: { select: { name: true } }, category: { select: { name: true } } },
    orderBy: [{ occurredOn: "asc" }, { id: "asc" }],
  })], { isolationLevel: "RepeatableRead" });
  return "\uFEFF" + [owner.walletsEnabled ? header + ",wallet" : header, ...rows.map(r => [
    r.occurredOn.toISOString().slice(0, 10), r.type, r.amount.toFixed(2), r.category.name, r.description, r.tags.join(", "), ...(owner.walletsEnabled ? [r.financialAccount?.name ?? ""] : []),
  ].map(cell).join(","))].join("\r\n") + "\r\n";
}

function fingerprint(type: string, date: string, amount: string, description: string, walletId?: string | null) {
  return JSON.stringify([type, date, amount, description.trim().toLowerCase(), walletId ?? null]);
}

export async function reviewLedger(userId: string, text: string, confirmation?: string, fallbackId?: string) {
  await authorize(userId, true);
  const rows = parseCsv(text);
  return getDatabase().$transaction(async tx => {
    if (confirmation !== undefined) await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
    const owner = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { walletsEnabled: true, walletVersion: true } });
    const wallets = owner.walletsEnabled ? await tx.financialAccount.findMany({ where: { userId }, select: { id: true, name: true } }) : [];
    const categories = await tx.category.findMany({ where: { userId }, select: { id: true, name: true, transactionType: true } });
    const entries = rows.map((r, i) => {
      const category = categories.find(c => c.name === r.category && c.transactionType === r.type);
      const data = webTransactionSchema.safeParse({ type: r.type, occurredOn: r.occurredOn, categoryId: category?.id,
        description: r.description, amount: r.amount, tags: r.tags });
      if (!data.success) throw new CsvError(i + 2);
      const wallet = r.wallet ? wallets.find(w => w.name === r.wallet) : wallets.find(w => w.id === fallbackId);
      if ((r.wallet || fallbackId) && !wallet) throw new CsvError(i + 2);
      return { ...data.data, financialAccountId: wallet?.id, wallet: wallet?.name, category: r.category };
    });
    const existing = await tx.transaction.findMany({ where: { userId,
      occurredOn: { in: [...new Set(entries.map(r => r.occurredOn))].map(parseDate) } },
      select: { occurredOn: true, type: true, amount: true, description: true, financialAccountId: true } });
    const seen = new Set(existing.map(r => fingerprint(r.type, r.occurredOn.toISOString().slice(0, 10), r.amount.toFixed(2), r.description, owner.walletsEnabled ? r.financialAccountId : null)));
    const preview = entries.map(r => {
      const key = fingerprint(r.type, r.occurredOn, r.amount, r.description, r.financialAccountId);
      const duplicate = seen.has(key);
      seen.add(key);
      return { ...r, duplicate };
    });
    const digest = createHash("sha256").update(JSON.stringify([userId, owner.walletVersion, preview])).digest("hex");
    const fresh = preview.filter(r => !r.duplicate);
    if (confirmation !== undefined) {
      if (z.string().length(64).parse(confirmation) !== digest || !fresh.length) throw new Error("STALE");
      await tx.transaction.createMany({ data: fresh.map(r => ({
        userId, categoryId: r.categoryId, amount: r.amount, type: r.type, occurredOn: parseDate(r.occurredOn),
        description: r.description, tags: r.tags, financialAccountId: r.financialAccountId, source: "WEB",
      })) });
    }
    return { preview, digest, count: fresh.length };
  });
}
