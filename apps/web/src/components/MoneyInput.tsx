"use client";

import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";
import { type HomeMoney, formatAmount, parseAmount, toInputValue } from "@/lib/format";
import { fullAmount } from "@/lib/money-units";

/**
 * An amount in the home's unit: the unit stands in the field, usual amounts are one tap, and the
 * amount is written out in full underneath, so an extra or missing zero is seen before it is saved.
 */
export function MoneyInput({
  name,
  label,
  home,
  picks = [],
  defaultAmount = null,
  required,
  autoFocus,
}: {
  name: string;
  label: string;
  home: HomeMoney;
  /** Stored amounts offered as one-tap choices. */
  picks?: number[];
  defaultAmount?: number | null;
  required?: boolean;
  autoFocus?: boolean;
}) {
  const t = useTranslations("money");
  const locale = useLocale();
  const id = useId();
  const [value, setValue] = useState(toInputValue(defaultAmount, home.unitDivisor));
  const amount = value.trim() ? parseAmount(value, home.unitDivisor) : null;
  const bad = value.trim() !== "" && amount === null;
  const full = amount ? fullAmount(amount, home, locale) : null;
  const unit = home.unitSuffix || home.currency || "";
  return (
    <div className="money-field">
      <label htmlFor={id}>{label}</label>
      <div className="money-box">
        <input
          id={id}
          name={name}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          inputMode="decimal"
          autoComplete="off"
          required={required}
          autoFocus={autoFocus}
          aria-invalid={bad || undefined}
          aria-describedby={`${id}-hint`}
        />
        {unit && <span className="unit">{unit}</span>}
      </div>
      {picks.length > 0 && (
        <div className="picks">
          {picks.map((p) => (
            <button key={p} type="button" className="pick" aria-pressed={amount === p} onClick={() => setValue(toInputValue(p, home.unitDivisor))}>
              {formatAmount(p, { ...home, currency: null, unitSuffix: "" }, locale)}
            </button>
          ))}
        </div>
      )}
      <div id={`${id}-hint`} className={`hint${bad ? " bad" : ""}`} aria-live="polite">
        {bad ? t("invalid") : full ? t("fullIs", { amount: full }) : ""}
      </div>
    </div>
  );
}
