// audio.js — audio analysis for pureMeow
//
//  1. One FFT read per frame (getFloatFrequencyData) + one time-domain read.
//  2. Bands defined in Hz from ctx.sampleRate, on a log or Mel axis.
//     Levels are band power in dBFS, then mapped to 0..1 between floorDb and ceilDb.
//  3. YIN fundamental-frequency estimator (de Cheveigné & Kawahara 2002,
//     J. Acoust. Soc. Am. 111(4), 1917–1930), steps 1–4.
//
// Call features.update() ONCE per frame, then read the fields.

(function () {
    'use strict';

    // Web Audio's analysis window is a Blackman window (alpha = 0.16) and the FFT is
    // divided by fftSize. Mean-square of that window:
    //   0.42^2 + 0.50^2/2 + 0.08^2/2 = 0.3046
    // By Parseval, sum over ALL bins of |X/N|^2 = 0.3046 * mean-square(x), so a
    // one-sided sum is multiplied by 2/0.3046 to recover mean-square.
    // Result: 0 dB = full-scale square wave, a full-scale sine reads -3 dB.
    const BLACKMAN_MS = 0.3046;
    const POWER_CAL = 2 / BLACKMAN_MS;

    // ── frequency axes ──────────────────────────────────────────────────────
    const hzToMel = f => 2595 * Math.log10(1 + f / 700);        // O'Shaughnessy 1987
    const melToHz = m => 700 * (Math.pow(10, m / 2595) - 1);

    // n bands -> n+1 edges in Hz
    function bandEdges(fLo, fHi, n, scale = 'log') {
        const e = new Float64Array(n + 1);
        if (scale === 'mel') {
            const a = hzToMel(fLo), b = hzToMel(fHi);
            for (let i = 0; i <= n; i++) e[i] = melToHz(a + (b - a) * i / n);
        } else {
            const r = Math.log(fHi / fLo);
            for (let i = 0; i <= n; i++) e[i] = fLo * Math.exp(r * i / n);
        }
        return e;
    }

    // Map Hz edges to FFT bins. Bin k has centre frequency k * sampleRate / fftSize and
    // belongs to band i when edge[i] <= centre < edge[i+1]. A band narrower than one bin
    // (low-frequency log/Mel bands) uses linear interpolation between the two nearest bins,
    // scaled by (bandwidth / binHz) so it still represents energy in that band.
    function makeBandMap(edges, sampleRate, fftSize) {
        const binHz = sampleRate / fftSize, N = fftSize / 2, nyq = sampleRate / 2;
        const bands = [];
        for (let i = 0; i < edges.length - 1; i++) {
            const lo = edges[i], hi = Math.min(edges[i + 1], nyq);
            const k0 = Math.max(1, Math.ceil(lo / binHz));
            const k1 = Math.min(N, Math.ceil(hi / binHz));
            if (k1 > k0) { bands.push({ k0, k1, interp: false }); continue; }
            const f = Math.sqrt(lo * Math.max(hi, lo)) / binHz;
            const k = Math.min(N - 2, Math.max(1, Math.floor(f)));
            bands.push({ k0: k, k1: k + 2, interp: true, frac: Math.min(1, Math.max(0, f - k)),
                         w: Math.max(0, hi - lo) / binHz });
        }
        return bands;
    }

    // ── YIN ─────────────────────────────────────────────────────────────────
    // Step 2: d(tau)  = sum_{j<W} (x[j] - x[j+tau])^2
    // Step 3: d'(tau) = d(tau) * tau / sum_{k<=tau} d(k),  d'(0) = 1
    // Step 4: absolute threshold: first tau >= tauMin with d' < thr, followed down to its
    //         local minimum; if none, take the global minimum (flagged unvoiced).
    //         Then parabolic interpolation of d' around that tau.
    // Omitted: step 5 (period-consistency), step 6 (best local estimate).
    // `buf` must hold at least W + tauMax + 1 samples; the latest ones are used.
    function yin(buf, sampleRate, opts = {}, scratch = null) {
        const { fMin = 50, fMax = 2000, thr = 0.10, W = 1024, minMeanSquare = 1e-8 } = opts;
        const tauMin = Math.max(2, Math.floor(sampleRate / fMax));
        const tauMax = Math.ceil(sampleRate / fMin);
        const base = buf.length - W - tauMax - 1;
        if (base < 0) return null;

        let ms = 0;
        for (let j = base; j < buf.length; j++) ms += buf[j] * buf[j];
        if (ms / (buf.length - base) < minMeanSquare) return null;       // silence

        const cm = (scratch && scratch.length >= tauMax + 2) ? scratch : new Float32Array(tauMax + 2);
        cm[0] = 1;
        let run = 0, tauEst = -1, last = tauMax;
        for (let tau = 1; tau <= tauMax; tau++) {
            let d = 0;
            for (let j = 0; j < W; j++) { const x = buf[base + j] - buf[base + j + tau]; d += x * x; }
            run += d;
            const c = run > 0 ? d * tau / run : 1;
            cm[tau] = c;
            if (tau < tauMin) continue;
            if (tauEst < 0) { if (c < thr) tauEst = tau; }
            else if (c < cm[tauEst]) tauEst = tau;
            else { last = tau; break; }                                   // passed the minimum
        }

        let voiced = tauEst >= 0;
        if (!voiced) {                                                    // global minimum fallback
            tauEst = tauMin;
            for (let tau = tauMin; tau <= tauMax; tau++) if (cm[tau] < cm[tauEst]) tauEst = tau;
        }
        let tau = tauEst;
        if (tauEst > 1 && tauEst < last) {                                // parabolic interpolation
            const s0 = cm[tauEst - 1], s1 = cm[tauEst], s2 = cm[tauEst + 1];
            const den = 2 * (2 * s1 - s0 - s2);
            if (den < -1e-12) tau = tauEst + (s2 - s0) / den;      // den < 0 at a minimum
        }
        return { hz: sampleRate / tau, aperiodicity: cm[tauEst], clarity: 1 - cm[tauEst], voiced };
    }

    // ── per-frame feature extractor ─────────────────────────────────────────
    class AudioFeatures {
        constructor(ctx, analyser, opts = {}) {
            this.ctx = ctx;
            this.analyser = analyser;
            this.sampleRate = ctx.sampleRate;
            this.fftSize = analyser.fftSize;
            this.N = analyser.frequencyBinCount;
            this.binHz = this.sampleRate / this.fftSize;
            const nyq = this.sampleRate / 2;

            this.floorDb = opts.floorDb ?? -80;     // level mapped to 0
            this.ceilDb  = opts.ceilDb  ?? -20;     // level mapped to 1
            this.numBars = opts.numBars ?? 48;
            this.barScale = opts.barScale ?? 'log'; // 'log' | 'mel'
            const fTop = Math.min(20000, nyq);

            // bass / mids / highs: three equal-width log bands, 20–200–2000–20000 Hz
            this.ctrlEdges = bandEdges(20, fTop, 3, 'log');
            this.ctrlMap = makeBandMap(this.ctrlEdges, this.sampleRate, this.fftSize);
            this.barEdges = bandEdges(20, fTop, this.numBars, this.barScale);
            this.barMap = makeBandMap(this.barEdges, this.sampleRate, this.fftSize);
            this.allMap = makeBandMap([20, fTop], this.sampleRate, this.fftSize);

            this.yinOpts = { fMin: 50, fMax: 2000, thr: 0.10, W: 1024, ...(opts.yin || {}) };
            if (this.yinOpts.W + Math.ceil(this.sampleRate / this.yinOpts.fMin) + 1 > this.fftSize) {
                console.warn('AudioFeatures: fftSize too small for YIN window; pitch disabled');
                this.yinOk = false;
            } else this.yinOk = true;

            this.db = new Float32Array(this.N);
            this.pow = new Float32Array(this.N);
            this.td = new Float32Array(this.fftSize);
            this._scratch = new Float32Array(Math.ceil(this.sampleRate / this.yinOpts.fMin) + 2);

            this.bars = new Float32Array(this.numBars);  // 0..1
            this.bass = 0; this.mids = 0; this.highs = 0; this.avg = 0;
            this.bassDb = this.midsDb = this.highsDb = this.avgDb = -Infinity;
            this.specPeak = null;   // { hz, db }  loudest spectral peak, 40–4000 Hz
            this.pitch = null;      // { hz, db, clarity, voiced }  YIN
        }

        _bandDb(map) {
            let p;
            if (map.interp) p = ((1 - map.frac) * this.pow[map.k0] + map.frac * this.pow[map.k0 + 1]) * map.w;
            else { p = 0; for (let k = map.k0; k < map.k1; k++) p += this.pow[k]; }
            return 10 * Math.log10(p * POWER_CAL + 1e-20);
        }
        _norm(db) { return Math.max(0, Math.min(1, (db - this.floorDb) / (this.ceilDb - this.floorDb))); }

        update() {
            const a = this.analyser;
            a.getFloatFrequencyData(this.db);
            a.getFloatTimeDomainData(this.td);
            for (let k = 0; k < this.N; k++) {
                const d = this.db[k];
                this.pow[k] = Number.isFinite(d) ? Math.pow(10, d / 10) : 0;
            }

            this.bassDb  = this._bandDb(this.ctrlMap[0]);
            this.midsDb  = this._bandDb(this.ctrlMap[1]);
            this.highsDb = this._bandDb(this.ctrlMap[2]);
            this.avgDb   = this._bandDb(this.allMap[0]);
            this.bass = this._norm(this.bassDb);   this.mids = this._norm(this.midsDb);
            this.highs = this._norm(this.highsDb); this.avg = this._norm(this.avgDb);
            for (let i = 0; i < this.numBars; i++) this.bars[i] = this._norm(this._bandDb(this.barMap[i]));

            this.specPeak = this._spectralPeak(40, 4000);
            this.pitch = this.yinOk ? this._pitch() : null;
        }

        // Loudest bin in [fMin, fMax] with parabolic interpolation on the dB spectrum.
        _spectralPeak(fMin, fMax) {
            const d = this.db, N = this.N, binHz = this.binHz;
            const lo = Math.max(1, Math.floor(fMin / binHz)), hi = Math.min(N - 2, Math.ceil(fMax / binHz));
            let k = lo;
            for (let i = lo; i <= hi; i++) if (d[i] > d[k]) k = i;
            const a = d[k - 1], b = d[k], c = d[k + 1];
            if (!Number.isFinite(b)) return null;
            let off = 0.5 * (a - c) / (a - 2 * b + c);
            if (!Number.isFinite(off)) off = 0;
            return { hz: (k + off) * binHz, db: b - 0.25 * (a - c) * off };
        }

        _pitch() {
            const r = yin(this.td, this.sampleRate, this.yinOpts, this._scratch);
            if (!r) return null;
            // level of the spectrum at f0, so the same -70 dB gate applies to either drive source
            const k = Math.round(r.hz / this.binHz);
            let db = -Infinity;
            for (let i = Math.max(0, k - 1); i <= Math.min(this.N - 1, k + 1); i++) db = Math.max(db, this.db[i]);
            return { hz: r.hz, db, clarity: r.clarity, voiced: r.voiced };
        }
    }

    const api = { AudioFeatures, yin, bandEdges, makeBandMap, hzToMel, melToHz, POWER_CAL };
    if (typeof window !== 'undefined') Object.assign(window, api);
    if (typeof module !== 'undefined') module.exports = api;
})();