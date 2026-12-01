import { assert, test } from "vitest";
import * as game from "./game";
import * as okey from "./okey";
import { meldOrder } from "./melds";
import { AMERICANO, ONE_O_ONE } from "./rulesets";
import { MOMENTS, worstCase } from "./worst";

const me = 2;
const started = (rules) =>
  okey.startGame(
    {
      ...game.initialState,
      players: game.initialState.players.map((p) =>
        p.id <= 4
          ? { ...p, user: { id: `u${p.id}`, name: `P${p.id}` }, userKey: p.id }
          : p,
      ),
    },
    undefined,
    rules,
  );
const ok = (s) => s && typeof s !== "string";

for (const rules of [AMERICANO, ONE_O_ONE]) {
  for (const moment of MOMENTS) {
    test(`the worst table, ${rules.name} ${moment}: a table the game can reach`, () => {
      const base = started(rules);
      const s = worstCase(base, me, moment);
      // every tile once
      const ids = [
        s.okeyTile,
        ...s.drawPile,
        ...s.melds.flatMap((m) => m.tiles),
        ...s.players.flatMap((p) => [...p.hand, ...p.discardPile]),
      ]
        .filter(Boolean)
        .map((t) => t.id);
      assert.equal(ids.length, game.tileSet().length);
      assert.equal(new Set(ids).size, ids.length);
      assert.isAtLeast(s.drawPile.length, 10);
      for (const m of s.melds)
        assert.isOk(meldOrder(m.tiles, m.type, s.okeyTile));
      // the same every time
      assert.deepEqual(worstCase(base, me, moment), s);
      // Call! on the latest discard
      assert.notOk(okey.cantCatch(s, me));
      if (moment === "turn") {
        assert.equal(s.currentPlayer, me);
        const top = game.previous(s.players, me).discardPile.at(-1);
        const slot = okey.freeSlot(game.seat(s, me).hand, 15);
        assert.isOk(ok(okey.drawTile(s, me, top, slot)), "Take");
      }
      if (rules.outOfTurnTakes && moment !== "turn") {
        assert.lengthOf(okey.claimants(s), 2);
      }
      if (moment === "drew") assert.equal(s.justOpened, me);
    });
  }
}

test("the worst Americano table: a run of 13 among melds of every length", () => {
  const s = worstCase(started(AMERICANO), me);
  const lengths = s.melds.map((m) => m.tiles.length);
  assert.include(lengths, 13);
  assert.isAtLeast(new Set(lengths).size, 6);
});

test("the worst table: bots and empty seats made players, so nothing plays on", () => {
  const base = started(AMERICANO);
  base.players = base.players.map((p) =>
    p.id === 3 ? { ...p, user: { id: "b", name: "🤖 Bot", bot: true } } : p,
  );
  const s = worstCase(base, me);
  assert.isTrue(s.players.every((p) => (p.user || p.away) && !p.user?.bot));
  // the discard's thrower away, waiting for a bot or a player
  assert.isOk(game.seat(s, s.offer.from).away);
  assert.isNull(game.seat(s, 3).userKey);
  // from a room between games, two seated: a game of four
  const lobby = {
    ...game.initialState,
    players: game.initialState.players.map((p) =>
      p.id <= 2 ? { ...p, user: { id: `u${p.id}`, name: `P${p.id}` } } : p,
    ),
  };
  const fresh = worstCase(lobby, me);
  assert.equal(fresh.gameState, "play");
  assert.lengthOf(fresh.players, 4);
  assert.equal(game.seat(fresh, 1).user.id, "u1");
});

test("the worst table: the most on the table while waiting, the most on your rack on your turn", () => {
  const waiting = worstCase(started(AMERICANO), me);
  const tiles = waiting.melds.reduce((a, m) => a + m.tiles.length, 0);
  assert.isAtLeast(tiles, 65);
  const turn = worstCase(started(AMERICANO), me, "turn");
  assert.equal(game.seat(turn, me).hand.filter(Boolean).length, 20);
});

test("the typical table: your turn in round 3, a few short melds, no claims", () => {
  const s = worstCase(started(AMERICANO), me, "typical");
  const ids = [
    s.okeyTile,
    ...s.drawPile,
    ...s.melds.flatMap((m) => m.tiles),
    ...s.players.flatMap((p) => [...p.hand, ...p.discardPile]),
  ]
    .filter(Boolean)
    .map((t) => t.id);
  assert.equal(new Set(ids).size, game.tileSet().length);
  for (const m of s.melds) assert.isOk(meldOrder(m.tiles, m.type, s.okeyTile));
  assert.equal(s.round, 3);
  assert.equal(s.currentPlayer, me);
  assert.isFalse(s.drawn);
  assert.lengthOf(s.melds, 4);
  assert.equal(game.seat(s, me).hand.filter(Boolean).length, 14);
  assert.isNull(s.offer);
  assert.equal(s.message, "");
  assert.isTrue(s.players.every((p) => p.user));
});
