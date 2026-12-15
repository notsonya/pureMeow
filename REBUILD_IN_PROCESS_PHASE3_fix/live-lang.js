// live-lang.js
window.CustomLiveCode = {
    // ─── 1. CONFIGURATION ───
    vocab: {
        bass: 'purrr',       // Maps system bass to word
        mids: 'whiskers',    // Maps system mids to word
        highs: 'treble',     // Maps system highs to word
        avg: 'volume',       // Maps system avg to word
        time: 'meow'         // Maps system time to word
    },

    // Map custom parameter names to the physical keys inside window.params
    paramMap: {
        mog: 'm',
        litter: 'n',
        kitten: 'a',
        tail: 'b',
        colorMix: 'colorMix',
        speed: 'speed',
        vibrationStrength: 'vibrationStrength',
        particleCount: 'particleCount',
        opacity: 'opacity',
        resonance: 'resonance',
        quality: 'Q',
        plate: 'plateSize',
        thickness: 'plateThickness',
        driveX: 'driveX',
        driveY: 'driveY',
        powder: 'powder',
        nodes: 'showNodes',
        eps: 'nodeEps',
        fill: 'fill'
    },
    limits: {
        m: [1, 14], n: [1, 14], a: [-4, 4], b: [-4, 4], colorMix: [0, 1], speed: [0, 10],
        vibrationStrength: [0, 0.5], opacity: [0, 1], resonance: [0, 1], Q: [1, 500],
        plateSize: [5, 100], plateThickness: [0.1, 10], driveX: [0, 1], driveY: [0, 1],
        powder: [0, 0.5], showNodes: [0, 1], nodeEps: [0.001, 0.1], fill: [0, 1]
    },
    _cache: new Map(), lastError: null,
    _tokCache: new Map(),
    _okMath: new Set(['abs','sin','cos','tan','atan','atan2','floor','ceil','round','sqrt','pow','min','max','exp','log','sign','PI','random']),
    _compile(argNames, expr) {
        const key = argNames.join(',') + '|' + expr;
        let f = this._cache.get(key);
        if (!f) {
            f = new Function(...argNames, 'Math', `return ${expr}`);
            this._cache.set(key, f);
            if (this._cache.size > 200) this._cache.delete(this._cache.keys().next().value);
        }
        return f;
    },
    _safe(expr, allowed) {
        const allowedKey = [...allowed].sort().join(',');
        const cacheKey = allowedKey + '|' + expr;
        if (this._tokCache.has(cacheKey)) return this._tokCache.get(cacheKey);

        const tokens = this._tokenizer(expr);
        let safe = tokens !== null;

        if (safe) {
            let parens = 0;
            for (let i = 0; i < tokens.length; i++) {
                const token = tokens[i];
                if (token.type === 'paren') {
                    if (token.value === '(') {
                        parens++;
                        if (i > 0 && tokens[i - 1].type === 'id') {
                            const name = tokens[i - 1].value;
                            const isMathCall = i >= 3 &&
                                tokens[i - 2].value === '.' &&
                                tokens[i - 3].value === 'Math' &&
                                this._okMath.has(name) && name !== 'PI';
                            if (!isMathCall) safe = false;
                        }
                    } else {
                        parens--;
                        if (parens < 0) safe = false;
                    }
                } else if (token.type === 'dot') {
                    if (i < 1 || tokens[i - 1].value !== 'Math') safe = false;
                    if (i + 1 >= tokens.length || tokens[i + 1].type !== 'id') safe = false;
                } else if (token.type === 'id') {
                    if (i > 0 && tokens[i - 1].value === '.') {
                        if (i < 2 || tokens[i - 2].value !== 'Math' ||
                            !this._okMath.has(token.value)) safe = false;
                    } else if (!allowed.has(token.value) && token.value !== 'Math') {
                        safe = false;
                    }
                }
                if (!safe) break;
            }
            if (parens !== 0) safe = false;
        }

        if (this._tokCache.size >= 500) this._tokCache.delete(this._tokCache.keys().next().value);
        this._tokCache.set(cacheKey, safe);
        return safe;
    },
    _tokenizer(expr) {
        if (/[`"'[\]{}\\;#@]|\/\/|\/\*/.test(expr)) return null;
        const tokens = [];
        let i = 0;
        while (i < expr.length) {
            const ch = expr[i];
            if (/\s/.test(ch)) { i++; continue; }

            const number = expr.slice(i).match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/);
            if (number) {
                tokens.push({ type: 'number', value: number[0] });
                i += number[0].length;
                continue;
            }
            if (/[A-Za-z_$]/.test(ch)) {
                const match = expr.slice(i).match(/^[A-Za-z_$][A-Za-z0-9_$]*/);
                tokens.push({ type: 'id', value: match[0] });
                i += match[0].length;
                continue;
            }
            if (ch === '.') {
                tokens.push({ type: 'dot', value: '.' });
                i++;
                continue;
            }
            if (ch === '(' || ch === ')') {
                tokens.push({ type: 'paren', value: ch });
                i++;
                continue;
            }

            const remaining = expr.slice(i);
            const operator = remaining.match(/^(?:===|!==|<=|>=|&&|\|\||<<|>>|\*\*|\+\+|--|==|!=|[+\-*\/%^?<>:&|~,])/);
            if (!operator) return null;
            tokens.push({ type: 'operator', value: operator[0] });
            i += operator[0].length;
        }
        return tokens;
    },

    videoEffectMap: {
        x: 'negative',
        y: 'mirror',
        z: 'flip',
        a: 'edge',
        b: 'posterize',
        i: 'dvd',
        j: 'blob',
        c: 'sepia',
        d: 'randomOffset',
        e: 'edgeAlt',
        f: 'scanLines',
        g: 'rgbShift',
        h: 'feedback'
    },

    activeVideoEffects: [],
    lastPurrValue: null, 
    _armed: true,
    _seen: false,

    // ─── 2. AUTOMATIC UI UPDATER ───
    //init() {
       // const hintEl = document.querySelector('.live-code-hint');
        //if (hintEl) {
        //    hintEl.innerHTML = `
        //        <strong>params:</strong> mog, litter, kitten, tail, opacity, vibrationStrength, particleCount, colorMix<br>
        //        <strong>audio:</strong> ${this.vocab.bass}, ${this.vocab.mids}, ${this.vocab.highs}, ${this.vocab.avg} | <strong>${this.vocab.time}</strong> | <strong>esc</strong> to hide
        //    `;
      //  }

      //  const textarea = document.getElementById('liveCodeOverlay');
       // if (textarea && !textarea.value) {
       //     textarea.placeholder = `// Chladni variables (Hydra style)\nmog = 3 + Math.round(${this.vocab.mids} * 5);\nlitter = 5 + Math.round(${this.vocab.highs} * 5);\nopacity = 0.4 + (${this.vocab.bass} * 0.6);\nvibrationStrength = 0.005 + (${this.vocab.bass} * 0.08);`;
      //  }
  //  },

    // ─── 3. DYNAMIC COMPILER ───
    execute(code, rawContext) {
        this._seen = false;
        this.lastError = null;
        const lines = code.split('\n');
        const extraKeys = Object.keys(rawContext).filter(k => !(k in this.vocab));   // e.g. q0..q3 from the quantum drive
        const argNames = [...Object.values(this.vocab), ...extraKeys];
        const argValues = [...Object.keys(this.vocab).map(key => rawContext[key]), ...extraKeys.map(k => rawContext[k])];
        const allowed = new Set([...argNames, 'Math']);

        for (let line of lines) {
            line = line.trim();
            if (!line || line.startsWith('//')) continue;

            if (line === 'collapse') {
                this._seen = true;
                if (this._armed) {
                    this._armed = false;
                    window.quantum?.collapse();
                }
                continue;
            }

            const videoMatch = line.match(/(?:^|[\s\-])video\s+([a-z0-9\s]+?)(?:[\s\-\.,!]*$)/i);
            if (videoMatch) {
                this.handleVideoCommand(videoMatch[1].trim());
                continue;
            }

            if (line.startsWith('purr ')) {
                this.handlePurrAction(line.replace('purr', '').trim());
                continue;
            }

            const match = line.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*[:=]\s*(.+)$/);
            if (match) {
                const userParam = match[1];
                let expr = match[2].replace(/;$/, '');

                // Check if user parameter maps to a system parameter
                if (this.paramMap.hasOwnProperty(userParam)) {
                    const internalParam = this.paramMap[userParam];
                    try {
                        if (!this._safe(expr, allowed)) {
                            this.lastError = `${userParam}: expression not allowed`;
                            continue;
                        }
                        const evaluator = this._compile(argNames, expr);
                        const result = evaluator(...argValues, Math);

                        if (typeof result === 'number' && Number.isFinite(result)) {
                            if (internalParam === 'particleCount') {
                                const count = Math.max(100, Math.min(30000, Math.round(result)));
                                if (count !== window.params.particleCount) {
                                    window.params.particleCount = count;
                                    if (window.renderer) window.renderer.initChladni(window.params.particleCount);
                                }
                            } else {
                                const lim = this.limits[internalParam];
                                window.params[internalParam] = lim
                                    ? Math.min(lim[1], Math.max(lim[0], result))
                                    : result;
                            }
                        }
                    } catch (e) { this.lastError = `${userParam}: ${e.message}`; }
                }
            }
        }
        if (!this._seen) this._armed = true;
    },

    handleVideoCommand(command) {
        const clean = command.trim().toLowerCase();
        if (!clean || clean === 'off' || clean === 'none' || clean === 'reset') {
            this.activeVideoEffects = [];
            return;
        }

        const tokens = clean.split(/\s+/).flatMap(token => token.split(''));
        const effects = [];
        for (const token of tokens) {
            const effect = this.videoEffectMap[token];
            if (effect && !effects.includes(effect)) {
                effects.push(effect);
            }
        }
        if (effects.length) {
            this.activeVideoEffects = effects;
        }
    },

    getVideoEffects() {
        return this.activeVideoEffects.slice();
    },

    handlePurrAction(sequenceTarget) {
        if (this.lastPurrValue === sequenceTarget) return;
        this.lastPurrValue = sequenceTarget;
        const selectEl = document.getElementById('arenaVideoSelect');
        if (!selectEl) return;

        let matchOption = null;
        for (let opt of selectEl.options) {
            if (opt.text.toLowerCase().includes(sequenceTarget.toLowerCase())) {
                matchOption = opt;
                break;
            }
        }
        if (matchOption) {
            selectEl.value = matchOption.value;
            selectEl.dispatchEvent(new Event('change'));
        }
    }
};