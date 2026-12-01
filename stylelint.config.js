// The CSS's rules (npm run lint). Layout flows: a box takes its place in
// its parent's grid or flex cell, sized by its content and the room it's
// given. Every size is a token (src/tokens.css), named for its job, its
// reason beside it. Two layouts: wide, and upright (UPRIGHT, constants.js).
// No check is switched off to pass it (ignoreDisables).

const lengths = [
  ...["px", "rem", "em", "ex", "ch", "lh", "rlh"],
  ...["vw", "vh", "vi", "vb", "vmin", "vmax"],
  ...["svw", "svh", "lvw", "lvh", "dvw", "dvh"],
  ...["cqw", "cqh", "cqi", "cqb", "cqmin", "cqmax"],
  ...["cm", "mm", "q", "in", "pt", "pc"],
];

// a fraction of a tile (calc(var(--t) * 0.17)) is a size too: a token;
// and a step in tiles (--s3, --tile-edge: plain numbers) is one only
// multiplied by the tile where it's used, alone the browser drops it
const fractions = [
  "/\\d*\\.\\d+\\s*\\*/",
  "/[*/]\\s*-?\\d*\\.\\d/",
  "/(?<!var\\(--t\\)\\s*\\*\\s*)var\\(--(s\\d|tile-edge)\\)/",
];

export default {
  ignoreDisables: true,
  // The CSS from before these rules, left as it is: a rule of it that
  // changes moves to a new file, under them.
  ignoreFiles: [
    "src/index.css",
    "src/Components/Backgammon/backgammon.css",
    "src/Components/Batak/batak.css",
    "src/Components/Cards/cards.css",
    "src/Components/Checkers/checkers.css",
    "src/Components/FourInARow/fourinarow.css",
    "src/Components/Go/go.css",
    "src/Components/Layer.css",
    "src/Components/menu.css",
    "src/Components/Okey/rack.css",
    "src/Components/Okey/slot.css",
    "src/Components/Okey/tile.css",
    "src/Components/ReadyCheck.css",
    "src/Components/saves.css",
    "src/Components/ScoreSheet.css",
    "src/Components/Stats/stats.css",
    "src/Components/Table/table.css",
    "src/Components/TicTacToe/tictactoe.css",
    "src/Components/TopRow.css",
  ],
  rules: {
    "declaration-property-value-disallowed-list": {
      // nothing put anywhere by position, but what floats (*.float.css)
      position: ["absolute", "relative", "fixed", "sticky"],
      "/.*/": fractions,
    },
    "unit-disallowed-list": [
      lengths,
      { ignoreMediaFeatureNames: { px: ["max-width"] } },
    ],
    "media-feature-name-allowed-list": [
      "orientation",
      "max-width",
      "prefers-color-scheme",
      "prefers-reduced-motion",
      "hover",
      "pointer",
    ],
    "media-feature-name-value-allowed-list": { "max-width": ["1100px"] },
  },
  overrides: [
    // the scales themselves
    {
      files: ["src/tokens.css"],
      rules: {
        "unit-disallowed-list": null,
        "declaration-property-value-disallowed-list": null,
      },
    },
    // What floats over the table or its rows, positioned (and the box it's
    // placed by): a menu, a popover, a dialog, a label, a drop zone, a
    // dragged or flying tile, what comes and goes (Take, Call!, Sit, the
    // badges, the tea glass) so its row never shifts, and a decoration drawn
    // past its box that takes no room (the name tab's corners). Only the
    // file's name is checked, so what's in one is for review to keep to
    // that (foot.float.css says so at its top). Sizes still tokens.
    {
      files: ["**/*.float.css"],
      rules: {
        "declaration-property-value-disallowed-list": { "/.*/": fractions },
      },
    },
  ],
};
