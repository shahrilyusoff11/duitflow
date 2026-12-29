"use client";

import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useTranslations } from "./language";
import { Icon } from "./icon";
import { BrandMark } from "./brand-mark";
import "./install-app.css";

type InstallPrompt = Event & { prompt(): Promise<{ outcome: "accepted" | "dismissed" }> };
const InstallContext = createContext<{
  installed: boolean; prompt: InstallPrompt | null; clear: () => void;
}>({ installed: false, prompt: null, clear: () => {} });

function subscribe(update: () => void) {
  const standalone = matchMedia("(display-mode: standalone)");
  standalone.addEventListener("change", update);
  window.addEventListener("online", update);
  window.addEventListener("offline", update);
  return () => {
    standalone.removeEventListener("change", update);
    window.removeEventListener("online", update);
    window.removeEventListener("offline", update);
  };
}

function platform() {
  if (!window.isSecureContext || matchMedia("(display-mode: standalone)").matches ||
      ("standalone" in navigator && navigator.standalone)) return null;
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "ios";
  return /Android/.test(navigator.userAgent) ? "android" : "desktop";
}

// Keep the one-shot prompt across client navigation, including a trip through
// sign-in or the demo before the user opens Settings.
export function AppProvider({ children }: { children: ReactNode }) {
  const t = useTranslations();
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(false);
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && window.isSecureContext && "serviceWorker" in navigator) {
      // Storage policies can block workers. The online app still works.
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
    }
    function ready(event: Event) {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    }
    function complete() {
      setPrompt(null);
      setInstalled(true);
    }
    window.addEventListener("beforeinstallprompt", ready);
    window.addEventListener("appinstalled", complete);
    return () => {
      window.removeEventListener("beforeinstallprompt", ready);
      window.removeEventListener("appinstalled", complete);
    };
  }, []);
  return <InstallContext.Provider value={{ installed, prompt, clear: () => setPrompt(null) }}>
    {!online && <div className="offline-notice" role="status">
      {t("Tiada internet. Sambung semula sebelum menyimpan perubahan.")}
    </div>}
    {children}
  </InstallContext.Provider>;
}

export function InstallApp({ compact = false }: { compact?: boolean }) {
  const t = useTranslations();
  const { installed, prompt, clear } = useContext(InstallContext);
  const device = useSyncExternalStore(subscribe, platform, () => null);
  const dialog = useRef<HTMLDialogElement>(null);
  if (!device || installed) return null;
  async function install() {
    if (prompt && device !== "ios") {
      clear();
      try {
        await prompt.prompt();
        return;
      } catch {
        // The browser may withdraw eligibility before the click.
      }
    }
    dialog.current?.showModal();
  }
  const guide = {
    ios: [t("Buka DuitFlow dalam Safari dan tekan Kongsi (Share)."),
      t("Pilih Tambah ke Skrin Utama (Add to Home Screen)."),
      t("Aktifkan Open as Web App jika dipaparkan, kemudian tekan Tambah (Add).")],
    android: [t("Buka DuitFlow dalam Chrome dan tekan menu ⋮."),
      t("Pilih Tambah pada skrin utama atau Pasang apl, kemudian sahkan pemasangan.")],
    desktop: [t("Dalam Chrome atau Edge, cari ikon pemasangan di bar alamat atau pilihan pemasangan dalam menu pelayar."),
      t("Dalam Safari pada Mac, pilih File → Add to Dock.")],
  };
  return <section className="install-app" data-compact={compact} aria-labelledby="install-title">
    <div className="app-badge"><BrandMark /></div>
    <div>
      <h2 id="install-title">{t("DuitFlow di skrin utama")}</h2>
      <p>{t("Buka dashboard terus dari ikon DuitFlow. Sambungan internet diperlukan untuk melihat dan menyimpan rekod.")}</p>
    </div>
    <button type="button" className="button button-dark" onClick={install}>
      <Icon name="install" />{t("Pasang DuitFlow")}
    </button>
    <dialog ref={dialog} className="install-guide" aria-labelledby="install-guide-title">
      <header>
        <h2 id="install-guide-title">{t("Cara memasang DuitFlow")}</h2>
        <button type="button" onClick={() => dialog.current?.close()} aria-label={t("Tutup")}><Icon name="close" size={24} /></button>
      </header>
      <ol>{guide[device].map(step => <li key={step}>{step}</li>)}</ol>
      <p>{t("Jika pilihan ini tiada, anda masih boleh menggunakan DuitFlow dalam pelayar.")}</p>
    </dialog>
  </section>;
}
