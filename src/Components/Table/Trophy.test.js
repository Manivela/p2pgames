import { assert, test } from "vitest";
import { prize } from "./Trophy";

const all = (score) => score.map((_, s) => prize(score, s));

test("four: trophies for the first three, the tea for the last", () => {
  assert.deepEqual(all([11, 1, 7, 0]), [1, 3, 2, "tea"]);
});

test("ties share a place; tied last both buy the tea", () => {
  assert.deepEqual(all([9, 9, 4, 2]), [1, 1, 3, "tea"]);
  assert.deepEqual(all([10, 5, 3, 3]), [1, 2, "tea", "tea"]);
});

test("fewer seats: the last still buys the tea", () => {
  assert.deepEqual(all([6, 2, 4]), [1, "tea", 2]);
  assert.deepEqual(all([3, 8]), ["tea", 1]);
});

test("everyone level: all first, no tea", () => {
  assert.deepEqual(all([5, 5, 5, 5]), [1, 1, 1, 1]);
});
