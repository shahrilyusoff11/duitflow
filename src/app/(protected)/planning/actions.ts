"use server";

import { revalidatePath } from "next/cache";
import { requireUser, AccessError } from "@/lib/auth/session";
import { getTranslations } from "@/lib/i18n/server";
import { WalletError } from "@/lib/finance/wallet-core";
import { reviewLedger, CsvError } from "@/lib/finance/csv";
import { splitShares } from "@/lib/finance/debts";
import { formatMyr } from "@/lib/finance/money";
import { savePlanning } from "@/lib/finance/planning";
import { Prisma } from "@/generated/prisma/client";
import { z } from "zod";

function refresh() {
  for (const path of ["/budgets/income", "/wallets", "/planning", "/dashboard", "/transactions", "/budgets", "/budgets/limits"]) revalidatePath(path);
  revalidatePath("/transactions/[id]", "page");
}

export async function planAction(form: FormData) {
  const t = await getTranslations();
  try {
    const user = await requireUser();
    if (form.get("operation") === "previewSplit") {
      const names = z.string().max(1300).parse(form.get("guests")).split(",");
      const shares = splitShares(z.string().parse(form.get("amount")), names);
      return { shares: { own: formatMyr(shares.own), others: shares.others.map(item => ({
        person: item.person, amount: formatMyr(item.amount),
      })) }, splitId: crypto.randomUUID() };
    }
    await savePlanning(user.id, form);
    refresh();
    return { message: t("Perubahan disimpan.") };
  } catch (error) {
    if (error instanceof AccessError) return { error: t("Sesi tidak sah. Sila log masuk semula.") };
    if (error instanceof WalletError && error.code==="FUNDS") return { error: t("Baki dompet tidak mencukupi.") };
    if (error instanceof WalletError) return { error: t("Dompet berubah. Muat semula dan semak pilihan anda.") };
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return {
      error: form.get("operation") === "split" ? t("Rekod sudah berubah. Muat semula dan semak semula.") : t("Nama atau pelan ini sudah digunakan. Semak semula."),
    };
    switch (error instanceof Error && error.message) {
      case "STALE": return { error: t("Rekod sudah berubah. Muat semula dan semak semula.") };
      case "PAYDAY": return { error: t("Pilih tarikh gaji selepas hari ini.") };
      case "PENDING_PAYDAY": return { error: t("Urus lebihan di Dashboard sebelum memulakan kiraan baharu.") };
      case "PAYMENTS": return { error: t("Semak tarikh, baki dan bayaran terdahulu. Bayaran tidak boleh melebihi baki.") };
      case "REMINDER": return { error: t("Pilih tarikh akhir dan semak sambungan Telegram.") };
      case "DUPLICATE": return { error: t("Nama tabung sudah digunakan.") };
      case "GUESTS": return { error: t("Gunakan nama berbeza. Setiap orang mesti mendapat sekurang-kurangnya satu sen.") };
      case "LIMIT": return { error: t("Maksimum lapan tabung Telegram.") };
      case "UNNAMED": return { error: t("Namakan simpanan sedia ada di /memori dahulu.") };
    }
    return { error: t("Input tidak sah. Semak amaun, tarikh, kategori dan medan wajib.") };
  }
}

export async function csvAction(form: FormData) {
  const t = await getTranslations();
  try {
    const user = await requireUser();
    const file = form.get("file");
    if (!(file instanceof File) || file.size > 400_000 || !file.size) throw new CsvError();
    const digest = form.get("digest");
    const content = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
    const result = await reviewLedger(user.id, content, digest === null ? undefined : z.string().parse(digest),
      form.get("walletId") ? z.string().max(100).parse(form.get("walletId")) : undefined);
    if (digest === null) return { result: { ...result, preview: result.preview.map(row => ({
      ...row, amount: formatMyr(row.amount),
    })) } };
    refresh();
    return { message: t("Berjaya import {0} transaksi.", result.count) };
  } catch (error) {
    if (error instanceof AccessError) return { error: t("Sesi tidak sah. Sila log masuk semula.") };
    if (error instanceof CsvError && error.row) return { error: t("Rekod CSV {0} tidak sah. Semak tarikh, amaun, jenis, nama kategori asal dan dompet jika dinyatakan.", error.row) };
    if (error instanceof Error && error.message === "STALE") return { error: t("Rekod sudah berubah. Muat semula dan semak semula.") };
    return { error: t("Semak format CSV, saiz fail dan bilangan baris. Tiada rekod diimport.") };
  }
}
