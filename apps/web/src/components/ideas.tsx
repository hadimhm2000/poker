"use client";

import { type DrawResult, drawCommit, drawOrder, randomHex32 } from "@poker/domain";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { contributeDrawAction, judgeAction } from "@/app/actions/ideas";
import { CardBench } from "./CardBench";

// ---------------------------------------------------------------- companion referee

/** Board and hands of a disputed showdown, tapped from a deck; the server decides and records the verdict. */
export function RefereeForm({ gameId, names }: { gameId: string; names: string[] }) {
  const t = useTranslations("ideas");
  return (
    <form action={judgeAction} className="stack">
      <input type="hidden" name="gameId" value={gameId} />
      <CardBench names={names} fields />
      <button className="btn" type="submit">
        {t("judge")}
      </button>
    </form>
  );
}

// ---------------------------------------------------------------- fair draw

/** Adds this player's own randomness, made here in the browser, never by the server. */
export function ContributeButton({ drawId }: { drawId: string }) {
  const t = useTranslations("ideas");
  const [value, setValue] = useState("");
  // Made on first click (or on submit) so server and browser render the same markup.
  const submit = (fd: FormData) => {
    const v = value || randomHex32();
    fd.set("value", v);
    return contributeDrawAction(fd);
  };
  return (
    <form action={submit} className="stack">
      <input type="hidden" name="drawId" value={drawId} />
      <input type="hidden" name="value" value={value} />
      <p className="mono small break" dir="ltr">
        {value}
      </p>
      <div className="row">
        <button className="btn" type="submit">
          {t("contribute")}
        </button>
        <button className="btn secondary small" type="button" onClick={() => setValue(randomHex32())}>
          {t("newRandom")}
        </button>
      </div>
    </form>
  );
}

/** Recomputes the whole draw in this browser from the published values. */
export function DrawRecheck(props: {
  commit: string;
  seed: string;
  players: string[];
  contributions: { playerId: string; value: string }[];
  expected: string[];
}) {
  const t = useTranslations("ideas");
  const [state, setState] = useState<"working" | "ok" | "bad">("working");
  const { commit, seed, players, contributions, expected } = props;
  useEffect(() => {
    let live = true;
    (async () => {
      const okCommit = (await drawCommit(seed)) === commit;
      const r: DrawResult = await drawOrder({ seed, players, contributions });
      if (live) setState(okCommit && r.order.join() === expected.join() ? "ok" : "bad");
    })().catch(() => live && setState("bad"));
    return () => {
      live = false;
    };
  }, [commit, seed, players, contributions, expected]);
  return (
    <div className={`alert${state === "ok" ? " ok" : ""}`} role="status">
      {state === "working" ? t("recomputing") : state === "ok" ? t("recomputeOk") : t("recomputeBad")}
    </div>
  );
}
