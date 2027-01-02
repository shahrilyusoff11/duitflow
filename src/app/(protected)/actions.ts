"use server";

import { walletEntry } from "@/lib/finance/wallet-entry";
import { getWalletOptions } from "@/lib/finance/wallets";
import { WalletError } from "@/lib/finance/wallet-core";
import { getTranslations } from "@/lib/i18n/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { AccessError, requireUser } from "@/lib/auth/session";
import { todayInMalaysia } from "@/lib/finance/dates";
import { dateSchema } from "@/lib/finance/validation";
import { parseTelegramText } from "@/lib/telegram/parser";
import { sensitiveInput } from "@/lib/telegram/text";
import { ledgerHref, readLedgerFilters } from "@/lib/finance/ledger-links";
import { PaymentMatch } from "@/lib/finance/bill-payments";
import { listBills, changeStatement, BillCandidate, copyBudgets, createBill, createBudget, createCategory, createTransaction, deleteBill, deleteBudget, deleteCategory, deleteTransaction, FinanceError, listCategories, recordBillPayment, undoTransactionDelete, updateBill, updateBudget, updateCategory, updateMonthlyLimit, updateTransaction } from "@/lib/finance/dal";

export type MutationState = { message: string; ok: boolean; match?: { token: string; reusable: boolean }; billId?: string; paymentId?:string };

export async function reviewBillQueue() {
  const user=await requireUser();
  const rows=await listBills(user.id);
  return {today:todayInMalaysia(),rows:rows.filter(row=>row.active).map(({id,name,financialAccountId,variable,statement,outstanding,nextDueOn,version,amount})=>
    ({id,name,financialAccountId,variable,statement,outstanding,nextDueOn,version,amount}))};
}

export async function refreshEntryDay() {
  await requireUser();
  return todayInMalaysia();
}

export async function draftTransaction(text: string, formDate?: string) {
  const user = await requireUser();
  const t = await getTranslations();
  const fallback = dateSchema.optional().safeParse(formDate);
  if (!fallback.success) return { error: t("Pilihan tarikh atau penapis tidak sah. Sila semak pilihan anda.") };
  if (typeof text !== "string" || !text.trim() || text.length > 500 || sensitiveInput.test(text)) {
    return { error: t("Tulis satu transaksi tanpa maklumat sulit.") };
  }
  const named = walletEntry(text);
  const choices = named ? (await getWalletOptions(user.id)).choices : [];
  const wallet = choices.find(w => w.name.toLowerCase() === named?.name.toLowerCase());
  if (named && choices.length && !wallet) return { error: t("Semak nama dompet dan cuba lagi.") };
  const result = parseTelegramText(wallet && named ? named.body : text, await listCategories(user.id), new Date(), fallback.data);
  if (result.kind === "UNSUPPORTED" || result.payload.transactions.length !== 1) {
    return { error: t("Tulis satu transaksi dengan amaun yang jelas, contohnya Kopi RM8.") };
  }
  return { draft: { ...result.payload.transactions[0], walletId: wallet?.id } };
}

export async function mutateFinance(_previous: MutationState, form: FormData): Promise<MutationState> {
  const t = await getTranslations();
  const budgetChanged = t("Bajet sudah berubah. Muat semula halaman dan semak pilihan anda.");
  let paymentId:string|undefined;
  let redirectTo: string | undefined;
  let message = t("Perubahan disimpan.");
  try {
    const user = await requireUser();
    const operation = z.enum(["createCategory", "updateCategory", "deleteCategory", "createTransaction", "updateTransaction", "deleteTransaction", "undoTransaction", "createBudget", "copyBudgets", "updateBudget", "updateMonthlyLimit", "deleteBudget", "createBill", "updateBill", "deleteBill", "statement", "recordBillPayment"]).parse(form.get("operation"));
    const id = z.string().max(100).parse(form.get("id") ?? "");
    const fields = (names: string[]) => Object.fromEntries(names.map((name) => [name, form.get(name)]));
    const wallet = { walletId: form.get("walletId") ?? undefined, walletVersion: form.get("walletVersion") ?? undefined };
    switch (operation) {
      case "createCategory": await createCategory(user.id, {...fields(["name", "transactionType"]),icon:form.get("icon")||null,colour:form.get("colour")||null}); break;
      case "updateCategory": await updateCategory(user.id, id, {...fields(["name", "transactionType"]),icon:form.get("icon")||null,colour:form.get("colour")||null}); break;
      case "deleteCategory": await deleteCategory(user.id, id); break;
      case "createTransaction": await createTransaction(user.id, { ...fields(["amount", "type", "categoryId", "description", "occurredOn"]), ...wallet, inOpening:form.has("reviewOpening") ? form.get("inOpening")==="on" : undefined, tags: form.get("tags") ?? undefined }, String(form.get("reviewedBill") ?? "")); break;
      case "updateTransaction": await updateTransaction(user.id, id, form.get("version"), { ...fields(["amount", "type", "categoryId", "description", "occurredOn"]), ...wallet, inOpening:form.has("reviewOpening") ? form.get("inOpening")==="on" : undefined, tags: form.get("tags") ?? undefined }); break;
      case "undoTransaction": {
        await undoTransactionDelete(user.id, form.get("token"));
        message = t("Transaksi dipulihkan.");
        break;
      }
      case "deleteTransaction": {
        const query = z.string().max(2400).parse(form.get("ledgerQuery") ?? "");
        const filters = readLedgerFilters(Object.fromEntries(new URLSearchParams(query)));
        // Rebuild the local destination from allowed filters only.
        redirectTo = query && filters.success ? ledgerHref(filters.data) : "/transactions";
        await deleteTransaction(user.id, id, form.get("version"));
        break;
      }
      case "updateMonthlyLimit": {
        const mode = z.enum(["follow", "custom"]).parse(form.get("mode"));
        await updateMonthlyLimit(user.id, { ...fields(["categoryId", "period", "warningAt"]),
          revision: form.get("version"), limitAmount: mode === "follow" ? null : form.get("limitAmount") });
        break;
      }
      case "createBudget":
      case "updateBudget": {
        const data = fields(["categoryId", "period", "limitAmount", "warningAt"]);
        const saved = operation === "createBudget"
          ? await createBudget(user.id, data)
          : await updateBudget(user.id, id, form.get("version"), data);
        redirectTo = `/budgets/limits?month=${saved.period}#bajet-${encodeURIComponent(saved.id)}`;
        break;
      }
      case "copyBudgets": {
        const count = await copyBudgets(user.id, { period: form.get("period"), selections: form.getAll("selection") });
        message = t("{0} bajet disalin. Had dan ambang amaran dikekalkan.", count);
        break;
      }
      case "deleteBudget": await deleteBudget(user.id, id, form.get("version")); break;
      case "createBill": await createBill(user.id, { ...wallet, variable:form.get("priceType")==="variable", ...fields(["name", "amount", "categoryId", "cadence", "nextDueOn", "active"]) }); break;
      case "updateBill": await updateBill(user.id, id, form.get("version"), { ...wallet, variable:form.get("priceType")==="variable", ...fields(["name", "amount", "categoryId", "cadence", "nextDueOn", "active"]) }); break;
      case "deleteBill": await deleteBill(user.id, id, form.get("version")); break;
      case "statement": await changeStatement(user.id,{ id,version:form.get("version"),action:form.get("statementAction"),
        date:form.get("date"),amount:form.get("amount")||undefined });break;
      case "recordBillPayment": {
        const payment = await recordBillPayment(user.id, id, form.get("version"), { ...wallet, settlement: form.get("settlement") ?? undefined, reviewedMatch: form.get("reviewedMatch") ?? undefined, ...fields(["amount", "description", "occurredOn"]) });
        if(form.has("inline"))paymentId=payment.id;
        else redirectTo = `/transactions/${payment.id}`;
        break;
      }
    }
    revalidatePath("/wallets");
    revalidatePath("/budgets/income");
    revalidatePath("/planning");
    revalidatePath("/dashboard");
    revalidatePath("/categories");
    revalidatePath("/transactions");
    revalidatePath("/transactions/[id]", "page");
    revalidatePath("/budgets");
    revalidatePath("/budgets/limits");
    revalidatePath("/bills");
    revalidatePath("/bills/[id]/payment", "page");
  } catch (error) {
    if (error instanceof PaymentMatch) return { ok: false, message: t("Bayaran serupa ditemui. Semak dahulu."), match: { token: error.token, reusable: error.reusable } };
    if (error instanceof BillCandidate) return { ok: false, message: t("Nama ini sepadan dengan bil aktif."), billId: error.id };
    if (error instanceof AccessError) return { ok: false, message: t("Sesi tidak sah. Sila log masuk semula.") };
    if (error instanceof z.ZodError) return { ok: false, message: t("Input tidak sah. Semak amaun, tarikh, kategori dan medan wajib.") };
    if (error instanceof WalletError) return { ok: false, message: t("Dompet berubah. Muat semula dan semak pilihan anda.") };
    if (error instanceof FinanceError) {
      const messages = {
        CATEGORY_MISMATCH: t("Kategori tidak sepadan dengan jenis transaksi atau tidak tersedia."),
        DEMO_READ_ONLY: t("Akaun demo hanya boleh dibaca."),
        NOT_FOUND: t("Rekod tidak ditemui atau tidak tersedia."),
        BILL_NAME_IN_USE: t("Nama bil aktif ini sudah digunakan. Pilih nama lain atau jeda bil sedia ada."),
        BILL_CHANGED: t("Bil ini sudah dikemas kini atau tidak tersedia. Muat semula sebelum mencuba lagi."),
        BUDGET_CHANGED: budgetChanged,
        UNDO_EXPIRED: t("Tempoh pemulihan tamat atau transaksi telah dipulihkan."),
        TRANSACTION_CHANGED: t("Transaksi ini sudah berubah. Muat semula dan semak rekod terkini dahulu."),
      };
      return { ok: false, message: messages[error.code] };
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2034" && form.get("operation") === "copyBudgets") return { ok: false, message: budgetChanged };
      if (error.code === "P2002") return { ok: false, message: t("Kategori atau bajet bagi bulan ini sudah wujud.") };
      if (["P2003", "P2014"].includes(error.code)) return { ok: false, message: t("Kategori masih digunakan atau tidak sepadan. Semak transaksi, bajet dan bil yang berkaitan dahulu.") };
    }
    // Never return/log raw database exceptions or financial form contents.
    return { ok: false, message: t("Perubahan tidak dapat disimpan. Sila cuba lagi.") };
  }
  if (redirectTo) redirect(redirectTo);
  return { ok: true, message, ...(paymentId && {paymentId}) };
}
