import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asUser } from "../src/client";
import { addPlayer, addToGame, closeGame, createGame, createHome, gameSummaries, setCashOut, updateMoneySettings } from "../src/repo";
import { type TestDb, freshDb } from "./helpers";

let t: TestDb;
let u: string;

beforeAll(async () => {
  t = await freshDb();
  u = await t.newUser("pro");
});
afterAll(() => t.close());

describe("money units", () => {
  it("stores every unit word the app offers (the column used to take 8 characters)", async () => {
    const home = await asUser(t.db, u, (tx) => createHome(tx, u, { name: "Unit", unitSuffix: "میلیون تومان", unitDivisor: 1_000_000 }));
    expect(home.unitSuffix).toBe("میلیون تومان");
    await asUser(t.db, u, (tx) => updateMoneySettings(tx, home.id, { currency: null, unitSuffix: "هزار تومان", unitDivisor: 1000 }));
    await asUser(t.db, u, (tx) => updateMoneySettings(tx, home.id, { currency: null, unitSuffix: "USD", unitDivisor: 100 }));
  });
});

describe("game summaries", () => {
  it("gives each game its pot, players and biggest winner, newest first", async () => {
    const { homeId, a, b, first, second } = await asUser(t.db, u, async (tx) => {
      const homeId = (await createHome(tx, u, { name: "Nights" })).id;
      const a = (await addPlayer(tx, homeId, "A")).id;
      const b = (await addPlayer(tx, homeId, "B")).id;
      const g = await createGame(tx, u, homeId, 100);
      await addToGame(tx, u, g.id, a);
      await addToGame(tx, u, g.id, b, 300);
      await setCashOut(tx, u, g.id, a, 350);
      await setCashOut(tx, u, g.id, b, 50);
      const [row] = await tx.execute<{ version: number }>(`SELECT version FROM games WHERE id = '${g.id}'`);
      await closeGame(tx, u, { gameId: g.id, closeKey: randomUUID(), expectedVersion: row!.version });
      return { homeId, a, b, first: g.id, second: "" };
    }).then(async (r) => ({ ...r, second: (await asUser(t.db, u, (tx) => createGame(tx, u, r.homeId, 100))).id }));

    const rows = await asUser(t.db, u, (tx) => gameSummaries(tx, homeId));
    expect(rows.map((r) => r.id)).toEqual([second, first]);
    expect(rows[0]).toMatchObject({ status: "live", pot: 0, players: [], top: null });
    expect(rows[1]).toMatchObject({ status: "closed", number: 1, pot: 400, players: [b, a], top: { playerId: a, net: 250 } });
    expect(rows[1]!.at).toBeInstanceOf(Date);
  });

  it("shows nothing of a home to someone outside it", async () => {
    const homeId = (await asUser(t.db, u, (tx) => createHome(tx, u, { name: "Private" }))).id;
    await asUser(t.db, u, (tx) => createGame(tx, u, homeId, 100));
    const other = await t.newUser("pro");
    expect(await asUser(t.db, other, (tx) => gameSummaries(tx, homeId))).toEqual([]);
  });
});
