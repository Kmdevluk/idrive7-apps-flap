'use strict';
// Comfort -> Adaptive -> Comfort -> flap toggle (drive_flap.js)
const assert = require('assert');
const { DriveFlap, isAdaptive, WINDOW_MS } = require('../../apps/live_adjustments/drive_flap');

let n = 0;
const ok = (name, fn) => Promise.resolve().then(fn).then(() => { n++; console.log('ok   ' + name); }, (e) => { console.log('FAIL ' + name + ' :: ' + e.message); process.exitCode = 1; });
const tick = () => new Promise((r) => setImmediate(r));
const lines = [];
const log = { info: (m) => lines.push(m), warn() {}, error() {} };

function rig(setting) {
    let t = 1000, fired = 0;
    const d = new DriveFlap({ fire: () => { fired++; }, get: () => setting === undefined ? 'on' : setting, log, now: () => t });
    return { d, fired: () => fired, at: (ms) => { t = 1000 + ms; } };
}
const COMFORT = 4, SPORT = 1, ECO = 7, ADAPTIVE = 10;

(async () => {
    await ok('isAdaptive: number and name', () => {
        assert(isAdaptive(10)); assert(isAdaptive('ADAPTIVE')); assert(isAdaptive('Adaptive'));
        assert(!isAdaptive(4)); assert(!isAdaptive(null)); assert(!isAdaptive('COMFORT'));
    });
    await ok('Comfort - Adaptive - Comfort within the window: one toggle', async () => {
        const r = rig();
        r.d.onMode(COMFORT); r.at(500); r.d.onMode(ADAPTIVE); r.at(1500);
        assert.strictEqual(r.d.onMode(COMFORT), true);
        await tick(); assert.strictEqual(r.fired(), 1);
    });
    await ok('works with names too', async () => {
        const r = rig();
        r.d.onMode('COMFORT'); r.d.onMode('ADAPTIVE'); r.at(800); r.d.onMode('COMFORT');
        await tick(); assert.strictEqual(r.fired(), 1);
    });
    await ok('too slow: no toggle', async () => {
        const r = rig();
        r.d.onMode(COMFORT); r.d.onMode(ADAPTIVE); r.at(WINDOW_MS + 1); r.d.onMode(COMFORT);
        await tick(); assert.strictEqual(r.fired(), 0);
    });
    await ok('Adaptive then another mode: no toggle, that mode is the new base', async () => {
        const r = rig();
        r.d.onMode(COMFORT); r.d.onMode(ADAPTIVE); r.at(500); r.d.onMode(SPORT);
        await tick(); assert.strictEqual(r.fired(), 0);
        r.d.onMode(ADAPTIVE); r.at(900); r.d.onMode(SPORT);
        await tick(); assert.strictEqual(r.fired(), 1);
    });
    await ok('plain Comfort - Sport - Comfort never toggles', async () => {
        const r = rig();
        r.d.onMode(COMFORT); r.d.onMode(SPORT); r.d.onMode(COMFORT); r.d.onMode(ECO); r.d.onMode(COMFORT);
        await tick(); assert.strictEqual(r.fired(), 0);
    });
    await ok('the first value only sets the base; Adaptive first: nothing', async () => {
        const r = rig();
        r.d.onMode(ADAPTIVE); r.at(300); r.d.onMode(COMFORT);
        await tick(); assert.strictEqual(r.fired(), 0);
    });
    await ok('the same value twice is ignored (and does not break the sequence)', async () => {
        const r = rig();
        r.d.onMode(COMFORT); r.d.onMode(COMFORT); r.d.onMode(ADAPTIVE); r.d.onMode(ADAPTIVE); r.at(700); r.d.onMode(COMFORT);
        await tick(); assert.strictEqual(r.fired(), 1);
    });
    await ok('setting off: logs the mode, never toggles', async () => {
        const r = rig('off'); lines.length = 0;
        r.d.onMode(COMFORT); r.d.onMode(ADAPTIVE); r.at(500); r.d.onMode(COMFORT);
        await tick(); assert.strictEqual(r.fired(), 0);
        assert(lines.some((l) => /drive mode 10/.test(l)), lines.join('|'));
    });
    await ok('two gestures in a row: two toggles', async () => {
        const r = rig();
        r.d.onMode(COMFORT);
        r.d.onMode(ADAPTIVE); r.at(500); r.d.onMode(COMFORT);
        r.at(3000); r.d.onMode(ADAPTIVE); r.at(3500); r.d.onMode(COMFORT);
        await tick(); assert.strictEqual(r.fired(), 2);
    });
    await ok('null / undefined are ignored', () => {
        const r = rig(); assert.strictEqual(r.d.onMode(null), false); assert.strictEqual(r.d.onMode(undefined), false);
    });
    console.log(n + ' checks done');
})();
