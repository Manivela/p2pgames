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

// every button a finger taps is 44px each way, a free seat's Sit and bot too
async function tapsAre44(page) {
  const small = await page.evaluate(() =>
    [...document.querySelectorAll("button, summary, select")]
      .map((e) => [e.textContent.trim(), e.getBoundingClientRect()])
      .filter(([, r]) => r.width && (r.width < 43.5 || r.height < 43.5))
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
  await expect(page.locator(".discardPile .take")).toBeVisible();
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
