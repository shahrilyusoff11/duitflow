import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

const sans = localFont({ src: "./fonts/dm-sans.woff2", weight: "400 900", variable: "--dm" });
const display = localFont({ src: "./fonts/bricolage.woff2", weight: "600 800", variable: "--bricolage" });

export const metadata: Metadata = {
  title: "DuitFlow — Kewangan harian, lebih teratur",
  description: "Catat belanja melalui chat, pantau bajet melalui dashboard. Teroka demo baca sahaja DuitFlow dengan data rekaan, MYR dan tarikh Malaysia.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ms-MY" className={`${sans.variable} ${display.variable}`} suppressHydrationWarning>
      <head>
        {/* Restore only an explicit choice before first paint. CSS follows the device otherwise. */}
        <script dangerouslySetInnerHTML={{ __html: `
          try {
            const theme = localStorage.getItem("duitflow-theme");
            if (theme === "dark" || theme === "light") document.documentElement.dataset.theme = theme;
          } catch {}
        ` }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
