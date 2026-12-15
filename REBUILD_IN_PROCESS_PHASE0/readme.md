## What's physics, what's metaphor, what's artistic license

pureMeow mixes real physics, borrowed ideas and aesthetic choices. This section
says which is which, so nobody (including me) mistakes a visual metaphor for a
scientific claim. It describes **v2.0 as it currently exists**, not planned work.

**Legend**

- **Physics:** grounded in an established physical or mathematical model,
  or a real measurement. Simplifications are noted.
- **Metaphor:** borrows the language or structure of a scientific idea, but the
  connection is interpretive, not causal.
- **Artistic license:** a design choice made for how it looks, sounds or feels,
  with no scientific claim attached.

---

### Chladni patterns

| Feature | Category | Notes |
|---|---|---|
| Mode shape `sin(nπx)·sin(mπy)` | Physics | Eigenmode of a square plate with simply supported edges (also of a fixed-edge membrane). Not a free-edged Chladni plate as Chladni used; that requires numerical methods (Ritz, 1909). |
| Superposition `a·ψ(n,m) + b·ψ(m,n)` | Physics | Valid because (m,n) and (n,m) share a frequency in a square plate, so any combination is also a mode. |
| Integer `m`, `n` | Physics | Only integer values satisfy the boundary conditions. |
| Non-integer `m`, `n` (from smoothing or live code) | Artistic license | Values like m = 3.4 are not vibrational modes. They produce visually smooth transitions only. |
| "m == n cancels to zero" (code comment) | Physics, partly | True only when a = −b. With a = b the result is a plain grid pattern. |
| Particles drift toward nodal lines | Physics (qualitative) | Modelled as a random walk whose step size grows with the absolute value of the field, so particles settle where the plate barely moves. This captures sand settling on nodes, not real granular dynamics. |
| Minimum step `0.001` | Artistic license | Keeps nodal lines slightly alive; real nodes don't move. |
| `vibrationStrength` | Artistic license | Free parameter, not tied to a physical amplitude or material. |
| Audio bands → `m`, `n` (via live code) | Metaphor | A real plate selects modes by resonant frequency. Here the mapping is chosen by the performer. |
| No plate size, material or frequency | Missing | Patterns have no physical units; the same figure appears regardless of pitch. |
| Edge clamping | Artistic license | Particles stick to the edges instead of bouncing back. Implementation shortcut. |
| Square plate stretched to canvas | Artistic license | The unit square fills the window, so displayed patterns are not square. |
| Time stepping | Physics (scaling) | Particle steps scale with √Δt, the scaling of Brownian motion, normalised to 60 fps. Δt is clamped at 0.1 s. Each step is uniform on ±amp per axis, so the effective diffusion coefficient is D(x,y) = (vibrationStrength·|u|)² / (6 · Δt_ref) with Δt_ref = 1/60 s. |
| `particleCount`, `colorMix`, `opacity` | Artistic license | Rendering choices. |

### Audio analysis

| Feature | Category | Notes |
|---|---|---|
| FFT spectrum | Physics (measurement) | Real frequency analysis via the Web Audio `AnalyserNode` (dB-scaled byte data). |
| `bass` / `mids` / `highs` / `avg` | Physics (measurement), nonstandard | Bands are fractions of FFT bins (0–10%, 10–50%, 50–100%), not standard hertz ranges. At 48 kHz, "bass" spans roughly 0–2.4 kHz. Each value is read from a separate FFT snapshot. |
| Spectrum labels "20hz–20khz" | Inaccurate | Display is linear and runs to the Nyquist frequency (~24 kHz at 48 kHz). |
| Beat detection | Artistic license | A tap-tempo metronome. It does not analyse the audio. |

### Quantum drive

Verified 2026-11-29 against the Moth Quantum API (v0.41.5), using browser-console diagnostics.

| Feature | Category | Notes |
|---|---|---|
| Real quantum hardware | Unavailable | This account lacks the `run_quantum` feature, so `qpu` requests are refused. The client would also time out first: it waits 120 s, and hardware queues take minutes to hours. |
| Graph state → `m`, `n`, `a`, `b` | Metaphor | The app requests graph-v1 without `operations` or `seed`, so the engine builds a random state on its server. The values used come from `tomography`, which is computed classically before the circuit runs. With seed 7 it was identical in noiseless and noisy emulation. Bloch vector lengths of 0.47–0.64 show a correlated, partly mixed state. For that state the mapping gives m = 5, n = 6, a ≈ 0.61, b ≈ 0.46. |
| Graph-state measurements | Physics (simulated), unused | Per-qubit ⟨Z⟩ from the measured counts matches the tomography within shot noise (0.23 vs 0.200, 0.41 vs 0.411, 0.61 vs 0.627 at 1,024 shots). These are the only values that come from executing the circuit, and the app discards them. |
| Sampling reproducibility | Documented | `seed` fixes the prepared state but not the sampling. Two seed-7 runs gave different counts, differing by a total variation distance (TVD) of 0.016 at 8,192 shots. |
| Noisy emulation (`fake_fez`) | Weak evidence | The request reached `fake_fez`, but `io_report` was empty, so the applied noise settings are unconfirmed. Its distribution differed from noiseless emulation by a TVD of 0.027, against a shot-noise baseline of 0.016. For this 4-qubit circuit, any noise effect is small. |
| Random numbers, `emu` mode (default) | Metaphor | Classical Aer simulator output (`provenance.backend: "aer"`). Statistically healthy: mean 0.517, variance 0.0864, lag-1 autocorrelation −0.019 over 1,024 floats. |
| Random numbers, `qpu` mode | Unavailable | Would come from Born-rule measurements on IBM hardware. Not reachable with this account. |
| Entropy accounting | Documented | No `certificate` field is returned in `emu`, contrary to the API docs. The `entropy` block reports h_bit 0.936 and a budget of 68,832 bits, which equals 200,000 raw bits × 0.936 − log₂(10,000!). The assumption-free budget is 0. The entropy is measured on simulator output, so it reflects statistical quality, not quantum origin. |
| `rand()` and particle jitter | Artistic license | 1,024 values refresh every 90 s while particles draw ~1.8 million values per second, so each value is reused ~160,000 times. A golden-ratio shift is added to each draw to hide the repetition. Statistically equivalent to `Math.random()`. |
| Smoothing toward quantum targets | Artistic license | Frame-rate independent (exponential approach, normalised to 60 fps). Still produces non-integer mode numbers. |
| `q0`–`q3` in live code | Metaphor | Derived from the classical tomography. No physical meaning in the pattern. |

### Live-coding language

| Feature | Category | Notes |
|---|---|---|
| Cat vocabulary (`purrr`, `whiskers`, `treble`, `volume`, `meow`, `mog`, `litter`, `kitten`, `tail`) | Metaphor | Renamed variables. Expressions are evaluated as JavaScript; there is no grammar or formal semantics yet. |
| `video` letter commands | Artistic license | Single letters mapped to visual effects. |
| `purr` command (Are.na clip selection) | Artistic license | Performance control. |

### Video layer

| Feature | Category | Notes |
|---|---|---|
| Negative, mirror, flip, posterize, sepia, scan lines, RGB shift, random offset | Artistic license | Image effects. |
| Edge detection (`edge`, `edgeAlt`) | Artistic license | Uses standard image-processing techniques (pixel differences, Laplacian kernel), applied for aesthetics. |
| Blob tracking | Artistic license | Uses background subtraction and connected components, a real computer-vision method, applied for aesthetics. |
| Feedback, DVD bounce | Artistic license | Visual effects. |
| Webcam, Are.na and MP4 sources | Artistic license | Input layers. |

---

**Summary:** the mode shapes and their superposition are real physics; the
particle behaviour is a qualitative physical model; the audio input is a real
measurement with nonstandard band definitions. The quantum drive and the
language are currently metaphors, and everything else is artistic license.