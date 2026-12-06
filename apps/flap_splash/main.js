'use strict';
/**
 * Klappe - the exhaust flap's picture: whenever Engine Config (live_adjustments) switches the flap to Open or Close,
 * this app comes up for 5 s with the car from the rear, "KLAPPE AUF" (flames) or "KLAPPE ZU" (a last puff), and
 * goes again. It only draws: the switch itself is Engine Config's, which leaves a note (kit/flapnote.js).
 *
 * Pixel pictures, as Doom ("chrome": false, the renderer's upstream dialect): scene.js.
 * Setting "show": off | on (only while this app is on screen) | front (opened for the 5 s; EXPERIMENTAL).
 * Opened by hand, the buttons Klappe auf / Klappe zu play the two sequences (a preview, nothing is switched).
 */
const path = require('path');
const mgu = require('./kit/mgu');
const { Recorder, setImage } = require('./kit/record');
const FlapNote = require('./kit/flapnote');
const Scene = require('./scene');

const W = 1600, H = 520;

mgu.run({
    async start(ctx) {
        const { ui, settings, log } = ctx;
        let P = null, err = null;
        try { P = Scene.load(path.join(__dirname, 'pictures.bin'), setImage); log.info('klappe: ' + Object.keys(P.id).length + ' pictures'); }
        catch (e) { err = e; log.error('pictures', e); }

        let mode = 'CLOSED', t0 = 0, raised = false, endTimer = null, loop = null;
        const how = () => { const v = settings.get('show'); return v === 'off' ? 'off' : v === 'on' ? 'on' : 'front'; };
        const playing = () => Date.now() - t0 < Scene.MS;
        const kick = () => { if (loop && loop.kick) loop.kick(); };

        function play(m, byNote) {
            mode = m; t0 = Date.now();
            if (byNote && how() === 'front' && !ui.isVisible('MAIN')) {
                raised = true;
                Promise.resolve(ui.open('MAIN')).catch((e) => log.warn('open: ' + e));
            }
            if (endTimer) clearTimeout(endTimer);
            const mine = t0;
            endTimer = setTimeout(() => {
                if (t0 !== mine) return;
                if (raised) { raised = false; Promise.resolve(ui.close('MAIN')).catch((e) => log.warn('close: ' + e)); }
                kick();
            }, Scene.MS + 50);
            log.info('klappe: ' + m + (raised ? ' (opened)' : ''));
            kick();
        }
        // left by hand while it was up: not ours to close any more
        if (ui.onVisible) ui.onVisible((name, on) => { if (name === 'MAIN' && !on) raised = false; });

        FlapNote.watch((n) => { if (how() !== 'off' && (how() === 'front' || ui.isVisible('MAIN'))) play(n.mode, true); });
        ui.onClick('BTN_AUF', () => play('OPEN', false));
        ui.onClick('BTN_ZU', () => play('CLOSED', false));

        let sr = null;
        function render() {
            const cv = ctx.canvas(W, H).clear('#06080c');
            const pl = cv.place;
            // after its 5 s the last moment stays (the car, the words, no flames)
            const st = { mode, t: playing() ? (Date.now() - t0) / 1000 : Scene.MS / 1000 };
            if (err || !P) { cv.text('Klappe: pictures missing', W / 2, H / 2, 28, '#ffffff', { align: 'center', font: 'bold', literal: true }); return ui.image('MAIN_GFX', cv); }
            if (pl && pl.full) {
                // screen pixels: the whole display is ours
                if (!sr || sr.w !== pl.w || sr.h !== pl.h) sr = new Recorder(pl.w, pl.h);
                sr.reset();
                Scene.draw(sr, pl.w, pl.h, st, P);
                cv.xf(1, 0, 0).append(sr).xf();
            } else Scene.draw(cv, W, H, st, P, false);      // software / standard layout: no see-through pictures
            return ui.image('MAIN_GFX', cv);
        }
        loop = ctx.loop('MAIN', 30, render);
        log.info('klappe app started (show=' + how() + ')');
    },
});
