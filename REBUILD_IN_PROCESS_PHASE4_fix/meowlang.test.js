// Run with:  node --test meowlang.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./meowlang.js');

// ── helpers ─────────────────────────────────────────────────────────────────
function mkHost(initial = {}) {
    const values = { ...initial }, log = [];
    return {
        values, log,
        get: k => values[k],
        set: (k, v) => { values[k] = v; },
        command: (c, a) => log.push(a === undefined ? c : [c, a])
    };
}
// Compile `src`, run `frames` frames, return { host, rt }.
function run(src, signals = {}, { frames = 1, host = mkHost() } = {}) {
    const rt = new L.Runtime();
    const ok = rt.load(src);
    assert.ok(ok, `program should compile: ${rt.compileError}`);
    for (let i = 0; i < frames; i++) rt.frame({ ...signals }, host);
    return { host, rt };
}
const errorOf = src => { const rt = new L.Runtime(); rt.load(src); return rt.compileError; };
const values = (src, sig) => run(src, sig).host.values;

// ── names ───────────────────────────────────────────────────────────────────
test('snake_case, camelCase and any capitalisation are the same word', () => {
    for (const name of ['toe_beans', 'toeBeans', 'TOEBEANS', 'Toe_Beans'])
        assert.equal(values(`${name} := 5000`).particleCount, 5000, name);
    for (const name of ['colourCoat', 'colorCoat', 'colour_coat', 'color_coat'])
        assert.equal(values(`${name} := 0.5`).colorMix, 0.5, name);
    for (const name of ['making_biscuits', 'makingBiscuits'])
        assert.equal(values(`${name} := 1`).resonance, 1, name);
    assert.equal(values('pawX := 0.4').driveX, 0.4);
    assert.equal(values('calicoWidth := 0.02').nodeEps, 0.02);
});

test('user variables follow the same naming rule', () => {
    assert.equal(values('my_level := 3\nmog := myLevel').m, 3);
});

test('keywords are case-insensitive', () => {
    assert.equal(values('BEGIN\n mog := 4\nEnd').m, 4);
});

// ── assignment forms ────────────────────────────────────────────────────────
test(':=, =, and the old colon all assign', () => {
    assert.equal(values('mog := 5').m, 5);
    assert.equal(values('mog = 6').m, 6);
    assert.equal(values('mog: 7').m, 7);
});

test('compound assignment', () => {
    const { host } = run('x := 1\nx += 2\nx *= 4\nx -= 2\nx /= 5\nmog := x');
    assert.equal(host.values.m, 2);
});

test('semicolons separate statements, comments are ignored', () => {
    const v = values('mog := 2; litter := 3  // trailing\n{ block\n comment } kitten := 1\n(* old style *) tail := 2');
    assert.deepEqual([v.m, v.n, v.a, v.b], [2, 3, 1, 2]);
});

test('Math.round(...) from the old language still parses', () => {
    assert.equal(values('mog := 3 + Math.round(whiskers * 5)', { whiskers: 0.5 }).m, 6);
});

// ── values are clamped and made safe ────────────────────────────────────────
test('values clamp to the parameter range', () => {
    assert.equal(values('mog := 99').m, 14);
    assert.equal(values('mog := -5').m, 1);
    assert.equal(values('shiver := 3').vibrationStrength, 0.5);
    assert.equal(values('toe_beans := 5').particleCount, 100);
});

test('toe_beans is rounded to a whole number', () => {
    assert.equal(values('toe_beans := 1234.6').particleCount, 1235);
});

test('NaN and Infinity never reach the host', () => {
    const { host } = run('mog := 1 / 0\nlitter := sqrt(-1)');
    assert.equal(host.values.m, undefined);
    assert.equal(host.values.n, undefined);
});

// ── expressions ─────────────────────────────────────────────────────────────
test('operator precedence: * before +, comparison before and, and before or', () => {
    assert.equal(values('mog := 2 + 3 * 4').m, 14);
    assert.equal(values('mog := (2 + 3) * 4').m, 14);
    assert.equal(values('mog := 1 or 0 and 0').m, 1);
    assert.equal(values('mog := 1 + (3 > 2 and 2 > 1)').m, 2);
    assert.equal(values('mog := 1 + not 0').m, 2);
});

test('div, mod, unary minus', () => {
    assert.equal(values('mog := 7 div 2').m, 3);
    assert.equal(values('mog := 7 mod 4').m, 3);
    assert.equal(values('mog := 9 + -4').m, 5);
    assert.equal(values('mog := -3 * -2').m, 6);
});

test('functions, constants and choose', () => {
    assert.equal(values('mog := round(sqr(3))').m, 9);
    assert.equal(values('mog := clamp(20, 2, 5)').m, 5);
    assert.equal(values('mog := mix(2, 6, 0.5)').m, 4);
    assert.equal(values('mog := choose(purrr > 0.5, 3, 8)', { purrr: 0.9 }).m, 3);
    assert.equal(values('mog := choose(purrr > 0.5, 3, 8)', { purrr: 0.1 }).m, 8);
    assert.ok(Math.abs(values('kitten := sin(pi / 2)').a - 1) < 1e-12);
    assert.equal(values('mog := abs(0 - 4)').m, 4);
});

test('a line may continue after an operator or inside brackets', () => {
    assert.equal(values('mog := 1 +\n 2 +\n 3').m, 6);
    assert.equal(values('mog := max(\n 2,\n 9\n)').m, 9);
});

test('audio signals are read each frame', () => {
    const rt = new L.Runtime(), host = mkHost();
    rt.load('mog := 1 + round(purrr * 10)');
    rt.frame({ purrr: 0.2 }, host); assert.equal(host.values.m, 3);
    rt.frame({ purrr: 0.9 }, host); assert.equal(host.values.m, 10);
});

test('a parameter can be read back', () => {
    const host = mkHost({ m: 4 });
    run('litter := mog + 1', {}, { host });
    assert.equal(host.values.n, 5);
});

// ── units ───────────────────────────────────────────────────────────────────
test('length units convert into the parameter\'s own unit', () => {
    assert.equal(values('plate := 30 cm').plateSize, 30);
    assert.equal(values('plate := 0.4 m').plateSize, 40);
    assert.equal(values('plate := 300 mm').plateSize, 30);
    assert.equal(values('thickness := 2 mm').plateThickness, 2);
    assert.equal(values('thickness := 0.2 cm').plateThickness, 2);
});

test('a plain number goes straight into the parameter\'s native unit', () => {
    assert.equal(values('plate := 25').plateSize, 25);
    assert.equal(values('plate := 20 + purrr * 10', { purrr: 1 }).plateSize, 30);
});

test('arithmetic on lengths keeps its unit', () => {
    assert.equal(values('plate := 10 cm + 5 cm').plateSize, 15);
    assert.equal(values('plate := 2 * 10 cm').plateSize, 20);
    const host = mkHost({ plateSize: 30 });
    run('plate := plate / 2', {}, { host });
    assert.equal(host.values.plateSize, 15);
});

test('ratio of two lengths is a plain number', () => {
    assert.equal(values('mog := 30 cm / 10 cm').m, 3);
    const host = mkHost({ plateSize: 30 });
    run('mog := plate / 1 cm / 10', {}, { host });
    assert.equal(host.values.m, 3);
});

test('frequency and time units compare against signals', () => {
    assert.equal(values('if yowl > 0.5 khz then mog := 9', { yowl: 600 }).m, 9);
    assert.equal(values('if yowl > 0.5 khz then mog := 9', { yowl: 400 }).m, undefined);
    assert.equal(values('if meow > 2 s then mog := 5', { meow: 3 }).m, 5);
    assert.equal(values('if meow > 500 ms then mog := 5', { meow: 0.6 }).m, 5);
});

test('unit mistakes are compile errors with a hint', () => {
    assert.match(errorOf('plate := 5 hz').message, /length.*frequency/);
    assert.match(errorOf('mog := 5 cm').message, /plain number/);
    assert.match(errorOf('plate := plate + 5').message, /can't add a length.*plain number.*like 5 cm/);
    assert.match(errorOf('x := 3 cm').message, /plain numbers/);
    assert.match(errorOf('if yowl > 440 then mog := 1').message, /compare/);
    assert.match(errorOf('plate := 3 cm * 2 cm').message, /multiply/);
});

test('units are case-insensitive', () => {
    assert.equal(values('plate := 30 CM').plateSize, 30);
    assert.equal(values('if yowl > 1 Hz then mog := 2', { yowl: 5 }).m, 2);
});

// ── choices ─────────────────────────────────────────────────────────────────
test('choice words', () => {
    assert.equal(values('ear := yin').driveSource, 'yin');
    assert.equal(values('ear := PEAK').driveSource, 'peak');
    assert.equal(values('metal := brass').material, 'brass');
    assert.equal(values('metal := aluminum').material, 'aluminium');
    assert.match(errorOf('ear := loud').message, /takes one of: peak, yin/);
});

test('colour_coat accepts the word white as well as numbers', () => {
    assert.equal(values('colourCoat := white').colorMix, 'white');
    assert.equal(values('colourCoat := 0.3').colorMix, 0.3);
    assert.equal(values('colourCoat := purrr', { purrr: 0.7 }).colorMix, 0.7);
});

// ── control flow ────────────────────────────────────────────────────────────
test('if / then / else on one line and across lines', () => {
    assert.equal(values('if purrr > 0.5 then mog := 3 else mog := 8', { purrr: 0.9 }).m, 3);
    assert.equal(values('if purrr > 0.5 then mog := 3 else mog := 8', { purrr: 0.1 }).m, 8);
    assert.equal(values('if purrr > 0.5 then\n  mog := 3\nelse\n  mog := 8', { purrr: 0.1 }).m, 8);
});

test('begin / end blocks', () => {
    const v = values('if purrr > 0.5 then\nbegin\n  mog := 3\n  litter := 4\nend\nkitten := 2', { purrr: 1 });
    assert.deepEqual([v.m, v.n, v.a], [3, 4, 2]);
});

test('nested blocks with else', () => {
    const src = 'if purrr > 0.5 then begin\n if whiskers > 0.5 then mog := 1 else mog := 2\nend else mog := 3';
    assert.equal(values(src, { purrr: 1, whiskers: 1 }).m, 1);
    assert.equal(values(src, { purrr: 1, whiskers: 0 }).m, 2);
    assert.equal(values(src, { purrr: 0 }).m, 3);
});

test('for loops: to, downto, step', () => {
    assert.equal(values('s := 0\nfor i := 1 to 4 do s += i\nmog := s').m, 10);
    assert.equal(values('s := 0\nfor i := 4 downto 1 do s := s * 2 + i\nmog := s mod 14').m, 7);   // 4, 11, 24, 49 -> 49 mod 14
    assert.equal(values('s := 0\nfor i := 0 to 10 step 5 do s += 1\nmog := s').m, 3);
});

test('while and repeat', () => {
    assert.equal(values('x := 1\nwhile x < 8 do x := x * 2\nmog := x').m, 8);
    assert.equal(values('x := 0\nrepeat\n x += 3\nuntil x > 10\nmog := x').m, 12);
});

test('repeat runs its body at least once', () => {
    assert.equal(values('x := 100\nrepeat x += 1 until x > 0\nmog := x').m, 14);   // 101, clamped
});

test('a runaway loop is stopped, not hung', () => {
    const rt = new L.Runtime(), host = mkHost();
    rt.load('while 1 do x := x + 1');
    const t0 = Date.now();
    rt.frame({}, host);
    assert.ok(Date.now() - t0 < 500);
    assert.match(rt.message(), /loop ran too long/);
    rt.load('mog := 3');
    rt.frame({}, host);
    assert.equal(rt.message(), '');
});

test('loop counter cannot be a built-in word', () => {
    assert.match(errorOf('for mog := 1 to 3 do x := 1').message, /built in/);
});

// ── state across frames ─────────────────────────────────────────────────────
test('variables persist between frames', () => {
    const { host } = run('n := n + 1\nmog := n', {}, { frames: 5 });
    assert.equal(host.values.m, 5);
});

test('variables survive an edit', () => {
    const rt = new L.Runtime(), host = mkHost();
    rt.load('n := n + 1\nmog := n');
    for (let i = 0; i < 3; i++) rt.frame({}, host);
    rt.load('n := n + 1\nlitter := n');
    rt.frame({}, host);
    assert.equal(host.values.n, 4);
});

test('every N beats fires when the beat count crosses a multiple', () => {
    const rt = new L.Runtime(), host = mkHost();
    rt.load('every 4 beats do x := x + 1\nkitten := x');
    const fire = beat => rt.frame({ beat }, host);
    fire(0); fire(1); fire(3);
    assert.equal(host.values.a, 0);
    fire(4); assert.equal(host.values.a, 1);
    fire(5); fire(7); assert.equal(host.values.a, 1);
    fire(8); assert.equal(host.values.a, 2);
    fire(8.5); assert.equal(host.values.a, 2);
});

test('every does not fire on the first frame, whatever the beat count is', () => {
    const rt = new L.Runtime(), host = mkHost();
    rt.load('every 2 beats do polydactyl');
    rt.frame({ beat: 9 }, host);
    assert.deepEqual(host.log, []);
});

test('every accepts a block and a singular beat', () => {
    const rt = new L.Runtime(), host = mkHost();
    rt.load('every 1 beat do\nbegin\n x += 1\n y += 2\nend\nmog := x\nlitter := y');
    rt.frame({ beat: 0 }, host); rt.frame({ beat: 1 }, host); rt.frame({ beat: 2 }, host);
    assert.deepEqual([host.values.m, host.values.n], [2, 4]);
});

// ── commands ────────────────────────────────────────────────────────────────
test('polydactyl fires once per rising edge, not every frame', () => {
    const rt = new L.Runtime(), host = mkHost();
    rt.load('if purrr > 0.5 then polydactyl');
    for (const p of [0, 0.9, 0.9, 0.9, 0.1, 0.9, 0.9]) rt.frame({ purrr: p }, host);
    assert.deepEqual(host.log, ['collapse', 'collapse']);
});

test('peek measures the quantum box, also once per edge', () => {
    const rt = new L.Runtime(), host = mkHost();
    rt.load('peek');
    for (let i = 0; i < 5; i++) rt.frame({}, host);
    assert.deepEqual(host.log, ['measure']);
});

test('purr <clip> takes the rest of the line and only fires when it changes', () => {
    const rt = new L.Runtime(), host = mkHost();
    rt.load('purr ocean waves // comment\nmog := 2');
    rt.frame({}, host); rt.frame({}, host);
    assert.deepEqual(host.log, [['clip', 'ocean waves']]);
    assert.equal(host.values.m, 2);
});

test('purrr (the signal) and purr (the command) do not collide', () => {
    const rt = new L.Runtime(), host = mkHost();
    rt.load('mog := 1 + round(purrr * 4)\npurr clip1');
    rt.frame({ purrr: 1 }, host);
    assert.equal(host.values.m, 5);
    assert.deepEqual(host.log, [['clip', 'clip1']]);
});

test('stare sets video effects from letters; off clears them', () => {
    const { rt } = run('stare xy');
    assert.deepEqual(rt.state.effects, ['negative', 'mirror']);
    rt.load('stare x y a');
    rt.frame({}, mkHost());
    assert.deepEqual(rt.state.effects, ['negative', 'mirror', 'edge']);
    rt.load('stare off');
    rt.frame({}, mkHost());
    assert.deepEqual(rt.state.effects, []);
});

test('video is an alias for stare', () => {
    assert.deepEqual(run('video fg').rt.state.effects, ['scanLines', 'rgbShift']);
});

test('stare inside if', () => {
    assert.deepEqual(run('if purrr > 0.5 then stare x', { purrr: 1 }).rt.state.effects, ['negative']);
    assert.deepEqual(run('if purrr > 0.5 then stare x', { purrr: 0 }).rt.state.effects, []);
});

test('bad video letter is an error', () => {
    assert.match(errorOf('stare xq').message, /'q' isn't a video effect/);
});

// ── errors ──────────────────────────────────────────────────────────────────
test('errors carry a line and column', () => {
    const e = errorOf('mog := 1\nlitter := (2 +');
    assert.equal(e.line, 2);
    assert.ok(e.col > 1);
});

test('syntax errors are readable', () => {
    assert.match(errorOf('if purrr > 1 mog := 2').message, /expected 'then'/);
    assert.match(errorOf('begin\nmog := 1').message, /begin.*end/);
    assert.match(errorOf('end').message, /without a matching 'begin'/);
    assert.match(errorOf('mog := 1 mog := 2').message, /end of the line/);
    assert.match(errorOf('mog :=').message, /line ended/);
    assert.match(errorOf('mog := 6 +\nlitter := 2').message, /end with an operator/);
    assert.match(errorOf('for i := 1 3 do x := 1').message, /to.*downto/);
    assert.match(errorOf('repeat\nx := 1').message, /repeat.*until/);
    assert.match(errorOf('every 4 do polydactyl').message, /beats/);
    assert.match(errorOf('mog := 3 $ 4').message, /character/);
    assert.match(errorOf('{ never closed').message, /never closed/);
});

test('unknown words get a suggestion', () => {
    assert.match(errorOf('mog := whisker').message, /Did you mean 'whiskers'/);
    assert.match(errorOf('mog := purr').message, /./);
    assert.match(errorOf('polydactly').message, /Did you mean 'polydactyl'/);
    assert.match(errorOf('mog := sine(1)').message, /Did you mean 'sin'/);
});

test('signals cannot be assigned, functions need brackets', () => {
    assert.match(errorOf('purrr := 1').message, /read it but not set/);
    assert.match(errorOf('mog := sin').message, /needs brackets/);
    assert.match(errorOf('mog := sin(1, 2)').message, /takes 1 value/);
    assert.match(errorOf('mog := purrr(1)').message, /not a function/);
    assert.match(errorOf('pi := 3').message, /built in/);
});

test('a likely typo of a setting becomes a warning, not an error', () => {
    const rt = new L.Runtime();
    assert.ok(rt.load('toe_beens := 5000'));
    assert.match(rt.warnings[0].message, /Did you mean 'toebeans'/);
    assert.equal(rt.diagnostics()[0].severity, 'warning');
});

test('diagnostics use the CodeMirror lint shape', () => {
    const rt = new L.Runtime();
    rt.load('mog := 1\nlitter := whisker');
    const [d] = rt.diagnostics();
    assert.equal(d.severity, 'error');
    assert.equal(rt.source.slice(d.from, d.to), 'whisker');
});

// ── live-coding behaviour ───────────────────────────────────────────────────
test('the last valid program keeps running while the new text has an error', () => {
    const rt = new L.Runtime(), host = mkHost();
    assert.ok(rt.load('mog := 3'));
    rt.frame({}, host);
    assert.equal(host.values.m, 3);
    assert.equal(rt.load('mog := 3 +'), false);
    host.values.m = 0;
    rt.frame({}, host);
    assert.equal(host.values.m, 3, 'old program still ran');
    assert.match(rt.message(), /still running the last good version/);
    assert.ok(rt.load('mog := 5'));
    rt.frame({}, host);
    assert.equal(host.values.m, 5);
    assert.equal(rt.message(), '');
});

test('compiles only when the text changes', () => {
    const rt = new L.Runtime();
    rt.load('mog := 1');
    const first = rt.program;
    for (let i = 0; i < 1000; i++) rt.load('mog := 1');
    assert.equal(rt.program, first);
    rt.load('mog := 2');
    assert.notEqual(rt.program, first);
});

test('an empty program or only comments is fine', () => {
    assert.ok(new L.Runtime().load(''));
    assert.ok(new L.Runtime().load('// nothing here\n\n{ at all }'));
});

test('Windows line endings are fine', () => {
    assert.equal(values('mog := 3\r\nlitter := 4\r\n').n, 4);
});

// ── the example programs from LANGUAGE.md must work ─────────────────────────
test('the showcase program compiles and runs', () => {
    const src = `
plate := 30 cm
metal := steel
ear := yin
toe_beans := 15000

mog := 3 + round(whiskers * 5)
litter := 5 + round(hiss * 5)
shiver := 0.005 + purrr * 0.08
colourCoat := (meow mod 20 s) / 20 s

if singing and yowl > 0.4 khz then
begin
  making_biscuits := 1
  pawX := fract(yowl / 1 khz)
end
else making_biscuits := 0

every 4 beats do peek
if purrr > 0.8 then polydactyl

for i := 1 to 3 do x += i
stare xy
`;
    const rt = new L.Runtime(), host = mkHost();
    assert.ok(rt.load(src), String(rt.compileError));
    rt.frame({ whiskers: 0.5, hiss: 0.2, purrr: 0.9, meow: 5, singing: 1, yowl: 600, beat: 0 }, host);
    assert.equal(host.values.plateSize, 30);
    assert.equal(host.values.material, 'steel');
    assert.equal(host.values.driveSource, 'yin');
    assert.equal(host.values.resonance, 1);
    assert.equal(host.values.colorMix, 0.25);
    assert.ok(Math.abs(host.values.driveX - 0.6) < 1e-9);
    assert.deepEqual(host.log, ['collapse']);
});

// ── speed ───────────────────────────────────────────────────────────────────
test('a typical program runs a frame in well under a millisecond', () => {
    const rt = new L.Runtime(), host = mkHost();
    rt.load(`mog := 3 + round(whiskers * 5)
litter := 5 + round(hiss * 5)
shiver := 0.005 + purrr * 0.08
colourCoat := sin(meow) * 0.5 + 0.5
if purrr > 0.8 then pawX := 0.2 else pawX := 0.7
for i := 1 to 20 do x += sin(i * meow)`);
    const sig = { purrr: 0.5, whiskers: 0.5, hiss: 0.5, meow: 1 };
    for (let i = 0; i < 2000; i++) rt.frame(sig, host);      // warm up
    const N = 20000, t0 = process.hrtime.bigint();
    for (let i = 0; i < N; i++) { sig.meow = i / 60; rt.frame(sig, host); }
    const perFrame = Number(process.hrtime.bigint() - t0) / 1e6 / N;
    console.log(`    ${perFrame.toFixed(4)} ms per frame`);
    assert.ok(perFrame < 0.5);
});

test('compiling a 60-line program is quick', () => {
    const src = Array.from({ length: 60 }, (_, i) => `mog := ${i} + round(whiskers * 5)`).join('\n');
    const t0 = process.hrtime.bigint();
    const rt = new L.Runtime(); rt.load(src);
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    console.log(`    ${ms.toFixed(2)} ms to compile 60 lines`);
    assert.ok(ms < 50);
});
