"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { type HomeMoney, formatAmount, formatNumber } from "@/lib/format";
import { MONEY_UNITS, type MoneyScale, type MoneyUnit, fullAmount, moneySettingsOf, parseUnitChoice, scalesOf } from "@/lib/money-units";

/** The amount typed in the examples: one with cents where cents are the point. */
const typedFor = (scale: MoneyScale) => (scale === 100 ? 2.5 : 200);

/**
 * Pick the currency and the way amounts are written from lists (posted as "unit" and "scale").
 * Every way of writing shows what a typed amount becomes, so nobody has to think about divisors.
 */
export function MoneyUnitFields({ home, sample }: { home?: HomeMoney; /** A stored amount of this home. */ sample?: number }) {
  const t = useTranslations("money");
  const locale = useLocale();
  const now = home ? parseUnitChoice(home) : null;
  const [unit, setUnit] = useState<MoneyUnit>(now?.unit ?? (locale === "fa" ? "toman" : locale === "en" || locale === "ar" ? "usd" : "eur"));
  const [picked, setPicked] = useState<MoneyScale | null>(now?.scale ?? null);
  // A home that already writes this unit another way keeps that way in its list.
  const scales = now && now.unit === unit && !scalesOf(unit).includes(now.scale) ? [now.scale, ...scalesOf(unit)] : scalesOf(unit);
  const scale = picked && scales.includes(picked) ? picked : scales[0]!;
  const custom = home?.unitSuffix ?? "";
  const units: MoneyUnit[] = now?.unit === "custom" ? ["custom", ...MONEY_UNITS] : MONEY_UNITS;

  const means = (s: MoneyScale) => {
    const m = moneySettingsOf(unit, s, custom, locale);
    return fullAmount(typedFor(s) * s, m, locale) ?? formatAmount(typedFor(s) * s, m, locale);
  };

  return (
    <div className="grid" style={{ gridTemplateColumns: "minmax(0, 1fr)", gap: 20 }}>
      <fieldset className="tiles" style={{ "--tile": "116px" } as React.CSSProperties}>
        <legend>{t("unit")}</legend>
        <div className="set">
          {units.map((u) => (
            <label key={u}>
              <input
                type="radio"
                name="unit"
                value={u}
                checked={u === unit}
                onChange={() => {
                  setUnit(u);
                  // Each unit starts with its usual way of writing.
                  setPicked(u === now?.unit ? now.scale : null);
                }}
              />
              {u === "custom" ? custom || "—" : t(`unit_${u}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="tiles" style={{ "--tile": "200px" } as React.CSSProperties}>
        <legend>{t("scale")}</legend>
        <div className="set">
          {scales.map((s) => (
            <label key={s}>
              <input type="radio" name="scale" value={s} checked={s === scale} onChange={() => setPicked(s)} />
              {t(`scale_${s}`)}
              <small>{t("means", { typed: formatNumber(typedFor(s), locale), amount: means(s) })}</small>
            </label>
          ))}
        </div>
      </fieldset>
      {!!sample && (
        <p className="small muted" style={{ margin: 0 }} aria-live="polite">
          {t("sample", { amount: formatAmount(sample, moneySettingsOf(unit, scale, custom, locale), locale) })}
        </p>
      )}
    </div>
  );
}
