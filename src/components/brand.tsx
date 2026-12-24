import { getTranslations } from "@/lib/i18n/server";
import Link from "next/link";

export async function Brand({ href = "/" }: { href?: string }) {
  const t = await getTranslations();
  return <Link href={href} className="brand" aria-label={href === "/" ? t("DuitFlow, halaman utama") : "DuitFlow, dashboard"}>
    <svg className="brand-mark" width="45" height="42" viewBox="0 0 48 44" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" aria-hidden="true">
      <g transform="rotate(-8 24 22)">
        <path d="M4 15Q4 11 9 10L35 7Q39 7 39 12V26H4Z" fill="#ff702d"/>
        <path d="M10 14 18 3l17 9-3 6z" fill="#a4e8b9"/>
        <path d="M17 15 32 3l8 12z" fill="#a4e8b9"/>
        <path d="M4 14Q4 16 9 16H39Q43 16 43 20V35Q43 40 38 40H10Q4 40 4 34Z" fill="#ff6727"/>
        <path d="M45 23H37a5 5 0 0 0 0 10h8z" fill="#ffda66"/>
        <path d="M37 28h.2M12 24v2M23 24v2M14 31q4 5 8 0" strokeLinecap="round"/>
      </g>
    </svg>
    DuitFlow
  </Link>;
}
