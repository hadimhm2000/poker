"use server";

import { eq, homePlan, importGame, resultRows, schema } from "@poker/db";
import { z } from "zod";
import type { ParsedGame } from "@/lib/import-parse";
import { readUpload } from "@/lib/import-read";
import { withUser } from "@/lib/session";

export type PreviewState =
  | { stage: "idle" }
  | { stage: "error"; code: "noColumns" | "tooBig" | "PRO" | "FORBIDDEN" | "ERROR" }
  | { stage: "preview"; games: ParsedGame[]; columns: string[]; sheet?: string }
  | { stage: "done"; count: number };

const MAX_BYTES = 2 * 1024 * 1024;

async function checkAccess(homeId: string) {
  return withUser(async (tx, user) => {
    const [home] = await tx.select().from(schema.homes).where(eq(schema.homes.id, homeId));
    if (!home || home.ownerId !== user.id || home.readOnly) return { ok: false as const, code: "FORBIDDEN" as const };
    if ((await homePlan(tx, homeId)) !== "pro") return { ok: false as const, code: "PRO" as const };
    const rows = await resultRows(tx, homeId);
    const byGame = new Map<string, { closedAt: Date; results: { name: string; net: number }[] }>();
    for (const r of rows) {
      const g = byGame.get(r.gameId) ?? { closedAt: r.closedAt, results: [] };
      g.results.push({ name: r.name, net: r.cashOut - r.totalIn });
      byGame.set(r.gameId, g);
    }
    // A game closed after midnight carries one day in the CSV (UTC) and the next in the workbook
    // (the day the site shows), so our own files are recognised by either.
    const existing = [...byGame.values()].flatMap(({ closedAt: d, results }) => {
      const shown = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
      return [...new Set([d, shown].map((x) => x.toISOString().slice(0, 10)))].map((date) => ({ date, results }));
    });
    return { ok: true as const, home, existing };
  });
}

export async function previewImportAction(_prev: PreviewState, form: FormData): Promise<PreviewState> {
  const homeId = z.string().uuid().parse(form.get("homeId"));
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { stage: "error", code: "noColumns" };
  if (file.size > MAX_BYTES) return { stage: "error", code: "tooBig" };
  const access = await checkAccess(homeId);
  if (!access.ok) return { stage: "error", code: access.code };
  // Amounts in the file may be in another unit than the home (e.g. 200 meaning 200 thousand
  // toman while the home stores rial): the multiplier converts file amounts to stored units.
  const multiplier = z.coerce.number().int().min(1).max(1_000_000_000).catch(1).parse(form.get("multiplier") || 1);
  try {
    const r = await readUpload(file, access.home.unitDivisor * multiplier, access.existing);
    if (r.error) return { stage: "error", code: r.error };
    return { stage: "preview", games: r.games, columns: Object.values(r.columns), sheet: r.sheet };
  } catch {
    return { stage: "error", code: "noColumns" };
  }
}

const gamesInput = z
  .array(
    z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      rows: z.array(z.object({ name: z.string().trim().min(1).max(40), totalIn: z.number().int().nonnegative(), cashOut: z.number().int().nonnegative() })).min(2).max(40),
    }),
  )
  .min(1)
  .max(2000);

export async function confirmImportAction(_prev: PreviewState, form: FormData): Promise<PreviewState> {
  const homeId = z.string().uuid().parse(form.get("homeId"));
  const parsed = gamesInput.safeParse(JSON.parse(String(form.get("games") ?? "[]")));
  if (!parsed.success) return { stage: "error", code: "ERROR" };
  const access = await checkAccess(homeId);
  if (!access.ok) return { stage: "error", code: access.code };
  try {
    // All or nothing: one transaction, each game through the normal close path.
    const count = await withUser(async (tx, user) => {
      for (const g of parsed.data) {
        await importGame(tx, user.id, { homeId, playedAt: `${g.date}T20:00:00Z`, rows: g.rows });
      }
      return parsed.data.length;
    });
    return { stage: "done", count };
  } catch {
    return { stage: "error", code: "ERROR" };
  }
}
