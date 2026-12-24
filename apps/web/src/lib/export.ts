import "server-only";
import { HANDS, type HomeBestHandRow, bestHandTotals } from "@poker/db";
import type { ResultRow } from "@poker/domain";
import { fractionDigits, homeStats } from "@poker/domain";
import ExcelJS from "exceljs";
import { getTranslations } from "next-intl/server";
import { dir } from "@/i18n/routing";
import { type HomeMoney, formatAmount, formatDate, formatNumber } from "./format";
import { appendCharts } from "./export-charts";

/** Spreadsheet cells that start with these are treated as formulas by Excel (CSV injection). */
const safeText = (s: string) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);

// The table's own palette: felt green, brass, and the site's win and loss colours.
const INK = "FF10201A";
const GRAY = "FF52625A";
const FELT = "FF0C4A38";
const FELT_MUTED = "FFB3CFC3";
const BRASS = "FFE3B04B";
const CARD = "FFEEF4F1";
const LINE = "FFDFE6E1";
const ZEBRA = "FFF5F8F6";
const WHITE = "FFFFFFFF";
const WIN = "FF0B6B34";
const LOSS = "FFB3261E";
const MEDALS = [BRASS, "FFCBD2CE", "FFD9A066"];

/** On every Windows and Office for Mac, with Persian and Arabic letters; nothing to install. */
const FONT = "Segoe UI";

type Align = "start" | "center" | "end";
interface CellStyle {
  value?: string | number | Date | null;
  size?: number;
  bold?: boolean;
  color?: string;
  fill?: string;
  numFmt?: string;
  align?: Align;
  wrap?: boolean;
  border?: Partial<ExcelJS.Borders>;
}

const line = (argb = LINE, style: ExcelJS.BorderStyle = "thin") => ({ style, color: { argb } });

/** What an open debt needs on its line in the workbook. */
export interface ExportDebt {
  from: string;
  to: string;
  amount: number;
  gameNumber: number | null;
  payTo?: string;
}

/** Current streak of a player: +N wins in a row, -N losses in a row, 0 otherwise. */
function currentStreak(points: { total: number }[]): number {
  const nets = points.map((p, i) => p.total - (i ? points[i - 1]!.total : 0));
  const last = nets[nets.length - 1];
  if (!last) return 0;
  let streak = 0;
  for (let i = nets.length - 1; i >= 0; i--) {
    if (nets[i]! === 0 || Math.sign(nets[i]!) !== Math.sign(last)) break;
    streak++;
  }
  return Math.sign(last) * streak;
}

/**
 * The home as a workbook: a designed statistics sheet to open on, the open debts, the full game
 * history (which Import reads back) and the best hands. Every sheet opens with the same felt band
 * and is set up to print on A4.
 */
export async function buildWorkbook(
  home: HomeMoney & { name: string; locale: string },
  results: ResultRow[],
  opts: { gamesCount?: number; bestHands?: HomeBestHandRow[]; debts?: ExportDebt[] } = {},
) {
  // Everything people typed themselves goes through safeText once, here; the rest is our own text.
  const rows = results.map((r) => ({ ...r, name: safeText(r.name) }));
  const hands = (opts.bestHands ?? []).map((h) => ({ ...h, name: safeText(h.name) }));
  const debts = opts.debts?.map((d) => ({ ...d, from: safeText(d.from), to: safeText(d.to), payTo: d.payTo && safeText(d.payTo) }));
  const locale = home.locale;
  const t = await getTranslations({ locale, namespace: "stats" });
  const th = await getTranslations({ locale, namespace: "history" });
  const tg = await getTranslations({ locale, namespace: "game" });
  const tbh = await getTranslations({ locale, namespace: "besthand" });
  const thm = await getTranslations({ locale, namespace: "homes" });
  const tq = await getTranslations({ locale, namespace: "hq" });
  const tr = await getTranslations({ locale, namespace: "report" });
  const s = homeStats(rows, { gamesCount: opts.gamesCount });
  const rtl = dir(locale) === "rtl";
  const v = (n: number) => n / home.unitDivisor;
  const num = (n: number) => formatNumber(n, locale);
  const money = (n: number, signed = false) => formatAmount(n, home, locale, signed);
  const unit = home.unitSuffix || home.currency || "";

  // Number formats. Cells hold real numbers; the format shows them in the language's own digits.
  const digits = num(1) === "۱" ? "[$-3000429]" : num(1) === "١" ? "[$-2000401]" : "";
  const word = (x: string) => `"${x.replace(/"/g, "").trim()}"`;
  // As many decimals as an amount can have in this home's unit, so Excel shows what the site shows.
  const amount = `#,##0${home.unitDivisor > 1 ? `.${"#".repeat(fractionDigits(home.unitDivisor))}` : ""}`;
  const whole = `${digits}0`;
  const plain = `${digits}${amount}`;
  // Direction marks keep the sign on the left of the number and the unit after it, as on the site.
  const ltr = rtl ? '"\u200e"' : "";
  const signed = `${digits}${ltr}\\+${amount};${digits}${ltr}\\-${amount};${digits}0`;
  const percent = `${digits}0%`;
  const signedPercent = `${digits}\\+0%;${digits}\\-0%;${digits}0%`;
  // The digits tag has to stay first in every part, or it is shown as text.
  const withUnit = (f: string) => (unit ? f.split(";").map((part) => `${digits}${rtl ? '"\u200f"' : ""}${part.slice(digits.length)} ${word(unit)}`).join(";") : f);
  const streakFmt = `${digits}${word(t("streakWin"))} 0;${digits}${word(t("streakLoss"))} 0;"-"`;
  /**
   * A game's day. Persian: the Solar Hijri date in digits ("۱۴۰۵/۱۰/۰۲"), which sorts as text and which
   * Import reads; Excel itself has no such calendar everywhere.
   */
  const day = (d: Date) =>
    locale === "fa" ? new Intl.DateTimeFormat("fa-u-ca-persian", { year: "numeric", month: "2-digit", day: "2-digit" }).format(d) : formatDate(d, locale);
  const tone = (n: number) => (n > 0 ? WIN : n < 0 ? LOSS : GRAY);

  const side = (a: Align) => (a === "center" ? "center" : (a === "start") === rtl ? "right" : "left");
  /** Right-to-left text that opens with a number needs a mark, or some programs lay it out backwards. */
  const lead = (x: string, f?: string) => (rtl && f !== "@" && /^[+-]?[\d۰-۹٠-٩][^/]*$/.test(x) ? `\u200f${x}` : x);
  /** Style a cell or a merged block; the value goes to its first cell. */
  const put = (ws: ExcelJS.Worksheet, row: number, col: number, c: CellStyle, toCol = col) => {
    for (let i = col; i <= toCol; i++) {
      const cell = ws.getCell(row, i);
      if (i === col && c.value !== undefined) cell.value = c.value instanceof Date || typeof c.value !== "string" ? c.value : lead(c.value, c.numFmt);
      cell.font = { name: FONT, size: c.size ?? 10, bold: c.bold, color: { argb: c.color ?? INK } };
      cell.alignment = { horizontal: side(c.align ?? "start"), vertical: "middle", wrapText: c.wrap, readingOrder: rtl ? "rtl" : "ltr" };
      if (c.fill) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: c.fill } };
      if (c.numFmt) cell.numFmt = c.numFmt;
      if (c.border) cell.border = c.border;
    }
    if (toCol > col) ws.mergeCells(row, col, row, toCol);
  };

  const wb = new ExcelJS.Workbook();
  wb.creator = "Poker Home";
  wb.created = new Date();

  /** A sheet with the felt band on top: the home's name, and what the sheet is. */
  const addSheet = (name: string, widths: number[], o: { landscape?: boolean; tab?: string; note?: string; frozen?: number }) => {
    const options: Partial<ExcelJS.AddWorksheetOptions> = {
      views: [{ rightToLeft: rtl, showGridLines: false, ...(o.frozen ? { state: "frozen" as const, ySplit: o.frozen } : {}) }],
      properties: { tabColor: { argb: o.tab ?? FELT }, defaultRowHeight: 18 } as ExcelJS.WorksheetProperties,
      pageSetup: {
        orientation: o.landscape ? "landscape" : "portrait",
        paperSize: 9,
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        horizontalCentered: true,
        margins: { left: 0.4, right: 0.4, top: 0.4, bottom: 0.6, header: 0.2, footer: 0.3 },
      },
      headerFooter: { oddFooter: "&L&8Poker Home&R&8&P / &N" },
    };
    const safe = name.replace(/[[\]*?/\\:]/g, " ").slice(0, 31);
    let ws: ExcelJS.Worksheet;
    try {
      ws = wb.addWorksheet(safe, options);
    } catch {
      // Excel keeps some names for itself ("History" in English).
      ws = wb.addWorksheet(`${safe.slice(0, 27)} log`, options);
    }
    // A slim margin on both sides, so the band and tables do not stick to the window's edge.
    [2, ...widths, 2].forEach((w, i) => (ws.getColumn(i + 1).width = w));
    const last = widths.length + 2;
    put(ws, 1, 1, { fill: FELT });
    put(ws, 2, 1, { fill: FELT });
    put(ws, 1, 2, { value: safeText(home.name), size: 22, bold: true, color: WHITE, fill: FELT }, last);
    put(ws, 2, 2, { value: o.note ? `${name}  |  ${o.note}` : name, size: 11, color: FELT_MUTED, fill: FELT, border: { bottom: line(BRASS, "thick") } }, last);
    ws.getCell(2, 1).border = { bottom: line(BRASS, "thick") };
    ws.getRow(1).height = 42;
    ws.getRow(2).height = 26;
    ws.getRow(3).height = 12;
    return ws;
  };

  const heading = (ws: ExcelJS.Worksheet, row: number, col: number, text: string, toCol: number, note = "") => {
    put(ws, row, col, { value: note ? `${text}  (${note})` : text, size: 14, bold: true, color: FELT }, toCol);
    ws.getRow(row).height = 28;
  };
  const headRow = (ws: ExcelJS.Worksheet, row: number, cells: { text: string; col: number; to?: number; align?: Align }[]) => {
    for (const c of cells) put(ws, row, c.col, { value: c.text, bold: true, color: WHITE, fill: FELT, align: c.align ?? "center", wrap: true }, c.to);
    ws.getRow(row).height = 30;
  };
  const under = { bottom: line() };
  const unitNote = unit ? t("unitNote", { unit }) : "";

  // ---- Statistics ----
  const range = s.games.length ? `${formatDate(s.games[0]!.closedAt, locale)} - ${formatDate(s.games.at(-1)!.closedAt, locale)}` : "";
  //             B  C   D  E  F   G   H   I   J   K   L   M   N   O   P
  const widths = [7, 20, 9, 9, 10, 17, 17, 17, 11, 15, 15, 15, 15, 13, 17];
  const st = addSheet(t("title"), widths, { landscape: true, note: range, tab: BRASS });
  const statsName = st.name;
  const LAST = 16;

  if (s.games.length === 0) {
    put(st, 5, 2, { value: t("empty"), color: GRAY }, LAST);
  } else {
    const nights = new Set(s.games.map((g) => day(g.closedAt))).size;
    const top = s.leaderboard[0]!;
    const big = s.records.biggestWin;
    const cards: { label: string; value: string | number; numFmt?: string; note: string }[] = [
      { label: t("games"), value: s.totals.games, numFmt: whole, note: `${t("gameNights")}: ${num(nights)}` },
      { label: t("players"), value: s.totals.players, numFmt: whole, note: `${t("avgPlayersGame")}: ${num(Math.round((rows.length / s.totals.games) * 10) / 10)}` },
      { label: t("moneyPlayed"), value: v(s.totals.moneyIn), numFmt: withUnit(plain), note: `${t("averagePot")}: ${money(s.totals.averagePot)}` },
      { label: t("topPlayer"), value: top.name, note: money(top.net, true) },
      { label: t("biggestWin"), value: big ? v(big.value) : 0, numFmt: withUnit(signed), note: big ? `${big.name}, ${t("gameNumber", { number: num(big.gameNumber!) })}` : "" },
    ];
    cards.forEach((c, i) => {
      const from = 2 + i * 3;
      const gap = { right: line(WHITE, "thick"), left: line(WHITE, "thick") };
      put(st, 4, from, { value: c.label, color: GRAY, fill: CARD, align: "center", border: { ...gap, top: line(FELT, "medium") } }, from + 2);
      put(st, 5, from, { value: c.value, size: 18, bold: true, color: i === 4 ? WIN : FELT, fill: CARD, numFmt: c.numFmt, align: "center", border: gap }, from + 2);
      put(st, 6, from, { value: c.note, size: 9, color: GRAY, fill: CARD, align: "center", border: gap }, from + 2);
    });
    st.getRow(4).height = 24;
    st.getRow(5).height = 34;
    st.getRow(6).height = 22;

    // Leaderboard. Its header stays below row 10, where Import stops looking for a history table.
    heading(st, 9, 2, t("leaderboard"), LAST, unitNote);
    st.getRow(10).height = 4;
    const HEAD = 11;
    const heads = ["rank", "player", "played", "wins", "winRate", "net", "netBar", "totalInCol", "roi", "avgProfit", "avgBuyIn", "best", "worst", "streak", "lastPlayed"] as const;
    headRow(st, HEAD, heads.map((h, i) => ({ text: h === "netBar" ? "" : t(h), col: 2 + i, align: h === "player" ? "start" : "center" })));

    const byPlayer = new Map(s.cumulative.map((c) => [c.playerId, c.points]));
    const most = Math.max(1, ...s.leaderboard.map((p) => Math.abs(p.net)));
    s.leaderboard.forEach((p, i) => {
      const r = HEAD + 1 + i;
      const points = byPlayer.get(p.playerId) ?? [];
      const streak = currentStreak(points);
      const last = points.at(-1);
      const base = { align: "center" as const, fill: i % 2 ? ZEBRA : WHITE, border: under };
      const cells: CellStyle[] = [
        { ...base, value: i + 1, numFmt: whole, bold: true, fill: MEDALS[i] ?? base.fill, color: i < 3 ? INK : GRAY },
        { ...base, value: p.name, bold: true, size: 11, align: "start" },
        { ...base, value: p.games, numFmt: whole },
        { ...base, value: p.wins, numFmt: whole },
        { ...base, value: p.winRate, numFmt: percent },
        { ...base, value: v(p.net), numFmt: signed, bold: true, size: 11, color: tone(p.net) },
        // A bar drawn with blocks: reads the same in Excel, LibreOffice and Google Sheets.
        { ...base, value: "█".repeat(Math.max(1, Math.round((Math.abs(p.net) / most) * 12))), size: 8, align: "start", color: p.net < 0 ? "FFD8636C" : "FF1B7A4B" },
        { ...base, value: v(p.totalIn), numFmt: plain },
        { ...base, value: p.totalIn ? p.net / p.totalIn : 0, numFmt: signedPercent, color: tone(p.net) },
        { ...base, value: v(p.average), numFmt: signed },
        { ...base, value: p.games ? v(Math.round(p.totalIn / p.games)) : 0, numFmt: plain },
        { ...base, value: v(p.best), numFmt: signed, color: tone(p.best) },
        { ...base, value: v(p.worst), numFmt: signed, color: tone(p.worst) },
        { ...base, value: streak, numFmt: streakFmt, color: tone(streak) },
        { ...base, value: last ? day(last.closedAt) : "", color: GRAY },
      ];
      cells.forEach((c, j) => put(st, r, 2 + j, c));
      st.getRow(r).height = 24;
    });

    // Charts (drawn into the space below; injected once the file is written).
    const lastBoardRow = HEAD + s.leaderboard.length;
    const CHART_R = lastBoardRow + 2;
    const chartRows = 15;
    for (let r = CHART_R; r < CHART_R + chartRows; r++) st.getRow(r).height = 18;

    // Last games on the first half, records on the second.
    const LOW = CHART_R + chartRows + 1;
    st.getRow(LOW - 1).addPageBreak(); // on paper the tables below start their own page
    heading(st, LOW, 2, t("lastGames", { count: num(s.lastGames.length) }), 8, unitNote);
    headRow(st, LOW + 1, [
      { text: "#", col: 2 },
      { text: t("date"), col: 3 },
      { text: t("playersInGame"), col: 4 },
      { text: t("pot"), col: 5, to: 6 },
      { text: t("winner"), col: 7 },
      { text: t("won"), col: 8 },
    ]);
    s.lastGames.forEach((g, i) => {
      const r = LOW + 2 + i;
      const base = { align: "center" as const, fill: i % 2 ? ZEBRA : WHITE, border: under };
      put(st, r, 2, { ...base, value: g.number, numFmt: whole, bold: true, color: GRAY });
      put(st, r, 3, { ...base, value: day(g.closedAt) });
      put(st, r, 4, { ...base, value: g.players, numFmt: whole });
      put(st, r, 5, { ...base, value: v(g.pot), numFmt: plain }, 6);
      put(st, r, 7, { ...base, value: g.topWinner?.name ?? "", bold: true });
      put(st, r, 8, { ...base, value: g.topWinner ? v(g.topWinner.net) : null, numFmt: signed, bold: true, color: WIN });
      st.getRow(r).height = 22;
    });

    const regulars = s.leaderboard.filter((p) => p.games >= 5);
    const roi = (p: (typeof regulars)[number]) => (p.totalIn ? p.net / p.totalIn : 0);
    const bestRate = [...regulars].sort((a, b) => b.winRate - a.winRate)[0];
    const bestRoi = [...regulars].sort((a, b) => roi(b) - roi(a))[0];
    const pct = (n: number, sign = false) =>
      new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0, signDisplay: sign ? "exceptZero" : "auto" }).format(n);
    const bigPot = s.games.reduce((a, b) => (b.pot > a.pot ? b : a));
    const rec = s.records;
    const inGame = (n?: number) => (n === undefined ? "" : t("gameNumber", { number: num(n) }));
    const records: [string, string | undefined, string][] = [
      [t("mostGamesPlayed"), rec.mostGames?.name, rec.mostGames ? t("gamesPlayed", { count: num(rec.mostGames.value) }) : ""],
      [t("bestWinRate"), bestRate?.name, bestRate ? pct(bestRate.winRate) : ""],
      [t("bestRoi"), bestRoi?.name, bestRoi ? pct(roi(bestRoi), true) : ""],
      [t("bestAverage"), rec.bestAverage?.name, rec.bestAverage ? money(rec.bestAverage.value, true) : ""],
      [t("longestWinStreak"), rec.longestWinStreak?.name, rec.longestWinStreak ? t("streakValue", { count: num(rec.longestWinStreak.value) }) : ""],
      [t("longestLossStreak"), rec.longestLossStreak?.name, rec.longestLossStreak ? t("streakValue", { count: num(rec.longestLossStreak.value) }) : ""],
      [t("biggestPotGame"), inGame(bigPot.number), money(bigPot.pot)],
      [t("biggestSingleLoss"), rec.biggestLoss?.name, rec.biggestLoss ? money(rec.biggestLoss.value, true) : ""],
    ];
    heading(st, LOW, 10, t("records"), LAST);
    records
      .filter(([, who]) => who)
      .forEach(([label, who, value], i) => {
        const base = { fill: i % 2 ? ZEBRA : WHITE, border: under };
        const r = LOW + 1 + i;
        put(st, r, 10, { ...base, value: label, color: GRAY }, 12);
        put(st, r, 13, { ...base, value: who, bold: true });
        put(st, r, 14, { ...base, value, bold: true, color: FELT }, LAST);
        st.getRow(r).height = i ? 22 : 30; // the first one shares its row with the other table's header
      });
  }

  // ---- Open debts: what is really still to be paid ----
  if (debts) {
    const ds = addSheet(thm("ledger"), [24, 24, 22, 14, 34, 14], { note: formatDate(new Date(), locale) });
    if (debts.length === 0) {
      put(ds, 5, 2, { value: tq("settledUp"), size: 14, bold: true, color: WIN }, 7);
      ds.getRow(5).height = 32;
    } else {
      headRow(ds, 4, [
        { text: thm("debtsPayer"), col: 2, align: "start" },
        { text: thm("debtsPayee"), col: 3, align: "start" },
        { text: thm("debtsAmount"), col: 4 },
        { text: thm("debtsFromGame"), col: 5 },
        { text: thm("debtsPayTo"), col: 6 },
        { text: tr("paid"), col: 7 },
      ]);
      const net = new Map<string, number>();
      debts.forEach((d, i) => {
        const r = 5 + i;
        const base = { align: "center" as const, fill: i % 2 ? ZEBRA : WHITE, border: under };
        put(ds, r, 2, { ...base, value: d.from, bold: true, size: 11, align: "start" });
        put(ds, r, 3, { ...base, value: d.to, bold: true, size: 11, align: "start" });
        put(ds, r, 4, { ...base, value: v(d.amount), numFmt: withUnit(plain), bold: true, size: 11 });
        put(ds, r, 5, { ...base, value: d.gameNumber, numFmt: whole, color: GRAY });
        put(ds, r, 6, { ...base, value: d.payTo ?? "", numFmt: "@", color: GRAY, wrap: true });
        put(ds, r, 7, { ...base, value: "☐", size: 14, color: GRAY });
        ds.getRow(r).height = 26;
        net.set(d.to, (net.get(d.to) ?? 0) + d.amount);
        net.set(d.from, (net.get(d.from) ?? 0) - d.amount);
      });
      const totalRow = 5 + debts.length;
      const base = { fill: CARD, bold: true, border: { top: line(FELT, "medium") } };
      put(ds, totalRow, 2, { ...base, value: thm("debtsTotal") }, 3);
      put(ds, totalRow, 4, { ...base, value: v(debts.reduce((a, d) => a + d.amount, 0)), numFmt: withUnit(plain), size: 12, color: FELT, align: "center" });
      put(ds, totalRow, 5, base, 7);
      ds.getRow(totalRow).height = 28;

      heading(ds, totalRow + 2, 2, tq("balances"), 4);
      put(ds, totalRow + 3, 2, { value: tq("balancesHint"), size: 9, color: GRAY }, 7);
      [...net]
        .sort((a, b) => b[1] - a[1])
        .forEach(([name, n], i) => {
          const r = totalRow + 4 + i;
          put(ds, r, 2, { value: name, bold: true, border: under }, 3);
          put(ds, r, 4, { value: v(n), numFmt: withUnit(signed), bold: true, color: tone(n), align: "center", border: under });
          ds.getRow(r).height = 22;
        });
    }
    ds.pageSetup.printTitlesRow = "4:4";
  }

  // ---- History: one row per player per game, newest first. Import reads this sheet back. ----
  const HIST = 4;
  const hist = addSheet(th("title"), [18, 9, 22, 18, 18, 18], { note: unitNote, frozen: HIST });
  headRow(hist, HIST, [th("date"), "#", tg("player"), tg("in"), tg("cashOut"), tg("net")].map((text, i) => ({ text, col: 2 + i, align: i === 2 ? "start" : "center" })));
  let shade = false;
  let game: number | null = null;
  [...rows].reverse().forEach((r, i) => {
    // Games alternate in shade, so the eye sees where one night ends and the next starts.
    if (r.number !== game) {
      shade = !shade;
      game = r.number;
    }
    const n = r.cashOut - r.totalIn;
    const base = { align: "center" as const, fill: shade ? WHITE : CARD, border: under };
    const cells: CellStyle[] = [
      // A real date outside Persian, so Excel can sort and filter it by month.
      locale === "fa"
        ? { ...base, value: day(r.closedAt) }
        : { ...base, value: new Date(Date.UTC(r.closedAt.getFullYear(), r.closedAt.getMonth(), r.closedAt.getDate())), numFmt: "yyyy-mm-dd" },
      { ...base, value: r.number, numFmt: whole, color: GRAY },
      { ...base, value: r.name, bold: true, align: "start" },
      { ...base, value: v(r.totalIn), numFmt: plain },
      { ...base, value: v(r.cashOut), numFmt: plain },
      { ...base, value: v(n), numFmt: signed, bold: true, color: tone(n) },
    ];
    cells.forEach((c, j) => put(hist, HIST + 1 + i, 2 + j, c));
  });
  hist.autoFilter = { from: { row: HIST, column: 2 }, to: { row: HIST + Math.max(1, rows.length), column: 7 } };
  hist.pageSetup.printTitlesRow = `${HIST}:${HIST}`;

  // ---- Best hands ----
  const bh = addSheet(tbh("title"), [22, 18, 18, 18, 12], {});
  if (hands.length === 0) {
    put(bh, 5, 2, { value: tbh("empty"), color: GRAY }, 6);
  } else {
    heading(bh, 4, 2, tbh("totalsTitle"), 6);
    headRow(bh, 5, [{ text: tg("player"), col: 2, align: "start" }, ...HANDS.map((h, i) => ({ text: tbh(h), col: 3 + i })), { text: tbh("total"), col: 6 }]);
    const totals = bestHandTotals(hands);
    totals.players.forEach((p, i) => {
      const base = { align: "center" as const, fill: i % 2 ? ZEBRA : WHITE, border: under };
      put(bh, 6 + i, 2, { ...base, value: p.name, bold: true, size: 11, align: "start" });
      HANDS.forEach((h, j) => put(bh, 6 + i, 3 + j, { ...base, value: p.counts[h] ?? 0, numFmt: `${whole};;"-"` }));
      put(bh, 6 + i, 6, { ...base, value: p.total, numFmt: whole, bold: true, color: FELT });
      bh.getRow(6 + i).height = 24;
    });
    const R = 6 + totals.players.length + 1;
    heading(bh, R, 2, tbh("recordsTitle"), 6);
    headRow(bh, R + 1, [
      { text: tg("player"), col: 2, align: "start" },
      { text: tbh("hand"), col: 3 },
      { text: th("date"), col: 4 },
      { text: tbh("game"), col: 5 },
      { text: tbh("times"), col: 6 },
    ]);
    hands.forEach((h, i) => {
      const base = { align: "center" as const, fill: i % 2 ? ZEBRA : WHITE, border: under };
      const r = R + 2 + i;
      put(bh, r, 2, { ...base, value: h.name, bold: true, align: "start" });
      put(bh, r, 3, { ...base, value: tbh(h.hand) });
      put(bh, r, 4, { ...base, value: day(h.at) });
      put(bh, r, 5, { ...base, value: h.number || tbh("openGame"), numFmt: whole, color: GRAY });
      put(bh, r, 6, { ...base, value: h.times, numFmt: whole });
      bh.getRow(r).height = 22;
    });
  }

  const file = Buffer.from(await wb.xlsx.writeBuffer());
  if (s.games.length === 0) return file;

  // ---- Charts (injected into the package; ExcelJS cannot author them) ----
  const HEAD = 11;
  const lastBoardRow = HEAD + s.leaderboard.length;
  const at = (col: string, row: number) => `'${statsName}'!$${col}$${row}`;
  const span = (col: string) => `${at(col, HEAD + 1)}:$${col}$${lastBoardRow}`;
  const net = { name: t("net"), nameRef: at("G", HEAD), valueRef: span("G"), values: s.leaderboard.map((p) => v(p.net)), color: "1B7A4B", negativeColor: "D8636C" };
  const common = { categoryRef: span("C"), categories: s.leaderboard.map((p) => p.name), numFmt: plain };
  // Column widths are in characters: about 7 pixels each plus 5, and 9525 EMU to a pixel.
  const emu = (from: number, to: number) => widths.slice(from - 2, to - 1).reduce((a, w) => a + w * 7 + 5, 0) * 9525;
  const height = 15 * 18 * 12700; // the 15 rows of 18 points kept free above
  return appendCharts(file, statsName, locale, [
    { spec: { ...common, title: t("netChart"), series: [net], gapWidth: 55 }, anchor: { col: 1, row: lastBoardRow + 1, width: emu(2, 8), height } },
    {
      spec: {
        ...common,
        title: t("inVsNet"),
        series: [{ name: t("totalInCol"), nameRef: at("I", HEAD), valueRef: span("I"), values: s.leaderboard.map((p) => v(p.totalIn)), color: "E3B04B" }, net],
        gapWidth: 70,
        legend: true,
      },
      anchor: { col: 9, row: lastBoardRow + 1, width: emu(10, 16), height },
    },
  ]);
}

export async function buildCsv(home: HomeMoney & { locale: string }, rows: ResultRow[]) {
  const th = await getTranslations({ locale: home.locale, namespace: "history" });
  const tg = await getTranslations({ locale: home.locale, namespace: "game" });
  const cell = (x: string | number) => {
    const s = typeof x === "number" ? String(x) : safeText(x);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const v = (n: number) => n / home.unitDivisor;
  const lines = [[th("date"), "#", tg("player"), tg("in"), tg("cashOut"), tg("net")].map(cell).join(",")];
  for (const r of rows) {
    lines.push(
      [r.closedAt.toISOString().slice(0, 10), r.number, r.name, v(r.totalIn), v(r.cashOut), v(r.cashOut - r.totalIn)].map(cell).join(","),
    );
  }
  // BOM so Excel opens UTF-8 (Persian, Arabic, Cyrillic) correctly.
  return `﻿${lines.join("\r\n")}\r\n`;
}
