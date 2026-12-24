import { randomUUID } from "node:crypto";
import { type CloseBlocker, closeBlockers, deriveStatus, liveTotals, netResults, settle } from "@poker/domain";
import { gameStory, gameBestHands, latestDraw, listRulings, pendingRequests, schema } from "@poker/db";
import { and, eq, gt, isNull, sql } from "@poker/db";
import { ArrowLeft, ArrowRight, ChevronDown, Dices, Gavel, Lock, QrCode, Spade, Trash2 } from "lucide-react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { addToGameAction, closeGameAction, confirmResultAction, deleteGameAction, removeFromGameAction } from "@/app/actions/homes";
import { recordBestHandAction, deleteBestHandAction } from "@/app/actions/besthands";
import { startDrawAction } from "@/app/actions/ideas";
import { claimPlayerAction, makeJoinLinkAction, requestRebuyAction } from "@/app/actions/live";
import { ErrorNotice } from "@/components/ErrorNotice";
import { Chip } from "@/components/Chip";
import { MoneyInput } from "@/components/MoneyInput";
import { PlayerName } from "@/components/PlayerName";
import { Ruling } from "@/components/Ruling";
import { RefereeForm } from "@/components/ideas";
import { ShareCard } from "@/components/ShareCard";
import { AnswerRequest, CopyButton, HostEntryControls, HostQueue, LiveRefresh } from "@/components/live";
import { Link } from "@/i18n/navigation";
import { formatAmount, formatDate } from "@/lib/format";
import { appOrigin, joinToken, qrDataUrl } from "@/lib/live";
import { openPayment } from "@/lib/payment";
import { withUser } from "@/lib/session";

export default async function GamePage({
  params,
  searchParams,
}: {
  params: Promise<{ gameId: string }>;
  searchParams: Promise<{ error?: string; summary?: string; force?: string; delete?: string }>;
}) {
  const { gameId } = await params;
  const { error, summary, force, delete: del } = await searchParams;
  const forceClose = force === "1";
  const deleteConfirm = del === "1";
  if (!/^[0-9a-f-]{36}$/i.test(gameId)) notFound();
  const locale = await getLocale();
  const t = await getTranslations("game");
  const tc = await getTranslations("card");
  const ti = await getTranslations("ideas");
  const tp = await getTranslations("people");
  const tb = await getTranslations("besthand");
  const tt = await getTranslations("table");
  const tq = await getTranslations("hq");

  const data = await withUser(async (tx, user) => {
    const [game] = await tx.select().from(schema.games).where(eq(schema.games.id, gameId));
    if (!game) return null;
    const [home] = await tx.select().from(schema.homes).where(eq(schema.homes.id, game.homeId));
    const players = await tx.select().from(schema.players).where(eq(schema.players.homeId, game.homeId));
    const entries = await tx.select().from(schema.gameEntries).where(eq(schema.gameEntries.gameId, gameId));
    const settlements = await tx.select().from(schema.settlements).where(eq(schema.settlements.gameId, gameId));
    const requests = game.status === "live" ? await pendingRequests(tx, game.id) : [];
    const isHost = home!.ownerId === user.id;
    const [invite] =
      isHost && game.status === "live"
        ? await tx
            .select({ id: schema.invites.id })
            .from(schema.invites)
            .where(
              and(
                eq(schema.invites.gameId, game.id),
                isNull(schema.invites.revokedAt),
                gt(schema.invites.expiresAt, sql`now()`),
                sql`${schema.invites.uses} < ${schema.invites.maxUses}`,
              ),
            )
            .limit(1)
        : [];
    const rulings = await listRulings(tx, game.id);
    const draw = await latestDraw(tx, game.id);
    const story = game.status === "closed" ? await gameStory(tx, game.id) : null;
    const bestHands = await gameBestHands(tx, game.id);
    return { game, home: home!, players, entries, settlements, requests, invite, rulings, draw, story, bestHands, userId: user.id };
  });
  if (!data) notFound();
  const { game, home, players, entries, settlements, requests, invite, rulings, draw, story, bestHands, userId } = data;
  const name = new Map(players.map((p) => [p.id, p.displayName]));
  const byId = new Map(players.map((p) => [p.id, p]));
  // Payment details of the payees, decrypted on the server for members of this home only.
  const payInfo = new Map(players.map((p) => [p.id, openPayment(p.paymentInfoEnc)]));
  const moneyHome = { currency: home.currency, unitSuffix: home.unitSuffix, unitDivisor: home.unitDivisor };
  const money = (n: number, signed = false) => formatAmount(n, moneyHome, locale, signed);
  const canWrite = home.ownerId === userId && !home.readOnly && game.status !== "closed";
  // Best hands are the host's to record even after the game is closed (they are not part
  // of the frozen result), so unlike canWrite this does not depend on the game's status.
  const canRecordHand = home.ownerId === userId && !home.readOnly;
  const rules = { requireConfirmation: home.requireConfirmation };
  const domainEntries = entries.map((e) => ({
    playerId: e.playerId,
    totalIn: e.totalIn,
    cashOut: e.cashOut,
    confirmed: !!e.confirmedAt,
    hasAccount: !!byId.get(e.playerId)?.userId,
  }));
  const status = deriveStatus(game.status, domainEntries, rules);
  const totals = liveTotals(domainEntries);
  const blockers = game.status === "closed" ? [] : closeBlockers(domainEntries, rules);
  const inGame = new Set(entries.map((e) => e.playerId));
  const myEntry = entries.find((e) => byId.get(e.playerId)?.userId === userId);
  const isLive = game.status === "live";
  const hasPlayerInHome = players.some((p) => p.userId === userId);
  const claimable = isLive && !canWrite && !hasPlayerInHome ? entries.filter((e) => !byId.get(e.playerId)?.userId) : [];
  const myRequest = myEntry ? requests.find((r) => r.playerId === myEntry.playerId) : undefined;
  const joinUrl = canWrite && invite ? `${await appOrigin()}/${locale}/join/${joinToken(invite.id)}` : null;
  const joinQr = joinUrl ? await qrDataUrl(joinUrl) : null;

  const describe = (b: CloseBlocker) => {
    const names = "playerIds" in b ? new Intl.ListFormat(locale).format(b.playerIds.map((id) => name.get(id) ?? "?")) : "";
    switch (b.code) {
      case "MIN_PLAYERS":
        return t("blocked_MIN_PLAYERS", { min: b.min });
      case "UNBALANCED":
        return t("blocked_UNBALANCED", { difference: money(b.difference, true) });
      default:
        return t(`blocked_${b.code}`, { names });
    }
  };

  // On the force-close summary the preview shows what will really be settled: a player
  // without a cash-out counts as having lost everything (0).
  const forceEntries = forceClose ? domainEntries.map((e) => ({ ...e, cashOut: e.cashOut ?? 0 })) : domainEntries;
  const forceBlockers = forceClose ? closeBlockers(forceEntries, { ...rules, force: true }) : [];
  // The settlement of THIS game only: who won and who lost around tonight's table. Old unpaid
  // debts from earlier games are a separate ledger on the home page, so they never silently
  // change who tonight's losers pay (that mixing is what made the numbers look wrong).
  const transfers =
    game.status === "closed"
      ? settlements.map((s) => ({ from: s.fromPlayer, to: s.toPlayer, amount: s.amount }))
      : blockers.length === 0 || (forceClose && forceBlockers.length === 0)
        ? settle(netResults(forceClose ? forceEntries : domainEntries))
        : [];

  const requestList = requests.length > 0 && (
    <section className="card">
      <h2>{t("requests")}</h2>
      <ul className="plain stack">
        {requests.map((r) => (
          <li key={r.id} className="row" style={{ justifyContent: "space-between" }}>
            <span>{t("requestLine", { name: name.get(r.playerId) ?? "?", amount: money(r.amount) })}</span>
            {canWrite ? <AnswerRequest requestId={r.id} /> : <span className="badge">{t("waitingHost")}</span>}
          </li>
        ))}
      </ul>
    </section>
  );

  const waiting = players.filter((p) => !inGame.has(p.id) && !p.mergedInto);
  const table = (
    <section className="card" aria-label={t("player")}>
      {entries.length === 0 && <p className="muted">{canWrite ? tt("emptyTable") : t("waitingHost")}</p>}
      {[...entries]
        // On a finished game the winners come first; a live table keeps its order, so nothing jumps.
        .sort((a, b) =>
          game.status === "closed"
            ? (b.cashOut ?? 0) - b.totalIn - ((a.cashOut ?? 0) - a.totalIn)
            : (name.get(a.playerId) ?? "").localeCompare(name.get(b.playerId) ?? "", locale),
        )
        .map((e) => {
          const net = e.cashOut === null ? null : e.cashOut - e.totalIn;
          const p = byId.get(e.playerId);
          const who = name.get(e.playerId) ?? "?";
          return (
            <article key={e.playerId} className={`seat${canWrite ? " host" : ""}${p?.userId === userId ? " me" : ""}`}>
              <div className="top">
                <Chip id={e.playerId} name={who} avatar={p?.avatar} size={44} />
                <div className="grow">
                  <strong className="name">
                    <bdi>{who}</bdi>
                  </strong>{" "}
                  {e.confirmedAt && <span className="badge">{t("confirmed")}</span>}
                  <small>
                    <span className="nowrap">{tt("put", { amount: money(e.totalIn) })}</span>
                    {!canWrite && e.cashOut !== null && <span className="nowrap">{tt("took", { amount: money(e.cashOut) })}</span>}
                  </small>
                </div>
                <span className={`net num ${net === null ? "muted" : net > 0 ? "win" : net < 0 ? "loss" : ""}`}>{net === null ? "—" : money(net, true)}</span>
              </div>
              {canWrite && (
                <HostEntryControls playerId={e.playerId} name={who} defaultBuyIn={game.defaultBuyIn} cashOut={e.cashOut} home={moneyHome}>
                  {e.totalIn === 0 && (
                    <button className="btn small danger" type="submit" form={`remove-${e.playerId}`}>
                      {tp("remove")}
                    </button>
                  )}
                </HostEntryControls>
              )}
              {canWrite && e.totalIn === 0 && (
                <form id={`remove-${e.playerId}`} action={removeFromGameAction} hidden>
                  <input type="hidden" name="gameId" value={game.id} />
                  <input type="hidden" name="playerId" value={e.playerId} />
                </form>
              )}
            </article>
          );
        })}

      {canWrite && waiting.length > 0 && (
        <div className="sit">
          <p className="small muted">{tt("seatThem", { amount: money(game.defaultBuyIn) })}</p>
          <div className="picks">
            {waiting.map((p) => (
              <form key={p.id} action={addToGameAction}>
                <input type="hidden" name="gameId" value={game.id} />
                <input type="hidden" name="playerId" value={p.id} />
                <button className="pick seat-pick" type="submit">
                  <Chip id={p.id} name={p.displayName} avatar={p.avatar} size={28} />
                  <bdi>{p.displayName}</bdi>
                </button>
              </form>
            ))}
          </div>
        </div>
      )}
    </section>
  );
  const share = totals.pot > 0 ? Math.min(1, totals.cashedOut / totals.pot) : 0;

  return (
    <>
      <Link href={`/homes/${home.id}`} className="back-link">
        <ArrowRight className="size-4 ltr:rotate-180" aria-hidden="true" />
        {home.name}
      </Link>
      <h1>
        {game.number ? t("title", { number: new Intl.NumberFormat(locale).format(game.number) }) : t("untitled")}{" "}
        <span className={`badge ${game.status === "closed" ? "closed" : "live"}`} style={{ fontFamily: "var(--font)", verticalAlign: "middle" }}>
          {t(`status_${status}`)}
        </span>
      </h1>
      <ErrorNotice code={error} />
      {game.status === "closed" && (
        <div className="alert">
          {t("frozen")} {game.closedAt && t("closedAt", { date: formatDate(game.closedAt, locale, true) })}
        </div>
      )}

      <section className="pot-board">
        <div className="line">
          <span className="cap">{t("pot")}</span>
          {isLive && <LiveRefresh gameId={game.id} />}
        </div>
        <div className="pot num">{money(totals.pot)}</div>
        {game.status !== "closed" && totals.pot > 0 && (
          <>
            <div className={`bar${totals.difference > 0 ? " over" : ""}`} aria-hidden="true">
              <span style={{ transform: `scaleX(${share})` }} />
            </div>
            <div className="line">
              <span>{tt("counted", { counted: money(totals.cashedOut) })}</span>
              <strong>
                {totals.difference === 0
                  ? tt("even")
                  : totals.difference < 0
                    ? tt("left", { amount: money(-totals.difference) })
                    : tt("over", { amount: money(totals.difference) })}
              </strong>
            </div>
          </>
        )}
      </section>

      <div className="split">
        <div>
          {canWrite ? (
            <HostQueue gameId={game.id}>
              {requestList}
              {table}
            </HostQueue>
          ) : (
            <>
              {requestList}
              {table}
            </>
          )}

          {claimable.length > 0 && (
            <section className="card stack">
              <h2>{t("whoAreYou")}</h2>
              <p className="small muted">{t("whoAreYouHint")}</p>
              <div className="row">
                {claimable.map((e) => (
                  <form key={e.playerId} action={claimPlayerAction}>
                    <input type="hidden" name="gameId" value={game.id} />
                    <input type="hidden" name="playerId" value={e.playerId} />
                    <button className="btn secondary" type="submit">
                      {t("thisIsMe", { name: name.get(e.playerId) ?? "?" })}
                    </button>
                  </form>
                ))}
              </div>
            </section>
          )}

          {isLive && myEntry && !canWrite && (
            <section className="card stack">
              {myRequest ? (
                <span className="badge">{t("requestSent", { amount: money(myRequest.amount) })}</span>
              ) : (
                <form action={requestRebuyAction} className="stack">
                  <input type="hidden" name="gameId" value={game.id} />
                  <MoneyInput name="amount" label={t("rebuyAmount")} home={moneyHome} defaultAmount={game.defaultBuyIn || null} required />
                  <button className="btn large" type="submit">
                    {t("askRebuy")}
                  </button>
                </form>
              )}
            </section>
          )}

          {game.status !== "closed" && myEntry && !myEntry.confirmedAt && myEntry.cashOut !== null && (
            <form action={confirmResultAction} style={{ marginBlockEnd: 16 }}>
              <input type="hidden" name="gameId" value={game.id} />
              <button className="btn secondary" type="submit">
                {t("confirmMine")}
              </button>
            </form>
          )}

          {(game.status === "closed" || summary || blockers.length === 0) && (
            <section className="card" id="settlement">
              <h2>{t("settlement")}</h2>
              <p className="small muted">{t("settleGameOnly")}</p>
              {transfers.length === 0 ? (
                <p className="muted">{t("nothingToSettle")}</p>
              ) : (
                <ul className="rows">
                  {transfers.map((tr, i) => {
                    const info = payInfo.get(tr.to);
                    const from = { id: tr.from, name: name.get(tr.from) ?? "?", avatar: byId.get(tr.from)?.avatar };
                    const to = { id: tr.to, name: name.get(tr.to) ?? "?", avatar: byId.get(tr.to)?.avatar };
                    return (
                      <li key={i} className="debt">
                        <div className="path">
                          <span className="who-line">
                            <Chip {...from} size={36} />
                            <span className="name">{from.name}</span>
                          </span>
                          <ArrowLeft className="ltr:rotate-180" role="img" aria-label={t("pays", { from: from.name, to: to.name })} />
                          <span className="who-line">
                            <Chip {...to} size={36} />
                            <span className="name">{to.name}</span>
                          </span>
                        </div>
                        <div className="line">
                          <span>
                            <span className="amount num">{money(tr.amount)}</span>
                            {info && (
                              <span className="small muted" style={{ display: "block" }}>
                                {tq("sendTo")} <span className="mono">{info}</span>
                              </span>
                            )}
                          </span>
                          {info && <CopyButton text={info} label={tp("copy")} done={tp("copied")} />}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          {canWrite && (
            <section className="card stack" id="close">
              {!summary && (
                <h2 className="flex items-center gap-2">
                  <Lock className="size-5 text-primary" aria-hidden="true" />
                  {tt("finish")}
                </h2>
              )}
              {forceClose && summary ? (
                <>
                  <h2>{t("forceClose")}</h2>
                  <div className="alert">
                    <strong>{t("forceCloseWarn")}</strong>
                  </div>
                  <ul className="plain stack small muted" style={{ paddingInlineStart: 18, margin: 0 }}>
                    <li>{t("forceCloseRule1")}</li>
                    <li>{t("forceCloseRule2")}</li>
                    <li>{t("forceCloseRule3")}</li>
                  </ul>
                  {forceBlockers.some((b) => b.code === "UNBALANCED") && (
                    <ul className="alert list-disc" style={{ paddingInlineStart: 32 }}>
                      <li>{describe(forceBlockers.find((b) => b.code === "UNBALANCED")!)}</li>
                    </ul>
                  )}
                  <form action={closeGameAction} className="row">
                    <input type="hidden" name="gameId" value={game.id} />
                    <input type="hidden" name="closeKey" value={randomUUID()} />
                    <input type="hidden" name="version" value={game.version} />
                    <input type="hidden" name="force" value="1" />
                    <button className="btn danger" type="submit">
                      {t("confirmForceClose")}
                    </button>
                    <Link className="btn secondary" href={`/games/${game.id}`}>
                      {t("cancel")}
                    </Link>
                  </form>
                </>
              ) : blockers.length > 0 ? (
                <>
                  <ul className="alert list-disc" style={{ paddingInlineStart: 32 }}>
                    {blockers.map((b) => (
                      <li key={b.code}>{describe(b)}</li>
                    ))}
                  </ul>
                  <details style={{ marginBlockStart: 8 }}>
                    <summary>{t("forceClose")}</summary>
                    <p className="small muted" style={{ marginBlockStart: 8 }}>
                      {t("forceCloseHint")}
                    </p>
                    <Link className="btn secondary" href={`/games/${game.id}?summary=1&force=1#close`}>
                      {t("forceCloseGo")}
                    </Link>
                  </details>
                </>
              ) : summary ? (
                <>
                  <h2>{t("summary")}</h2>
                  <div className="alert">{t("warning")}</div>
                  <form action={closeGameAction} className="row">
                    <input type="hidden" name="gameId" value={game.id} />
                    <input type="hidden" name="closeKey" value={randomUUID()} />
                    <input type="hidden" name="version" value={game.version} />
                    <button className="btn danger" type="submit">
                      {t("confirmClose")}
                    </button>
                    <Link className="btn secondary" href={`/games/${game.id}`}>
                      {t("cancel")}
                    </Link>
                  </form>
                </>
              ) : (
                <Link className="btn large" href={`/games/${game.id}?summary=1#close`}>
                  {t("close")}
                </Link>
              )}
            </section>
          )}

          {story && (
            <section className="card stack" id="story">
              <h2>{ti("storyTitle")}</h2>
              <p className="house-rules">{story.body}</p>
              <p className="small muted">{ti("storyNote")}</p>
            </section>
          )}
        </div>
        <div>
          {canWrite && isLive && (
            <details className="fold" id="join" open={!!joinUrl}>
              <summary>
                <QrCode aria-hidden="true" />
                {t("joinQr")}
                <ChevronDown className="caret" aria-hidden="true" />
              </summary>
              <div className="body stack">
                {joinUrl && joinQr ? (
                  <div className="stack" style={{ alignItems: "center", marginBlockStart: 12 }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={joinQr} width={260} height={260} alt={t("joinQrAlt")} />
                    <p className="small muted">{t("joinQrHint")}</p>
                    <p className="mono small" dir="ltr" style={{ overflowWrap: "anywhere" }}>
                      {joinUrl}
                    </p>
                    <CopyButton text={joinUrl} label={t("copyLink")} done={t("copied")} />
                  </div>
                ) : (
                  <form action={makeJoinLinkAction} style={{ marginBlockStart: 12 }}>
                    <input type="hidden" name="gameId" value={game.id} />
                    <button className="btn secondary" type="submit">
                      {t("makeJoinQr")}
                    </button>
                  </form>
                )}
              </div>
            </details>
          )}

          {(rulings.length > 0 || (isLive && (canWrite || myEntry))) && (
            <details className="fold" id="referee" open={rulings.length > 0}>
              <summary>
                <Gavel aria-hidden="true" />
                {ti("refereeTitle")}
                <ChevronDown className="caret" aria-hidden="true" />
              </summary>
              <div className="body stack">
                {isLive && (canWrite || myEntry) && (
                  <details open={rulings.length === 0}>
                    <summary className="small">{ti("refereeIntro")}</summary>
                    <div style={{ marginBlockStart: 12 }}>
                      <RefereeForm gameId={game.id} names={entries.map((e) => name.get(e.playerId) ?? "").filter(Boolean)} />
                    </div>
                  </details>
                )}
                {rulings.length === 0 ? (
                  <p className="muted small">{ti("refereeEmpty")}</p>
                ) : (
                  <>
                    <h3 style={{ margin: 0 }}>{ti("refereeLog")}</h3>
                    {rulings.map((r) => (
                      <Ruling key={r.id} r={r} />
                    ))}
                  </>
                )}
              </div>
            </details>
          )}

          {(draw || (canWrite && isLive)) && (
            <details className="fold" id="draw" open={!!draw}>
              <summary>
                <Dices aria-hidden="true" />
                {ti("drawTitle")}
                <ChevronDown className="caret" aria-hidden="true" />
              </summary>
              <div className="body stack">
                {draw ? (
                  <p>
                    {draw.check
                      ? ti("drawDealer", { name: draw.names.get(draw.check.result.order[0]!) ?? "?" })
                      : ti("drawOpen", { count: draw.contributions.length, total: draw.draw.players.length })}{" "}
                    <Link href={`/draws/${draw.draw.id}`}>{ti("drawViewLink")}</Link>
                  </p>
                ) : (
                  <p className="small muted">{ti("drawIntro")}</p>
                )}
                {canWrite && isLive && (!draw || draw.check) && (
                  <form action={startDrawAction}>
                    <input type="hidden" name="gameId" value={game.id} />
                    <button className="btn secondary" type="submit" disabled={entries.length < 2}>
                      {ti("drawStart")}
                    </button>
                  </form>
                )}
              </div>
            </details>
          )}

          {(bestHands.length > 0 || canRecordHand) && (
            <details className="fold" id="besthand" open={bestHands.length > 0}>
              <summary>
                <Spade aria-hidden="true" />
                {tb("title")}
                <ChevronDown className="caret" aria-hidden="true" />
              </summary>
              <div className="body stack">
                <p className="small muted">{tb("gameHint")}</p>
                {bestHands.length > 0 && (
                  <table>
                    <thead>
                      <tr>
                        <th>{t("player")}</th>
                        <th>{tb("hand")}</th>
                        <th className="end">{tb("times")}</th>
                        {canRecordHand && <th />}
                      </tr>
                    </thead>
                    <tbody>
                      {bestHands.map((b) => (
                        <tr key={b.id}>
                          <td>
                            <PlayerName name={b.name} avatar={byId.get(b.playerId)?.avatar} />
                          </td>
                          <td>{tb(b.hand)}</td>
                          <td className="end num">{tb("timesValue", { count: new Intl.NumberFormat(locale).format(b.times) })}</td>
                          {canRecordHand && (
                            <td className="end">
                              <form action={deleteBestHandAction}>
                                <input type="hidden" name="id" value={b.id} />
                                <input type="hidden" name="gameId" value={game.id} />
                                <input type="hidden" name="homeId" value={home.id} />
                                <input type="hidden" name="from" value="game" />
                                <button className="linklike" type="submit" aria-label={tb("remove")}>
                                  ×
                                </button>
                              </form>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {bestHands.length === 0 && <p className="muted">{tb("empty")}</p>}
                {canRecordHand && (
                  <form action={recordBestHandAction} className="stack">
                    <input type="hidden" name="gameId" value={game.id} />
                    <input type="hidden" name="homeId" value={home.id} />
                    <input type="hidden" name="from" value="game" />
                    <select name="playerId" required aria-label={t("player")}>
                      {[...players]
                        .filter((p) => !p.mergedInto)
                        .sort((a, b) => a.displayName.localeCompare(b.displayName))
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.displayName}
                          </option>
                        ))}
                    </select>
                    <select name="hand" required aria-label={tb("hand")}>
                      <option value="royal_flush">{tb("royal_flush")}</option>
                      <option value="straight_flush">{tb("straight_flush")}</option>
                      <option value="four_of_a_kind">{tb("four_of_a_kind")}</option>
                    </select>
                    <label className="row" style={{ alignItems: "center", gap: 6 }}>
                      {tb("times")}
                      <input name="times" type="number" min={1} max={99} step={1} defaultValue={1} required style={{ width: 84 }} dir="ltr" />
                    </label>
                    <button className="btn secondary" type="submit">
                      {tb("record")}
                    </button>
                    <span className="small muted">{tb("hostHint")}</span>
                  </form>
                )}
              </div>
            </details>
          )}

          {game.status === "closed" && game.hash && (
            <section className="card stack" id="card">
              <h2>{tc("heading")}</h2>
              <p className="small muted">{tc("intro")}</p>
              {/* eslint-disable-next-line @next/next/no-img-element -- a private PNG from our own route */}
              <img className="result-card-img" src={`/api/games/${game.id}/card?locale=${locale}`} alt={tc("heading")} width={1080} height={1350} />
              <div className="row">
                <ShareCard src={`/api/games/${game.id}/card?f=story&locale=${locale}`} label={tc("share")} filename={`poker-home-${game.number}.png`} />
                <a className="btn small secondary" href={`/api/games/${game.id}/card?download&locale=${locale}`}>
                  {tc("post")}
                </a>
                <a className="btn small secondary" href={`/api/games/${game.id}/card?f=story&download&locale=${locale}`}>
                  {tc("story")}
                </a>
                <Link className="btn small secondary" href={`/verify/${game.hash}`}>
                  {tc("verifyLink")}
                </Link>
              </div>
              <p className="small muted">
                {t("fingerprint")}: <span className="mono">{game.hash}</span>
              </p>
            </section>
          )}

          {canWrite && (
            <details className="fold" id="delete" open={deleteConfirm}>
              <summary>
                <Trash2 aria-hidden="true" />
                {t("deleteGame")}
                <ChevronDown className="caret" aria-hidden="true" />
              </summary>
              <div className="body stack">
                {deleteConfirm ? (
                  <>
                    <div className="alert">
                      <strong>{t("deleteWarn")}</strong>
                    </div>
                    <form action={deleteGameAction} className="row">
                      <input type="hidden" name="gameId" value={game.id} />
                      <button className="btn danger" type="submit">
                        {t("deleteConfirm")}
                      </button>
                      <Link className="btn secondary" href={`/games/${game.id}`}>
                        {t("cancel")}
                      </Link>
                    </form>
                  </>
                ) : (
                  <>
                    <p className="small muted">{t("deleteHint")}</p>
                    <Link className="btn small danger" href={`/games/${game.id}?delete=1`}>
                      {t("deleteGo")}
                    </Link>
                  </>
                )}
              </div>
            </details>
          )}
        </div>
      </div>
    </>
  );
}
