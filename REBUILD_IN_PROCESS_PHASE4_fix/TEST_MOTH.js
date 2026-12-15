(async () => {
    const mode = 'emu';
    const key = typeof prompt === 'function' ? prompt('Moth API key') : null;
    if (!key) throw new Error('Moth API key is required');

    const client = new MothQuantum({ apiKey: key });
    const theta = [Math.PI / 2, 0];
    const entangle = true;
    const { counts, raw } = await client.fetchCounts({
        operations: QuantumDrive.buildOps(...theta, entangle),
        numQubits: 2,
        shots: 1024,
        mode
    });
    if (!counts) throw new Error('graph-v1 returned no counts');

    const measured = QuantumDrive.countsToProbs(counts);
    const ideal = QuantumDrive.idealProbs(...theta, entangle);
    const { seed, certificate, backend } = await client.fetchSeed(mode);
    const random = makePRNG(seed);
    const draws = Array.from({ length: 4096 }, random);
    const mean = draws.reduce((sum, value) => sum + value, 0) / draws.length;
    const variance = draws.reduce((sum, value) => sum + (value - mean) ** 2, 0) / draws.length;
    const report = {
        mode,
        backend: raw.provenance?.backend ?? raw.mode ?? null,
        bitOrder: 'qubit-0-leftmost (API schema)',
        counts,
        ideal,
        measured,
        tvd: QuantumDrive.tvd(ideal, measured),
        seedBytes: seed.byteLength,
        seedCertificate: certificate?.grade ?? 'no certificate returned',
        seedBackend: backend,
        prng: { draws: draws.length, min: Math.min(...draws), max: Math.max(...draws), mean, variance }
    };

    console.log(report);
    copy(JSON.stringify(report, null, 2));
})();
