// node audio-test.js — checks YIN and the band calibration against synthetic signals.
// The FFT here emulates the Web Audio spec (Blackman alpha=0.16, divide by N, magnitude),
// so it tests the maths, NOT Chrome's implementation. See the browser check in the README.
const { yin, bandEdges, makeBandMap, POWER_CAL, AudioFeatures } = require('./audio.js');

let fails = 0;
const check = (name, ok, extra = '') => { if (!ok) fails++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };

function synth(sr, n, partials, noise = 0) {
    const x = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        let v = 0;
        for (const [f, a] of partials) v += a * Math.sin(2 * Math.PI * f * i / sr);
        x[i] = v + noise * (Math.random() * 2 - 1);
    }
    return x;
}

// ── YIN ──
for (const sr of [44100, 48000]) {
    for (const f of [53.3, 110, 220, 440, 906, 1760]) {
        const r = yin(synth(sr, 4096, [[f, 0.3]]), sr);
        const cents = r ? 1200 * Math.log2(r.hz / f) : NaN;
        check(`yin sine ${f} Hz @${sr}`, r && r.voiced && Math.abs(cents) < 5, r ? `-> ${r.hz.toFixed(2)} Hz (${cents.toFixed(2)} cents)` : 'null');
    }
}
{   // missing fundamental-ish: strong 2nd and 3rd harmonic, weak f0. Spectral peak would say 2*f0.
    const sr = 48000, f0 = 100;
    const r = yin(synth(sr, 4096, [[f0, 0.1], [2 * f0, 0.5], [3 * f0, 0.4]]), sr);
    check('yin harmonic-heavy tone returns f0, not loudest partial', r && Math.abs(r.hz - f0) < 1, r ? `-> ${r.hz.toFixed(2)} Hz` : 'null');
}
{
    const r = yin(synth(48000, 4096, [], 0.3), 48000);
    check('yin white noise is unvoiced', r && !r.voiced, r ? `aperiodicity ${r.aperiodicity.toFixed(2)}` : 'null');
    check('yin silence returns null', yin(new Float32Array(4096), 48000) === null);
}
{
    const sr = 48000, x = synth(sr, 4096, [[440, 0.3]]), t0 = process.hrtime.bigint();
    const scratch = new Float32Array(Math.ceil(sr / 50) + 2);
    for (let i = 0; i < 200; i++) yin(x, sr, {}, scratch);
    console.log(`INFO yin cost (worst case, 50 Hz tauMax): ${(Number(process.hrtime.bigint() - t0) / 200 / 1e6).toFixed(2)} ms/frame`);
}

// ── Web Audio FFT emulation ──
function analyserDb(x, N) {
    const w = i => 0.42 - 0.5 * Math.cos(2 * Math.PI * i / N) + 0.08 * Math.cos(4 * Math.PI * i / N);
    const out = new Float32Array(N / 2);
    const xs = Float64Array.from({ length: N }, (_, i) => x[x.length - N + i] * w(i));
    for (let k = 0; k < N / 2; k++) {
        let re = 0, im = 0;
        for (let n = 0; n < N; n++) { const a = -2 * Math.PI * k * n / N; re += xs[n] * Math.cos(a); im += xs[n] * Math.sin(a); }
        out[k] = 20 * Math.log10(Math.hypot(re, im) / N);
    }
    return out;
}
function features(sr, x) {
    const N = 4096;
    const fake = { fftSize: N, frequencyBinCount: N / 2,
        getFloatFrequencyData(a) { a.set(analyserDb(x, N)); }, getFloatTimeDomainData(a) { a.set(x.subarray(x.length - N)); } };
    const f = new AudioFeatures({ sampleRate: sr }, fake);
    f.update();
    return f;
}
{
    const sr = 48000, A = 0.1;                       // -20 dBFS peak sine  ->  mean-square -23 dB
    const f = features(sr, synth(sr, 4096, [[1000, A]]));
    check('1 kHz sine, -20 dBFS peak: avg level ~ -23 dB', Math.abs(f.avgDb + 23) < 1.0, `avgDb = ${f.avgDb.toFixed(2)}`);
    check('1 kHz sine lands in mids band', f.midsDb > f.bassDb + 30 && f.midsDb > f.highsDb + 30,
          `bass ${f.bassDb.toFixed(1)} mids ${f.midsDb.toFixed(1)} highs ${f.highsDb.toFixed(1)}`);
    check('yin through AudioFeatures', f.pitch && Math.abs(f.pitch.hz - 1000) < 2, f.pitch ? f.pitch.hz.toFixed(2) : 'null');
    check('spectral peak ~1 kHz', f.specPeak && Math.abs(f.specPeak.hz - 1000) < 3, f.specPeak ? f.specPeak.hz.toFixed(2) : 'null');
    const bar = f.bars.indexOf(Math.max(...f.bars)), e = f.barEdges;
    check('1 kHz bar is the loudest bar', e[bar] <= 1000 && 1000 < e[bar + 1] * 1.2, `bar ${bar}: ${e[bar].toFixed(0)}–${e[bar + 1].toFixed(0)} Hz`);
}

// ── band mapping ──
{
    const e = bandEdges(20, 20000, 3);
    check('control bands are 20/200/2000/20000 Hz', [20, 200, 2000, 20000].every((v, i) => Math.abs(e[i] - v) < 1e-6), Array.from(e).map(v => v.toFixed(0)).join(' '));
    for (const sr of [44100, 48000]) {
        const m = makeBandMap(bandEdges(20, Math.min(20000, sr / 2), 48, 'log'), sr, 4096);
        const overlapBands = m.filter(b => b.w && b.w.length).length;
        console.log(`INFO @${sr}: ${overlapBands}/48 log bars use overlap-weighted bins; bin width ${(sr / 4096).toFixed(2)} Hz`);
    }
    const mel = bandEdges(20, 20000, 48, 'mel');
    check('mel edges monotonic and span 20–20k', mel.every((v, i) => i === 0 || v > mel[i - 1]) && Math.abs(mel[0] - 20) < 1e-6 && Math.abs(mel[48] - 20000) < 1e-3);
}
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);