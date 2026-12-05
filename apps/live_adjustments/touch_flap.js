'use strict';
/*
 * touch_flap.js - touch one of the buttons around the iDrive controller for 5 s, without pressing it: the exhaust
 * flap switches Open <-> Close, the ambient light flashes red / blue (cancel_flap.js).
 *
 * Read only: the car reports every button as frontOperationButton1..8 with a state (FrontCCU.statusPushButtonsState).
 *   KEINE_BETAETIGUNG          nothing
 *   TASTE_BERUEHRT_...         a finger on it, not pressed (also a finger that only rests nearby)
 *   TASTE_KURZ_GEDRUECKT       pressed
 *   TASTE_LANG_GEDRUECKT       pressed and held
 * The timer starts when the button goes from nothing to touched and runs only while it stays touched. A press
 * (short or long) stops it until the finger is off the button again, so a normal press never switches the flap.
 * One touch switches once; the finger has to leave before the next. The button keeps its own job in the car.
 */
const HOLD_MS = 5000;
const SETTING = 'flapTouch';       // off | 1 .. 8

const isTouch = (s) => typeof s === 'string' && /BERUEHRT/.test(s);
const isPress = (s) => typeof s === 'string' && /GEDRUECKT/.test(s);

/** o.fire() the flap toggle; o.get(key); o.log; o.setTimer / o.clearTimer (tests). */
class TouchFlap {
    constructor(o) {
        this.o = o;
        this.set = o.setTimer || ((f, ms) => setTimeout(f, ms));
        this.clear = o.clearTimer || ((t) => clearTimeout(t));
        this.timer = null;
        this.armed = true;          // false after a press or a switch, until the finger is off
        this.btn = null;            // the button the timer belongs to
    }
    get button() { const v = this.o.get(SETTING); return /^[1-8]$/.test(String(v)) ? Number(v) : null; }

    cancel() { if (this.timer) { this.clear(this.timer); this.timer = null; } }

    /** The FrontCCU buttons struct (every change). */
    onButtons(v) {
        const n = this.button;
        if (n === null) { this.cancel(); this.armed = true; this.btn = null; return; }
        if (this.btn !== n) { this.cancel(); this.armed = true; this.btn = n; }
        const s = v && v['frontOperationButton' + n];
        if (isPress(s)) { this.cancel(); this.armed = false; return; }
        if (isTouch(s)) {
            if (this.armed && !this.timer) {
                this.timer = this.set(() => {
                    this.timer = null; this.armed = false;
                    this.o.log.info('touch: button ' + n + ' touched ' + HOLD_MS + ' ms -> flap');
                    Promise.resolve(this.o.fire()).catch((e) => this.o.log.error('touch flap', e));
                }, HOLD_MS);
            }
            return;
        }
        // nothing (or a value we do not know): the finger is off
        this.cancel(); this.armed = true;
    }
}

module.exports = { TouchFlap, HOLD_MS, SETTING, isTouch, isPress };
