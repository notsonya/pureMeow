# The pureMeow language

A small live-coding language for steering a vibrating plate of sand with sound,
time and a little quantum randomness. It reads like Pascal (PascalABC.NET
style), one statement per line, with a cat vocabulary.

```pascal
plate := 30 cm
metal := steel
toe_beans := 15000

mog    := 3 + round(whiskers * 5)
litter := 5 + round(hiss * 5)
shiver := 0.005 + purrr * 0.08

if singing and yowl > 0.4 khz then
begin
  making_biscuits := 1
  pawX := fract(yowl / 1 khz)
end
else making_biscuits := 0

every 4 beats do peek
if purrr > 0.8 then polydactyl
stare xy
```

Files: `meowlang.js` (lexer, parser, checker, compiler), `live-lang.js` (the
adapter the app calls), `meowlang.test.js` (59 tests, run with
`node --test meowlang.test.js`).

---

## 1. What a program means

A program describes **how a plate and its sand respond to sound and time**. It
is not run once. It is re-read every frame, top to bottom, about 60 times a
second.

On each pass:

1. **Signals** hold the current sound and time (`purrr`, `whiskers`, `meow`, ...).
   You can read them but never set them.
2. **Assignments** set **settings** (`mog`, `plate`, `shiver`, ...). Values are
   clamped to each setting's safe range, so nothing you type can break the sim.
3. **Variables** you make yourself keep their value from pass to pass, and
   through edits. `n := n + 1` is a counter.
4. **Commands** (`polydactyl`, `peek`, `purr`, `stare`) act on the outside world.
5. The app then simulates the plate with the settings as they now stand.

Consequences worth knowing:

- Later lines win. If two lines set `mog`, the lower one is what the plate sees.
- A setting you never mention keeps whatever the control panel gave it.
- `polydactyl` and `peek` are **edge-triggered**: they fire when the line starts
  being reached, then wait until it has *not* been reached for a frame. So
  `if purrr > 0.8 then polydactyl` collapses once per loud moment, not 60
  times a second.
- `every 4 beats` fires when the beat count crosses a multiple of 4. It never
  fires on the first frame, so loading a program doesn't cause a stray hit.
- A loop that runs more than 50,000 iterations in one frame is stopped and an
  error is shown; the app keeps running.

### Live-coding behaviour

- **Compile on change only.** The text is parsed and checked when it changes,
  never per frame. A frame just runs pre-built code (about 2 microseconds for
  a typical program, measured in Node on a laptop-class sandbox).
- **Last good program keeps running.** If an edit has an error, the previous
  program carries on and the error is shown with its line number.
- **Warnings** don't stop anything. `toe_beens := 5000` makes a new variable
  rather than setting `toe_beans`, so you get "Did you mean 'toebeans'?".

---

## 2. Vocabulary

Every word is **case-insensitive and ignores underscores**, so `toe_beans`,
`toeBeans` and `TOEBEANS` are one word. `colour` and `color` are one word too:
`colourCoat`, `colorCoat` and `colour_coat` all work.

### Signals (read-only)

| Word | Means | Range / unit |
|---|---|---|
| `purrr` | bass level, 20-200 Hz | 0..1 |
| `whiskers` | mids level, 200-2000 Hz | 0..1 |
| `hiss` | highs level, 2-20 kHz | 0..1 |
| `roar` | whole-spectrum level | 0..1 |
| `meow` | time since start | seconds (`s`) |
| `yowl` * | pitch of the voiced sound (YIN) | Hz |
| `certainty` * | how clear that pitch is | 0..1 |
| `singing` * | 1 while the pitch is voiced, else 0 | 0 or 1 |
| `beat` * | beats counted since the beat trigger started | beats |
| `bpm` * | current tempo | plain number |
| `box00 box01 box10 box11` | quantum measurement probabilities (0 until a result exists) | 0..1 |

### Settings (assignable)

| Word | Means | Range | Unit |
|---|---|---|---|
| `mog` | mode number m (x direction) | 1-14 | |
| `litter` | mode number n (y direction) | 1-14 | |
| `kitten` | weight of mode (m,n) | -4..4 | |
| `tail` | weight of the mirrored mode (n,m) | -4..4 | |
| `making_biscuits` | blend: 1 = driven by audio, 0 = your manual modes | 0..1 | |
| `plate` | plate side length | 5-100 | cm |
| `thickness` | plate thickness | 0.1-10 | mm |
| `claws` | Q, how sharp the resonances are | 1-500 | |
| `pawX`, `pawY` | where the plate is driven | 0..1 | |
| `toe_beans` | grains of sand (whole number; restarts the sand when it changes) | 100-30000 | |
| `shiver` | how strongly the sand responds | 0-0.5 | |
| `catnip` | share of light powder that drifts to antinodes | 0-0.5 | |
| `fluffy` | grain opacity | 0..1 | |
| `colour_coat` | colour; also accepts the word `white` | 0..1 | |
| `zoomies` | animation speed | 0-10 | |
| `calico` | nodal-line overlay on/off | 0..1 | |
| `calico_width` | distance from a nodal line that counts as "on node" | 0.001-0.1 | |
| `fill` | 1 stretches the plate to fill the whole canvas instead of staying square | 0..1 | |
| `ear` * | what drives the plate: `peak` (loudest bin) or `yin` (pitch) | choice | |
| `metal` * | `steel`, `aluminium` (or `aluminum`), `brass`, `glass` | choice | |

### Commands

| Command | Does |
|---|---|
| `polydactyl` | quantum collapse: picks one outcome, holds it for 2.5 s (edge-triggered) |
| `peek` * | measures the quantum box (a new `emu` job, or `qpu` if that is the source) (edge-triggered) |
| `purr <name>` | switches the Are.na clip to the first whose name contains `<name>`. Takes the rest of the line. |
| `stare <letters>` | turns on video effects: `x` negative, `y` mirror, `z` flip, `a` edge, `b` posterize, `c` sepia, `d` offset, `e` edgeAlt, `f` scanLines, `g` rgbShift, `h` feedback, `i` dvd, `j` blob. `stare off` clears them. `video` is an alias. Takes the rest of the line. |

`purrr` (a signal) and `purr` (a command) are one letter apart on purpose.

\* provisional name: my suggestion, not yet agreed.

### Functions

`abs sign floor ceil round trunc frac fract sin cos tan atan arctan atan2 sqrt
sqr exp log ln pow min max clamp mix choose random`, and the constants `pi`,
`tau`, `true`, `false`.

`clamp(x, lo, hi)`, `mix(a, b, t)` and `choose(condition, a, b)` are the
non-Pascal additions; `choose` is the "if" you can use inside a calculation.
`Math.round(...)` from the old language is still accepted.

### Units

A number can carry a unit: `30 cm`, `2 mm`, `0.4 m`, `440 hz`, `1.5 khz`,
`500 ms`, `2 s`, `4 beats`.

- The checker knows what every value is a measurement of. `plate := 5 hz` is an
  error, `plate := plate + 5` is an error ("write 5 cm"), and `30 cm / 10 cm`
  is a plain `3`.
- A plain number assigned to a setting with a unit is read in that setting's own
  unit (`plate := 25` means 25 cm; `thickness := 2` means 2 mm).
- Trig and other maths functions accept any unit, so `sin(meow)` just works.
- Variables hold plain numbers. To store a measurement, divide by a unit:
  `w := plate / 1 cm`.

---

## 3. Syntax

One statement per line. `;` also separates statements. Words are
case-insensitive.

```
x := expr          x += expr   x -= expr   x *= expr   x /= expr
if cond then stmt [else stmt]
while cond do stmt
for i := a to b [step s] do stmt        (or downto)
repeat stmts until cond
every N beats do stmt
begin stmts end
```

- `=` and `:` also work as assignment at the start of a line (so old programs
  still run). Inside an expression, `=` means "equals".
- No declarations. The first assignment creates a variable; reading one that is
  never assigned is an error.
- Comments: `// to the end of the line`, `{ block }`, `(* block *)`.
- `purr` and `stare` take the rest of the line, so keep `end` and `else` on a
  different line from them.
- A line continues onto the next if it ends in an operator or sits inside
  brackets.
- Truth is a number: 0 is false, anything else is true. Comparisons give 1 or 0.

### Operators, tightest first

| | |
|---|---|
| unary `-`, `not` (or `!`) | |
| `*` `/` `div` `mod` (or `%`) | |
| `+` `-` | |
| `=` `<>` `<` `>` `<=` `>=` (also `==`, `!=`) | |
| `and` (or `&&`) | |
| `or` (or `\|\|`) | |

This is the conventional order, **not Pascal's**. In Pascal `a > 1 and b < 2`
needs brackets; here it doesn't.

### Grammar (EBNF)

```ebnf
program     = { sep } , { statement , { sep } } ;
sep         = newline | ";" ;

statement   = assignment | if | while | for | repeat | every | block | command ;

assignment  = name , ( ":=" | "=" | ":" | "+=" | "-=" | "*=" | "/=" ) , expr ;
if          = "if" , expr , "then" , statement , [ { sep } , "else" , statement ] ;
while       = "while" , expr , "do" , statement ;
for         = "for" , name , ":=" , expr , ( "to" | "downto" ) , expr ,
              [ "step" , expr ] , "do" , statement ;
repeat      = "repeat" , { sep } , { statement , { sep } } , "until" , expr ;
every       = "every" , expr , ( "beats" | "beat" ) , "do" , statement ;
block       = "begin" , { sep } , { statement , { sep } } , "end" ;
command     = "polydactyl" | "peek"
            | ( "purr" | "stare" | "video" ) , rest-of-line ;

expr        = or ;
or          = and , { ( "or" | "||" ) , and } ;
and         = compare , { ( "and" | "&&" ) , compare } ;
compare     = sum , { ( "=" | "==" | "<>" | "!=" | "<" | ">" | "<=" | ">=" ) , sum } ;
sum         = product , { ( "+" | "-" ) , product } ;
product     = unary , { ( "*" | "/" | "div" | "mod" | "%" ) , unary } ;
unary       = ( "-" | "+" | "not" | "!" ) , unary | primary ;
primary     = number , [ unit ] | name | call | "(" , expr , ")" ;
call        = [ "Math" , "." ] , name , "(" , [ expr , { "," , expr } ] , ")" ;
unit        = "cm" | "mm" | "m" | "hz" | "khz" | "s" | "ms" | "beat" | "beats" ;
number      = digits , [ "." , digits ] , [ ( "e" | "E" ) , [ "+" | "-" ] , digits ] ;
name        = letter , { letter | digit | "_" } ;
```

### Where it differs from PascalABC.NET

- No `var` block, no `program` header, no final `.`.
- A newline ends a statement; `;` is optional. No `;` before `else` is needed.
- Names ignore case **and underscores**.
- Conventional operator precedence (above).
- `:=`, `+=` etc. match PascalABC.NET; plain `=` and `:` assignment are extras
  for old programs.
- Numbers carry units. There are no strings, arrays, procedures or functions
  you define yourself yet.
- It runs once per frame, not once.

---

## 4. Errors

Errors carry a line, a column and a range, and say what to do:

```
line 2: I don't know the word 'whisker'. Did you mean 'whiskers'?
line 1: can't add a length (cm, mm, m) and a plain number - write the plain number with a unit, like 5 cm
line 4: expected 'then' after the condition
line 3: 'begin' is missing its 'end'
line 1: 'purrr' is something you hear, so you can read it but not set it
```

While there is an error, the status line adds *(still running the last good
version)*.

For an editor, `CustomLiveCode.diagnostics()` returns
`[{ from, to, severity, message, line, col }]` with character offsets. That is
the shape CodeMirror 6's `@codemirror/lint` expects, so inline squiggles are:

```js
import { linter } from '@codemirror/lint';
const meowLint = linter(view => {
    CustomLiveCode.execute(view.state.doc.toString(), lastSignals);   // or runtime.load(text)
    return CustomLiveCode.diagnostics();
});
```

The app currently uses a plain `<textarea>` plus the `#liveCodeError` line.
CodeMirror isn't bundled yet (see the end).

---

## 5. Where it sits among its peers

| Language | Core idea | Syntax | What it controls |
|---|---|---|---|
| **Hydra** | video synth as chained function calls | JavaScript | shaders, signals as function arguments |
| **TidalCycles** | patterns repeated over a cycle of time | Haskell-embedded, operator-dense | sampled and synthesised sound |
| **Sonic Pi** | `live_loop`s that play and sleep | Ruby-based, English-like | sound, designed for teaching |
| **Gibber** | audio and visuals in the browser | JavaScript | both |
| **ixi lang** | a deliberately tiny language, readable like a score | custom, almost no syntax | sound patterns |
| **Orca** | a 2D grid where each letter is an operator | a grid, not text | events (MIDI, OSC) |
| **pureMeow** | a physical plate responding continuously to signals | Pascal-like lines | a simulated Chladni plate, sand, video effects |

(Summaries are my own, from how these languages are generally described.)

Closest relatives:

- **Hydra**, because both map live signals onto visual parameters. The
  difference is what is underneath: Hydra drives a shader, pureMeow drives a
  physical model (the README's plate and sand), and the language knows about
  units.
- **Sonic Pi**, in tone: a language meant to be readable by someone who isn't a
  programmer. It differs in time. Sonic Pi's programs are loops that wait;
  pureMeow's are a continuous reading of the present moment.

Not a relative: Tidal, ixi lang and Orca are about *sequences of events*.
pureMeow has `every N beats` but no pattern notation, and I'd keep it that way.
It describes a state, not a score.

### The argument for the cat vocabulary

It isn't a joke dressed up as a language. Four reasons, and one cost.

1. **The words are guessable.** `purrr` is the low rumble, `hiss` is the high
   noise, `roar` is the whole thing, `yowl` is a pitched voice. A viewer who
   has never seen the language can guess what `shiver := purrr * 0.08` is
   doing. `bass`, `treble` and `amp` need a music background.
2. **The words come in families.** Sound is heard words (`purrr`, `hiss`,
   `roar`, `yowl`, `meow`). The drive is the cat's body (`pawX`, `claws`,
   `toe_beans`, `making_biscuits`, which is kneading, a rhythmic push at the
   right rhythm, which is what resonance is). The look is the coat (`coat`,
   `calico`, `fluffy`). A performer can find a word by thinking "which part of
   the cat?".
3. **It's memorable under pressure.** Live, you can't look anything up. Odd,
   specific words stick better than `param3`. That `purrr` and `purr` are one
   letter apart is a mnemonic for the same reason: you'll remember there's a
   difference.
4. **It has a lineage.** Programming languages with a playful surface and
   serious machinery underneath are an old tradition: LOLCODE (lolcat speech
   as syntax), Chef and Shakespeare (programs that read as recipes and plays),
   and the live-coding scene's own habit of naming things after sounds and
   creatures. The cat words are a *skin* over real quantities and real units,
   and the README's physics/metaphor table says which is which, so the theme
   never claims to be the physics.

**The cost** is search and onboarding: nobody guesses `making_biscuits` before
being told. That is why this reference lists each cat word with its plain meaning,
why errors suggest the nearest word ("Did you mean ..."), and why units stay
in plain words (`cm`, `hz`, `beats`). The theme is allowed to be strange as
long as the maths stays honest.

The readable-on-a-projector rule comes from live coding itself: the TOPLAP
draft manifesto's "show us your screens". A Pascal-style line, one statement per
line with `begin`/`end` and `if`/`then`, is easy for an audience to follow
while it changes.

---

## 6. README categories for the language

| Feature | Category | Notes |
|---|---|---|
| Per-frame evaluation, assignments clamped to ranges | Artistic license | A design choice for how it feels to play; no scientific claim. |
| Units and dimension checking | Physics (mathematics) | Real dimensional analysis, done at compile time. Only length, frequency, time and beats exist. |
| Cat vocabulary | Metaphor | Names only; the values underneath are the measurements and parameters described above. |
| Edge-triggered `polydactyl` / `peek` | Artistic license | So one loud moment gives one collapse. |
| `peek` | Measurement | Requests a new `graph-v1` job through the existing quantum drive. |

---

## 7. Not built yet

- **Peggy.** The parser is hand-written (recursive descent with precedence
  climbing). Peggy can't be installed without network access in the sandbox I
  built this in. The EBNF above is the specification a Peggy grammar would
  implement.
- **CodeMirror 6.** Needs a bundle. The `diagnostics()` output is ready for it.
- **Modes as values.** `mog`, `litter`, `kitten` and `tail` are still four
  separate settings. A mode pair or superposition as a single value is the next
  step.
- **Quantum source** (`emu` / `qpu` / `ideal`), `entangle` and `reseed` have no
  words yet.
- **Your own functions** (`procedure`/`function`) and **lists**.
