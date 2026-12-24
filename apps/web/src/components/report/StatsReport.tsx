import type { bestHandTotals } from "@poker/db";
import { type badges, formatMoney, type homeStats } from "@poker/domain";
import { getLocale, getTranslations } from "next-intl/server";
import { Chip } from "@/components/Chip";
import { LineChart, type LineSeries } from "@/components/charts";
import { type HomeMoney, formatAmount, formatDate, formatNumber } from "@/lib/format";
import { ReportBand } from "./ReportBand";

/**
 * The statistics on paper: what Print and the PDF export show instead of the screen page.
 * Amounts are bare numbers with the unit named once, so columns stay narrow and line up.
 */
export async function StatsReport({
  home,
  stats: s,
  season,
  series,
  badges: earned,
  hands,
  avatars,
}: {
  home: HomeMoney & { name: string };
  stats: ReturnType<typeof homeStats>;
  season: string | null;
  series: LineSeries[];
  badges: ReturnType<typeof badges>;
  hands: ReturnType<typeof bestHandTotals>;
  avatars: Map<string, string | null>;
}) {
  const locale = await getLocale();
  const t = await getTranslations("stats");
  const tb = await getTranslations("badges");
  const th = await getTranslations("besthand");
  const tse = await getTranslations("seasons");
  const tr = await getTranslations("report");
  const num = (n: number) => formatNumber(n, locale);
  const pct = (n: number) => new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }).format(n);
  const plain = (n: number, signed = false) => formatMoney(n, { locale, currency: null, divisor: home.unitDivisor, signed });
  const money = (n: number, signed = false) => formatAmount(n, home, locale, signed);
  const unit = home.unitSuffix || home.currency || "";
  const tone = (n: number) => (n > 0 ? "win" : n < 0 ? "loss" : "");
  const chip = (id: string, name: string, size: number) => <Chip id={id} name={name} avatar={avatars.get(id)} size={size} />;

  const board = s.leaderboard;
  const most = Math.max(1, ...board.map((p) => Math.abs(p.net)));
  const podium = board.filter((p) => p.net > 0).slice(0, 3);
  // Second, first, third: the winner stands in the middle.
  const stand = podium.length === 3 ? [podium[1]!, podium[0]!, podium[2]!] : podium;
  const r = s.records;
  const inGame = (n?: number) => (n === undefined ? "" : t("inGame", { number: num(n) }));
  const records = [
    r.biggestWin && { label: t("biggestWin"), name: r.biggestWin.name, value: money(r.biggestWin.value, true), tone: "win", note: inGame(r.biggestWin.gameNumber) },
    r.biggestLoss && { label: t("biggestLoss"), name: r.biggestLoss.name, value: money(r.biggestLoss.value, true), tone: "loss", note: inGame(r.biggestLoss.gameNumber) },
    r.bestAverage && { label: t("bestAverage"), name: r.bestAverage.name, value: money(r.bestAverage.value, true), tone: "win", note: "" },
    r.longestWinStreak && { label: t("longestWinStreak"), name: r.longestWinStreak.name, value: t("streakValue", { count: num(r.longestWinStreak.value) }), tone: "", note: "" },
    r.longestLossStreak && { label: t("longestLossStreak"), name: r.longestLossStreak.name, value: t("streakValue", { count: num(r.longestLossStreak.value) }), tone: "", note: "" },
    r.mostGames && { label: t("mostGames"), name: r.mostGames.name, value: t("gamesPlayed", { count: num(r.mostGames.value) }), tone: "", note: "" },
  ].filter((x) => !!x);

  return (
    <article className="report print-only">
      <ReportBand
        title={home.name}
        lines={[
          season ? t("seasonLeaderboard", { season }) : t("title"),
          tse("range", { start: formatDate(s.games[0]!.closedAt, locale), end: formatDate(s.games.at(-1)!.closedAt, locale) }),
        ]}
        figures={[
          { label: t("games"), value: num(s.totals.games) },
          { label: t("players"), value: num(s.totals.players) },
          { label: t("moneyIn"), value: plain(s.totals.moneyIn), unit },
          { label: t("biggestPot"), value: plain(s.totals.biggestPot), unit },
          { label: t("averagePot"), value: plain(s.totals.averagePot), unit },
        ]}
      />

      {stand.length > 0 && (
        <section className="rp-podium">
          {stand.map((p) => (
            <div key={p.playerId} className={p === podium[0] ? "first" : undefined}>
              {chip(p.playerId, p.name, p === podium[0] ? 76 : 56)}
              <strong>{p.name}</strong>
              <span className="num win">{money(p.net, true)}</span>
            </div>
          ))}
        </section>
      )}

      <section>
        <h2>
          {t("leaderboard")}
          {unit && <small>{t("unitNote", { unit })}</small>}
        </h2>
        <table>
          <thead>
            <tr>
              <th>{t("rank")}</th>
              <th>{t("player")}</th>
              <th className="end">{t("played")}</th>
              <th className="end">{t("winRate")}</th>
              <th className="rp-bar-col" colSpan={2}>
                {t("net")}
              </th>
              <th className="end">{t("average")}</th>
              <th className="end">{t("best")}</th>
              <th className="end">{t("worst")}</th>
            </tr>
          </thead>
          <tbody>
            {board.map((p, i) => (
              <tr key={p.playerId}>
                <td className="rp-rank">{num(i + 1)}</td>
                <td>
                  <span className="rp-who">
                    {chip(p.playerId, p.name, 22)}
                    {p.name}
                  </span>
                </td>
                <td className="end num">{num(p.games)}</td>
                <td className="end num">{pct(p.winRate)}</td>
                <td className={`end num ${tone(p.net)}`}>
                  <strong>{plain(p.net, true)}</strong>
                </td>
                <td className="rp-bar-col">
                  <span className={`rp-bar ${tone(p.net)}`} style={{ inlineSize: `${Math.max(2, (Math.abs(p.net) / most) * 100)}%` }} />
                </td>
                <td className="end num">{plain(p.average, true)}</td>
                <td className="end num">{plain(p.best, true)}</td>
                <td className="end num">{plain(p.worst, true)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {s.games.length > 1 && (
        <section className="keep">
          <h2>
            {t("cumulative")}
            {unit && <small>{t("unitNote", { unit })}</small>}
          </h2>
          <LineChart title={t("cumulative")} series={series} xLabels={s.games.map((g) => `#${num(g.number)}`)} format={(v) => plain(v, true)} height={250} dots={s.games.length < 12} />
        </section>
      )}

      <section className="keep">
        <h2>{t("records")}</h2>
        <div className="rp-grid">
          {records.map((x) => (
            <div key={x.label} className="rp-tile">
              <span>{x.label}</span>
              <strong>{x.name}</strong>
              <b className={`num ${x.tone}`}>{x.value}</b>
              {x.note && <span>{x.note}</span>}
            </div>
          ))}
        </div>
      </section>

      <section className="keep">
        <h2>
          {t("lastGames", { count: num(s.lastGames.length) })}
          {unit && <small>{t("unitNote", { unit })}</small>}
        </h2>
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>{t("date")}</th>
              <th className="end">{t("pot")}</th>
              <th>{t("topWinner")}</th>
              <th />
              <th>{t("topLoser")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {s.lastGames.map((g) => (
              <tr key={g.gameId}>
                <td className="rp-rank">{num(g.number)}</td>
                <td>{formatDate(g.closedAt, locale)}</td>
                <td className="end num">{plain(g.pot)}</td>
                <td>{g.topWinner?.name}</td>
                <td className="end num win">{g.topWinner && plain(g.topWinner.net, true)}</td>
                <td>{g.topLoser?.name}</td>
                <td className="end num loss">{g.topLoser && plain(g.topLoser.net, true)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {hands.total > 0 && (
        <section className="keep">
          <h2>{th("title")}</h2>
          <table>
            <thead>
              <tr>
                <th>{t("player")}</th>
                {(["royal_flush", "straight_flush", "four_of_a_kind", "total"] as const).map((h) => (
                  <th key={h} className="end">
                    {th(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {hands.players.map((p) => (
                <tr key={p.playerId}>
                  <td>
                    <span className="rp-who">
                      {chip(p.playerId, p.name, 22)}
                      {p.name}
                    </span>
                  </td>
                  {(["royal_flush", "straight_flush", "four_of_a_kind"] as const).map((h) => (
                    <td key={h} className="end num">
                      {p.counts[h] ? num(p.counts[h]) : "—"}
                    </td>
                  ))}
                  <td className="end num">
                    <strong>{num(p.total)}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {earned.length > 0 && (
        <section>
          <h2>{tb("title")}</h2>
          <div className="rp-grid">
            {earned.map((b) => (
              <div className="rp-badge" key={`${b.kind}-${b.playerId}`}>
                {chip(b.playerId, b.name, 30)}
                <span>
                  <strong>{b.name}</strong> {tb(b.kind)}
                  <small>
                    {b.kind === "bigWin"
                      ? tb("bigWinBody", { amount: money(b.value, true), number: num(b.gameNumber!) })
                      : b.kind === "comeback"
                        ? tb("comebackBody", { amount: money(b.value) })
                        : tb(`${b.kind}Body`, { count: num(b.value) })}
                  </small>
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
      <p className="rp-made">{tr("made", { date: formatDate(new Date(), locale, true) })}</p>
    </article>
  );
}
