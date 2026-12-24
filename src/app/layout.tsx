import { LanguageProvider } from "@/components/language";
import { getTranslations } from "@/lib/i18n/server";
import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

const sans = localFont({ src: "./fonts/dm-sans.woff2", weight: "400 900", variable: "--dm" });
const display = localFont({ src: "./fonts/bricolage.woff2", weight: "600 800", variable: "--bricolage" });

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  return {
    title: t("DuitFlow — Kewangan harian, lebih teratur"),
    description: t("Catat belanja melalui chat, pantau bajet melalui dashboard. Teroka demo baca sahaja DuitFlow dengan data rekaan, MYR dan tarikh Malaysia."),
  };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const t = await getTranslations();
  return (
    <html lang={t.locale} className={`${sans.variable} ${display.variable}`} data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        {/* Restore only an explicit choice before first paint. CSS follows the device otherwise. */}
        <script dangerouslySetInnerHTML={{ __html: `
          try {
            const theme = localStorage.getItem("duitflow-theme");
            if (theme === "dark" || theme === "light") document.documentElement.dataset.theme = theme;
          } catch {}
        ` }} />
      </head>
      <body><LanguageProvider language={t.language}>{children}</LanguageProvider></body>
    </html>
  );
}
