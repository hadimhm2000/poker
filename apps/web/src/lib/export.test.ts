import { readFileSync } from "node:fs";
import ExcelJS from "exceljs";
import { createTranslator } from "next-intl";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next-intl/server", () => ({
  getTranslations: async ({ locale, namespace }: { locale: string; namespace: string }) =>
    createTranslator({ locale, namespace, messages: JSON.parse(readFileSync(new URL(`../../messages/${locale}.json`, import.meta.url), "utf8")) }),
}));

const { buildWorkbook } = await import("./export");
const { readUpload } = await import("./import-read");

const names = ["علی", "=SUM(A1)", "Sara"];
const nets = [300, -100, -200];
const rows = [1, 2, 3].flatMap((g) =>
  names.map((name, i) => ({
    gameId: `g${g}`,
    number: g,
    closedAt: new Date(Date.UTC(2026, g, 10, 12)),
    playerId: `p${i}`,
    name,
    totalIn: 1000,
    cashOut: 1000 + nets[i]! * g,
  })),
);
const home = { name: "جمعه‌شب", currency: null, unitSuffix: "تومان", unitDivisor: 1 };

describe("the Excel export", () => {
  it.each(["fa", "ar", "en", "fr", "it", "ru", "es"])("opens, holds every sheet and reads back into Import (%s)", async (locale) => {
    const debts = [{ from: names[2]!, to: names[0]!, amount: 200, gameNumber: 3, payTo: "6037-0000-0000-0000" }];
    const file = await buildWorkbook({ ...home, locale }, rows as Parameters<typeof buildWorkbook>[1], { debts, bestHands: [] });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(file as unknown as ArrayBuffer);
    expect(wb.worksheets).toHaveLength(4);

    const back = await readUpload(new File([new Uint8Array(file)], "home.xlsx"), 1, []);
    expect(back.error).toBeNull();
    expect(back.games.map((g) => [g.date, g.number, g.status])).toEqual([
      ["2026-02-10", 1, "ok"],
      ["2026-03-10", 2, "ok"],
      ["2026-04-10", 3, "ok"],
    ]);
    expect(back.games[2]!.rows.find((r) => r.name === "Sara")).toEqual({ name: "Sara", totalIn: 1000, cashOut: 400 });
  });

  it("makes a file for a home without games, and never writes a name as a formula", async () => {
    await expect(buildWorkbook({ ...home, locale: "fa" }, [], { debts: [] })).resolves.toBeInstanceOf(Buffer);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await buildWorkbook({ ...home, locale: "en" }, rows as Parameters<typeof buildWorkbook>[1])) as unknown as ArrayBuffer);
    wb.eachSheet((ws) => ws.eachRow((r) => r.eachCell((c) => expect(String(c.value)).not.toMatch(/^=/))));
  });
});
