// plate.js — physical plate model for pureMeow
//
// Model: thin square plate, Kirchhoff–Love theory, simply supported edges.
//   mode shapes   w_mn(x, y) = sin(mπx) sin(nπy),          x, y in plate units [0, 1]
//   frequencies   f_mn = (π/2) · (m² + n²) / L² · √(D / ρh),  D = E h³ / 12(1 − ν²)
// Driven at a point (x0, y0) at angular frequency ω, modal damping set by Q:
//   c_mn = w_mn(x0, y0) · (ω_mn² / Q) / (ω_mn² − ω² + i·ω·ω_mn / Q)
// normalised so |c| = 1 exactly on resonance with the drive point at an antinode.

(function () {
    const MATERIALS = {
        steel:     { E: 200e9, nu: 0.30, rho: 7850 },
        aluminium: { E: 69e9,  nu: 0.33, rho: 2700 },
        brass:     { E: 100e9, nu: 0.34, rho: 8500 },
        glass:     { E: 70e9,  nu: 0.22, rho: 2500 }
    };

    class Plate {
        constructor(maxMode = 14) {
            this.M = maxMode;
            this.material = 'steel';
            this.L = 0.30;
            this.h = 0.001;
            this.Q = 30;
            this.x0 = 0.37;
            this.y0 = 0.23;
            this.tau = 0.25;
            this.maxActive = 8;

            this.modes = [];
            for (let m = 1; m <= this.M; m++)
                for (let n = 1; n <= this.M; n++) this.modes.push({ m, n, f: 0, w: 0, F: 0 });
            const K = this.modes.length;
            this.re = new Float64Array(K);  this.im = new Float64Array(K);
            this.tRe = new Float64Array(K); this.tIm = new Float64Array(K);

            this.active = []; this.am = []; this.an = [];
            this.aRe = []; this.aIm = []; this.amp = [];
            this.cosT = 1; this.sinT = 0;
            this.driveHz = null;

            this._sx = new Float64Array(this.M + 1); this._sy = new Float64Array(this.M + 1);
            this._cx = new Float64Array(this.M + 1); this._cy = new Float64Array(this.M + 1);
            this._contour = new Float32Array(0); this._contourAge = Infinity;
            this.configure({});
        }

        configure({ material, sizeCm, thicknessMm, Q, driveX, driveY } = {}) {
            if (material && MATERIALS[material]) this.material = material;
            const pos = v => Number.isFinite(v) && v > 0;
            if (pos(sizeCm)) this.L = sizeCm / 100;
            if (pos(thicknessMm)) this.h = thicknessMm / 1000;
            if (pos(Q)) this.Q = Q;
            if (driveX >= 0 && driveX <= 1) this.x0 = driveX;
            if (driveY >= 0 && driveY <= 1) this.y0 = driveY;
            const { E, nu, rho } = MATERIALS[this.material];
            this.D = E * this.h ** 3 / (12 * (1 - nu * nu));
            this.rhoH = rho * this.h;
            const c = (Math.PI / 2) * Math.sqrt(this.D / this.rhoH) / (this.L * this.L);
            for (const md of this.modes) {
                md.f = c * (md.m * md.m + md.n * md.n);
                md.w = 2 * Math.PI * md.f;
                md.F = Math.sin(md.m * Math.PI * this.x0) * Math.sin(md.n * Math.PI * this.y0);
            }
            this.truncated = 4000 / c > this.M * this.M;
        }

        index(m, n) { return (m - 1) * this.M + (n - 1); }
        freqHz(m, n) { return this.modes[this.index(m, n)].f; }

        update(dt, { driveHz = null, resonance = 0, manual = null } = {}) {
            const K = this.modes.length, M = this.M;
            const r = Math.max(0, Math.min(1, Number(resonance) || 0));
            this.tRe.fill(0); this.tIm.fill(0);
            this.driveHz = driveHz;

            if (r > 0 && driveHz > 0) {
                const w = 2 * Math.PI * driveHz;
                for (let k = 0; k < K; k++) {
                    const md = this.modes[k], wk2 = md.w * md.w;
                    const a = wk2 - w * w;
                    const b = w * md.w / this.Q;
                    const s = r * md.F * (wk2 / this.Q) / (a * a + b * b);
                    this.tRe[k] += s * a;
                    this.tIm[k] -= s * b;
                }
            }
            if (r < 1 && manual) {
                const ci = v => Math.max(1, Math.min(M, Math.round(Number(v) || 1)));
                const list = Array.isArray(manual) ? manual : [
                    { m: manual.m, n: manual.n, c: Number.isFinite(manual.a) ? manual.a : 1 },
                    { m: manual.n, n: manual.m, c: Number.isFinite(manual.b) ? manual.b : 1 }
                ];
                for (const t of list) {
                    if (t && Number.isFinite(t.c)) {
                        this.tRe[this.index(ci(t.m), ci(t.n))] += (1 - r) * t.c;
                    }
                }
            }
            const alpha = 1 - Math.exp(-Math.max(0, dt) / this.tau);
            const live = [];
            for (let k = 0; k < K; k++) {
                if (!Number.isFinite(this.tRe[k]) || !Number.isFinite(this.tIm[k])) { this.tRe[k] = 0; this.tIm[k] = 0; }
                this.re[k] += (this.tRe[k] - this.re[k]) * alpha;
                this.im[k] += (this.tIm[k] - this.im[k]) * alpha;
                if (!Number.isFinite(this.re[k]) || !Number.isFinite(this.im[k])) { this.re[k] = 0; this.im[k] = 0; }
                const mag = Math.hypot(this.re[k], this.im[k]);
                if (mag > 1e-4) live.push([mag, k]);
            }
            live.sort((p, q) => q[0] - p[0]);
            this.active = live.slice(0, this.maxActive).map(p => p[1]);

            if (this.active.length) {
                const k0 = this.active[0], ph = Math.atan2(this.im[k0], this.re[k0]);
                this.cosT = Math.cos(ph); this.sinT = Math.sin(ph);
            }
            this.am = []; this.an = []; this.aRe = []; this.aIm = []; this.amp = [];
            for (const k of this.active) {
                this.am.push(this.modes[k].m); this.an.push(this.modes[k].n);
                this.aRe.push(this.re[k]); this.aIm.push(this.im[k]);
                this.amp.push(this.re[k] * this.cosT + this.im[k] * this.sinT);
            }
            this._contourAge++;
        }

        // sin(kπx), sin(kπy) for k = 0..M via the Chebyshev recurrence.
        _tables(x, y, withCos) {
            const M = this.M, sx = this._sx, sy = this._sy;
            const s1x = Math.sin(Math.PI * x), c1x = Math.cos(Math.PI * x);
            const s1y = Math.sin(Math.PI * y), c1y = Math.cos(Math.PI * y);
            sx[0] = 0; sx[1] = s1x; sy[0] = 0; sy[1] = s1y;
            for (let k = 2; k <= M; k++) {
                sx[k] = 2 * c1x * sx[k - 1] - sx[k - 2];
                sy[k] = 2 * c1y * sy[k - 1] - sy[k - 2];
            }
            if (withCos) {
                const cx = this._cx, cy = this._cy;
                cx[0] = 1; cx[1] = c1x; cy[0] = 1; cy[1] = c1y;
                for (let k = 2; k <= M; k++) {
                    cx[k] = 2 * c1x * cx[k - 1] - cx[k - 2];
                    cy[k] = 2 * c1y * cy[k - 1] - cy[k - 2];
                }
            }
        }

        magnitude(x, y) {
            if (!this.am.length) return 0;
            this._tables(x, y, false);
            let R = 0, I = 0;
            for (let t = 0; t < this.am.length; t++) {
                const s = this._sx[this.am[t]] * this._sy[this.an[t]];
                R += this.aRe[t] * s; I += this.aIm[t] * s;
            }
            return Math.sqrt(R * R + I * I);
        }

        gradMag2(x, y, out) {
            out.gx = 0; out.gy = 0; out.mag = 0;
            if (!this.am.length) return out;
            this._tables(x, y, true);
            const sx = this._sx, sy = this._sy, cx = this._cx, cy = this._cy, PI = Math.PI;
            let R = 0, I = 0, Rx = 0, Ry = 0, Ix = 0, Iy = 0;
            for (let t = 0; t < this.am.length; t++) {
                const m = this.am[t], n = this.an[t];
                const s = sx[m] * sy[n], dx = m * PI * cx[m] * sy[n], dy = n * PI * sx[m] * cy[n];
                R += this.aRe[t] * s;  I += this.aIm[t] * s;
                Rx += this.aRe[t] * dx; Ry += this.aRe[t] * dy;
                Ix += this.aIm[t] * dx; Iy += this.aIm[t] * dy;
            }
            out.gx = 2 * (R * Rx + I * Ix);
            out.gy = 2 * (R * Ry + I * Iy);
            out.mag = Math.sqrt(R * R + I * I);
            return out;
        }

        nodeDistance(x, y) {
            this._tables(x, y, true);
            const sx = this._sx, sy = this._sy, cx = this._cx, cy = this._cy, PI = Math.PI;
            let P = 0, Px = 0, Py = 0;
            for (let t = 0; t < this.am.length; t++) {
                const m = this.am[t], n = this.an[t], a = this.amp[t];
                P += a * sx[m] * sy[n];
                Px += a * m * PI * cx[m] * sy[n];
                Py += a * n * PI * sx[m] * cy[n];
            }
            const g = Math.hypot(Px, Py);
            return g > 1e-12 ? Math.abs(P) / g : Infinity;
        }

        contour(N = 128) {
            if (this._contourAge < 3) return this._contour;
            this._contourAge = 0;
            const M = this.M, A = this.am.length;
            if (!A) return (this._contour = new Float32Array(0));
            if (!this._S || this._SN !== N) {
                this._SN = N; this._S = new Float64Array(N * (M + 1));
                for (let i = 0; i < N; i++)
                    for (let k = 0; k <= M; k++) this._S[i * (M + 1) + k] = Math.sin(k * Math.PI * (i + 0.5) / N);
            }
            const S = this._S, V = new Float64Array(N * N);
            for (let j = 0; j < N; j++)
                for (let i = 0; i < N; i++) {
                    let v = 0;
                    for (let t = 0; t < A; t++) v += this.amp[t] * S[i * (M + 1) + this.am[t]] * S[j * (M + 1) + this.an[t]];
                    V[j * N + i] = v;
                }
            const seg = [], g = u => (u + 0.5) / N;
            const push = (p, q) => seg.push(p[0], p[1], q[0], q[1]);
            for (let j = 0; j < N - 1; j++)
                for (let i = 0; i < N - 1; i++) {
                    const v0 = V[j * N + i], v1 = V[j * N + i + 1], v2 = V[(j + 1) * N + i + 1], v3 = V[(j + 1) * N + i];
                    const b0 = v0 > 0, b1 = v1 > 0, b2 = v2 > 0, b3 = v3 > 0;
                    if (b0 === b1 && b1 === b2 && b2 === b3) continue;
                    const e = [null, null, null, null];
                    if (b0 !== b1) { const t = v0 / (v0 - v1); e[0] = [g(i + t), g(j)]; }
                    if (b1 !== b2) { const t = v1 / (v1 - v2); e[1] = [g(i + 1), g(j + t)]; }
                    if (b2 !== b3) { const t = v2 / (v2 - v3); e[2] = [g(i + 1 - t), g(j + 1)]; }
                    if (b3 !== b0) { const t = v3 / (v3 - v0); e[3] = [g(i), g(j + 1 - t)]; }
                    const pts = e.filter(Boolean);
                    if (pts.length === 2) push(pts[0], pts[1]);
                    else if (pts.length === 4) {
                        const centre = (v0 + v1 + v2 + v3) / 4 > 0;
                        if (centre === b0) { push(e[0], e[1]); push(e[2], e[3]); }
                        else               { push(e[3], e[0]); push(e[1], e[2]); }
                    }
                }
            return (this._contour = new Float32Array(seg));
        }

        measure(particles, eps = 0.01, skipFirst = 0, sample = 2000) {
            if (!this.am.length) return null;
            const step = Math.max(1, Math.floor((particles.length - skipFirst) / sample));
            let hit = 0, tot = 0;
            for (let i = skipFirst; i < particles.length; i += step) {
                tot++;
                if (this.nodeDistance(particles[i].x, particles[i].y) < eps) hit++;
            }
            if (!tot) return null;
            const a1 = 0.7548776662466927, a2 = 0.5698402909980532, B = 2000;
            let bh = 0;
            for (let i = 1; i <= B; i++) if (this.nodeDistance((i * a1) % 1, (i * a2) % 1) < eps) bh++;
            const frac = hit / tot, base = bh / B;
            return { frac, base, enrichment: base > 0 ? frac / base : NaN };
        }

        describe(count = 3) {
            return this.active.slice(0, count).map(k => {
                const md = this.modes[k];
                return { m: md.m, n: md.n, hz: md.f, weight: Math.hypot(this.re[k], this.im[k]) };
            });
        }
    }

    window.Plate = Plate;
    window.PLATE_MATERIALS = MATERIALS;
})();