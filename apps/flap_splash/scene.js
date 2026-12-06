'use strict';
/*
 * scene.js - the Klappe app's 5 s, drawn in screen pixels from pixel pictures (pictures.bin, made by a one-off
 * script from the owner's photo): the background with the car, then lights, smoke and flames as pictures with
 * their own transparency (premultiplied), the words as text.
 *
 *   load(file, setImage)  -> the pictures' table (ids as the renderer knows them)
 *   draw(r, w, h, st, P)     r: a recorder in screen pixels (w x h); st: { mode: 'OPEN' | 'CLOSED', t s }
 */
const fs = require('fs');
const zlib = require('zlib');

const MS = 5000;
const RED = '#ff4a2a', BLUE = '#4aa3ff';
const POPS = [0.35, 0.62, 0.8, 1.35, 1.52, 2.3, 2.48, 2.7, 3.5, 3.72, 4.3];      // the bangs, s
const POP_S = 0.45;
// in the 1920 x 720 picture: the tailpipes and the rear lights' centres
const PIPES = [[584, 599, 1], [120, 580, 0.9]];
const TAIL_R = [661, 305], TAIL_L = [129, 327];

function load(file, setImage) {
    const b = zlib.inflateSync(fs.readFileSync(file));
    const n = b.readUInt32LE(0), head = JSON.parse(b.slice(4, 4 + n).toString('utf8'));
    const P = { w: head.w, h: head.h, flame: head.flame, id: {}, size: {} };
    head.images.forEach((im, i) => {
        const o = 4 + n + im.off, id = i + 1;
        setImage(id, im.w, im.h, new Uint8Array(b.buffer, b.byteOffset + o, im.w * im.h * 4));
        P.id[im.name] = id; P.size[im.name] = [im.w, im.h];
    });
    return P;
}

const ease = (x) => { x = Math.max(0, Math.min(1, x)); return 1 - Math.pow(1 - x, 3); };
const rnd = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
function bang(t) {
    let k = 0;
    for (const p of POPS) { const d = t - p; if (d >= 0 && d < POP_S) k = Math.max(k, 1 - d / POP_S); }
    return k;
}

/**
 * pics: false leaves the see-through pictures out (the software renderer draws pictures opaque).
 */
function draw(r, w, h, st, P, pics) {
    const s = w / P.w, oy = Math.round((h - P.h * s) / 2);
    const X = (x) => x * s, Y = (y) => oy + y * s;
    const open = st.mode === 'OPEN', T = st.t, col = open ? RED : BLUE;
    const b = open ? bang(T) : 0;
    // a picture by name, its point (ax, ay) at x, y of the 1920 x 720 picture, k times its size
    const put = (name, x, y, ax, ay, k) => {
        if (pics === false) return;
        const z = P.size[name]; k = k || 1;
        r.image(P.id[name], X(x - ax * k), Y(y - ay * k), z[0] * k * s, z[1] * k * s);
    };

    r.fillRect(0, 0, w, h, '#06080c');
    r.image(P.id.bg, 0, oy, P.w * s, P.h * s);

    // rear lights: weak, middle or bright
    const lit = open ? Math.max(b, 0.45 * ease(T / 0.3)) : Math.max(0, 0.6 - T / 1.2);
    const lv = lit > 0.66 ? 2 : lit > 0.3 ? 1 : lit > 0.08 ? 0 : -1;
    if (lv >= 0) { put('tailR' + lv, TAIL_R[0], TAIL_R[1], 260, 120); put('tailL' + lv, TAIL_L[0], TAIL_L[1], 120, 90); }
    if (open && b > 0.25) put('ground', 420, 668, 550, 100);

    const ts = Date.now() / 1000;
    PIPES.forEach((p, n) => {
        // smoke: puffs that drift back and to the left, rise and grow (a last one when shut)
        const amt = open ? 1 : Math.max(0, 1 - T / 2);
        for (let i = 0; i < 8 && amt > 0.05; i++) {
            const q = ((ts / 2.2 + i / 8 + n * 0.37) % 1 + 1) % 1;
            if (!open && q > amt) continue;
            put('smoke', p[0] - (20 + q * 230) + Math.sin(ts * 1.7 + i * 1.3) * 9 * q, p[1] + q * 30 - q * q * 110, 64, 64, (0.5 + q * 2.1) * p[2]);
        }
        if (!open) return;
        if (b > 0.05 || T < 4.8) put('pipe', p[0], p[1], 110, 65, p[2] * (0.75 + b * 0.5));
        // the flames of every bang still burning: one picture per moment of the bang
        POPS.forEach((t0, k) => {
            const d = T - t0;
            if (d < 0 || d >= POP_S) return;
            const f = Math.min(P.flame.frames - 1, Math.floor(d / POP_S * P.flame.frames));
            const look = (k + n) % P.flame.looks;
            put('flame' + look + '_' + String(f).padStart(2, '0'), p[0], p[1], P.flame.px, P.flame.py, p[2] * (0.85 + rnd(k, n) * 0.35));
            for (let j = 0; j < 7; j++) {            // sparks: short streaks that fall
                const kk = d / POP_S, a = (rnd(k + 20, j + n) - 0.4) * 0.9, sp = (300 + rnd(j, k + 40) * 480) * p[2];
                const x = p[0] - Math.cos(a) * sp * kk, y = p[1] + Math.sin(a) * sp * kk * 0.6 + 380 * kk * kk;
                r.line(X(x), Y(y), X(x + 16), Y(y - 5 + 12 * kk), 2.4 * s, [255, 208, 138, Math.round(255 * (1 - kk))]);
            }
        });
    });

    // the words on the right, the 5 s running out under them
    const into = ease(T / 0.45), A = (c, a) => [c[0], c[1], c[2], Math.round(255 * a)];
    const tx = 1560 + (1 - into) * 110;
    const rgb = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
    r.text('ABGASKLAPPE', X(tx), Y(238), 28 * s, A([174, 184, 198], into), { align: 'center', font: 'label', literal: true, spacing: 7 * s });
    r.text('KLAPPE', X(tx), Y(340), 96 * s, A([242, 244, 247], into), { align: 'center', font: 'bold', literal: true, spacing: 5 * s });
    r.text(open ? 'AUF' : 'ZU', X(tx), Y(510), (178 + b * 12) * s, A(rgb(col), into), { align: 'center', font: 'bold', literal: true, spacing: 7 * s });
    const bw = 460, left = Math.max(0, 1 - T * 1000 / MS);
    r.roundRect(X(tx - bw / 2), Y(556), bw * s, 7 * s, 3.5 * s, [255, 255, 255, 30]);
    if (left > 0.01) r.roundRect(X(tx - bw / 2), Y(556), bw * left * s, 7 * s, 3.5 * s, col);
    return r;
}

module.exports = { load, draw, bang, MS, POPS };
