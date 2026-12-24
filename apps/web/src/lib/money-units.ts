import { formatMoney } from "@poker/domain";
import type { HomeMoney } from "./format";

/**
 * Money units a host picks from (never types): the unit itself and how amounts are written in it.
 * Both map onto the home's stored columns (currency, unitSuffix, unitDivisor).
 *
 * The suffix is built in the home's language so it reads naturally: fa/ar "هزار تومان", others "Toman k".
 */

const UNIT_WORDS = {
  toman: { fa: "تومان", ar: "تومان", en: "Toman", es: "Toman", fr: "Toman", it: "Toman", ru: "Томан" },
  rial: { fa: "ریال", ar: "ريال", en: "Rial", es: "Rial", fr: "Rial", it: "Rial", ru: "Риал" },
  usd: { fa: "دلار", ar: "دولار", en: "USD", es: "USD", fr: "USD", it: "USD", ru: "USD" },
  eur: { fa: "یورو", ar: "يورو", en: "EUR", es: "EUR", fr: "EUR", it: "EUR", ru: "EUR" },
  gbp: { fa: "پوند", ar: "جنيه إسترليني", en: "GBP", es: "GBP", fr: "GBP", it: "GBP", ru: "GBP" },
  try: { fa: "لیر", ar: "ليرة تركية", en: "TRY", es: "TRY", fr: "TRY", it: "TRY", ru: "TRY" },
  aed: { fa: "درهم", ar: "درهم", en: "AED", es: "AED", fr: "AED", it: "AED", ru: "AED" },
  chips: { fa: "ژتون", ar: "فيشة", en: "chips", es: "fichas", fr: "jetons", it: "fiches", ru: "фишек" },
} as const satisfies Record<string, Record<string, string>>;

const SCALE_WORDS: Record<number, Record<string, string>> = {
  1000: { fa: "هزار", ar: "ألف", en: "k", es: "k", fr: "k", it: "k", ru: "тыс." },
  1000000: { fa: "میلیون", ar: "مليون", en: "M", es: "M", fr: "M", it: "M", ru: "млн" },
};

export type KnownUnit = keyof typeof UNIT_WORDS;
/** "custom" is a name typed before units became a list; such a home keeps it until the host picks another. */
export type MoneyUnit = KnownUnit | "custom";
/** 100: amounts with cents. 1000 / 1000000: typed in thousands or millions. */
export type MoneyScale = 1 | 100 | 1000 | 1000000;

export const MONEY_UNITS = Object.keys(UNIT_WORDS) as KnownUnit[];

/** The ways of writing an amount that make sense for a unit, the usual one first. */
export function scalesOf(unit: MoneyUnit): MoneyScale[] {
  switch (unit) {
    case "toman":
      return [1000, 1, 1000000];
    case "rial":
      return [1000000, 1000, 1];
    case "chips":
      return [1];
    case "custom":
      return [1, 1000, 1000000];
    default:
      return [100, 1, 1000];
  }
}

const LOCALES = ["fa", "ar", "en", "es", "fr", "it", "ru"];
const wordOf = (unit: KnownUnit, locale: string) => (UNIT_WORDS[unit] as Record<string, string>)[locale] ?? UNIT_WORDS[unit].en;

/** The full suffix for a unit and scale in a locale, e.g. ("toman", 1000, "fa") gives "هزار تومان". */
export function moneyUnitWords(unit: KnownUnit, scale: number, locale: string): string {
  const unitWord = wordOf(unit, locale);
  const scaleWord = SCALE_WORDS[scale] ? (SCALE_WORDS[scale][locale] ?? SCALE_WORDS[scale].en) : null;
  if (!scaleWord) return unitWord;
  return locale === "fa" || locale === "ar" ? `${scaleWord} ${unitWord}` : `${unitWord} ${scaleWord}`;
}

/** How the money choices map onto the home's stored columns. */
export function moneySettingsOf(unit: MoneyUnit, scale: number, custom: string, locale: string): HomeMoney {
  const suffix = unit === "custom" ? custom.trim() : moneyUnitWords(unit, scale, locale);
  return { currency: null, unitSuffix: suffix, unitDivisor: scale };
}

/** The choice behind a home's stored columns, whatever language its suffix was written in. */
export function parseUnitChoice(home: HomeMoney): { unit: MoneyUnit; scale: MoneyScale } {
  const scale = ([1000000, 1000, 100] as const).find((s) => s === home.unitDivisor) ?? 1;
  const text = home.unitSuffix.trim();
  for (const unit of MONEY_UNITS) {
    if (!text && home.currency?.toLowerCase() === unit) return { unit, scale };
    if (LOCALES.some((l) => text === moneyUnitWords(unit, scale, l) || text === wordOf(unit, l))) return { unit, scale };
  }
  return { unit: "custom", scale };
}

/**
 * The amount written out in full ("۲۰۰٬۰۰۰ تومان" for 200 in a "thousand toman" home), shown under a
 * field while typing so a missing or extra zero is seen at once. Null when it would only repeat the
 * number or the unit is a free-form name.
 */
export function fullAmount(amount: number, home: HomeMoney, locale: string): string | null {
  const { unit, scale } = parseUnitChoice(home);
  if (unit === "custom" || scale < 1000) return null;
  return formatMoney(amount, { locale, currency: null, suffix: wordOf(unit, locale) });
}
