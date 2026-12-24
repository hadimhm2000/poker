import { describe, expect, it } from "vitest";
import { type CardInput, cardSvg, renderCard } from "./card-image";

const input: CardInput = {
  rtl: true,
  brand: "Poker Home",
  homeName: "جمعه‌شب",
  title: "بازی ۱۲",
  date: "۸ مهر ۱۴۰۵",
  potLabel: "جمع پات",
  pot: "۳٬۲۰۰k",
  winnerAmount: "+۱۰k",
  playersLabel: "بازیکنان",
  players: "۱۲",
  winnerLabel: "برنده شب",
  rows: Array.from({ length: 12 }, (_, i) => ({
    id: `p${i}`,
    name: i === 0 ? "<b>H</b> & co" : `بازیکن ${i}`,
    avatar: i === 1 ? "🦊" : null,
    rank: String(i + 1),
    amount: i < 5 ? "+۱۰" : "−۱۰",
    sign: i < 5 ? (1 as const) : (-1 as const),
  })),
  moreLabel: (n) => `و ${n} نفر دیگر`,
  verifyLabel: "برای تأیید اصالت اسکن کنید",
  verifyUrl: `https://poker.test/fa/verify/${"a".repeat(64)}`,
  hashShort: "aaaaaaaaaaaaaaaa",
};

/** The drawing without its invisible direction marks. */
const svgOf = (i: CardInput, f: "post" | "story") => cardSvg(i, f).replace(/[\u202b\u202c]/g, "");
const size = (png: Buffer) => [png.readUInt32BE(16), png.readUInt32BE(20)];

describe("result card", () => {
  it("renders a post and a story PNG", () => {
    const post = renderCard(input, "post");
    expect(post.subarray(1, 4).toString()).toBe("PNG");
    expect(size(post)).toEqual([1080, 1350]);
    expect(size(renderCard({ ...input, rtl: false }, "story"))).toEqual([1080, 1920]);
  });

  it("escapes names and folds long lists into 'and N more'", () => {
    const svg = svgOf(input, "post");
    expect(svg).not.toContain("<b>");
    expect(svg).toContain("&lt;b&gt;H&lt;/b&gt; &amp; co");
    // Three on the podium, six in the list, "and 3 more": every one of the 12 is accounted for.
    expect(svg).toContain("بازیکن 8<");
    expect(svg).not.toContain("بازیکن 9<");
    expect(svg).toContain("و 3 نفر دیگر");
    expect(svg).toContain('direction="rtl"');
  });

  it("puts only winners on the podium, and lists everyone when nobody won", () => {
    const flat = { ...input, rows: input.rows.slice(0, 3).map((r) => ({ ...r, amount: "0", sign: 0 as const })) };
    expect(svgOf(flat, "story")).not.toContain("برنده شب");
    expect(svgOf(flat, "story")).toContain("بازیکن 2<");
    const one = { ...input, rows: [input.rows[0]!, ...input.rows.slice(5, 7)] };
    expect(svgOf(one, "story")).toContain("برنده شب");
    expect(size(renderCard(one, "story"))).toEqual([1080, 1920]);
  });
});
