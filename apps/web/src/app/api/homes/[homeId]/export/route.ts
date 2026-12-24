import { asUser, eq, homeBestHands, homePlan, ledger, schema } from "@poker/db";
import { type NextRequest, NextResponse } from "next/server";
import { locales } from "@/i18n/routing";
import { currentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { buildCsv, buildWorkbook } from "@/lib/export";
import { loadHomeResults } from "@/lib/home";
import { openPayment } from "@/lib/payment";

export async function GET(request: NextRequest, { params }: { params: Promise<{ homeId: string }> }) {
  const { homeId } = await params;
  const user = await currentUser();
  if (!user || user.needsTwoFactor) return new NextResponse("Unauthorized", { status: 401 });
  const format = request.nextUrl.searchParams.get("format") === "csv" ? "csv" : "xlsx";

  const data = await asUser(getDb(), user.id, async (tx) => {
    const loaded = await loadHomeResults(tx, homeId);
    return (
      loaded && {
        ...loaded,
        plan: await homePlan(tx, homeId),
        bestHands: await homeBestHands(tx, homeId),
        debts: await ledger(tx, homeId),
        players: await tx.select().from(schema.players).where(eq(schema.players.homeId, homeId)),
      }
    );
  });
  if (!data) return new NextResponse("Not found", { status: 404 });
  if (data.plan !== "pro") return new NextResponse("Exports are a Pro feature", { status: 402 });

  // The language the person is using (sent by the page), not the home's default: the file
  // reads the same as the screen. Unknown values fall back to the person's own setting.
  const locale = locales.find((l) => l === request.nextUrl.searchParams.get("locale")) ?? user.locale;
  const home = { ...data.home, locale };

  const safeName = data.home.name.replace(/[^\p{L}\p{N} _-]/gu, "").trim().slice(0, 40) || "poker-home";
  const headers = {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  };
  if (format === "csv") {
    return new NextResponse(await buildCsv(home, data.rows), {
      headers: {
        ...headers,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="poker-home.csv"; filename*=UTF-8''${encodeURIComponent(safeName)}.csv`,
      },
    });
  }
  const player = new Map(data.players.map((p) => [p.id, p]));
  const debts = data.debts.map((d) => ({
    from: player.get(d.from)?.displayName ?? "?",
    to: player.get(d.to)?.displayName ?? "?",
    amount: d.amount,
    gameNumber: d.gameNumber,
    // The same payment details the debts page shows members of this home.
    payTo: openPayment(player.get(d.to)?.paymentInfoEnc ?? null) || undefined,
  }));
  const body = await buildWorkbook(home, data.rows, { gamesCount: data.gamesCount, bestHands: data.bestHands, debts });
  return new NextResponse(new Uint8Array(body), {
    headers: {
      ...headers,
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="poker-home.xlsx"; filename*=UTF-8''${encodeURIComponent(safeName)}.xlsx`,
    },
  });
}
