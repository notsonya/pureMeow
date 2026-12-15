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
| Spectrum display | Physics (measurement) | 48 bars, log-spaced (or Mel) from 20 Hz to 20 kHz, same power-in-band measure. Band power is the sum of bin power weighted by each bin's overlap with the band. |
| Pitch (`pitch.hz`) | Physics (measurement) | YIN (de Cheveigné & Kawahara 2002), steps 1–4: difference function, cumulative mean normalisation, absolute threshold 0.10, parabolic interpolation. Steps 5–6 omitted. Range 50–2000 Hz, window 1024 samples. Within 2 cents on synthetic sines from 53 Hz to 1.76 kHz. Returns f0 rather than the loudest partial when the fundamental is weak. Reports `voiced` and `clarity` (1 − d′). |
| Drive source | Chosen parameter | `params.driveSource` is `'peak'` (loudest spectral bin, the v2.0 behaviour) or `'yin'` (voiced YIN f0 only). The plate is driven at one frequency either way. |
| Beat detection | Artistic license | A tap-tempo metronome. It does not analyse the audio. |
 

### Quantum drive

| Feature | Category | Notes |
|---|---|---|
| Graph state → four plate modes | Encoding (metaphor) | Measured Z-basis probabilities map to amplitudes over the degenerate modes (1,8), (8,1), (4,7), and (7,4). The app requests graph-v1 with explicit state targets and uses measurement counts, not tomography. Bitstrings follow the API's documented qubit-0-leftmost order; verify with the diagnostic in `n-moth.html`. |
| Ideal vs measured | Measurement | The panel shows ideal probabilities beside `emu` and `qpu` counts, plus total variation distance (TVD) from ideal. No claim about noise is made from TVD alone. |
| Collapse | Artistic license | Chooses one outcome from the selected counts, weighted by count, using the quantum-seeded PRNG when enabled. It displays the corresponding mode for 2.5 seconds and can be triggered manually, from live code, or on beats when enabled. |
| Entangle/correlate toggle | Artistic license | The entangle toggle applies a CNOT-style correlation. Z-basis counts cannot distinguish it from a classically correlated mixture, so it is a visual encoding, not a demonstration of entanglement. |
| Random seed and particle jitter | Quantum-seeded PRNG (emulated) | A 16-byte seed is requested from `comet-qrng-v1` using 20 qubits and 10,000 shots in `emu`, then expanded locally with xoshiro128**. This is simulator output, not hardware randomness. The UI reports the returned certificate grade or “no certificate returned.” |
| Real quantum hardware | Unavailable | Remains unavailable until a `qpu` job actually completes. A denied or failed request displays “hardware unavailable on this key”; it does not switch the on-screen hardware status. |
| Live-code probabilities | Measurement context | `p00`, `p01`, `p10`, and `p11` expose the currently selected probability distribution when available. |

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
measurement with nonstandard band definitions. The graph-state encoding is a
metaphor driven by sampled probabilities; the default run and seed are
simulated. The UI says **“SIMULATED, nothing here ran on quantum hardware”**
until a `qpu` job completes.