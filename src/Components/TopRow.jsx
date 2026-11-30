import { Help, SiteButtons } from "./SiteButtons";
import "./TopRow.css";

// A table's top row, the same at every table: the site's buttons at its
// start, the table's own at its end (? first, then the table's `end`), and
// between them what the table puts there (`children`), as wide as the two
// ends leave it. While it's up, root's corner is hidden (SiteButtons.css).
export default function TopRow({ children, end }) {
  return (
    <div className="top-row">
      <div className="top-start">
        <SiteButtons />
      </div>
      <div className="top-middle">{children}</div>
      <div className="top-end">
        <Help />
        {end}
      </div>
    </div>
  );
}
