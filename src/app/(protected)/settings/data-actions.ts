"use server";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { requireUser } from "@/lib/auth/session";
import { getTranslations } from "@/lib/i18n/server";
import { saveAlerts, clearAccountData } from "@/lib/finance/account-data";
import { languageCookie } from "@/lib/i18n/language";

export async function changeAlerts(form: FormData) {
  const user = await requireUser();
  await saveAlerts(user.id, form.get("alerts"), form.get("display"));
  revalidatePath("/dashboard");
  revalidatePath("/settings");
}
export async function finishAccount(form: FormData) {
  const t = await getTranslations();
  try {
    const user = await requireUser();
    const done = await clearAccountData(user.id, Object.fromEntries(form));
    const jar = await cookies();
    jar.delete(languageCookie);
    jar.delete("duitflow-private");
    for (const cookie of jar.getAll())
      if (/^(?:__Secure-)?duitflow\.session_(?:token|data)/.test(cookie.name)) jar.delete(cookie.name);
    return { done };
  } catch {
    return { error: t("Semakan sudah berubah atau tamat. Muat semula dan sahkan identiti anda.") };
  }
}
