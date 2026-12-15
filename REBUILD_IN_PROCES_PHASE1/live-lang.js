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
        eps: 'nodeEps'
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
        const lines = code.split('\n');
        const extraKeys = Object.keys(rawContext).filter(k => !(k in this.vocab));   // e.g. q0..q3 from the quantum drive
        const argNames = [...Object.values(this.vocab), ...extraKeys];
        const argValues = [...Object.keys(this.vocab).map(key => rawContext[key]), ...extraKeys.map(k => rawContext[k])];

        for (let line of lines) {
            line = line.trim();
            if (!line || line.startsWith('//')) continue;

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
                        const evaluator = new Function(...argNames, 'Math', `return ${expr}`);
                        const result = evaluator(...argValues, Math);

                        if (typeof result === 'number' && !isNaN(result)) {
                            if (internalParam === 'particleCount') {
                                const count = Math.max(100, Math.min(30000, Math.round(result)));
                                if (count !== window.params.particleCount) {
                                    window.params.particleCount = count;
                                    if (window.renderer) window.renderer.initChladni(window.params.particleCount);
                                }
                            } else {
                                window.params[internalParam] = result;
                            }
                        }
                    } catch (e) {}
                }
            }
        }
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