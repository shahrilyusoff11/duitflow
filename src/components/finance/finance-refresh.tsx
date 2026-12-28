"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// Only refresh a visible, idle account view. A hidden tab or an active
// editor must not lose its draft or run a background poll.
export function FinanceRefresh({ paused = false }: { paused?: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (paused) return;
    let last = 0;
    function check() {
      if (document.hidden || !navigator.onLine || document.querySelector("dialog[open],form[aria-busy=true]") ||
          document.activeElement?.matches("input,textarea,select,[contenteditable]") || Date.now() - last < 5000) return;
      last = Date.now();
      router.refresh();
    }
    const timer = window.setInterval(check,60000);
    document.addEventListener("visibilitychange",check);
    window.addEventListener("focus",check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange",check);
      window.removeEventListener("focus",check);
    };
  }, [paused,router]);
  return null;
}
