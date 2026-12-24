import { describe, expect, it } from "vitest";
import { normalizeDigits, parseAmount, toInputValue } from "./format";

describe("typing amounts", () => {
  it("parses plain, Persian-digit and separator forms", () => {
    expect(parseAmount("200", 1)).toBe(200);
    expect(parseAmount("۲۰۰", 1000)).toBe(200000);
    expect(parseAmount("200,000", 1)).toBe(200000);
    expect(parseAmount("200٬000", 1)).toBe(200000);
    expect(parseAmount(" 1٬500٬000 ", 1)).toBe(1500000);
  });

  it("reads a dot between 3-digit groups as a thousands separator (Iranian habit)", () => {
    expect(parseAmount("200.000", 1)).toBe(200000);
    expect(parseAmount("1.500.000", 1)).toBe(1500000);
    expect(parseAmount("۱.۲۵۰.۰۰۰", 1)).toBe(1250000);
    // A real decimal point survives.
    expect(parseAmount("2.5", 1000)).toBe(2500);
    // Finer than the smallest unit: refused, never rounded behind the host's back.
    expect(parseAmount("2.5", 1)).toBeNull();
  });

  it("reads one dot as a decimal point where amounts are typed in thousands or millions", () => {
    expect(parseAmount("1.250", 1_000_000)).toBe(1_250_000);
    expect(parseAmount("۱٫۲۵۰", 1_000_000)).toBe(1_250_000);
    expect(parseAmount("1.1", 1_000_000)).toBe(1_100_000);
    expect(parseAmount("2.50", 100)).toBe(250);
    expect(parseAmount("0.0005", 1000)).toBeNull();
  });

  it("rejects garbage", () => {
    expect(parseAmount("", 1)).toBeNull();
    expect(parseAmount("abc", 1)).toBeNull();
    expect(parseAmount("12..5", 1)).toBeNull();
    expect(parseAmount("-5", 1)).toBeNull();
  });

  it("normalizeDigits only merges 3-digit groups, not other decimals", () => {
    expect(normalizeDigits("2.50")).toBe("2.50");
    expect(normalizeDigits("20.5")).toBe("20.5");
    expect(normalizeDigits("1.234")).toBe("1234");
  });

  it("round-trips an input value", () => {
    expect(toInputValue(200000, 1000)).toBe("200");
    expect(parseAmount(toInputValue(250000, 1000)!, 1000)).toBe(250000);
    for (const [amount, divisor] of [[37125, 1000], [1125000, 1000000], [1234567, 1000], [1005, 100]] as const) {
      expect(parseAmount(toInputValue(amount, divisor), divisor)).toBe(amount);
    }
  });
});
