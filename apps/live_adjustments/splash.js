'use strict';
/*
 * splash.js - the flap splash: whenever the flap is switched to Open or Close (a button on the page, the steering
 * wheel key, the driving mode gesture, a touched controller button, Drive mode), the owner's car is shown from the
 * rear for 5 s with "KLAPPE AUF" (flames out of the tailpipes, red) or "KLAPPE ZU" (a last puff, blue).
 *
 * Read only: it watches what the flap is wanted to be (auto.desired) and draws. Nothing is sent to the car.
 * Setting "flapSplash": off | on (only while the app is on screen) | front (the app's screen is also opened for
 * the 5 s and closed again; EXPERIMENTAL, not tried on a car).
 * OEM (the flap handed back to the car) shows nothing.
 */
const IMG = require('./car_img');
const { Canvas } = require('./kit/canvas');

const SETTING = 'flapSplash';
const MS = 5000;
const QUIET_MS = 10000;            // after the app's start: the first states are the car's, not a switch
const RED = '#ff4a2a', BLUE = '#4aa3ff';
// the bangs of the Open sequence, s after its start
const POPS = [0.35, 0.62, 0.8, 1.35, 1.52, 2.3, 2.48, 2.7, 3.5, 3.72, 4.3];
const POP_S = 0.42;

/** o.get(key); o.ui (open / close / isVisible); o.log; o.repaint(); o.now() and o.setTimer (tests). */
class Splash {
    constructor(o) {
        this.o = o;
        this.now = o.now || (() => Date.now());
        this.set = o.setTimer || ((f, ms) => setTimeout(f, ms));
        this.born = this.now();
        this.last = undefined;      // the flap wanted at the last look
        this.mode = null;           // OPEN | CLOSED while shown
        this.t0 = 0;
        this.raised = false;        // we opened the app's screen ourselves: closed again after the 5 s
    }
    get how() { const v = this.o.get(SETTING); return v === 'on' ? 'on' : v === 'front' ? 'front' : 'off'; }

    /** The flap wanted now (auto.desired): a change to OPEN or CLOSED starts the splash. */
    watch(desired) {
        const was = this.last;
        this.last = desired;
        if (was === undefined || was === desired) return false;
        if (desired !== 'OPEN' && desired !== 'CLOSED') return false;
        if (this.how === 'off' || this.now() - this.born < QUIET_MS) return false;
        this.show(desired);
        return true;
    }

    show(mode) {
        const ui = this.o.ui;
        this.mode = mode; this.t0 = this.now();
        const t0 = this.t0;
        if (this.how === 'front' && ui && ui.isVisible && !ui.isVisible('MAIN') && ui.open) {
            this.raised = true;
            Promise.resolve(ui.open('MAIN')).catch((e) => this.o.log && this.o.log.warn('splash open: ' + e));
        }
        if (this.o.log) this.o.log.info('splash: ' + mode + (this.raised ? ' (screen opened)' : ''));
        this.set(() => { if (this.t0 === t0) this.end(); }, MS);
        if (this.o.repaint) this.o.repaint();
    }

    /** The splash off now (its 5 s are over, or a tap on it). */
    end() {
        if (!this.mode) return;
        const ui = this.o.ui;
        this.mode = null;
        if (this.raised) {
            this.raised = false;
            if (ui && ui.close) Promise.resolve(ui.close('MAIN')).catch((e) => this.o.log && this.o.log.warn('splash close: ' + e));
        }
        if (this.o.repaint) this.o.repaint();
    }

    active() { return !!this.mode && this.now() - this.t0 < MS; }
    view() { return { mode: this.mode, t: (this.now() - this.t0) / 1000, end: () => this.end() }; }
}

/* ---------------------------------------------------------------- drawing ---------------------------------------------------------------- */

const ease = (x) => { x = Math.max(0, Math.min(1, x)); return 1 - Math.pow(1 - x, 3); };
// a number 0..1 from two whole numbers, the same every frame
const rnd = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

/** How hard the Open sequence bangs at t s: 1 at a bang, down to 0 within POP_S. */
function bang(t) {
    let k = 0;
    for (const p of POPS) { const d = t - p; if (d >= 0 && d < POP_S) k = Math.max(k, 1 - d / POP_S); }
    return k;
}

function picture(cv, G, x, y) {
    const pic = G.layer('live_adjustments_car', IMG.LW, IMG.LH, (c) => IMG.draw(c), cv.textScale);
    // the software renderer gets the picture as pixels (as the silencer, ui.js)
    if (pic && !pic.carSoft) {
        let px = null;
        Object.defineProperty(pic, 'soft', {
            configurable: true, enumerable: true,
            get() { if (!px) px = IMG.soft(new Canvas(pic.w, pic.h)); return px; },
            set(s) { px = s; },
        });
        pic.carSoft = true;
    }
    cv.blit(pic, x, y);
}

/** A soft round light: rings of the colour, brightest in the middle. */
function glow(cv, G, x, y, r, col, a) {
    if (a < 0.01) return;
    for (let i = 10; i >= 1; i--) cv.circle(x, y, r * i / 10, G.withAlpha(col, a * 0.15));
}

/** Smoke out of a tailpipe: puffs that drift back and to the left, rise, grow and fade (as ui.js's, time only). */
function smoke(cv, G, ox, oy, amt, ts, seed) {
    if (amt < 0.04) return;
    const N = 9, period = 2.2;
    for (let i = 0; i < N; i++) {
        const p = ((ts / period + i / N + seed) % 1 + 1) % 1;
        const x = ox - (16 + p * 150) + Math.sin(ts * 1.7 + i * 1.3) * 7 * p;
        const y = oy + (p * 26 - p * p * 80);
        const r = 8 + p * 42;
        const al = amt * 0.4 * (1 - p) * Math.min(1, p * 5);
        if (al < 0.004) continue;
        cv.circle(x, y, r, G.withAlpha('#c8d0dc', al * 0.4));
        cv.circle(x - r * 0.12, y - r * 0.1, r * 0.62, G.withAlpha('#e2e7ee', al * 0.5));
    }
}

/** The flames of every bang still burning at t, out of the tailpipe at ox, oy (size s). */
function flames(cv, G, ox, oy, s, t) {
    POPS.forEach((p, n) => {
        const d = t - p;
        if (d < 0 || d >= POP_S) return;
        const k = d / POP_S, f = 1 - k;
        for (let j = 0; j < 7; j++) {
            const far = 0.35 + rnd(n, j) * 0.9, up = (rnd(j, n + 9) - 0.45) * 0.7;
            const reach = (30 + 230 * ease(k)) * far * s;
            const x = ox - reach, y = oy + reach * (0.16 + up * 0.5) - 26 * k * k * s;
            const r = (12 + 30 * k) * s * (0.7 + rnd(n + 3, j) * 0.6);
            cv.circle(x, y, r * 1.5, G.withAlpha('#ff3a0a', 0.3 * f));
            cv.circle(x, y, r, G.withAlpha(k < 0.3 ? '#7fb0ff' : '#ff8a1f', 0.6 * f));
            cv.circle(x, y, r * 0.55, G.withAlpha(k < 0.3 ? '#eef5ff' : '#ffe6a8', 0.9 * f));
        }
        for (let j = 0; j < 8; j++) {           // sparks: short streaks that fall
            const a = (rnd(n + 20, j) - 0.4) * 0.9, sp = (240 + rnd(j, n + 40) * 380) * s;
            const x = ox - Math.cos(a) * sp * k, y = oy + Math.sin(a) * sp * k * 0.6 + 330 * k * k * s;
            cv.line(x, y, x + 13 * s, y - (4 - 10 * k) * s, 2.2, G.withAlpha('#ffd08a', f));
        }
    });
}

/**
 * The splash over the whole page. v: the page's view (pages, page: the header stays as it is), s: Splash.view().
 * Time only: every frame of the loop moves it on.
 */
function draw(cv, G, t, v, s) {
    const W = 1600;
    const open = s.mode === 'OPEN', T = s.t, col = open ? RED : BLUE;
    cv.clear('#06080c');
    const pages = v.pages || ['Exhaust Flap'];
    G.frame(cv, t, pages, Math.max(0, pages.indexOf(v.page)), []);
    const top = G.TOP, bottom = G.pageBottom(cv);
    if (cv.target) cv.target(0, top, W, bottom - top, s.end, 'splash');          // a tap ends it

    const b = open ? bang(T) : 0;
    const into = ease(T / 0.45);                       // the car and the words come in
    const ix = Math.round(70 - (1 - into) * 60), iy = Math.round(top + Math.max(0, (bottom - top - IMG.LH) / 2));

    // the evening light behind the black car (red with a bang, blue when shut), then the ground's glow
    const back = open ? G.withAlpha('#5a3a52', 1) : '#33456e';
    for (let i = 28; i >= 1; i--) cv.circle(ix + 400, iy + 190, 20 * i, G.withAlpha(back, 0.022 + (open ? b * 0.006 : 0)));
    if (open) glow(cv, G, ix + 200, iy + 392, 240, '#ff4a1a', 0.06 + b * 0.22);

    picture(cv, G, ix, iy);

    // the rear lights: a row of soft lights along each
    const lit = open ? 0.35 + 0.65 * Math.max(b, ease(T / 0.3) * 0.35) : 0.22 + 0.5 * Math.max(0, 1 - T / 0.9);
    IMG.LIGHTS.forEach((L) => {
        for (let i = 0; i <= 5; i++) glow(cv, G, ix + L[0] + (L[2] - L[0]) * i / 5, iy + L[1] + (L[3] - L[1]) * i / 5, L[4] * (open ? 2 : 1.5), '#ff2a1a', lit * 0.5);
    });

    // the tailpipes: smoke (a last puff when shut), a glow in them and the flames when open
    const ts = Date.now() / 1000;
    IMG.PIPES.forEach((P, n) => {
        const px = ix + P[0], py = iy + P[1], size = n ? 0.85 : 1;
        smoke(cv, G, px, py, open ? 0.75 : Math.max(0, 1 - T / 1.8), ts, n * 0.37);
        if (open) {
            glow(cv, G, px, py, 34 * size, '#ff8a2a', 0.25 + b * 0.75);
            flames(cv, G, px, py, size, T);
        }
    });

    // the words on the right, and the 5 s running out under them
    const tx = 1235 + (1 - into) * 90;
    cv.text('ABGASKLAPPE', tx, top + 118, 26, G.withAlpha('#aeb8c6', into), { align: 'center', font: 'label', literal: true, spacing: 6 });
    cv.text('KLAPPE', tx, top + 208, 84, G.withAlpha('#f2f4f7', into), { align: 'center', font: 'bold', literal: true, spacing: 4 });
    const kick = open ? b * 10 : 0;
    cv.text(open ? 'AUF' : 'ZU', tx, top + 352, 150 + kick, G.withAlpha(col, into), { align: 'center', font: 'bold', literal: true, spacing: 6 });
    const bw = 420, left = Math.max(0, 1 - T * 1000 / MS);
    cv.roundRect(tx - bw / 2, top + 392, bw, 6, 3, G.withAlpha('#ffffff', 0.12));
    if (left > 0.01) cv.roundRect(tx - bw / 2, top + 392, bw * left, 6, 3, col);
    return cv;
}

module.exports = { Splash, draw, bang, SETTING, MS, QUIET_MS, POPS };
