import { t } from "../../i18n";
import "./cards.css";

// Cards face down on the table, in the backs a dealt card flies in
// (cards.css): the deck, the dealer's mark and another player's hand.

// The deck in the middle, a button's face: a tap deals it (the first deal,
// the next, a new match's), the word under it saying which, as a phone has
// no tooltip. It glows while it's yours to tap; pressed while the table
// waits for everyone (aria-pressed on its button), it's marked ready.
export const Deck = ({ word }) => (
  <>
    <span className="cd-deck">
      {[0, 1, 2, 3].map((i) => (
        <i key={i} className="cd-back" style={{ "--i": i }} />
      ))}
    </span>
    <span className="cd-deck-word">{word}</span>
  </>
);

// the dealer's mark, by their name: the deck in small (a letter would read
// as a name's initial)
export const Dealer = () => (
  <span
    className="cd-dealer"
    role="img"
    aria-label={t("Dealer")}
    title={t("Dealer")}
  >
    <i className="cd-back" />
    <i className="cd-back" />
  </span>
);

// how far a fan of `n` reaches either side of its middle, in backs' widths:
// each back 1.44 widths tall, turned 7° from the next round a point 0.3 of
// its height below its foot (cards.css)
const reach = (n) => {
  const a = (((n - 1) / 2) * 7 * Math.PI) / 180;
  return Math.sin(a) * 1.3 * 1.44 + Math.cos(a) * 0.5;
};

// Another player's hand, as they hold it: `n` backs fanned. Sized by its
// --back, a back's width; --reach, how far it spreads either side, for a
// table to keep it clear of what's beside it.
export function Fan({ n }) {
  if (!n) return null;
  return (
    <span className="cd-fan" style={{ "--reach": reach(n) }}>
      {Array.from({ length: n }, (_, i) => (
        <i
          key={i}
          className="cd-back"
          style={{ "--a": `${(i - (n - 1) / 2) * 7}deg` }}
        />
      ))}
    </span>
  );
}
