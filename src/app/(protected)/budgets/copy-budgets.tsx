"use client";

import { useActionState, useState } from "react";
import { Icon } from "@/components/icon";
import { mutateFinance, type MutationState } from "../actions";

type Option = { selection: string; name: string; amount: string; warningAt: number };

async function saveSelection(previous: MutationState, form: FormData) {
  try {
    return await mutateFinance(previous, form);
  } catch {
    return { ok: false, message: "Salinan belum dapat disahkan. Muat semula untuk menyemak bajet." };
  }
}

export function CopyBudgets({ period, from, to, options, limit, initiallyOpen }: {
  period: string; from: string; to: string; options: Option[]; limit: number; initiallyOpen: boolean;
}) {
  const limited = options.length > limit;
  const [open, setOpen] = useState(initiallyOpen);
  const [selected, setSelected] = useState(() => new Set(limited ? [] : options.map((row) => row.selection)));
  const [state, action, pending] = useActionState(async (previous: MutationState, form: FormData) => {
    const result = await saveSelection(previous, form);
    if (result.ok) {
      setOpen(false);
      setSelected(new Set());
    }
    return result;
  }, { ok: false, message: "" });
  const count = options.filter((row) => selected.has(row.selection)).length;
  const clear = limited || count === options.length;

  if (!options.length && !state.message) return null;
  return <div className="budget-copy">
    {options.length > 0 && <>
      <button className="copy-toggle" type="button" aria-expanded={open} aria-controls="pilihan-bajet"
        onClick={() => setOpen(!open)} disabled={pending}>
        <Icon name="calendar" size={21} />
        <span>Salin bajet dari {from}<small>{options.length} kategori tersedia</small></span>
        <Icon name="chevron" />
      </button>
      <form id="pilihan-bajet" action={action} hidden={!open} aria-busy={pending}>
        <input type="hidden" name="operation" value="copyBudgets" />
        <input type="hidden" name="period" value={period} />
        <fieldset disabled={pending}>
          <legend>Pilih had dan ambang amaran untuk {to}. Bajet sedia ada dikekalkan.</legend>
          {limited && <p>Pilih sehingga {limit} kategori pada satu masa.</p>}
          {options.map(({ selection, name, amount, warningAt }) => (
            <label key={selection}>
              <input type="checkbox" name="selection" value={selection} checked={selected.has(selection)}
                disabled={count >= limit && !selected.has(selection)}
                onChange={(event) => {
                  const next = new Set(selected);
                  if (event.target.checked) next.add(selection);
                  else next.delete(selection);
                  setSelected(next);
                }} />
              <span>{name}<small>Amaran pada {warningAt}%</small></span>
              <strong>{amount}</strong>
            </label>
          ))}
          <footer>
            <button type="button" className="text-link" disabled={limited && !count} onClick={() =>
              setSelected(new Set(clear ? [] : options.map((row) => row.selection)))}>
              {clear ? "Kosongkan pilihan" : "Pilih semua"}
            </button>
            <button type="submit" className="button" disabled={!count}>
              {pending ? "Menyalin…" : `Salin ${count} bajet`}
            </button>
          </footer>
        </fieldset>
      </form>
    </>}
    {state.message && <div className="copy-feedback" role={state.ok ? "status" : "alert"}>
      <Icon name={state.ok ? "check" : "alert"} />
      <span>{state.message}</span>
      {!state.ok && <button type="button" className="text-link" onClick={() => window.location.reload()}>Muat semula</button>}
    </div>}
  </div>;
}
