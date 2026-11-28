import { t } from "../../i18n";
import TeaGlass, { GlassDefs } from "../TeaGlass";

const PLACES = ["First place", "Second place", "Third place"];

// a seat's place in `score`, ties sharing one: two first, then a third
export const placeOf = (score, s) =>
  1 + score.filter((v) => v > score[s]).length;

// what a seat gets once a match is won: its place, 1 to 3, a trophy; "tea"
// for last place, as the loser buys the tea; null for none. Everyone level:
// all first, no one last.
export function prize(score, s) {
  const place = placeOf(score, s);
  const last = placeOf(score, score.indexOf(Math.min(...score)));
  if (place === last && place > 1) return "tea";
  return place <= PLACES.length ? place : null;
}

// By a seat's name once a match is won (prize): a trophy for the first
// three, gold, silver and bronze, and the tea glass for last place (the
// Okey table's, a tap pouring the next drink)
export function Trophy({ score, seat }) {
  const place = prize(score, seat);
  if (place === "tea") {
    return (
      <span className="tb-trophy tea" title={t("Buys the tea")}>
        <GlassDefs />
        <TeaGlass />
      </span>
    );
  }
  if (!place) return null;
  return (
    <span
      className={`tb-trophy p${place}`}
      role="img"
      aria-label={t(PLACES[place - 1])}
      title={t(PLACES[place - 1])}
    >
      🏆
    </span>
  );
}
