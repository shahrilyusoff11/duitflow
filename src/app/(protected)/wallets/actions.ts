"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { requireUser, AccessError } from "@/lib/auth/session";
import { changeWallet } from "@/lib/finance/wallets";
import { projectedBalance, WalletError } from "@/lib/finance/wallet-core";
import { Decimal, formatMyr } from "@/lib/finance/money";
import { getTranslations } from "@/lib/i18n/server";

export async function walletAction(form: FormData) {
  const t = await getTranslations();
  try {
    const user = await requireUser();
    const movement = await changeWallet(user.id, form);
    if (movement) {
      const other = movement.destination;
      return { review: JSON.stringify(movement), amount: formatMyr(movement.amount), credit: movement.credit,
        from: movement.account.name, before: formatMyr(movement.account.balance), after: formatMyr(projectedBalance(movement)),
        to: other?.name, otherBefore: other && formatMyr(other.balance),
        otherAfter: other && formatMyr(new Decimal(other.balance).plus(movement.amount).toFixed(2)) };
    }
    revalidatePath("/", "layout");
    return { message: t("Perubahan disimpan.") };
  } catch (error) {
    if (error instanceof AccessError) return { error: t("Sesi tidak sah. Sila log masuk semula.") };
    if (error instanceof WalletError) {
      if (error.code === "FUNDS") return { error: t("Baki dompet asal tidak mencukupi.") };
      if (error.code === "MATCH") return { error: t("Baki sudah sepadan. Tiada pelarasan diperlukan.") };
      if (error.code === "DUPLICATE") return { error: t("Nama dompet sudah digunakan.") };
      if (error.code === "LIMIT") return { error: t("Maksimum 30 dompet.") };
      return { error: t("Dompet berubah. Muat semula dan semak pilihan anda.") };
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      return { error: t("Dompet ini masih mempunyai rekod. Hanya dompet tanpa rekod boleh dipadam.") };
    }
    if (error instanceof z.ZodError) return { error: t("Semak amaun dan nama dompet. Jangan gunakan nombor akaun atau butiran sulit.") };
    return { error: t("Perubahan tidak dapat disimpan. Sila cuba lagi.") };
  }
}
