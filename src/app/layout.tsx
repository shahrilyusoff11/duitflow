import { LanguageProvider } from "@/components/language";
import { getTranslations } from "@/lib/i18n/server";
import type { Metadata, Viewport } from "next";
import { AppProvider } from "@/components/install-app";
import { startupImages } from "@/lib/startup-images";
import localFont from "next/font/local";
import "./globals.css";

const sans = localFont({ src: "./fonts/dm-sans.woff2", weight: "400 900", variable: "--dm" });
const display = localFont({ src: "./fonts/bricolage.woff2", weight: "600 800", variable: "--bricolage" });

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fffbf2" },
    { media: "(prefers-color-scheme: dark)", color: "#191817" },
  ],
};

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  return {
    title: t("DuitFlow — Dari hari gaji hingga hujung bulan"),
    description: t("Rancang bajet, urus komitmen dan lihat berapa yang boleh anda belanjakan setiap hari. Catat belanja di web atau Telegram."),
    applicationName: "DuitFlow",
    appleWebApp: {
      capable: true, title: "DuitFlow", statusBarStyle: "default",
      startupImage: startupImages.map(({ url, media }) => ({ url, media })),
    },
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
      <body><LanguageProvider language={t.language}><AppProvider>{children}</AppProvider></LanguageProvider></body>
    </html>
  );
}
