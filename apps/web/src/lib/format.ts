import { formatMoney } from "@poker/domain";
import { defaultCalendar } from "@/i18n/routing";

export interface HomeMoney {
  currency: string | null;
  unitSuffix: string;
  unitDivisor: number;
}

/** Amounts are typed in display units (e.g. "200" in a "k" home means 200,000). */
export function formatAmount(amount: number, home: HomeMoney, locale: string, signed = false): string {
  return formatMoney(amount, {
    locale,
    currency: home.unitSuffix ? null : home.currency,
    divisor: home.unitDivisor,
    suffix: home.unitSuffix || undefined,
    signed,
  });
}

export const formatNumber = (n: number, locale: string) => new Intl.NumberFormat(locale).format(n);

/** Accepts Persian and Arabic-Indic digits and common thousands separators. */
export function normalizeDigits(input: string): string {
  const s = input
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[,\s٬،']/g, "")
    .replace(/٫/g, ".");
  // Iranian (and European) habit: a dot between groups of exactly three digits is a
  // thousands separator ("200.000" means 200 thousand, not 200.0). A dot followed by any
  // other digit count stays a decimal point ("2.5").
  return /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, "") : s;
}

/**
 * Parse a typed amount into the stored integer, or null when it is not a valid amount.
 *
 * In a home that types in thousands or millions, one dot is always a decimal point: "1.250" there
 * is one and a quarter million, and an amount we put in a field ourselves ("37.125") must come back
 * as the same amount, not a thousand times more. An amount finer than the smallest unit is refused
 * rather than silently rounded.
 */
export function parseAmount(input: string, divisor: number): number | null {
  const typed = input.trim();
  const oneDot = divisor > 1 && (typed.match(/[.٫]/g)?.length ?? 0) === 1;
  const s = oneDot ? typed.split(/[.٫]/).map(normalizeDigits).join(".") : normalizeDigits(typed);
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const exact = Number(s) * divisor;
  const value = Math.round(exact);
  if (Math.abs(exact - value) > 1e-6 * Math.max(1, value / 1e6)) return null;
  return Number.isSafeInteger(value) ? value : null;
}

export function toInputValue(amount: number | null, divisor: number): string {
  return amount === null ? "" : String(amount / divisor);
}

export function formatDate(date: Date, locale: string, withTime = false): string {
  return new Intl.DateTimeFormat(`${locale}-u-ca-${defaultCalendar(locale)}`, {
    dateStyle: "medium",
    ...(withTime ? { timeStyle: "short" } : {}),
  }).format(date);
}
