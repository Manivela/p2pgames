import { deal, rankOf, suitOf, takes } from "../Cards/cards";

// İhaleli Batak, for four, each on their own: 13 cards each, a bid for the
// most tricks names trumps, and the bidder has to take as many. A game is
// a match of `deals` deals (DEALS, the table's mode), each seat dealing in
// turn; the most points at the end wins it.
// - The deal passes round, each seat dealing in turn, dealt again while
//   a hand has nothing over 10 (no A K Q J); the bidding starts
//   at the seat after the dealer's, going round (`next`, counter-clockwise
//   as the table seats them, Board.jsx). Each bids one more than the
//   highest so far, at least MIN_BID, or passes, out for good; the last
//   one in takes it. All four pass: the first to speak takes it, at
//   FORCED_BID (no one would bid more, a trick a point).
// - The bidder names trumps and leads. Follow the suit led, higher than
//   the highest of it on the table while you can (not once it's been
//   trumped); with none of it, trump, higher than a trump on the table
//   while you can; with neither, play anything. Trumps aren't led till
//   one's been played, unless they're all a hand has.
// - The highest trump takes a trick, or with none, the highest of the suit
//   led; whoever takes it leads the next. `score` says what a deal's worth.
//
// The reference, house rules differing from table to table: Turkish
// Wikipedia's Batak (oyun), the singles game,
// https://tr.wikipedia.org/wiki/Batak_(oyun) (read 2026-11). It decides:
// the bidding from the dealer's right, counter-clockwise; at least 5 to
// bid; everyone passing, the first to speak has to take it at 4 ("ihale (4
// el alma zorunluluğu) ihaleye ilk giren kişiye"); a trump on the table
// over-trumped while you can; a hand with nothing over 10 dealt again (el
// iptal). Where it says nothing, or says otherwise, this table's own
// choice, changed only for a source or as a setting:
// - el iptal at once, by itself (it: that hand's player may ask for it;
//   no one keeps such a hand);
// - higher than the highest of the suit led on the table while you can
//   (it asks only for the suit), and a trump when you can't follow (it
//   says you may);
// - no trump led till one's been played, unless it's all a hand has (it:
//   never leading one, but with its A K Q in a row);
// - the bidder leading (it doesn't say);
// - a point a trick, the bid lost going down (it: 10 a trick bid and 1 an
//   overtrick, -10 a trick bid going down); anyone else who takes none
//   goes down too (it: they're "batmak");
// - a match of `deals` deals (it doesn't say); none of its other extras
//   (el almaz, King) or variants (eşli, gömmeli, kanlı).
//
// The state, the same in every page (Table: `turn`, `winners`, `score`):
// - players: the seated ids; deals: the match's length, 0 endless (ending:
//   ended in ⋯, the deal being played its last); round: the deal being
//   played, from 1; dealer: the seat that dealt it
// - rows: each deal played, { dealer, bidder, contract, trump, points };
//   score: each seat's total, the rows' sum
// - hands: each seat's cards (Cards/cards.js), shown only to its player
// - phase: "bid", "trump", "play", "over"; bids: each seat's, null not yet
//   spoken, 0 passed; bidder, contract: who took it, for how many
// - trump: the suit, once named; broken: a trump's been played
// - trick: [{ seat, card }…] on the table; lastTrick: { cards, by }, the
//   one taken last, left in sight till the next lead; taken: each seat's
//   tricks
// - points: each seat's for the deal once it's over (phase "over"); then
//   it's the next dealer's turn to deal (dealNext), or after the last deal
//   no one's, the match won by `winners`, the seats with the most
// - turn: who bids, names trumps, plays or deals next, null once the match
//   is over
// - back: { seat, was }, the last bid and the bidding before it, its
//   maker's to take back (undo) till the next one speaks or trumps are named
// - last: { n, kind, seat… }, what happened last, for the bots and sounds
export const MIN_BID = 5;
export const FORCED_BID = 4;
export const next = (seat) => (seat + 1) % 4;

// the lengths a match can be, in deals, everyone dealing as often; 0
// endless, played till someone starts a new one (⋯)
export const DEALS = [4, 8, 12, 16, 32, 0];
const dealsOf = (mode) => (DEALS.includes(Number(mode)) ? Number(mode) : 8);

// A new match, its first deal dealt
export function newGame(prev, ids, mode = "8") {
  const same = !!prev && ids.every((id, i) => prev.players[i] === id);
  // dealt again before anyone spoke (New Game in ⋯): the same dealer
  const dealer = !same
    ? 0
    : prev.last.kind === "new" && (prev.round ?? 1) === 1
      ? prev.dealer
      : next(prev.dealer);
  const match = {
    mode,
    players: ids,
    deals: dealsOf(mode),
    round: 0,
    rows: [],
    score: [0, 0, 0, 0],
    winners: null,
    last: { n: prev?.last?.n ?? 0 },
  };
  return dealt(match, dealer);
}

// the next deal of the match, dealt by the seat whose turn it is once one
// is over
export function dealNext(state, seat) {
  if (state.phase !== "over" || state.turn === null || state.turn !== seat) {
    return;
  }
  return dealt(state, seat);
}

// an endless match ended (⋯), once a deal's been played: whoever leads
// wins it, at once between deals or in one just dealt (no bid yet), its
// cards put away; mid-deal it ends once that deal's played (`ending`), so
// no one ends it to get out of a deal going badly
export function endMatch(state) {
  const { deals, phase, turn, rows, bids, score, ending } = state;
  if (deals !== 0 || turn === null || !rows.length || ending) return;
  const dealt = phase === "bid" && bids.every((b) => b === null);
  if (phase !== "over" && !dealt) return { ...state, ending: true };
  const top = Math.max(...score);
  return {
    ...state,
    phase: "over",
    points: rows.at(-1).points,
    hands: [[], [], [], []],
    trick: [],
    lastTrick: null,
    turn: null,
    winners: [0, 1, 2, 3].filter((s) => score[s] === top),
    last: { n: state.last.n + 1, kind: "end" },
  };
}

// a deal: the hands dealt by `dealer`, again while one has no A K Q J (el
// iptal, about one deal in 70), the bidding from the seat after
function dealt(state, dealer) {
  let hands;
  do hands = deal(4);
  while (!hands.every((h) => h.some((c) => rankOf(c) > 10)));
  return {
    ...state,
    round: state.round + 1,
    dealer,
    hands,
    phase: "bid",
    bids: [null, null, null, null],
    bidder: null,
    contract: null,
    trump: null,
    broken: false,
    trick: [],
    lastTrick: null,
    taken: [0, 0, 0, 0],
    points: null,
    turn: next(dealer),
    back: null,
    last: { n: state.last.n + 1, kind: "new" },
  };
}

const highest = (bids) => Math.max(0, ...bids);

// what the seat to speak may bid: 0 to pass, or one over the highest so
// far, at least MIN_BID, up to 13
export function bidsOpen(state) {
  const from = Math.max(MIN_BID, highest(state.bids) + 1);
  const up = Array.from({ length: Math.max(0, 14 - from) }, (_, i) => from + i);
  return [0, ...up];
}

export function bid(state, seat, n) {
  if (state.phase !== "bid" || state.turn !== seat) return;
  if (!bidsOpen(state).includes(n)) return;
  const bids = state.bids.with(seat, n);
  const last = { n: state.last.n + 1, kind: "bid", seat, bid: n };
  const back = {
    seat,
    was: {
      bids: state.bids,
      phase: "bid",
      turn: seat,
      bidder: null,
      contract: null,
    },
  };
  const left = [0, 1, 2, 3].filter((s) => bids[s] !== 0);
  if (left.length === 1 && highest(bids) > 0) {
    const [bidder] = left;
    return {
      ...state,
      bids,
      phase: "trump",
      bidder,
      contract: bids[bidder],
      turn: bidder,
      back,
      last,
    };
  }
  // all four passed: the first to speak takes it at FORCED_BID
  if (!left.length) {
    const bidder = next(state.dealer);
    return {
      ...state,
      bids: bids.with(bidder, FORCED_BID),
      phase: "trump",
      bidder,
      contract: FORCED_BID,
      turn: bidder,
      back,
      last,
    };
  }
  let turn = next(seat);
  while (bids[turn] === 0) turn = next(turn);
  return { ...state, bids, turn, back, last };
}

export function undo(state, seat) {
  if (state.back?.seat !== seat) return;
  return {
    ...state,
    ...state.back.was,
    back: null,
    last: { n: state.last.n + 1, kind: "undo" },
  };
}

export function trump(state, seat, suit) {
  if (state.phase !== "trump" || state.turn !== seat) return;
  if (!(suit >= 0 && suit < 4)) return;
  return {
    ...state,
    phase: "play",
    trump: suit,
    back: null,
    last: { n: state.last.n + 1, kind: "trump", seat, suit },
  };
}

// the cards `seat` may play now
export function legal(state, seat) {
  const hand = state.hands[seat];
  const { trick, trump } = state;
  const of = (suit) => hand.filter((c) => suitOf(c) === suit);
  if (!trick.length) {
    const rest = hand.filter((c) => suitOf(c) !== trump);
    return state.broken || !rest.length ? hand : rest;
  }
  // over the highest of `suit` on the table, if any of `cards` are
  const higher = (cards, suit) => {
    const top = Math.max(
      -1,
      ...trick.map((p) => p.card).filter((c) => suitOf(c) === suit),
    );
    const over = cards.filter((c) => c > top);
    return over.length ? over : cards;
  };
  const led = suitOf(trick[0].card);
  const trumped = led !== trump && trick.some((p) => suitOf(p.card) === trump);
  if (of(led).length) return trumped ? of(led) : higher(of(led), led);
  if (of(trump).length) return higher(of(trump), trump);
  return hand;
}

// why `card` can't be played, to the one whose turn it is
export function whyNot(state, seat, card) {
  if (state.phase !== "play" || state.turn !== seat) return;
  const ok = legal(state, seat);
  if (ok.includes(card)) return;
  if (!state.trick.length) return "No trumps till one's been played";
  const led = suitOf(state.trick[0].card);
  if (suitOf(ok[0]) === led && suitOf(card) !== led) {
    return "Follow the suit led";
  }
  if (suitOf(ok[0]) !== suitOf(card))
    return "Trump it: you have none of the suit led";
  return "Play higher: you have one that beats it";
}

// a deal's points: each seat's tricks, but less the contract for a bidder
// short of it, or anyone else who took none (they've gone down, batmak)
export const score = (bidder, contract, taken) =>
  taken.map((n, s) => ((s === bidder ? n >= contract : n > 0) ? n : -contract));

export function play(state, seat, card) {
  if (state.phase !== "play" || state.turn !== seat) return;
  if (!legal(state, seat).includes(card)) return;
  const hands = state.hands.with(
    seat,
    state.hands[seat].filter((c) => c !== card),
  );
  const trick = [...state.trick, { seat, card }];
  const broken = state.broken || suitOf(card) === state.trump;
  const n = state.last.n + 1;
  if (trick.length < 4) {
    return {
      ...state,
      hands,
      trick,
      broken,
      turn: next(seat),
      last: { n, kind: "play", seat, card },
    };
  }
  const by = takes(trick, state.trump).seat;
  const taken = state.taken.with(by, state.taken[by] + 1);
  const done = {
    ...state,
    hands,
    trick: [],
    lastTrick: { cards: trick, by },
    broken,
    taken,
    turn: by,
    last: { n, kind: "trick", seat, card, by },
  };
  if (hands[by].length) return done;
  const points = score(state.bidder, state.contract, taken);
  const { dealer, bidder, contract, trump } = state;
  // a game from before matches: one deal
  const rows = [
    ...(state.rows ?? []),
    { dealer, bidder, contract, trump, points },
  ];
  const totals = state.score.map((p, s) => p + points[s]);
  const { deals = 1, ending } = state;
  const end = (deals > 0 && rows.length >= deals) || !!ending;
  const top = Math.max(...totals);
  return {
    ...done,
    phase: "over",
    points,
    rows,
    score: totals,
    // the next seat deals the next deal; after the last, the match is won
    turn: end ? null : next(dealer),
    winners: end ? [0, 1, 2, 3].filter((s) => totals[s] === top) : null,
  };
}
