import "server-only";
import { cookies } from "next/headers";
import { languageCookie, readLanguage } from "./language";
import { translations } from "./web";

export async function getTranslations() {
  const preference = (await cookies()).get(languageCookie)?.value;
  return translations[readLanguage(preference)];
}
