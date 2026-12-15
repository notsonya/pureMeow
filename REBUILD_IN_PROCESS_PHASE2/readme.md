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
| Plate model | Physics | Kirchhoff–Love thin plate, square, simply supported edges. Modes sin(mπx)·sin(nπy); f_mn = (π/2)(m²+n²)/L²·√(D/ρh), D = Eh³/12(1−ν²). Default 30 cm × 1 mm steel: (1,1) = 53.3 Hz, (3,5) = 906 Hz. Not the free-edged plate Chladni used. |
| Audio drive | Physics (linear response) | Single-frequency point drive at the dominant spectral peak (4096-point FFT, parabolic interpolation, 40–4000 Hz, gated at −70 dB). Each mode's amplitude is w_mn(x₀,y₀)·H_mn(ω) with modal damping set by Q, normalised to 1 on resonance. Other spectral components are ignored. |
| Q = 30 | Chosen parameter | Lower than a real steel plate (hundreds) so resonances are wide enough to hit with music. |
| Drive point | Physics | Default (0.37, 0.23). Sets the a/b balance within each degenerate pair; a centre drive excites only odd–odd modes. |
| Manual modes (`m`, `n`, `a`, `b`) | Artistic license | Live code and the quantum drive choose modes directly. Mode numbers are rounded to integers, and a and b are set directly instead of by a drive point. |
| Mode transitions | Artistic license | Whole-mode coefficients blend with τ = 0.25 s. A real plate rings up in 2Q/ω ≈ 10 ms at 906 Hz. |
| Heavy sand | Physics (qualitative) | Itô diffusion with D ∝ (vibrationStrength·|u|)². Its stationary density is ∝ 1/D, so sand concentrates on nodal lines. A minimum step of 0.001 keeps the lines slightly alive. |
| Light powder | Phenomenological | Drift up ∇|u|² toward antinodes, mimicking Faraday's 1831 observation of fine powder. Not a simulation of the air currents that cause it. |
| Plate rendering | Physics | Drawn square and letterboxed. Particles reflect at the edges, and the simply supported edges are themselves nodal lines. |
| Nodal-line overlay | Physics (analytic) | Marching squares on a 128² grid of the in-phase field. Exact when all coefficients share a phase (manual modes, an isolated resonance, a degenerate pair); approximate otherwise. |
| On-node measurement | Measurement | Fraction of sand within ε = 0.01 L of a nodal line, estimated as |P|/|∇P| on up to 2,000 particles every 0.25 s. Compared with 2,000 evenly spread points to give an enrichment ratio. Exportable as CSV. |
| vibrationStrength | Artistic license | Scales the sand's response; not a physical amplitude. |

### Audio analysis
 
Implemented in `audio.js`; `audio-test.js` checks it against synthetic signals.
 
| Feature | Category | Notes |
|---|---|---|
| FFT spectrum | Physics (measurement) | `AnalyserNode.getFloatFrequencyData`, read once per frame (4096-point, Blackman window, `smoothingTimeConstant` 0.8, so levels lag by roughly 0.2 s). Power is recovered from dB and calibrated to dBFS from the spec's window energy (0.3046), so a full-scale sine reads −3 dB. Checked against a spec-emulating FFT in Node; not yet checked against Chrome's own output. |
| `bass` / `mids` / `highs` | Physics (measurement) | Three equal-width log bands, 20–200, 200–2000 and 2000–20000 Hz (capped at Nyquist), built from `ctx.sampleRate`. Each is the summed power in its bins, in dBFS, mapped linearly from [−80, −20] dB to 0–1. `avg` is the same over 20 Hz–20 kHz. These levels are on a different scale from v2.0, so live-code constants need retuning. |
| Spectrum display | Physics (measurement) | 48 bars, log-spaced (or Mel) from 20 Hz to 20 kHz, same power-in-band measure. At 4096 points the bins are ~11.7 Hz wide at 48 kHz, so the 4 lowest bars are narrower than one bin and are interpolated. |
| Pitch (`pitch.hz`) | Physics (measurement) | YIN (de Cheveigné & Kawahara 2002), steps 1–4: difference function, cumulative mean normalisation, absolute threshold 0.10, parabolic interpolation. Steps 5–6 omitted. Range 50–2000 Hz, window 1024 samples. Within 2 cents on synthetic sines from 53 Hz to 1.76 kHz. Returns f0 rather than the loudest partial when the fundamental is weak. Reports `voiced` and `clarity` (1 − d′). |
| Drive source | Chosen parameter | `params.driveSource` is `'peak'` (loudest spectral bin, the v2.0 behaviour) or `'yin'` (voiced YIN f0 only). The plate is driven at one frequency either way. |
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