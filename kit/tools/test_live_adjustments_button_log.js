'use strict';
// button_log.js: only logs, only on change, capped, and never throws
const assert = require('assert');
const { ButtonLog, SOURCES, MAX_LINES } = require('../../apps/live_adjustments/button_log');
let n = 0;
const ok = (name, fn) => Promise.resolve().then(fn).then(() => { n++; console.log('ok   ' + name); }, (e) => { console.log('FAIL ' + name + ' :: ' + e.message); process.exitCode = 1; });
const mk = (setting) => { const lines = []; const log = { info: (m) => lines.push(m), warn: (m) => lines.push('W ' + m), error() {} };
    return { lines, b: new ButtonLog({ signals: null, get: () => setting, log }) }; };
(async () => {
    await ok('logs a value once, not again while it is the same', () => {
        const { b, lines } = mk('on');
        assert.strictEqual(b.onValue('ccu', { a: 1 }), true);
        assert.strictEqual(b.onValue('ccu', { a: 1 }), false);
        assert.strictEqual(b.onValue('ccu', { a: 2 }), true);
        assert.deepStrictEqual(lines, ['button ccu {"a":1}', 'button ccu {"a":2}']);
    });
    await ok('each source has its own last value', () => {
        const { b } = mk('on');
        assert(b.onValue('ccu', 1)); assert(b.onValue('msa', 1)); assert(!b.onValue('ccu', 1));
    });
    await ok('setting off: nothing is logged', () => {
        const { b, lines } = mk('off'); assert.strictEqual(b.onValue('ccu', 5), false); assert.strictEqual(lines.length, 0);
    });
    await ok('default (setting not set) is on', () => { const { b } = mk(undefined); assert.strictEqual(b.onValue('ccu', 5), true); });
    await ok('capped at MAX_LINES', () => {
        const { b, lines } = mk('on');
        for (let i = 0; i < MAX_LINES + 50; i++) b.onValue('ccu', i);
        assert.strictEqual(lines.length, MAX_LINES); assert(/limit reached/.test(lines[lines.length - 1]));
    });
    await ok('circular values do not throw', () => { const { b } = mk('on'); const o = {}; o.o = o; assert.doesNotThrow(() => b.onValue('ccu', o)); });
    await ok('start without signals is a no-op; with a watch it subscribes to all three', async () => {
        mk('on').b.start();
        const seen = []; const lines = [];
        const b = new ButtonLog({ signals: { watch: async (i, inst, h) => { seen.push([i, Object.keys(h)[0]]); return {}; } }, get: () => 'on', log: { info: (m) => lines.push(m), warn() {}, error() {} } });
        b.start(); await new Promise((r) => setImmediate(r)); await new Promise((r) => setImmediate(r));
        assert.strictEqual(seen.length, SOURCES.length);
        assert(seen.some((s) => /FrontCCU/.test(s[0]) && s[1] === 'statusPushButtonsState'));
        assert(lines.some((l) => /button ccu subscribed/.test(l)));
    });
    await ok('a failing watch is logged, not thrown', async () => {
        const lines = [];
        const b = new ButtonLog({ signals: { watch: () => Promise.reject(new Error('no iface')) }, get: () => 'on', log: { info() {}, warn: (m) => lines.push(m), error() {} } });
        b.start(); await new Promise((r) => setImmediate(r)); await new Promise((r) => setImmediate(r));
        assert(lines.some((l) => /not watched: no iface/.test(l)));
    });
    console.log(n + ' checks done');
})();
