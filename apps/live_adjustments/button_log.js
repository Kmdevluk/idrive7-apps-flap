'use strict';
/*
 * button_log.js - read only: writes what the car reports for its buttons to the log, nothing else.
 * It never switches anything. Used to see which button gives which value, before one of them gets a job.
 *   FrontCCU.statusPushButtonsState   the buttons around the iDrive controller
 *   CDS2.statusPushButtonMSA2         the Auto Start / Stop button
 *   FES.statusSwitchDriveDynamicSport2  the Sport / drive mode switch
 * A line only when the value changed, at most MAX_LINES per start. Setting "buttonLog".
 */
const SOURCES = [
    { name: 'ccu', iface: 'de.bmw.infotainment.controlelements.FrontCCU', field: 'statusPushButtonsState' },
    { name: 'msa', iface: 'de.bmw.infotainment.vehicle.CDS2', field: 'statusPushButtonMSA2' },
    { name: 'sport', iface: 'de.bmw.infotainment.drivingexcitement.FES', field: 'statusSwitchDriveDynamicSport2' },
];
const MAX_LINES = 400;
const SETTING = 'buttonLog';

class ButtonLog {
    /** o.signals ctx.signals, o.get(key), o.log, o.now(), o.onCcu(value) the controller buttons, also with the log off */
    constructor(o) { this.o = o; this.last = {}; this.n = 0; this.now = o.now || Date.now; }
    get on() { return this.o.get(SETTING) !== 'off'; }
    onValue(name, v) {
        if (!this.on) return false;
        let s; try { s = JSON.stringify(v); } catch (e) { s = String(v); }
        if (s === this.last[name]) return false;
        this.last[name] = s;
        if (this.n >= MAX_LINES) return false;
        this.n++;
        this.o.log.info('button ' + name + ' ' + s + (this.n === MAX_LINES ? ' (log limit reached)' : ''));
        return true;
    }
    start() {
        if (!this.o.signals || !this.o.signals.watch) return;
        SOURCES.forEach((src) => {
            const handlers = {}; handlers[src.field] = (v) => { if (src.name === 'ccu' && this.o.onCcu) { try { this.o.onCcu(v); } catch (e) { this.o.log.warn('button ccu: ' + (e && e.message || e)); } } this.onValue(src.name, v); };
            Promise.resolve(this.o.signals.watch(src.iface, '1', handlers, this.o.log))
                .then((s) => this.o.log.info('button ' + src.name + ' ' + (s && s.error ? 'error: ' + s.error : 'subscribed')))
                .catch((e) => this.o.log.warn('button ' + src.name + ' not watched: ' + (e && e.message || e)));
        });
    }
}

module.exports = { ButtonLog, SOURCES, MAX_LINES, SETTING };
