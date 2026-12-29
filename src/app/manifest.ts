import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "DuitFlow",
    short_name: "DuitFlow",
    lang: "ms-MY",
    description: "Rancang bajet, catat belanja dan pantau simpanan anda.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#fffbf2",
    theme_color: "#fffbf2",
    categories: ["finance", "productivity"],
    icons: [
      { src: "/app-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/app-icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/app-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
