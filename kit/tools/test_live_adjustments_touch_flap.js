'use strict';
// touch a controller button 5 s -> flap toggle (touch_flap.js)
const assert = require('assert');
const { TouchFlap, HOLD_MS } = require('../../apps/live_adjustments/touch_flap');
let n = 0;
const ok = (name, fn) => Promise.resolve().then(fn).then(() => { n++; console.log('ok   ' + name); }, (e) => { console.log('FAIL ' + name + ' :: ' + e.message); process.exitCode = 1; });
const tick = () => new Promise((r) => setImmediate(r));
const NONE = 'KEINE_BETAETIGUNG', TOUCH = 'TASTE_BERUEHRT__S__ANGENAEHERT__VORHALT', TOUCH2 = 'TASTE_BERUEHRT_ANGENAEHERT_VORHALT';
const SHORT = 'TASTE_KURZ_GEDRUECKT', LONG = 'TASTE_LANG_GEDRUECKT';
function rig(button) {
    let now = 0, fired = 0, setting = button === undefined ? '3' : button; const timers = [];
    const t = new TouchFlap({ fire: () => { fired++; }, get: () => setting, log: { info() {}, warn() {}, error() {} },
        setTimer: (f, ms) => { const x = { f, at: now + ms, dead: false }; timers.push(x); return x; }, clearTimer: (x) => { x.dead = true; } });
    const adv = (ms) => { now += ms; timers.filter((x) => !x.dead && x.at <= now).forEach((x) => { x.dead = true; x.f(); }); };
    const v = (s, k) => { const o = {}; for (let i = 1; i <= 8; i++) o['frontOperationButton' + i] = NONE; o['frontOperationButton' + (k || 3)] = s; return o; };
    return { t, fired: () => fired, adv, v, set: (x) => { setting = x; }, timers };
}
(async () => {
    await ok('touch for 5 s fires once', async () => {
        const r = rig(); r.t.onButtons(r.v(TOUCH)); r.adv(HOLD_MS - 1); await tick(); assert.strictEqual(r.fired(), 0);
        r.adv(1); await tick(); assert.strictEqual(r.fired(), 1);
    });
    await ok('both spellings of touched count', async () => {
        const r = rig(); r.t.onButtons(r.v(TOUCH2)); r.adv(HOLD_MS); await tick(); assert.strictEqual(r.fired(), 1);
    });
    await ok('finger off before 5 s: nothing', async () => {
        const r = rig(); r.t.onButtons(r.v(TOUCH)); r.adv(3000); r.t.onButtons(r.v(NONE)); r.adv(5000); await tick();
        assert.strictEqual(r.fired(), 0);
    });
    await ok('a press stops it, also with the finger staying on (touched again after the press)', async () => {
        const r = rig(); r.t.onButtons(r.v(TOUCH)); r.adv(1000); r.t.onButtons(r.v(SHORT)); r.t.onButtons(r.v(TOUCH)); r.adv(9000); await tick();
        assert.strictEqual(r.fired(), 0);
        r.t.onButtons(r.v(NONE)); r.t.onButtons(r.v(TOUCH)); r.adv(HOLD_MS); await tick(); assert.strictEqual(r.fired(), 1);
    });
    await ok('a long press never switches', async () => {
        const r = rig(); r.t.onButtons(r.v(TOUCH)); r.t.onButtons(r.v(SHORT)); r.t.onButtons(r.v(LONG)); r.adv(20000); await tick();
        assert.strictEqual(r.fired(), 0);
    });
    await ok('one touch switches once, the finger has to leave first', async () => {
        const r = rig(); r.t.onButtons(r.v(TOUCH)); r.adv(HOLD_MS); r.t.onButtons(r.v(TOUCH2)); r.adv(20000); await tick();
        assert.strictEqual(r.fired(), 1);
        r.t.onButtons(r.v(NONE)); r.t.onButtons(r.v(TOUCH)); r.adv(HOLD_MS); await tick(); assert.strictEqual(r.fired(), 2);
    });
    await ok('other buttons are ignored', async () => {
        const r = rig(); r.t.onButtons(r.v(TOUCH, 4)); r.adv(HOLD_MS + 1000); await tick(); assert.strictEqual(r.fired(), 0);
    });
    await ok('setting off: nothing, no timer', async () => {
        const r = rig('off'); r.t.onButtons(r.v(TOUCH)); r.adv(HOLD_MS + 1000); await tick(); assert.strictEqual(r.fired(), 0);
        assert(r.timers.length === 0);
    });
    await ok('setting switched off while touching: stops', async () => {
        const r = rig(); r.t.onButtons(r.v(TOUCH)); r.adv(2000); r.set('off'); r.t.onButtons(r.v(TOUCH)); r.adv(9000); await tick();
        assert.strictEqual(r.fired(), 0);
    });
    await ok('another button chosen while touching: starts over for that one', async () => {
        const r = rig('3'); r.t.onButtons(r.v(TOUCH, 3)); r.adv(2000); r.set('4');
        const w = r.v(NONE); w.frontOperationButton3 = TOUCH; w.frontOperationButton4 = TOUCH; r.t.onButtons(w); r.adv(4000); await tick();
        assert.strictEqual(r.fired(), 0); r.adv(1000); await tick(); assert.strictEqual(r.fired(), 1);
    });
    await ok('unknown value or missing struct: finger off', async () => {
        const r = rig(); r.t.onButtons(r.v(TOUCH)); r.t.onButtons(null); r.adv(HOLD_MS * 2); await tick(); assert.strictEqual(r.fired(), 0);
    });
    console.log(n + ' checks done');
})();
