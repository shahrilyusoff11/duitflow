import { describe, expect, it, vi } from "vitest";
import { categoryLabel, readLanguage } from "@/lib/i18n/language";
import { translations } from "@/lib/i18n/web";
import { botLanguage, botText, withBotLanguage } from "@/lib/i18n/bot";
import { webMessages } from "@/lib/i18n/web-messages";
import { botMessages } from "@/lib/i18n/bot-messages";
import { billScheduleLabel } from "@/lib/finance/bill-schedule";
import { displayDate } from "@/lib/finance/dates";
import { parseBillIntent } from "@/lib/telegram/bills";
import { planRequest } from "@/lib/telegram/planning";
import { matchCategory } from "@/lib/ai/interpret";

vi.mock("server-only", () => ({}));

describe("Malay and English presentation", () => {
  it("defaults to English for missing and unrecognised values", () => {
    for (const value of [undefined, "ms", "constructor", "../en", "en-US", false]) {
      expect(readLanguage(value)).toBe(value==="ms"?"ms":"en");
    }
    expect(readLanguage("en")).toBe("en");
    expect(translations.en("{0} transaksi", 1)).toBe("1 transaction");
    expect(translations.en("{0} transaksi", 0)).toBe("0 transactions");
    expect(translations.ms("{0} transaksi", 1)).toBe("1 transaksi");
  });

  it.each([0, 1, 2])("uses the English planning forms for %i", count => {
    const suffix = count === 1 ? "" : "s";
    withBotLanguage("en", () => {
      expect(botText("{0}/bulan · {1} bulan lagi", "RM 10.00", String(count))).toBe(`RM 10.00/month · ${count} month${suffix} left`);
      expect(botText("Sebelum gaji {0} · {1} hari termasuk hari ini", "8 May", count)).toBe(`Until payday on 8 May · ${count} day${suffix} including today`);
      expect(botText("Jumlah {0}: {1} · {2} rekod", "food", "RM 12.00", count)).toBe(`Total food: RM 12.00 · ${count} record${suffix}`);
    });
    expect(translations.en("Berjaya import {0} transaksi.", count)).toBe(`Imported ${count} transaction${suffix}.`);
    expect(translations.en("{0} bulan lagi", String(count))).toBe(`${count} month${suffix} left`);
    expect(translations.en("{0} hari hingga gaji seterusnya pada {1}", count, "8 May")).toBe(`${count} day${suffix} until your next payday on 8 May`);
  });

  it("preserves every interpolation and treats the inserted text as data", () => {
    const slots = (text: string) => text.match(/\{\d+\}/g)?.sort() ?? [];
    for (const catalog of [webMessages, botMessages]) {
      for (const [malay, english] of Object.entries(catalog)) {
        expect(english.trim()).not.toBe("");
        expect(slots(english), malay).toEqual(slots(malay));
      }
    }
    expect(translations.en("Buang penapis {0}", "Gaji {1} $&")).toBe("Remove filter Gaji {1} $&");
  });

  it("translates only a matching original seed and keeps exact custom category matches first", () => {
    const id = "example:default:food";
    expect(categoryLabel("en", "Makanan & Minuman", id)).toBe("Food & Drinks");
    expect(categoryLabel("en", "Gaji", id)).toBe("Gaji");
    expect(categoryLabel("en", "Gaji", "custom")).toBe("Gaji");
    const original = { id, name: "Makanan & Minuman", transactionType: "EXPENSE" as const };
    const custom = { ...original, id: "custom", name: "Food & Drinks" };
    expect(matchCategory("Food & Drinks", [original], "EXPENSE")).toEqual(original);
    expect(matchCategory("Food & Drinks", [original, custom], "EXPENSE")).toEqual(custom);
  });

  it("uses the same Malaysian calendar day and bill schedule", () => {
    expect(displayDate("2026-08-01")).toBe("1 Ogo 2026");
    expect(displayDate("2026-08-01", translations.en.locale)).toBe("1 Aug 2026");
    const bill = { cadence: "MONTHLY" as const, endsOn: null, paymentLimit: 6, paymentsMade: 1 };
    expect(billScheduleLabel(bill, "en")).toBe("Instalments · 1/6 paid");
    expect(billScheduleLabel(bill, "ms")).toBe("Ansuran · 1/6 dibayar");
  });

  it("keeps overlapping Telegram updates independent", async () => {
    const labels = await Promise.all((["ms", "en", "ms", "en"] as const).map((choice) =>
      withBotLanguage(choice, async () => {
        await new Promise((resolve) => setTimeout(resolve, 1));
        return botText("Sahkan");
      })));
    expect(labels).toEqual(["Sahkan", "Confirm", "Sahkan", "Confirm"]);
    expect(botLanguage()).toBe("ms");
  });

  it("accepts English bill instructions and planning options with the same reviewed actions", () => {
    const now = new Date("2026-11-30T16:01:00Z");
    expect(parseBillIntent("Add bill Internet RM90 monthly due tomorrow", now))
      .toEqual(parseBillIntent("Tambah bil Internet RM90 setiap bulan esok", now));
    expect(parseBillIntent("Paid bill Internet yesterday", now))
      .toEqual(parseBillIntent("Dah bayar bil Internet semalam", now));
    expect(planRequest("Priority savings")).toEqual(planRequest("Keutamaan simpanan"));
    expect(planRequest("Add RM50 to fund wedding")).toMatchObject({ kind: "fund", name: "wedding", action: "add" });
    expect(planRequest("Delete all memory")).toMatchObject({ kind: "change", field: "all" });
  });
});
