import { useSyncExternalStore } from "react";

export const colors = ["red", "black", "blue", "yellow"];
export const colorMap = {
  red: "#FF0000",
  black: "#000000",
  blue: "#1E90FF",
  yellow: "#FFA500",
};

export const ranks = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];

// a symbol per colour under the number, so no colour relies on hue alone
export const symbols = { red: "♥", black: "♠", blue: "♦", yellow: "♣" };

// one colour per seat, apart from the tiles' colours
export const seatColors = {
  1: "#00897b",
  2: "#7e57c2",
  3: "#e65100",
  4: "#d81b60",
  5: "#6d4c41",
  6: "#558b2f",
  7: "#3949ab",
  8: "#546e7a",
};

// a phone or tablet held upright (rack.css has the same query): the rack in three lines
// of ten, the piles over it and the buttons in a row along the top
export const UPRIGHT = "(orientation: portrait) and (max-width: 1100px)";
const upright = () => matchMedia(UPRIGHT).matches;
export const useUpright = () =>
  useSyncExternalStore((on) => {
    const q = matchMedia(UPRIGHT);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, upright);
