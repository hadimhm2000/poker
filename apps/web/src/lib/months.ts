import { defaultCalendar } from "@/i18n/routing";

export interface MonthGroup<T> {
  /** "1405-9": stable, in the locale's own calendar. */
  key: string;
  /** The month's name ("آذر", "December"). */
  month: string;
  /** The year as written in the locale ("۱۴۰۵", "2026"). */
  year: string;
  items: T[];
}

/**
 * Group items by month of the locale's calendar (Solar Hijri for Persian), keeping their order.
 * Items must already be sorted by date, newest first.
 */
export function groupByMonth<T>(items: readonly T[], dateOf: (item: T) => Date, locale: string): MonthGroup<T>[] {
  const calendar = defaultCalendar(locale);
  const key = new Intl.DateTimeFormat(`en-u-ca-${calendar}-nu-latn`, { year: "numeric", month: "numeric" });
  const month = new Intl.DateTimeFormat(`${locale}-u-ca-${calendar}`, { month: "long" });
  const year = new Intl.DateTimeFormat(`${locale}-u-ca-${calendar}`, { year: "numeric" });
  const part = (parts: Intl.DateTimeFormatPart[], type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const groups = new Map<string, MonthGroup<T>>();
  for (const item of items) {
    const date = dateOf(item);
    const parts = key.formatToParts(date);
    const k = `${part(parts, "year")}-${part(parts, "month")}`;
    let g = groups.get(k);
    if (!g) {
      g = { key: k, month: month.format(date), year: part(year.formatToParts(date), "year"), items: [] };
      groups.set(k, g);
    }
    g.items.push(item);
  }
  return [...groups.values()];
}
