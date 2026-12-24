import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import QRCode from "qrcode";
import { chipIndex } from "./chip-color";

/**
 * The result card: a PNG for Telegram and Instagram stories, drawn as SVG and rendered with resvg
 * (HarfBuzz shaping and bidi, so Persian and Arabic join and read right to left).
 *
 * Fonts ship with the app (assets/fonts, SIL OFL): Lalezar for Persian and Arabic titles, Vazirmatn
 * for Persian, Arabic and Latin text, Noto Sans for Cyrillic and accented Latin. Player avatars and
 * the crown are Noto Emoji drawings (assets/avatars.json, Apache 2.0): the renderer has no emoji font.
 *
 * Design: the end of the night on the felt. The winner's own chip lies under the lamp wearing the
 * crown, second and third beside it, everyone else in a short list, the pot and the proof below.
 */

export type CardFormat = "post" | "story";

export interface CardRow {
  id: string;
  name: string;
  avatar?: string | null;
  /** The place, in the card's digits. */
  rank: string;
  /** Signed, without the unit. */
  amount: string;
  sign: -1 | 0 | 1;
}

export interface CardInput {
  rtl: boolean;
  homeName: string;
  title: string; // "Game #12"
  date: string;
  potLabel: string;
  pot: string;
  /** Best result first. */
  rows: CardRow[];
  /** The winner's amount with its unit. */
  winnerAmount: string;
  playersLabel: string;
  players: string;
  winnerLabel: string;
  moreLabel: (n: number) => string;
  verifyLabel: string;
  verifyUrl: string;
  /** The start of the game's fingerprint. */
  hashShort: string;
  brand: string;
}

interface Layout {
  h: number;
  /** Baselines of the home's name and the game line. */
  head: [number, number, number];
  /** The winner's chip: centre and radius; then the baselines of the name and the amount. */
  champ: { y: number; r: number; name: number; nameSize: number; amount: number; amountSize: number };
  /** Second and third: distance from the middle, centre, radius. */
  side: { dx: number; y: number; r: number };
  /** The rest: top of the list, its bottom, and the tallest a row may be. */
  list: { top: number; bottom: number; row: number; min: number };
  foot: { y: number; qr: number };
}

const W = 1080;
const PAD = 84;
const LAYOUT: Record<CardFormat, Layout> = {
  // Instagram covers the top and bottom of a story with its own controls: nothing sits there.
  story: {
    h: 1920,
    head: [216, 282, 88],
    champ: { y: 640, r: 188, name: 990, nameSize: 128, amount: 1092, amountSize: 76 },
    side: { dx: 352, y: 720, r: 100 },
    list: { top: 1148, bottom: 1600, row: 112, min: 56 },
    foot: { y: 1626, qr: 176 },
  },
  post: {
    h: 1350,
    head: [112, 166, 66],
    champ: { y: 392, r: 130, name: 652, nameSize: 92, amount: 726, amountSize: 56 },
    side: { dx: 326, y: 440, r: 78 },
    list: { top: 764, bottom: 1116, row: 84, min: 50 },
    foot: { y: 1130, qr: 144 },
  },
};

/** The app's own files: `next start` and the tests run in apps/web; a monorepo-root cwd also works. */
function assetDir(): string {
  const dir = [join(process.cwd(), "assets"), join(process.cwd(), "apps/web/assets")].find((d) => existsSync(join(d, "fonts")));
  if (!dir) throw new Error("card assets not found (assets/fonts)");
  return dir;
}

let fontFiles: string[] | null = null;
function fonts(): string[] {
  fontFiles ??= ["Vazirmatn-Regular.ttf", "Vazirmatn-Bold.ttf", "NotoSans-Regular.ttf", "NotoSans-Bold.ttf", "Lalezar-Regular.ttf"].map((f) =>
    join(assetDir(), "fonts", f),
  );
  return fontFiles;
}

let art: Record<string, string> | null = null;
const drawing = (emoji: string): string | undefined => (art ??= JSON.parse(readFileSync(join(assetDir(), "avatars.json"), "utf8")) as Record<string, string>)[emoji];

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);

const graphemes = (s: string) => [...new Intl.Segmenter().segment(s)].map((x) => x.segment);

/** Cut long names by grapheme so a combining mark or emoji is never split. */
function clip(s: string, max: number): string {
  const parts = graphemes(s);
  return parts.length <= max ? s : `${parts.slice(0, max - 1).join("")}…`;
}

/** The largest size up to `size` at which a line should fit `width` (`em`: average glyph width). */
const fit = (s: string, size: number, width: number, em = 0.56) => Math.min(size, Math.floor(width / (Math.max(1, graphemes(s).length) * em)));

function qrPath(text: string, x: number, y: number, size: number): string {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const quiet = 2;
  const cell = size / (n + quiet * 2);
  let d = "";
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.modules.get(r, c)) {
        d += `M${(x + (c + quiet) * cell).toFixed(2)} ${(y + (r + quiet) * cell).toFixed(2)}h${cell.toFixed(2)}v${cell.toFixed(2)}h${(-cell).toFixed(2)}z`;
      }
    }
  }
  return `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="16" fill="#fff"/><path d="${d}" fill="#0b2a20"/>`;
}

// The palette of the app's felt pages (globals.css, table.css).
const TEXT = "#f0f7f3";
const MUTED = "#b3cfc3";
const LINE = "rgba(255,255,255,0.16)";
const BRASS = "#e3b04b";
const INK = "#2b1c02";
const WIN = "#8be8b8";
const LOSS = "#ffb1b8";
const CHIPS = ["#b3262e", "#2456b5", "#2b3135", "#6a3f9c", "#b4581a", "#17705f"];

/** A poker chip: six edge spots, a dashed inlay ring, and a face (drawn on top by the caller). */
function chip(cx: number, cy: number, r: number, color: string, spot = "#fff"): string {
  const p = (deg: number, rr: number) => {
    const a = (deg * Math.PI) / 180;
    return `${(cx + rr * Math.sin(a)).toFixed(1)} ${(cy - rr * Math.cos(a)).toFixed(1)}`;
  };
  let spots = "";
  for (let k = 0; k < 6; k++) {
    const a = k * 60 - 12;
    spots += `M${p(a, r)}A${r} ${r} 0 0 1 ${p(a + 24, r)}L${p(a + 24, r * 0.8)}A${r * 0.8} ${r * 0.8} 0 0 0 ${p(a, r * 0.8)}Z`;
  }
  const dash = (2 * Math.PI * r * 0.68) / 48;
  return (
    `<ellipse cx="${cx}" cy="${cy + r * 0.14}" rx="${r * 1.06}" ry="${r * 1.02}" fill="url(#shade)"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}"/><path d="${spots}" fill="${spot}"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#sheen)"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${r * 0.68}" fill="none" stroke="${spot}" stroke-opacity="0.65" stroke-width="${(r * 0.022).toFixed(1)}" stroke-dasharray="${dash.toFixed(2)}"/>`
  );
}

/** Confetti over the winners, clear of the header. The game's own hash scatters it, so a card never changes. */
function confetti(seed: string, bottom: number, headerBottom: number): string {
  let n = 7;
  for (const ch of seed) n = (n * 31 + ch.charCodeAt(0)) % 2147483647;
  const rnd = () => (n = (n * 48271) % 2147483647) / 2147483647;
  let out = "";
  for (let i = 0; i < 70; i++) {
    const x = Math.round(rnd() * W);
    const y = Math.round(rnd() * bottom);
    const w = 8 + rnd() * 10;
    const turn = Math.round(rnd() * 180);
    const color = [BRASS, "#fff", "#e0525c", BRASS][i % 4];
    const fade = (0.85 - (y / bottom) * 0.6).toFixed(2);
    if (y < headerBottom && Math.abs(x - W / 2) < 400) continue;
    out += `<rect x="${x}" y="${y}" width="${w.toFixed(1)}" height="${(w * 0.45).toFixed(1)}" rx="1.5" fill="${color}" fill-opacity="${fade}" transform="rotate(${turn} ${x} ${y})"/>`;
  }
  return out;
}

export function cardSvg(input: CardInput, format: CardFormat = "post"): string {
  const L = LAYOUT[format];
  const { h } = L;
  const mid = W / 2;
  const { rtl } = input;
  // Glyphs missing from the first family fall back to the next (Cyrillic in a Persian home).
  const body = rtl ? "Vazirmatn, Noto Sans" : "Noto Sans, Vazirmatn";
  const display = rtl ? "Lalezar, Noto Sans" : body;
  const start = rtl ? W - PAD : PAD;
  const end = rtl ? PAD : W - PAD;
  const toEnd = rtl ? -1 : 1;
  type Anchor = "start" | "middle" | "end";
  // Anchors in the reading direction, as SVG's absolute ones (every run is laid out left to right).
  const at = (a: Anchor): Anchor => (a === "middle" || !rtl ? a : a === "start" ? "end" : "start");
  const text = (x: number, y: number, size: number, s: string, o: { anchor: Anchor; fill?: string; weight?: number; title?: boolean }) =>
    // The renderer lays every line out as left-to-right text and ignores `direction`; wrapping the
    // line in a right-to-left embedding (U+202B…U+202C) puts the unit after the number, as it reads.
    `<text x="${x}" y="${y}" font-family="${o.title ? display : body}" font-size="${size}" font-weight="${o.weight ?? (o.title && !rtl ? 700 : 400)}" fill="${o.fill ?? TEXT}" text-anchor="${at(o.anchor)}" direction="${rtl ? "rtl" : "ltr"}">${rtl ? `\u202b${esc(s)}\u202c` : esc(s)}</text>`;

  /** A player's chip with their avatar or first letters. */
  const face = (r: CardRow, cx: number, cy: number, radius: number, gold = false) => {
    const pic = r.avatar ? drawing(r.avatar) : undefined;
    const size = radius * 0.94;
    return (
      chip(cx, cy, radius, gold ? BRASS : CHIPS[chipIndex(r.id)]!) +
      (pic
        ? `<svg x="${cx - size / 2}" y="${cy - size / 2}" width="${size}" height="${size}" viewBox="0 0 128 128">${pic}</svg>`
        : text(cx, cy + radius * 0.2, radius * 0.56, graphemes(r.name.trim()).slice(0, 2).join("") || "?", { anchor: "middle", weight: 700, fill: gold ? INK : "#fff" }))
    );
  };

  const winners = input.rows.filter((r) => r.sign > 0).slice(0, 3);
  const [first, ...next] = winners;
  // With one runner-up the winner makes room, so the pair stands in the middle together.
  const shift = next.length === 1 ? 110 : 0;
  const lead = mid + toEnd * shift;

  const out: string[] = [];
  const { champ, side, list, foot } = L;
  out.push(
    `<defs>` +
      `<radialGradient id="felt" gradientUnits="userSpaceOnUse" cx="${mid}" cy="${champ.y}" r="${h * 0.72}"><stop offset="0" stop-color="#1c7d5e"/><stop offset="0.38" stop-color="#0f5540"/><stop offset="1" stop-color="#062a20"/></radialGradient>` +
      `<radialGradient id="lamp" gradientUnits="userSpaceOnUse" cx="${lead}" cy="${champ.y}" r="${champ.r * 2.5}"><stop offset="0" stop-color="#ffe9b8" stop-opacity="0.42"/><stop offset="0.5" stop-color="#ffe9b8" stop-opacity="0.12"/><stop offset="1" stop-color="#ffe9b8" stop-opacity="0"/></radialGradient>` +
      `<radialGradient id="shade"><stop offset="0.8" stop-color="#021510" stop-opacity="0.55"/><stop offset="1" stop-color="#021510" stop-opacity="0"/></radialGradient>` +
      `<linearGradient id="sheen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.22"/><stop offset="0.5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.18"/></linearGradient>` +
      `</defs>`,
    `<rect width="${W}" height="${h}" fill="url(#felt)"/>`,
    // The betting line printed on a table, running behind the winners.
    `<ellipse cx="${mid}" cy="${champ.y}" rx="${W * 0.62}" ry="${champ.r * 2.02}" fill="none" stroke="${LINE}" stroke-width="3"/>`,
    `<ellipse cx="${mid}" cy="${champ.y}" rx="${W * 0.62 - 16}" ry="${champ.r * 2.02 - 16}" fill="none" stroke="${LINE}" stroke-width="1.5"/>`,
    `<rect width="${W}" height="${h}" fill="url(#lamp)"/>`,
  );

  // ---- header
  const [y1, y2, headSize] = L.head;
  const home = clip(input.homeName, 26);
  out.push(text(mid, y1, fit(home, headSize, W - 2 * PAD, 0.5), home, { anchor: "middle", title: true }));
  out.push(text(mid, y2, format === "story" ? 38 : 32, [input.title, input.date, `${input.playersLabel}: ${input.players}`].join(rtl ? "، " : ", "), { anchor: "middle", fill: MUTED }));

  if (format === "story") out.push(text(mid, 118, 30, input.brand, { anchor: "middle", weight: 700, fill: BRASS }));

  // ---- the podium: winners only; a night where nobody won is just the list
  let listTop = list.top;
  if (first) {
    out.push(confetti(input.hashShort, champ.y + champ.r, y2 + 24));
    next.forEach((r, i) => {
      // Second place on the side read first.
      const cx = mid - toEnd * (i === 0 ? side.dx : -side.dx);
      const name = clip(r.name, 12);
      out.push(face(r, cx, side.y, side.r));
      const by = side.y + side.r;
      out.push(`<circle cx="${cx}" cy="${by}" r="${side.r * 0.27}" fill="#fff"/>`);
      out.push(text(cx, by + side.r * 0.13, side.r * 0.36, r.rank, { anchor: "middle", weight: 700, fill: "#0b3b2d" }));
      out.push(text(cx, by + side.r * 0.74, fit(name, side.r * 0.44, side.r * 2.7), name, { anchor: "middle", weight: 700 }));
      out.push(text(cx, by + side.r * 1.22, fit(r.amount, side.r * 0.38, side.r * 2.6), r.amount, { anchor: "middle", weight: 700, fill: WIN }));
    });
    out.push(face(first, lead, champ.y, champ.r, true));
    const crown = champ.r * 0.95;
    out.push(`<svg x="${lead - crown / 2}" y="${champ.y - champ.r - crown * 0.72}" width="${crown}" height="${crown}" viewBox="0 0 128 128">${drawing("👑") ?? ""}</svg>`);
    const tag = champ.r * 0.24;
    const tagW = graphemes(input.winnerLabel).length * tag * 0.56 + tag * 2;
    out.push(`<rect x="${lead - tagW / 2}" y="${champ.y + champ.r - tag * 0.95}" width="${tagW}" height="${tag * 1.9}" rx="${tag * 0.95}" fill="#fff"/>`);
    out.push(text(lead, champ.y + champ.r + tag * 0.36, tag, input.winnerLabel, { anchor: "middle", weight: 700, fill: "#0b3b2d" }));
    const name = clip(first.name, 18);
    out.push(text(lead, champ.name, fit(name, champ.nameSize, next.length ? 600 : W - 2 * PAD, 0.5), name, { anchor: "middle", title: true }));
    out.push(text(lead, champ.amount, fit(input.winnerAmount, champ.amountSize, W - 2 * PAD - 2 * shift), input.winnerAmount, { anchor: "middle", weight: 700, fill: BRASS }));
  } else {
    listTop = y2 + 90;
  }

  // ---- everyone else
  const rest = input.rows.slice(winners.length);
  const room = list.bottom - listTop;
  const max = Math.floor(room / list.min);
  const shown = rest.length > max ? rest.slice(0, max - 1) : rest;
  const lines = shown.length + (rest.length > shown.length ? 1 : 0);
  const rowH = Math.min(list.row, lines ? room / lines : 0);
  // A short list hangs in the middle of its space instead of leaving a hole above the footer.
  const y0 = listTop + (room - rowH * lines) / 2;
  const size = Math.round(rowH * 0.44);
  shown.forEach((r, i) => {
    const cy = y0 + rowH * (i + 0.5);
    if (i > 0) out.push(`<line x1="${PAD}" x2="${W - PAD}" y1="${cy - rowH / 2}" y2="${cy - rowH / 2}" stroke="${LINE}" stroke-width="1.5"/>`);
    out.push(text(start + toEnd * 18, cy + size * 0.33, size * 0.8, r.rank, { anchor: "middle", weight: 700, fill: MUTED }));
    out.push(face(r, start + toEnd * (62 + rowH * 0.36), cy, rowH * 0.36));
    out.push(text(start + toEnd * (86 + rowH * 0.72), cy + size * 0.35, size, clip(r.name, 20), { anchor: "start", weight: 700 }));
    out.push(text(end, cy + size * 0.35, size, r.amount, { anchor: "end", weight: 700, fill: r.sign > 0 ? WIN : r.sign < 0 ? LOSS : MUTED }));
  });
  if (rest.length > shown.length) {
    out.push(text(start + toEnd * (86 + rowH * 0.72), y0 + rowH * (shown.length + 0.5) + size * 0.35, size * 0.86, input.moreLabel(rest.length - shown.length), { anchor: "start", fill: MUTED }));
  }

  // ---- the pot, and the code that proves the numbers
  const { y, qr } = foot;
  const panel = qr + 32;
  out.push(`<rect x="${PAD - 24}" y="${y}" width="${W - 2 * PAD + 48}" height="${panel}" rx="32" fill="#021a13" fill-opacity="0.45" stroke="${LINE}" stroke-width="1.5"/>`);
  out.push(qrPath(input.verifyUrl, rtl ? PAD - 8 : W - PAD - qr + 8, y + 16, qr));
  const fx = start - toEnd * -8;
  out.push(text(fx, y + panel * 0.28, qr * 0.17, input.potLabel, { anchor: "start", fill: MUTED }));
  out.push(text(fx, y + panel * 0.58, fit(input.pot, qr * 0.34, W - 2 * PAD - qr - 60), input.pot, { anchor: "start", weight: 700 }));
  out.push(text(fx, y + panel * 0.84, qr * 0.145, input.verifyLabel, { anchor: "start", fill: MUTED }));

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}">${out.join("")}</svg>`;
}

export function renderCard(input: CardInput, format: CardFormat = "post"): Buffer {
  const r = new Resvg(cardSvg(input, format), {
    font: { fontFiles: fonts(), loadSystemFonts: false, defaultFontFamily: "Vazirmatn" },
  });
  return r.render().asPng();
}
