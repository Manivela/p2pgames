import { Fragment, useContext, useLayoutEffect, useRef, useState } from "react";
import { toast } from "react-hot-toast";
import { OkeyContext } from "./OkeyContext";
import { UPRIGHT, useUpright } from "./constants";
import Rack, { DiscardPile, Seat } from "./Rack";
import Slot from "./Slot";
import Tile, { SLOP } from "./Tile";
import {
  LastTurn,
  Melds,
  RoundInfo,
  RoundWhat,
  Scores,
} from "./AmericanoTable";
import TopRow from "../TopRow";
import "./rack.css";
import "./draw.css";
import "./foot.css";
import "./foot.float.css";

// dev only: outlines() in the console outlines the table's areas
// (outlines.css), outlines(false) takes them off; kept on this device
if (import.meta.env.DEV) {
  import("./outlines.css");
  const root = document.documentElement;
  const show = (on) => {
    root.toggleAttribute("data-outlines", on);
    localStorage.setItem("outlines", on ? "1" : "");
    return on;
  };
  window.outlines = (on = !root.hasAttribute("data-outlines")) => show(on);
  show(localStorage.getItem("outlines") === "1");
}
import { t } from "../../i18n";
import TableMenu from "./TableMenu";
import { Lobby } from "./GameSettings";
import { useMoves } from "./moves";
import * as okey from "./okey";
import { ended, freeSlot, lineOf, pileOut, rowOf, tableSeats } from "./okey";
import { useKeyHints } from "../../hooks/useStore";
import { useKey } from "../../hooks/useKey";
import { useKnockTaps } from "../knock";
import { GlassDefs } from "../TeaGlass";
import ReadyCheck from "../ReadyCheck";

// The table is laid out in tile widths: --t, the width of a tile in your
// rack, is as big as the box allows for the rack and the piles beside it
// (`across`: a rack row and 3.8 more), for the seats along the top when
// they're wider than the buttons at its ends leave (four others or more, up
// to seven, long names) and for
// the whole table (7.7 tiles down: on a short phone, room in the middle
// for the draw pile aside over Take and Call!), up to 70px; a little
// smaller where that shows crowded melds bigger (Melds' "tileshare"), till
// the deal.
// It's set on the page, so the tiles that fly or are dragged (outside the
// table) and the buttons along the top (index.css) match.
// upright, the table's height in tiles: the seats, the row of piles and
// buttons, the three lines of the rack, and the middle
// (14: the melds' share is a few rows too, or a short screen's table
// has them a strip)
const UP_ROWS = 14;
const UP_STRIP = 76;
const upright = () => matchMedia(UPRIGHT).matches;
function useTileSize(across, deal) {
  const ref = useRef(null);
  // the share of that size the table keeps this deal (Melds), all of it
  // again at the next deal
  const keep = useRef({ deal, share: 1 });
  // measured every render, like usePileAside: someone sitting down or the
  // score sheet's button widens the top without resizing the box
  useLayoutEffect(() => {
    if (keep.current.deal !== deal) keep.current = { deal, share: 1 };
    const fit = ref.current;
    const head = fit.querySelector(".head");
    const page = document.documentElement.style;
    // set from the observer only: sized in the effect itself as well, a
    // lobby button's text sat a hair off in the Docker screenshots
    // `exact`: a share Melds tries, the size it calls for even a pixel up
    const resize = (exact) => {
      // the top: the others between the buttons at its ends (TopRow), which
      // keep 44px at least whatever the tiles' size, so the room they and the
      // board's padding leave, over the others' width in tiles (sized in --t)
      const t = parseFloat(page.getPropertyValue("--t"));
      const { paddingLeft, paddingRight } = getComputedStyle(
        head.parentElement,
      );
      const sides = parseFloat(paddingLeft) + parseFloat(paddingRight);
      const row = head.querySelector(".top-row");
      const ends =
        row.firstElementChild.offsetWidth + row.lastElementChild.offsetWidth;
      const seats = row.querySelector(".others")?.offsetWidth / t || 0;
      const room = fit.clientWidth - sides - ends - 16;
      const rack = across - 3.8;
      // upright: a row of the rack wraps in two, and the seats have a row
      // of their own under the buttons
      const up = upright();
      const width = up
        ? fit.clientWidth / (Math.ceil((rack * 2) / 3) + 1)
        : Math.min(fit.clientWidth / across, seats ? room / seats : Infinity);
      // whole pixels, and never one more than now: measured at the size it
      // sets, a crowded top can call for a pixel more and then one less,
      // and the table would settle either way; more room grows it by two
      // upright, the room a free seat's buttons take under the seats (rack.css)
      const extra = parseFloat(getComputedStyle(head).paddingBottom) - t * 0.24;
      // (not a number before the first size is set)
      const hanging = extra > 0 ? extra : 0;
      const size = Math.floor(
        Math.min(
          width,
          up
            ? (fit.clientHeight - UP_STRIP - hanging) / UP_ROWS
            : fit.clientHeight / 7.7,
          70,
        ) * keep.current.share,
      );
      // only when it changes: measured every render, not repainted
      if (size !== t && (exact === true || size !== t + 1)) {
        page.setProperty("--t", `${size}px`);
      }
    };
    const observer = new ResizeObserver(resize);
    observer.observe(fit);
    const share = (e) => {
      keep.current.share = e.detail;
      resize(true);
    };
    fit.addEventListener("tileshare", share);
    return () => {
      observer.disconnect();
      fit.removeEventListener("tileshare", share);
    };
  });
  useLayoutEffect(
    () => () => document.documentElement.style.removeProperty("--t"),
    [],
  );
  return ref;
}

// The draw pile sits in the middle of a table with room for it and a
// couple of rows of melds (3.5 tiles tall: desktops and tablets, not
// phones), until what's on the table needs the room: the melds would have
// to shrink, or the invite doesn't fit beside it. Then it moves to the
// left, where phones keep it, until the next deal.
function usePileAside(deal) {
  const ref = useRef(null);
  const up = useUpright();
  const [small, setSmall] = useState(false);
  // the deal whose table filled up
  const [fullIn, setFullIn] = useState(null);
  const aside = !up && (small || fullIn === deal);
  useLayoutEffect(() => {
    const table = ref.current;
    const check = () => {
      const t = parseFloat(
        document.documentElement.style.getPropertyValue("--t"),
      );
      setSmall(table.clientHeight < 3.5 * t);
      if (aside) return;
      // the melds' scale (AmericanoTable.jsx), 1 while they fit as they are
      const fit = table
        .querySelector(".melds")
        ?.style.getPropertyValue("--fit");
      if (Number(fit || 1) < 1 || table.scrollHeight > table.clientHeight) {
        setFullIn(deal);
      }
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(table);
    return () => observer.disconnect();
  });
  return [ref, aside];
}

// Under a free seat its buttons hang out of the row, and the head keeps room
// for them (rack.css): a pile on the table can rise into that room, beside
// them, up to its own height; --rise is what the room gives up (the melds
// under it rise too). The pile keeps to the middle, or slides to the nearest
// place along the table that none of the buttons is over (a free seat in the
// middle gives it a side); with none, it stays under them. Decided on where
// they are across the table, never down it, so it can't change its mind.
function useHangRise(fit) {
  useLayoutEffect(() => {
    const box = fit.current;
    const head = box.querySelector(".head");
    const set = () => {
      head.style.removeProperty("--rise");
      const draw = box.querySelector(".center > .draw");
      if (draw) draw.style.translate = "";
      const buttons = [...head.querySelectorAll(".others .badges button")];
      if (!draw || !buttons.length || !matchMedia(UPRIGHT).matches) return;
      const t = parseFloat(
        document.documentElement.style.getPropertyValue("--t"),
      );
      const pile = draw.getBoundingClientRect();
      const row = head.getBoundingClientRect();
      // where its left edge may be: in the table, its count's overhang inside
      const lo = row.left + 12;
      const hi = row.right - pile.width;
      const blocked = buttons.map((e) => {
        const r = e.getBoundingClientRect();
        return [r.left - 8, r.right + 8];
      });
      const clear = (p) =>
        p >= lo &&
        p <= hi &&
        blocked.every(
          ([from, to]) => p + pile.width <= from + 0.5 || p >= to - 0.5,
        );
      const place = [
        pile.left,
        lo,
        hi,
        ...blocked.flatMap(([from, to]) => [to, from - pile.width]),
      ]
        .filter(clear)
        .sort((a, b) => Math.abs(a - pile.left) - Math.abs(b - pile.left))[0];
      if (place === undefined) return;
      // what the room holds over the head's own padding (not a number before
      // the first size is set)
      const room = parseFloat(getComputedStyle(head).paddingBottom) - t * 0.24;
      const rise = Math.min(room, pile.height + t * 0.3);
      if (!(rise > 0)) return;
      head.style.setProperty("--rise", `${rise}px`);
      if (place !== pile.left)
        draw.style.translate = `${place - pile.left}px 0`;
    };
    set();
    const observer = new ResizeObserver(set);
    observer.observe(head);
    return () => observer.disconnect();
  });
}

// The side column stays clear of your rack, its name tab (taller while you
// watch: Sit and a bot) and discard pile (its count too): on a phone on its side the table is short, and the column's lines
// (a claim, a message, how the round finished) can outgrow it. It rises
// into the corner above it where the seats along the top leave that free
// (fewer seats than the most), its bottom kept where it is so its button
// stays put, and shrinks only past that, while the tiles in play keep their
// size. Measured every render, like usePileAside: what it shows changes
// with every move. Only read, in the layout usePileAside has just had
// worked out, unless it's moved: then measured again in its place.
function useSideFit() {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const side = ref.current;
    const board = side.closest(".board");
    const fit = () => {
      if (side.style.zoom || side.style.marginTop || side.style.marginBottom) {
        side.style.zoom = side.style.marginTop = side.style.alignSelf = "";
        side.style.marginBottom = "";
      }
      const t = parseFloat(
        document.documentElement.style.getPropertyValue("--t"),
      );
      // only what's under what it holds counts: upright it spans the
      // table, its buttons in the middle, the piles at the ends
      const held = [...side.children]
        .map((e) => e.getBoundingClientRect())
        .filter((b) => b.width);
      if (!held.length) return;
      const left = Math.min(...held.map((b) => b.left));
      const right = Math.max(...held.map((b) => b.right));
      const under = board.querySelectorAll(
        ".foot > .playerName, .foot > .rack, .foot > .rack ~ .discardPile, .foot > .rack ~ .discardPile .count",
      );
      const floor =
        Math.min(
          ...[...under]
            .map((e) => e.getBoundingClientRect())
            .filter((b) => b.width && b.right > left && b.left < right)
            .map((b) => b.top),
        ) -
        t * 0.1;
      const r = side.getBoundingClientRect();
      // upright it is the table's last row, its foot pulled down over the
      // free space above your tab (a negative margin: the melds keep only
      // what its lines need past that); not once the round is over: your tab
      // is gone then, and the hands rise from the rack to where the column
      // ends (Rack.jsx's Hands)
      if (matchMedia(UPRIGHT).matches) {
        const over = board.querySelector(".rack > .hands");
        const pull = Math.min(0, r.bottom - floor);
        side.style.marginBottom = over ? "" : `${Math.max(-r.height, pull)}px`;
        return;
      }
      if (r.bottom <= floor) return;
      // the corner: up to the board's padding, or to what's along the top
      // over the column (a seat, a pile, a badge)
      const above = [...board.querySelectorAll(".head *")]
        .map((e) => e.getBoundingClientRect())
        .filter((b) => b.width && b.right > r.left && b.left < r.right);
      const ceiling = Math.min(
        r.top,
        Math.max(
          board.getBoundingClientRect().top +
            parseFloat(getComputedStyle(board).paddingTop),
          ...above.map((b) => b.bottom + t * 0.1),
        ),
      );
      // as high as it needs, as small as it then must
      const zoom = Math.min(1, (floor - ceiling) / r.height);
      const rise = Math.min(r.top - ceiling, r.bottom - floor);
      if (zoom < 1) side.style.zoom = zoom;
      if (rise > 0) {
        side.style.alignSelf = "start";
        // a zoomed column's margin is zoomed with it
        side.style.marginTop = `${-rise / zoom}px`;
      }
    };
    fit();
    // the table's size, not the column's: moving it would resize what it
    // watches
    const observer = new ResizeObserver(fit);
    observer.observe(side.parentElement);
    return () => observer.disconnect();
  });
  return ref;
}

// the draw pile as a stack, its count, and the indicator beside it
function DrawPile() {
  const {
    okeyState,
    me,
    nextDrawTile,
    finishGame,
    isMyTurn,
    drawTile,
    heldDraw,
    unhold,
    myHand,
  } = useContext(OkeyContext);
  // D draws, as dragging the top tile to your rack does, to the slot Take
  // uses; while that draw waits out the others' time to call, D takes it
  // back, as T does a take
  const slot = me ? freeSlot(myHand(me), lineOf(okeyState, me)) : -1;
  const draw =
    heldDraw?.tile.source === "draw-pile"
      ? unhold
      : me &&
        !heldDraw &&
        nextDrawTile &&
        slot >= 0 &&
        isMyTurn() &&
        !okeyState.drawn &&
        (() => drawTile(me, nextDrawTile, slot, true));
  useKey("d", draw);
  return (
    <div className="draw">
      <Slot
        className="stack"
        showBorder
        tile={nextDrawTile}
        type="DRAW"
        onDrop={finishGame}
      />
      {draw && <kbd>D</kbd>}
      <span className="count">{okeyState.drawPile.length}</span>
      {okeyState.okeyTile && (
        <Tile className="indicator" tile={okeyState.okeyTile} disabled />
      )}
      {/* the tile someone finished with */}
      {okeyState.finishTile && (
        <Tile className="thrown" tile={okeyState.finishTile} disabled />
      )}
    </div>
  );
}

// the next step: a game to start, a new pile once it runs out (classic),
// the next round, a new game once it's over (Reset, New Game mid-game and
// ending a game whose pile ran out live in the table menu)
function NextStep() {
  const { okeyState, me, together, check, act } = useContext(OkeyContext);
  // a ready check (⋯): no next step till it's over, its Ready on the felt
  // (Board); the lobby's settings stay, its Start refused meanwhile
  if (check.open && okeyState.gameState !== "start") return null;
  switch (okeyState.gameState) {
    case "start":
      return <Lobby />;
    case "play": {
      // the pile ran out (reshuffle): before drawing, play on
      if (pileOut(okeyState, me)) {
        return (
          <button onClick={() => act(okey.shuffleDiscards, me)}>
            {t("Shuffle and play on")}
          </button>
        );
      }
      // no button for opening: picked tiles are dragged onto the melds
      // (Melds), a discard onto the rack, the pile tapped to take it
      return null;
    }
    // pressed by every player while the room waits for everyone (together)
    case "roundEnd":
    case "finish":
      return (
        together.press && (
          <button
            aria-pressed={together.waits ? together.pressed : undefined}
            onClick={together.press}
          >
            {t(okeyState.gameState === "finish" ? "New Game" : "Next Round")}
          </button>
        )
      );
    default:
      return null;
  }
}

// what's on the table: the melds (left as they are when the round ends),
// before a game a way to bring the others; and the draw pile, while it's
// in the middle
function OnTheTable({ pile }) {
  const { okeyState } = useContext(OkeyContext);
  if (okeyState.gameState === "start") {
    return (
      <>
        {pile}
        <button
          onClick={() =>
            navigator.clipboard
              ?.writeText(window.location.href)
              .then(() => toast.success(t("Copied!")))
              .catch(() => toast(t("Couldn't copy")))
          }
        >
          {t("Copy invite link")}
        </button>
      </>
    );
  }
  return (
    <>
      {pile}
      {okeyState.gameState !== "start" && <Melds underPile={!!pile} />}
    </>
  );
}

// One layout for every screen, only the size changes. Across the top: the
// site's buttons (index.css) and the game's at the two ends, the other
// players in seat order between them, each pile between the player who
// throws to it and the one who takes from it. The table: the draw pile in
// the middle or, once the table fills, on the left (usePileAside); where
// the round stands (once it's over, how it finished) and the next step on
// the right. Along the bottom: the pile you take from, your rack (every
// hand once the round ends), the pile you throw to.
// what a press on the table works instead of the felt under it
const CONTROLS =
  ".tile, button, input, label, a, details, select, textarea, .dialog-backdrop, .glass";

// Picking your tiles from anywhere on the table off the tiles and
// controls: a tap drops the pick and lets El aç go; a box drawn picks
// the tiles of your rack it touches instead (their slots: a tile lifts
// once picked, its slot stays put). One finger draws it; the browser
// doesn't pan under it (rack.css).
function useTablePick() {
  const { okeyState, me, myHand, select, unselectAll } =
    useContext(OkeyContext);
  const [box, setBox] = useState(null);
  const from = useRef(null);
  // where a tap would have to end: what it pressed, until a box is drawn
  const pressed = useRef(null);
  const hand = me && !ended(okeyState) ? myHand(me) : [];
  function onPointerDown(e) {
    pressed.current = e.target;
    const off = e.isPrimary && e.button === 0 && !e.target.closest(CONTROLS);
    from.current =
      off && hand.some(Boolean) ? { x: e.clientX, y: e.clientY } : null;
  }
  function onPointerMove(e) {
    const { clientX: x, clientY: y } = e;
    const start = from.current;
    if (!start || (!box && Math.hypot(x - start.x, y - start.y) <= SLOP)) {
      return;
    }
    // drawing: no tap, and the click at its end goes to the table, not
    // what's under it
    if (!box) {
      e.currentTarget.setPointerCapture(e.pointerId);
      pressed.current = null;
    }
    const [left, right] = [Math.min(start.x, x), Math.max(start.x, x)];
    const [top, bottom] = [Math.min(start.y, y), Math.max(start.y, y)];
    setBox({ left, top, width: right - left, height: bottom - top });
    const tiles = document.querySelectorAll(".rack .slot > .tile");
    select(
      [...tiles]
        .filter((el) => {
          const r = el.parentElement.getBoundingClientRect();
          return (
            r.left < right && r.right > left && r.top < bottom && r.bottom > top
          );
        })
        .map((el) => el.dataset.tileId)
        .filter((id) => hand.some((t) => t?.id === id)),
    );
  }
  function end() {
    from.current = null;
    pressed.current = null;
    setBox(null);
  }
  // let go where it was pressed, no box drawn: a tap. Not a click: Linux
  // Chrome (the e2e's) sent none after a finger tap on the felt.
  function onPointerUp(e) {
    const tap = e.target === pressed.current && !e.target.closest(CONTROLS);
    end();
    if (tap) unselectAll();
  }
  return [
    box && <div className="lasso" style={box} />,
    { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: end },
  ];
}

function Board() {
  const { okeyState, me, knock, check } = useContext(OkeyContext);
  // you first, then round the table: right, across, left
  const players = tableSeats(okeyState);
  const myIndex = players.findIndex((p) => p.id === me);
  const [mine, ...rest] =
    myIndex !== -1
      ? [...players.slice(myIndex), ...players.slice(0, myIndex)]
      : players;
  // left to right: the one before you first
  const others = rest.reverse();
  // your own rack's rows set the tiles' size (rowOf)
  const fit = useTileSize(rowOf(okeyState, me) + 3.8, okeyState.deal);
  useHangRise(fit);
  const [table, pileAside] = usePileAside(okeyState.deal);
  const side = useSideFit();
  useMoves();
  // on the felt, off anything to pick up or press, and the racks
  const onKnock = useKnockTaps(
    knock,
    (el) => !el.closest(`${CONTROLS}, .rack`),
  );
  const [lasso, pick] = useTablePick();
  const { hints } = useKeyHints();
  const up = useUpright();
  const seats = (
    <div className="others">
      {others.map((player, i) => (
        <Fragment key={player.id}>
          <Seat player={player.id} />
          {/* the next one along throws to this one */}
          {others[i + 1] && <DiscardPile player={others[i + 1].id} small />}
        </Fragment>
      ))}
    </div>
  );
  return (
    <div className="fit" ref={fit}>
      <div
        // the keys' keycaps hidden from the table menu
        className={hints ? "board" : "board no-keys"}
        {...pick}
        onPointerDown={(e) => {
          onKnock(e);
          pick.onPointerDown(e);
        }}
      >
        {lasso}
        <GlassDefs />
        {/* the site's buttons and the table's at the ends of the top
            (TopRow), the others between them; upright the round's there,
            the others on a row of their own under it */}
        <div className="head">
          <TopRow
            end={
              <>
                <TableMenu />
                {/* in the lobby too: the next game's rounds */}
                <Scores />
              </>
            }
          >
            {up ? (
              <div className="round">
                <RoundWhat />
              </div>
            ) : (
              seats
            )}
          </TopRow>
          {up && seats}
        </div>
        <div className="middle">
          <div className="left">{pileAside && <DrawPile />}</div>
          <div className="center" ref={table} data-middle="">
            <OnTheTable pile={!pileAside && <DrawPile />} />
            {/* a ready check (⋯): on the felt, clear of your rack */}
            <ReadyCheck
              check={check}
              name={(id) => {
                const p = okeyState.players.find((p) => p.id === id);
                return p?.user?.name ?? p?.awayName;
              }}
            />
          </div>
          <div className="side" ref={side}>
            <RoundInfo />
            <LastTurn />
            <NextStep />
          </div>
        </div>
        <div className="foot">
          {others[0] && <DiscardPile player={others[0].id} />}
          <Rack player={mine.id} hands={[mine, ...others].map((p) => p.id)} />
          <DiscardPile player={mine.id} />
        </div>
      </div>
    </div>
  );
}

export default Board;
