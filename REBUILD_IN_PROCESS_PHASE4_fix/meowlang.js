// meowlang.js — the pureMeow language: lexer, parser, checker, closure compiler.
//
// A program is a list of statements that is evaluated top to bottom once per
// frame. Parsing and checking happen only when the text changes; the per-frame
// work is calling pre-built closures. No eval, no new Function.
//
// Pascal-flavoured (PascalABC.NET style): := assignment, begin/end, if/then/else,
// for/to/downto/step/do, while/do, repeat/until, div, mod, and, or, not.
// Variables are never declared; the first assignment creates them.
//
// See LANGUAGE.md for the reference and the grammar.

(function (root) {
    'use strict';

    // ── names ───────────────────────────────────────────────────────────────
    // Every word is case-insensitive and ignores underscores, so toe_beans,
    // toeBeans and TOEBEANS are one word. 'colour' and 'color' are one word.
    const norm = s => s.toLowerCase().replace(/_/g, '').replace(/colour/g, 'color');

    // ── vocabulary ──────────────────────────────────────────────────────────
    const UNITS = {
        cm: ['length', 0.01], mm: ['length', 0.001], m: ['length', 1],
        hz: ['freq', 1], khz: ['freq', 1000],
        s: ['time', 1], ms: ['time', 0.001],
        beat: ['beats', 1], beats: ['beats', 1]
    };

    // Read-only values, refreshed by the host every frame.
    const SIGNALS = {
        purrr: {}, whiskers: {}, hiss: {}, roar: {},          // bass, mids, highs, whole spectrum (0..1)
        meow: { dim: 'time' },                                // seconds
        yowl: { dim: 'freq' }, certainty: {}, singing: {},    // pitch Hz, clarity 0..1, voiced 0/1
        beat: { dim: 'beats' }, bpm: {},                      // beats since start, tempo
        box00: {}, box01: {}, box10: {}, box11: {}            // quantum probabilities
    };

    // Assignable settings. `key` is the host's internal name. A parameter with
    // `dim` is stored in its own unit (`unit` = size of that unit in base units).
    const PARAMS = {
        makingbiscuits: { key: 'resonance', lo: 0, hi: 1 },
        mog: { key: 'm', lo: 1, hi: 14 },
        litter: { key: 'n', lo: 1, hi: 14 },
        kitten: { key: 'a', lo: -4, hi: 4 },
        tail: { key: 'b', lo: -4, hi: 4 },
        plate: { key: 'plateSize', lo: 5, hi: 100, dim: 'length', unit: 0.01 },
        thickness: { key: 'plateThickness', lo: 0.1, hi: 10, dim: 'length', unit: 0.001 },
        claws: { key: 'Q', lo: 1, hi: 500 },
        pawx: { key: 'driveX', lo: 0, hi: 1 },
        pawy: { key: 'driveY', lo: 0, hi: 1 },
        toebeans: { key: 'particleCount', lo: 100, hi: 30000, int: true },
        shiver: { key: 'vibrationStrength', lo: 0, hi: 0.5 },
        catnip: { key: 'powder', lo: 0, hi: 0.5 },
        fluffy: { key: 'opacity', lo: 0, hi: 1 },
        colorcoat: { key: 'colorMix', lo: 0, hi: 1, words: { white: 'white' } },
        zoomies: { key: 'speed', lo: 0, hi: 10 },
        calico: { key: 'showNodes', lo: 0, hi: 1 },
        calicowidth: { key: 'nodeEps', lo: 0.001, hi: 0.1 },
        fill: { key: 'fill', lo: 0, hi: 1 },
        // provisional names, not yet agreed:
        ear: { key: 'driveSource', words: { peak: 'peak', yin: 'yin' } },
        metal: { key: 'material', words: { steel: 'steel', aluminium: 'aluminium', aluminum: 'aluminium', brass: 'brass', glass: 'glass' } }
    };

    const CONSTANTS = { pi: Math.PI, tau: 2 * Math.PI, true: 1, false: 0 };

    // name -> [min args, max args, dim rule, impl]
    // dim rule: 'same' = all args share a dimension and the result keeps it;
    //           'any'  = args may have any dimension, result is a plain number.
    const FUNCS = {
        abs: [1, 1, 'same', Math.abs], sign: [1, 1, 'any', Math.sign],
        floor: [1, 1, 'same', Math.floor], ceil: [1, 1, 'same', Math.ceil],
        round: [1, 1, 'same', Math.round], trunc: [1, 1, 'same', Math.trunc],
        frac: [1, 1, 'same', x => x - Math.floor(x)], fract: [1, 1, 'same', x => x - Math.floor(x)],
        sin: [1, 1, 'any', Math.sin], cos: [1, 1, 'any', Math.cos], tan: [1, 1, 'any', Math.tan],
        atan: [1, 1, 'any', Math.atan], arctan: [1, 1, 'any', Math.atan], atan2: [2, 2, 'any', Math.atan2],
        sqrt: [1, 1, 'any', Math.sqrt], sqr: [1, 1, 'any', x => x * x],
        exp: [1, 1, 'any', Math.exp], log: [1, 1, 'any', Math.log], ln: [1, 1, 'any', Math.log],
        pow: [2, 2, 'any', Math.pow],
        min: [2, 8, 'same', Math.min], max: [2, 8, 'same', Math.max],
        clamp: [3, 3, 'same', (x, lo, hi) => Math.min(hi, Math.max(lo, x))],
        mix: [3, 3, 'mix', (a, b, t) => a + (b - a) * t],
        choose: [3, 3, 'choose', (c, a, b) => (c ? a : b)],
        random: [0, 0, 'any', Math.random]
    };

    const COMMANDS = new Set(['polydactyl', 'peek']);
    const RAW_COMMANDS = new Set(['purr', 'stare', 'video']);   // take the rest of the line
    const KEYWORDS = new Set(['begin', 'end', 'if', 'then', 'else', 'while', 'do', 'for', 'to', 'downto',
        'step', 'repeat', 'until', 'every', 'and', 'or', 'not', 'div', 'mod']);

    const VIDEO_EFFECTS = {
        x: 'negative', y: 'mirror', z: 'flip', a: 'edge', b: 'posterize', i: 'dvd', j: 'blob',
        c: 'sepia', d: 'randomOffset', e: 'edgeAlt', f: 'scanLines', g: 'rgbShift', h: 'feedback'
    };

    const LOOP_BUDGET = 50000;   // loop iterations allowed per frame

    // ── errors ──────────────────────────────────────────────────────────────
    class MeowError extends Error {
        constructor(message, tok) {
            super(message);
            this.name = 'MeowError';
            this.line = tok ? tok.line : 1;
            this.col = tok ? tok.col : 1;
            this.from = tok ? tok.pos : 0;
            this.to = tok ? tok.end : 0;
        }
        toString() { return `line ${this.line}: ${this.message}`; }
    }

    function editDistance(a, b) {
        const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
        for (let j = 1; j <= b.length; j++) d[0][j] = j;
        for (let i = 1; i <= a.length; i++)
            for (let j = 1; j <= b.length; j++)
                d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        return d[a.length][b.length];
    }
    function closest(word, candidates, maxDist) {
        let best = null, bd = maxDist + 1;
        for (const c of candidates) { const d = editDistance(word, c); if (d < bd) { bd = d; best = c; } }
        return best;
    }

    // ── lexer ───────────────────────────────────────────────────────────────
    // Tokens: num, id, op, nl, cmd (a raw-line command), eof.
    const OPS = [':=', '+=', '-=', '*=', '/=', '<>', '<=', '>=', '==', '!=', '&&', '||',
        '=', '<', '>', '+', '-', '*', '/', '%', '(', ')', ',', ';', ':', '.', '!'];
    const STMT_START_WORDS = new Set(['then', 'else', 'do', 'begin', 'repeat']);

    function lex(src) {
        const toks = [];
        let i = 0, line = 1, lineStart = 0;
        const push = (t, v, start, extra) => {
            const tok = { t, v, line, col: start - lineStart + 1, pos: start, end: i, ...extra };
            if (t === 'id') tok.n = norm(v);
            toks.push(tok);
            return tok;
        };
        const atStatementStart = () => {
            const p = toks[toks.length - 1];
            return !p || p.t === 'nl' || (p.t === 'op' && p.v === ';') || (p.t === 'id' && STMT_START_WORDS.has(p.n));
        };
        while (i < src.length) {
            const ch = src[i];
            if (ch === '\n') { const s = i; i++; push('nl', '\n', s); line++; lineStart = i; continue; }
            if (ch === ' ' || ch === '\t' || ch === '\r') { i++; continue; }
            if (ch === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
            if (ch === '{' || (ch === '(' && src[i + 1] === '*')) {
                const close = ch === '{' ? '}' : '*)';
                const startTok = { line, col: i - lineStart + 1, pos: i, end: i + 1 };
                const e = src.indexOf(close, i + (ch === '{' ? 1 : 2));
                if (e < 0) throw new MeowError('comment is never closed', startTok);
                for (let k = i; k < e; k++) if (src[k] === '\n') { line++; lineStart = k + 1; }
                i = e + close.length;
                continue;
            }
            const rest = src.slice(i, i + 40);
            const num = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+(?![A-Za-z_]))?/.exec(rest);
            if (num) { const s = i; i += num[0].length; push('num', parseFloat(num[0]), s); continue; }
            if (/[A-Za-z_]/.test(ch)) {
                const s = i;
                const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i, i + 80));
                i += m[0].length;
                const n = norm(m[0]);
                if (RAW_COMMANDS.has(n) && atStatementStart()) {
                    const a = i;
                    while (i < src.length && src[i] !== '\n' && !(src[i] === '/' && src[i + 1] === '/')) i++;
                    push('cmd', m[0], s, { n, arg: src.slice(a, i).trim(), argPos: a });
                } else push('id', m[0], s);
                continue;
            }
            const op = OPS.find(o => src.startsWith(o, i));
            if (!op) throw new MeowError(`I don't understand the character '${ch}'`, { line, col: i - lineStart + 1, pos: i, end: i + 1 });
            const s = i; i += op.length; push('op', op, s);
        }
        push('nl', '\n', i);
        push('eof', '', i);
        return toks;
    }

    // ── parser ──────────────────────────────────────────────────────────────
    // Binding powers: or 1 < and 2 < comparison 3 < + - 4 < * / div mod 5.
    // (Conventional, not Pascal's: in Pascal `a > 1 and b < 2` needs brackets.)
    const BIN = {
        'or': 1, '||': 1, 'and': 2, '&&': 2,
        '=': 3, '==': 3, '<>': 3, '!=': 3, '<': 3, '>': 3, '<=': 3, '>=': 3,
        '+': 4, '-': 4, '*': 5, '/': 5, 'div': 5, 'mod': 5, '%': 5
    };
    const CANON = { '==': '=', '!=': '<>', '&&': 'and', '||': 'or', '%': 'mod' };
    const ASSIGN_OPS = new Set([':=', '=', ':', '+=', '-=', '*=', '/=']);

    function parse(src) {
        const toks = lex(src);
        let p = 0;
        let inEvery = false;
        const peek = () => toks[p];
        const next = () => toks[p++];
        const isOp = (t, v) => t.t === 'op' && t.v === v;
        const isWord = (t, w) => t.t === 'id' && t.n === w;
        const skipNl = () => { while (toks[p].t === 'nl') p++; };
        const skipSeps = () => { while (toks[p].t === 'nl' || isOp(toks[p], ';')) p++; };
        const fail = (msg, tok) => { throw new MeowError(msg, tok || peek()); };
        const expectWord = (w, why) => {
            const t = peek();
            if (!isWord(t, w)) fail(`expected '${w}'${why ? ' ' + why : ''}`, t.t === 'nl' || t.t === 'eof' ? toks[Math.max(0, p - 1)] : t);
            return next();
        };
        const expectOp = (v, why) => {
            const t = peek();
            if (!isOp(t, v)) fail(`expected '${v}'${why ? ' ' + why : ''}`, t.t === 'nl' || t.t === 'eof' ? toks[Math.max(0, p - 1)] : t);
            return next();
        };

        function parseBlock(stops, closer) {
            const body = [];
            for (;;) {
                skipSeps();
                const t = peek();
                if (t.t === 'eof') { if (closer) fail(`'${closer.what}' is missing its '${closer.need}'`, closer.tok); break; }
                if (t.t === 'id' && stops.has(t.n)) break;
                body.push(parseStatement());
                const a = peek();
                if (!(a.t === 'nl' || a.t === 'eof' || isOp(a, ';') || (a.t === 'id' && stops.has(a.n))))
                    fail(isOp(a, ':=') ? "expected the end of the line here. Does the line above end with an operator like + or *? That makes it continue onto this line"
                        : 'expected the end of the line here (one statement per line)', a);
            }
            return body;
        }

        function parseStatement() {
            skipNl();
            const t = peek();
            if (t.t === 'cmd') { next(); return { k: 'Cmd', name: t.n === 'video' ? 'stare' : t.n, arg: t.arg, tok: t }; }
            if (t.t !== 'id') fail('expected a statement', t);
            switch (t.n) {
                case 'begin': {
                    next();
                    const body = parseBlock(new Set(['end']), { what: 'begin', need: 'end', tok: t });
                    next();                                   // end
                    return { k: 'Block', body };
                }
                case 'if': {
                    next();
                    const cond = parseExpr(0);
                    expectWord('then', 'after the condition');
                    const then = parseStatement();
                    const save = p;
                    skipSeps();
                    let els = null;
                    if (isWord(peek(), 'else')) { next(); els = parseStatement(); } else p = save;
                    return { k: 'If', cond, then, else: els, tok: t };
                }
                case 'while': {
                    next();
                    const cond = parseExpr(0);
                    expectWord('do', 'after the condition');
                    return { k: 'While', cond, body: parseStatement(), tok: t };
                }
                case 'for': {
                    next();
                    const v = peek();
                    if (v.t !== 'id' || KEYWORDS.has(v.n)) fail('expected a name for the loop counter', v);
                    next();
                    if (!ASSIGN_OPS.has(peek().v) || peek().v !== ':=') fail("expected ':=' after the loop counter", peek());
                    next();
                    const from = parseExpr(0);
                    const dirTok = peek();
                    let dir;
                    if (isWord(dirTok, 'to')) dir = 1; else if (isWord(dirTok, 'downto')) dir = -1;
                    else fail("expected 'to' or 'downto'", dirTok.t === 'nl' ? toks[p - 1] : dirTok);
                    next();
                    const to = parseExpr(0);
                    let step = null;
                    if (isWord(peek(), 'step')) { next(); step = parseExpr(0); }
                    expectWord('do', 'after the range');
                    return { k: 'For', v: v.n, vtok: v, from, to, dir, step, body: parseStatement(), tok: t };
                }
                case 'repeat': {
                    next();
                    const body = parseBlock(new Set(['until']), { what: 'repeat', need: 'until', tok: t });
                    next();                                   // until
                    return { k: 'Repeat', body, cond: parseExpr(0), tok: t };
                }
                case 'every': {
                    next();
                    inEvery = true;
                    const count = parseExpr(0);
                    inEvery = false;
                    if (!isWord(peek(), 'beat')) expectWord('beats', "(as in 'every 4 beats do ...')"); else next();
                    expectWord('do');
                    return { k: 'Every', count, body: parseStatement(), tok: t };
                }
                case 'end': fail("'end' without a matching 'begin'", t); break;
                case 'until': fail("'until' without a matching 'repeat'", t); break;
                case 'else': fail("'else' without a matching 'if'", t); break;
                case 'then': case 'do': case 'to': case 'downto': case 'step':
                    fail(`'${t.v}' can't start a line`, t); break;
            }
            if (COMMANDS.has(t.n)) { next(); return { k: 'Cmd', name: t.n, arg: '', tok: t }; }
            // assignment
            if (KEYWORDS.has(t.n)) fail(`'${t.v}' can't start a line`, t);
            next();
            const op = peek();
            if (op.t !== 'op' || !ASSIGN_OPS.has(op.v)) {
                const guess = closest(t.n, [...COMMANDS, ...RAW_COMMANDS, ...Object.keys(PARAMS)], 2);
                fail(guess && op.t !== 'op' ? `I don't know the word '${t.v}'. Did you mean '${guess}'?`
                    : `expected ':=' after '${t.v}' (or a command like polydactyl)`, op.t === 'nl' || op.t === 'eof' ? t : op);
            }
            next();
            skipNl();
            const expr = parseExpr(0);
            return { k: 'Assign', name: t.n, display: t.v, op: op.v === ':' || op.v === '=' ? ':=' : op.v, expr, tok: t };
        }

        function binOpOf(t) {
            if (t.t === 'op' && BIN[t.v] !== undefined) return t.v;
            if (t.t === 'id' && (t.n === 'and' || t.n === 'or' || t.n === 'div' || t.n === 'mod')) return t.n;
            return null;
        }

        function parseExpr(minBp) {
            let left = parseUnary();
            for (;;) {
                const t = peek();
                const op = binOpOf(t);
                if (!op || BIN[op] <= minBp) break;
                next();
                skipNl();
                const right = parseExpr(BIN[op]);
                left = { k: 'Bin', op: CANON[op] || op, l: left, r: right, tok: t };
            }
            return left;
        }

        function parseUnary() {
            const t = peek();
            if (isOp(t, '-') || isOp(t, '+')) { next(); const e = parseExpr(5); return t.v === '-' ? { k: 'Neg', e, tok: t } : e; }
            if (isOp(t, '!') || isWord(t, 'not')) { next(); return { k: 'Not', e: parseExpr(3), tok: t }; }
            return parsePrimary();
        }

        function parsePrimary() {
            const t = next();
            if (t.t === 'num') {
                const u = peek();
                if (u.t === 'id' && UNITS[u.n] && !(inEvery && (u.n === 'beats' || u.n === 'beat'))) {
                    next();
                    return { k: 'Num', v: t.v * UNITS[u.n][1], dim: UNITS[u.n][0], tok: t };
                }
                return { k: 'Num', v: t.v, dim: null, tok: t };
            }
            if (isOp(t, '(')) {
                skipNl();
                const e = parseExpr(0);
                skipNl();
                expectOp(')', 'to close the bracket');
                return e;
            }
            if (t.t === 'id') {
                if (KEYWORDS.has(t.n)) fail(`'${t.v}' isn't allowed here, expected a value`, t);
                let name = t.n, tok = t;
                if (name === 'math' && isOp(peek(), '.') && toks[p + 1].t === 'id') {   // legacy Math.round(...)
                    next(); tok = next(); name = tok.n;
                }
                if (isOp(peek(), '(')) {
                    next();
                    const args = [];
                    skipNl();
                    if (!isOp(peek(), ')')) {
                        for (;;) {
                            skipNl();
                            args.push(parseExpr(0));
                            skipNl();
                            if (isOp(peek(), ',')) { next(); continue; }
                            break;
                        }
                    }
                    expectOp(')', 'to close the call');
                    return { k: 'Call', fn: name, args, tok };
                }
                return { k: 'Id', name, display: t.v, tok: t };
            }
            fail(t.t === 'nl' || t.t === 'eof' ? 'expected a value, but the line ended' : `expected a value, found '${t.v}'`,
                t.t === 'nl' || t.t === 'eof' ? toks[Math.max(0, p - 2)] : t);
        }

        const body = parseBlock(new Set(), null);
        return { k: 'Program', body };
    }

    // ── checker + closure compiler ──────────────────────────────────────────
    // Every expression compiles to { f: rt => number, dim } where dim is the
    // statically known dimension (null = plain number). Mistakes in units are
    // compile errors, never runtime surprises.
    function compile(src) {
        const ast = typeof src === 'string' ? parse(src) : src;
        const warnings = [];
        const edge = [];            // edge-triggered command states
        const assigned = new Set(); // user variable names assigned anywhere in the program
        const known = () => [...Object.keys(SIGNALS), ...Object.keys(PARAMS), ...assigned, ...Object.keys(FUNCS), ...Object.keys(CONSTANTS)];

        (function collect(n) {
            if (!n) return;
            if (Array.isArray(n)) return n.forEach(collect);
            if (n.k === 'Assign' && !PARAMS[n.name] && !SIGNALS[n.name] && !CONSTANTS.hasOwnProperty(n.name) && !FUNCS[n.name]) assigned.add(n.name);
            if (n.k === 'For') assigned.add(n.v);
            if (n.body) collect(n.body);
            if (n.then) collect(n.then);
            if (n.else) collect(n.else);
        })(ast.body);

        const dimName = d => ({ length: 'a length (cm, mm, m)', freq: 'a frequency (hz, khz)', time: 'a time (s, ms)', beats: 'a number of beats' }[d] || d);
        const unitHint = d => ({ length: 'cm', freq: 'hz', time: 's', beats: 'beats' }[d]);

        function unknownWord(node) {
            const guess = closest(node.name, known(), node.name.length > 4 ? 2 : 1);
            const hint = guess ? ` Did you mean '${guess}'?` : '';
            return new MeowError(`I don't know the word '${node.display}'.${hint}`, node.tok);
        }

        function sameDims(a, b, node, what) {
            if (a === b) return a;
            const need = a || b;
            throw new MeowError(`can't ${what} ${a ? dimName(a) : 'a plain number'} and ${b ? dimName(b) : 'a plain number'}` +
                (need ? ` - write the plain number with a unit, like 5 ${unitHint(need)}` : ''), node.tok);
        }

        function expr(n) {
            switch (n.k) {
                case 'Num': { const v = n.v; return { f: () => v, dim: n.dim }; }
                case 'Neg': { const e = expr(n.e), g = e.f; return { f: rt => -g(rt), dim: e.dim }; }
                case 'Not': { const e = expr(n.e), g = e.f; return { f: rt => (g(rt) ? 0 : 1), dim: null }; }
                case 'Id': return ident(n);
                case 'Call': return call(n);
                case 'Bin': return binary(n);
            }
            throw new MeowError('internal: unknown expression', n.tok);
        }

        function ident(n) {
            const name = n.name;
            if (SIGNALS[name]) { const d = SIGNALS[name].dim || null; return { f: rt => rt.sig[name] || 0, dim: d }; }
            if (PARAMS[name]) {
                const pm = PARAMS[name];
                if (pm.lo === undefined) throw new MeowError(`'${n.display}' is a choice (${[...new Set(Object.values(pm.words))].join(', ')}), not a number`, n.tok);
                const k = pm.key, u = pm.unit || 1;
                return { f: rt => (Number(rt.host.get(k)) || 0) * u, dim: pm.dim || null };
            }
            if (CONSTANTS.hasOwnProperty(name)) { const v = CONSTANTS[name]; return { f: () => v, dim: null }; }
            if (assigned.has(name)) return { f: rt => rt.vars[name] || 0, dim: null };
            if (FUNCS[name]) throw new MeowError(`'${n.display}' is a function, so it needs brackets, like ${n.display}(...)`, n.tok);
            throw unknownWord(n);
        }

        function call(n) {
            const spec = FUNCS[n.fn];
            if (!spec) {
                if (SIGNALS[n.fn] || PARAMS[n.fn]) throw new MeowError(`'${n.tok.v}' is a value, not a function. Remove the brackets`, n.tok);
                const guess = closest(n.fn, Object.keys(FUNCS), 2);
                throw new MeowError(`I don't know a function called '${n.tok.v}'.${guess ? ` Did you mean '${guess}'?` : ''}`, n.tok);
            }
            const [lo, hi, rule, impl] = spec;
            if (n.args.length < lo || n.args.length > hi)
                throw new MeowError(`${n.tok.v} takes ${lo === hi ? lo : `${lo} to ${hi}`} value${hi === 1 ? '' : 's'}, but got ${n.args.length}`, n.tok);
            const a = n.args.map(expr), fs = a.map(x => x.f);
            let dim = null;
            if (rule === 'same') {
                dim = a[0].dim;
                for (const x of a) sameDims(dim, x.dim, n, 'combine');
            } else if (rule === 'mix') {
                dim = sameDims(a[0].dim, a[1].dim, n, 'mix');
            } else if (rule === 'choose') {
                dim = sameDims(a[1].dim, a[2].dim, n, 'choose between');
            }
            switch (fs.length) {
                case 0: return { f: () => impl(), dim };
                case 1: { const [x] = fs; return { f: rt => impl(x(rt)), dim }; }
                case 2: { const [x, y] = fs; return { f: rt => impl(x(rt), y(rt)), dim }; }
                case 3: { const [x, y, z] = fs; return { f: rt => impl(x(rt), y(rt), z(rt)), dim }; }
                default: return { f: rt => impl(...fs.map(g => g(rt))), dim };
            }
        }

        function binary(n) {
            const l = expr(n.l), r = expr(n.r), a = l.f, b = r.f;
            switch (n.op) {
                case '+': return { f: rt => a(rt) + b(rt), dim: sameDims(l.dim, r.dim, n, 'add') };
                case '-': return { f: rt => a(rt) - b(rt), dim: sameDims(l.dim, r.dim, n, 'subtract') };
                case 'mod': return { f: rt => { const y = b(rt); return y ? a(rt) % y : 0; }, dim: sameDims(l.dim, r.dim, n, 'take mod of') };
                case '*':
                    if (l.dim && r.dim) throw new MeowError(`can't multiply ${dimName(l.dim)} by ${dimName(r.dim)}`, n.tok);
                    return { f: rt => a(rt) * b(rt), dim: l.dim || r.dim };
                case '/': case 'div': {
                    let dim;
                    if (l.dim && r.dim) { sameDims(l.dim, r.dim, n, 'divide'); dim = null; }
                    else if (r.dim) throw new MeowError(`can't divide a plain number by ${dimName(r.dim)}`, n.tok);
                    else dim = l.dim;
                    const ratio = !!(l.dim && r.dim);                 // 30 cm / 10 cm -> exactly 3
                    const clean = x => (ratio ? +x.toPrecision(12) : x);
                    return n.op === '/'
                        ? { f: rt => clean(a(rt) / b(rt)), dim }
                        : { f: rt => Math.trunc(clean(a(rt) / b(rt))), dim };
                }
                case '=': sameDims(l.dim, r.dim, n, 'compare'); return { f: rt => (Math.abs(a(rt) - b(rt)) < 1e-9 ? 1 : 0), dim: null };
                case '<>': sameDims(l.dim, r.dim, n, 'compare'); return { f: rt => (Math.abs(a(rt) - b(rt)) < 1e-9 ? 0 : 1), dim: null };
                case '<': sameDims(l.dim, r.dim, n, 'compare'); return { f: rt => (a(rt) < b(rt) ? 1 : 0), dim: null };
                case '>': sameDims(l.dim, r.dim, n, 'compare'); return { f: rt => (a(rt) > b(rt) ? 1 : 0), dim: null };
                case '<=': sameDims(l.dim, r.dim, n, 'compare'); return { f: rt => (a(rt) <= b(rt) ? 1 : 0), dim: null };
                case '>=': sameDims(l.dim, r.dim, n, 'compare'); return { f: rt => (a(rt) >= b(rt) ? 1 : 0), dim: null };
                case 'and': return { f: rt => (a(rt) && b(rt) ? 1 : 0), dim: null };
                case 'or': return { f: rt => (a(rt) || b(rt) ? 1 : 0), dim: null };
            }
            throw new MeowError('internal: unknown operator', n.tok);
        }

        const plain = (e, n, what) => {
            if (e.dim) throw new MeowError(`${what} should be a plain number, not ${dimName(e.dim)}`, n.tok);
            return e.f;
        };
        const needBudget = rt => { if (++rt.steps > LOOP_BUDGET) throw new MeowError('loop ran too long this frame, so I stopped it', null); };

        function stmt(n) {
            switch (n.k) {
                case 'Block': { const fs = n.body.map(stmt); return rt => { for (let i = 0; i < fs.length; i++) fs[i](rt); }; }
                case 'If': {
                    const c = plain(expr(n.cond), n.cond, 'a condition'), t = stmt(n.then), e = n.else ? stmt(n.else) : null;
                    return e ? rt => { if (c(rt)) t(rt); else e(rt); } : rt => { if (c(rt)) t(rt); };
                }
                case 'While': {
                    const c = expr(n.cond).f, b = stmt(n.body);
                    return rt => { while (c(rt)) { needBudget(rt); b(rt); } };
                }
                case 'Repeat': {
                    const fs = n.body.map(stmt), c = expr(n.cond).f;
                    return rt => { do { needBudget(rt); for (let i = 0; i < fs.length; i++) fs[i](rt); } while (!c(rt)); };
                }
                case 'For': {
                    const v = n.v, dir = n.dir;
                    if (SIGNALS[v] || PARAMS[v] || FUNCS[v] || CONSTANTS.hasOwnProperty(v))
                        throw new MeowError(`'${n.vtok.v}' is built in, so it can't be a loop counter. Pick another name`, n.vtok);
                    const from = plain(expr(n.from), n.from, 'the start of a loop'), to = plain(expr(n.to), n.to, 'the end of a loop');
                    const step = n.step ? plain(expr(n.step), n.step, 'a loop step') : () => 1;
                    const b = stmt(n.body);
                    return rt => {
                        const s = Math.abs(step(rt)), end = to(rt);
                        if (!(s > 0)) throw new MeowError('loop step must be more than 0', n.vtok);
                        for (let i = from(rt); dir > 0 ? i <= end : i >= end; i += dir * s) {
                            needBudget(rt);
                            rt.vars[v] = i;
                            b(rt);
                        }
                    };
                }
                case 'Every': {
                    const cnt = expr(n.count);
                    if (cnt.dim) throw new MeowError("write just the number before 'beats', like every 4 beats", n.count.tok);
                    const c = cnt.f, b = stmt(n.body);
                    let last = null;
                    return rt => {
                        const every = c(rt);
                        if (!(every > 0)) return;
                        const bucket = Math.floor((rt.sig.beat || 0) / every);
                        if (last === null) { last = bucket; return; }
                        if (bucket !== last) { last = bucket; b(rt); }
                    };
                }
                case 'Cmd': return command(n);
                case 'Assign': return assign(n);
            }
            throw new MeowError('internal: unknown statement', n.tok);
        }

        function command(n) {
            if (n.name === 'polydactyl' || n.name === 'peek') {
                const state = { armed: true, seen: false };
                edge.push(state);
                const cmd = n.name === 'polydactyl' ? 'collapse' : 'measure';
                return rt => { state.seen = true; if (state.armed) { state.armed = false; rt.host.command(cmd); } };
            }
            if (n.name === 'purr') {
                const clip = n.arg;
                if (!clip) throw new MeowError("purr needs a clip name, like: purr ocean", n.tok);
                return rt => { if (rt.state.lastClip !== clip) { rt.state.lastClip = clip; rt.host.command('clip', clip); } };
            }
            if (n.name === 'stare') {
                const word = n.arg.trim().toLowerCase();
                let effects = [];
                if (word && !['off', 'none', 'reset'].includes(word)) {
                    for (const ch of word.replace(/\s+/g, '')) {
                        const e = VIDEO_EFFECTS[ch];
                        if (!e) throw new MeowError(`'${ch}' isn't a video effect. Letters: ${Object.keys(VIDEO_EFFECTS).join(' ')} (or off)`,
                            { line: n.tok.line, col: n.tok.col, pos: n.tok.pos, end: n.tok.end });
                        if (!effects.includes(e)) effects.push(e);
                    }
                }
                return rt => { rt.state.effects = effects; };
            }
            throw new MeowError('internal: unknown command', n.tok);
        }

        function assign(n) {
            const name = n.name;
            if (SIGNALS[name]) throw new MeowError(`'${n.display}' is something you hear, so you can read it but not set it`, n.tok);
            if (CONSTANTS.hasOwnProperty(name) || FUNCS[name]) throw new MeowError(`'${n.display}' is built in and can't be changed`, n.tok);

            const pm = PARAMS[name];
            if (!pm) {                                       // user variable
                if (name.length > 3) {
                    const guess = closest(name, Object.keys(PARAMS), 1);
                    if (guess) warnings.push(new MeowError(`'${n.display}' makes a new variable. Did you mean '${guess}'?`, n.tok));
                }
                let e = rhs(n, { k: 'Id', name, display: n.display, tok: n.tok });
                if (e.dim) throw new MeowError(`variables hold plain numbers. Divide by a unit to get one, like / 1 ${unitHint(e.dim)}`, n.expr.tok || n.tok);
                const f = e.f;
                return rt => { const v = f(rt); if (Number.isFinite(v)) rt.vars[name] = v; };
            }

            if (pm.words) {                                  // a choice word, e.g. ear := yin
                const w = (n.op === ':=' && n.expr.k === 'Id') ? pm.words[n.expr.name] : undefined;
                if (w !== undefined) { const key = pm.key; return rt => rt.host.set(key, w); }
                if (pm.lo === undefined)
                    throw new MeowError(`'${n.display}' takes one of: ${[...new Set(Object.values(pm.words))].join(', ')}`, n.expr.tok || n.tok);
            }

            const e = rhs(n, { k: 'Id', name, display: n.display, tok: n.tok });
            const unit = pm.unit || 1;
            if (e.dim && e.dim !== pm.dim)
                throw new MeowError(pm.dim
                    ? `'${n.display}' is ${dimName(pm.dim)}, but this value is ${dimName(e.dim)}`
                    : `'${n.display}' is a plain number, but this value is ${dimName(e.dim)}. Divide by a unit to drop it, like / 1 ${unitHint(e.dim)}`,
                    n.expr.tok || n.tok);
            const f = e.f, key = pm.key, lo = pm.lo, hi = pm.hi, toNative = e.dim ? 1 / unit : 1, int = !!pm.int;
            return rt => {
                let v = f(rt) * toNative;
                if (!Number.isFinite(v)) return;
                if (toNative !== 1) v = +v.toPrecision(12);      // 0.15 m -> 15 cm, not 15.000000000000002
                v = v < lo ? lo : v > hi ? hi : v;
                rt.host.set(key, int ? Math.round(v) : v);
            };
        }

        // right-hand side, expanding  x += e  into  x + (e)
        function rhs(n, self) {
            if (n.op === ':=') return expr(n.expr);
            return binary({ k: 'Bin', op: n.op[0], l: self, r: n.expr, tok: n.tok });
        }

        const body = ast.body.map(stmt);
        const program = {
            ast, warnings,
            run(rt) { for (let i = 0; i < body.length; i++) body[i](rt); },
            endFrame() { for (const s of edge) { if (!s.seen) s.armed = true; s.seen = false; } }
        };
        return program;
    }

    // ── runtime: compile on change, run every frame, keep the last good program ─
    class Runtime {
        constructor() {
            this.vars = Object.create(null);     // user variables survive edits
            this.state = { effects: [], lastClip: null };
            this.program = null;
            this.source = null;
            this.compileError = null;            // MeowError, last attempt only
            this.runtimeError = null;
            this.warnings = [];
        }

        // Cheap when `src` hasn't changed. Returns true if the new text was accepted.
        load(src) {
            if (src === this.source) return !this.compileError;
            this.source = src;
            try {
                this.program = compile(src);
                this.warnings = this.program.warnings;
                this.compileError = null;
                return true;
            } catch (e) {
                if (!(e instanceof MeowError)) throw e;
                this.compileError = e;           // the previous program keeps running
                return false;
            }
        }

        frame(signals, host) {
            if (!this.program) return;
            const rt = { sig: signals, host, vars: this.vars, state: this.state, steps: 0 };
            try {
                this.program.run(rt);
                this.runtimeError = null;
            } catch (e) {
                if (!(e instanceof MeowError)) throw e;
                this.runtimeError = e;
            }
            this.program.endFrame();
        }

        // Everything an editor needs, in CodeMirror 6 lint-diagnostic shape.
        diagnostics() {
            const out = [];
            const add = (e, severity) => out.push({ from: e.from, to: Math.max(e.to, e.from + 1), severity, message: e.message, line: e.line, col: e.col });
            if (this.compileError) add(this.compileError, 'error');
            for (const w of this.warnings) add(w, 'warning');
            return out;
        }

        // One line of text for a status area ('' when all is well).
        message() {
            if (this.compileError) return `${this.compileError} (still running the last good version)`;
            if (this.runtimeError) return this.runtimeError.message;
            if (this.warnings.length) return `line ${this.warnings[0].line}: ${this.warnings[0].message}`;
            return '';
        }
    }

    const api = { parse, compile, lex, Runtime, MeowError, norm, SIGNALS, PARAMS, UNITS, FUNCS, VIDEO_EFFECTS, CONSTANTS, KEYWORDS, LOOP_BUDGET };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.MeowLang = api;
})(typeof window !== 'undefined' ? window : globalThis);
