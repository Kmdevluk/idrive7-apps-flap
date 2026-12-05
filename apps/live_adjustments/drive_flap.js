'use strict';
/*
 * drive_flap.js - Comfort -> Adaptive -> Comfort (the drive-mode button pressed there and back within a few
 * seconds): the exhaust flap switches Open <-> Close, the ambient light flashes red / blue (cancel_flap.js).
 *
 * Read only: the app never sets the driving mode, it only watches the car's own notification. You press the
 * mode back yourself; the car is really in Adaptive for that moment.
 *   - A..Adaptive..A, with the same mode A (not Adaptive) on both sides and at most WINDOW_MS between the two
 *     changes: one toggle.
 *   - Adaptive and then another mode than A, or too slow: no toggle, that mode becomes the new A.
 *   - The first value after the start only sets A.
 *   - While this is on, "Drive mode" (the flap follows the mode) does not react to the mode changes.
 */
const WINDOW_MS = 4000;
const SETTING = 'flapDrive';      // off | on

/** Adaptive, by number (10) or by name. */
function isAdaptive(raw) {
    if (raw === undefined || raw === null) return false;
    const n = Number(raw);
    if (!isNaN(n) && String(raw).trim() !== '') return n === 10;
    return /ADAPTIVE/i.test(String(raw));
}

/** o.fire() the flap toggle; o.get(key) settings; o.log; o.now() ms; o.name(raw) readable mode name. */
class DriveFlap {
    constructor(o) {
        this.o = o;
        this.now = o.now || Date.now;
        this.last = undefined;      // the last mode seen (raw)
        this.base = undefined;      // A: the mode before Adaptive
        this.at = 0;                // when Adaptive was entered
    }
    get on() { return this.o.get(SETTING) === 'on'; }

    /** Every notification of the driving mode. Returns true when it fired the toggle. */
    onMode(raw) {
        if (raw === undefined || raw === null || raw === this.last) return false;
        const prev = this.last;
        this.last = raw;
        const nm = this.o.name ? this.o.name(raw) : String(raw);
        this.o.log.info('drive mode ' + JSON.stringify(raw) + ' (' + nm + ')' + (prev === undefined ? ' first value' : ' from ' + JSON.stringify(prev)));
        if (!this.on) { this.base = undefined; return false; }
        if (isAdaptive(raw)) {
            this.base = (prev !== undefined && !isAdaptive(prev)) ? prev : undefined;
            this.at = this.now();
            return false;
        }
        const base = this.base;
        this.base = raw;
        if (base === undefined || raw !== base) return false;
        const dt = this.now() - this.at;
        if (dt > WINDOW_MS) { this.o.log.info('drive mode: back after ' + dt + ' ms, too slow for the flap'); return false; }
        this.o.log.info('drive mode: ' + nm + ' -> Adaptive -> ' + nm + ' in ' + dt + ' ms -> flap');
        Promise.resolve(this.o.fire()).catch((e) => this.o.log.error('drive flap', e));
        return true;
    }
}

module.exports = { DriveFlap, isAdaptive, WINDOW_MS, SETTING };
