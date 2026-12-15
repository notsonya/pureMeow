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
| Per-frame stepping | Artistic license | Motion speed depends on frame rate, not real time. |
| `particleCount`, `colorMix`, `opacity` | Artistic license | Rendering choices. |

### Audio analysis

| Feature | Category | Notes |
|---|---|---|
| FFT spectrum | Physics (measurement) | Real frequency analysis via the Web Audio `AnalyserNode` (dB-scaled byte data). |
| `bass` / `mids` / `highs` / `avg` | Physics (measurement), nonstandard | Bands are fractions of FFT bins (0–10%, 10–50%, 50–100%), not standard hertz ranges. At 48 kHz, "bass" spans roughly 0–2.4 kHz. Each value is read from a separate FFT snapshot. |
| Spectrum labels "20hz–20khz" | Inaccurate | Display is linear and runs to the Nyquist frequency (~24 kHz at 48 kHz). |
| Beat detection | Artistic license | A tap-tempo metronome. It does not analyse the audio. |

### Quantum drive

| Feature | Category | Notes |
|---|---|---|
| Graph state → `m`, `n`, `a`, `b` | Metaphor | The app requests graph-v1 without `operations`, so the engine builds a random target state. The values used come from `tomography`, which the engine computes classically before the circuit runs; they are identical in `emu`, `fake` and `qpu` mode. The circuit's measurement results are discarded. |
| Random numbers, `emu` mode (default) | Metaphor | Classical simulator output, which the engine itself grades `simulator-baseline`, `certified: false`. |
| Random numbers, `qpu` mode | Physics, heavily diluted | Hardware randomness with a min-entropy certificate, but each value is reused ~160,000 times between refreshes. Currently unreachable: the client times out after 120 s, shorter than typical queue times. |
| Randomness certificate | Unused | Returned and discarded. The Bell witness is off, and cannot be enabled in `emu` at 20 qubits (the witness adds 8 and `emu` caps at 20). |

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