// The sound of a car's engine over a filmed drive. The rise and fall of the filmed sound, and its whine where it is sure,
// tell how the engine is driven; every combustion is then a pulse of its own, sent through an exhaust. No recording is used.
// Everything in here is handed to a worker as text, so it uses nothing from outside.
function engineSoundWorks() {
  const HOP_SECONDS = .01;
  const SIZE = 2048;

  function makeFft(n) {
    const cos = new Float32Array(n / 2), sin = new Float32Array(n / 2), rev = new Uint32Array(n), bits = Math.log2(n);
    for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
    for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= (i >> b & 1) << (bits - 1 - b); rev[i] = r; }
    return (re, im) => {
      for (let i = 0; i < n; i++) if (rev[i] > i) { const j = rev[i]; let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
      for (let size = 2; size <= n; size *= 2) { const half = size / 2, step = n / size;
        for (let a = 0; a < n; a += size) for (let k = 0; k < half; k++) { const c = cos[k * step], s = sin[k * step], p = a + k, q = p + half;
          const x = re[q] * c + im[q] * s, y = im[q] * c - re[q] * s; re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y; } }
    };
  }
  const quantile = (values, q) => { const s = Float32Array.from(values).sort(); return s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))]; };

  // Power in dB for each frame (10 ms apart) and bin.
  function spectrogram(x, rate) {
    const hop = Math.round(rate * HOP_SECONDS), frames = Math.ceil(x.length / hop), bins = SIZE / 2, fft = makeFft(SIZE);
    const db = new Float32Array(frames * bins), re = new Float32Array(SIZE), im = new Float32Array(SIZE);
    const win = Float32Array.from({ length: SIZE }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / SIZE));
    for (let f = 0; f < frames; f++) {
      const from = f * hop - SIZE / 2;
      for (let i = 0; i < SIZE; i++) { re[i] = (x[from + i] || 0) * win[i]; im[i] = 0; }
      fft(re, im);
      for (let k = 0; k < bins; k++) db[f * bins + k] = 10 * Math.log10(re[k] * re[k] + im[k] * im[k] + 1e-9);
    }
    return { db, frames, bins, binHz: rate / SIZE };
  }

  function bandLevel({ db, frames, bins, binHz }, low, high) {
    const out = new Float32Array(frames), a = Math.round(low / binHz), b = Math.min(bins, Math.round(high / binHz));
    for (let f = 0; f < frames; f++) { let sum = 0; for (let k = a; k < b; k++) sum += 10 ** (db[f * bins + k] / 10); out[f] = 10 * Math.log10(sum + 1e-9); }
    return out;
  }

  // How far each bin stands out of its neighbours in frequency, after taking away what is always there (fan, hum, room tone).
  function prominence({ db, frames, bins, binHz }) {
    const out = new Float32Array(frames * bins), usual = new Float32Array(bins), reach = Math.round(400 / binHz);
    for (let k = 0; k < bins; k++) { let sum = 0; for (let f = 0; f < frames; f++) sum += db[f * bins + k]; usual[k] = sum / frames; }
    const row = new Float32Array(bins), sums = new Float64Array(bins + 1);
    for (let f = 0; f < frames; f++) {
      for (let k = 0; k < bins; k++) { const a = Math.max(0, k - 1), b = Math.min(bins - 1, k + 1); row[k] = (db[f * bins + a] - usual[a] + 2 * (db[f * bins + k] - usual[k]) + db[f * bins + b] - usual[b]) / 4; }
      for (let k = 0; k < bins; k++) sums[k + 1] = sums[k] + row[k];
      for (let k = 0; k < bins; k++) { const a = Math.max(0, k - reach), b = Math.min(bins, k + reach + 1); out[f * bins + k] = Math.max(-3, Math.min(12, row[k] - (sums[b] - sums[a]) / (b - a))); }
    }
    return out;
  }

  // The best continuous line through the prominence (Viterbi). parts: which multiples of the frequency count, and how much.
  function trackLine(prom, { frames, bins, binHz }, { low = 1700, high = 5200, parts = [[1, 1], [2, .7]], perOctave = 60, reach = 3, order = null } = {}) {
    const states = Math.floor(Math.log2(high / low) * perOctave) + 1, score = new Float32Array(states), next = new Float32Array(states);
    const from = new Int8Array(frames * states), own = new Float32Array(frames * states), hz = Float32Array.from({ length: states }, (_, s) => low * 2 ** (s / perOctave));
    for (let f = 0; f < frames; f++) {
      const at = (order ? order[f] : f) * bins;
      for (let s = 0; s < states; s++) { let v = 0;
        for (const [multiple, weight] of parts) { const k = hz[s] * multiple / binHz, i = Math.floor(k), t = k - i; if (i + 1 < bins) v += weight * (prom[at + i] * (1 - t) + prom[at + i + 1] * t); }
        own[f * states + s] = v;
        let best = -1e9, move = 0; for (let d = -reach; d <= reach; d++) { const p = s + d; if (p < 0 || p >= states) continue; const c = score[p] - Math.abs(d) * .25; if (c > best) { best = c; move = d; } }
        next[s] = best + v; from[f * states + s] = move; }
      score.set(next);
    }
    let s = score.indexOf(Math.max(...score)); const line = new Float32Array(frames), strength = new Float32Array(frames);
    for (let f = frames - 1; f >= 0; f--) { line[f] = hz[s]; strength[f] = own[f * states + s]; s += from[f * states + s]; }
    return { line, strength };
  }

  function smooth(values, seconds) { // centred, so that nothing moves in time
    const r = Math.max(1, Math.round(seconds / HOP_SECONDS / 2)), out = new Float32Array(values.length); let sums = [0];
    for (const v of values) sums.push(sums[sums.length - 1] + v);
    for (let i = 0; i < values.length; i++) { const a = Math.max(0, i - r), b = Math.min(values.length, i + r + 1); out[i] = (sums[b] - sums[a]) / (b - a); }
    return out;
  }

  // Load from 0 to 1.1. The valleys between bursts are the zero, not the silence before the car is switched on.
  function readLoad(spec) {
    const level = smooth(bandLevel(spec, 3000, 11000), .05), top = quantile(level, .93), driving = level.filter(v => v > top - 26);
    const floor = quantile(driving, .06), span = Math.max(4, top - floor);
    return { level, top, floor, load: level.map(v => Math.max(0, Math.min(1.1, (v - floor) / span))), parked: smooth(level.map(v => v < floor - 3 ? 1 : 0), .3) };
  }

  // The whine counts only where it stands out more than chance allows, and moves: lines that stay put are the room or the codec.
  function readWhine(spec) {
    const prom = prominence(spec), { line, strength } = trackLine(prom, spec), n = spec.frames, trust = smooth(strength, .25);
    const order = [...Array(n).keys()]; let seed = 5; for (let i = n - 1; i > 0; i--) { seed = seed * 16807 % 2147483647; const j = seed % (i + 1); [order[i], order[j]] = [order[j], order[i]]; }
    const bar = quantile(smooth(trackLine(prom, spec, { order }).strength, .25), .95), log = line.map(Math.log2), mean = smooth(log, .6), square = smooth(log.map(v => v * v), .6);
    const weight = smooth(trust.map((v, f) => { const moves = Math.sqrt(Math.max(0, square[f] - mean[f] ** 2)); return Math.max(0, Math.min(1, (v - bar) / 1.5)) * Math.max(0, Math.min(1, (moves - .015) / .03)); }), .15);
    // Two more trackers that share no samples with each other: where both find the line, it is the motor and not luck.
    const half = shift => { const some = []; for (let f = shift; f < n; f += 10) some.push(f); const t = trackLine(prom, { ...spec, frames: some.length }, { order: some, reach: 12 }).line; return f => { const k = Math.max(0, Math.min(some.length - 1.001, (f - shift) / 10)), i = k | 0; return t[i] * (1 - k + i) + t[Math.min(some.length - 1, i + 1)] * (k - i); }; };
    const p = half(0), q = half(5), near = (u, v) => Math.abs(Math.log2(u / v)) < .06, agreed = smooth(line.map((v, f) => near(p(f), q(f)) && near(v, p(f)) ? 1 : 0), .3);
    for (let f = 0; f < n; f++) weight[f] *= Math.max(0, Math.min(1, agreed[f] * 2 - .6));
    return { prom, line: smooth(log, .06).map(v => 2 ** v), rawLine: line, strength, trust, bar, agreed, weight };
  }

  function analyse(x, rate) {
    const spec = spectrogram(x, rate);
    return { spec, ...readLoad(spec), ...readWhine(spec) };
  }

  const TAU = 2 * Math.PI, clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
  const random = seed => () => (seed = seed * 16807 % 2147483647) / 2147483647;

  const kinds = {
    // An inline six with a big turbo, as a drift car has it: two trios of cylinders, each with its own pipe, that fire all
    // but evenly, so that one firing of six is what is heard. It is turned up fast and held at the top, where the spark
    // is cut and the revs bounce; a gear is hardly ever changed. The turbine whistles, and throws its air back in beats
    // when the driver lifts. `far` is a wall across the yard. Over asphalt its tires stand 3 dB under it, and it steps
    // back by an eighth while they scream. What was filmed stays under it from 1800 Hz on, 3 dB lower than under a rally car.
    six: { idle: 950, low: 2700, high: 7300, up: .12, down: .24, shifts: true, hold: 2, apart: 12, reach: .78, pause: .09, drop: .74, regear: .9,
      pull: [.12, .95, .72, .5], follow: [.75, .3], lift: [.55, .32], limiter: { over: 1.14, cut: .04, back: 380, push: .1 },
      amps: [1, .9, 1.05, .93, 1.08, .9], bank: [0, 1, 0, 1, 0, 1], bankGain: [1, .78], bankDelay: [0, .0004], late: [0, 3, -2, 2, -3, 1],
      pipe: .0052, ring: .56, sub: [[.5, .05], [1.5, .08]], sharp: 8.5, drive: 3.4, dark: 1200, bright: 7000, hiss: .55, intake: .12, crackle: .25, turbo: 1, lowShelf: 5,
      peaks: [[920, 1.1, -3], [1500, .9, 4], [3100, 1.2, 3]], edge: [2600, 3], whistle: .028, gate: .04, flutter: { long: .32, from: 24, to: 11, loud: 2, hz: 1700 },
      far: [[137, .08], [211, .055], [283, .035]], asphalt: { under: 3, duck: .12 }, original: 10 ** (-17 / 20) * .6 * .7, originalFrom: 1800 },
    // A rally car's three with a big turbo that is kept turning when the driver lifts: fuel burns in the exhaust in
    // volleys of short dry shots, some 40 ms apart. The revs swing wide, the gears change fast and sing, and it is
    // rough and bright more than deep. Set by what was measured of such cars at work.
    rally: { idle: 1500, low: 3300, high: 7100, up: .10, down: .17, shifts: true, hold: .5, apart: 1, reach: .7, pause: .05, drop: .8, regear: .5,
      pull: [0, 1.04, 1.5, .7], follow: [.95, .06], lift: [.5, .36],
      amps: [1, .74, 1.14], bank: [0, 0, 0], bankGain: [1], bankDelay: [0], late: [0, 5, -5],
      pipe: .0043, ring: .55, sub: [[.5, .05], [1.5, .08]], sharp: 7, drive: 4.4, dark: 2200, bright: 10000, hiss: .9, intake: .28, crackle: 0, turbo: .8, whistle: .012, gate: .02, lowShelf: 1,
      mid: [330, 4], edge: [2300, 9], shots: { loud: 1.25, gap: .042 }, gears: { teeth: 19, loud: .17 }, original: 10 ** (-17 / 20) * .6, originalFrom: 1500 },
  };

  // Revs and load at every 10 ms, held to what an engine can do: it turns up fast, falls slower, and never jumps.
  // With a `limiter` the driver may ask for more than the top: the spark is then cut for `cut` seconds, which sends the
  // revs `back`, again and again. What is returned as `cut` is 2 at such a moment, and 1 where the engine is left to
  // itself otherwise.
  function drive({ load, line, weight, parked }, p) {
    const n = load.length, dt = HOP_SECONDS, revs = new Float32Array(n), gas = new Float32Array(n), cut = new Float32Array(n), lifts = [], shifts = [];
    const heard = [...line].filter((_, f) => weight[f] > .3 && load[f] > .3).map(Math.log2), pitched = heard.length > 60, a = pitched ? quantile(heard, .1) : 0, b = pitched ? Math.max(a + .3, quantile(heard, .9)) : 1;
    const press = smooth(load, .08), rnd = random(77); let r = p.idle, v = 0, held = 0, gear = 1, since = 9, pause = 0, wander = 0, armed = false, g = 0, stutter = 0;
    const lim = p.limiter;
    for (let f = 0; f < n; f++) {
      const x = clamp(press[f], 0, 1), rise = f > 5 ? Math.max(0, press[f] - press[f - 5]) : 0;
      let want = clamp(p.pull[0] + p.pull[1] * x ** p.pull[2] + p.pull[3] * rise, 0, lim ? lim.over : 1.06);
      if (pitched) want += (clamp((Math.log2(line[f]) - a) / (b - a)) * p.follow[0] + p.follow[1] - want) * weight[f] * .8 * Math.min(1, x * 2);
      held = x > .55 ? held + dt : x < .3 ? 0 : held; since += dt; if (x < .3) gear += (1 - gear) * dt / .25;
      if (p.shifts && held > p.hold && since > p.apart && r > p.low + p.reach * (p.high - p.low)) { pause = p.pause; since = 0; gear = p.drop; shifts.push(f); }
      gear += (1 - gear) * dt / p.regear;
      wander += (rnd() - .5) * .012 - wander * .06;
      let to = (p.low + (p.high - p.low) * want * (1 + wander)) * gear; to += (p.idle * (1 + wander) - to) * clamp(parked[f] * 1.3);
      if (r > p.high && (lim ? stutter <= 0 : p.shifts)) stutter = lim ? lim.cut * (.8 + .4 * rnd()) : .03;
      if (stutter > 0) stutter -= dt; if (pause > 0) pause -= dt;
      const off = pause > 0 || stutter > 0; if (stutter > 0) to = r - (lim ? lim.back : 500);
      const span = p.high - p.low, speed = clamp((to - r) / (to > r ? p.up : off ? .08 : p.down), -span * (off ? 5 : 2.6), span * 5.5);
      v += (speed - v) * .4; r = Math.max(p.idle * .85, r + v * dt); revs[f] = r;
      const open = pause > 0 ? .3 * x : off ? .12 * x : x * (1 - clamp(parked[f])); g += (open - g) * (open > g ? .45 : .3); gas[f] = g; cut[f] = off ? stutter > 0 && lim ? 2 : 1 : 0;
      if (x > p.lift[0]) armed = true; if (armed && x < p.lift[1]) { armed = false; lifts.push(f); }
    }
    return { revs, gas, cut, lifts, shifts, pitched };
  }

  // Biquads after the Audio EQ Cookbook.
  function biquad(type, rate, hz, q = .707, db = 0) {
    const w = TAU * hz / rate, c = Math.cos(w), al = Math.sin(w) / (2 * q), A = 10 ** (db / 40); let b0, b1, b2, a0, a1, a2;
    if (type === 'high') { b0 = b2 = (1 + c) / 2; b1 = -(1 + c); a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (type === 'low') { b0 = b2 = (1 - c) / 2; b1 = 1 - c; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (type === 'band') { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (type === 'peak') { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A; }
    else { const s = type === 'lowshelf' ? 1 : -1, k = 2 * Math.sqrt(A) * al, d = s * c; b0 = A * (A + 1 - (A - 1) * d + k); b1 = s * 2 * A * (A - 1 - (A + 1) * d); b2 = A * (A + 1 - (A - 1) * d - k); a0 = A + 1 + (A - 1) * d + k; a1 = -s * 2 * (A - 1 + (A + 1) * d); a2 = A + 1 + (A - 1) * d - k; }
    b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0; let z1 = 0, z2 = 0;
    return x => { const y = b0 * x + z1; z1 = b1 * x - a1 * y + z2; z2 = b2 * x - a2 * y; return y; };
  }

  // `peaks` are more of the pipe's own colour, `whistle` and `gate` how loud the turbine whines and its boost hisses,
  // `flutter` the beats of the air it throws back, and `limiter.push` how weak a cylinder fires while its spark is cut.
  function synthesise(control, p, rate, length) {
    const { revs, gas, cut, lifts, shifts } = control, out = new Float32Array(length), noise = random(991), chance = random(4242), hop = rate * HOP_SECONDS, cylinders = p.amps.length;
    const lines = p.bankDelay.map(() => new Float32Array(1024)), pipeLength = Math.round(p.pipe * rate), pipe = new Float32Array(pipeLength); let at = 0, mark = 0, damp = 0;
    const body = [biquad('peak', rate, 78, .9, 4), biquad('peak', rate, 165, 1.1, 1), biquad('peak', rate, 430, 1, 5), biquad('peak', rate, 920, 1.1, 5), biquad('peak', rate, 2300, 1, 4), biquad('lowshelf', rate, 140, .707, p.lowShelf), biquad('high', rate, 32), ...(p.mid ? [biquad('peak', rate, p.mid[0], .8, p.mid[1])] : []), ...(p.peaks ?? []).map(([hz, q, db]) => biquad('peak', rate, hz, q, db))];
    const suck = biquad('band', rate, 620, 1.1), rush = biquad('band', rate, 3200, .6), hush = biquad('high', rate, 5200, .7);
    const edge = p.edge ? biquad('highshelf', rate, p.edge[0], .7, p.edge[1]) : v => v, crack = biquad('band', rate, 2400, .4), slap = biquad('band', rate, 420, .8), shots = [];
    const beats = p.flutter, chuff = beats ? biquad('band', rate, beats.hz, 1.1) : null;
    let volley = 0, nextShot = Infinity, shift = 0, mesh = 0, meshHz = 0, beat = 0;
    const shoot = (amp, hz, long) => shots.push({ age: 0, amp: p.shots.loud * amp, hz, long });
    let open = 0, cycle = 0, next = 0, fired = 0, l1 = 0, l2 = 0, spool = 0, whistle = 0, blow = 0, flutter = 0, lift = 0, lifted = 9, bang = 0; const live = [];
    for (let i = 0; i < length; i++) {
      const h = i / hop, f = Math.min(revs.length - 1, h | 0), g = Math.min(revs.length - 1, f + 1), t = h - f, rpm = revs[f] + (revs[g] - revs[f]) * t, load = gas[f] + (gas[g] - gas[f]) * t, turn = clamp((rpm - p.idle) / (p.high - p.idle));
      if (lift < lifts.length && f >= lifts[lift]) { lift++; lifted = 0; if (p.turbo && spool > .5) { blow = spool; flutter = 0; beat = 0; } if (p.shots) { nextShot = .03 + .03 * chance(); volley = .3 + .35 * chance(); } } lifted += 1 / rate;
      // A volley right after the lift, then stray shots. Each change of gear is a shot too.
      if (p.shots && lifted >= nextShot) {
        const thick = lifted < volley;
        if (load < .5 && turn > .06 && lifted < 1.8) { shoot(thick ? .6 + .6 * chance() : .3 + .5 * chance(), 110 + 90 * chance(), .008 + .008 * chance()); bang = .7; }
        nextShot = lifted > 1.8 ? Infinity : lifted + (thick ? p.shots.gap * (.75 + .5 * chance()) : .12 + .3 * chance());
      }
      if (p.shots && shift < shifts.length && f >= shifts[shift]) { shift++; shoot(.85, 130, .014); bang = 1; }
      cycle += rpm / 120 / rate;                       // one cycle is two turns
      if (cycle >= next) { // a cylinder fires: the exact moment lies between two samples
        const c = fired % cylinders, past = (cycle - next) / (rpm / 120), push = cut[f] ? cut[f] === 2 ? p.limiter.push : .3 : Math.max(.24 + .76 * load, p.shots && lifted < .9 ? .46 : 0), bank = p.bank[c];
        live.push({ age: past, width: clamp(p.sharp / rpm, .0008, .009), amp: p.amps[c] * push * (.94 + .12 * noise()) * p.bankGain[bank], bank, rough: 1 });
        if (p.crackle && lifted > .06 && lifted < 1 && turn > .3 && load < .4 && chance() < p.crackle * .2 * Math.exp(-lifted / .45)) { live.push({ age: -chance() * .004, width: .0016 + .002 * chance(), amp: (1.4 + 2 * chance()) * (.6 + .4 * p.crackle), bank, rough: 3 }); bang = p.crackle; }
        fired++; next = (fired + p.late[fired % cylinders] / (720 / cylinders)) / cylinders; if (fired % cylinders === 0 && cycle > 64) { cycle -= 64; fired -= 64 * cylinders; next -= 64; }
      }
      bang *= 1 - 1 / (rate * .018); const white = 2 * noise() - 1, lane = [0, 0]; let pressure = 0;
      for (let k = live.length - 1; k >= 0; k--) { const e = live[k]; e.age += 1 / rate; if (e.age < 0) continue; const u = e.age / e.width; if (u >= 1) { live[k] = live[live.length - 1]; live.pop(); continue; }
        const s = u < .14 ? .5 - .5 * Math.cos(Math.PI * u / .14) : (1 - (u - .14) / .86) ** 3, q = e.amp * s; lane[e.bank] += q * (1 + white * p.hiss * e.rough * (.35 + .65 * load)); pressure += q; }
      let x = 0; for (let b = 0; b < lines.length; b++) { lines[b][at] = lane[b]; x += lines[b][(at - Math.round(p.bankDelay[b] * rate)) & 1023]; } at = (at + 1) & 1023;
      // The pipe's open end sends each pulse back upside down, and duller.
      damp += .35 * (pipe[mark] - damp); const y = x - p.ring * damp; pipe[mark] = y; if (++mark === pipeLength) mark = 0;
      let sub = 0; for (const [order, much] of p.sub) sub += much * Math.sin(TAU * cycle * 2 * order); const force = (.3 + .7 * load) * (cut[f] ? .6 : 1);
      let v = y * .8 + sub * force * (.5 + .5 * turn) + suck(white) * p.intake * load * (.6 + pressure);
      for (let k = 0; k < body.length; k++) v = body[k](v);
      v = Math.tanh(v * p.drive * (.55 + .45 * load) * .55 + .12) - .119;     // a little lopsided, so that even harmonics appear
      if (i % 16 === 0) open = 1 - Math.exp(-TAU * (p.dark + (p.bright - p.dark) * clamp(.75 * load + .3 * turn * load + bang * .8)) / rate);
      v = edge(v); l1 += open * (v - l1); l2 += open * (l1 - l2); let made = (l2 * .75 + l1 * .25) * (.25 + .59 * load + .16 * turn + .5 * bang);
      if (p.turbo) { spool += (load * turn - spool) / (rate * (load * turn > spool ? .45 : .7)); whistle = (whistle + (3800 + 5200 * spool) / rate) % 1; made += Math.sin(TAU * whistle) * p.whistle * spool * spool + hush(white) * p.gate * spool * load;
        if (blow > .01) { flutter += 1 / rate;
          if (beats) { // air thrown back through the compressor in beats that slow down: each begins at once and dies away
            blow *= 1 - 1 / (rate * beats.long); beat += (beats.to + (beats.from - beats.to) * Math.exp(-flutter / .22)) / rate; const part = beat % 1;
            made += (chuff(white) * 1.6 + rush(white) * .5) * blow * beats.loud * p.turbo * Math.min(1, part * 40) * Math.exp(-part * 4.5) * Math.min(1, flutter * 120);
          } else { blow *= 1 - 1 / (rate * .13); made += rush(white) * blow * .42 * p.turbo * (.6 + .4 * Math.sin(TAU * (27 - 14 * Math.min(1, flutter)) * flutter)) * Math.min(1, flutter * 120); } } }
      if (p.shots) {
        let boom = 0;
        for (let k = shots.length - 1; k >= 0; k--) {
          const e = shots[k]; e.age += 1 / rate; if (e.age > .25) { shots.splice(k, 1); continue; }
          boom += e.amp * Math.min(1, e.age / .0004) * (white * (1.5 * Math.exp(-e.age / .0035) + .35 * Math.exp(-e.age / (e.long * 1.4)))
            + 1.1 * Math.sin(TAU * e.hz * e.age * (1 + .8 * Math.exp(-e.age / .012))) * Math.exp(-e.age / e.long));
        }
        made += Math.tanh((boom * .55 + crack(boom) * .9 + slap(boom) * .9) * 1.3) * .72;
      }
      // Straight-cut gears sing with the wheels they turn, under power and off it alike, and are still when the car is.
      if (p.gears) {
        meshHz += (rpm / 60 * p.gears.teeth - meshHz) / (rate * .035); mesh = (mesh + meshHz / rate) % 1;
        made += p.gears.loud * Math.min(1, turn * 3) * (.25 + .75 * turn) * (.45 + .55 * Math.abs(load - .25))
          * (Math.sin(TAU * mesh) + .45 * Math.sin(TAU * 2 * mesh + .6) + .18 * Math.sin(TAU * 3 * mesh));
      }
      out[i] = made;
    }
    return out;
  }


  // The near ground and walls, as one ear hears them (`side` is 1 for the right): a few early echoes, different for each.
  // `far` are echoes from further off, duller than the near ones and a little later for the right ear: milliseconds
  // and how much comes back, for each.
  function echoes(x, rate, side, far = []) {
    const taps = list => list.map(([ms, g]) => [Math.round(ms * rate / 1000), g]), out = new Float32Array(x.length);
    const d = taps(side ? [[9.7, .2], [23.9, .15], [37.1, .12], [81.9, .06]] : [[7.3, .2], [19.1, .16], [41.7, .11], [73.3, .07]]), e2 = taps(side ? far.map(([ms, g]) => [ms * 1.07 + 3, g]) : far); let lp = 0, lp2 = 0;
    for (let i = 0; i < x.length; i++) { let e = 0; for (const [k, g] of d) if (i >= k) e += g * x[i - k]; lp += .3 * (e - lp); let v = x[i] + lp;
      if (e2.length) { let w = 0; for (const [k, g] of e2) if (i >= k) w += g * x[i - k]; lp2 += .11 * (w - lp2); v += lp2; } out[i] = v; }
    return out;
  }
  const place = (x, rate, far) => [echoes(x, rate, 0, far), echoes(x, rate, 1, far)];

  // BS.1770 loudness, 48 kHz.
  function loudness(channels, rate = 48000) {
    const size = Math.round(rate * .1), power = new Float64Array(Math.floor(channels[0].length / size));
    for (const x of channels) { const shelf = biquad('highshelf', rate, 1681.97, .7072, 4), high = biquad('high', rate, 38.135, .5003); for (let b = 0; b < power.length; b++) { let s = 0; for (let i = b * size; i < (b + 1) * size; i++) { const y = high(shelf(x[i])); s += y * y; } power[b] += s / size; } }
    const blocks = []; for (let b = 0; b + 4 <= power.length; b++) blocks.push((power[b] + power[b + 1] + power[b + 2] + power[b + 3]) / 4);
    const mean = l => l.reduce((a, b) => a + b, 0) / (l.length || 1), lufs = v => -.691 + 10 * Math.log10(v + 1e-12), loud = blocks.filter(v => lufs(v) > -70); return lufs(mean(loud.filter(v => lufs(v) > lufs(mean(loud)) - 10)));
  }

  // Raise to the wanted loudness; a limiter that looks 3 ms ahead rounds off what would pass the ceiling.
  function master(channels, rate, wanted = -14, ceiling = 10 ** (-2.2 / 20)) {
    const n = channels[0].length, look = Math.round(rate * .003), wet = channels.map(() => new Float32Array(n)); let gain = Math.min(8, 10 ** ((wanted - loudness(channels, rate)) / 20));
    for (let pass = 0; pass < 3; pass++) {
      const need = new Float32Array(n), queue = new Int32Array(n); let head = 0, tail = 0, g = 1, box = look + 1; const ring = new Float32Array(look + 1).fill(1); let sum = box;
      for (let i = 0; i < n; i++) { let top = 0; for (const x of channels) top = Math.max(top, Math.abs(x[i])); need[i] = Math.min(1, ceiling / (top * gain + 1e-9)); }
      for (let i = 0; i < n + look; i++) {
        if (i < n) { while (tail > head && need[queue[tail - 1]] >= need[i]) tail--; queue[tail++] = i; } while (head < tail && queue[head] < i - look) head++;
        const low = head < tail ? need[queue[head]] : 1; g = low < g ? low : g + (low - g) / (rate * .06); const k = i % box; sum += g - ring[k]; ring[k] = g; const j = i - look; if (j >= 0) { const m = Math.min(1, sum / box); channels.forEach((x, c) => { wet[c][j] = x[j] * gain * m; }); }
      }
      gain = Math.min(8, gain * 10 ** ((wanted - loudness(wet, rate)) / 20));
    }
    return wet;
  }

  // The filmed sound without its rumble and hiss, brought near and quiet where the motor rests. Its level is set against the engine's.
  function mix(engine, original, load, p, rate) {
    const n = engine[0].length, high = biquad('high', rate, p.originalFrom), high2 = biquad('high', rate, p.originalFrom), top = biquad('low', rate, 10500), detail = new Float32Array(n), hop = rate * HOP_SECONDS; let e = 0, d = 0;
    for (let i = 0; i < n; i++) { const k = i / hop, f = Math.min(load.length - 1, k | 0), l = load[f] + ((load[Math.min(load.length - 1, f + 1)]) - load[f]) * (k - f); detail[i] = top(high2(high(original[i]))) * (.3 + .7 * Math.min(1, l)); e += engine[0][i] ** 2; d += detail[i] ** 2; }
    const g = Math.sqrt(e / (d + 1e-12)) * p.original, level = Math.sqrt(d / n) * 5 + 1e-9, soft = v => Math.tanh(v / level) * level; // taps on the microphone are held down
    const edge = i => Math.min(1, i / (rate * .02), (n - 1 - i) / (rate * .25)); // no click where the clip begins and ends
    return engine.map(x => x.map((v, i) => (v + g * soft(detail[i])) * edge(i)));
  }

  // Both ears of the finished sound, as long as what was filmed.
  function make(filmed, rate, kind) {
    const p = kinds[kind], heard = analyse(filmed, rate);
    return master(mix(place(synthesise(drive(heard, p), p, rate, filmed.length), rate, p.far), filmed, heard.load, p, rate), rate);
  }
  // A file that every browser plays: 16 bits a sample.
  function wav(ears, rate) {
    const count = ears[0].length, bytes = new DataView(new ArrayBuffer(44 + count * 4));
    const word = (at, text) => { for (let i = 0; i < text.length; i++) bytes.setUint8(at + i, text.charCodeAt(i)); };
    word(0, 'RIFF'); bytes.setUint32(4, 36 + count * 4, true); word(8, 'WAVEfmt ');
    bytes.setUint32(16, 16, true); bytes.setUint16(20, 1, true); bytes.setUint16(22, 2, true);
    bytes.setUint32(24, rate, true); bytes.setUint32(28, rate * 4, true); bytes.setUint16(32, 4, true); bytes.setUint16(34, 16, true);
    word(36, 'data'); bytes.setUint32(40, count * 4, true);
    const samples = new Int16Array(bytes.buffer, 44);
    for (let i = 0; i < count; i++) for (let ear = 0; ear < 2; ear++) samples[i * 2 + ear] = Math.max(-1, Math.min(1, ears[ear][i])) * 32767;
    return bytes.buffer;
  }
  return { kinds, analyse, drive, synthesise, place, echoes, mix, master, loudness, biquad, make, wav };
}

// The engines to choose from, by the names an edit keeps. Any other name is no engine at all.
const engineSounds = ['six', 'rally'];
const engineRate = 48000;
const tireGrounds = ['asphalt', 'gravel'];

// Makes the sound away from the page, which keeps moving meanwhile. `cancel` stops the work.
// `tires` are the ground they slide on and how, or null for none.
function workEngineSound(filmed, kind, tires) {
  let worker, url;
  const done = new Promise((resolve, reject) => {
    url = URL.createObjectURL(new Blob([`const works = (${engineSoundWorks})(), sliding = (${tireSoundWorks})(works);
      onmessage = ({ data: { filmed, rate, kind, tires } }) => { const file = works.wav(tires ? sliding.make(filmed, rate, kind, tires) : works.make(filmed, rate, kind), rate); postMessage(file, [file]); };`], { type: 'text/javascript' }));
    worker = new Worker(url);
    worker.onmessage = ({ data }) => resolve(data);
    worker.onerror = event => { event.preventDefault?.(); reject(new Error(event.message || 'The engine sound stopped')); };
    worker.postMessage({ filmed, rate: engineRate, kind, tires }, [filmed.buffer]);
  });
  const end = () => { worker?.terminate(); URL.revokeObjectURL(url); };
  done.then(end, end);
  return done;
}

// What was filmed, as one row of samples from the start of the file on, `seconds` long.
async function readFilmedSound(source, seconds) {
  // The sound alone is a small file, where the video may be a very large one.
  const alone = await DriftAudio.copyOriginalAudio(source, seconds, 0);
  if (!alone) return null;
  const heard = await new OfflineAudioContext(1, 1, engineRate).decodeAudioData(await alone.arrayBuffer());
  const samples = new Float32Array(Math.max(1, Math.round(seconds * engineRate)));
  for (let channel = 0; channel < heard.numberOfChannels; channel++) {
    const from = heard.getChannelData(channel), count = Math.min(samples.length, from.length);
    for (let i = 0; i < count; i++) samples[i] += from[i] / heard.numberOfChannels;
  }
  return samples;
}

// The clock of the garage with an engine, tires that slide, or both over its sound. `clock` plays the drive's own sound
// until theirs is made, and takes it up again when they are turned off: both are the same length, so only what is heard changes.
// `tell` is given the word on how it is going, or null.
function createEngineVoice({ clock, tell, read = readFilmedSound, work = workEngineSound }) {
  let kind = 'off', ground = 'off', drive = null, made = null, making = null, playing = null;
  function sound(url) {
    if (playing === url) return;
    playing = url;
    const at = clock.currentTime, resume = !clock.paused, rate = clock.playbackRate;
    clock.src = url;
    clock.currentTime = at;
    clock.playbackRate = rate;
    clock.addEventListener('loadedmetadata', () => {
      if (playing !== url) return;
      if (Math.abs(clock.currentTime - at) > .05) clock.currentTime = at;
      clock.playbackRate = rate;
    }, { once: true });
    if (resume) clock.play().catch(() => {});
  }
  const asks = () => kind === 'off' && ground === 'off' ? 'off' : `${kind} ${ground}`;
  const seconds = () => clock.duration > 0 && Number.isFinite(clock.duration) ? Promise.resolve(clock.duration) :
    new Promise(resolve => clock.addEventListener('loadedmetadata', () => resolve(clock.duration), { once: true }));
  function forget() {
    if (made) URL.revokeObjectURL(made.url);
    made = making = null;
  }
  // `turn` has the drive come to the ground from another one and go back: { before, come }, where `come` tells for a length
  // in seconds how far it is there.
  async function make(asked, wanted, turn = null) {
    const still = () => drive === asked && asks() === wanted, engine = kind, under = ground, length = await seconds();
    const filmed = asked.source ? await read(asked.source, length) : null;
    const slide = still() && under !== 'off' ? await asked.slide?.(length) : null;
    // An engine is made from what was filmed. Tires need only the drive, and sound over silence as well.
    const silent = !filmed && engine !== 'off';
    if (!still() || !filmed && !slide || engine === 'off' && !slide) return null;
    const file = await work(filmed ?? new Float32Array(Math.max(1, Math.round(length * engineRate))), silent ? 'off' : engine, slide ? { ground: under, slide, ...(turn ? { before: turn.before, come: turn.come(length) } : null) } : null);
    if (!still()) return null;
    const blob = new Blob([file], { type: 'audio/wav' });
    // One with a turn is for a movie. The garage is heard as it was.
    return turn ? { wanted, silent, blob } : made = { wanted, silent, blob, url: URL.createObjectURL(blob) };
  }
  // Resolves to the sound made for the drive that is shown, or to null where there is none.
  async function ready() {
    const wanted = asks();
    if (wanted === 'off' || !drive) return null;
    if (made?.wanted === wanted) return made;
    if (making?.wanted !== wanted) {
      if (made) sound(drive.url);
      forget();
      making = { wanted, done: make(drive, wanted) };
    }
    return making.done;
  }
  async function wear() {
    const asked = drive, wanted = asks();
    const still = () => drive === asked && asks() === wanted;
    if (!asked) return tell(null);
    if (wanted === 'off') {
      sound(asked.url);
      return tell(null);
    }
    if (made?.wanted !== wanted) tell('replayEngineMaking');
    try {
      const heard = await ready();
      if (!still()) return;
      sound(heard ? heard.url : asked.url);
      tell(heard && !heard.silent ? null : 'replayEngineNone');
    } catch (error) {
      if (!still()) return;
      making = null;
      console.warn('The engine sound could not be made:', error);
      tell('replayEngineFailed');
    }
  }
  return {
    get kind() { return kind; },
    get ground() { return ground; },
    // Whether anything is asked for over the filmed sound.
    get on() { return asks() !== 'off'; },
    // What the garage is heard with now, for whatever plays the drive outside of the clock.
    get url() { return made && made.wanted === asks() ? made.url : null; },
    ready,
    // The sound of a movie that is on the ground of the garage for a part of the drive alone.
    turning: turn => drive && asks() !== 'off' ? make(drive, asks(), turn) : Promise.resolve(null),
    choose(name) {
      const next = engineSounds.includes(name) ? name : 'off';
      if (next === kind) return;
      kind = next;
      return wear();
    },
    // The ground the tires are heard on, by its name. Any other name leaves them silent.
    chooseTires(name) {
      const next = tireGrounds.includes(name) ? name : 'off';
      if (next === ground) return;
      ground = next;
      return wear();
    },
    // A drive with `url` as its own sound on the clock already, read from `source`. None is null. `slide` tells, for a
    // length in seconds, how the car slides through it.
    show(source, url, slide) {
      forget();
      drive = url ? { source, url, slide } : null;
      playing = url;
      return wear();
    },
  };
}
