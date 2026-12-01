import * as game from "./game";
import { claimDiscard, freeSlot, isElden, offerId, startGame } from "./okey";
import { isOkey } from "./melds";
import { setupOf } from "./rulesets";

// Dev only (window.okey.worst, OkeyContext.jsx): the most crowded table a
// game can really come to, the same every time (seeded), to check a layout
// against. Built for the room's game and rules (a room between games
// starts one), everyone at it a player: a bot made one and an empty seat
// filled, none of them on a page, so nothing plays on. At one of three
// moments, as no one moment shows everything:
// - waiting: someone else's turn, drawn; the discard before is on offer,
//   you and another claim it (Cancel, and the claims in the round's box),
//   and you can call it; you've opened and laid all but three tiles, so
//   the table holds the most
// - turn: your turn, nothing drawn: Take, the draw (D) and Call!; not
//   opened, every take taken, so your rack holds the most
// - drew: your turn, drawn, opened just now (drew, just opened); the others
//   after you claim the discard
// And one ordinary moment, beside them:
// - typical: a hand in its third round, your turn, nothing drawn; two have
//   opened with a few short melds, you and one other not yet; a few tiles
//   on each pile, no claims, no message
// Around the worst: melds of every length (a run of 13, which can't wrap), sets of
// three and four, one player not opened (the round's example stays), one
// dropped out (away), every earlier round scored, your takes, the longest
// message.
export const MOMENTS = ["waiting", "turn", "drew"];

// the melds laid while tiles last, mixed lengths
const PLAN = [
  ["seri", 13],
  ["kut", 4],
  ["seri", 8],
  ["seri", 3],
  ["seri", 10],
  ["kut", 3],
  ["seri", 5],
  ["seri", 4],
  ["kut", 4],
  ["seri", 6],
  ["seri", 3],
  ["kut", 3],
  ["seri", 7],
  ["seri", 11],
  ["seri", 9],
  ["seri", 12],
];

// long names, as some have: a seat's own, so they never repeat
const NAMES = [
  "Abdurrahman Şükrüoğlu",
  "Ayşegül Karaağaçlı",
  "Muhammed Mustafa",
  "Gülşen Çağlayangil",
  "Şerafettin Öztürk",
  "Hatice Kübra Ünlü",
  "İsmail Hakkı Ilıcak",
];

// typical: what two openings lay
const TYPICAL = [
  ["seri", 4],
  ["kut", 3],
  ["seri", 5],
  ["kut", 4],
];

// a seeded random (mulberry32)
function seeded(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function worstCase(state, me, moment = "waiting", seed = 1) {
  const random = seeded(seed);
  const player = (p) =>
    p.user && !p.user.bot
      ? p
      : {
          ...p,
          user: { id: `worst-${p.id}`, name: NAMES[(p.id - 1) % NAMES.length] },
          userKey: null,
          away: undefined,
          awayName: undefined,
        };
  if (state.gameState !== "play") {
    const rules = setupOf(state);
    const seats = game.allSeats(state.players, game.seatsOf({ rules }));
    state = startGame(
      { ...state, players: seats.map(player) },
      undefined,
      rules,
    );
    // why not (its message)
    if (state.gameState !== "play") return state;
  }
  state = { ...state, players: state.players.map(player) };
  const { rules, players } = state;
  const n = players.length;
  // `k` seats on from you
  const at = (k) =>
    players[(players.findIndex((p) => p.id === me) + k + n * 2) % n].id;
  const mine = moment !== "waiting";
  const typical = moment === "typical";
  // waiting: two seats on, so the discard before theirs isn't yours
  const current = mine ? me : at(2);
  // whose discard is to take or on offer: the one before whoever's turn it
  // is; everyone else claims it
  const from = game.previous(players, current).id;
  const claimers = players
    .map((p) => p.id)
    .filter((id) => id !== current && id !== from);
  const unopened = at(1);

  // the round whose opening shows the most tiles, the ones before it scored
  const tilesOf = (r) => (r.melds ?? []).reduce((a, [, size]) => a + size, 0);
  const round = typical
    ? Math.min(3, rules.rounds.length)
    : rules.rounds.reduce(
        (best, r, i) => (tilesOf(r) > tilesOf(rules.rounds[best]) ? i : best),
        0,
      ) + 1;
  const { opening, melds: asks } = rules.rounds[round - 1];
  const elden = isElden({ rules, round });
  // a round opened with points shows your count till you open
  const iOpened = moment === "drew" || (moment === "waiting" && !opening);
  // every take on your turn; one short of them otherwise, to claim another
  const takes =
    !rules.outOfTurnTakes || typical
      ? 0
      : moment === "turn"
        ? rules.maxTakes
        : Math.min(2, rules.maxTakes - 1);

  const pool = game.tileSet(game.setsOf(state));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const okeyTile = {
    ...pool.splice(
      pool.findIndex((t) => t.rank !== "👌"),
      1,
    )[0],
    hidden: false,
  };
  const plain = (t) => t.rank !== "👌" && !isOkey(t, okeyTile);
  const take = (t) => pool.splice(pool.indexOf(t), 1)[0];
  const run = (size) => {
    for (const color of new Set(pool.map((t) => t.color))) {
      for (let r = 1; r + size - 1 <= 13; r++) {
        const tiles = [];
        for (let k = r; k < r + size; k++) {
          const t = pool.find(
            (x) => plain(x) && x.color === color && x.rank === k,
          );
          if (!t) break;
          tiles.push(t);
        }
        if (tiles.length === size) return tiles.map(take);
      }
    }
  };
  const set = (size) => {
    for (let rank = 13; rank >= 1; rank--) {
      const by = new Map();
      for (const t of pool) {
        if (plain(t) && t.rank === rank && !by.has(t.color)) by.set(t.color, t);
      }
      if (by.size >= size) return [...by.values()].slice(0, size).map(take);
    }
  };
  const meld = ([type, size], owner) => {
    const tiles = type === "seri" ? run(size) : set(size);
    return (
      tiles && {
        type,
        owner,
        tiles: tiles.map((t) => ({ ...t, source: "table", hidden: false })),
      }
    );
  };

  // yours first: what the round opens with (points: two runs over them)
  const melds = [];
  if (iOpened && !elden) {
    const yours = asks ?? [
      ["seri", 13],
      ["seri", 5],
    ];
    for (const ask of yours) melds.push(meld(ask, me));
  }
  const laid = melds.reduce((a, m) => a + m.tiles.length, 0);
  const sizes = {};
  for (const p of players) {
    sizes[p.id] =
      p.id !== me
        ? p.id === unopened
          ? rules.handSize
          : typical
            ? 8
            : 1
        : moment === "waiting" && iOpened
          ? 3
          : rules.handSize + 2 * takes + (moment === "drew" ? 1 : 0) - laid;
  }
  // what stays off the table: hands, a tile on each pile and the one under
  // the discard on offer, ten in the draw pile
  const keep = Object.values(sizes).reduce((a, b) => a + b, 0) + n + 1 + 10;
  // who lays the rest: those who've opened, you too while waiting
  const others = players
    .map((p) => p.id)
    .filter(
      (id) =>
        id !== unopened && (id !== me || (moment === "waiting" && iOpened)),
    );
  if (!elden) {
    let k = 0;
    for (const plan of typical ? TYPICAL : PLAN) {
      if (pool.length - plan[1] < keep) break;
      const m = meld(plan, others[k % others.length]);
      if (m) {
        melds.push(m);
        k++;
      }
    }
  }
  const table = melds.filter(Boolean);
  for (let i = table.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [table[i], table[j]] = [table[j], table[i]];
  }

  // the piles: a tile each, a plain one, two on the discard on offer's;
  // typical, three each
  const piles = {};
  for (const p of players) {
    const top = take(pool.find(plain));
    const under =
      typical || p.id === from ? pool.splice(0, typical ? 2 : 1) : [];
    piles[p.id] = [...under, top].map((t) => game.onPile(t, p.id));
  }
  // your hand in groups of four, a gap after each
  const hands = {};
  for (const p of players) {
    const slots = 2 * game.rowOf(state, p.id);
    const hand = Array(slots).fill(null);
    const step = p.id === me ? 5 : 1;
    for (let i = 0, put = 0; put < sizes[p.id] && i < slots; i++) {
      if (step > 1 && i % step === step - 1) continue;
      hand[i] = { ...pool.shift(), source: `hand-${p.id}`, hidden: false };
      put++;
    }
    hands[p.id] = hand;
  }

  const name = (id) => game.seat(state, id)?.user?.name ?? "Player";
  const caller = at(-1);
  const discards = typical ? 3 * n : n + 1;
  let s = {
    ...state,
    gameState: "play",
    round,
    okeyTile,
    ...game.turnStart(current),
    drawn: moment === "waiting" || moment === "drew",
    justOpened: moment === "drew" ? me : null,
    lastDiscard: piles[from].at(-1).id,
    finishTile: null,
    melds: table,
    opened: Object.fromEntries(
      players
        .filter((p) => p.id !== unopened && (p.id !== me || iOpened))
        .map((p) => [p.id, true]),
    ),
    openedWithPairs: {},
    highestOpening: 0,
    offer: null,
    takes: takes ? { [me]: takes } : {},
    penalties: {},
    discards,
    // the longest a message gets
    message: typical
      ? ""
      : `${name(caller)} called wrongly: no calls until everyone has thrown`,
    scores: Object.fromEntries(
      players.map((p) => [
        p.id,
        Array.from({ length: round - 1 }, () =>
          Math.round(random() * 500 - 150),
        ),
      ]),
    ),
    drawPile: pool.map((t) => ({ ...t, source: "draw-pile", hidden: true })),
    players: players.map((p) => ({
      ...p,
      hand: hands[p.id],
      discardPile: piles[p.id],
      inbox: [],
      claim: null,
      caught: [],
      calls:
        p.id === caller && !typical
          ? { wrong: 3, tile: null, lock: discards + n }
          : null,
    })),
  };
  delete s.showAll;
  // the discard on offer once drawn, claimed (takes out of turn)
  if ((moment === "waiting" || moment === "drew") && rules.outOfTurnTakes) {
    s.offer = { id: offerId(s), from, tileId: s.lastDiscard };
    for (const p of claimers) {
      const hand = game.seat(s, p).hand;
      const claimed = claimDiscard(s, p, freeSlot(hand, game.lineOf(s, p)));
      if (claimed && typeof claimed !== "string") s = claimed;
    }
  }
  // the one whose discard it is dropped out (a made-up player, never a
  // person here): their seat waits, away, with a bot to put in it (and Sit
  // for whoever watches)
  const gone = game.seat(s, from);
  if (!typical && gone.user.id.startsWith("worst-")) {
    s.players = s.players.map((p) =>
      p.id === from
        ? { ...p, away: p.user.id, awayName: p.user.name, user: null }
        : p,
    );
  }
  return s;
}
