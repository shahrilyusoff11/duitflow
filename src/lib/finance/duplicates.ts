// Prisma's case-insensitive comparison uses ILIKE. Keep wildcards in names and descriptions literal.
export function literalMatch(value: string) {
  return { equals: value.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
}

// Compare canonical dates and fixed MYR strings. Ignore existing links while wallets are off.
export function transactionKey(type: string, date: string, amount: string, description: string, walletId?: string | null) {
  return JSON.stringify([type, date, amount, description.trim().toLowerCase(), walletId ?? null]);
}
