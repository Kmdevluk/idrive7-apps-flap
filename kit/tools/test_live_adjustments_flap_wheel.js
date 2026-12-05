'use strict';
// Cancel held 1 s -> flap Open <-> Close + the ambient flash (cancel_flap.js on cancel_hold.js).
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { CancelHold } = require('../../apps/live_adjustments/cancel_hold');
const CF = require('../../apps/live_adjustments/cancel_flap');

let n = 0;
const ok = (name, fn) => Promise.resolve().then(fn).then(() => { n++; console.log('ok   ' + name); }, (e) => { console.log('FAIL ' + name + ' :: ' + e.message); process.exitCode = 1; });
const tick = () => new Promise((r) => setImmediate(r));
const log = { info() {}, warn() {}, error() {} };
const mkSettings = (init) => { const v = Object.assign({}, init), cbs = []; return { get: (k) => v[k], set: (k, x) => { v[k] = x; cbs.forEach((f) => f(k, x)); }, onChange: (f) => cbs.push(f), v }; };

// E4B4: 18 one-byte fields, STAT_FGR_OFF (Cancel) is index 5
const idle = () => [0x62, 0xE4, 0xB4].concat(new Array(18).fill(0));
const cancel = () => { const r = idle(); r[3 + 5] = 1; return r; };

function rig(over) {
    const T0 = 1000000; let t = T0, fired = 0;
    const settings = mkSettings(Object.assign({ flapWheel: 'on' }, over));
    const hold = new CancelHold({ log, settings, signals: {} }, {
        fire: () => { fired++; }, now: () => t, holdMs: CF.HOLD_MS, setting: CF.SETTING, signature: CF.SIGNATURE, what: 'flap Open / Close',
        link: {},
    });
    hold.didAt = 1;                       // E4B4 (D081 refused)
    return { hold, settings, fired: () => fired, at: (ms) => { t = T0 + ms; } };
}

(async () => {
    await ok('1 s hold fires once, not before', async () => {
        const r = rig();
        r.hold.onReply(idle()); r.at(0);
        r.hold.onReply(cancel()); r.at(900); r.hold.onReply(cancel());
        assert.strictEqual(r.fired(), 0);
        r.at(1000); r.hold.onReply(cancel());
        await tick();
        assert.strictEqual(r.fired(), 1);
        r.at(1500); r.hold.onReply(cancel());
        await tick();
        assert.strictEqual(r.fired(), 1, 'held on: still one');
    });
    await ok('a short press does nothing', () => {
        const r = rig();
        r.hold.onReply(idle()); r.at(0); r.hold.onReply(cancel()); r.at(400); r.hold.onReply(idle());
        r.at(2000); r.hold.onReply(idle());
        assert.strictEqual(r.fired(), 0);
    });
    await ok('setting off: nothing fires', () => {
        const r = rig({ flapWheel: 'off' });
        r.hold.onReply(idle()); r.at(0); r.hold.onReply(cancel()); r.at(2000); r.hold.onReply(cancel());
        assert.strictEqual(r.fired(), 0);
    });
    await ok('its own setting: the xDrive gesture setting does not switch it on', () => {
        const r = rig({ flapWheel: 'off', xdriveWheel: 'on' });
        r.hold.onReply(idle()); r.at(0); r.hold.onReply(cancel()); r.at(2000); r.hold.onReply(cancel());
        assert.strictEqual(r.fired(), 0);
    });
    await ok('xDrive gesture keeps its 4 s', async () => {
        const T0 = 1000000; let t = T0, f = 0;
        const s = mkSettings({ xdriveWheel: 'on' });
        const h = new CancelHold({ log, settings: s, signals: {} }, { fire: () => { f++; }, now: () => t, link: {} });
        h.didAt = 1; h.onReply(idle()); h.onReply(cancel()); t = T0 + 1500; h.onReply(cancel());
        assert.strictEqual(f, 0); t = T0 + 4000; h.onReply(cancel());
        await tick();
        assert.strictEqual(f, 1);
    });
    await ok('learn stores the key under the flap setting only', () => {
        const r = rig({ flapWheel: 'learn' });
        r.hold.onReply(idle()); r.at(0); r.hold.onReply(cancel()); r.at(1600); r.hold.onReply(cancel());
        r.at(1700); r.hold.onReply(idle());
        assert.ok(/^E4B4:5=01$/.test(r.settings.v[CF.SIGNATURE]), String(r.settings.v[CF.SIGNATURE]));
        assert.strictEqual(r.settings.v.xdriveWheelKey, undefined);
        assert.strictEqual(r.settings.v[CF.SETTING], 'on');
    });

    const mkToggle = (desired, accepted) => {
        const flashes = [], pressed = [];
        const auto = { desired, press: (m) => { pressed.push(m); auto.desired = m; return Promise.resolve(); } };
        const controller = { state: { accepted } };
        let panic = false;
        const toggle = CF.makeToggle({ auto, controller, log, panicked: () => panic, flash: (c) => flashes.push(c) });
        return { toggle, flashes, pressed, auto, setPanic: (x) => { panic = x; } };
    };
    await ok('Open -> Close with a blue flash; then Close -> Open with a red one', async () => {
        const k = mkToggle('OPEN', true);
        assert.strictEqual(await k.toggle(), 'CLOSED');
        assert.deepStrictEqual(k.flashes[0].rgb, [0, 90, 255]);
        assert.strictEqual(await k.toggle(), 'OPEN');
        assert.deepStrictEqual(k.flashes[1].rgb, [255, 0, 0]);
        assert.deepStrictEqual(k.pressed, ['CLOSED', 'OPEN']);
    });
    await ok('OEM / Drive mode -> Open first', async () => {
        for (const d of ['OEM', 'DRIVE', 'CLOSED']) { const k = mkToggle(d, true); assert.strictEqual(await k.toggle(), 'OPEN'); }
    });
    await ok('the DME refused: no flash', async () => {
        const k = mkToggle('OEM', false);
        await k.toggle();
        assert.strictEqual(k.flashes.length, 0);
    });
    await ok('Stop all: nothing switched, nothing flashed', async () => {
        const k = mkToggle('OEM', true); k.setPanic(true);
        assert.strictEqual(await k.toggle(), null);
        assert.strictEqual(k.pressed.length, 0); assert.strictEqual(k.flashes.length, 0);
    });
    await ok('the flash file is written whole, as Ambient Config reads it', () => {
        const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'flap-')), 'flash.json');
        CF.writeFlash(CF.FLASH.OPEN, f);
        assert.deepStrictEqual(JSON.parse(fs.readFileSync(f, 'utf8')), { rgb: [255, 0, 0], ms: 1200 });
        assert.deepStrictEqual(fs.readdirSync(path.dirname(f)), ['flash.json'], 'no temp file left');
    });
    console.log(process.exitCode ? 'flap wheel: FAILED' : 'flap wheel checks: all ' + n + ' passed');
})();
