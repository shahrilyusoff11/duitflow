"use server";

import { getTranslations } from "@/lib/i18n/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AccessError, requireUser } from "@/lib/auth/session";
import { isTelegramConfigured, telegramBotUsername } from "@/lib/config/telegram";
import { confirmTelegramLink, createLinkToken, unlinkTelegram } from "@/lib/telegram/dal";
import { setAiConsent } from "@/lib/ai/dal";

export type TelegramSettingsState = { ok: boolean; message: string; linkUrl?: string; expiresAt?: string };

export async function mutateAiConsent(_previous: { ok: boolean; message: string }, form: FormData) {
  const t = await getTranslations();
  try {
    const user = await requireUser();
    const operation = z.enum(["enable", "disable", "assistant-on", "assistant-off", "free-on", "free-off"]).parse(form.get("operation"));
    if (operation === "free-on" || operation === "free-off") {
      const enable = operation === "free-on";
      if (enable) z.literal("deepseek-dialogue-v1").parse(form.get("consent"));
      await setAiConsent(user.id, enable, "free");
      revalidatePath("/settings");
      return { ok: true, message: enable ? t("Sembang bebas dihidupkan. Cuba tanya sesuatu di Telegram.") : t("Sembang bebas dimatikan dan ingatan sembang dipadam.") };
    }
    if (operation.startsWith("assistant-")) {
      const enable = operation === "assistant-on";
      if (enable) z.literal("assistant-signals").parse(form.get("consent"));
      await setAiConsent(user.id, enable, "assistant");
      revalidatePath("/settings");
      return { ok: true, message: enable ? t("Mod perbualan dihidupkan.") : t("Mod perbualan dimatikan. Topik lama dipadam.") };
    }
    const enabled = operation === "enable";
    if (enabled) z.literal("deepseek-chat").parse(form.get("consent"));
    await setAiConsent(user.id, enabled);
    revalidatePath("/settings");
    return { ok: true, message: enabled ? t("Persetujuan AI disimpan. AI hanya digunakan apabila tersedia; semak setiap cadangan sebelum Sahkan.") : t("Penghuraian AI dimatikan. Mesej seterusnya menggunakan peraturan tempatan.") };
  } catch (error) {
    return { ok: false, message: error instanceof z.ZodError ? t("Sila sahkan persetujuan sebelum menghidupkan AI.") : t("Tetapan AI tidak dapat disimpan. Semak sesi anda; akaun demo tidak dibenarkan.") };
  }
}

export async function mutateTelegram(_previous: TelegramSettingsState, form: FormData): Promise<TelegramSettingsState> {
  const t = await getTranslations();
  try {
    const user = await requireUser();
    const operation = z.enum(["link", "confirmLink", "unlink"]).parse(form.get("operation"));
    if (operation === "unlink") {
      z.literal("yes").parse(form.get("confirmUnlink"));
      await unlinkTelegram(user.id);
      revalidatePath("/planning");
      revalidatePath("/dashboard");
      revalidatePath("/settings");
      return { ok: true, message: t("Sambungan Telegram diputuskan. Semua cadangan dan pautan lama dibatalkan.") };
    }
    if (!isTelegramConfigured(process.env)) return { ok: false, message: t("Telegram belum dikonfigurasi. Hubungi pemilik aplikasi.") };
    if (operation === "confirmLink") {
      if (!await confirmTelegramLink(user.id, form.get("code"))) {
        return { ok: false, message: t("Kod tidak sah atau pautan sudah tamat. Jana pautan baharu jika perlu.") };
      }
      revalidatePath("/settings");
      revalidatePath("/planning");
      return { ok: true, message: t("Telegram berjaya disambungkan.") };
    }
    const username = telegramBotUsername(process.env);
    if (!username) return { ok: false, message: t("Nama bot Telegram belum dikonfigurasi.") };
    const link = await createLinkToken(user.id);
    return {
      ok: true, message: t("Pautan baharu tersedia selama 10 minit dan hanya boleh digunakan sekali."),
      linkUrl: `https://t.me/${username}?start=${link.token}`, expiresAt: link.expiresAt,
    };
  } catch (error) {
    if (error instanceof AccessError) return { ok: false, message: error.code === "UNAUTHENTICATED" ? t("Sesi tidak sah. Sila log masuk semula.") : t("Akaun ini tidak boleh dipautkan. Semak status sambungan; akaun demo tidak dibenarkan.") };
    if (error instanceof z.ZodError) return { ok: false, message: t("Permintaan tidak sah. Semak kod atau tindakan anda.") };
    // Never serialize database errors, credentials or existing link tokens.
    return { ok: false, message: t("Sambungan tidak dapat dikemas kini. Akaun demo tidak boleh dipautkan. Sila cuba lagi.") };
  }
}
