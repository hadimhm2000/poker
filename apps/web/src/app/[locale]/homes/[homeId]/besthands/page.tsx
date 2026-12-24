import { bestHandTotals, homeBestHands, schema } from "@poker/db";
import { asc, desc, eq } from "@poker/db";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { deleteBestHandAction, recordBestHandAction } from "@/app/actions/besthands";
import { ErrorNotice } from "@/components/ErrorNotice";
import { PlayerName } from "@/components/PlayerName";
import { HomeHead } from "@/components/home/HomeHead";
import { Link } from "@/i18n/navigation";
import { formatDate, formatNumber } from "@/lib/format";
import { withUser } from "@/lib/session";

/** The home's own record of royal flushes, straight flushes and quads: who hit what, how often. */
export default async function BestHandsPage({ params, searchParams }: { params: Promise<{ homeId: string }>; searchParams: Promise<{ error?: string }> }) {
  const { homeId } = await params;
  const { error } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(homeId)) notFound();
  const locale = await getLocale();
  const th = await getTranslations("besthand");
  const tg = await getTranslations("game");

  const data = await withUser(async (tx, user) => {
    const [home] = await tx.select().from(schema.homes).where(eq(schema.homes.id, homeId));
    if (!home) return null;
    return {
      home,
      canWrite: home.ownerId === user.id && !home.readOnly,
      players: await tx.select().from(schema.players).where(eq(schema.players.homeId, homeId)).orderBy(asc(schema.players.displayName)),
      games: await tx.select().from(schema.games).where(eq(schema.games.homeId, homeId)).orderBy(desc(schema.games.createdAt)),
      bestHands: await homeBestHands(tx, homeId),
    };
  });
  if (!data) notFound();
  const { home, canWrite, players, games, bestHands } = data;
  const byId = new Map(players.map((p) => [p.id, p]));
  const active = players.filter((p) => !p.mergedInto);
  const handTotals = bestHandTotals(bestHands);
  const handNum = (n: number) => formatNumber(n, locale);

  return (
    <>
      <HomeHead homeId={home.id} active="more" />
      <ErrorNotice code={error} />
      <h1>{th("title")}</h1>
      <p className="muted">{th("homeHint")}</p>
      <section className="card">
        {bestHands.length > 0 ? (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{th("game")}</th>
                    <th>{tg("player")}</th>
                    <th>{th("hand")}</th>
                    <th className="end">{th("times")}</th>
                    {canWrite && <th />}
                  </tr>
                </thead>
                <tbody>
                  {[...bestHands].reverse().map((b) => (
                    <tr key={b.id}>
                      <td>
                        <Link href={`/games/${b.gameId}`}>{b.number ? tg("title", { number: handNum(b.number) }) : th("openGame")}</Link>{" "}
                        <span className="muted small">{formatDate(b.at, locale)}</span>
                      </td>
                      <td>
                        <PlayerName name={b.name} avatar={byId.get(b.playerId)?.avatar} />
                      </td>
                      <td>{th(b.hand)}</td>
                      <td className="end num">{th("timesValue", { count: handNum(b.times) })}</td>
                      {canWrite && (
                        <td className="end">
                          <form action={deleteBestHandAction}>
                            <input type="hidden" name="id" value={b.id} />
                            <input type="hidden" name="gameId" value={b.gameId} />
                            <input type="hidden" name="homeId" value={home.id} />
                            <input type="hidden" name="from" value="home" />
                            <button className="linklike" type="submit" aria-label={th("remove")}>
                              ×
                            </button>
                          </form>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="table-wrap" style={{ marginBlockStart: 16 }}>
              <table>
                <thead>
                  <tr>
                    <th>{tg("player")}</th>
                    <th className="end">{th("royal_flush")}</th>
                    <th className="end">{th("straight_flush")}</th>
                    <th className="end">{th("four_of_a_kind")}</th>
                    <th className="end">{th("total")}</th>
                  </tr>
                </thead>
                <tbody>
                  {handTotals.players.map((p) => (
                    <tr key={p.playerId}>
                      <td>
                        <PlayerName name={p.name} avatar={byId.get(p.playerId)?.avatar} />
                      </td>
                      <td className="end num">{p.counts.royal_flush ? handNum(p.counts.royal_flush) : "—"}</td>
                      <td className="end num">{p.counts.straight_flush ? handNum(p.counts.straight_flush) : "—"}</td>
                      <td className="end num">{p.counts.four_of_a_kind ? handNum(p.counts.four_of_a_kind) : "—"}</td>
                      <td className="end num">
                        <strong>{handNum(p.total)}</strong>
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <td>
                      <strong>{th("totalRow")}</strong>
                    </td>
                    <td className="end num">
                      <strong>{handNum(handTotals.byHand.royal_flush)}</strong>
                    </td>
                    <td className="end num">
                      <strong>{handNum(handTotals.byHand.straight_flush)}</strong>
                    </td>
                    <td className="end num">
                      <strong>{handNum(handTotals.byHand.four_of_a_kind)}</strong>
                    </td>
                    <td className="end num">
                      <strong>{handNum(handTotals.total)}</strong>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <p className="muted">{th("empty")}</p>
        )}
      </section>
      {canWrite && games.length > 0 && (
        <section className="card">
          <form action={recordBestHandAction} className="row" style={{ marginBlockStart: 16 }}>
            <input type="hidden" name="homeId" value={home.id} />
            <input type="hidden" name="from" value="home" />
            <select name="gameId" required aria-label={th("game")}>
              {games.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.number ? tg("title", { number: handNum(g.number) }) : tg("untitled")} · {formatDate(g.closedAt ?? g.createdAt, locale)}
                </option>
              ))}
            </select>
            <select name="playerId" required aria-label={tg("player")}>
              {active.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.displayName}
                </option>
              ))}
            </select>
            <select name="hand" required aria-label={th("hand")}>
              <option value="royal_flush">{th("royal_flush")}</option>
              <option value="straight_flush">{th("straight_flush")}</option>
              <option value="four_of_a_kind">{th("four_of_a_kind")}</option>
            </select>
            <label className="row" style={{ alignItems: "center", gap: 6 }}>
              {th("times")}
              <input name="times" type="number" min={1} max={99} step={1} defaultValue={1} required style={{ width: 84 }} dir="ltr" />
            </label>
            <button className="btn secondary" type="submit">
              {th("record")}
            </button>
            <span className="small muted">{th("hostHint")}</span>
          </form>
        </section>
      )}
    </>
  );
}
