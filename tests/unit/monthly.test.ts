import { describe, expect, it } from "vitest";
import { maxPaste, monthlyEdits, parseBudgetNote, summarizePlan, type MonthlyDraft } from "../../src/lib/finance/monthly-draft";

const parse = (text: string) => parseBudgetNote(text, "Komitmen");

describe("monthly edit state", () => {
  const saved = parse("Gaji RM1200\nKantin\n- Jus RM4\n- Roti RM2\nBuku\n- Komik RM9").draft;
  const edit = (draft: MonthlyDraft) => monthlyEdits(draft, saved, "Komitmen");
  const blank = { id: "unused", name: "", amount: "", paid: false };

  it("ignores currency formatting, trimmed text, empty lines and untouched controls", () => {
    const draft = structuredClone(saved);
    draft.salary = " RM 1,200.0 ";
    draft.groups[0].items[0].amount = "4";
    draft.groups[0].items[0].name = " Jus ";
    draft.integrated = false;
    draft.groups[1].items.push(blank);
    draft.groups.push({ name: "", categoryId: null, saving: false, items: [blank] });
    expect(edit(draft)).toMatchObject({ dirty: false, canSave: false });
    expect(edit(draft).values.groups).toEqual(saved.groups);
    const fresh = { salary: "", integrated: true, groups: [{ name: "Komitmen", categoryId: null, saving: false, items: [blank] }] };
    expect(monthlyEdits(fresh, null, "Komitmen")).toMatchObject({ dirty: false, canSave: false });
  });

  it("detects meaningful changes and returns to clean when each is reverted", () => {
    const draft = structuredClone(saved);
    const item = draft.groups[0].items[0];
    const changed = () => expect(edit(draft)).toMatchObject({ dirty: true, canSave: true });
    const clean = () => expect(edit(draft).dirty).toBe(false);
    item.paid = true; changed(); item.paid = false; clean();
    item.amount = "4.01"; changed(); item.amount = "4"; clean();
    draft.groups.reverse(); changed(); draft.groups.reverse(); clean();
    draft.groups[0].categoryId = "cafe"; changed(); draft.groups[0].categoryId = null; clean();
    draft.integrated = true; changed(); draft.integrated = false; clean();
    item.link = { kind: "debt", id: "loan" }; changed(); delete item.link; clean();
  });

  it("protects invalid fields and new headings while reserving deletion for an empty saved budget", () => {
    const draft = structuredClone(saved);
    draft.groups[1].items[0].amount = "3.141";
    expect(edit(draft)).toMatchObject({ dirty: true, canSave: false, deleting: false });
    draft.groups = [{ name: "Weekend", saving: false, categoryId: null, items: [blank] }];
    expect(edit(draft)).toMatchObject({ dirty: true, canSave: false, deleting: false, pendingHeading: true });
    draft.groups = [];
    expect(edit(draft)).toMatchObject({ dirty: true, canSave: false, deleting: true });
    expect(monthlyEdits(draft, null, "Komitmen")).toMatchObject({ dirty: true, canSave: false, deleting: false });
  });
});

describe("private monthly notes", () => {
  it("reads escaped Malay notes without accepting computed fields or counting a summary twice", () => {
    const note = parse([
      "📌 BAJET FEBRUARI 2028", "", "💵 GAJI BERSIH: RM 3,123.01", "━━━━━━━━━━",
      "📚 Buku", "\\- Buku 1: RM 111.11", "\\- Buku 2: RM 12.90", "Subtotal: RM 999", "",
      "🥗 Kantin", "- ✅ Lunch: RM 9.50", "Subtotal: RM 9.50", "💰 Simpanan", "- Saving: RM 700.01",
      "💰 RINGKASAN KEWANGAN", "💵 Gaji Bersih: RM 3,123.01", "💸 Jumlah Komitmen: RM 999.99",
      "🏦 Simpanan: RM 700.01", "💳 Jumlah Keseluruhan: RM 999", "💚 BAKI GAJI: RM 123",
      "✅ STATUS: BAJET POSITIF", "Baki selepas semua perbelanjaan: RM 123",
    ].join("\\\r\n"));
    expect(note.errors).toEqual([]);
    expect(note.month).toBe("2028-02");
    expect(note.draft.groups.map(g => g.name)).toEqual(["📚 Buku", "🥗 Kantin", "💰 Simpanan"]);
    expect(note.draft.groups[0].items[0].name).toBe("Buku 1");
    expect(summarizePlan(note.draft)).toMatchObject({
      subtotals: ["124.01", "9.50", "700.01"], commitments: "133.51", savings: "700.01",
      total: "833.52", remaining: "2289.49", paid: "9.50", outstanding: "124.01", invalid: false,
    });
  });

  it("supports short lists, English month names and negative, balanced or unknown remainders", () => {
    const note = parse("Budget December 2024\nNet salary RM1,000\nRent 800\nSavings 200");
    expect(note.month).toBe("2024-12");
    expect(summarizePlan(note.draft)).toMatchObject({ remaining: "0.00", savings: "200.00", percent: "100.00" });
    note.draft.groups[0].items[0].amount = "800.01";
    expect(summarizePlan(note.draft).remaining).toBe("-0.01");
    expect(summarizePlan(parse("🥙 Cafe\n• Teh RM2.10").draft).remaining).toBeNull();
  });

  it("requires review of malformed money, conflicting salary or an oversized paste", () => {
    expect(parse("Gaji 80\nGaji 90\n- Roti: RM1.222\n- Y: -7\n- X: RM0\n- Z").errors).toEqual([2, 3, 4, 5, 6]);
    expect(parse("x".repeat(maxPaste + 1)).tooLarge).toBe(true);
    expect(parse("Roti RM4\n".repeat(201)).tooLarge).toBe(true);
  });
});
