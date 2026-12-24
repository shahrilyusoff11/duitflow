import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { continueHistory, historyFollowup, parseHistory } from "../../src/lib/telegram/history";
import { parseLedgerChange, parseManagement } from "../../src/lib/telegram/finance-tools";

const now = new Date("2026-11-01T16:15:00Z"); // Monday in Malaysia
const categories = [{ id: "food", name: "Makanan & Minuman", transactionType: "EXPENSE" as const }];

describe("Telegram transaction history", () => {
  it.each([
    ["How much did I spend at Grab last week?", "2026-10-26", "2026-11-01", "Grab"],
    ["Cari transaksi kopi semalam", "2026-11-01", "2026-11-01", "kopi"],
    ["Berapa kali saya beli kopi minggu ni?", "2026-11-02", "2026-11-02", "kopi"],
    ["Cari transaksi kopi 7 hari terakhir", "2026-10-27", "2026-11-02", "kopi"],
    ["Find transactions Grab last year", "2025-01-01", "2025-12-31", "Grab"],
    ["Cari transaksi Grab dari 2024-02-01 hingga 2024-02-29", "2024-02-01", "2024-02-29", "Grab"],
  ])("resolves %s without a model", (text, from, to, keyword) => {
    expect(parseHistory(text, categories, now)).toMatchObject({ query: { from, to, keyword } });
  });
  it("keeps the previous category on a follow-up asking for individual records", () => {
    const next = historyFollowup("Tunjuk transaksi tu", now)!;
    expect(continueHistory({ operation: "spend_by_category", categoryName: "Makanan & Minuman", period: "2024-02" }, next, now))
      .toMatchObject({ query: { categoryName: "Makanan & Minuman", type: "EXPENSE", from: "2024-02-01", to: "2024-02-29" } });
  });
  it.each(["Cari transaksi 2026-11-02 hingga 2026-11-01", "Cari transaksi 2023-02-29", "Cari transaksi semalam hari ini"])("asks about invalid dates in %s", (text) => {
    expect(parseHistory(text, categories, now)).toHaveProperty("error");
  });
  it.each(["Makan RM12", "Bajet makan RM90", "Kenapa belanja naik?", "Should I spend RM90?", "Show my OTP"])("does not search for %s", (text) => {
    expect(parseHistory(text, categories, now)).toBeNull();
  });
  it.each(["Delete all transactions", "Ubah tarikh transaksi 1 ke 2026-02-29", "Tukar transaksi 1 ke -RM1", "Ubah nama transaksi 1 ke kata laluan"])("refuses unsafe edits for %s", (text) => {
    expect(parseLedgerChange(text, categories, now)).toHaveProperty("error");
  });
  it("asks for a type when creating a category and a name for bill removal", () => {
    expect(parseManagement("Create category Sports", categories)).toHaveProperty("error");
    expect(parseManagement("Delete bill all", categories)).toHaveProperty("error");
  });
});
