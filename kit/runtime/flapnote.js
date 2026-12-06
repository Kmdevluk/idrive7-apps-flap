'use strict';
/**
 * flapnote.js - one app tells the others that the exhaust flap was switched (Engine Config writes, the Klappe app
 * reads and shows its picture). As panic.js: each app writes only its own file, /tmp/mgu-flap-<app id>.json
 * ({ mode: 'OPEN' | 'CLOSED', at, by }); the newest file is the note. /tmp is one tmpfs for every process and a
 * restart of the head unit clears it. MGU_FLAP_DIR overrides the folder (tests, the emulator).
 * Nothing here talks to the car.
 *
 *   write(appId, mode)       // the flap was switched to mode now
 *   read()                   // the newest note: { mode, at, by } (at 0 when there is none)
 *   watch(fn)                // fn(note) for every newer note, polled every 200 ms; returns stop()
 */
const fs = require('fs');
const path = require('path');

const POLL_MS = 200, PREFIX = 'mgu-flap-';
const dir = () => process.env.MGU_FLAP_DIR || '/tmp';

function read() {
    let best = { mode: null, at: 0, by: null };
    let names = [];
    try { names = fs.readdirSync(dir()); } catch (e) { return best; }
    names.forEach((n) => {
        if (n.indexOf(PREFIX) !== 0 || !/\.json$/.test(n)) return;
        try {
            const s = JSON.parse(fs.readFileSync(path.join(dir(), n), 'utf8'));
            if (s && typeof s.at === 'number' && s.at > best.at && (s.mode === 'OPEN' || s.mode === 'CLOSED')) best = { mode: s.mode, at: s.at, by: s.by || null };
        } catch (e) { /* half written or not ours */ }
    });
    return best;
}

function write(appId, mode, now) {
    if (mode !== 'OPEN' && mode !== 'CLOSED') return false;
    const id = String(appId || 'app').replace(/[^\w.-]/g, '_');
    const at = Math.max((now || Date.now)(), read().at + 1);
    const file = path.join(dir(), PREFIX + id + '.json');
    try {
        fs.writeFileSync(file + '.tmp', JSON.stringify({ mode, at, by: id }));
        try { fs.chmodSync(file + '.tmp', 0o644); } catch (e) { /* not on this file system */ }
        fs.renameSync(file + '.tmp', file);
    } catch (e) { return false; }
    return true;
}

function watch(fn, every) {
    let last = read().at;            // what is there already is old news
    const t = setInterval(() => {
        const n = read();
        if (n.at > last) { last = n.at; try { fn(n); } catch (e) { /* the reader's own */ } }
    }, every || POLL_MS);
    if (t.unref) t.unref();
    return () => clearInterval(t);
}

module.exports = { read, write, watch, POLL_MS, PREFIX };
