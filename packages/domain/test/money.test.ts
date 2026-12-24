import { describe, expect, it } from "vitest";
import { formatMoney } from "../src/money";

const show = (amount: number, divisor: number, suffix: string) => formatMoney(amount, { locale: "en", currency: null, divisor, suffix });

describe("showing amounts", () => {
  it("never rounds a stored amount away", () => {
    expect(show(1_250_000, 1_000_000, "M")).toBe("1.25M");
    expect(show(37_450, 1_000, "k")).toBe("37.45k");
    expect(show(250, 100, "$")).toBe("2.5$");
    expect(show(2_980_000, 1_000, "k")).toBe("2,980k");
  });

  it("keeps the shown shares adding up to the shown pot", () => {
    const shares = [1_250_000, 1_250_000, 500_000];
    const read = (s: string) => Number(s.replace("M", ""));
    expect(shares.map((x) => read(show(x, 1_000_000, "M"))).reduce((a, b) => a + b)).toBe(read(show(3_000_000, 1_000_000, "M")));
  });

  it("puts a space before a unit word, not before a single letter", () => {
    expect(show(200_000, 1_000, "Toman k")).toBe("200\u00a0Toman k");
    expect(show(200_000, 1_000, "k")).toBe("200k");
  });
});
