import { describe, expect, it } from "vitest";
import { groupByMonth } from "./months";

const d = (s: string) => new Date(`${s}T12:00:00Z`);

describe("games by month", () => {
  // 1 Dey 1405 is 22 December 2026.
  const days = [d("2026-12-23"), d("2026-12-22"), d("2026-12-20"), d("2026-12-01"), d("2026-11-10")];

  it("uses Solar Hijri months for Persian", () => {
    const g = groupByMonth(days, (x) => x, "fa");
    expect(g.map((m) => [m.key, m.month, m.year, m.items.length])).toEqual([
      ["1405-10", "دی", "۱۴۰۵", 2],
      ["1405-9", "آذر", "۱۴۰۵", 2],
      ["1405-8", "آبان", "۱۴۰۵", 1],
    ]);
  });

  it("uses Gregorian months elsewhere, and keeps the same month of two years apart", () => {
    const g = groupByMonth([...days, d("2025-11-10")], (x) => x, "en");
    expect(g.map((m) => [m.key, m.month, m.year, m.items.length])).toEqual([
      ["2026-12", "December", "2026", 4],
      ["2026-11", "November", "2026", 1],
      ["2025-11", "November", "2025", 1],
    ]);
  });
});
