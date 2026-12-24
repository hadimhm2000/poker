"use client";

import { type Card, RANKS, SUITS, type ShowdownResult, type Variant, cardToString, showdown } from "@poker/domain";
import { CircleCheck, Crown, Plus, RotateCcw, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { PlayingCard } from "./Card";
import { ToggleGroup, ToggleGroupItem } from "./ui/toggle-group";

const BOARD = 5;
const MAX_HANDS = 10;
const HOLE: Record<Variant, number> = { holdem: 2, omaha: 4 };

interface Hand {
  key: number;
  label: string;
  cards: (Card | null)[];
}
/** Where the next tapped card goes: the board, or one player's hand. */
interface Slot {
  hand: number | null;
  index: number;
}

const blank = (n: number): (Card | null)[] => Array.from({ length: n }, () => null);
const filled = (cards: readonly (Card | null)[]) => cards.filter((c): c is Card => c !== null);
const same = (a: Slot | null, hand: number | null, index: number) => !!a && a.hand === hand && a.index === index;

/**
 * Board and hands filled by tapping an open deck. The cursor moves to the next empty place by itself,
 * and the winner is worked out on every tap (from the flop on), so there is nothing to type or submit.
 *
 * With `fields` it also carries the cards as hidden inputs, for the game's referee form.
 */
export function CardBench({ names = [], fields = false }: { names?: string[]; fields?: boolean }) {
  const t = useTranslations("showdown");
  const th = useTranslations("hand");
  const locale = useLocale();
  const [variant, setVariant] = useState<Variant>("holdem");
  const [board, setBoard] = useState<(Card | null)[]>(blank(BOARD));
  const [hands, setHands] = useState<Hand[]>([1, 2].map((key) => ({ key, label: names[key - 1] ?? "", cards: blank(HOLE.holdem) })));
  const [slot, setSlot] = useState<Slot | null>({ hand: null, index: 0 });

  const num = (n: number) => new Intl.NumberFormat(locale).format(n);
  const nameOf = (h: Hand) => h.label || t("hand", { n: num(hands.indexOf(h) + 1) });
  const taken = new Set([...filled(board), ...hands.flatMap((h) => filled(h.cards))].map(cardToString));

  /** The next empty place after `from`, in dealing order: the board, then hand by hand; then from the top. */
  const nextEmpty = (b: (Card | null)[], hs: Hand[], from: Slot | null): Slot | null => {
    const all: (Slot & { empty: boolean })[] = [
      ...b.map((c, index) => ({ hand: null, index, empty: !c })),
      ...hs.flatMap((h) => h.cards.map((c, index) => ({ hand: h.key, index, empty: !c }))),
    ];
    const at = from ? all.findIndex((s) => s.hand === from.hand && s.index === from.index) : -1;
    const found = [...all.slice(at + 1), ...all.slice(0, at + 1)].find((s) => s.empty);
    return found ? { hand: found.hand, index: found.index } : null;
  };

  const put = (at: Slot, card: Card | null) => {
    const b = at.hand === null ? board.map((c, i) => (i === at.index ? card : c)) : board;
    const hs = at.hand === null ? hands : hands.map((h) => (h.key === at.hand ? { ...h, cards: h.cards.map((c, i) => (i === at.index ? card : c)) } : h));
    setBoard(b);
    setHands(hs);
    setSlot(card ? nextEmpty(b, hs, at) : at);
  };
  const deal = (rank: number, suit: Card["suit"]) => slot && put(slot, { rank, suit });

  const changeVariant = (v: Variant) => {
    const hs = hands.map((h) => ({ ...h, cards: [...h.cards.slice(0, HOLE[v]), ...blank(Math.max(0, HOLE[v] - h.cards.length))] }));
    setVariant(v);
    setHands(hs);
    setSlot(nextEmpty(board, hs, null));
  };
  const addHand = () => {
    const key = Math.max(0, ...hands.map((h) => h.key)) + 1;
    const hs = [...hands, { key, label: names.find((n) => !hands.some((h) => h.label === n)) ?? "", cards: blank(HOLE[variant]) }];
    setHands(hs);
    setSlot(nextEmpty(board, hs, slot));
  };
  const removeHand = (key: number) => {
    const hs = hands.filter((h) => h.key !== key);
    setHands(hs);
    setSlot(slot?.hand === key ? nextEmpty(board, hs, null) : slot);
  };
  const reset = () => {
    setBoard(blank(BOARD));
    setHands(hands.map((h) => ({ ...h, cards: blank(HOLE[variant]) })));
    setSlot({ hand: null, index: 0 });
  };

  const boardCards = filled(board);
  const ready = hands.filter((h) => filled(h.cards).length === HOLE[variant]);
  const result = useMemo<ShowdownResult | null>(() => {
    const b = filled(board);
    const full = hands.filter((h) => filled(h.cards).length === HOLE[variant]);
    if (b.length < 3 || full.length < 2) return null;
    return showdown(
      variant,
      b,
      full.map((h) => ({ id: String(h.key), hole: filled(h.cards) })),
    );
  }, [board, hands, variant]);
  const final = !!result && boardCards.length === BOARD && ready.length === hands.length;
  const best = new Map(result?.hands.map((h) => [h.id, h.value]) ?? []);
  const winners = hands.filter((h) => result?.winners.includes(String(h.key)));
  const winningCards = new Set(final ? winners.flatMap((h) => best.get(String(h.key))!.cards.map(cardToString)) : []);
  const list = new Intl.ListFormat(locale);

  // The last card is tapped at the bottom of a phone; bring the answer into view.
  const verdict = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (final) verdict.current?.scrollIntoView({ block: "nearest" });
  }, [final]);

  const place = (hand: number | null, index: number, card: Card | null) => {
    const code = card && cardToString(card);
    return (
      <button
        key={`${hand}-${index}`}
        type="button"
        className={`slot${card ? " full" : ""}${code && winningCards.has(code) ? " used" : ""}${code && final && !winningCards.has(code) ? " dim" : ""}`}
        aria-current={same(slot, hand, index) || undefined}
        aria-label={card ? t("takeBack", { card: `${RANKS[card.rank - 2]!.replace("T", "10")} ${t(`suit_${card.suit}`)}` }) : t("emptySlot")}
        // A filled place gives its card back to the deck; an empty one takes the next card.
        onClick={() => (card ? put({ hand, index }, null) : setSlot({ hand, index }))}
      >
        {card && <PlayingCard card={card} />}
      </button>
    );
  };

  const reason = !result
    ? ""
    : result.decidedBy.kind === "category"
      ? t("byCategory")
      : result.decidedBy.kind === "tiebreak"
        ? t("byTiebreak", { n: num(result.decidedBy.index + 1) })
        : result.decidedBy.kind === "tie"
          ? t("tie")
          : "";
  const active = slot && hands.find((h) => h.key === slot.hand);

  return (
    <div className="bench">
      {fields && (
        <>
          <input type="hidden" name="variant" value={variant} />
          <input type="hidden" name="board" value={boardCards.map(cardToString).join(" ")} />
          {hands.map((h, i) => (
            <input key={h.key} type="hidden" name={`cards_${i}`} value={filled(h.cards).map(cardToString).join(" ")} />
          ))}
        </>
      )}
      <section className="felt">
        <div ref={verdict} role="status">
          {result && final && (
            <div className="verdict">
              <h2>{winners.length > 1 ? t("splitTitle", { names: list.format(winners.map(nameOf)) }) : t("winsTitle", { name: nameOf(winners[0]!) })}</h2>
              <p>
                {th(best.get(String(winners[0]!.key))!.key)}. {reason}
              </p>
            </div>
          )}
        </div>

        <div className="small" style={{ color: "var(--felt-muted)", marginBlockEnd: 6 }}>
          {t("board")}
        </div>
        <div className="slots">{board.map((c, i) => place(null, i, c))}</div>

        <div style={{ marginBlockStart: 16 }}>
          {hands.map((h, i) => {
            const value = best.get(String(h.key));
            const wins = winners.includes(h);
            return (
              <div key={h.key} className={`seat-hand${wins ? " win" : ""}`}>
                <div className="slots">{h.cards.map((c, k) => place(h.key, k, c))}</div>
                <div className="label">
                  {fields ? (
                    <select
                      name={`label_${i}`}
                      value={h.label}
                      aria-label={t("hand", { n: num(i + 1) })}
                      onChange={(e) => setHands((hs) => hs.map((x) => (x.key === h.key ? { ...x, label: e.target.value } : x)))}
                    >
                      <option value="">{t("hand", { n: num(i + 1) })}</option>
                      {names.map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <b>{nameOf(h)}</b>
                  )}
                  {value && <small>{th(value.key)}</small>}
                </div>
                {wins && (
                  <span className="crown">
                    <Crown className="size-3.5" aria-hidden="true" />
                    {final ? t("winner") : t("leading")}
                  </span>
                )}
                {hands.length > 2 && (
                  <button
                    type="button"
                    className="linklike"
                    style={{ color: "inherit", minWidth: 36, minHeight: 36 }}
                    onClick={() => removeHand(h.key)}
                    aria-label={t("removeHand")}
                  >
                    <X className="mx-auto size-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <div className="row" style={{ marginBlockStart: 12 }}>
          <button type="button" className="btn small secondary" onClick={addHand} disabled={hands.length >= MAX_HANDS}>
            <Plus className="size-4" aria-hidden="true" />
            {t("addHand")}
          </button>
          <button type="button" className="btn small secondary" onClick={reset} disabled={taken.size === 0}>
            <RotateCcw className="size-4" aria-hidden="true" />
            {t("reset")}
          </button>
        </div>
        <ToggleGroup
          type="single"
          value={variant}
          onValueChange={(v) => v && changeVariant(v as Variant)}
          aria-label={t("variant")}
          spacing={1.5}
          className="mt-4"
        >
          {(["holdem", "omaha"] as const).map((v) => (
            <ToggleGroupItem
              key={v}
              value={v}
              className="h-10 rounded-full border border-white/25 px-4 text-white hover:bg-white/10 hover:text-white data-[state=on]:bg-white data-[state=on]:text-[#0b3b2d]"
            >
              {t(v)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </section>

      <section className="dealing">
        <p className="next-card" aria-live="polite">
          {slot === null ? (
            <>
              <CircleCheck className="size-4" aria-hidden="true" /> {t("allIn")}
            </>
          ) : active ? (
            t("nextHand", { name: nameOf(active) })
          ) : (
            t("nextBoard")
          )}
        </p>
        <div className="deck" hidden={!slot}>
          {SUITS.map((suit, s) => [
            s > 0 && <span key={`gap-${suit}`} className="gap" />,
            ...[...RANKS].reverse().map((r) => {
              const card = { rank: RANKS.indexOf(r) + 2, suit };
              return (
                <button
                  key={r + suit}
                  type="button"
                  className={`deck-card${suit === "h" || suit === "d" ? " red" : ""}`}
                  disabled={taken.has(cardToString(card)) || !slot}
                  onClick={() => deal(card.rank, suit)}
                  aria-label={`${r === "T" ? "10" : r} ${t(`suit_${suit}`)}`}
                >
                  {r === "T" ? "10" : r}
                  <span aria-hidden="true">{{ s: "♠", h: "♥", d: "♦", c: "♣" }[suit]}</span>
                </button>
              );
            }),
          ])}
        </div>
      </section>
    </div>
  );
}
