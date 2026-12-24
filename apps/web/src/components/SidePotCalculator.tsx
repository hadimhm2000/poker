"use client";

import { type Pot, awardPots, buildPots, winnersFromRanking } from "@poker/domain";
import { ChevronDown, Coins, Plus, RotateCcw, Undo2, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { normalizeDigits } from "@/lib/format";
import { Chip } from "./Chip";

interface Row {
  key: number;
  name: string;
  amount: string;
  folded: boolean;
}

const START: Row[] = [1, 2, 3].map((key) => ({ key, name: "", amount: "", folded: false }));
const EXAMPLE: Row[] = [
  { key: 1, name: "", amount: "100", folded: false },
  { key: 2, name: "", amount: "300", folded: false },
  { key: 3, name: "", amount: "500", folded: false },
  { key: 4, name: "", amount: "500", folded: false },
  { key: 5, name: "", amount: "50", folded: true },
];
const ADD = [100, 500];
const CHIPS = [1, 5, 10, 25, 50, 100];

/** The typed amount as a whole number of chips; null when it cannot be read. */
const read = (s: string): number | null => {
  const v = normalizeDigits(s.trim());
  if (v === "") return 0;
  return /^\d+$/.test(v) && Number.isSafeInteger(Number(v)) ? Number(v) : null;
};

/**
 * Side pots in two questions: what did each player put in, and who has the best hand? The second is
 * asked again only when the winner was all-in for less and a pot is still open between the others.
 */
export function SidePotCalculator() {
  const t = useTranslations("sidepot");
  const locale = useLocale();
  const [rows, setRows] = useState<Row[]>(START);
  /** Groups of tied players, best hand first. */
  const [ranking, setRanking] = useState<number[][]>([]);
  const [tying, setTying] = useState<number[] | null>(null);
  const [chipUnit, setChipUnit] = useState(1);
  const [button, setButton] = useState(1);

  const fmt = (n: number) => new Intl.NumberFormat(locale).format(n);
  const signed = (n: number) => new Intl.NumberFormat(locale, { signDisplay: "exceptZero" }).format(n);
  const list = new Intl.ListFormat(locale);
  const nameOf = (id: string | number) => {
    const i = rows.findIndex((r) => String(r.key) === String(id));
    return rows[i]?.name.trim() || t("playerN", { n: fmt(i + 1) });
  };
  const chip = (id: string | number, size = 40) => (
    <Chip
      id={`seat-${id}`}
      name={rows.find((r) => String(r.key) === String(id))?.name.trim() || fmt(rows.findIndex((r) => String(r.key) === String(id)) + 1)}
      size={size}
    />
  );
  const potName = (p: Pot) => (p.index === 0 ? t("main") : t("side", { n: fmt(p.index) }));

  /** Anything that changes the pots asks for the winner again; a new name does not. */
  const change = (next: Row[]) => {
    setRows(next);
    setRanking([]);
    setTying(null);
  };
  const patch = (key: number, p: Partial<Row>) => change(rows.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const highest = Math.max(0, ...rows.map((r) => read(r.amount) ?? 0));

  const amounts = rows.map((r) => read(r.amount));
  const valid = !amounts.includes(null);
  // Players without an amount are not in the hand yet.
  const inHand = rows.map((r, i) => ({ id: String(r.key), contributed: amounts[i] ?? 0, folded: r.folded })).filter((p) => p.contributed > 0);
  const live = inHand.filter((p) => !p.folded);
  const pots = valid && inHand.length >= 2 && live.length >= 1 ? buildPots(inHand) : null;
  const answer =
    pots &&
    winnersFromRanking(
      pots,
      ranking.map((g) => g.map(String)),
    );
  const seatOrder = inHand.map((p) => p.id);
  const payouts =
    pots && answer?.done
      ? new Map(
          awardPots(pots, answer.winners, { seatOrder, button: seatOrder.includes(String(button)) ? String(button) : seatOrder[0]!, chipUnit }).map((p) => [
            p.playerId,
            p.amount,
          ]),
        )
      : null;

  const answerWith = (group: number[]) => {
    setRanking([...ranking, group]);
    setTying(null);
  };
  const pick = (key: number) => {
    if (!tying) return answerWith([key]);
    setTying(tying.includes(key) ? tying.filter((k) => k !== key) : [...tying, key]);
  };
  const back = () => {
    if (tying) return setTying(null);
    setRanking(ranking.slice(0, -1));
  };

  return (
    <div className="split sp">
      <section className="card">
        <div className="section-head">
          <h2>{t("step1")}</h2>
          <div className="row">
            {rows.every((r) => !r.amount) ? (
              <button className="btn secondary small" type="button" onClick={() => change(EXAMPLE)}>
                {t("example")}
              </button>
            ) : (
              <button className="btn secondary small" type="button" onClick={() => change(rows.map((r) => ({ ...r, amount: "", folded: false })))}>
                <RotateCcw className="size-4" aria-hidden="true" />
                {t("clear")}
              </button>
            )}
          </div>
        </div>
        {rows.map((r, i) => (
          <div key={r.key} className={`sp-row${r.folded ? " out" : ""}`}>
            {chip(r.key)}
            <input
              className="nm"
              value={r.name}
              maxLength={20}
              placeholder={t("playerN", { n: fmt(i + 1) })}
              aria-label={t("player")}
              onChange={(e) => setRows(rows.map((x) => (x.key === r.key ? { ...x, name: e.target.value } : x)))}
            />
            <div className="amt">
              <input
                value={r.amount}
                inputMode="numeric"
                autoComplete="off"
                placeholder={fmt(0)}
                aria-label={`${t("contributed")}: ${nameOf(r.key)}`}
                aria-invalid={amounts[i] === null || undefined}
                onChange={(e) => patch(r.key, { amount: e.target.value })}
              />
              {ADD.map((n) => (
                <button key={n} type="button" className="pick" onClick={() => patch(r.key, { amount: String((amounts[i] ?? 0) + n) })}>
                  {signed(n)}
                </button>
              ))}
              <button
                type="button"
                className="pick"
                title={t("callHint")}
                disabled={highest === 0 || amounts[i] === highest}
                onClick={() => patch(r.key, { amount: String(highest) })}
              >
                {t("call")}
              </button>
            </div>
            <button type="button" className="pick" aria-pressed={r.folded} onClick={() => patch(r.key, { folded: !r.folded })}>
              {t("folded")}
            </button>
            <button
              type="button"
              className="linklike x"
              onClick={() => change(rows.filter((x) => x.key !== r.key))}
              disabled={rows.length <= 2}
              aria-label={`${t("remove")}: ${nameOf(r.key)}`}
            >
              <X className="mx-auto size-4" aria-hidden="true" />
            </button>
          </div>
        ))}
        <button
          className="btn secondary"
          type="button"
          style={{ marginBlockStart: 8, width: "100%" }}
          disabled={rows.length >= 12}
          onClick={() => change([...rows, { key: Math.max(0, ...rows.map((r) => r.key)) + 1, name: "", amount: "", folded: false }])}
        >
          <Plus className="size-4" aria-hidden="true" />
          {t("addRow")}
        </button>

        <details className="fold" style={{ margin: "16px 0 0" }}>
          <summary>
            <Coins aria-hidden="true" />
            {t("oddTitle")}
            <ChevronDown className="caret" aria-hidden="true" />
          </summary>
          <div className="body stack">
            <div className="small muted">{t("smallestChip")}</div>
            <div className="picks">
              {CHIPS.map((n) => (
                <button key={n} type="button" className="pick" aria-pressed={chipUnit === n} onClick={() => setChipUnit(n)}>
                  {fmt(n)}
                </button>
              ))}
            </div>
            <div className="small muted">{t("dealer")}</div>
            <div className="picks">
              {rows.map((r) => (
                <button key={r.key} type="button" className="pick" aria-pressed={button === r.key} onClick={() => setButton(r.key)}>
                  {nameOf(r.key)}
                </button>
              ))}
            </div>
            <p className="small muted">{t("oddHint")}</p>
          </div>
        </details>
      </section>

      <section className="felt" aria-live="polite">
        {!pots || !answer ? (
          <p style={{ margin: 0 }}>{valid ? t("needTwo") : t("invalid")}</p>
        ) : (
          <>
            {payouts ? (
              <>
                <div className="section-head">
                  <h2>{t("payouts")}</h2>
                  {ranking.length > 0 && (
                    <button className="btn small secondary" type="button" onClick={() => setRanking([])}>
                      {t("changeWinner")}
                    </button>
                  )}
                </div>
                {[...inHand]
                  .sort((a, b) => (payouts.get(b.id) ?? 0) - (payouts.get(a.id) ?? 0))
                  .map((p) => {
                    const got = payouts.get(p.id) ?? 0;
                    return (
                      <div key={p.id} className={`payout${got ? "" : " zero"}`}>
                        {chip(p.id)}
                        <span className="grow">
                          <bdi>{nameOf(p.id)}</bdi>
                          <small>{t("putIn", { amount: fmt(p.contributed) })}</small>
                        </span>
                        <span className="sum num">{fmt(got)}</span>
                      </div>
                    );
                  })}
              </>
            ) : (
              !answer.done && (
                <div className="ask" style={{ marginBlockStart: 0 }}>
                  <h2>{ranking.length === 0 ? t("ask") : t("askNext")}</h2>
                  <p>
                    {tying
                      ? t("tieHint")
                      : ranking.length > 0
                        ? t("askNextHint", { pot: potName(pots[answer.pot]!) })
                        : t("between", { names: list.format(answer.candidates.map(nameOf)) })}
                  </p>
                  <div className="choices">
                    {answer.candidates.map((id) => (
                      <button
                        key={id}
                        type="button"
                        className="choice"
                        aria-pressed={tying ? tying.includes(Number(id)) : undefined}
                        onClick={() => pick(Number(id))}
                      >
                        {chip(id, 36)}
                        {nameOf(id)}
                      </button>
                    ))}
                  </div>
                  <div className="row" style={{ marginBlockStart: 12 }}>
                    {tying ? (
                      <button className="btn on-felt" type="button" disabled={tying.length < 2} onClick={() => answerWith(tying)}>
                        {t("tieConfirm", { count: fmt(tying.length) })}
                      </button>
                    ) : (
                      <button className="btn secondary" type="button" onClick={() => setTying([])}>
                        {t("tie")}
                      </button>
                    )}
                    {(tying || ranking.length > 0) && (
                      <button className="btn secondary" type="button" onClick={back}>
                        <Undo2 className="size-4 rtl:scale-x-[-1]" aria-hidden="true" />
                        {t("back")}
                      </button>
                    )}
                  </div>
                </div>
              )
            )}

            <div className="section-head" style={{ marginBlockStart: 22 }}>
              <h2>{t("potsTitle")}</h2>
              <span className="num" style={{ color: "var(--felt-muted)" }}>
                {t("total", { amount: fmt(inHand.reduce((a, p) => a + p.contributed, 0)) })}
              </span>
            </div>
            <div className="pot-pile">
              {pots.map((p) => {
                const won = answer.winners[p.index];
                return (
                  <div key={p.index} className="pot-item">
                    <span className="grow">
                      <strong>{potName(p)}</strong>
                      <small>
                        {p.uncalled
                          ? inHand.some((x) => x.folded && x.contributed > (pots[p.index - 1]?.cap ?? 0))
                            ? t("goes", { name: nameOf(p.eligible[0]!) })
                            : t("returned", { name: nameOf(p.eligible[0]!) })
                          : won
                            ? t("goes", { name: list.format(won.map(nameOf)) })
                            : t("between", { names: list.format(p.eligible.map(nameOf)) })}
                      </small>
                    </span>
                    <span className="sum num">{fmt(p.amount)}</span>
                  </div>
                );
              })}
            </div>
            {!payouts && (
              <p className="small" style={{ margin: "14px 0 0" }}>
                <Link href="/tools/showdown" style={{ color: "inherit" }}>
                  {t("notSure")}
                </Link>
              </p>
            )}
          </>
        )}
      </section>
    </div>
  );
}
