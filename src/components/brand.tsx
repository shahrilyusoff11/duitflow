import { BrandMark } from "./brand-mark";
import { getTranslations } from "@/lib/i18n/server";
import Link from "next/link";

export async function Brand({ href = "/" }: { href?: string }) {
  const t = await getTranslations();
  return <Link href={href} className="brand" aria-label={href === "/" ? t("DuitFlow, halaman utama") : "DuitFlow, dashboard"}>
    <BrandMark />
    DuitFlow
  </Link>;
}
