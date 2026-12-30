import { describe, expect, it } from "vitest";
import { approachingPayday, calendarPeriod, cycleChanges, displayCycleDates, inPeriod, periodDates, periodDays, suggestCycle, validCycle } from "../../src/lib/finance/budget-period";
import { maxPaste, monthlyEdits, parseBudgetNote, summarizePlan, type MonthlyDraft } from "../../src/lib/finance/monthly-draft";

const parse = parseBudgetNote;

describe("budget period boundaries", () => {
  it("labels the inclusive dates below a budget month and shows both years across New Year", () => {
    const january = { start: "2027-01-04", end: "2027-02-04" };
    expect(displayCycleDates(january, "ms-MY")).toBe("4 Jan – 3 Feb 2027");
    expect(displayCycleDates(january, "ms-MY", "2027-01")).toBe("4 Jan – 3 Feb");
    const december = { start: "2026-12-04", end: "2027-01-04" };
    expect(displayCycleDates(december, "ms-MY")).toBe("4 Dis 2026 – 3 Jan 2027");
    expect(displayCycleDates(december, "ms-MY", "2026-12")).toBe("4 Dis – 3 Jan 2027");
    expect(displayCycleDates(december, "en-MY", "2027-01")).toBe("4 Dec 2026 – 3 Jan");
  });

  it("shows the arrival shortcut only on the three dates immediately before the first or next payday", () => {
    const cycle = { start: "2027-01-04", end: "2027-02-04" };
    expect(approachingPayday(cycle, "2026-12-31")).toBeNull();
    for (const day of ["01", "02", "03"]) {
      expect(approachingPayday(cycle, "2027-01-" + day)).toBe(cycle.start);
      expect(approachingPayday(cycle, "2027-02-" + day)).toBe(cycle.end);
    }
    for (const day of ["2027-01-04", "2027-01-31", "2027-02-04", "2027-02-05"]) {
      expect(approachingPayday(cycle, day)).toBeNull();
    }
    expect(approachingPayday({ start: "2028-02-04", end: "2028-03-01" }, "2028-02-27")).toBe("2028-03-01");
  });

  it("clamps suggested paydays for shorter months and includes leap day in the right budget", () => {
    expect(suggestCycle("2027-01-31").end).toBe("2027-02-28");
    expect(suggestCycle("2028-01-31").end).toBe("2028-02-29");
    const february = { start: "2028-02-04", end: "2028-03-01" };
    expect(periodDates(february)).toEqual({ from: "2028-02-04", to: "2028-02-29" });
    expect(periodDays(february)).toBe(26);
    expect(inPeriod(february, "2028-03-01")).toBe(false);
    expect(inPeriod(calendarPeriod("2028-03"), "2028-03-01")).toBe(true);
  });

  it("requires a real local date and at least one day in the named month", () => {
    const oneDay = { start: "2026-12-30", end: "2027-01-02" };
    expect(validCycle("2027-01", oneDay)).toBe(true);
    expect(validCycle("2027-01", { ...oneDay, end: "2027-01-01" })).toBe(false);
    expect(validCycle("2027-01", { ...oneDay, end: "2027-02-29" })).toBe(false);
    expect(validCycle("2027-01", { ...oneDay, start: "" })).toBe(false);
  });

  it("requires review for a shared cutoff but leaves unrelated months untouched", () => {
    const current = { start: "2027-01-04", end: "2027-02-04" };
    const after = { month: "2027-02", start: current.end, end: "2027-03-01", cycle: true, closed: false, revision: "next" };
    const opening = { start: "2027-01-28", payday: current.end, decided: false, revision: "estimate" };
    const context = { before: null, after, opening };
    const early = { ...current, end: "2027-02-02" };
    expect(cycleChanges("2027-01", current, early, context)).toMatchObject({
      review: { after: "next", opening: "estimate" }, openingBoundary: early.end, conflict: false,
    });
    expect(cycleChanges("2027-01", current, early, { ...context, opening: { ...opening, decided: true } }).conflict).toBe(true);
    expect(cycleChanges("2027-01", current, early, {
      before: null, after: { ...after, start: "2027-02-05" }, opening: null,
    }).review).toEqual({});
  });
});

describe("monthly edit state", () => {
  const saved = parse("Gaji RM1200\nKantin\n- Jus RM4\n- Roti RM2\nBuku\n- Komik RM9").draft;
  const edit = (draft: MonthlyDraft) => monthlyEdits(draft, saved);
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
    const fresh = { salary: "", integrated: true, groups: [{ name: "", ungrouped: true as const, categoryId: null, saving: false, items: [blank] }] };
    expect(monthlyEdits(fresh, null)).toMatchObject({ dirty: false, canSave: false });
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
    expect(monthlyEdits(draft, null)).toMatchObject({ dirty: true, canSave: false, deleting: false });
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
