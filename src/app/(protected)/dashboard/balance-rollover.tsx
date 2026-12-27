"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { todayInMalaysia } from "@/lib/finance/dates";

// Recheck the server's calendar when a dashboard stays open overnight.
// Avoid replacing quick entry while the user is typing a transaction.
export function BalanceRollover({ today }: { today: string }) {
  const router = useRouter();
  useEffect(() => {
    const midnight = Date.parse(today + "T00:00:00+08:00") + 86_400_000;
    let requested = false;
    function check() {
      if (requested || document.hidden || document.querySelector("dialog[open]")) return;
      const day = todayInMalaysia();
      if (day <= today) return;
      requested = true;
      if (day.slice(0, 7) !== today.slice(0, 7) && new URLSearchParams(location.search).has("month")) {
        router.replace("/dashboard", { scroll: false });
      } else router.refresh();
    }
    const timer = window.setTimeout(check, Math.max(0, midnight - Date.now()) + 500);
    document.addEventListener("visibilitychange", check);
    document.addEventListener("close", check, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
      document.removeEventListener("close", check, true);
    };
  }, [today, router]);
  return null;
}
