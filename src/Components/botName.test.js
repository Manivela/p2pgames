import { assert, test } from "vitest";
import { BOT_NAMES, botName, initial } from "./botName";

test("every bot name its own first letter", () => {
  const letters = BOT_NAMES.map(initial);
  assert.equal(new Set(letters).size, letters.length);
});

test("a face's letter: the first letter, a bot's 🤖 passed over", () => {
  assert.equal(initial("ayşe"), "A");
  assert.equal(initial("🤖 Muhtar"), "M");
  assert.equal(initial(""), "");
});

test("a bot's name starts with a letter no one in the room has", () => {
  const room = ["Ayşe", "Burak", "🤖 Cimri", undefined];
  for (let i = 0; i < 50; i++) {
    const name = botName(room);
    assert.match(name, /^🤖 /);
    assert.notInclude(["A", "B", "C"], initial(name));
  }
  // the first of those free, then the last
  assert.equal(
    botName(room, () => 0),
    "🤖 Çaycı",
  );
  assert.equal(
    botName(room, () => 0.999),
    "🤖 Zübük",
  );
});

test("every letter taken: a name no bot here has", () => {
  const room = [...BOT_NAMES.map((n) => `🤖 ${n}`).slice(1), "Ayşe"];
  assert.equal(
    botName(room, () => 0),
    "🤖 Abi",
  );
});
