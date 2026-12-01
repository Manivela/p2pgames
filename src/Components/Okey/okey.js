import { cloneDeep, max, omit, shuffle, sortBy, sum } from "lodash";
import * as game from "./game";
import {
  colorOf,
  isOkey,
  meldOrder,
  okeyStandsFor,
  rankOf,
  splitMelds,
} from "./melds";
import { AMERICANO } from "./rulesets";

// The one module the table, the bots and scripts play by: these are
// game.js's own (a hand's moves that need nothing more, and the table's
// facts); its draw, discard and finish are only whole as wrapped here.
export {
  allSeats,
  decodeSave,
  encodeSave,
  ended,
  initialState,
  moveTiles,
  partner,
  pileOut,
  placeAround,
  placeTiles,
  previous,
  restore,
  rowOf,
  lineOf,
  withLine,
  seat,
  seatAt,
  setRow,
  setsOf,
  shuffleDiscards,
  shuffledPile,
  tableSeats,
  tiles,
  tileSet,
} from "./game";

// Every game, played in rounds, each opening (el açma) its own way: with
// the melds it asks for (Americano's), with points or pairs (101's), or
// not at all, finished from the hand (Elden, classic). Same shape as
// game.js: (state, player, ...args) => new state | message. The numbers
// and switches come from the game's ruleset (state.rules, rulesets.js).

const { seat, roundOver } = game;
const tableTile = (tile) => ({ ...tile, source: "table", hidden: false });
export const roundOf = (state) => state.rules.rounds[state.round - 1];
// a round finished from the hand: nothing is laid down
export const isElden = (state) =>
  !roundOf(state).melds && !roundOf(state).opening;
// A tile on your own rack turned face down, or up again, while the round is
// played: once it's over, the hands show as they ended
export const canFlip = (state, player, tile) =>
  state.gameState === "play" && tile.source === `hand-${player}`;
export function flipTile(state, player, tileId) {
  const tile = seat(state, player)?.hand.find((t) => t?.id === tileId);
  if (!tile) return flipClaim(state, player, tileId);
  if (!canFlip(state, player, tile)) return;
  const s = cloneDeep(state);
  const flipped = seat(s, player).hand.find((t) => t?.id === tileId);
  flipped.hidden = !flipped.hidden;
  return s;
}
// the discard my claim waits on, its ghost on my rack, turned: it lands
// as it lies (resolveOffer)
function flipClaim(state, player, tileId) {
  const offer = upForClaim(state);
  const claim = seat(state, player)?.claim;
  if (!offer || offer.tileId !== tileId || claim?.id !== offer.id) return;
  const s = cloneDeep(state);
  seat(s, player).claim.hidden = !claim.hidden;
  return s;
}

// Whether `player` may lay tiles down now: on their turn, once drawn, in a
// round that lays (not Elden)
export const canLay = (state, player) =>
  state.gameState === "play" &&
  state.currentPlayer === player &&
  state.drawn &&
  !isElden(state);
const wrap = (state) => state.rules.wrapRuns;
const pairsOf = (tiles) => Array(tiles.length / 2).fill(["pair", 2]);
// a round that opens with pairs (Americano's 4 çift)
export const pairRound = (state) =>
  !!state.rules?.rounds?.[state.round - 1]?.melds?.some(
    ([type]) => type === "pair",
  );

// Whether anyone may look through the discard piles: on a pair round
// (peekPairRounds), or once someone's opened with pairs (peekWithPairs)
export const canPeek = (state) =>
  (pairRound(state) && state.rules.peekPairRounds) ||
  (state.rules.peekWithPairs &&
    Object.values(state.openedWithPairs ?? {}).some(Boolean));

export function startGame(state, deal, rules = AMERICANO) {
  if (rules.partners && state.players.filter((p) => p.user).length !== 4) {
    return { ...state, message: "Partners take four players" };
  }
  const s = game.startGame({ ...state, rules }, deal);
  if (s.gameState !== "play") return s;
  // a new game, wrong calls forgotten (catchDiscard)
  const players = s.players.map((p) => omit(p, "calls"));
  return { ...s, players, round: 1, scores: {} };
}

// The round void, back to before it was dealt (its penalties too): seats can
// be freed and taken, and Next Round deals it again, from the same seat
export function redealRound(state) {
  if (roundOver(state)) return roundOver(state);
  return {
    ...state,
    players: game.allSeats(state.players, game.seatsOf(state)).map((p) => ({
      ...p,
      hand: [],
      discardPile: [],
      inbox: [],
      claim: null,
      caught: [],
    })),
    melds: [],
    turnMoves: [],
    finishTile: null,
    offer: null,
    drawPile: game.shuffledPile(game.setsOf(state)),
    okeyTile: null,
    gameState: "roundEnd",
    replay: true,
    message: `Round ${state.round}: dealt again`,
  };
}

// Standing up from a seat: empty, and out of the deals until someone sits
// in it, its scores kept. Mid-round its hand stays in the round, for a
// friend to sit down to.
export function standUp(state, player) {
  if (!seat(state, player)) return;
  const s = cloneDeep(state);
  const leaver = seat(s, player);
  s.message = `${leaver.user?.name ?? "Someone"} left`;
  leaver.user = null;
  leaver.userKey = null;
  delete leaver.away; // nobody sits back down in it by themselves
  delete leaver.awayName;
  return s;
}

// A seat freed from the menu, or its player leaving the round: stood up
// from, and mid-round out of the round too, its hand, discards and inbox
// shuffled back into the middle pile (its melds stay on the table) and the
// turn passing on if it was theirs, so nobody waits on it.
export function freeSeat(state, player) {
  const s = standUp(state, player);
  if (!s || state.gameState !== "play") return s;
  if (state.rules.partners) return "Partners take four players";
  if (state.players.length < 3) return "A round takes two players";
  if (s.currentPlayer === player) {
    Object.assign(s, game.turnStart(game.next(s.players, player).id));
    s.offer = null;
  }
  if (s.offer?.from === player) s.offer = null;
  if (s.tookDiscard?.player === player || s.tookDiscard?.from === player) {
    s.tookDiscard = null;
  }
  const { hand, discardPile, inbox } = seat(s, player);
  const back = [...hand, ...discardPile, ...(inbox ?? [])].filter(Boolean);
  const ids = back.map((t) => t.id);
  s.drawPile = shuffle([
    ...s.drawPile,
    ...back.map((t) => ({ ...t, source: "draw-pile", hidden: true })),
  ]);
  s.players = s.players.filter((p) => p.id !== player);
  // back in the pile, a caught tile is a tile like any other
  for (const p of s.players)
    p.caught = p.caught?.filter((id) => !ids.includes(id));
  if (ids.includes(s.lastDiscard)) s.lastDiscard = null;
  return s;
}

// Sitting down in `player`'s seat as `user`, played by the page `key`. In a
// seat in the round its hand is theirs (one they dropped out of, stood up
// from, or a bot's, which a person takes over but a bot keeps away for
// them). Mid-round in one that isn't, they're dealt a hand from the middle
// pile (game.dealsIn) and play when the turn reaches them, starting level
// with whoever's losing, as between rounds.
export function sit(state, player, user, key) {
  const s = cloneDeep(state);
  let taken = seat(s, player);
  if (!taken && state.gameState === "play") {
    if (state.rules.partners) return "Partners take four players";
    if (!game.dealsIn(state)) return "Not enough tiles left to deal you in";
    const size = state.rules.handSize;
    const hand = game.dealHand(
      s.drawPile,
      player,
      size,
      undefined,
      2 * game.rowOf(s, player),
    );
    const dealt = new Set(hand.filter(Boolean).map((t) => t.id));
    s.drawPile = s.drawPile.filter((t) => !dealt.has(t.id));
    taken = {
      ...game.seatAt(s, player),
      hand,
      discardPile: [],
      inbox: [],
      claim: null,
      caught: [],
    };
    s.players = sortBy([...s.players, taken], "id");
    const totals = s.players
      .filter((p) => s.scores[p.id])
      .map((p) => sum(s.scores[p.id]));
    if (!s.scores[player] && s.round > 1 && totals.length) {
      s.scores = {
        ...s.scores,
        [player]: [...Array(s.round - 2).fill(null), Math.max(...totals)],
      };
    }
  }
  if (!taken) return;
  taken.user = user;
  taken.userKey = key;
  if (!user.bot) {
    delete taken.away;
    delete taken.awayName;
  }
  s.message = "";
  return s;
}

// Seats whose page has gone from `present` (the pages at the table, by
// key), never this page's own (`localID`: it drops out only as this page
// unloads, where marking it away would have it sit back down, over and
// over). A player's is left for them to come back to (away); a bot is
// played on by the page with the lowest key. Seeing no one else means this
// page is the one offline: a phone waking up drops everyone it hasn't heard
// from in 30s, and must not unseat them, nor play their bots; alone at a
// table of bots (a reload), it does.
export function markGone(state, present, localID, userId) {
  const gone = state.players.filter(
    (p) => p.userKey && p.userKey !== localID && !present.has(p.userKey),
  );
  if (!gone.length) return;
  const alone = present.size <= 1;
  const others = state.players.some(
    (p) => p.user && !p.user.bot && p.user.id !== userId,
  );
  const adopt = localID === Math.min(...present.keys()) && (!alone || !others);
  const s = cloneDeep(state);
  let changed = false;
  let leaver = null;
  for (const p of s.players) {
    if (!gone.some((g) => g.id === p.id)) continue;
    if (p.user?.bot) {
      if (adopt) p.userKey = localID;
      changed ||= adopt;
      continue;
    }
    if (alone) continue;
    leaver = p.user?.name || "Someone";
    p.away = p.user?.id; // theirs to come back to (sit)
    p.awayName = p.user?.name; // on the seat meanwhile
    p.user = null;
    p.userKey = null;
    changed = true;
  }
  if (!changed) return;
  return { ...s, ...(leaver && { message: `${leaver} left` }) };
}

// The seat `user` sits back down in by themselves: the one they dropped out
// of (away), unless someone took it (a bot playing it meanwhile makes way),
// or theirs still held by a page of theirs that's gone from `present` (a
// tab duplicated with their login leaves the seat to the first)
export const seatToSitBack = (state, user, present) =>
  state.players.find((p) =>
    p.user && !p.user.bot
      ? p.user.id === user.id && !present.has(p.userKey)
      : p.away === user.id,
  )?.id;

// The empty seats a round can take on mid-round, sat down in or given a bot
// from the ⋯ menu and dealt in (dealsIn): the ones the table would show
// between rounds
export function freeSeats(state) {
  if (!game.dealsIn(state)) return [];
  const all = game.allSeats(state.players, game.seatsOf(state));
  return game
    .tableSeats({ ...state, players: all })
    .filter((p) => !p.user && !p.away && !seat(state, p.id))
    .map((p) => p.id);
}

// The seat a page joining the table sits down in by itself: the first empty
// one at the table (mid-round, one stood up from, its hand there to take
// over; never dealt in, that's the ⋯ menu's); none while its player has a
// seat to come back to
export function seatToJoin(state, user) {
  if (state.players.some((p) => p.away === user.id)) return;
  return game.tableSeats(state).find((p) => !p.user && !p.away)?.id;
}

// A new name goes on the player's seat, and nothing else changes
export function rename(state, user) {
  const mine = state.players.find((p) => p.user?.id === user.id);
  if (!mine || mine.user.name === user.name) return;
  return {
    ...state,
    players: state.players.map((p) => (p === mine ? { ...p, user } : p)),
  };
}

// Deals every seat sat in, and every seat whose player dropped out (away):
// they can sit back down (a phone that slept) or a friend take over, and
// the seat is scored either way. A seat back after rounds without it has
// each one it missed written as that round's worst, so sitting out never
// pays; someone who sits in a new seat starts level with whoever is losing.
export function nextRound(state, deal) {
  if (state.gameState !== "roundEnd") return;
  const players = state.players.filter((p) => p.user || p.away);
  if (players.length < 2) return "not enough players to start the game";
  // a hand nobody finished is dealt again by the same player
  const round = state.replay ? state.round : state.round + 1;
  const scores = { ...state.scores };
  const worstOf = (i) =>
    max(Object.values(state.scores).map((line) => line[i]));
  for (const p of players) {
    const line = [...(scores[p.id] ?? [])];
    // from its first score to the rounds played before this deal
    const first = line.findIndex((v) => v != null);
    for (let i = first + 1; first >= 0 && i < round - 1; i++) {
      const paid = worstOf(i);
      if (line[i] == null && paid != null) line[i] = paid;
    }
    if (first >= 0) scores[p.id] = line;
  }
  const totals = players
    .filter((p) => scores[p.id])
    .map((p) => sum(scores[p.id]));
  const worst = totals.length ? Math.max(...totals) : 0;
  for (const p of players) {
    if (!scores[p.id])
      scores[p.id] = [...Array(state.round - 1).fill(null), worst];
  }
  return game.dealRound(
    { ...state, players, scores, round },
    game.shuffledPile(game.setsOf(state)),
    deal,
    (round - 1) % players.length,
  );
}

// Picks a game up from anywhere: a fresh deal at `round`, with each seated
// player's total so far (in the row before that round) and `starter` to
// play first.
export function setUp(state, round, totals, starter, rules = AMERICANO) {
  const s = startGame(state, undefined, rules);
  if (s.gameState !== "play") return s.message;
  const carried = (id) =>
    round > 1 ? [...Array(round - 2).fill(null), Number(totals[id]) || 0] : [];
  return game.dealRound(
    {
      ...s,
      round,
      scores: Object.fromEntries(s.players.map((p) => [p.id, carried(p.id)])),
    },
    game.shuffledPile(game.setsOf(s)),
    undefined,
    Math.max(
      0,
      s.players.findIndex((p) => p.id === starter),
    ),
  );
}

const KEEP = "Keep a tile to discard";

// a penalty during play, on top of the hand's score at its end
function penalize(s, player, points) {
  s.penalties = {
    ...s.penalties,
    [player]: (s.penalties?.[player] ?? 0) + points,
  };
}

// Why the player can't take these tile ids out of their hand now, if they
// can't
function cantTake(state, player, ids) {
  if (roundOver(state)) return roundOver(state);
  if (state.currentPlayer !== player) return "Not your turn";
  if (!state.drawn) return "Draw a tile first";
  const hand = seat(state, player).hand;
  if (
    !ids.length ||
    new Set(ids).size !== ids.length ||
    !ids.every((id) => hand.some((t) => t?.id === id))
  ) {
    return "Select tiles from your rack";
  }
  if (hand.filter(Boolean).length - ids.length < 1) return KEEP;
}

// Takes the groups (arrays of tile ids) out of the player's hand on their
// turn. Returns [newState, groups of tiles] or a message.
function takeFromHand(state, player, groups) {
  const ids = groups.flat();
  const cant = cantTake(state, player, ids);
  if (cant) return cant;
  const hand = seat(state, player).hand;
  const s = cloneDeep(state);
  const me = seat(s, player);
  const tiles = groups.map((g) =>
    g.map((id) => hand.find((t) => t?.id === id)),
  );
  me.hand = me.hand.map((t) => (t && ids.includes(t.id) ? null : t));
  return [s, tiles];
}

function canBuild(state, player) {
  if (isElden(state)) return "No laying down this round: finish from your hand";
  if (!state.opened[player]) return "Open your hand first";
  if (state.justOpened === player && !state.rules.buildWhenOpening) {
    return "You can lay more from next turn";
  }
}

// A meld's points: each tile at face value, an okey as the tile it stands
// for where it sits
const points = (meld, ind) =>
  sum(
    meld.tiles.map((t, i) =>
      isOkey(t, ind) ? okeyStandsFor(meld, i, ind).rank : rankOf(t, ind),
    ),
  );

// The sets and runs a row of picked tiles makes as it lies on the rack (an
// okey counts where it stands), the most points it can; a tile that fits
// none stays on the rack.
function asLaid(row, ind, wrapRuns) {
  const best = [{ total: 0, melds: [] }]; // for the row up to each tile
  row.forEach((_, i) => {
    const keep = (j, total, melds) => {
      if (!best[j] || total > best[j].total) best[j] = { total, melds };
    };
    keep(i + 1, best[i].total, best[i].melds); // tile i stays
    for (let j = i + 3; j <= row.length; j++) {
      const g = row.slice(i, j);
      const seri = meldOrder(g, "seri", ind, wrapRuns);
      const kut = !seri && meldOrder(g, "kut", ind);
      const meld = seri
        ? { type: "seri", tiles: seri }
        : kut && { type: "kut", tiles: kut };
      if (meld) {
        keep(j, best[i].total + points(meld, ind), [...best[i].melds, meld]);
      }
    }
  });
  return best[row.length];
}

// the tiles side by side on a rack, group by group: an empty slot or the
// end of a line as the owner's screen shows it (every `line` slots, lineOf)
// separates them, so what's laid is what they see laid out, never regrouped
// across a line's end (upright, a run of more than ten goes down as two)
export function groupsOf(slots, line) {
  const groups = [];
  slots.forEach((t, i) => {
    if (!t) return;
    if (i % line === 0 || !slots[i - 1]) groups.push([]);
    groups.at(-1).push(t);
  });
  return groups;
}

// 101: what the sets and runs as they lie on a player's rack are worth, as
// the opening counts them
export const rackPoints = (state, player) =>
  sum(
    groupsOf(seat(state, player)?.hand ?? [], game.lineOf(state, player)).map(
      (g) => asLaid(g, state.okeyTile, wrap(state)).total,
    ),
  );

// 101's opening: sets and runs as laid out on the rack (a gap or a tile
// left out separates them, and an okey counts where it stands) worth
// `points`, or (withPairs) `pairs` pairs or more anywhere on the rack;
// picked tiles that make neither stay on the rack. Returns [melds, with
// pairs] or null.
// What opening with points takes this round: its points, or with
// katlamalı (raiseOpening) more than the highest opening so far
export const pointsToOpen = (state) =>
  Math.max(
    roundOf(state).opening.points,
    state.rules.raiseOpening ? (state.highestOpening ?? 0) + 1 : 0,
  );

function openingOf(state, player, ids, withPairs) {
  const { okeyTile: ind, rules } = state;
  const { opening } = roundOf(state);
  const hand = seat(state, player).hand;
  const groups = groupsOf(
    hand.map((t) => (ids.includes(t?.id) ? t : null)),
    game.lineOf(state, player),
  );
  const laid = groups.map((g) => asLaid(g, ind, wrap(state)));
  const melds = laid.flatMap((l) => l.melds);
  // all but the tile to finish with opens under the points too (finishInOne)
  const allButOne =
    rules.finishInOne &&
    sum(melds.map((m) => m.tiles.length)) === hand.filter(Boolean).length - 1;
  const total = sum(laid.map((l) => l.total));
  if (total >= pointsToOpen(state) || allButOne) return [melds, false, total];
  if (!withPairs) return null;
  // as many pairs as there are
  const tiles = groups.flat();
  for (let n = Math.floor(tiles.length / 2); n >= opening.pairs; n--) {
    const pairs = splitMelds(
      tiles,
      ind,
      Array(n).fill(["pair", 2]),
      false,
      true,
    );
    if (pairs) return [pairs, true];
  }
  return null;
}

// withPairs false (openAll): sets and runs only, pairs are picked by hand
export function openHand(state, player, groups, withPairs = true) {
  const { melds: required, opening } = roundOf(state);
  if (isElden(state)) return "No opening this round: finish from your hand";
  if (state.opened[player]) return "You've already opened";
  const picked = takeFromHand(state, player, groups);
  if (typeof picked === "string" && picked !== KEEP) return picked;
  if (!withPairs && required?.some(([type]) => type === "pair")) {
    return "Pick the pairs to open with";
  }
  const hand = seat(state, player).hand;
  const tiles = groups.flat().map((id) => hand.find((t) => t?.id === id));

  // the required melds, out of the picked tiles wherever they sit on the
  // rack; picked tiles left over stay on the rack
  const [melds, pairs, total = 0] = opening
    ? (openingOf(state, player, groups.flat(), withPairs) ?? [])
    : [splitMelds(tiles, state.okeyTile, required, wrap(state), true), false];
  if (!melds) {
    return opening
      ? `Open with ${pointsToOpen(state)}+ or ${opening.pairs} pairs`
      : `Open with exactly: ${roundOf(state).name}`;
  }
  const taken = takeFromHand(state, player, [
    melds.flatMap((m) => m.tiles.map((t) => t.id)),
  ]);
  if (typeof taken === "string") return taken;
  const [s] = taken;
  lay(s, player, melds, groups.flat());
  game.logMove(
    s,
    player,
    "opened",
    melds.flatMap((m) => m.tiles),
  );
  s.opened = { ...s.opened, [player]: true };
  if (pairs) s.openedWithPairs = { ...s.openedWithPairs, [player]: true };
  s.highestOpening = Math.max(s.highestOpening ?? 0, total);
  s.justOpened = player;
  return s;
}

// El aç pressed twice with nothing picked: the sets and runs the whole
// rack opens with, the highest tiles tried first (left on the rack they
// count against you) and the okeys last, so a meld without one goes
// first; then laid as they lie on the rack, an okey where it stands,
// kept back (still wild) when the opening lays all the rest without it
export function openAll(state, player) {
  const tiles = seat(state, player).hand.filter(Boolean);
  const okey = (t) => isOkey(t, state.okeyTile);
  const high = (t) => -rankOf(t, state.okeyTile);
  const ids = sortBy(tiles, [okey, high]).map((t) => t.id);
  const s = openHand(state, player, [ids], false);
  if (!s || typeof s === "string") return s;
  const kept = seat(s, player).hand.map((t) => t?.id);
  let laid = tiles.filter((t) => !kept.includes(t.id)).map((t) => t.id);
  const left = (r) => seat(r, player).hand.filter(Boolean).length;
  for (const t of tiles.filter(okey)) {
    const without = laid.filter((id) => id !== t.id);
    const r = openHand(state, player, [without], false);
    if (r && typeof r !== "string" && left(r) === tiles.length - without.length)
      laid = without;
  }
  return openHand(state, player, [laid], false);
}

// What El aç picks on its first press, to be seen before it's laid: the
// opening openAll would make (on your turn or not), or once opened the
// sets and runs as they lie on the rack, an okey only where its meld
// needs it (not a küt's fourth, nor past a seri's end): kept, it's still
// wild. Pairs are picked by hand only.
export function meldsToLay(state, player) {
  const hand = seat(state, player)?.hand ?? [];
  const ind = state.okeyTile;
  if (state.gameState !== "play" || state.openedWithPairs?.[player]) return [];
  if (state.opened[player]) {
    const needed = ({ type, tiles }) =>
      tiles.reduce((kept, t) => {
        const without = kept.filter((k) => k !== t);
        return isOkey(t, ind) && meldOrder(without, type, ind, wrap(state))
          ? without
          : kept;
      }, tiles);
    return groupsOf(hand, game.lineOf(state, player))
      .flatMap((g) => asLaid(g, ind, wrap(state)).melds)
      .flatMap((m) => needed(m).map((t) => t.id));
  }
  const s = openAll({ ...state, currentPlayer: player, drawn: true }, player);
  if (!s || typeof s === "string") return [];
  const kept = seat(s, player).hand.map((t) => t?.id);
  return hand.filter((t) => t && !kept.includes(t.id)).map((t) => t.id);
}

// puts the new melds on the table, in the order their tiles were picked
function lay(s, player, melds, ids) {
  const first = (m) => Math.min(...m.tiles.map((t) => ids.indexOf(t.id)));
  const table = [...melds]
    .sort((a, b) => first(a) - first(b))
    .map(({ type, tiles }) => ({
      type,
      owner: player,
      tiles: tiles.map(tableTile),
    }));
  s.melds = [...s.melds, ...table];
}

export function layMelds(state, player, groups) {
  const blocked = canBuild(state, player);
  if (blocked) return blocked;
  const taken = takeFromHand(state, player, groups);
  if (typeof taken === "string") return taken;
  const [s, tiles] = taken;

  // whoever opened with pairs (101) lays only pairs (and adds to sets and
  // runs); the others lay pairs in a round that opens with them, or in 101
  // once someone has opened with pairs (pairsForAll)
  const flat = tiles.flat();
  if (s.openedWithPairs?.[player]) {
    const pairs =
      flat.length % 2 === 0 && splitMelds(flat, s.okeyTile, pairsOf(flat));
    if (!pairs)
      return "You opened with pairs: lay pairs, or add to sets and runs";
    lay(s, player, pairs, groups.flat());
    game.logMove(s, player, "laid", flat);
    return s;
  }
  const pairs =
    pairRound(s) ||
    (s.rules.pairsForAll && Object.values(s.openedWithPairs).some(Boolean));
  const melds = splitMelds(flat, s.okeyTile, undefined, wrap(s), false, pairs);
  if (!melds) {
    return pairs
      ? "That's not a pair, küt or seri"
      : "That's not a küt or a seri";
  }
  lay(s, player, melds, groups.flat());
  game.logMove(s, player, "laid", flat);
  return s;
}

// Picked tiles dropped on a meld: added to it, in whatever order they fit
// (9 then 8 onto 5-6-7 too), okeys last so they don't take a real tile's
// place. If they don't all fit, they open or lay down as anywhere on the
// table.
export function addPick(state, player, groups, meldIndex, atEnd) {
  const hand = seat(state, player)?.hand ?? [];
  const okey = (id) =>
    hand.some((t) => t?.id === id && isOkey(t, state.okeyTile));
  let s = state;
  let left = sortBy(groups.flat(), okey);
  let added = true;
  while (left.length && added) {
    added = false;
    for (const id of left) {
      const next = addToMeld(s, player, id, meldIndex, atEnd);
      if (next && typeof next !== "string") {
        s = next;
        left = left.filter((x) => x !== id);
        added = true;
      }
    }
  }
  if (!left.length && s !== state) return s;
  return (state.opened[player] ? layMelds : openHand)(state, player, groups);
}

// a tile the player added to a meld this turn (they can take it back)
export const addedThisTurn = (state, player, tileId) =>
  state.gameState === "play" &&
  state.currentPlayer === player &&
  (state.turnMoves ?? []).some(
    (m) => m.by === player && m.move === "added" && m.tiles[0] === tileId,
  );

// A tile added to a meld this turn comes back to the rack, at toIndex: off
// a seri's end, so one added past it comes back first
export function takeBack(state, player, tileId, toIndex) {
  if (roundOver(state)) return roundOver(state);
  if (!addedThisTurn(state, player, tileId)) {
    return "Only a tile you added this turn comes back";
  }
  const k = state.melds.findIndex((m) => m.tiles.some((t) => t.id === tileId));
  const { type, tiles } = state.melds[k];
  const i = tiles.findIndex((t) => t.id === tileId);
  if (type === "seri" && i > 0 && i < tiles.length - 1) {
    return "Take back the tile past it first";
  }
  const s = cloneDeep(state);
  s.melds[k].tiles.splice(i, 1);
  const me = seat(s, player);
  const tile = { ...tiles[i], source: `hand-${player}`, hidden: false };
  me.hand = game.placeTiles(me.hand, game.lineOf(s, player), [tile], toIndex);
  game.unlog(s, "added", tileId);
  return s;
}

// atEnd: dropped on the meld's right half, so an okey added to a seri goes
// on its high end (the low end otherwise, or wherever it fits)
export function addToMeld(state, player, tileId, meldIndex, atEnd = false) {
  const blocked = canBuild(state, player);
  if (blocked) return blocked;
  // 101: a pairs opener adds at most pairsAddMax tiles a turn
  const max = state.rules.pairsAddMax;
  const added = (state.turnMoves ?? []).filter(
    (m) => m.by === player && m.move === "added",
  ).length;
  if (max && state.openedWithPairs?.[player] && added >= max) {
    return `You opened with pairs: ${max} tiles a turn`;
  }
  const meld = state.melds[meldIndex];
  if (!meld) return;
  // whether it fits comes before takeFromHand copies the whole state: a
  // bot tries every tile on every meld (bot.js add), the ghost every hover
  const cant = cantTake(state, player, [tileId]);
  if (cant) return cant;
  const tile = seat(state, player).hand.find((t) => t?.id === tileId);
  const ordered = withTile(state, meld, tile, wrap(state), atEnd);
  if (!ordered) return "That tile doesn't fit there";
  const [s] = takeFromHand(state, player, [[tileId]]);
  s.melds[meldIndex] = { ...meld, tiles: ordered.map(tableTile) };
  game.logMove(s, player, "added", [tile]);
  return s;
}

// The meld with the tile added, in order, or null. A seri keeps its order,
// so the tile goes on one end (the high end first when `atEnd`), and a
// table okey keeps the rank it stands for; the tile it stands for swaps it
// out instead (swapOkey).
function withTile(state, meld, tile, wrapRuns = wrap(state), atEnd = false) {
  const ind = state.okeyTile;
  const okeyRanks = (tiles) =>
    tiles.flatMap((t, i) =>
      isOkey(t, ind) ? [okeyStandsFor({ ...meld, tiles }, i, ind).rank] : [],
    );
  const low = [tile, ...meld.tiles];
  const high = [...meld.tiles, tile];
  const ends =
    meld.type !== "seri" ? [high] : atEnd ? [high, low] : [low, high];
  for (const tiles of ends) {
    const ordered = meldOrder(tiles, meld.type, ind, wrapRuns);
    const moved =
      ordered &&
      meld.type === "seri" &&
      !okeyRanks(meld.tiles).every((r) => okeyRanks(ordered).includes(r));
    if (ordered && !moved) return ordered;
  }
  return null;
}

// where in the meld a table okey stands for this tile, or -1
function okeyFor(meld, tile, ind) {
  if (isOkey(tile, ind)) return -1;
  return meld.tiles.findIndex((t, j) => {
    if (!isOkey(t, ind)) return false;
    const { rank, colors } = okeyStandsFor(meld, j, ind);
    return rankOf(tile, ind) === rank && colors.includes(colorOf(tile, ind));
  });
}

// Trades the real tile a table okey stands for (okeyStandsFor) for that
// okey, which goes to the hand. Once you've opened, any round; before that,
// from the ruleset's okeySwapFromRound and only to open with it the same
// turn (or put it back). A küt gives its okey up only with all four colours
// there.
const NO_OKEY = "No okey there that tile can replace";

export function swapOkey(state, player, tileId, meldIndex) {
  if (roundOver(state)) return roundOver(state);
  if (state.currentPlayer !== player) return "Not your turn";
  if (!state.drawn) return "Draw a tile first";
  const meld = state.melds[meldIndex];
  const tile = seat(state, player).hand.find((t) => t?.id === tileId);
  if (!meld || !tile) return;
  if (!state.rules.swapOkeys) return NO_OKEY;
  const i = okeyFor(meld, tile, state.okeyTile);
  if (i === -1) return NO_OKEY;
  if (meld.type === "kut" && meld.tiles.length < 4) {
    return "Complete all four of the küt to take its okey";
  }
  const opened = state.opened[player];
  const from = state.rules.okeySwapFromRound;
  // null (101): only once you've opened
  if (!opened && from == null) return "Open your hand first";
  if (!opened && state.round < from) {
    return `Before opening, okeys can be taken from round ${from}`;
  }

  const s = cloneDeep(state);
  const okey = { ...meld.tiles[i], source: `hand-${player}`, hidden: false };
  s.melds[meldIndex].tiles[i] = tableTile(tile);
  const me = seat(s, player);
  me.hand = me.hand.map((t) => (t?.id === tileId ? okey : t));
  if (!opened) {
    s.tookOkeys = [...(s.tookOkeys ?? []), { player, meld: meldIndex, tileId }];
  }
  game.logMove(s, player, "swapped", [tile]);
  return s;
}

// an okey taken before opening goes back where it came from, the real tile
// back to the hand, if you can't open with it after all: every one taken
// this turn (tookOkeys) goes back before the discard, any okey in the hand
// for any of them
function putOkeyBack(state, player, tileId, meldIndex) {
  const took = state.tookOkeys?.findLast(
    (t) => t.player === player && t.meld === meldIndex,
  );
  const okey = seat(state, player).hand.find((t) => t?.id === tileId);
  if (!took || state.opened[player] || !okey || !isOkey(okey, state.okeyTile)) {
    return;
  }
  const s = cloneDeep(state);
  const tiles = s.melds[meldIndex].tiles;
  const i = tiles.findIndex((t) => t.id === took.tileId);
  const real = { ...tiles[i], source: `hand-${player}` };
  tiles[i] = tableTile(okey);
  const me = seat(s, player);
  me.hand = me.hand.map((t) => (t?.id === tileId ? real : t));
  s.tookOkeys = s.tookOkeys.filter((t) => t.tileId !== took.tileId);
  game.unlog(s, "swapped", took.tileId);
  return s;
}

// A tile dropped on a meld: swap out an okey if it can (that's why you'd
// drop the exact tile an okey stands for), otherwise add it.
export function playOnMeld(state, player, tileId, meldIndex, atEnd) {
  const back = putOkeyBack(state, player, tileId, meldIndex);
  if (back) return back;
  const swap = swapOkey(state, player, tileId, meldIndex);
  if (swap && typeof swap !== "string") return swap;
  const add = addToMeld(state, player, tileId, meldIndex, atEnd);
  // the tile is the one an okey stands for: say why it can't swap
  return typeof add === "string" && typeof swap === "string" && swap !== NO_OKEY
    ? swap
    : add;
}

// Taking a discard out of turn: the player whose turn it is may take the
// previous discard as their draw. If they draw from the pile instead, the
// discard is on offer to everyone else until they discard; the claimant
// earliest in turn order after them gets it plus a penalty tile from the pile.
// Their time to take it (claimWait) runs from when the turn reached the
// player, `turnStart` on their own clock: a late draw doesn't make them wait.
export function drawTile(
  state,
  player,
  tile,
  toIndex,
  now = Date.now(),
  turnStart = now,
) {
  const caught = isCaught(state, tile.id);
  if (caught && !state.rules.takeCaught) return "That tile was caught";
  const s = game.drawTile(state, player, tile, toIndex);
  if (!s || typeof s === "string") return s;
  // 101: a caught tile taken off its pile still costs whoever threw it
  if (caught) {
    penalize(s, Number(tile.source.split("-")[1]), state.rules.catchPenalty);
  }
  // a discard taken can go back on its pile this turn (returnDiscard); in
  // 101, taken before opening, it must, unless it's opened with
  // (takeMustBeUsed): `opened`, taken once open, as anyone likes
  if (tile.source.startsWith("discard-")) {
    s.tookDiscard = {
      player,
      tileId: tile.id,
      from: Number(tile.source.split("-")[1]),
      opened: !!state.opened?.[player],
    };
  }
  if (!state.rules.outOfTurnTakes) return s;
  const from = game.previous(s.players, player);
  const top = from.discardPile.at(-1);
  s.offer =
    tile.source === "draw-pile" && top && !isCaught(s, top.id)
      ? {
          id: offerId(s),
          from: from.id,
          tileId: top.id,
          at: Math.min(now, turnStart),
        }
      : null;
  return s;
}

// one id per discard, so a claim made before the draw matches its offer
export const offerId = (s) => `${s.round}.${s.discards ?? 0}`;

// The discard the others can claim: the offer once the player whose turn it
// is draws from the pile; before that, the previous discard they could still
// take themselves, so a claim can wait for it (and lapses if they take it).
export function upForClaim(state) {
  // a round finished before a claim came through leaves no offer behind
  if (!state.rules?.outOfTurnTakes || state.gameState !== "play") return null;
  if (state.offer) return state.offer;
  if (state.drawn) return null;
  const from = game.previous(state.players, state.currentPlayer);
  const top = from.discardPile.at(-1);
  return top && top.id === state.lastDiscard && !isCaught(state, top.id)
    ? { id: offerId(state), from: from.id, tileId: top.id }
    : null;
}

// Out-of-turn take: the player drags the discard up for claim (upForClaim,
// even before the current player draws) onto an empty slot of their rack,
// where it waits as a ghost until the current player discards.
// Claims are per player (their own sync key), so claiming never collides
// with the current move. slot null takes the claim back.
export function claimDiscard(state, player, slot = null) {
  const offer = upForClaim(state);
  if (slot === null) {
    if (!seat(state, player)?.claim) return;
    const s = cloneDeep(state);
    seat(s, player).claim = null;
    return s;
  }
  if (state.gameState !== "play" || !offer) return "Nothing to take right now";
  if (player === state.currentPlayer) return "You already drew this turn";
  if (player === offer.from) return "That's your own tile";
  const { maxTakes } = state.rules;
  if ((state.takes?.[player] ?? 0) >= maxTakes) {
    return `You can take ${maxTakes} a round`;
  }
  if (seat(state, offer.from).discardPile.at(-1)?.id !== offer.tileId) {
    return "Nothing to take right now";
  }
  if (isCaught(state, offer.tileId)) return "That tile was caught";
  if (!state.drawPile.length) return "No tiles left for the extra draw";
  // the others make room for it where it's dropped, as for a draw
  const tile = seat(state, offer.from).discardPile.at(-1);
  const s = cloneDeep(state);
  const me = seat(s, player);
  const placed = game.placeAround(
    me.hand,
    game.lineOf(state, player),
    [tile],
    slot,
    tile.id,
    { tile, slot: -1 },
  );
  me.hand = placed.hand;
  // its penalty tile beside it, both moved along the rack from then on as
  // any tile (game.moveTiles); won, each lands where it is (resolveOffer)
  const row = game.lineOf(state, player);
  const penalty = penaltySlot(placed.hand, placed.slot, row);
  me.claim = { id: offer.id, slot: placed.slot, penalty };
  return s;
}

// Hands are only written by their owner, so won tiles wait in an inbox until
// the owner's client moves them onto the rack.
export function collectInbox(state, player) {
  if (!seat(state, player)?.inbox?.length) return;
  const s = cloneDeep(state);
  const me = seat(s, player);
  me.hand = intoHand(me.hand, me.inbox, game.lineOf(s, player));
  me.inbox = [];
  return s;
}

// Where a tile lands on a rack `width` slots a row when nobody picked a
// slot (Take, D, a claim's penalty tile): the last free slot with nothing
// beside it, so it joins none of the groups on the rack, else the last free
// one; -1 if there's none
export function freeSlot(hand, width) {
  const clear = (i) =>
    !hand[i] &&
    (i % width === 0 || !hand[i - 1]) &&
    ((i + 1) % width === 0 || !hand[i + 1]);
  const i = hand.findLastIndex((_, i) => clear(i));
  return i >= 0 ? i : hand.lastIndexOf(null);
}

// each won tile goes to the slot its ghost was in, if that's still free;
// one without (a claim's penalty tile with no room for its ghost) right
// beside the one before, in its row, else where it would go by itself
// (freeSlot)
function intoHand(hand, tiles, width) {
  const h = [...hand];
  let last = -1;
  const row = (j) => Math.floor(j / width);
  for (const { slot, ...t } of tiles) {
    const beside = [last + 1, last - 1].find(
      (j) => last >= 0 && h[j] === null && row(j) === row(last),
    );
    let i = slot !== undefined && h[slot] === null ? slot : beside;
    i ??= freeSlot(h, width);
    if (i === -1) i = h.length;
    h[i] = t;
    last = i;
  }
  return h;
}

// where a claim's penalty tile waits at first (claimDiscard), its claim in
// `slot`: beside it in its row, else where it would go by itself; -1 off
// the rack
export function penaltySlot(hand, slot, width) {
  const h = intoHand(hand, [{ id: "claim", slot }, { id: "penalty" }], width);
  const i = h.findIndex((t) => t?.id === "penalty");
  return i < hand.length ? i : -1;
}

// Who has claimed the discard on offer, first in line first: turn order
// after the player whose turn it is. Claims made before the draw stay
// hidden until then, so they can't sway the current player's choice.
export function claimants(state, current = state.currentPlayer) {
  const { offer, players } = state;
  if (!offer || isCaught(state, offer.tileId)) return [];
  const n = players.length;
  const start = players.findIndex((p) => p.id === current);
  return Array.from(
    { length: n - 1 },
    (_, k) => players[(start + 1 + k) % n],
  ).filter((p) => p.user && p.id !== offer.from && p.claim?.id === offer.id);
}

function resolveOffer(s, current) {
  const { offer } = s;
  const [winner] = claimants(s, current);
  s.offer = null;
  if (!winner || !s.drawPile.length || isCaught(s, offer.tileId)) return;
  const from = seat(s, offer.from);
  if (from.discardPile.at(-1)?.id !== offer.tileId) return;
  // each where its ghost was, the discard face down if it was turned
  const { claim } = winner;
  const won = [
    { ...from.discardPile.at(-1), slot: claim.slot, hidden: !!claim.hidden },
    { ...s.drawPile.at(-1), slot: claim.penalty, hidden: false },
  ];
  from.discardPile = from.discardPile.slice(0, -1);
  s.drawPile = s.drawPile.slice(0, -1);
  s.takes = { ...s.takes, [winner.id]: (s.takes?.[winner.id] ?? 0) + 1 };
  winner.inbox = [
    ...(winner.inbox ?? []),
    ...won.map((t) => ({ ...t, source: `hand-${winner.id}` })),
  ];
}

// Rounds 1–11 end when someone discards their last tile, or the pile runs out
// (then everyone, opened or not, scores what's left in their hand).
// someone besides the discarder could still take the tile on offer (not
// a bot: it claims the moment the tile's up, bot.js)
function claimable(state, player) {
  const { offer } = state;
  return (
    offer &&
    state.drawPile.length > 0 &&
    !isCaught(state, offer.tileId) &&
    state.players.some(
      (p) =>
        p.user &&
        !p.user.bot &&
        p.id !== player &&
        p.id !== offer.from &&
        (state.takes?.[p.id] ?? 0) < state.rules.maxTakes,
    )
  );
}

// seconds the others still have to take the discard on offer before the
// player may discard: 0 once it's over, for their last tile, or when nobody
// else could take it
export function claimWait(state, player, now = Date.now()) {
  const last = seat(state, player)?.hand.filter(Boolean).length === 1;
  const wait =
    state.offer && state.rules.claimWaitSeconds - (now - state.offer.at) / 1000;
  return !last && wait > 0 && claimable(state, player) ? wait : 0;
}

// the seconds the player whose turn it is waits, from the turn reaching
// them, before they may discard (claimWait): the turn's ring fills in them
// (Rack.jsx). 0 when nothing is or will be on offer, or nobody could take it.
export const discardWait = (state) =>
  claimable({ ...state, offer: upForClaim(state) }, state.currentPlayer)
    ? state.rules.claimWaitSeconds
    : 0;

const LAST = "Throw your last tile to the middle to finish";
const onlyTile = (state, player) =>
  seat(state, player)?.hand.filter(Boolean).length === 1;

// The last tile never goes on a pile: it's thrown to the middle to finish
// (finishGame), as in Elden, so every round ends the same way
export function discardTile(state, player, tile, now = Date.now()) {
  if (state.currentPlayer === player && onlyTile(state, player)) return LAST;
  return throwTile(state, player, tile, now);
}

function throwTile(state, player, tile, now = Date.now()) {
  const wait = claimWait(state, player, now);
  if (wait) return `Give the others ${Math.ceil(wait)}s to take the discard`;
  if (
    state.tookOkeys?.some((t) => t.player === player) &&
    !state.opened[player]
  ) {
    return "You took an okey: open your hand, or put the okey back";
  }
  const took = state.tookDiscard;
  if (
    state.rules.takeMustBeUsed &&
    took?.player === player &&
    !took.opened &&
    seat(state, player).hand.some((t) => t?.id === took.tileId)
  ) {
    return "Use the tile you took from the discard, or put it back";
  }
  const s = game.discardTile(state, player, tile);
  if (!s || typeof s === "string") return s;
  s.discards = (s.discards ?? 0) + 1;
  if (!seat(s, player).hand.some(Boolean)) {
    // the finishing tile lies in the middle, not on the pile
    seat(s, player).discardPile.pop();
    s.lastDiscard = null;
    // the finisher's turn: the discard emptied it for the next one
    s.turnMoves = state.turnMoves;
    game.finish(s, player, tile);
    // opened this turn: the discard cleared justOpened
    return endRound(s, player, tile, state.justOpened === player);
  }
  if (s.rules.okeyDiscardPenalty && isOkey(tile, s.okeyTile)) {
    penalize(s, player, s.rules.okeyDiscardPenalty);
  }
  // whether it can be caught, by the table as it lies now (catchDiscard)
  s.discardFits = fitsTable(s, tile);
  resolveOffer(s, player);
  // the pile ran out: the round ends, or the next player shuffles the
  // discards into a new one (game.shuffleDiscards) or calls it (endPile)
  if (!s.drawPile.length && !s.rules.reshuffle) return endRound(s, null);
  return s;
}

export function endPile(state, player) {
  if (!game.pileOut(state, player)) return;
  return endRound(state, null);
}

export const isCaught = (state, tileId) =>
  state.players.some((p) => p.caught?.includes(tileId));

// what a player owes for this hand before it's scored: their tiles caught
// on their pile, and the penalties during play (an okey thrown, a caught
// tile taken off the pile, a discard put back); shown
// on the score sheet as it happens, added to the hand's score at its end
export function penaltiesSoFar(state, player) {
  const caught = state.players.flatMap((p) => p.caught ?? []);
  const pile = seat(state, player)?.discardPile ?? [];
  return (
    state.rules.catchPenalty *
      pile.filter((t) => caught.includes(t.id)).length +
    (state.penalties?.[player] ?? 0)
  );
}

// A discard taken goes back on its pile while it's still in the hand, and
// the player draws from the pile instead; in 101, taken before opening,
// where it must be opened with (takeMustBeUsed), for returnPenalty
export function returnDiscard(state, player) {
  const took = state.tookDiscard;
  const tile = seat(state, player)?.hand.find((t) => t?.id === took?.tileId);
  if (took?.player !== player || !tile) return;
  const s = cloneDeep(state);
  const me = seat(s, player);
  me.hand = me.hand.map((t) => (t?.id === tile.id ? null : t));
  const from = seat(s, took.from);
  from.discardPile = [...from.discardPile, game.onPile(tile, from.id)];
  s.lastDiscard = tile.id;
  s.drawn = false;
  s.tookDiscard = null;
  game.unlog(s, "took", tile.id);
  // back on the pile, a caught tile counts there again
  if (isCaught(s, tile.id)) penalize(s, from.id, -s.rules.catchPenalty);
  const cost = s.rules.takeMustBeUsed && !took.opened && s.rules.returnPenalty;
  if (cost) {
    penalize(s, player, cost);
    s.message = `${me.user?.name} put the tile back: +${cost}`;
  }
  return s;
}

// the latest discard and who threw it, while it's still on top of their pile
function latestDiscard(state) {
  const from = state.players.find(
    (p) => p.discardPile.at(-1)?.id === state.lastDiscard,
  );
  return from ? [from, from.discardPile.at(-1)] : [];
}

// Why `player` can't catch the latest discard, if they can't, as anyone at
// the table can tell (whether it fit is catchDiscard's to say): it's anyone
// else's to catch, in 101 not their partner's, only until the next player
// draws (catchUntilDraw), once, and not a thrown okey already paid for
export function cantCatch(state, player) {
  if (roundOver(state)) return roundOver(state);
  const [from, tile] = latestDiscard(state);
  if (!tile) return "Nothing to catch";
  if (player === from.id) return "That's your own tile";
  if (
    state.rules.partners &&
    game.partner(state.players, from.id).id === player
  ) {
    return "That's your partner's tile";
  }
  if (state.rules.catchUntilDraw && state.drawn) return "Too late to catch it";
  if (isCaught(state, tile.id)) return "Already caught";
  // 101: a thrown okey already cost okeyDiscardPenalty
  if (state.rules.okeyDiscardPenalty && isOkey(tile, state.okeyTile)) {
    return "The okey's penalty is already written";
  }
  if (!state.melds.length) return DIDNT_FIT;
}
const DIDNT_FIT = "That tile didn't fit a meld when it was thrown";

// Seconds the others still have to catch the latest discard before
// `player`, whose turn it is, takes it, or draws at all when a draw ends the
// catching (catchUntilDraw; `fromPile`): from the turn reaching them,
// `turnStart` on their own clock. Only for a tile that fit a meld when it
// was thrown (so the wait tells it does, the user's call: no game slowed by
// it otherwise), and someone else could catch (a bot catches the moment
// it's thrown, bot.js).
export function catchWait(
  state,
  player,
  fromPile,
  now = Date.now(),
  turnStart = now,
) {
  if (state.gameState !== "play" || state.currentPlayer !== player) return 0;
  if (state.drawn) return 0;
  if (fromPile && !state.rules.catchUntilDraw) return 0;
  const [, tile] = latestDiscard(state);
  if (!tile || !(state.discardFits ?? fitsTable(state, tile))) return 0;
  const catcher = state.players.some(
    (p) =>
      p.user &&
      !p.user.bot &&
      p.id !== player &&
      !cantCatch(state, p.id) &&
      !callLocked(state, p.id),
  );
  const wait = state.rules.catchWaitSeconds - (now - turnStart) / 1000;
  return catcher && wait > 0 ? wait : 0;
}

// Seconds `player`, whose turn it is, waits before moving `tile`: a discard
// while the others may take the last one (claimWait), a draw while they may
// catch it (catchWait), `turnStart` on their own clock
export const waitBefore = (
  state,
  player,
  tile,
  now = Date.now(),
  turnStart = now,
) =>
  tile.source === `hand-${player}`
    ? claimWait(state, player, now)
    : catchWait(state, player, tile.source === "draw-pile", now, turnStart);

// `tile` could go on the table as it is: added without moving an okey, or in
// place of the okey that stands for it; a 1 after 13 doesn't count
export function fitsTable(state, tile) {
  const ind = state.okeyTile;
  return state.melds.some((m) => {
    const j = okeyFor(m, tile, ind);
    const after13 = m.type === "seri" && j > 0 && rankOf(tile, ind) === 1;
    return withTile(state, m, tile, false) || (j >= 0 && !after13);
  });
}

// Calling a tile that didn't fit costs no points (the user's call), but
// everyone sees it: the first WARNINGS are warnings, each with CALL_PAUSE
// seconds before the next call, so someone pressing Call! at everything
// sees what's going on before it costs them; after those, each one locks
// Call! until everyone has thrown once. Kept on the seat, `calls`:
// { wrong: how many this game, tile: the last one, at: when, on the
// caller's clock, lock: the discard count it's locked until }.
const WARNINGS = 2;
const CALL_PAUSE = 5;

export const callLocked = (state, player) =>
  (seat(state, player)?.calls?.lock ?? 0) > (state.discards ?? 0);

// why `player` can't call just now, if they can't: locked, or the pause
// after a warning
export function callBlocked(state, player, now = Date.now()) {
  if (callLocked(state, player)) {
    return "Calling is locked until everyone has thrown once";
  }
  const calls = seat(state, player)?.calls;
  const wait = calls ? CALL_PAUSE - (now - calls.at) / 1000 : 0;
  if (wait > 0) return `Wait ${Math.ceil(wait)}s to call again`;
}

// what the caller is told about a wrong call, the `wrong`th this game
export const wrongCallNote = (wrong) =>
  wrong > WARNINGS
    ? "That tile didn't fit: Call! is locked until everyone has thrown once"
    : `That tile didn't fit: warning ${wrong} of ${WARNINGS}. After that, a wrong call locks Call! until everyone has thrown once`;

// The latest discard, while it's still on top of its pile, can be caught by
// anyone else if it fits a meld on the table; called when it doesn't, a
// wrong call (above)
export function catchDiscard(state, player, now = Date.now()) {
  const no = cantCatch(state, player) || callBlocked(state, player, now);
  if (no) return no;
  const [from, tile] = latestDiscard(state);
  const s = cloneDeep(state);
  const me = seat(s, player);
  // the table as it lay when the tile was thrown: melds laid since (the
  // next player opening) don't count; a game from before kept no record
  if (!(state.discardFits ?? fitsTable(state, tile))) {
    // the same tile again: they know already
    if (me.calls?.tile === tile.id) return DIDNT_FIT;
    const wrong = (me.calls?.wrong ?? 0) + 1;
    me.calls = { wrong, tile: tile.id, at: now };
    if (wrong > WARNINGS) {
      me.calls.lock = (s.discards ?? 0) + s.players.length;
      s.message = `${me.user?.name} called wrongly: no calls until everyone has thrown`;
    } else {
      s.message = `${me.user?.name} called wrongly: warning ${wrong} of ${WARNINGS}`;
    }
    return s;
  }
  me.caught = [...(me.caught ?? []), tile.id];
  s.message = `${me.user?.name} called ${from.user?.name ?? from.awayName}'s tile: +${s.rules.catchPenalty}`;
  return s;
}

// The tile thrown to the middle finishes: the last one, once the rest are
// laid down, or in Elden the whole hand at once, like the normal game
export function finishGame(state, player, tile) {
  if (!isElden(state)) {
    if (state.currentPlayer !== player) return "Not your turn";
    if (!onlyTile(state, player)) {
      return "Lay down your tiles, then throw the last one to the middle";
    }
    return throwTile(state, player, tile);
  }
  const s = game.finishGame(state, player, tile);
  if (!s || typeof s === "string") return s;
  return endRound(s, player, tile);
}

function handScore(hand, { okeyTile, rules }) {
  return sum(
    hand
      .filter(Boolean)
      .map((t) =>
        isOkey(t, okeyTile) ? rules.okeyInHandScore : rankOf(t, okeyTile),
      ),
  );
}

// a player's total so far, in pairs their team's (both partners'): the
// lowest wins the game
export const totalOf = (s, player) =>
  sum(s.scores?.[player] ?? []) +
  (s.rules.partners
    ? sum(s.scores?.[game.partner(s.players, player).id] ?? [])
    : 0);

// how the game went for `player`, by the totals: "won" with the lowest,
// "drawn" sharing it with someone on another side, otherwise "lost". The
// seats in it: taken, or a freed one's column (the score sheet's)
export function outcome(s, player) {
  const seats = s.players.filter((p) => p.user || s.scores?.[p.id]);
  const low = Math.min(...seats.map((p) => totalOf(s, p.id)));
  const mate = s.rules.partners && game.partner(s.players, player).id;
  const rival = seats.some(
    (p) => p.id !== player && p.id !== mate && totalOf(s, p.id) === low,
  );
  // a result, not a message to translate (i18n.test.js)
  const result = totalOf(s, player) > low ? "lost" : rival ? "drawn" : "won";
  return result;
}

// `last`: the finisher's last discard; `inOne`: they opened this turn
function endRound(state, finisher, last, inOne = false) {
  const s = cloneDeep(state);
  const { rules } = s;
  const i = s.round - 1;
  const pairs = (id) => !!s.openedWithPairs?.[id];
  // doubling: the okey as the last discard doubles every score, the
  // finisher's only with finishDoubled; so does a win with pairs, or opened
  // and finished in one go while nobody else had opened (finishInOne), each
  const alone =
    rules.finishInOne &&
    inOne &&
    Object.keys(s.opened).every((id) => Number(id) === finisher);
  const times = !rules.doubling
    ? 1
    : (pairs(finisher) ? 2 : 1) *
      (last && isOkey(last, s.okeyTile) ? 2 : 1) *
      (alone ? 2 : 1);
  // a hand nobody finishes scores only the okeys held, and is dealt again
  // by the same player, unless it's scored as usual (pileOutCounts), then
  // only when everyone opened with pairs: nobody could finish
  const voided =
    !finisher && (!rules.pileOutCounts || s.players.every((p) => pairs(p.id)));
  // pairs: the finisher's partner pays nothing for their hand
  const mate = rules.partners && finisher && game.partner(s.players, finisher);
  for (const p of s.players) {
    p.hand = intoHand(p.hand, p.inbox ?? []);
    p.inbox = [];
    const okeys = p.hand.filter((t) => t && isOkey(t, s.okeyTile)).length;
    const notOpened = rules.notOpenedCounts
      ? (rules.notOpenedScore + rules.okeyInHandScore * okeys) * times
      : rules.notOpenedScore * Math.min(times, 2);
    const hand = voided
      ? rules.okeyInHandScore * okeys
      : p.id === finisher
        ? rules.finishScore * (rules.finishDoubled ? times : 1)
        : p.id === mate?.id
          ? 0
          : !isElden(s) && !s.opened[p.id] && !rules.notOpenedHand
            ? notOpened
            : handScore(p.hand, s) *
              (pairs(p.id) && rules.doubling ? 2 : 1) *
              times;
    const score = hand + penaltiesSoFar(s, p.id);
    // a hand dealt again adds to the same line
    s.scores[p.id] = s.scores[p.id] ?? [];
    s.scores[p.id][i] = (s.scores[p.id][i] ?? 0) + score;
  }
  game.showHands(s);
  const name = (id) => seat(s, id)?.user?.name ?? "Player";

  if (s.round < rules.rounds.length || voided) {
    return {
      ...s,
      players: game.allSeats(s.players, game.seatsOf(s)), // free seats to sit in
      gameState: "roundEnd",
      replay: voided,
      message: finisher
        ? `${name(finisher)} finished round ${s.round}${times > 1 ? ` ×${times}` : ""}`
        : voided
          ? `Round ${s.round}: no tiles left, dealt again`
          : `Round ${s.round}: no tiles left`,
    };
  }
  const total = (p) => totalOf(s, p.id);
  const winner = s.players.reduce((a, b) => (total(b) < total(a) ? b : a));
  const who = rules.partners
    ? `${name(winner.id)} & ${name(game.partner(s.players, winner.id).id)}`
    : name(winner.id);
  return {
    ...s,
    gameState: "finish",
    // a game of one hand is just won
    message: `${who} ${rules.partners ? "win" : "wins"}${
      rules.rounds.length > 1 ? ` with ${total(winner)}` : "!"
    }`,
  };
}
