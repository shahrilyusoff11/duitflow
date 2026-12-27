import { describe, expect, it } from "vitest";
import { maxPaste, parseBudgetNote, summarizePlan } from "../../src/lib/finance/monthly-draft";

const parse = (text: string) => parseBudgetNote(text, "Komitmen");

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
