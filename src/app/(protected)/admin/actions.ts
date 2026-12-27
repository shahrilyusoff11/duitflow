"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/session";
import { changeSystem, StaleAdminChange } from "@/lib/admin/dal";
import { getTranslations } from "@/lib/i18n/server";
import { webhookStatus } from "@/lib/telegram/transport";

export async function applyAdminChange(input: unknown) {
  const t = await getTranslations();
  try {
    const actor = await requireAdmin();
    await changeSystem(actor.id, input);
    revalidatePath("/", "layout");
    return { ok: true, message: t("Perubahan disimpan.") };
  } catch (error) {
    return { ok: false, message: error instanceof StaleAdminChange
      ? t("Tetapan telah berubah. Muat semula dan semak sebelum meneruskan.")
      : t("Perubahan tidak dapat disimpan. Semak akses anda dan cuba lagi.") };
  }
}

export async function inspectWebhook() {
  const t = await getTranslations();
  try {
    await requireAdmin();
    const result = await webhookStatus();
    if (result) return result.matches
      ? t("Alamat webhook sepadan. Kemas kini menunggu {0}.", result.pending)
      : t("Alamat webhook tidak sepadan dengan aplikasi ini.");
  } catch { /* Do not return provider errors. */ }
  return t("Semakan webhook gagal.");
}
