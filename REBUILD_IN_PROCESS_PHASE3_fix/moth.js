// moth-quantum.js — Moth Quantum API client + "quantum drive" for the pureMeow Chladni renderer
//
// Jobs are async (submit -> poll -> result, seconds each), so nothing here is
// called per frame. The drive fetches in the background, caches the results,
// and the render loop only reads from the cache.

function makePRNG(seed) {
    const s = Uint32Array.from(seed);
    if (s.length !== 4) throw new Error('xoshiro128** needs four 32-bit seed words');
    if (!s.some(value => value !== 0)) s[0] = 1;
    const rotl = (value, shift) => (value << shift) | (value >>> (32 - shift));
    return () => {
        const result = Math.imul(rotl(Math.imul(s[1], 5) >>> 0, 7), 9) >>> 0;
        const t = s[1] << 9;
        s[2] ^= s[0];
        s[3] ^= s[1];
        s[1] ^= s[2];
        s[0] ^= s[3];
        s[2] ^= t;
        s[3] = rotl(s[3], 11);
        return result / 0x100000000;
    };
}

class MothQuantum {
    #apiKey;
    constructor({ apiKey, base = 'https://api.mothquantum.com/api/v1' } = {}) {
        this.#apiKey = apiKey;
        this.base = base;
    }

    async _fetch(path, opts = {}) {
        const res = await fetch(this.base + path, {
            ...opts,
            headers: {
                'Authorization': `Bearer ${this.#apiKey}`,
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
            const t0 = performance.now();
            const st = await this._fetch(`/jobs/${job.job_id}/status?wait=10s`);
            if (st.status === 'completed') break;
            if (st.status === 'failed' || st.status === 'cancelled') {
                throw new Error(`job ${st.status}: ${st.error?.message || st.error?.type || 'unknown'}`);
            }
            if (performance.now() - t0 < 500) await new Promise(resolve => setTimeout(resolve, 1000));
        }
        const body = await this._fetch(`/jobs/${job.job_id}/result`);
        const r = body.result ?? body;
        console.debug('[moth]', engineId, r.output ?? r);
        return r.output ?? r;
    }

    async fetchCounts({ operations, numQubits = 2, shots = 1024, mode = 'emu', timeoutMs = 120000 } = {}) {
        const out = await this.run('graph-v1', {
            num_qubits: numQubits, shots, mode, operations
        }, { timeoutMs });
        return { counts: QuantumDrive.extractCounts(out), raw: out };
    }

    async fetchSeed(mode = 'emu') {
        if (!['emu', 'qpu'].includes(mode)) throw new Error(`unsupported QRNG mode: ${mode}`);
        const out = await this.run('comet-qrng-v1', {
            mode,
            num_qubits: 20,
            shots: 10000,
            output_bytes: 16,
            // The emu ceiling is 20 total qubits; the Bell witness adds 8 more.
            bell_witness: mode === 'qpu',
            include_raw_counts: false
        });
        const hex = out.random?.hex;
        if (typeof hex !== 'string' || !/^(?:[0-9a-f]{2}){16,}$/i.test(hex)) {
            throw new Error('no valid 16-byte seed returned');
        }
        const seed = new Uint32Array(4);
        for (let i = 0; i < seed.length; i++) seed[i] = parseInt(hex.slice(i * 8, i * 8 + 8), 16) >>> 0;
        if (!seed.some(value => value !== 0)) seed[0] = 1;
        return {
            seed,
            certificate: out.certificate ?? null,
            backend: out.provenance?.backend ?? null
        };
    }
}

class QuantumDrive {
    static MODES = { '00': [1, 8], '01': [8, 1], '10': [4, 7], '11': [7, 4] };

    static isHardware(mode, backend) {
        return mode === 'qpu' && typeof backend === 'string' && backend.length > 0 && !/emu|sim/i.test(backend);
    }

    constructor(client, { source = 'emu' } = {}) {
        this.client = client;
        this.theta = [Math.PI / 2, 0];
        this.entangle = true;
        this.source = source;
        this.results = { emu: null, qpu: null };
        this.job = { emu: 'idle', qpu: 'idle' };
        this.collapsedKey = null;
        this.holdMs = 2500;
        this.prng = null;
        this.useRandom = true;
        this.seedInfo = null;
        this.onStatus = () => {};
        this._collapseTimer = null;
    }

    get ideal() {
        return QuantumDrive.idealProbs(this.theta[0], this.theta[1], this.entangle);
    }

    start() {
        this.reseed('emu');
    }

    stop() {
        if (this._collapseTimer !== null) clearTimeout(this._collapseTimer);
        this._collapseTimer = null;
        this.collapsedKey = null;
    }

    static buildOps(t0, t1, entangle) {
        const z0 = Math.cos(t0), z1 = Math.cos(t1);
        const ops = [
            { type: 'bloch', qubit: 0, paulis: { X: entangle ? Math.sin(t0) * Math.sin(t1) : Math.sin(t0), Y: 0, Z: z0 } },
            { type: 'bloch', qubit: 1, paulis: { X: Math.sin(t1), Y: 0, Z: entangle ? z0 * z1 : z1 } },
            { type: 'relationship', qubits: [0, 1], paulis: { ZZ: entangle ? z1 : z0 * z1 } }
        ];
        return ops;
    }

    static extractCounts(out) {
        if (!out) return null;
        const direct = out.counts ?? out.raw?.counts ?? out.measurements?.counts ?? out.measurement?.counts;
        if (direct && typeof direct === 'object' && !Array.isArray(direct)) return direct;

        const rows = out.measurements ?? out.measurement;
        if (Array.isArray(rows)) {
            const counts = {};
            for (const row of rows) {
                const key = String(row.bitstring ?? row.bit_string ?? row.key ?? '').replace(/\s/g, '');
                const count = Number(row.count);
                if (/^[01]{2}$/.test(key) && Number.isFinite(count)) counts[key] = count;
            }
            return Object.keys(counts).length ? counts : null;
        }
        return null;
    }

    static idealProbs(t0, t1, entangle) {
        const p0 = [Math.cos(t0 / 2) ** 2, Math.sin(t0 / 2) ** 2];
        const p1 = [Math.cos(t1 / 2) ** 2, Math.sin(t1 / 2) ** 2];
        const probs = { '00': 0, '01': 0, '10': 0, '11': 0 };
        for (const q0 of [0, 1]) for (const q1 of [0, 1]) {
            const outQ1 = entangle ? q1 ^ q0 : q1;
            probs[`${q0}${outQ1}`] += p0[q0] * p1[q1];
        }
        return probs;
    }

    static countsToProbs(counts) {
        const keys = ['00', '01', '10', '11'];
        const clean = Object.fromEntries(keys.map(key => [key, Math.max(0, Number(counts[key]) || 0)]));
        const total = Object.values(clean).reduce((sum, value) => sum + value, 0) || 1;
        return Object.fromEntries(keys.map(key => [key, clean[key] / total]));
    }

    static tvd(p, q) {
        if (!p || !q) return null;
        return 0.5 * ['00', '01', '10', '11']
            .reduce((sum, key) => sum + Math.abs((p[key] || 0) - (q[key] || 0)), 0);
    }

    async measure(mode = 'emu') {
        if (!['emu', 'qpu'].includes(mode)) throw new Error(`unsupported measurement mode: ${mode}`);
        if (this.job[mode] === 'pending') return;
        this.job[mode] = 'pending';
        this.onStatus(`${mode}: pending`);
        try {
            const { counts, raw } = await this.client.fetchCounts({
                operations: QuantumDrive.buildOps(...this.theta, this.entangle),
                shots: 1024,
                mode,
                timeoutMs: mode === 'qpu' ? 30 * 60 * 1000 : 120000
            });
            if (!counts) throw new Error('no counts in graph-v1 result');
            this.results[mode] = {
                counts,
                probs: QuantumDrive.countsToProbs(counts),
                at: Date.now(),
                backend: raw.provenance?.backend ?? raw.mode ?? null,
                hardware: QuantumDrive.isHardware(mode, raw.provenance?.backend ?? raw.mode ?? null)
            };
            this.job[mode] = 'done';
            this.onStatus(mode === 'qpu' && !this.results[mode].hardware
                ? `qpu job returned, but backend "${this.results[mode].backend ?? 'unknown'}" is not confirmed as hardware`
                : `${mode}: measurement complete`);
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            this.job[mode] = `error: ${message}`;
            if (mode === 'qpu') {
                const accessDenied = /403|forbidden|run_quantum|feature/i.test(message);
                this.onStatus(accessDenied
                    ? `hardware unavailable on this key: ${message}`
                    : `qpu measurement failed: ${message}`);
            } else {
                this.onStatus(`emu measurement failed: ${message}`);
            }
        }
    }

    async reseed(mode = 'emu') {
        this.onStatus(mode === 'qpu' ? 'hardware seed: pending' : 'quantum-seeded PRNG (emulated): pending');
        try {
            const { seed, certificate, backend } = await this.client.fetchSeed(mode);
            this.prng = makePRNG(seed);
            this.seedInfo = {
                mode, certificate, backend,
                hardware: QuantumDrive.isHardware(mode, backend),
                at: Date.now()
            };
            const label = mode === 'qpu'
                ? `hardware PRNG${backend ? ` (${backend})` : ''}`
                : 'quantum-seeded PRNG (emulated)';
            const certificateLabel = certificate
                ? `certificate: ${certificate.grade || (certificate.certified ? 'certified' : 'uncertified')}`
                : 'no certificate returned';
            this.onStatus(`${label}; ${certificateLabel}`);
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            if (mode === 'qpu') {
                const accessDenied = /403|forbidden|run_quantum|feature/i.test(message);
                this.onStatus(accessDenied
                    ? `hardware unavailable on this key: ${message}`
                    : `qpu seed failed: ${message}`);
            } else {
                this.onStatus(`emulated seed failed: ${message}`);
            }
        }
    }

    collapse() {
        const result = this.results[this.source === 'ideal' ? 'emu' : this.source];
        if (this.collapsedKey) return;
        if (!result) {
            this.onStatus('no sampled counts to collapse; measure first');
            return;
        }
        const total = Object.values(result.counts).reduce((sum, count) => sum + (Number(count) || 0), 0);
        if (!(total > 0)) {
            this.onStatus('selected measurement has no counts');
            return;
        }
        let value = this.rand() * total;
        for (const key of ['00', '01', '10', '11']) {
            value -= Number(result.counts[key]) || 0;
            if (value < 0) {
                this.collapsedKey = key;
                break;
            }
        }
        if (!this.collapsedKey) return;
        this.onStatus(`collapsed to ${this.collapsedKey} for ${this.holdMs / 1000}s`);
        this._collapseTimer = setTimeout(() => {
            this.collapsedKey = null;
            this._collapseTimer = null;
            this.onStatus('collapse cleared');
        }, this.holdMs);
    }

    probs() {
        if (this.source === 'ideal') return this.ideal;
        return this.results[this.source]?.probs || null;
    }

    getManual() {
        const probs = this.probs();
        if (!probs) return null;
        return Object.keys(QuantumDrive.MODES).map(key => {
            const [m, n] = QuantumDrive.MODES[key];
            const c = this.collapsedKey ? (key === this.collapsedKey ? 1 : 0) : Math.sqrt(probs[key] || 0);
            return { m, n, c };
        });
    }

    rand() {
        return this.useRandom && this.prng ? this.prng() : Math.random();
    }

    context() {
        const probs = this.probs();
        if (!probs) return {};
        return Object.fromEntries(Object.entries(probs).map(([key, value]) => [`p${key}`, value]));
    }
}

window.MothQuantum = MothQuantum;
window.QuantumDrive = QuantumDrive;