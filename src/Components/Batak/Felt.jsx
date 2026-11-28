import { Suit } from "../Cards/Card";
import { Dealer, Fan } from "../Cards/Deck";
import { Face, Ring } from "../Table/Face";
import { Trophy } from "../Table/Trophy";
import { t } from "../../i18n";
import { FORCED_BID, MIN_BID, bidsOpen } from "./rules";

// What lies on the Batak table round the cards (index.jsx): each seat's
// face, the bidder's chip and trumps, the others' hands, the frame round
// the middle with the trumps printed in it, the bids and the trumps to name.

// A seat's face on its plate (Table's mark): its tricks a ring round it,
// the bidder's cut in as many arcs as the bid, the count on its edge; a
// seat still on none once tricks are being taken ringed salmon, going down
const playing = (phase) => phase === "trump" || phase === "play";
export function SeatFace({ state, s, name }) {
  const { phase, bidder, contract, taken, dealer } = state;
  const warn =
    phase === "play" && s !== bidder && !taken[s] && taken.some(Boolean);
  return (
    <Face seat={s} name={name}>
      {playing(phase) && (
        <>
          <Ring n={taken[s]} of={s === bidder ? contract : 1} warn={warn} />
          <span className="bk-count">
            {s === bidder ? `${taken[s]}/${contract}` : taken[s]}
          </span>
        </>
      )}
      {phase !== "none" && s === dealer && <Dealer />}
    </Face>
  );
}

// By a seat's plate on the felt: the hand it holds face down (`fan`, not
// your own, which you hold), the bidder's gold chip with the bid and trumps
// face up by it, beside your last bid's undo (`undo`), and once the match
// is won, its trophy or the tea glass
export function SeatFelt({ state, s, fan, undo }) {
  const { phase, bidder, contract, trump, hands, score, turn } = state;
  const bidding = s === bidder && playing(phase);
  return (
    <>
      {fan && <Fan n={hands[s]?.length ?? 0} />}
      {(undo || bidding) && (
        <span className="bk-by">
          {undo}
          {bidding && (
            <>
              <span className="bk-chip gold">{contract}</span>
              <span className="bk-trumps">
                {trump === null ? "?" : <Suit suit={trump} />}
              </span>
            </>
          )}
        </span>
      )}
      {phase === "over" && turn === null && <Trophy score={score} seat={s} />}
    </>
  );
}

// The frame round the middle: the trumps printed in it once named, and at
// a deal's end what it was worth to each seat on its border by them, the
// bidder's gold if made, red if not; gone once the match is won
export function Frame({ state, place }) {
  const { phase, trump, points, bidder, turn } = state;
  if (phase === "none" || (phase === "over" && turn === null)) return null;
  return (
    <div className="bk-frame">
      {trump !== null && phase !== "bid" && (
        <span className="bk-print">
          <Suit suit={trump} />
        </span>
      )}
      {phase === "over" &&
        points.map((p, s) => (
          <span
            key={s}
            className={`bk-points at-${place(s)} ${p > 0 ? "made" : "down"}${s === bidder ? " bidder" : ""}`}
          >
            {p > 0 ? `+${p}` : p}
          </span>
        ))}
    </div>
  );
}

// The bids, for everyone to see the whole bidding: a chip for each from
// the least there is to 13, each player's face above the one they bid, the
// passes' above Pass; yours to tap on your turn (`onBid`), those too low
// worn flat. All four passed, the first to speak can't (rules.js), from 4.
export function Bids({ state, names, onBid }) {
  const open = bidsOpen(state);
  const forced = !open.includes(0);
  const from = forced ? FORCED_BID : MIN_BID;
  const chip = (n, label, className = "") => {
    const said = state.bids.flatMap((b, s) => (b === n ? [s] : []));
    const ok = open.includes(n);
    return (
      <button
        key={n}
        className={`bk-chip${className}${ok ? (onBid ? "" : " wait") : " off"}`}
        disabled={!ok || !onBid}
        aria-label={label}
        onClick={() => onBid(n)}
      >
        {said.length > 0 && (
          <span className="bk-said" aria-hidden="true">
            {said.map((s) => (
              <Face key={s} seat={s} name={names[s]} />
            ))}
          </span>
        )}
        {label}
      </button>
    );
  };
  return (
    <div
      className="bk-bids"
      role="group"
      aria-label={t("Bid")}
      style={{ "--n": 14 - from }}
    >
      {Array.from({ length: 14 - from }, (_, i) =>
        chip(from + i, String(from + i)),
      )}
      {/* Pass on a line of its own, but on a phone (batak.css) */}
      <i className="bk-break" />
      {!forced && chip(0, t("Pass"), " pass")}
    </div>
  );
}

// trumps named from four big suit cards, shown to the bidder alone, theirs
// to tap (`onPick`) but under a ready check's plate
export function Trumps({ onPick }) {
  return (
    <div className="bk-suits" role="group" aria-label={t("Trumps")}>
      {[0, 1, 2, 3].map((s) => (
        <button key={s} disabled={!onPick} onClick={() => onPick(s)}>
          <Suit suit={s} />
        </button>
      ))}
    </div>
  );
}
