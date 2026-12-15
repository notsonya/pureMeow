(async () => {
  const MODE = 'emu';   // 'qpu' only after checking cost and queue times
  const RUNS = 8;       // number of graph-v1 jobs for the Bloch statistics

  const key = sessionStorage.getItem('moth_key') || prompt('Moth API key');
  const client = new MothQuantum({ apiKey: key });
  const report = { mode: MODE, when: new Date().toISOString() };
  const f3 = v => v.toFixed(3);

  // Runs a job and returns the full, unprocessed response (client.run() strips parts of it)
  async function rawRun(engineId, params) {
    const job = await client._fetch(`/engines/${engineId}/process`, {
      method: 'POST', body: JSON.stringify({ params })
    });
    for (let tries = 0; tries < 30; tries++) {
      const st = await client._fetch(`/jobs/${job.job_id}/status?wait=10s`);
      if (st.status === 'completed') {
        return { job, body: await client._fetch(`/jobs/${job.job_id}/result`) };
      }
      if (st.status === 'failed' || st.status === 'cancelled') throw new Error(JSON.stringify(st));
    }
    throw new Error('timed out');
  }

  // ── 0. Account ──────────────────────────────────────────────
  try { report.me = await client.me(); } catch (e) { report.me = String(e); }
  console.log('account:', report.me);

  // ── 1. One raw graph-v1 response ───────────────────────────
  // Look for: which graph was prepared (edges?), how tomography shots were split,
  // and any fields the app currently ignores.
  const graphRaw = await rawRun('graph-v1', { num_qubits: 4, shots: 256, mode: MODE });
  report.graphRaw = graphRaw.body;
  console.log('graph-v1 RAW:', graphRaw.body);

  // ── 2. Bloch vector statistics across runs ─────────────────
  const runs = [];
  for (let k = 0; k < RUNS; k++) {
    const b = await client.fetchBloch({ mode: MODE });
    runs.push(b);
    console.log(`run ${k}:`, b.map((v, i) =>
      `q${i} X=${f3(v.X)} Y=${f3(v.Y)} Z=${f3(v.Z)} |r|=${f3(Math.hypot(v.X, v.Y, v.Z))}`).join('  '));
  }
  report.blochRuns = runs;

  const meanStd = a => {
    const m = a.reduce((s, v) => s + v, 0) / a.length;
    return { mean: m, std: Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length) };
  };
  report.blochSummary = [0, 1, 2, 3].map(q => {
    const col = c => runs.map(r => r[q][c]);
    const X = meanStd(col('X')), Y = meanStd(col('Y')), Z = meanStd(col('Z'));
    const R = meanStd(runs.map(r => Math.hypot(r[q].X, r[q].Y, r[q].Z)));
    return { qubit: q, X_mean: f3(X.mean), X_std: f3(X.std), Y_mean: f3(Y.mean), Y_std: f3(Y.std),
             Z_mean: f3(Z.mean), Z_std: f3(Z.std), r_mean: f3(R.mean) };
  });
  console.log('Bloch summary per qubit:'); console.table(report.blochSummary);

  // What the app's mapping turns these into
  report.mappedParams = runs.map(b => QuantumDrive.mapBloch(b));
  console.log('mapBloch output per run:'); console.table(report.mappedParams);

  // ── 3. Seed test ───────────────────────────────────────────
  const s1a = await client.fetchBloch({ mode: MODE, seed: 1 });
  const s1b = await client.fetchBloch({ mode: MODE, seed: 1 });
  const s2  = await client.fetchBloch({ mode: MODE, seed: 2 });
  const same = (p, q) => JSON.stringify(p) === JSON.stringify(q);
  report.seedTest = { seed1_repeatable: same(s1a, s1b), seed1_vs_seed2_differ: !same(s1a, s2) };
  console.log('seed test:', report.seedTest);

  // ── 4. QRNG: raw response + statistics ─────────────────────
  const qrRaw = await rawRun('comet-qrng-v1', {
    mode: MODE, num_qubits: 20, shots: 10000, output_bytes: 1024 * 8,
    bell_witness: false, include_raw_counts: false, derive: { floats: 1024 }
  });
  const body = qrRaw.body.result ?? qrRaw.body;
  const out = body.output ?? body;
  console.log('qrng output keys:', Object.keys(out), '| random keys:', Object.keys(out.random || {}));
  report.certificate = out.certificate ?? null;
  console.log('certificate:', report.certificate);

  const d = out.random?.derived?.floats;
  let floats = Array.isArray(d) ? d : d?.values;
  report.qrngSource = floats?.length ? 'derived.floats' : 'missing, used hex fallback';
  if (!floats?.length) floats = (await client.fetchFloats(1024, { mode: MODE })).floats;

  function stats(x) {
    const n = x.length;
    const mean = x.reduce((s, v) => s + v, 0) / n;
    const variance = x.reduce((s, v) => s + (v - mean) ** 2, 0) / n;
    const bins = new Array(10).fill(0);
    x.forEach(v => bins[Math.min(9, Math.floor(v * 10))]++);
    const e = n / 10, chi2 = bins.reduce((s, o) => s + (o - e) ** 2 / e, 0);
    let num = 0; for (let i = 0; i < n - 1; i++) num += (x[i] - mean) * (x[i + 1] - mean);
    return { n, min: Math.min(...x), max: Math.max(...x), mean, variance,
             chi2_10bins: chi2, lag1_autocorr: num / (n * variance),
             duplicates: n - new Set(x).size, bins };
  }
  report.qrngStats = stats(floats);
  console.log('QRNG source:', report.qrngSource); console.table(report.qrngStats);

  // ── 5. Dilution test on the app's rand() ───────────────────
  // If rand() is deterministic given the pool, draws 1024 apart always differ by the same amount.
  const drive = new QuantumDrive(client);   // not started, no API calls
  drive.pool = floats;
  const seq = Array.from({ length: 4096 }, () => drive.rand());
  const diffs = new Set();
  for (let i = 0; i < 2048; i++) diffs.add((((seq[i + 1024] - seq[i]) % 1) + 1) % 1 .toFixed(5));
  report.randDilution = { distinctDifferencesAtLag1024: diffs.size, values: [...diffs].slice(0, 5) };
  console.log('rand() lag-1024 differences:', report.randDilution);

  copy(JSON.stringify(report, null, 2));
  console.log('DONE. Full report copied to clipboard.');
})();