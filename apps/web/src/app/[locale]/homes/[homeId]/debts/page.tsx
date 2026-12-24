import { ledger, listNetting, nettingCandidates, resultRows, schema } from "@poker/db";
import { eq } from "@poker/db";
import { homeStats } from "@poker/domain";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { markAllPaidAction, markPaidAction } from "@/app/actions/homes";
import { answerNettingAction, cancelNettingAction, proposeNettingAction } from "@/app/actions/ideas";
import { Chip } from "@/components/Chip";
import { ErrorNotice } from "@/components/ErrorNotice";
import { PlayerName } from "@/components/PlayerName";
import { PrintButton } from "@/components/PrintButton";
import { HomeHead } from "@/components/home/HomeHead";
import { CopyButton } from "@/components/live";
import { formatAmount, formatDate } from "@/lib/format";
import { openPayment } from "@/lib/payment";
import { pdfEnabled } from "@/lib/pdf";
import { withUser } from "@/lib/session";

/**
 * The unpaid debts: who still has to pay whom, each with its "paid" button. On paper the same list
 * is a tidy one-page (with amounts and names) so it is clear at the table who owes what to whom. Payment
 * details of each payee are included, decrypted on the server for members of this home only.
 */
export default async function DebtsPage({ params, searchParams }: { params: Promise<{ homeId: string }>; searchParams: Promise<{ error?: string }> }) {
  const { homeId } = await params;
  const { error } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(homeId)) notFound();
  const locale = await getLocale();
  const t = await getTranslations("homes");
  const ti = await getTranslations("ideas");
  const tp = await getTranslations("people");
  const tq = await getTranslations("hq");
  const tg = await getTranslations("game");

  const data = await withUser(async (tx, user) => {
    const [home] = await tx.select().from(schema.homes).where(eq(schema.homes.id, homeId));
    if (!home) return null;
    const players = await tx.select().from(schema.players).where(eq(schema.players.homeId, homeId));
    return {
      home,
      players,
      debts: await ledger(tx, homeId),
      results: await resultRows(tx, homeId),
      // Cross-home netting: only the two people involved ever see these.
      candidates: (await nettingCandidates(tx, user.id)).filter((c) => c.mine.homeId === homeId || c.theirs.homeId === homeId),
      proposals: await listNetting(tx, { homeId, status: "pending" }),
      userId: user.id,
    };
  });
  if (!data) notFound();
  const { home, players, debts, candidates, proposals, userId } = data;
  const isOwner = home.ownerId === userId;
  const canWrite = isOwner && !home.readOnly;
  // Everyone's place on the home's leaderboard (by total profit), shown next to their name.
  const num = new Intl.NumberFormat(locale);
  const rankOf = new Map(homeStats(data.results).leaderboard.map((p, i) => [p.playerId, `#${num.format(i + 1)}`]));
  const byId = new Map(players.map((p) => [p.id, p]));
  const payment = new Map(players.map((p) => [p.id, openPayment(p.paymentInfoEnc)]));
  const money = (n: number, signed = false) =>
    formatAmount(n, { currency: home.currency, unitSuffix: home.unitSuffix, unitDivisor: home.unitDivisor }, locale, signed);
  const person = (id: string) => ({ id, name: byId.get(id)?.displayName ?? "?", avatar: byId.get(id)?.avatar });
  // One row per payer: their debts grouped and summed, so the summary says what each person
  // still owes in total instead of repeating them once per debt.
  const byPayer = new Map<string, { total: number; count: number }>();
  for (const d of debts) {
    const g = byPayer.get(d.from) ?? { total: 0, count: 0 };
    g.total += d.amount;
    g.count++;
    byPayer.set(d.from, g);
  }
  // What each person is owed minus what they owe, over every open debt.
  const balance = new Map<string, number>();
  for (const d of debts) {
    balance.set(d.to, (balance.get(d.to) ?? 0) + d.amount);
    balance.set(d.from, (balance.get(d.from) ?? 0) - d.amount);
  }
  const total = debts.reduce((a, d) => a + d.amount, 0);
  const today = formatDate(new Date(), locale);

  return (
    <>
      <HomeHead homeId={home.id} active="debts" />
      <div className="section-head no-print">
        <h1>{t("ledger")}</h1>
        {debts.length > 0 && (
          <div className="row">
            {pdfEnabled() && (
              <a className="btn secondary small" href={`/api/homes/${home.id}/pdf?view=debts&locale=${locale}`}>
                {t("downloadPdf")}
              </a>
            )}
            <PrintButton label={t("print")} />
          </div>
        )}
      </div>
      <ErrorNotice code={error} />

      {debts.length === 0 ? (
        <p className="empty">{tq("settledUp")}</p>
      ) : (
        <>
          <div className="split no-print">
            <section className="card">
              <div className="section-head">
                <span className="muted small">{t("ledgerWhoConfirms")}</span>
                <strong className="num">{money(total)}</strong>
              </div>
              <ul className="rows">
                {debts.map((d) => {
                  const info = payment.get(d.to);
                  const from = person(d.from);
                  const to = person(d.to);
                  return (
                    <li key={d.settlementId} className="debt">
                      <div className="path">
                        <span className="who-line">
                          <Chip {...from} size={36} />
                          <span className="name">{from.name}</span>
                        </span>
                        <ArrowLeft className="ltr:rotate-180" role="img" aria-label={tg("pays", { from: from.name, to: to.name })} />
                        <span className="who-line">
                          <Chip {...to} size={36} />
                          <span className="name">{to.name}</span>
                        </span>
                      </div>
                      <div className="line">
                        <span>
                          <span className="amount num">{money(d.amount)}</span>
                          <span className="small muted" style={{ display: "block" }}>
                            {d.amount !== d.original && <>{ti("ofOriginal", { original: money(d.original) })} </>}
                            {d.gameNumber !== null && tg("title", { number: num.format(d.gameNumber) })}
                          </span>
                          {info && (
                            <span className="small muted" style={{ display: "block" }}>
                              {tq("sendTo")} <span className="mono">{info}</span>
                            </span>
                          )}
                        </span>
                        <span className="row" style={{ justifyContent: "flex-end" }}>
                          {info && <CopyButton text={info} label={tp("copy")} done={tp("copied")} />}
                          {/* Only the player who owes (with their account linked) or the host may confirm. */}
                          {isOwner || byId.get(d.from)?.userId === userId ? (
                            <form action={markPaidAction}>
                              <input type="hidden" name="homeId" value={home.id} />
                              <input type="hidden" name="settlementId" value={d.settlementId} />
                              <button className="btn small" type="submit">
                                {t("markPaid")}
                              </button>
                            </form>
                          ) : (
                            <span className="muted small">{t("waitsForConfirm", { name: from.name })}</span>
                          )}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {canWrite && debts.length > 1 && (
                <details style={{ marginBlockStart: 16 }}>
                  <summary className="small">{t("markAllPaid")}</summary>
                  <form action={markAllPaidAction} className="stack" style={{ marginBlockStart: 8 }}>
                    <input type="hidden" name="homeId" value={home.id} />
                    <p className="small muted">{t("markAllPaidHint")}</p>
                    <button className="btn small secondary" type="submit">
                      {t("markAllPaid")}
                    </button>
                  </form>
                </details>
              )}
            </section>
            <section className="card">
              <h2>{tq("balances")}</h2>
              <p className="small muted">{tq("balancesHint")}</p>
              <ul className="rows">
                {[...balance]
                  .sort((x, y) => y[1] - x[1])
                  .map(([id, n]) => (
                    <li key={id} className="who-line">
                      <Chip {...person(id)} size={32} />
                      <span className="name" style={{ flex: 1 }}>
                        {person(id).name}
                      </span>
                      <strong className={`num ${n > 0 ? "win" : n < 0 ? "loss" : ""}`}>{money(n, true)}</strong>
                    </li>
                  ))}
              </ul>
            </section>
          </div>

          <div className="print-only">
            {/* Print header: the sheet must make sense on its own, without the site around it. */}
            <header className="print-head">
              <h1>{home.name}</h1>
              <p className="small muted">
                {t("debtsSheetTitle")} · {today}
              </p>
            </header>

            <section className="card table-wrap debts-sheet">
              <table className="data">
                <thead>
                  <tr>
                    <th>{t("debtsPayer")}</th>
                    <th>{t("debtsPayee")}</th>
                    <th className="end">{t("debtsAmount")}</th>
                    <th className="end">{t("debtsFromGame")}</th>
                    <th>{t("debtsPayTo")}</th>
                  </tr>
                </thead>
                <tbody>
                  {debts.map((d) => {
                    const info = payment.get(d.to);
                    return (
                      <tr key={d.settlementId}>
                        <td>
                          <PlayerName name={byId.get(d.from)?.displayName ?? "?"} avatar={byId.get(d.from)?.avatar} rank={rankOf.get(d.from)} />
                        </td>
                        <td>
                          <PlayerName name={byId.get(d.to)?.displayName ?? "?"} avatar={byId.get(d.to)?.avatar} rank={rankOf.get(d.to)} />
                        </td>
                        <td className="end num">
                          <strong>{money(d.amount)}</strong>
                          {d.amount !== d.original && <span className="small muted"> {ti("ofOriginal", { original: money(d.original) })}</span>}
                        </td>
                        <td className="end num">{d.gameNumber === null ? "" : `#${num.format(d.gameNumber)}`}</td>
                        <td className="small">
                          {info ? (
                            <span className="mono" dir="ltr">
                              {info}
                            </span>
                          ) : (
                            <span className="muted">{tp("noPaymentInfo")}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={2}>{t("debtsTotal")}</td>
                    <td className="end num">
                      <strong>{money(total)}</strong>
                    </td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </section>

            {byPayer.size > 0 && (
              <section className="card debts-summary">
                <h2>{t("debtsSummary")}</h2>
                <ul className="plain stack">
                  {[...byPayer.entries()]
                    .sort((a, b) => b[1].total - a[1].total)
                    .map(([payerId, g]) => (
                      <li key={payerId} className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                        <span>
                          <PlayerName name={byId.get(payerId)?.displayName ?? "?"} avatar={byId.get(payerId)?.avatar} rank={rankOf.get(payerId)} />{" "}
                          <span className="muted small">{t("debtsCount", { count: num.format(g.count) })}</span>
                        </span>
                        <span className="loss num">
                          <strong>{money(g.total)}</strong>
                        </span>
                      </li>
                    ))}
                </ul>
              </section>
            )}
          </div>
        </>
      )}

      {(candidates.length > 0 || proposals.length > 0) && (
        <section className="card stack no-print" id="netting">
          <h2>{ti("nettingTitle")}</h2>
          <p className="small muted">{ti("nettingIntro")}</p>
          <ul className="plain stack">
            {proposals.map(({ p, a, b }) => {
              const homes = { homeA: a.homeName ?? "?", homeB: b.homeName ?? "?", amount: money(p.amount) };
              return (
                <li key={p.id} className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                  {p.responder === userId ? (
                    <>
                      <span>{ti("nettingFromThem", { name: a.from ?? "?", ...homes })}</span>
                      <span className="row">
                        {(["accept", "decline"] as const).map((answer) => (
                          <form key={answer} action={answerNettingAction}>
                            <input type="hidden" name="homeId" value={home.id} />
                            <input type="hidden" name="proposalId" value={p.id} />
                            <input type="hidden" name="answer" value={answer} />
                            <button className={`btn small${answer === "accept" ? "" : " secondary"}`} type="submit">
                              {ti(answer)}
                            </button>
                          </form>
                        ))}
                      </span>
                    </>
                  ) : (
                    <>
                      <span>{ti("nettingFromMe", { name: a.to ?? "?", ...homes })}</span>
                      <form action={cancelNettingAction}>
                        <input type="hidden" name="homeId" value={home.id} />
                        <input type="hidden" name="proposalId" value={p.id} />
                        <button className="btn small secondary" type="submit">
                          {ti("withdraw")}
                        </button>
                      </form>
                    </>
                  )}
                </li>
              );
            })}
            {candidates
              .filter(
                (c) =>
                  !proposals.some(
                    ({ p }) =>
                      [p.proposerDebt, p.responderDebt].includes(c.mine.settlementId) && [p.proposerDebt, p.responderDebt].includes(c.theirs.settlementId),
                  ),
              )
              .map((c) => (
                <li key={`${c.mine.settlementId}-${c.theirs.settlementId}`} className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                  <span>
                    {ti("nettingOffer", {
                      name: c.otherName,
                      mine: money(c.mine.amount),
                      mineHome: c.mine.homeName,
                      theirs: money(c.theirs.amount),
                      theirsHome: c.theirs.homeName,
                      amount: money(c.amount),
                    })}
                  </span>
                  <form action={proposeNettingAction}>
                    <input type="hidden" name="homeId" value={home.id} />
                    <input type="hidden" name="mine" value={c.mine.settlementId} />
                    <input type="hidden" name="theirs" value={c.theirs.settlementId} />
                    <button className="btn small" type="submit">
                      {ti("propose")}
                    </button>
                  </form>
                </li>
              ))}
          </ul>
        </section>
      )}
    </>
  );
}
