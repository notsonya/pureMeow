// live-lang.js — adapter between the app and meowlang.js
//
// Keeps the interface index.html already uses (execute, lastError, getVideoEffects)
// but the code is now parsed and checked only when the text changes. Each frame
// just runs the compiled program. If the new text has an error, the last good
// program keeps running and the error is shown.

window.CustomLiveCode = {
    runtime: new MeowLang.Runtime(),
    lastError: null,

    // The app's own words -> the language's words (so index.html can stay as it was).
    _signals: {
        purrr: 0, whiskers: 0, hiss: 0, roar: 0, meow: 0,
        yowl: 0, certainty: 0, singing: 0, beat: 0, bpm: 120,
        box00: 0, box01: 0, box10: 0, box11: 0
    },

    host: {
        get(key) {
            if (key === 'material') return document.getElementById('plateMaterial')?.value;
            return window.params[key];
        },
        set(key, value) {
            const params = window.params;
            if (key === 'particleCount') {
                if (value !== params.particleCount) {
                    params.particleCount = value;
                    if (window.renderer) window.renderer.initChladni(value);
                }
            } else if (key === 'material') {
                const sel = document.getElementById('plateMaterial');
                if (sel && sel.value !== value && [...sel.options].some(o => o.value === value)) sel.value = value;
            } else {
                params[key] = value;
            }
        },
        command(name, arg) {
            if (name === 'collapse') window.quantum?.collapse();
            else if (name === 'measure') {
                const d = window.quantumDrive;
                if (d) d.measure(d.source === 'qpu' ? 'qpu' : 'emu');
            } else if (name === 'clip') {
                const sel = document.getElementById('arenaVideoSelect');
                if (!sel) return;
                const want = arg.toLowerCase();
                const opt = [...sel.options].find(o => o.text.toLowerCase().includes(want));
                if (opt) { sel.value = opt.value; sel.dispatchEvent(new Event('change')); }
            }
        }
    },

    execute(code, ctx) {
        const rt = this.runtime;
        rt.load(code);                                   // compiles only if `code` changed

        const s = this._signals;
        s.purrr = ctx.bass || 0;   s.whiskers = ctx.mids || 0;
        s.hiss = ctx.highs || 0;   s.roar = ctx.avg || 0;
        s.meow = ctx.time || 0;
        const p = ctx.pitch;
        s.yowl = p ? p.hz : 0;
        s.certainty = p ? p.clarity : 0;
        s.singing = p && p.voiced ? 1 : 0;
        s.beat = ctx.beat || 0;
        if (ctx.bpm) s.bpm = ctx.bpm;
        // quantum probabilities only exist once a measurement has come back; 0 until then
        s.box00 = ctx.p00 || 0; s.box01 = ctx.p01 || 0; s.box10 = ctx.p10 || 0; s.box11 = ctx.p11 || 0;

        rt.frame(s, this.host);
        this.lastError = rt.message() || null;
    },

    // For an editor: [{from, to, severity, message, line, col}], CodeMirror 6 lint shape.
    diagnostics() { return this.runtime.diagnostics(); },

    getVideoEffects() { return this.runtime.state.effects.slice(); }
};
