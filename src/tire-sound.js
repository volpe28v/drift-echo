// The sound of tires that slide over the ground, made from how far and how fast a car slides. No recording is used.
// `works` are the ones of the engine, whose filters, yard and loudness are shared. Both are handed to a worker as text,
// so nothing from outside is used in here.
function tireSoundWorks(works) {
  const { biquad, place, echoes, mix, master, loudness } = works;
  const HOP_SECONDS = .01, TAU = 2 * Math.PI;
  // How loud each is at its own strength, to be set against the engine: a drive that hardly slides stays quiet.
  const grounds = { asphalt: { loud: -14.5, sound: scream }, gravel: { loud: 1, sound: dig } };
  const clamp = (v, low = 0, high = 1) => Math.max(low, Math.min(high, v));
  const ease = v => { v = clamp(v); return v * v * (3 - 2 * v); };
  const random = seed => () => ((seed = Math.imul(seed ^ seed >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0, seed ^= seed >>> 13) >>> 0) / 4294967296;
  // Drifts about 0, turning `hz` times a second.
  function wander(rnd, hz, rate) {
    let a = 0, b = rnd() * 2 - 1, at = 0;
    return () => {
      at += hz / rate;
      if (at >= 1) { at -= 1; a = b; b = rnd() * 2 - 1; }
      return (a + (b - a) * at * at * (3 - 2 * at)) * 1.6;
    };
  }

  // `slide` holds degrees and km/h by turns, every 10 ms. `pull` is how much the tires slide, `pace` how fast the car goes,
  // and `hard` how fast the rubber is dragged sideways. They bite at once and let go a little slower. `fall` is how fast
  // the slide is let go, from 0 to 1, as the rubber grips again.
  function follow(slide) {
    const frames = slide.length / 2, pull = new Float32Array(frames), pace = new Float32Array(frames), hard = new Float32Array(frames), fall = new Float32Array(frames);
    let p = 0, v = 0, h = 0, d = 0;
    for (let f = 0; f < frames; f++) {
      const slip = Math.min(90, slide[f * 2]), kmh = slide[f * 2 + 1], drag = kmh * Math.sin(slip * Math.PI / 180) / 58;
      const want = ease((drag - .16) / .62) * ease((slip - 7) / 14), before = p;
      p += (want - p) * (want > p ? .16 : .085);
      v += (Math.min(1.3, kmh / 75) - v) * .12;
      h += (Math.min(1.25, drag) - h) * .1;
      d += (clamp((before - p) * 28) - d) * .2;
      pull[f] = p; pace[f] = v; hard[f] = h; fall[f] = d;
    }
    return { pull, pace, hard, fall };
  }
  const reader = rate => (row, i) => {
    const x = Math.max(0, i) / (rate * HOP_SECONDS), f = Math.min(row.length - 1, x | 0);
    return row[f] + (row[Math.min(row.length - 1, f + 1)] - row[f]) * Math.min(1, x - f);
  };

  // Rubber on asphalt. Each of four tires grips and slips several hundred times a second at a pitch of its own, which the
  // rough ground tears at; the two nearest are close enough to beat. The pitch goes with how hard the rubber is dragged,
  // and up for a moment as it grips again. What is rubbed off sounds with every grip, and more than the scream where a
  // slide begins and ends, which leaves it hoarse there. The road lies under it all, low enough not to rustle.
  function scream({ pull, pace, hard, fall }, rate, count) {
    const ears = [new Float32Array(count), new Float32Array(count)], at = reader(rate), rnd = random(4711), torn = .7, hop = rate * HOP_SECONDS, last = pull.length - 1;
    [[690, .72, 1, 0], [716, .3, .9, .009], [840, .4, .7, .02], [1040, .55, .45, .045]].forEach(([note, pan, power, late], tire) => {
      const slow = wander(rnd, 2.3 + tire * .7, rate), quick = wander(rnd, 17 + tire * 5, rate), swell = wander(rnd, 6 + tire * 2.1, rate);
      const burr = wander(rnd, 55 + tire * 9, rate), tear = wander(rnd, 9 + tire * 3, rate), grit = wander(rnd, 85 + tire * 21, rate);
      const body = [biquad('peak', rate, note * 1.02, 2.2, 7), biquad('peak', rate, 1720 + tire * 160, 1.6, 6), biquad('peak', rate, 2900, 1.2, 3), biquad('high', rate, 420), biquad('low', rate, 6200, .6)];
      const rubbed = biquad('band', rate, note * 1.5, .8), soft = biquad('low', rate, 2800);
      const delay = Math.round(late * rate), left = Math.sqrt(1 - pan) * .34, right = Math.sqrt(pan) * .34;
      let phase = rnd(), uneven = 1, strength = 1, even = 1, odd = 1, wild = 0;
      for (let i = 0; i < count; i++) {
        // Where in the rows this moment lies, once for all four of them: the same as `at` finds.
        const x = Math.max(0, i - delay) / hop, f = Math.min(last, x | 0), g = Math.min(last, f + 1), t = Math.min(1, x - f), force = pull[f] + (pull[g] - pull[f]) * t;
        if (force < .002) { for (const filter of body) filter(0); continue; }
        phase += note * (.80 + .32 * (hard[f] + (hard[g] - hard[f]) * t) + .10 * (pace[f] + (pace[g] - pace[f]) * t)) * (1 + .2 * (fall[f] + (fall[g] - fall[f]) * t)) * (1 + .045 * slow() + .018 * quick() + torn * .022 * grit()) * uneven / rate;
        if (phase >= 1) {
          phase -= 1; odd = -odd; wild = torn * clamp(.35 + .6 * tear());
          uneven = (1 + (rnd() - .5) * .012) * (1 + (rnd() - .5) * .11 * wild);
          strength = (.92 + rnd() * .10) * (1 + odd * .28 * wild + (rnd() - .5) * .5 * wild);
        }
        even += (strength - even) * .01;
        // The rubber is dragged along and snaps back.
        const snap = phase < .72 ? phase / .72 * 2 - 1 : 1 - (phase - .72) / .28 * 2;
        const rub = soft(rubbed(rnd() * 2 - 1)) * (.35 + .65 * phase) * (.6 + .8 * wild);
        let y = (snap * .55 + Math.sin(TAU * phase) * .45) * even * Math.max(.12, .72 + .34 * swell() + .03 * burr()) * force ** 1.7 * power + rub * force ** .75 * power;
        for (const filter of body) y = filter(y);
        ears[0][i] += y * left; ears[1][i] += y * right;
      }
    });
    for (const ear of ears) {
      const road = [biquad('band', rate, 620, .6), biquad('low', rate, 1900), biquad('high', rate, 260)], stone = wander(rnd, 62, rate), patch = wander(rnd, 11, rate);
      for (let i = 0; i < count; i++) {
        let y = rnd() * 2 - 1;
        for (const filter of road) y = filter(y);
        ear[i] += y * at(pull, i) * (.5 + .5 * Math.min(1, at(hard, i))) * Math.max(.3, .85 + .28 * stone() + .25 * patch()) * .675;
      }
    }
    return ears;
  }

  // Loose earth, where nothing screams: stones are dug up and thrown, a few of them on the straights too.
  function dig({ pull, pace }, rate, count) {
    const at = reader(rate), rnd = random(4711);
    return [0, 1].map(() => {
      const ear = new Float32Array(count), deep = biquad('low', rate, 210), floor = biquad('high', rate, 55), swell = wander(rnd, 5, rate);
      const small = biquad('band', rate, 900, 1.4), smaller = biquad('band', rate, 2100, 1.6), dust = biquad('band', rate, 4300, 1.2);
      let hit = 0, left = 0, spray = 0;
      for (let i = 0; i < count; i++) {
        const slides = at(pull, i), rolls = at(pace, i), much = rolls * .38 + slides * .85, white = rnd() * 2 - 1;
        if (rnd() < much * 900 / rate) { hit = (.25 + rnd() ** 3 * 1.6) * (rnd() < .5 ? -1 : 1); left = 24 + rnd() * 60 | 0; }
        const grain = left-- > 0 ? hit * (rnd() * .8 + .2) : 0;
        spray += (much - spray) * .0006;
        ear[i] = floor(deep(white)) * (rolls * .55 + slides * .75) + (small(grain * 1.5 + white * .20 * much) * 1.5 + smaller(grain * 1.3 + white * .24 * much) +
          dust(grain + white * .20 * much) * .7) * Math.max(.25, .85 + .4 * swell()) * (.5 + spray) * 1.5;
      }
      return ear;
    });
  }

  // Both ears of the finished sound, as long as what was filmed: the tires over the engine of `kind`, or over the filmed
  // sound alone where `kind` is no engine. A drive that only goes to its ground for a while has another one `before` it:
  // `come` tells every 10 ms how far it has come to its own. An engine may have its own way with a ground: how far the tires stand `under`
  // it in dB, and by what share it steps back while they slide (`duck`). They are then heard in the same yard as it.
  function make(filmed, rate, kind, { ground, slide, before, come }) {
    const p = works.kinds[kind], how = follow(slide), at = reader(rate);
    const on = ground => {
      const { loud, sound } = grounds[ground], sits = p?.[ground];
      const own = sound(how, rate, filmed.length), tires = own.map((ear, side) => echoes(ear, rate, side, sits ? p.far : undefined));
      return (ears, level) => { const gain = 10 ** ((level - (sits?.under ?? 4) - loud) / 20), duck = sits?.duck;
        return ears.map((ear, side) => ear.map((v, i) => (duck ? v * (1 - duck * Math.min(1, at(how.pull, i))) : v) + tires[side][i] * gain)); };
    };
    const own = on(ground), other = before && on(before);
    const over = (ears, level) => {
      const heard = own(ears, level), first = other?.(ears, level);
      return first ? heard.map((ear, side) => ear.map((v, i) => first[side][i] + (v - first[side][i]) * at(come, i))) : heard;
    };
    if (p) {
      const heard = works.analyse(filmed, rate), engine = place(works.synthesise(works.drive(heard, p), p, rate, filmed.length), rate, p.far);
      return master(mix(over(engine, loudness(engine, rate)), filmed, heard.load, p, rate), rate);
    }
    // The filmed sound stands a little under the tires. Silence is left as silent as it is.
    const level = loudness([filmed, filmed], rate), gain = level > -65 ? 10 ** ((-27 - level) / 20) : 0;
    return master(over([0, 1].map(() => filmed.map(v => v * gain)), -20), rate);
  }
  return { grounds: Object.keys(grounds), make };
}

// The same of a car that a moving camera followed. `drive` has its place on the floor for each picture, `rate` of them a
// second, or nothing where it was lost. `length` is that of the car on this floor.
function readMovingSlide(drive, rate, length, lengthMm, seconds, start) {
  const slide = new Float32Array(2 * Math.max(1, Math.ceil(seconds * 100)));
  for (let f = 0; f * 2 < slide.length; f++) {
    const at = (f / 100 - start) * rate, i = Math.floor(at + 1e-6), from = drive[i], to = drive[i + 1] ?? from;
    if (!from) continue;
    const part = Math.max(0, at - i), between = (a, b) => a + (b - a) * part;
    slide[f * 2] = between(from.slip, to.slip);
    slide[f * 2 + 1] = replayScaleKmh(between(from.speed, to.speed) / length, lengthMm);
  }
  return slide;
}

// How far and how fast the car of a course slides, every 10 ms of its video: degrees and km/h by turns, as the dials
// show them. `start` is when in the video the course begins.
function readTireSlide(course, seconds, start) {
  const slide = new Float32Array(2 * Math.max(1, Math.ceil(seconds * 100)));
  for (let f = 0; f * 2 < slide.length; f++) {
    const time = f / 100 - start;
    if (time < 0 || time > course.duration) continue;
    const { slip, kmh } = replayDialAt(course, time, course.carScale || 1);
    slide[f * 2] = slip;
    slide[f * 2 + 1] = kmh;
  }
  return slide;
}

// How far a movie is in its chosen place, every 10 ms of its video, as its picture shows it.
function readPlaceShare(course, seconds, start) {
  return Float32Array.from({ length: Math.max(1, Math.ceil(seconds * 100)) }, (_, f) => replayPlaceAt(course, f / 100 - start));
}
