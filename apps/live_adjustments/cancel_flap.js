'use strict';
/*
 * cancel_flap.js - hold the cruise control's Cancel key ~1 s: the exhaust flap switches Open <-> Close, and the
 * ambient light flashes red (Open) or blue (Close) so you see it without looking at the screen.
 *
 * The key is read by cancel_hold.js (the BDC's key status, read only). This module only decides what a hold does:
 *   - the flap goes through AutoFlap.press(), the same path as the Open / Close buttons, so Hold, the rpm guard
 *     ("Close: hand back above") and Stop all apply unchanged; Disarmed, it is simulated and nothing reaches the car.
 *   - the flash is a small file Ambient Config shows ({ rgb, ms }, its setting "Redline shift flash" / flashAlerts),
 *     written the way Redline writes it. Nothing is written when Ambient Config is not there to show it: the file is
 *     in /dev/shm and goes with the next start.
 */
const fs = require('fs');

const HOLD_MS = 1000;
const FLASH_FILE = process.env.MGU_AMBIENT_FLASH || '/dev/shm/mgu-ambient-flash.json';
const FLASH = { OPEN: { rgb: [255, 0, 0], ms: 1200 }, CLOSED: { rgb: [0, 90, 255], ms: 1200 } };
const SETTING = 'flapWheel';            // off | learn | on
const SIGNATURE = 'flapWheelKey';       // the learned key, as cancel_hold.js keeps it

/** Open -> Close, anything else (Close, OEM, Drive mode) -> Open. */
function nextMode(desired) { return desired === 'OPEN' ? 'CLOSED' : 'OPEN'; }

/** Written whole and renamed, so Ambient Config never reads half a file. */
function writeFlash(color, file) {
    const f = file || FLASH_FILE;
    const tmp = f + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(color) + '\n');
    fs.renameSync(tmp, f);
}

/**
 * o.auto        AutoFlap (press, desired)
 * o.controller  Controller (state.accepted: false when the DME refused)
 * o.panicked()  Stop all is on: nothing is switched
 * o.repaint()   redraw the screen
 * o.log         logger
 * o.flash(color)  test hook, default writeFlash
 */
function makeToggle(o) {
    const flash = o.flash || ((c) => writeFlash(c));
    return async function toggle() {
        if (o.panicked && o.panicked()) return null;
        const mode = nextMode(o.auto.desired);
        o.log.info('flap: Cancel held -> ' + mode);
        await o.auto.press(mode);
        const refused = o.controller.state && o.controller.state.accepted === false;
        if (refused) { o.log.warn('flap: ' + mode + ' not taken, no flash'); }
        else { try { flash(FLASH[mode]); } catch (e) { o.log.warn('flap: flash not written: ' + (e && e.message || e)); } }
        if (o.repaint) o.repaint();
        return mode;
    };
}

module.exports = { makeToggle, nextMode, writeFlash, HOLD_MS, FLASH, SETTING, SIGNATURE, FLASH_FILE };
