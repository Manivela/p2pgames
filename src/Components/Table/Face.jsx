import { initial } from "../botName";
import { seatColors } from "../Okey/constants";

// A seat's round face, a plate's `mark` (Table): its player's first letter
// in the seat's colour, as the Okey table's avatars; a seat nobody's in, a
// dashed ring with no letter, so it doesn't read as someone there.
// `children` on it: a ring, a badge on its edge. Sized by --face.
export function Face({ seat, name, children }) {
  return (
    <span
      className={`tb-face${name ? "" : " empty"}`}
      style={{ "--seat": seatColors[seat + 1] }}
    >
      {name && initial(name)}
      {children}
    </span>
  );
}

// A ring round a face in `of` arcs, the first `n` lit: tricks toward a bid.
// `warn`: the unlit ones salmon, a seat in trouble. Sized by --ring.
export function Ring({ n, of, warn }) {
  const seg = 360 / of;
  const gap = of > 1 ? 7 : 0;
  const dim = warn ? "rgba(255, 138, 128, 0.75)" : "rgba(255, 255, 255, 0.25)";
  const arcs = Array.from({ length: of }, (_, i) => {
    const a = i * seg;
    const [from, to] = [a + gap / 2, a + seg - gap / 2];
    return `${i < n ? "#ffd54f" : dim} ${from}deg ${to}deg, transparent ${to}deg ${to + gap}deg`;
  });
  return (
    <span
      className="tb-ring"
      style={{
        background: `conic-gradient(transparent 0deg ${gap / 2}deg, ${arcs.join(", ")})`,
      }}
    />
  );
}
