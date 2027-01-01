"use client";
import { useEffect, useRef, useState } from "react";
import { categoryColours, categoryIcons } from "@/lib/finance/category-style";
import { useTranslations } from "@/components/language";
import { CategoryMark } from "@/components/finance/category-mark";

export function Appearance({
  icon,
  colour,
  name = "",
  income = false,
}: {
  icon?: string | null;
  colour?: string | null;
  name?: string;
  income?: boolean;
}) {
  const t = useTranslations();
  const container = useRef<HTMLDetailsElement>(null);
  const [preview, setPreview] = useState({name, income});
  useEffect(() => {
    const form=container.current?.closest("form");
    if (!form) return;
    const update=()=>{
      const fields=new FormData(form);
      setPreview({name:String(fields.get("name")??""),income:fields.get("transactionType")==="INCOME"});
    };
    form.addEventListener("input",update);
    return ()=>form.removeEventListener("input",update);
  },[]);
  const [mark, setMark] = useState(icon ?? "");
  const [tint, setTint] = useState(colour ?? "");
  const names = {
    food: t("Makanan"),
    car: t("Pengangkutan"),
    receipt: t("Bil"),
    home: t("Rumah"),
    health: t("Kesihatan"),
    ticket: t("Hiburan"),
    briefcase: t("Kerja"),
    wallet: t("Dompet"),
    book: t("Buku"),
    chat: t("Sembang"),
    sparkle: t("Simpanan"),
    tag: t("Tag"),
    pin: t("Lokasi"),
    chart: t("Carta"),
    calendar: t("Kalendar"),
    sun: t("Matahari"),
    moon: t("Bulan"),
    income: t("Pendapatan"),
    expense: t("Perbelanjaan"),
  };
  const colours = {
    mint: t("Hijau"),
    sun: t("Kuning"),
    peach: t("Jingga"),
    lilac: t("Ungu"),
    sand: t("Pasir"),
    iris: t("Lavender"),
  };
  return (
    <details ref={container} className="df-icons">
      <summary>
        <CategoryMark {...preview} style={{ icon: mark, colour: tint }} /> {t("Ikon dan warna")}
      </summary>
      <input type="hidden" name="icon" value={mark} />
      <input type="hidden" name="colour" value={tint} />
      <div className="df-palette">
        {categoryIcons.map((id) => (
          <button key={id} type="button" aria-label={names[id]} aria-pressed={id === mark} onClick={() => setMark(id)}>
            <CategoryMark name="" style={{ icon: id, colour: tint }} />
          </button>
        ))}
      </div>
      <div className="df-palette">
        {categoryColours.map((id) => (
          <button
            type="button"
            key={id}
            aria-label={colours[id]}
            aria-pressed={id === tint}
            onClick={() => setTint(id)}
          >
            <span style={{ background: "var(--" + id + ")" }} />
          </button>
        ))}
      </div>
      <button
        className="inline-link"
        type="button"
        onClick={() => {
          setMark("");
          setTint("");
        }}
      >
        {t("Automatik")}
      </button>
    </details>
  );
}
