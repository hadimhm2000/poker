import { gameSummaries, homePlan, ledger, resultRows, schema } from "@poker/db";
import { asc, eq, sql } from "@poker/db";
import { homeStats } from "@poker/domain";
import { ArrowLeft, ChevronDown } from "lucide-react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { newGameAction } from "@/app/actions/homes";
import { Chip, ChipRow } from "@/components/Chip";
import { ErrorNotice } from "@/components/ErrorNotice";
import { MoneyInput } from "@/components/MoneyInput";
import { HomeHead } from "@/components/home/HomeHead";
import { Link } from "@/i18n/navigation";
import { formatAmount, formatDate, formatNumber } from "@/lib/format";
import { groupByMonth } from "@/lib/months";
import { withUser } from "@/lib/session";

/** The home's front page: tonight's game, then every past game by month. */
export default async function HomePage({ params, searchParams }: { params: Promise<{ homeId: string }>; searchParams: Promise<{ error?: string }> }) {
  const { homeId } = await params;
  const { error } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(homeId)) notFound();
  const locale = await getLocale();
  const t = await getTranslations("hq");
  const th = await getTranslations("homes");
  const tg = await getTranslations("game");
  const tb = await getTranslations("billing");

  const data = await withUser(async (tx, user) => {
    const [home] = await tx.select().from(schema.homes).where(eq(schema.homes.id, homeId));
    if (!home) return null;
    const players = await tx.select().from(schema.players).where(eq(schema.players.homeId, homeId)).orderBy(asc(schema.players.displayName));
    const games = await gameSummaries(tx, homeId);
    const buyIns = await tx
      .select({ amount: schema.games.defaultBuyIn })
      .from(schema.games)
      .where(eq(schema.games.homeId, homeId))
      .groupBy(schema.games.defaultBuyIn)
      .orderBy(sql`max(${schema.games.createdAt}) DESC`)
      .limit(5);
    const debts = await ledger(tx, homeId);
    const results = await resultRows(tx, homeId);
    const isOwner = home.ownerId === user.id;
    // Free plan: 3 games in total across the owner's homes (the trigger enforces it; this
    // only swaps the "New game" form for the upgrade note).
    let atGameLimit = false;
    if (isOwner && (await homePlan(tx, homeId)) === "free") {
      const [c] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(schema.games)
        .innerJoin(schema.homes, eq(schema.homes.id, schema.games.homeId))
        .where(eq(schema.homes.ownerId, user.id));
      atGameLimit = (c?.n ?? 0) >= 3;
    }
    return { home, players, games, buyIns, debts, results, isOwner, atGameLimit };
  });
  if (!data) notFound();
  const { home, players, games, debts, isOwner, atGameLimit } = data;
  const byId = new Map(players.map((p) => [p.id, p]));
  const person = (id: string) => ({ id, name: byId.get(id)?.displayName ?? "?", avatar: byId.get(id)?.avatar });
  const money = (n: number) => formatAmount(n, home, locale);
  const moneyHome = { currency: home.currency, unitSuffix: home.unitSuffix, unitDivisor: home.unitDivisor };
  const num = (n: number) => formatNumber(n, locale);
  const canWrite = isOwner && !home.readOnly;

  const open = games.filter((g) => g.status !== "closed");
  const months = groupByMonth(
    games.filter((g) => g.status === "closed"),
    (g) => g.at,
    locale,
  );
  const manyYears = new Set(months.map((m) => m.year)).size > 1;
  // One tap for the buy-ins this home really uses, filled up with a few round ones.
  const used = data.buyIns.map((b) => b.amount).filter((n) => n > 0);
  const round = [100, 200, 500, 1000].map((n) => n * home.unitDivisor);
  const picks = [...new Set([...used.slice(0, 4), ...round])].slice(0, 4).sort((a, b) => a - b);
  const leaders = homeStats(data.results).leaderboard.slice(0, 5);
  const dayOf = new Intl.DateTimeFormat(`${locale}-u-ca-${locale === "fa" ? "persian" : "gregory"}`, { day: "numeric" });
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short" });
  const title = (n: number | null) => (n ? tg("title", { number: num(n) }) : tg("untitled"));

  return (
    <>
      <HomeHead homeId={home.id} active="games">
        {open.map((g) => (
          <section key={g.id} className="tonight">
            <h2>{t("liveNow")}</h2>
            <Link href={`/games/${g.id}`} className="felt-panel live-game">
              <span>
                <span className="pot num">{money(g.pot)}</span>
                <span className="sub" style={{ display: "block" }}>
                  {t("atTable", { count: num(g.players.length) })}
                </span>
              </span>
              <span className="foot">
                <ChipRow players={g.players.map(person)} max={6} size={36} />
                <span className="btn on-felt">{t("backToTable")}</span>
              </span>
            </Link>
          </section>
        ))}
        {open.length === 0 && canWrite && !atGameLimit && (
          <section className="tonight">
            <h2>{t("tonight")}</h2>
            <form action={newGameAction} className="felt-panel start-game">
              <input type="hidden" name="homeId" value={home.id} />
              <MoneyInput name="defaultBuyIn" label={t("buyIn")} home={moneyHome} picks={picks} defaultAmount={used[0] ?? null} required />
              <button className="btn on-felt large" type="submit">
                {t("start")}
              </button>
            </form>
          </section>
        )}
      </HomeHead>

      <ErrorNotice code={error} />
      {home.readOnly && (
        <div className="alert">
          {th("readOnly")} {isOwner && <Link href="/pricing">{tb("upgradeLink")}</Link>}
        </div>
      )}
      {canWrite && atGameLimit && (
        <p className="alert">
          {th("gameLimit")} <Link href="/pricing">{tb("upgradeLink")}</Link>
        </p>
      )}

      <div className="split">
        <section aria-labelledby="games-h">
          <div className="section-head">
            <h2 id="games-h">{t("tabGames")}</h2>
            <Link href={`/homes/${home.id}/history`}>{th("history")}</Link>
          </div>
          {months.length === 0 && <p className="empty">{canWrite ? t("noGames") : t("noGamesMember")}</p>}
          {months.map((m, i) => (
            <div key={m.key}>
              {manyYears && m.year !== months[i - 1]?.year && <h3 className="year-head num">{m.year}</h3>}
              <details className="month" open={i === 0}>
                <summary>
                  <span className="m-name">{m.month}</span>
                  <span className="m-meta">{t("monthGames", { count: m.items.length })}</span>
                  <ChevronDown aria-hidden="true" />
                </summary>
                <ul className="game-list">
                  {m.items.map((g) => (
                    <li key={g.id}>
                      <Link href={`/games/${g.id}`} className="game-row">
                        <time className="day" dateTime={g.at.toISOString()} title={formatDate(g.at, locale, true)}>
                          <b>{dayOf.format(g.at)}</b>
                          {weekday.format(g.at)}
                        </time>
                        <span>
                          <span className="g-title">{title(g.number)}</span>
                          <span className="g-sub">
                            {g.top
                              ? t("topWin", { name: person(g.top.playerId).name, amount: money(g.top.net) })
                              : t("atTable", { count: num(g.players.length) })}
                          </span>
                        </span>
                        <span className="g-pot">
                          <small>{tg("pot")}</small>
                          <span className="num">{money(g.pot)}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          ))}
        </section>

        <div>
          <section className="card">
            <div className="section-head">
              <h2>{th("ledger")}</h2>
              {debts.length > 0 && <Link href={`/homes/${home.id}/debts`}>{t("allDebts")}</Link>}
            </div>
            {debts.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>
                {t("settledUp")}
              </p>
            ) : (
              <ul className="rows">
                {[...debts]
                  .sort((a, b) => b.amount - a.amount)
                  .slice(0, 4)
                  .map((d) => (
                    <li key={d.settlementId} className="who-line" style={{ justifyContent: "space-between" }}>
                      <span className="who-line" style={{ gap: 8 }}>
                        <Chip {...person(d.from)} size={28} />
                        <span className="small">{person(d.from).name}</span>
                        <ArrowLeft
                          className="size-4 shrink-0 text-muted-foreground ltr:rotate-180"
                          role="img"
                          aria-label={tg("pays", { from: person(d.from).name, to: person(d.to).name })}
                        />
                        <span className="small">{person(d.to).name}</span>
                      </span>
                      <strong className="num">{money(d.amount)}</strong>
                    </li>
                  ))}
              </ul>
            )}
          </section>

          {leaders.length > 0 && (
            <section className="card">
              <div className="section-head">
                <h2>{t("topPlayers")}</h2>
                <Link href={`/homes/${home.id}/stats`}>{t("fullStats")}</Link>
              </div>
              <ol className="rows">
                {leaders.map((p) => (
                  <li key={p.playerId} className="who-line">
                    <Chip {...person(p.playerId)} size={36} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <Link className="name" href={`/homes/${home.id}/players/${p.playerId}`} style={{ textDecoration: "none" }}>
                        {p.name}
                      </Link>
                      <span className="small muted" style={{ display: "block" }}>
                        {t("playedCount", { count: num(p.games) })}
                      </span>
                    </span>
                    <strong className={`num ${p.net > 0 ? "win" : p.net < 0 ? "loss" : ""}`}>{formatAmount(p.net, home, locale, true)}</strong>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
