const assert = require('node:assert/strict');

global.window = global;
require('./plate.js');

const plate = new Plate();
const frequencies = [
    plate.freqHz(1, 8),
    plate.freqHz(8, 1),
    plate.freqHz(4, 7),
    plate.freqHz(7, 4)
];

for (const frequency of frequencies) {
    assert.ok(Math.abs(frequency - 1732) < 1, `expected ~1732 Hz, got ${frequency}`);
}
assert.ok(frequencies.every(frequency => frequency === frequencies[0]), 'degenerate mode frequencies must match');

plate.update(0.25, { manual: [{ m: 1, n: 8, c: 0.6 }, { m: 4, n: 7, c: 0.8 }] });
assert.ok(Math.abs(plate.re[plate.index(1, 8)] / plate.re[plate.index(4, 7)] - 0.75) < 1e-12);

const legacyPlate = new Plate();
legacyPlate.update(0.25, { manual: { m: 4, n: 7, a: 0.6, b: 0.8 } });
assert.ok(legacyPlate.re[legacyPlate.index(4, 7)] > 0);
assert.ok(legacyPlate.re[legacyPlate.index(7, 4)] > 0);

console.log(`Plate modes verified at ${frequencies[0].toFixed(2)} Hz.`);
