import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useKey } from "../../hooks/useKey";
import { useHandRows } from "../../hooks/useStore";
import {
  Table,
  Undo,
  tell,
  useChangedAt,
  useHeard,
  useRoundEnd,
  useTable,
} from "../Table";
import { Card, Suit } from "../Cards/Card";
import { Deck } from "../Cards/Deck";
import { useCardSounds } from "../Cards/sounds";
import { dealCards } from "../Cards/deal";
import { usePick } from "../Cards/pick";
import { t } from "../../i18n";
import bot from "./bot";
import {
  DEALS,
  bid,
  dealNext,
  endMatch,
  legal,
  newGame,
  play,
  trump,
  undo,
  whyNot,
} from "./rules";
import { Bids, Frame, SeatFace, SeatFelt, Trumps } from "./Felt";
import "./batak.css";

// The room's Batak table (Table: its own Yjs map, the four seats, ⋯), the
// rules' state in rules.js. Each page sits its own seat at the bottom, the
// next to play on its right, as round a real table (`next`, rules.js);
// someone watching sits the first seat's. A hand shows only to its player:
// everyone's is in the room's state, as at the Okey table.
const SIDES = ["South", "East", "North", "West"];
// where a seat sits from the viewer's: theirs, the next, across, the last
const PLACES = ["me", "right", "top", "left"];

// before a deal: no cards, no one's turn
const EMPTY = {
  phase: "none",
  hands: [[], [], [], []],
  bids: [null, null, null, null],
  trick: [],
  lastTrick: null,
  taken: [0, 0, 0, 0],
  turn: null,
};

// who sits at a seat, a bot by its name; nobody, none
const nameAt = (table, s) =>
  table.seats[s] && (table.seats[s].bot ? table.seats[s].name : table.names[s]);

// The match's score sheet: a row a deal, each seat's points, the bidder's
// with their trumps; the deal being played, its bidder's bid so far, and
// those to come, blank (an endless match's: none); the most points leading
function sheetOf(state) {
  const { rows, deals, score, phase, bidder, contract, trump } = state;
  const running = phase === "over" ? -1 : rows.length;
  return {
    rows: Array.from(
      { length: deals || rows.length + (running < 0 ? 0 : 1) },
      (_, i) => {
        const r = rows[i];
        const bid = (s) =>
          i === running && s === bidder && trump !== null ? (
            <>
              <Suit suit={trump} /> {contract}
            </>
          ) : (
            ""
          );
        return {
          key: i,
          label: i + 1,
          className: r ? "" : i === running ? "running" : "later",
          cells: [0, 1, 2, 3].map((s) =>
            r ? (
              <>
                {s === r.bidder && <Suit suit={r.trump} />} {r.points[s]}
              </>
            ) : (
              bid(s)
            ),
          ),
        };
      },
    ),
    lead: score.some((v) => v !== score[0]) && Math.max(...score),
  };
}

// a new deal: the deck shuffled in the middle this long before it's dealt
const SHUFFLE_MS = 700;

// a trick taken lies 1 s, for everyone to see what was played, then
// slides to its taker (batak.css); a bot leads once it's gone (bot.js)
const GATHER_MS = 1000;

// The middle of the table: the bids while bidding (Felt.jsx), everyone's
// to see, yours to tap when it's your turn; the trumps to name, only the
// bidder's, the others seeing the felt bare and a "?" by the bid; the
// trick on the table; at a deal's end the deck, the next deal's tap for its
// players, and at the match's end who won it over a new match's deck. A
// card played comes from its player; a trick taken lies 1 s, its taking
// card lit, then slides to its taker: only as this page sees it happen, so
// a page that comes later finds the felt bare.
function Middle({ state, table, place, dealing, from }) {
  const { phase, turn, trick, lastTrick, last } = state;
  const yours = turn !== null && table.mine.includes(turn);
  const act = (next) => table.act(next);
  // the next deal, from its dealer's seat: any player's tap, or while the
  // room waits for everyone, each player's (Table's useTable deals once all
  // have)
  const deal = phase === "over" && turn !== null && table.deal;
  const next = phase === "over" && turn === null && table.deal;
  // a full table waits for a player's Start
  const start = phase === "none" && table.start;
  useKey("n", deal || next || start);
  const won = phase === "over" && turn === null && state.winners;
  const nameOf = (s) =>
    table.seats[s]?.bot ? table.seats[s].name : table.names[s];
  const seen = useChangedAt(last?.n, table.live) > 0;
  // a card you played flies from where it sat in your hand (Hand's
  // `from`), not in from below as the others' come from their seats
  const box = useRef(null);
  useLayoutEffect(() => {
    const was = from.current;
    if (!was || was.flown || was.card !== last?.card) return;
    was.flown = true;
    const el = box.current?.querySelector(`[data-card="${was.card}"]`);
    if (!el) return;
    const r = el.getBoundingClientRect();
    const by = `translate(${was.x - r.left}px, ${was.y - r.top}px)`;
    el.animate([{ transform: by }, {}], { duration: 250, easing: "ease-out" });
  }, [last?.n, last?.card, from]);
  if (start) {
    return (
      <button className="bk-next start" aria-label={t("Start")} onClick={start}>
        <Deck word={t("Start")} />
        <kbd>N</kbd>
      </button>
    );
  }
  if (phase === "none") return <p className="bk-note">{table.note}</p>;
  // the bids once the cards are dealt (Cards/deal.js); none to tap while
  // a ready check holds the table (its plate's over the middle)
  const asked = yours && !table.check.open;
  if (phase === "bid" && !dealing) {
    return (
      <Bids
        state={state}
        names={[0, 1, 2, 3].map((s) => nameAt(table, s))}
        onBid={asked ? (n) => act(bid(state, turn, n)) : null}
      />
    );
  }
  if (phase === "trump" && yours) {
    return <Trumps onPick={asked ? (s) => act(trump(state, turn, s)) : null} />;
  }
  const taken = !trick.length && seen && lastTrick;
  const shown = trick.length ? trick : taken ? lastTrick.cards : [];
  const put = seen && (last.kind === "play" || last.kind === "trick");
  return (
    <div className="bk-trick" data-felt="" ref={box}>
      {shown.map(({ seat, card }) => (
        <Card
          key={card}
          card={card}
          className={[
            `at-${place(seat)}`,
            put && card === last.card && from.current?.card !== card && "in",
            taken && seat === taken.by && "took",
            taken && `gather to-${place(taken.by)}`,
          ]
            .filter(Boolean)
            .join(" ")}
        />
      ))}
      {won && (
        <p className="bk-won">
          {t(
            `${won.map(nameOf).join(" & ")} ${won.length > 1 ? "win" : "wins"}!`,
          )}
        </p>
      )}
      {(deal || next) && (
        <button
          className="bk-next"
          aria-label={t(deal ? "Deal" : "Next game")}
          aria-pressed={table.waits ? table.pressed : undefined}
          onClick={deal || next}
        >
          <Deck word={t(deal ? "Deal" : "Next game")} />
          <kbd>N</kbd>
        </button>
      )}
    </div>
  );
}

// a card you can play's key: 1 to 9, then 0, along the hand
const KEYS = "1234567890";
function CardKey({ k, press }) {
  useKey(k, press);
  return <kbd>{k}</kbd>;
}

// the viewer's hand, along the bottom, sorted by suit: a tap plays a card
// when it's their turn, the ones they can't play dimmed, the ones they can
// a number key each (KEYS); before it, picks one to play once it is
function Hand({ state, table, seat, from }) {
  const cards = state.hands[seat] ?? [];
  const turn = state.phase === "play" && state.turn === seat;
  const ok = turn ? legal(state, seat) : cards;
  const playable = turn ? cards.filter((c) => ok.includes(c)) : [];
  const hand = useRef(null);
  const throwIt = (card) => {
    const why = whyNot(state, seat, card);
    if (why) return tell(why);
    // where it was, for it to fly from to the trick (Middle)
    const r = hand.current
      ?.querySelector(`[data-card="${card}"]`)
      ?.getBoundingClientRect();
    from.current = r && { card, x: r.left, y: r.top };
    table.act(play(state, seat, card));
  };
  // a card picked ahead goes once the one before it has landed, or once
  // the trick you took has slid to you (GATHER_MS)
  const open = state.phase === "play";
  const [picked, tap] = usePick({
    deal: `${state.id}/${state.round}`,
    turn,
    open,
    wait: !state.trick.length && state.lastTrick ? GATHER_MS + 400 : 400,
    held: table.check.open,
    n: state.last?.n,
    play: throwIt,
  });
  // in two rows (a phone upright, or this device's settings: batak.css),
  // past seven cards: the first half above, the rest after the break
  const per = cards.length > 7 ? Math.ceil(cards.length / 2) : cards.length;
  return (
    <div
      className="bk-hand"
      style={{ "--n": Math.max(cards.length, 1), "--per": Math.max(per, 1) }}
      ref={hand}
    >
      {cards.map((card, i) => {
        const k = KEYS[playable.indexOf(card)];
        return [
          i === per && <i key="row" className="bk-row" />,
          <Card
            key={card}
            card={card}
            className={[
              turn && (ok.includes(card) ? "ok" : "no"),
              card === picked && "picked",
            ]
              .filter(Boolean)
              .join(" ")}
            data-legal={turn && ok.includes(card) ? "" : undefined}
            aria-pressed={open && !turn ? card === picked : undefined}
            onClick={() => tap(card)}
          >
            {k && <CardKey k={k} press={() => tap(card)} />}
          </Card>,
        ];
      })}
    </div>
  );
}

export default function Batak() {
  // the mode: how many deals a match is
  const table = useTable("batak", newGame, SIDES, "8", bot, {
    hand: {
      over: (s) => s.phase === "over" && s.turn !== null,
      next: (s) => dealNext(s, s.turn),
    },
    lobby: true,
  });
  const state = table.game ?? EMPTY;
  // everyone hears a card put down, a trick slid to its taker, and at a
  // deal's end the table clapping for a bid made or going "awww" for one
  // gone down (the match's own applause at its end, Table); a new sound
  // level puts a card down
  const sounds = useCardSounds();
  const roundEnd = useRoundEnd();
  // the trick slid only if nothing's been played since: a lead clears it
  const now = useRef(null);
  now.current = table.game;
  useHeard(
    table.game?.last,
    ({ kind, n }) => {
      if (kind === "play" || kind === "trick") sounds.put();
      if (kind !== "trick") return;
      setTimeout(() => now.current?.last.n === n && sounds.slide(), GATHER_MS);
      const g = now.current;
      const row = g?.phase === "over" && g.turn !== null && g.rows?.at(-1);
      if (row) roundEnd(row.points[row.bidder] > 0);
    },
    sounds.put,
  );
  // your seat at the bottom, the first seat's for someone watching
  const viewer = table.near;
  const place = (s) => PLACES[(s - viewer + 4) % 4];
  // a new deal seen dealt: the deck shuffled in the middle, then dealt
  // round from the dealer's left, a card at a time (Cards/deal.js)
  const board = useRef(null);
  // where the card you just played was in your hand (Hand, Middle)
  const from = useRef(null);
  const g = table.game;
  // ended in ⋯ mid-deal (endMatch): said at the table, as it plays on
  const ending = !!g?.ending && g.turn !== null;
  useEffect(() => {
    if (ending) tell("The game ends after this deal");
  }, [ending]);
  const dealtAt = useChangedAt(g && `${g.id}/${g.round}`, table.live);
  // your last bid, yours to take back till the next one speaks (rules.js),
  // by your name; not under a ready check's plate
  const back = g?.back && table.mine.includes(g.back.seat) && !table.check.open;
  const [dealing, setDealing] = useState(false);
  useLayoutEffect(() => {
    const g = table.game;
    const el = board.current;
    if (!dealtAt || g?.last.kind !== "new" || !el) return;
    const order = [1, 2, 3, 4].map((k) => (g.dealer + k) % 4);
    const hands = order.map((s) =>
      s === viewer && table.mine.includes(s)
        ? { cards: [...el.querySelectorAll(".bk-hand .cd-card")] }
        : {
            seat: el.querySelector(`[data-seat="${s}"] .tb-plate`),
            count: g.hands[s].length,
          },
    );
    sounds.shuffle();
    const ms = dealCards(el, el.querySelector(".bk-middle"), hands, {
      wait: SHUFFLE_MS,
      onCard: sounds.deal,
    });
    if (!ms) return;
    setDealing(true);
    const timer = setTimeout(() => setDealing(false), ms);
    return () => clearTimeout(timer);
  }, [dealtAt]); // eslint-disable-line react-hooks/exhaustive-deps
  // your hand in two rows on this device, if you'd like (batak.css)
  const { rows, setRows } = useHandRows();
  return (
    <Table
      table={table}
      device={
        <label>
          <span>{t("Hand in two rows")}</span>
          <input
            type="checkbox"
            checked={rows}
            onChange={(e) => setRows(e.target.checked)}
          />
        </label>
      }
      // each seat's face, its tricks round it (Felt.jsx)
      mark={(s) => <SeatFace state={state} s={s} name={nameAt(table, s)} />}
      // the match's length, before it starts (Go's board size, as well),
      // everyone's
      everyone={
        table.setMode && (
          <label>
            <span>{t("Deals")}</span>
            <select
              value={DEALS.includes(Number(table.mode)) ? table.mode : "8"}
              onChange={(e) => table.setMode(e.target.value)}
            >
              {DEALS.map((n) => (
                <option key={n} value={n}>
                  {n || "∞"}
                </option>
              ))}
            </select>
          </label>
        )
      }
      sheet={g?.rows && sheetOf(g)}
      end={g && table.hosts && endMatch(g) && (() => table.act(endMatch(g)))}
    >
      {(plate) => (
        // the felt, bare between the cards, knocks (Table); the trumps'
        // cards marked wherever they lie (batak.css)
        <div
          className={`bk-table${state.trump != null ? ` trump-${state.trump}` : ""}${rows ? " rows" : ""}`}
          data-felt=""
          ref={board}
        >
          {[0, 1, 2, 3].map((s) => (
            <div
              key={s}
              className={`bk-seat ${place(s)}`}
              data-seat={s}
              data-felt=""
            >
              <div className="bk-at">
                {plate(s)}
                <SeatFelt
                  state={state}
                  s={s}
                  // a hand face down for each but the one you hold, not
                  // while it's being dealt
                  fan={
                    state.phase !== "none" &&
                    !dealing &&
                    !(s === viewer && table.mine.includes(s))
                  }
                  undo={
                    back &&
                    s === g.back.seat && (
                      <Undo
                        className="bk-undo"
                        onClick={() => table.act(undo(g, s))}
                      />
                    )
                  }
                />
              </div>
            </div>
          ))}
          <div className="bk-middle" data-felt="" data-middle="">
            <Frame state={state} place={place} />
            <Middle
              state={state}
              table={table}
              place={place}
              dealing={dealing}
              from={from}
            />
          </div>
          {table.mine.includes(viewer) && (
            <Hand state={state} table={table} seat={viewer} from={from} />
          )}
        </div>
      )}
    </Table>
  );
}
