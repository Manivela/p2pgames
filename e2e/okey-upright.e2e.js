import { expect, test } from "./test";

// Okey on a phone held upright (390×660, the upright project): a row of
// the rack wraps in two, seven tiles to a line, the piles over its ends
// and the buttons in a row along the top (rack.css)

const table = (page, name, ...args) =>
  page.evaluate(
    async ([name, args]) => (await import("/e2e/table.js"))[name](...args),
    [name, args],
  );
const FITS = { overlaps: [], offscreen: [] };

// seated in a fresh room, Sit tapped past the bot beside it: the lobby's
// seats are as wide as the tiles allow
async function sitDown(page) {
  const room = `e2e-${Math.random().toString(36).slice(2, 10)}`;
  await page.addInitScript(() => localStorage.removeItem("user"));
  await page.goto(`/${room}/okey`);
  await page.evaluate((r) => sessionStorage.setItem("alone", r), room);
  await page.getByRole("textbox").fill("Ayşe");
  await page.getByRole("button", { name: /^(Go|Gir)$/ }).click();
  await page
    .locator(".playerName", { hasText: /(Player|Oyuncu) 1(?!\d)/ })
    .getByRole("button", { name: /^(Sit|Otur)$/ })
    .click();
}

// every button a finger taps is 44px each way, a free seat's Sit and bot too;
// the five along the top 40, for the round's rule between them
async function tapsAre44(page) {
  const small = await page.evaluate(() =>
    [...document.querySelectorAll("button, summary, select")]
      .map((e) => [e.textContent.trim(), e.getBoundingClientRect(), e])
      .filter(([, r, e]) => {
        const least = e.closest(".top-row") ? 39.5 : 43.5;
        return r.width && (r.width < least || r.height < least);
      })
      .map(([name, r]) => `${name}: ${r.width}×${r.height}`),
  );
  expect(small).toEqual([]);
}

const upright = (info) =>
  test.skip(info.project.name !== "upright", "a phone held upright");

test("upright: the lobby fits, every tap 44px, Sit and bot beside each other", async ({
  page,
}, info) => {
  upright(info);
  await sitDown(page);
  expect(await table(page, "check")).toEqual(FITS);
  await tapsAre44(page);
  await expect(page).toHaveScreenshot("lobby.png");
});

test("upright: in play, with melds, and once the round is over", async ({
  page,
}, info) => {
  upright(info);
  await sitDown(page);
  await table(page, "start", 4);
  await table(page, "toMyTurn", false);
  const tile = () =>
    page.evaluate(() =>
      parseFloat(document.documentElement.style.getPropertyValue("--t")),
    );
  expect(await tile()).toBeGreaterThanOrEqual(35);
  // Take is dragged instead, and no El aç button: picked tiles go on the melds
  await expect(page.locator(".discardPile .take").first()).toBeHidden();
  await expect(page.locator("button[aria-pressed]")).toHaveCount(0);
  expect(await table(page, "check")).toEqual(FITS);
  await tapsAre44(page);
  await expect(page).toHaveScreenshot("turn.png");
  await table(page, "toMyTurn");
  await table(page, "openKut");
  expect(await table(page, "check")).toEqual(FITS);
  await tapsAre44(page);
  await expect(page).toHaveScreenshot("opened.png");
  await table(page, "playToEnd");
  await expect(page.locator(".rack .hands [data-hand]")).toHaveCount(4);
  expect(await table(page, "check", [".scores"])).toEqual(FITS);
  await expect(page).toHaveScreenshot("round-end.png");
});

test("upright: 101's thirty slots run on in lines of ten", async ({
  page,
}, info) => {
  upright(info);
  await sitDown(page);
  await table(page, "start", 4, "101");
  expect(await table(page, "check")).toEqual(FITS);
  await expect(page).toHaveScreenshot("101.png");
});

test("upright: eight at a table fit, the seats on two lines", async ({
  page,
}, info) => {
  upright(info);
  await sitDown(page);
  await table(page, "start", 8, "americano", { seats: 8, tileSets: 4 });
  await table(page, "toMyTurn");
  expect(await table(page, "check")).toEqual(FITS);
  await expect(page).toHaveScreenshot("eight.png");
});

// rows of 13: 26 slots in three lines of nine leave a cell empty at the end
// of the rack: a tile let go there lands in the last slot, which reaches
// over it
test("upright: a tile let go at the very end of the rack lands in the last slot", async ({
  page,
}, info) => {
  upright(info);
  await sitDown(page);
  await table(page, "start", 4, "americano", { rowSlots: 13 });
  const rack = page.locator(".rack:not(.mini)").first();
  const hand = () =>
    page.evaluate(() => window.okey.get().players[0].hand.map((t) => t?.id));
  const [tile] = await hand();
  const from = await rack.locator(".top > *").nth(0).boundingBox();
  const last = await rack.locator(".bottom > *").nth(12).boundingBox();
  // the right half of the last slot: the empty cell's
  const x = last.x + last.width - 10;
  const y = last.y + last.height / 2;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 8 });
  await page.waitForTimeout(100);
  await page.mouse.move(x, y + 1);
  await page.mouse.up();
  await expect.poll(async () => (await hand())[25]).toBe(tile);
});

// the melds of every length (a run of 13 is wider than the band at full
// size and can't wrap): all shrink to show whole, none cut off at a side
test("upright: melds of every length show whole, the widest run too", async ({
  page,
}, info) => {
  upright(info);
  await sitDown(page);
  await table(page, "start", 4);
  await table(page, "toMyTurn");
  await table(page, "varied", 3);
  // the tiles settle into place, as the animation ends
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.querySelectorAll(".meld")].every((e) => {
          const r = e.getBoundingClientRect();
          return r.left >= 0 && r.right <= innerWidth;
        }),
      ),
    )
    .toBe(true);
});

test("upright: a crowded table finished in six steps, the short hands in fewer lines", async ({
  page,
}, info) => {
  upright(info);
  await sitDown(page);
  await table(page, "start", 4);
  // the crowded table settles at its tile size before the round ends
  await page.evaluate(() => window.okey.worst("waiting"));
  await page.waitForTimeout(1500);
  await page.evaluate(async () => {
    const g = await import("/src/Components/Okey/okey.js");
    const s = window.okey.get();
    const id = s.currentPlayer;
    const last = s.players.find((p) => p.id === id).hand.findLast(Boolean);
    const players = s.players.map((p) =>
      p.id === id
        ? { ...p, hand: p.hand.map((t) => (t?.id === last.id ? t : null)) }
        : p,
    );
    const done = g.finishGame({ ...s, players }, id, last, Infinity);
    // six steps in the last turn, as a long one goes
    const tiles = done.melds.flatMap((m) => m.tiles.map((t) => t.id));
    const moves = ["drew", "opened", "laid", "added", "swapped", "finished"];
    window.okey.set({
      ...done,
      turnMoves: moves.map((move, i) => ({
        move,
        by: id,
        tiles: [tiles[i * 5]],
      })),
    });
  });
  await expect(page.locator(".rack .hands [data-hand]")).toHaveCount(3);
  // tiles nearly as big as the table's, not shrunk for a line a short hand
  // never fills
  const hand = await page.evaluate(() =>
    parseFloat(
      document.querySelector(".hands").style.getPropertyValue("--hand-t"),
    ),
  );
  const tile = await page.evaluate(() =>
    parseFloat(document.documentElement.style.getPropertyValue("--t")),
  );
  expect(hand).toBeGreaterThanOrEqual(Math.floor(tile * 0.9));
  expect(hand).toBeLessThanOrEqual(tile);
  expect(await table(page, "check")).toEqual(FITS);
  await expect(page).toHaveScreenshot("finished.png");
});
