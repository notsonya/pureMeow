// moth-quantum.js — Moth Quantum API client + "quantum drive" for the pureMeow Chladni renderer
//
// Jobs are async (submit -> poll -> result, seconds each), so nothing here is
// called per frame. The drive fetches in the background, caches the results,
// and the render loop only reads from the cache.

class MothQuantum {
    constructor({ apiKey, base = 'https://api.mothquantum.com/api/v1' } = {}) {
        this.apiKey = apiKey;
        this.base = base;
    }

    async _fetch(path, opts = {}) {
        const res = await fetch(this.base + path, {
            ...opts,
            headers: {
                'Authorization': `Bearer ${this.apiKey}`,
                'Content-Type': 'application/json',
                ...(opts.headers || {})
            }
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 400)}`);
        return res.json();
    }

    me() { return this._fetch('/me'); }

    // Submit a job, long-poll until finished, return the engine's output object.
    async run(engineId, params, { timeoutMs = 120000 } = {}) {
        const job = await this._fetch(`/engines/${engineId}/process`, {
            method: 'POST',
            body: JSON.stringify({ params })
        });
        const deadline = Date.now() + timeoutMs;
        for (;;) {
            if (Date.now() > deadline) throw new Error(`job ${job.job_id} timed out`);
            const st = await this._fetch(`/jobs/${job.job_id}/status?wait=10s`);
            if (st.status === 'completed') break;
            if (st.status === 'failed' || st.status === 'cancelled') {
                throw new Error(`job ${st.status}: ${st.error?.message || st.error?.type || 'unknown'}`);
            }
        }
        const body = await this._fetch(`/jobs/${job.job_id}/result`);
        const r = body.result ?? body;
        return r.output ?? r;
    }

    // ── Quantum random floats in [0,1) (comet-qrng-v1) ────────────────────
    // mode 'emu' = simulator (pseudo-random baseline). 'qpu' = real IBM hardware.
    async fetchFloats(n = 1024, { mode = 'emu' } = {}) {
        const out = await this.run('comet-qrng-v1', {
            mode,
            num_qubits: 20,
            shots: 10000,
            output_bytes: n * 8,
            bell_witness: false,
            include_raw_counts: false,
            derive: { floats: n }
        });
        const f = out.random?.derived?.floats;
        let floats = Array.isArray(f) ? f : f?.values;
        if (!floats?.length && out.random?.hex) {           // fallback: build from raw bytes
            const hex = out.random.hex, bytes = [];
            for (let i = 0; i < hex.length; i += 2) bytes.push(parseInt(hex.substr(i, 2), 16));
            floats = [];
            for (let i = 0; i + 3 < bytes.length; i += 4) {
                floats.push(((bytes[i] << 24 | bytes[i+1] << 16 | bytes[i+2] << 8 | bytes[i+3]) >>> 0) / 4294967296);
            }
        }
        return { floats, certificate: out.certificate };
    }

    // ── Quantum graph state (graph-v1) → per-qubit Bloch vectors ──────────
    async fetchBloch({ numQubits = 4, seed = null, mode = 'emu' } = {}) {
        const params = { num_qubits: numQubits, shots: 256, mode };
        if (seed !== null) params.seed = seed;
        const out = await this.run('graph-v1', params);
        const b = out.tomography?.bloch;
        const list = Array.isArray(b)
            ? b
            : Object.keys(b || {}).sort((x, y) => x - y).map(k => b[k]);
        return list.map(v => ({ X: v.X ?? 0, Y: v.Y ?? 0, Z: v.Z ?? 0 }));
    }
}

class QuantumDrive {
    constructor(client, { mode = 'emu', graphEvery = 20000, rngEvery = 90000, smoothing = 0.02 } = {}) {
        this.client = client;
        this.mode = mode;
        this.graphEvery = graphEvery;
        this.rngEvery = rngEvery;
        this.smoothing = smoothing;
        this.pool = null;
        this.i = 0;
        this.bloch = [{X:0,Y:0,Z:0},{X:0,Y:0,Z:0},{X:0,Y:0,Z:0},{X:0,Y:0,Z:0}];
        this.target = null;
        this.driveParams = true;   // let the quantum state steer m, n, a, b
        this.useRandom = true;     // let quantum floats drive particle jitter
        this.onStatus = () => {};
        this._timers = [];
    }

    start() {
        const loop = (fn, ms) => { fn(); this._timers.push(setInterval(fn, ms)); };
        loop(() => this.refreshGraph(), this.graphEvery);
        loop(() => this.refreshRandom(), this.rngEvery);
    }
    stop() { this._timers.forEach(clearInterval); this._timers = []; }

    async refreshGraph() {
        try {
            const bloch = await this.client.fetchBloch({ mode: this.mode });
            if (bloch.length >= 4) {
                this.bloch = bloch;
                this.target = QuantumDrive.mapBloch(bloch);
                this.onStatus('graph ok');
            }
        } catch (e) { this.onStatus('graph error: ' + e.message); }
    }

    async refreshRandom() {
        try {
            const { floats } = await this.client.fetchFloats(1024, { mode: this.mode });
            if (floats?.length) { this.pool = floats; this.onStatus(`qrng ok (${floats.length} floats)`); }
        } catch (e) { this.onStatus('qrng error: ' + e.message); }
    }

    // Bloch vectors -> Chladni params. m/n are mode numbers, a/b are the mix weights.
    static mapBloch(b) {
        let m = 2 + Math.round(((b[0].Z + 1) / 2) * 5);
        let n = 2 + Math.round(((b[1].Z + 1) / 2) * 5);
        if (m === n) n += 1;   // m == n cancels the pattern to zero
        const w = v => (v < 0 ? -1 : 1) * (0.4 + 0.6 * Math.abs(v));
        return { m, n, a: w(b[2].X), b: w(b[3].X) };
    }

    // Call once per frame, BEFORE live code runs (so live code can still override).
    step(params, dt = 1 / 60) {
        if (!this.driveParams || !this.target) return;
        // Same feel as before at 60 fps, but independent of frame rate.
        const s = 1 - Math.pow(1 - this.smoothing, dt * 60);
        for (const k of ['m', 'n', 'a', 'b']) params[k] += (this.target[k] - params[k]) * s;
    }

    // Drop-in replacement for Math.random(). Quantum floats act as the seed table;
    // the golden-ratio rotation keeps the stream uniform and stops the 1024-value
    // pool from showing up as a repeating lattice across 15k particles.
    rand() {
        if (!this.useRandom || !this.pool) return Math.random();
        const v = this.pool[this.i % this.pool.length];
        this.i = (this.i + 1) % 10000000;
        return (v + this.i * 0.6180339887498949) % 1;
    }

    // Values exposed to live code as q0..q3 (each in 0..1)
    context() {
        const c = {};
        this.bloch.forEach((v, i) => { c['q' + i] = (v.Z + 1) / 2; });
        return c;
    }
}

window.MothQuantum = MothQuantum;
window.QuantumDrive = QuantumDrive;