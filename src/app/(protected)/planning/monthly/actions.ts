"use server";

import { revalidatePath } from "next/cache";
import { AccessError, requireUser } from "@/lib/auth/session";
import { getTranslations } from "@/lib/i18n/server";
import { PaymentMatch } from "@/lib/finance/bill-payments";
import { closeMonth, decidePayday, editMonthlyItem, getMonthlyPlan, monthlyMatches, monthlyPaymentSource, postMonthlyPayment, removeMonthlyPlan, saveMonthlyPlan, updateCycle } from "@/lib/finance/monthly-plan";
import { WalletError } from "@/lib/finance/wallet-core";
import { Prisma } from "@/generated/prisma/client";

export async function previewCycle(month: string, cycle: unknown) {
  const user = await requireUser();
  const { activity, targets, categories, receipts, totalSpent, revision } = await getMonthlyPlan(user.id, month, undefined, cycle);
  return { activity, targets, categories, receipts, totalSpent, revision };
}

export async function monthlyAction(operation: "save" | "matches" | "source" | "edit" | "pay" | "remove" | "close" | "payday" | "cycle", input: unknown) {
  const t = await getTranslations();
  try {
    const user = await requireUser();
    if (operation === "matches") return { matches: await monthlyMatches(user.id, input) };
    if (operation === "source") return { source: await monthlyPaymentSource(user.id, input) };
    if (operation === "save") {
      await saveMonthlyPlan(user.id, input);
      revalidatePath("/bills");
      revalidatePath("/categories");
    }
    else if (operation === "edit") await editMonthlyItem(user.id, input);
    else if (operation === "close") await closeMonth(user.id,input);
    else if (operation === "payday") await decidePayday(user.id, input);
    else if (operation === "cycle") await updateCycle(user.id, input);
    else if (operation === "remove") await removeMonthlyPlan(user.id, input);
    else if (operation === "pay") {
      await postMonthlyPayment(user.id, input);
      for (const path of ["/transactions", "/wallets", "/bills"]) revalidatePath(path);
      revalidatePath("/bills/[id]/payment", "page");
    } else throw new Error("INVALID");
    for (const path of ["/planning", "/dashboard", "/budgets/income", "/budgets", "/budgets/limits", "/budgets/history"]) revalidatePath(path);
    return { saved: true };
  } catch (e) {
    if (e instanceof Error && e.message === "CYCLE_DATES") return { error: t("Pilih tempoh yang meliputi bulan ini. Gaji seterusnya mesti selepas tarikh mula.") };
    if (e instanceof Error && e.message === "CYCLE_CONFLICT") return { error: t("Tempoh bertindih atau telah ditutup. Semak tarikh bajet bersebelahan.") };
    if (e instanceof PaymentMatch) return { error: t("Bayaran serupa ditemui. Semak dahulu."), match: { token: e.token, reusable: e.reusable } };
    if (e instanceof Error && e.message === "CLOSED") return { error: t("Buka semula bulan yang ditutup dahulu, bermula dengan bulan terkini.") };
    if (e instanceof Error && e.message === "SURPLUS_LIMIT") return { error: t("Amaun melebihi lebihan bulan ini.") };
    if (e instanceof Error && e.message === "GOAL_LIMIT") return { error: t("Amaun melebihi baki sasaran tabung.") };
    if (e instanceof AccessError) return { error: t("Sesi tidak sah. Sila log masuk semula.") };
    if (e instanceof WalletError && e.code==="FUNDS") return { error: t("Baki dompet tidak mencukupi.") };
    if (e instanceof WalletError) return { error: t("Dompet berubah. Muat semula dan semak pilihan anda.") };
    if (e instanceof Error && e.message === "LINK_CONFLICT") return { error: t("Bil, hutang, tabung dan transaksi yang sama hanya boleh dipaut sekali dalam satu bulan.") };
    if (e instanceof Error && e.message === "SOURCE_EXISTS") return { error: t("Nama ini sudah digunakan. Pilih rekod sedia ada dalam pilihan item.") };
    if (e instanceof Error && e.message === "DUPLICATE") return { error: t("Bayaran serupa sudah direkod. Semak transaksi sedia ada.") };
    if (e instanceof Error && e.message === "LINKED") return { error: t("Putuskan pautan transaksi sebelum membuang item ini.") };
    if ((e instanceof Error && e.message === "STALE") || e instanceof Prisma.PrismaClientKnownRequestError) {
      return { error: t("Rekod sudah berubah. Muat semula dan semak semula.") };
    }
    return { error: t("Input tidak sah. Semak amaun, tarikh, kategori dan medan wajib.") };
  }
}
