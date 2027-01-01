"use client";

import { WalletImpact, WalletSelect } from "@/components/finance/wallet-select";
import { Fragment, useRef, useState, useTransition } from "react";
import { draftTransaction } from "@/app/(protected)/actions";
import { useTranslations } from "@/components/language";
import { Icon } from "@/components/icon";
import { AmountInput, useAmountsHidden } from "./privacy";
import { TypeCategoryFields } from "./type-category-fields";
import type { Categories } from "./views";

type Draft = NonNullable<Awaited<ReturnType<typeof draftTransaction>>["draft"]>;

export function EntryFields({ categories, initialDate, quick = false, preset }: {
  categories: Categories; initialDate: string; quick?: boolean;
  preset?: { categoryId: string; description: string };
}) {
  const t = useTranslations();
  const hidden = useAmountsHidden();
  const [composing, setComposing] = useState(false);
  const [text, setText] = useState("");
  const [suggestion, setSuggestion] = useState("");
  const [description, setDescription] = useState(preset?.description);
  const date = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<{ revision: number; draft: Draft }>();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const draft = parsed?.draft;
  const type = draft?.type ?? (categories.some(c => c.transactionType === "EXPENSE") ? "EXPENSE" : "INCOME");
  function prepare() {
    if (pending || !text.trim()) return;
    setError("");
    start(async () => {
      try {
        const result = await draftTransaction(text, date.current?.value || initialDate);
        if (!result.draft) return setError(result.error);
        const draft = result.draft;
        setDescription(draft.description);
        setSuggestion("");
        setParsed(current => ({ revision: (current?.revision ?? 0) + 1, draft }));
        setComposing(false);
      } catch {
        setError(t("Sambungan terganggu. Sila cuba lagi."));
      }
    });
  }
  const direction = <TypeCategoryFields categories={categories} initialType={type}
    initialCategory={draft ? draft.categoryId : preset?.categoryId} segmented={quick} shortcuts onCategoryChange={quick ? setSuggestion : undefined} />;
  const dateField = <label>{t("Tarikh")}<input ref={date} name="occurredOn" type="date"
    defaultValue={draft?.occurredOn ?? initialDate} min="2000-01-01" max="2100-12-31" required /></label>;
  const wallet = <><WalletSelect initial={draft?.walletId} /><WalletImpact /></>;
  return <>
    <div className="phrase-entry" data-open={composing}>
      <button type="button" className="phrase-toggle" disabled={pending} aria-expanded={composing}
        onClick={() => { setError(""); setComposing(!composing); }}>
        <Icon name="chat" />{composing ? t("Kembali ke borang") : t("Isi dengan ayat")}<Icon name="chevron" size={16} />
      </button>
      {composing && <>
        <label>{t("Satu transaksi")}
          <input autoFocus type={hidden ? "password" : "text"} value={text} maxLength={500} autoComplete="off"
            disabled={pending} placeholder={hidden ? "••••" : t("Contoh: Makan nasi ayam RM12 tadi")}
            onChange={event => { setText(event.target.value); setError(""); }}
            onKeyDown={event => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); prepare(); }
            }} />
        </label>
        <p>{t("Semak borang sebelum simpan. Ayat ini diproses dalam DuitFlow.")}</p>
        {error && <p role="alert" className="form-error">{error}</p>}
        <button type="button" className="button" disabled={!text.trim() || pending} onClick={prepare}>
          {pending ? t("Membaca…") : t("Isi borang")}<Icon name="arrow" />
        </button>
      </>}
    </div>
    <Fragment key={parsed?.revision}>
      {draft && <p className="draft-note" role="status">{!draft.amount ? t("Masukkan amaun dan semak butiran.") :
        !draft.categoryId ? t("Pilih kategori dan semak butiran.") : t("Draf tersedia. Semak sebelum simpan.")}</p>}
      <label className="entry-amount">{t("Amaun (MYR)")}<AmountInput name="amount" inputMode="decimal" defaultValue={draft?.amount}
        placeholder={quick ? "0.00" : "RM12.50"} maxLength={80} required title={t("Amaun positif, maksimum dua tempat perpuluhan. Contoh: RM12.50 atau 12 ringgit 50 sen.")} /></label>
      {direction}
      <label>{t("Keterangan")}<input name="description" value={description ?? suggestion}
        onChange={event => setDescription(event.target.value)}
        onFocus={event => { if (description === undefined && suggestion) event.target.select(); }}
        placeholder={t("Contoh: Makan tengah hari")} maxLength={500} required /></label>
      {!quick && <>{dateField}{wallet}</>}
    </Fragment>
    {quick ? <div className="entry-extras">
      <Fragment key={parsed?.revision}>{dateField}{wallet}</Fragment>
      <details className="entry-tags">
        <summary><Icon name="tag" />{t("Projek & tag")}<Icon name="chevron" size={16} /></summary>
        <input aria-label={t("Projek & tag")} name="tags" maxLength={350} placeholder={t("Percutian, Keluarga")} />
        <p>{t("Pisahkan tag dengan koma.")}</p>
      </details>
    </div> : <label>{t("Projek & tag")}<input name="tags" maxLength={350} placeholder={t("Percutian, Keluarga")} /></label>}
  </>;
}
