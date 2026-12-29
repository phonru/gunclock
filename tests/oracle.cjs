'use strict';

// Independent, exhaustive reference for small synthetic fields. Each complete
// assignment picks one integer duration per entrant, including tied readings.
const MAX_ENTRANTS = 64;
const MAX_COMBINATIONS = 20_000;

function ranks(arrays) {
  if (!Array.isArray(arrays)) throw new TypeError('Expected an array of entrants');
  if (arrays.length > MAX_ENTRANTS) throw new RangeError('Oracle supports at most 64 entrants');

  let combinations = 1;
  for (const choices of arrays) {
    if (!Array.isArray(choices) || !choices.length) {
      throw new TypeError('Each entrant needs at least one candidate');
    }
    combinations *= choices.length;
    if (combinations > MAX_COMBINATIONS) throw new RangeError('Oracle exceeds 20000 combinations');
    for (const ms of choices) {
      if (!Number.isSafeInteger(ms)) throw new TypeError('Expected safe integer milliseconds');
    }
  }

  const selected = new Array(arrays.length);
  const results = arrays.map(() => new Set());

  function visit(i) {
    if (i < arrays.length) {
      for (const ms of arrays[i]) {
        selected[i] = ms;
        visit(i + 1);
      }
      return;
    }
    // The first position of a tied value in the sorted field is its rank.
    const ordered = [...selected].sort((a, b) => a - b);
    selected.forEach((ms, j) => results[j].add(ordered.indexOf(ms) + 1));
  }

  visit(0);
  return results.map(set => [...set].sort((a, b) => a - b));
}

module.exports = { ranks };

if (require.main === module) {
  const assert = require('node:assert/strict');
  assert.deepEqual(ranks([]), []);
  assert.deepEqual(ranks([[42, 42]]), [[1]]);
  assert.deepEqual(ranks([[10], [10], [12]]), [[1], [1], [3]]);
  assert.deepEqual(ranks([[10, 40], [20], [20]]), [[1, 3], [1, 2], [1, 2]]);
  assert.deepEqual(ranks([
    [2530150, 2280150], [2290050], [2300000, 2500000], [2290050, 2520100]
  ]), [[1, 4], [1, 2], [2, 3, 4], [1, 2, 3, 4]]);
  assert.deepEqual(ranks([[11, 2, 0], ...Array.from({ length: 10 }, (_, i) => [i + 1])])[0],
    [1, 2, 11]);
  assert.throws(() => ranks([[]]), TypeError);
  assert.throws(() => ranks([[1.5]]), TypeError);
  assert.throws(() => ranks([[Number.MAX_SAFE_INTEGER + 1]]), TypeError);
  assert.throws(() => ranks(Array(15).fill([1, 2])), RangeError);
  assert.throws(() => ranks(Array(65).fill([1])), RangeError);
  console.log('Oracle passed 6 rank examples and 5 input checks.');
}
