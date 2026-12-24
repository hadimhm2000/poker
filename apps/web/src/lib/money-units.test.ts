import { describe, expect, it } from "vitest";
import { MONEY_UNITS, fullAmount, moneySettingsOf, parseUnitChoice, scalesOf } from "./money-units";

describe("money units", () => {
  it("recognises every choice again, in every language it may have been saved in", () => {
    for (const unit of MONEY_UNITS)
      for (const scale of scalesOf(unit))
        for (const locale of ["fa", "ar", "en", "es", "fr", "it", "ru"])
          expect(parseUnitChoice(moneySettingsOf(unit, scale, "", locale)), `${unit} ${scale} ${locale}`).toEqual({ unit, scale });
  });

  it("keeps a unit name typed before the list existed", () => {
    expect(parseUnitChoice({ currency: null, unitSuffix: "seeds", unitDivisor: 1 })).toEqual({ unit: "custom", scale: 1 });
    expect(moneySettingsOf("custom", 1, " seeds ", "en").unitSuffix).toBe("seeds");
  });

  it("reads homes that only stored a currency code", () => {
    expect(parseUnitChoice({ currency: "EUR", unitSuffix: "", unitDivisor: 1 }).unit).toBe("eur");
  });

  it("writes a shorthand amount out in full", () => {
    const home = moneySettingsOf("toman", 1000, "", "fa");
    expect(fullAmount(200_000, home, "en")).toBe("200,000\u00a0Toman");
    expect(fullAmount(200, moneySettingsOf("usd", 100, "", "en"), "en")).toBeNull();
  });
});
