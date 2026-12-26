// The drive in numbers, as the laptop in the garage shows it: the angle the car is held at, its speed and its line,
// each against the time of the drive, beside the footage and the view from the seat.

// From this angle on the car counts as drifting, in degrees.
const analysisDriftFrom = 10;

// The drive sampled at even steps. The angle is in degrees between where the car points and where it goes: positive
// with the nose to the right of its way. Speed is in km/h at the scale the meter uses. Both are null where the car
// was not followed.
const analysisPeakHeld = .4;

// How many degrees the angle must rise again out of a valley for the valley to part two drifts.
const analysisHoldRise = 8;
function analyzeDrive(course, step = 1 / 30) {
  const count = Math.max(2, Math.round(course.duration / step) + 1), scale = course.carScale || 1;
  const times = [], x = [], z = [], heading = [], travel = [], angle = [], speed = [];
  const turned = (to, from) => ((to - from + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  const raw = [];
  for (let i = 0; i < count; i++) {
    const t = Math.min(course.duration, i * step), pose = replayPoseAt(course, t);
    const before = replayPoseAt(course, t - .1), after = replayPoseAt(course, t + .1);
    const lost = pose.gap || before.gap || after.gap;
    const pace = lost ? null : Math.hypot(after.x - before.x, after.z - before.z) / .2;
    const way = Number.isFinite(pose.travel) ? pose.travel : Math.atan2(after.z - before.z, after.x - before.x);
    times.push(t);
    x.push(pose.gap ? null : pose.x);
    z.push(pose.gap ? null : pose.z);
    heading.push(pose.heading);
    // Where it goes, once it moves fast enough for that to be told.
    travel.push(lost || pace < .1 ? null : way);
    speed.push(lost ? null : replayScaleKmh(pace / scale, course.lengthMm));
    // Standing still, a car has no way that it goes, and so no angle to it.
    raw.push(lost ? null : pace < .1 ? 0 : turned(pose.heading, way) * 180 / Math.PI);
  }
  // A quarter of a second together, so that the number can be read and one bad frame does not make a peak.
  const reach = Math.max(1, Math.round(.12 / step));
  for (let i = 0; i < count; i++) {
    let total = 0, found = 0;
    for (let k = Math.max(0, i - reach); k <= Math.min(count - 1, i + reach); k++) {
      if (raw[k] === null) continue;
      total += raw[k];
      found++;
    }
    angle.push(raw[i] === null || !found ? null : total / found);
  }

  // What stands out of the drive, told again at every sample for the drive up to there: the numbers can then be
  // shown growing as the drive runs. The last telling is that of the whole drive.
  // The largest angle is one that the car kept: the least of every stretch of analysisPeakHeld seconds on one side,
  // and the most of those. An angle that only flashes by, as a bad reading does, is not one that was driven.
  const held = Math.max(1, Math.round(analysisPeakHeld / step));
  let topAt = 0;
  let peak = 0, peakAt = 0, most = 0, kept = 0, keptSide = 0, sum = 0, drifting = 0, followed = 0, top = 0, side = 0, lastAt = null;
  const switches = [], sofar = [];
  // The longest hold is one drift: to one side, and without the angle falling away in it. Where the angle falls to
  // half of what it had risen to and then rises again, the car was caught and thrown in anew, and that valley parts
  // two drifts. `run` is the drift being driven and `done` the longest that ended.
  let run = null, done = null;
  const longer = (a, b) => !a ? b : !b ? a : b.to - b.from > a.to - a.from ? b : a;
  const part = (side, from, to) => {
    const drift = { side, from: times[from], to: times[to], at: from, sum: 0, count: 0, crest: 0, low: 0, lowAt: to };
    for (let k = from; k <= to; k++) {
      const size = Math.abs(angle[k]);
      drift.sum += size;
      drift.count++;
      if (size > drift.crest) [drift.crest, drift.low, drift.lowAt] = [size, size, k];
      else if (size < drift.low) [drift.low, drift.lowAt] = [size, k];
    }
    return drift;
  };
  const tell = () => {
    const hold = longer(done, run);
    return {
      peak, peakAt, most, top, topAt, mean: drifting ? sum / drifting : 0, share: followed ? drifting / followed : 0,
      hold: hold && { from: hold.from, seconds: hold.to - hold.from, mean: hold.sum / hold.count, side: hold.side },
      switches: switches.length,
    };
  };
  for (let i = 0; i < count; i++) {
    const a = angle[i], size = Math.abs(a ?? 0);
    if (a !== null) {
      followed++;
      if (speed[i] > top) [top, topAt] = [speed[i], times[i]];
      if (size > most) most = size;
      // Taken from the readings as they are: evened out, a flash is spread wide enough to pass for an angle kept.
      const now = Math.sign(raw[i]);
      kept = now && now === keptSide ? kept + 1 : now ? 1 : 0;
      keptSide = now;
      if (kept >= held) {
        let least = Infinity;
        for (let k = i - held + 1; k <= i; k++) least = Math.min(least, Math.abs(raw[k]));
        if (least > peak) [peak, peakAt] = [least, times[i - (held >> 1)]];
      }
    } else {
      kept = 0;
      keptSide = 0;
    }
    if (a === null || size < analysisDriftFrom) {
      done = longer(done, run);
      run = null;
    } else {
      drifting++;
      sum += size;
      const now = Math.sign(a);
      // From one side to the other: when it went through, and how long that took from drift to drift.
      if (side && now !== side) switches.push({ t: (lastAt + times[i]) / 2, took: times[i] - lastAt, to: now });
      if (run && run.side !== now) {
        done = longer(done, run);
        run = null;
      }
      run = part(now, run ? run.at : i, i);
      if (run.low <= run.crest * .5 && size >= run.low + analysisHoldRise) {
        done = longer(done, part(now, run.at, run.lowAt));
        run = part(now, run.lowAt, i);
      }
      side = now;
      lastAt = times[i];
    }
    sofar.push(tell());
  }
  const known = values => values.filter(value => value !== null);
  const xs = known(x), zs = known(z);
  return {
    duration: course.duration, step, times, x, z, heading, travel, angle, speed, switches, sofar,
    bounds: xs.length ? { left: Math.min(...xs), right: Math.max(...xs), far: Math.min(...zs), close: Math.max(...zs) } : null,
    stats: tell(),
  };
}

// The moments of a drive that are worth a look of their own: the best of each kind and no more, since a thing shown
// every time is soon not looked at. `holds`: the longest drift that was kept up to one side, as the analysis tells
// it, if it lasted a second and a half. `flicks`: where it was thrown from a slide to
// one side into a slide to the other, 25 degrees or more each, within seven tenths of a second each way: the one
// with the most angle on both sides. Either list is empty in a drive that has none.
function findDriveMoments(course) {
  const { times, angle, switches, stats } = analyzeDrive(course), holds = [], flicks = [];
  // The hold is the one the analysis names as the longest, so that both show the same stretch.
  if (stats.hold?.seconds >= 1.5) holds.push({ from: stats.hold.from, to: stats.hold.from + stats.hold.seconds, side: stats.hold.side });
  const most = (from, to) => times.reduce((size, t, i) => t >= from && t <= to && angle[i] !== null ? Math.max(size, Math.abs(angle[i])) : size, 0);
  for (const { t } of switches) {
    const size = Math.min(most(t - .7, t), most(t, t + .7));
    if (size >= 25 && !(flicks[0]?.size >= size)) flicks[0] = { t, size };
  }
  return { holds, flicks };
}

// How far into one of its moments a drive is, from 0 outside them to 1 within: the hold from its start to its end,
// the flick from a little before the car swings over until it has settled. It rises and falls over a third of a
// second, as the black bars of a film do that close in on the picture for it.
function replayMomentAt(moments, time) {
  let into = 0;
  for (const [from, to] of [...moments.holds.map(({ from, to }) => [from, Math.min(to, from + 6)]), ...moments.flicks.map(({ t }) => [t - .9, t + 1.4])]) {
    into = Math.max(into, Math.max(0, Math.min(1, (time - from) / .35 + 1, (to - time) / .35 + 1)));
  }
  return into * into * (3 - 2 * into);
}

// How fast a drive is shown at a moment, of the pace it is played at: three tenths through each flick, from a little before
// the car swings over until it has caught its slide, and eased in and out so that the pace does not jump.
// The hold slows too, as long as a flick does, in its middle.
const replaySlowDepth = .7;
function replaySlowAt(moments, time) {
  let slow = 0;
  for (const { t } of moments.flicks) {
    const before = (time - (t - .6)) / .25, after = (t + .9 - time) / .25;
    slow = Math.max(slow, Math.max(0, Math.min(1, before, after)));
  }
  // The hold slows for a while in its middle, less deeply and more gently: to about half the pace.
  for (const { from, to } of moments.holds) {
    const middle = (from + Math.min(to, from + 6)) / 2, reach = Math.min(.75, (to - from) / 2);
    slow = Math.max(slow, .7 * Math.max(0, Math.min(1, (time - (middle - reach)) / .25, (middle + reach - time) / .25)));
  }
  return 1 - replaySlowDepth * slow * slow * (3 - 2 * slow);
}

// The laps of a drive that goes round: every time the car comes through one place again, going the same way.
// A line across its way is tried at every place of the drive, and the one is taken that the car crosses most often and
// at the most even pace. Tells the line, the moments it was crossed and the laps between them, or null for a drive
// that never comes back. The time of a lap is the time between two moments at one place, so a floor that is read a
// little too steep or too flat leaves it as it is.
function findDriveLaps(data) {
  const { times, x, z, step } = data, count = times.length;
  const way = [], moving = [];
  for (let i = 0; i < count; i++) {
    const a = Math.max(0, i - 2), b = Math.min(count - 1, i + 2);
    const known = x[i] !== null && x[a] !== null && x[b] !== null;
    way.push(known ? Math.atan2(z[b] - z[a], x[b] - x[a]) : null);
    moving.push(known && Math.hypot(x[b] - x[a], z[b] - z[a]) > .05 * (b - a) * step / .1);
  }
  const apart = (a, b) => Math.abs(((a - b + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI);
  const crossings = at => {
    const cos = Math.cos(way[at]), sin = Math.sin(way[at]), found = [];
    let last = -Infinity;
    for (let i = 1; i < count; i++) {
      if (!moving[i] || x[i - 1] === null) continue;
      const before = (x[i - 1] - x[at]) * cos + (z[i - 1] - z[at]) * sin, after = (x[i] - x[at]) * cos + (z[i] - z[at]) * sin;
      if (!(before < 0 && after >= 0)) continue;
      const part = before / (before - after);
      // Only on the same stretch of the road, and not the other way through it.
      if (Math.hypot(x[i - 1] + (x[i] - x[i - 1]) * part - x[at], z[i - 1] + (z[i] - z[i - 1]) * part - z[at]) > 1.2
        || apart(way[i], way[at]) > .9) continue;
      const time = times[i - 1] + (times[i] - times[i - 1]) * part;
      if (time - last > 1.5) found.push(time);
      last = time;
    }
    return found;
  };
  const found = [];
  for (let at = 0; at < count; at += 3) {
    if (!moving[at]) continue;
    const passes = crossings(at);
    if (passes.length < 2) continue;
    const laps = passes.slice(1).map((time, i) => time - passes[i]), mean = laps.reduce((sum, lap) => sum + lap, 0) / laps.length;
    const uneven = Math.sqrt(laps.reduce((sum, lap) => sum + (lap - mean) ** 2, 0) / laps.length) / mean;
    // Laps that differ by half are not laps of one course.
    if (uneven <= .3) found.push({ rank: passes.length - uneven * 4, passes, gate: { x: x[at], z: z[at], way: way[at] } });
  }
  // Coming through one place again is not yet a lap: a car that wanders an open floor does that too. The ways between
  // the passes must be one way. The best lines are tried in turn, and the first whose laps lie on each other is taken.
  // One lap has nothing to lie on, so it counts only in a drive that comes through no place more than twice.
  const often = found.some(line => line.passes.length > 2);
  found.sort((a, b) => b.rank - a.rank);
  const best = found.filter(line => !often || line.passes.length > 2).slice(0, 12).find(line => driveLapsAlike(data, line.passes));
  if (!best) return null;
  const laps = best.passes.slice(1).map((to, i) => ({ from: best.passes[i], to, seconds: to - best.passes[i] }));
  const fastest = laps.reduce((least, lap, i) => lap.seconds < laps[least].seconds ? i : least, 0);
  return { gate: best.gate, passes: best.passes, laps, fastest };
}

// Whether the stretches between these moments are laps of one course: each is cut into even steps of its own way, and
// two lie on each other when their steps are, on average, no further apart than a twentieth of the way round, or a
// little over half a car on a course that small. Most of the stretches must lie on one of them: a lap with a mistake
// in it is still a drive of laps, and two loops of a free drive that happen to match are not.
function driveLapsAlike(data, passes, steps = 48) {
  const { x, z, step, times } = data;
  const lines = [];
  for (let k = 1; k < passes.length; k++) {
    const points = [];
    for (let i = Math.ceil(passes[k - 1] / step); i <= Math.min(times.length - 1, Math.floor(passes[k] / step)); i++) {
      if (x[i] !== null) points.push([x[i], z[i]]);
    }
    if (points.length < 2) continue;
    const way = [0];
    for (let i = 1; i < points.length; i++) way.push(way[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
    const line = [];
    for (let j = 0, i = 0; j < steps; j++) {
      const at = way.at(-1) * j / (steps - 1);
      while (i < way.length - 2 && way[i + 1] < at) i++;
      const part = way[i + 1] > way[i] ? (at - way[i]) / (way[i + 1] - way[i]) : 0;
      line.push([points[i][0] + (points[i + 1][0] - points[i][0]) * part, points[i][1] + (points[i + 1][1] - points[i][1]) * part]);
    }
    lines.push({ line, long: way.at(-1) });
  }
  if (lines.length < 2) return lines.length === passes.length - 1;
  const alike = (a, b) => a.line.reduce((sum, point, j) => sum + Math.hypot(point[0] - b.line[j][0], point[1] - b.line[j][1]), 0) / steps
    <= Math.max(.6, Math.max(a.long, b.long) * .05);
  const most = Math.max(...lines.map(lap => lines.filter(other => other === lap || alike(lap, other)).length));
  return most >= 2 && most >= lines.length * .6;
}

// The laps laid over each other by where on the course they are, not by when: one lap is the measure, cut into even
// steps of its way, and at each step every lap gives the moment it was nearest. Their average there is the driver's own
// drive, and how far the laps lie from each other is how settled it is at that place. Tells, for `count` places round
// the course: each lap's time, angle, speed and place, the mean of them, the spread of the angle in degrees and of the
// line in car lengths, and the few places where the angle differs most from lap to lap.
function overlayDriveLaps(data, laps, count = 200) {
  if (!laps || laps.laps.length < 2) return null;
  const { times, x, z, angle, speed, step } = data;
  const spans = laps.laps.map(lap => [Math.ceil(lap.from / step), Math.min(times.length - 1, Math.floor(lap.to / step))]);
  // The measure is the lap of middling length, which is neither the one with a mistake nor the one that cut a corner.
  const order = laps.laps.map((lap, i) => i).sort((a, b) => laps.laps[a].seconds - laps.laps[b].seconds);
  const [first, last] = spans[order[order.length >> 1]], way = [0];
  for (let i = first + 1; i <= last; i++) {
    const known = x[i] !== null && x[i - 1] !== null;
    way.push(way.at(-1) + (known ? Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]) : 0));
  }
  const marks = [];
  for (let j = 0, i = 0; j < count; j++) {
    const at = way.at(-1) * j / (count - 1);
    while (i < way.length - 2 && way[i + 1] < at) i++;
    marks.push(first + (at - way[i] < way[i + 1] - at ? i : i + 1));
  }
  const overlaid = spans.map(([from, to]) => {
    const lap = { t: [], angle: [], speed: [], x: [], z: [] }, reach = Math.ceil((to - from) * .12) + 6;
    let near = from;
    for (const mark of marks) {
      let best = null, least = Infinity;
      if (x[mark] !== null) {
        // Only forward along the lap, so that a place the course comes back to is not taken for this one.
        for (let i = near; i <= Math.min(to, near + reach); i++) {
          if (x[i] === null) continue;
          const apart = Math.hypot(x[i] - x[mark], z[i] - z[mark]);
          if (apart < least) [best, least] = [i, apart];
        }
      }
      // Further off than two car lengths, the car was not on this part of the course.
      const found = best !== null && least < 2;
      if (found) near = best;
      lap.t.push(found ? times[best] : null);
      for (const [name, values] of [['angle', angle], ['speed', speed], ['x', x], ['z', z]]) lap[name].push(found ? values[best] : null);
    }
    return lap;
  });
  const mean = { angle: [], speed: [], x: [], z: [] }, spread = { angle: [], line: [] };
  for (let j = 0; j < count; j++) {
    const of = name => overlaid.map(lap => lap[name][j]).filter(value => value !== null);
    const average = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
    for (const name of ['angle', 'speed', 'x', 'z']) mean[name].push(average(of(name)));
    const angles = of('angle'), xs = of('x'), zs = of('z');
    spread.angle.push(angles.length < 2 ? null : Math.sqrt(average(angles.map(value => (value - mean.angle[j]) ** 2))));
    spread.line.push(xs.length < 2 ? null : Math.sqrt(average(xs.map((value, k) => (value - mean.x[j]) ** 2 + (zs[k] - mean.z[j]) ** 2))));
  }
  // Where the angle is least the same from lap to lap: the few widest places, well apart from each other.
  const wide = j => {
    let total = 0, found = 0;
    for (let k = j - 3; k <= j + 3; k++) {
      const value = spread.angle[(k + count) % count];
      if (value === null) continue;
      total += value;
      found++;
    }
    return found ? total / found : 0;
  };
  const spots = [];
  for (const j of Array.from({ length: count }, (_, j) => j).sort((a, b) => wide(b) - wide(a))) {
    if (spots.length === 3 || wide(j) < 5) break;
    const round = other => Math.min(Math.abs(other - j), count - Math.abs(other - j));
    if (spots.every(spot => round(spot.at) > count / 8)) spots.push({ at: j, degrees: wide(j) });
  }
  // Of each such place, the lap that differs most from the driver's own is the one to look at.
  for (const spot of spots) {
    spot.lap = overlaid.reduce((most, lap, i) => {
      const off = lap.angle[spot.at] === null ? -1 : Math.abs(lap.angle[spot.at] - mean.angle[spot.at]);
      return off > most.off ? { i, off } : most;
    }, { i: 0, off: -1 }).i;
  }
  return { count, laps: overlaid, mean, spread, spots };
}

// The place round the course that a moment is at, in the lap it is in: 0 to count - 1, or -1 outside the laps.
function analysisPlaceAt(overlay, laps, time) {
  const lap = analysisLapAt(laps, time);
  if (lap < 0) return -1;
  let best = -1, least = Infinity;
  overlay.laps[lap].t.forEach((t, j) => {
    if (t !== null && Math.abs(t - time) < least) [best, least] = [j, Math.abs(t - time)];
  });
  return best;
}

// Where the four graphs of a drive with laps stand in a picture of this height, as [top, height] each: the angle with
// the laps over each other, the angle of the whole drive under it, and the same two for the speed. The two with the
// laps over each other are the tall ones.
function analysisGraphRows(height) {
  const gap = Math.max(2, height * .012), room = height - gap * 3, rows = [];
  let top = 0;
  for (const share of [.36, .17, .29, .18]) {
    rows.push([top, room * share]);
    top += room * share + gap;
  }
  return rows;
}

// The graphs of a drive with laps. The laps lie over each other against the way round the course: every lap thin, the
// driver's own (their mean) strong in a band as wide as the laps lie apart, and the lap being driven (`now`) over it in
// one color. Under each, small, the same number over the whole drive against its time, with the laps marked off.
// What stands out of the whole drive, marked where it happened on a graph over time: the stretch of the longest hold,
// the largest angle and the highest speed. `across` places a moment, `angleAt` and `speedAt` a value, and `rows` tells
// the top and the height of the angle's graph.
function paintAnalysisMarks(ctx, width, data, across, angleAt, speedAt, [top, tall], text) {
  const { stats } = data, small = Math.max(8, text * .9);
  ctx.save();
  ctx.font = `700 ${small}px ui-sans-serif, system-ui, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const tag = (words, x, y, tone) => {
    const wide = ctx.measureText(words).width + 8, left = x + 7 + wide > width ? x - 7 - wide : x + 7;
    const up = Math.max(top + small * .5 + 2, Math.min(top + tall + 400, y));
    ctx.fillStyle = '#0b1014d9';
    ctx.fillRect(left, up - small * .5 - 2, wide, small + 4);
    ctx.fillStyle = tone;
    ctx.fillText(words, left + 4, up + .5);
  };
  const dot = (x, y, tone) => {
    ctx.beginPath();
    ctx.arc(x, y, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#0b1014';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fillStyle = tone;
    ctx.fill();
  };
  if (stats.hold && across(stats.hold.from) !== null) {
    const from = across(stats.hold.from), end = across(stats.hold.from + stats.hold.seconds);
    // On laps laid over each other a hold that runs over the line is shown up to the line.
    const to = end === null || end < from ? width : end;
    ctx.fillStyle = '#7fb2ff26';
    ctx.fillRect(from, top, Math.max(2, to - from), tall);
    ctx.fillStyle = '#7fb2ff';
    ctx.fillRect(from, top + tall - 3, Math.max(2, to - from), 3);
    tag(`KEEP ${stats.hold.seconds.toFixed(1)}s`, from - 5, top + tall - small * .5 - 6, '#a9cbff');
  }
  if (stats.peak && across(stats.peakAt) !== null) {
    const value = data.angle[analysisIndexAt(data, stats.peakAt)] ?? 0, x = across(stats.peakAt), y = angleAt(value);
    dot(x, y, '#ff5c4f');
    tag(`MAX ${Math.round(stats.peak)}°`, x, y, '#ffb1aa');
  }
  if (stats.top && across(stats.topAt) !== null) {
    const x = across(stats.topAt), y = speedAt(stats.top);
    dot(x, y, '#f4f6f7');
    tag(`TOP ${Math.round(stats.top)}`, x, y + small * .9, '#ffd9a3');
  }
  ctx.restore();
}

function paintAnalysisOverlay(ctx, width, height, data, laps, overlay, now = -1) {
  ctx.clearRect(0, 0, width, height);
  const { count } = overlay, text = Math.max(8.5, Math.min(12, height * .052));
  const [angleOver, angleWhole, speedOver, speedWhole] = analysisGraphRows(height);
  const all = overlay.laps.flatMap(lap => lap.angle).filter(value => value !== null), fast = Math.max(1, data.stats.top);
  // A drive that leans to one side all the way round is shown close up, so that the laps can be told apart: a circle
  // held at 55 to 60 degrees is a flat line on a scale from one side to the other.
  let high = Math.ceil(Math.max(0, ...all.map(Math.abs)) / 10) * 10, floor = -high;
  if (all.length && (Math.min(...all) > 0 || Math.max(...all) < 0)) {
    floor = Math.floor((Math.min(...all) - 6) / 5) * 5;
    high = Math.ceil((Math.max(...all) + 6) / 5) * 5;
  } else high = Math.max(60, high), floor = -high;
  const whole = Math.max(60, Math.ceil(data.stats.most / 10) * 10);
  const round = j => j / (count - 1) * width, along = i => data.times[i] / data.duration * width;
  const inRow = ([top, tall], from, to) => value => top + 3 + (to - value) / (to - from) * (tall - 6);
  const side = degrees => degrees > 0 ? `R ${degrees}°` : degrees < 0 ? `L ${-degrees}°` : '0°';
  const line = (values, across, place) => {
    let drawing = false;
    ctx.beginPath();
    values.forEach((value, j) => {
      if (value === null) return drawing = false;
      drawing ? ctx.lineTo(across(j), place(value)) : ctx.moveTo(across(j), place(value));
      drawing = true;
    });
    ctx.stroke();
  };
  const rule = y => {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  };
  ctx.lineJoin = 'round';
  // The small graphs stand on a darker ground, with the lap being driven lit and the laps marked off.
  for (const [top, tall] of [angleWhole, speedWhole]) {
    ctx.fillStyle = '#0c1217';
    ctx.fillRect(0, top, width, tall);
    laps.laps.forEach((lap, i) => {
      const from = lap.from / data.duration * width, to = lap.to / data.duration * width;
      if (i === now) {
        ctx.fillStyle = '#35d3ae24';
        ctx.fillRect(from, top, to - from, tall);
      }
      ctx.fillStyle = '#ffffff3d';
      ctx.fillRect(Math.round(from), top, 1, tall);
      if (i === laps.laps.length - 1) ctx.fillRect(Math.round(to), top, 1, tall);
    });
  }
  // The laps over each other: the angle, then the speed.
  for (const [row, name, from, to] of [[angleOver, 'angle', floor, high], [speedOver, 'speed', 0, fast]]) {
    const place = inRow(row, from, to);
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#ffffff30';
    if (name === 'angle' && from < 0 && to > 0) rule(place(0));
    rule(row[0] + row[1] - .5);
    if (name === 'angle') {
      // The band: as far to either side of the driver's own angle as the laps lie apart.
      ctx.fillStyle = '#f4f6f72b';
      for (let j = 1; j < count; j++) {
        const a = overlay.spread.angle[j - 1], b = overlay.spread.angle[j];
        if (a === null || b === null) continue;
        ctx.beginPath();
        ctx.moveTo(round(j - 1), place(overlay.mean.angle[j - 1] + a));
        ctx.lineTo(round(j), place(overlay.mean.angle[j] + b));
        ctx.lineTo(round(j), place(overlay.mean.angle[j] - b));
        ctx.lineTo(round(j - 1), place(overlay.mean.angle[j - 1] - a));
        ctx.fill();
      }
    }
    // The other laps stand back, so that two lines are read at once: the driver's own in white, and over it the lap
    // that is being driven, in one strong color.
    ctx.globalAlpha = now < 0 ? .75 : .5;
    overlay.laps.forEach((lap, i) => {
      if (i === now) return;
      ctx.strokeStyle = now < 0 ? analysisLapColor(laps, i, -1) : '#8996a1';
      line(lap[name], round, place);
    });
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#f4f6f7';
    ctx.lineWidth = 2;
    line(overlay.mean[name], round, place);
    if (now >= 0) {
      ctx.strokeStyle = analysisNowColor;
      ctx.lineWidth = 2.4;
      line(overlay.laps[now][name], round, place);
    }
  }
  // The whole drive, small: the angle to either side of its middle, and the speed.
  const angleAt = inRow(angleWhole, -whole, whole), speedAt = inRow(speedWhole, 0, fast);
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#ffffff30';
  rule(angleAt(0));
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = '#35d3ae';
  line(data.angle, along, angleAt);
  ctx.strokeStyle = '#ffb347';
  line(data.speed, along, speedAt);
  // The places that differ most, numbered as on the line.
  ctx.font = `700 ${text}px ui-sans-serif, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  overlay.spots.forEach((spot, n) => {
    const x = Math.max(text, Math.min(width - text, round(spot.at)));
    ctx.fillStyle = '#ff5c4f';
    ctx.fillRect(Math.round(round(spot.at)), text * 1.5, 1, angleOver[1] - text * 1.5);
    ctx.beginPath();
    ctx.arc(x, text * .8, text * .75, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0b1014';
    ctx.fillText(String(n + 1), x, text * .85);
  });
  ctx.textAlign = 'left';
  ctx.font = `600 ${text}px ui-sans-serif, system-ui, sans-serif`;
  const name = (words, x, y, baseline, tone = '#b9c2c9') => {
    ctx.textBaseline = baseline;
    const wide = ctx.measureText(words).width + 8, top = baseline === 'top' ? y - 2 : y - text - 2;
    ctx.fillStyle = '#121a21d9';
    ctx.fillRect(x, top, wide, text + 4);
    ctx.fillStyle = tone;
    ctx.fillText(words, x + 4, y);
  };
  name(side(high), 0, angleOver[0] + 3, 'top');
  name(side(floor), 0, angleOver[0] + angleOver[1] - 3, 'bottom');
  name(`${Math.round(fast)} km/h`, 0, speedOver[0] + 3, 'top');
  // Each lap is named with its time where it starts in the whole drive, the fastest in its own color.
  laps.laps.forEach((lap, i) => {
    const from = lap.from / data.duration * width, room = (lap.to - lap.from) / data.duration * width;
    const words = `LAP ${i + 1}  ${lap.seconds.toFixed(2)}`, short = lap.seconds.toFixed(2);
    const fits = ctx.measureText(words).width + 12 < room ? words : ctx.measureText(short).width + 12 < room ? short : null;
    if (fits) name(fits, from + 2, angleWhole[0] + 3, 'top', i === laps.fastest ? '#c9a2ff' : i === now ? analysisNowColor : '#b9c2c9');
  });
  paintAnalysisMarks(ctx, width, data, time => time / data.duration * width, angleAt, speedAt, angleWhole, text);
  // And on the laps laid over each other, at the place of the course where it happened: only while the lap it
  // happened in is the one being driven, since on any other lap's line it would point at nothing.
  const placed = time => {
    const lap = analysisLapAt(laps, time), times = lap < 0 || lap !== now ? null : overlay.laps[lap].t;
    if (!times) return null;
    let best = -1;
    times.forEach((t, j) => { if (t !== null && (best < 0 || Math.abs(t - time) < Math.abs(times[best] - time))) best = j; });
    return best < 0 ? null : round(best);
  };
  paintAnalysisMarks(ctx, width, data, placed, inRow(angleOver, floor, high), inRow(speedOver, 0, fast), angleOver, text);
}

// Which lap a moment is in: 0 for the first, -1 before the line is first crossed or after it is crossed last.
function analysisLapAt(laps, time) {
  return laps ? laps.laps.findIndex(lap => time >= lap.from && time < lap.to) : -1;
}

// The moment of the lap before that is as long after its start as `time` is after the start of its own lap, or null in
// the first lap and outside the laps. A lap before that was shorter has ended by then: its ghost waits at the line.
function analysisGhostAt(laps, time) {
  const lap = analysisLapAt(laps, time);
  if (lap < 1) return null;
  return Math.min(laps.laps[lap - 1].to, laps.laps[lap - 1].from + time - laps.laps[lap].from);
}

// A color for each of a few laps. More of them than there are colors are told apart by where the car is, not by color.
const analysisLapColors = ['#35d3ae', '#ffb347', '#7fb2ff', '#f07adf'];
function analysisLapColor(laps, lap, now) {
  if (lap < 0) return '#66727d';
  return laps.laps.length <= analysisLapColors.length ? analysisLapColors[lap] : lap === now ? analysisLapColors[0] : '#66727d';
}

// The sample of a moment.
function analysisIndexAt(data, time) {
  return Math.max(0, Math.min(data.times.length - 1, Math.round(time / data.step)));
}

// The arrows on the line: where the car goes, and where its nose points.
const analysisWayColor = '#7fb2ff', analysisNoseColor = '#f4f6f7';
// The lap that is being driven, among laps laid over each other.
const analysisNowColor = '#35d3ae';

// A color for how far the car is turned: grey while it grips, then teal, amber and red as the angle grows.
function analysisAngleColor(degrees) {
  const size = Math.abs(degrees ?? 0);
  return size < analysisDriftFrom ? '#66727d' : size < 30 ? '#35d3ae' : size < 50 ? '#ffb347' : '#ff5c4f';
}

// How many seconds the lap being driven is behind the lap before, at the place where the car is now: the time this lap
// took to come here, less the time the lap before took to the place nearest to it. Negative when this lap is ahead.
// Null in the first lap, or where the lap before did not come near.
function analysisLapGap(data, laps, lap, index) {
  if (lap < 1 || data.x[index] === null) return null;
  const before = laps.laps[lap - 1], from = analysisIndexAt(data, before.from), to = analysisIndexAt(data, before.to);
  // Looked for around the same share of the lap, so that a course that crosses itself does not answer from its other arm.
  const share = (data.times[index] - laps.laps[lap].from) / (laps.laps[lap].to - laps.laps[lap].from);
  const middle = from + share * (to - from), reach = Math.max(4, (to - from) * .15);
  let best = -1, least = Infinity;
  for (let i = Math.max(from, Math.round(middle - reach)); i <= Math.min(to, Math.round(middle + reach)); i++) {
    if (data.x[i] === null) continue;
    const apart = Math.hypot(data.x[i] - data.x[index], data.z[i] - data.z[index]);
    if (apart < least) [best, least] = [i, apart];
  }
  if (best < 0) return null;
  return (data.times[index] - laps.laps[lap].from) - (data.times[best] - before.from);
}

// The line of the drive from above, colored by the angle, with the car where it is now.
function paintAnalysisMap(ctx, width, height, data, index, laps = null, overlay = null, allLaps = laps) {
  ctx.clearRect(0, 0, width, height);
  if (!data.bounds) return;
  const { left, right, far, close } = data.bounds, pad = Math.min(width, height) * .1;
  const unit = Math.min((width - pad * 2) / Math.max(.5, right - left), (height - pad * 2) / Math.max(.5, close - far));
  const px = value => width / 2 + (value - (left + right) / 2) * unit, py = value => height / 2 + (value - (far + close) / 2) * unit;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(2, Math.min(width, height) * .014);
  const now = laps ? analysisLapAt(laps, data.times[index]) : -1;
  // A drive that goes round is read as the graph of its laps is: the other laps stand back in grey, the driver's own
  // line is white, and over both lies the lap that is being driven, drawn as far as the car has come and colored by
  // the angle. Before the first lap and after the last, the stretch the car is in takes the lap's place.
  const thick = Math.max(2, Math.min(width, height) * .014);
  const [from, to] = !laps ? [0, Infinity] : now >= 0 ? [laps.laps[now].from, laps.laps[now].to]
    : data.times[index] < laps.laps[0].from ? [-Infinity, laps.laps[0].from] : [laps.laps.at(-1).to, Infinity];
  const stretch = (front) => {
    for (let i = 1; i < data.times.length; i++) {
      if (data.x[i] === null || data.x[i - 1] === null) continue;
      if (laps && (data.times[i] >= from && data.times[i] < to) !== front) continue;
      // Of the lap being driven only what is behind the car: ahead of it lies the driver's own line, to be set against.
      if (laps && front && i > index) break;
      ctx.strokeStyle = !laps || front ? analysisAngleColor(data.angle[i]) : '#8996a1';
      // What is still to come is fainter, so that the way it has gone can be read.
      ctx.globalAlpha = laps ? front ? 1 : .45 : i <= index ? 1 : .38;
      ctx.lineWidth = thick * (!laps ? 1 : front ? 1.25 : .5);
      ctx.beginPath();
      ctx.moveTo(px(data.x[i - 1]), py(data.z[i - 1]));
      ctx.lineTo(px(data.x[i]), py(data.z[i]));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  };
  stretch(!laps);
  if (laps && overlay) {
    // The driver's own line: the middle of the laps.
    ctx.strokeStyle = '#f4f6f7';
    ctx.lineWidth = Math.max(1.5, Math.min(width, height) * .008);
    ctx.beginPath();
    let drawing = false;
    overlay.mean.x.forEach((value, j) => {
      if (value === null) return drawing = false;
      drawing ? ctx.lineTo(px(value), py(overlay.mean.z[j])) : ctx.moveTo(px(value), py(overlay.mean.z[j]));
      drawing = true;
    });
    ctx.stroke();
  }
  if (laps) stretch(true);
  if (overlay) {
    // The places where the laps differ most, numbered as on the graph.
    const size = Math.max(6, Math.min(width, height) * .045);
    ctx.font = `700 ${size * 1.25}px ui-sans-serif, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    overlay.spots.forEach((spot, n) => {
      if (overlay.mean.x[spot.at] === null) return;
      const sx = px(overlay.mean.x[spot.at]), sy = py(overlay.mean.z[spot.at]);
      ctx.fillStyle = '#ff5c4f';
      ctx.beginPath();
      ctx.arc(sx, sy, size, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0b1014';
      ctx.fillText(String(n + 1), sx, sy + size * .08);
    });
    ctx.textAlign = 'left';
  }
  if (laps) {
    // The line the laps are counted at, across the road.
    const { gate } = laps, reach = Math.min(width, height) * .075;
    ctx.strokeStyle = '#f4f6f7';
    ctx.lineWidth = Math.max(2, Math.min(width, height) * .012);
    ctx.setLineDash([ctx.lineWidth * 1.5, ctx.lineWidth * 1.5]);
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(px(gate.x) + Math.sin(gate.way) * reach, py(gate.z) - Math.cos(gate.way) * reach);
    ctx.lineTo(px(gate.x) - Math.sin(gate.way) * reach, py(gate.z) + Math.cos(gate.way) * reach);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // A car, as long as a car is on this map, pointing where it points.
  const long = Math.max(unit, Math.min(width, height) * .09), wide = long * .46;
  const car = (i, body, rim, glass) => {
    ctx.save();
    ctx.translate(px(data.x[i]), py(data.z[i]));
    ctx.rotate(data.heading[i]);
    ctx.fillStyle = body;
    ctx.strokeStyle = rim;
    ctx.lineWidth = Math.max(1, long * .07);
    ctx.beginPath();
    ctx.roundRect?.(-long / 2, -wide / 2, long, wide, wide * .28) ?? ctx.rect(-long / 2, -wide / 2, long, wide);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = glass;
    ctx.fillRect(long * .12, -wide * .36, long * .2, wide * .72);
    ctx.restore();
  };
  // The lap before, as a ghost: where the car was as long after it crossed the line as it is now in this lap. What
  // lies between the two cars is what this lap won or lost, and where the lines part shows on the map.
  const ghost = analysisGhostAt(allLaps, data.times[index]);
  if (ghost !== null) {
    const i = analysisIndexAt(data, ghost);
    if (data.x[i] !== null) {
      const tone = '#b9c2c9';
      ctx.globalAlpha = .6;
      car(i, tone, '#0c1115', '#0c111500');
      ctx.globalAlpha = 1;
    }
  }
  if (laps && now >= 0) {
    // Which lap this is, and how far it is ahead of or behind the lap before at this place of the course.
    const size = Math.max(9, Math.min(13, Math.min(width, height) * .06));
    const gap = ghost === null ? null : analysisLapGap(data, laps, now, index);
    const words = `LAP ${now + 1} / ${laps.laps.length}` + (gap === null ? '' : `   ${gap > 0 ? '+' : gap < 0 ? '−' : '±'}${Math.abs(gap).toFixed(2)}`);
    ctx.font = `700 ${size}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = '#121a21d9';
    ctx.fillRect(width - ctx.measureText(words).width - 10, height - size - 8, ctx.measureText(words).width + 10, size + 8);
    ctx.fillStyle = analysisNowColor;
    ctx.fillText(words, width - 5, height - 4);
    ctx.textAlign = 'left';
  }
  if (data.x[index] === null) return;
  car(index, '#f4f6f7', '#0c1115', '#0c1115');
  // Two arrows from the car: where its nose points, and where it goes. The angle between them is the drift.
  const arrow = (angle, color, reach) => {
    const fromX = px(data.x[index]) + Math.cos(angle) * long * .5, fromY = py(data.z[index]) + Math.sin(angle) * long * .5;
    const toX = px(data.x[index]) + Math.cos(angle) * reach, toY = py(data.z[index]) + Math.sin(angle) * reach, head = Math.max(long * .34, reach * .22);
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.lineWidth = Math.max(2, long * .12, reach * .07);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(fromX, fromY);
    ctx.lineTo(toX - Math.cos(angle) * head * .6, toY - Math.sin(angle) * head * .6);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(toX, toY);
    ctx.lineTo(toX - Math.cos(angle - .45) * head, toY - Math.sin(angle - .45) * head);
    ctx.lineTo(toX - Math.cos(angle + .45) * head, toY - Math.sin(angle + .45) * head);
    ctx.closePath();
    ctx.fill();
  };
  // Long enough to be read on a small map of a large course.
  const out = Math.max(long * 1.75, Math.min(width, height) * .2);
  if (data.travel[index] !== null) arrow(data.travel[index], analysisWayColor, out);
  arrow(data.heading[index], analysisNoseColor, out * .86);
}

// The whole drive against its time: the angle to either side of a middle line, and the speed under it.
// It is painted once; the moment that is shown is a line drawn over it.
function paintAnalysisGraph(ctx, width, height, data, laps = null) {
  ctx.clearRect(0, 0, width, height);
  const split = height * .64, most = Math.max(60, Math.ceil(data.stats.most / 10) * 10), fast = Math.max(1, data.stats.top);
  const at = i => data.times[i] / data.duration * width;
  const text = Math.max(9, Math.min(12, height * .075));
  // With laps, a band along the top names each with its time.
  const band = laps ? text + 9 : 0;
  const middle = (band + split) / 2, up = degrees => middle - degrees / most * (split - middle - 4);
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#ffffff1c';
  ctx.setLineDash([3, 4]);
  for (const line of [30, -30]) {
    ctx.beginPath();
    ctx.moveTo(0, up(line));
    ctx.lineTo(width, up(line));
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.strokeStyle = '#ffffff38';
  for (const y of [middle, split, height - .5]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  // The angle is filled down to the middle line, so that the side it leans to shows at a glance.
  const runs = values => {
    const found = [];
    let run = null;
    values.forEach((value, i) => {
      if (value === null) run = null;
      else (run ??= found[found.push([]) - 1]).push(i);
    });
    return found;
  };
  for (const run of runs(data.angle)) {
    ctx.beginPath();
    ctx.moveTo(at(run[0]), middle);
    for (const i of run) ctx.lineTo(at(i), up(data.angle[i]));
    ctx.lineTo(at(run.at(-1)), middle);
    ctx.fillStyle = '#35d3ae30';
    ctx.fill();
    ctx.beginPath();
    for (const i of run) ctx.lineTo(at(i), up(data.angle[i]));
    ctx.strokeStyle = '#35d3ae';
    ctx.lineWidth = 1.6;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
  // Where it went from one side to the other.
  ctx.fillStyle = '#f4f6f7';
  for (const { t } of data.switches) {
    const x = t / data.duration * width;
    ctx.beginPath();
    ctx.arc(x, middle, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const run of runs(data.speed)) {
    ctx.beginPath();
    for (const i of run) ctx.lineTo(at(i), height - 3 - data.speed[i] / fast * (height - split - 8));
    ctx.strokeStyle = '#ffb347';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  ctx.font = `600 ${text}px ui-sans-serif, system-ui, sans-serif`;
  // A name for each end of the scales, on a patch of the panel's own color so that a line under it does not hide it.
  const name = (words, y, baseline) => {
    ctx.textBaseline = baseline;
    const wide = ctx.measureText(words).width + 8, top = baseline === 'top' ? y - 2 : y - text - 2;
    ctx.fillStyle = '#121a21d9';
    ctx.fillRect(0, top, wide, text + 4);
    ctx.fillStyle = '#b9c2c9';
    ctx.fillText(words, 4, y);
  };
  name(`R ${most}°`, band + 3, 'top');
  name(`L ${most}°`, split - 3, 'bottom');
  name(`${Math.round(fast)} km/h`, split + 3, 'top');
  // Seconds along the bottom.
  const every = data.duration > 40 ? 10 : data.duration > 12 ? 5 : 1;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = '#8a959e';
  for (let second = every; second < data.duration - every * .3; second += every) {
    const x = second / data.duration * width;
    ctx.fillRect(x, split - 3, 1, 6);
    ctx.fillText(`${second}s`, x, height - 2);
  }
  ctx.textAlign = 'left';
  paintAnalysisMarks(ctx, width, data, time => time / data.duration * width, up,
    speed => height - 3 - speed / fast * (height - split - 8), [band, split - band], text);
  if (!laps) return;
  // Each lap is a stretch of the band in its color, with its time. The fastest is marked.
  ctx.font = `700 ${text}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const [i, lap] of laps.laps.entries()) {
    const from = lap.from / data.duration * width, to = lap.to / data.duration * width, best = i === laps.fastest && laps.laps.length > 1;
    ctx.fillStyle = best ? '#b78cff38' : '#ffffff12';
    ctx.fillRect(from + 1, 0, to - from - 2, band - 2);
    ctx.fillStyle = analysisLapColor(laps, i, i);
    ctx.fillRect(from + 1, band - 4, to - from - 2, 2);
    const words = [`LAP ${i + 1}  ${lap.seconds.toFixed(2)}`, lap.seconds.toFixed(2)].find(tried => ctx.measureText(tried).width < to - from - 8);
    ctx.fillStyle = best ? '#d9c2ff' : '#eef1f3';
    if (words) ctx.fillText(words, (from + to) / 2, (band - 4) / 2);
  }
  ctx.fillStyle = '#ffffff40';
  for (const pass of laps.passes) ctx.fillRect(Math.round(pass / data.duration * width), band - 2, 1, split - band + 2);
  ctx.textAlign = 'left';
}

// A dial for the angle: it fills from the top toward the side the nose points to, a quarter turn for 90 degrees.
function paintAnalysisDial(ctx, width, height, degrees) {
  ctx.clearRect(0, 0, width, height);
  const radius = Math.min(width * .46, height * .8), cx = width / 2, cy = height * .5 + radius * .52, thick = radius * .13;
  const top = -Math.PI / 2, reach = Math.PI * .58, bars = 36;
  const size = Math.min(90, Math.abs(degrees ?? 0)), side = Math.sign(degrees ?? 0);
  for (let i = 0; i < bars; i++) {
    // Bars to the left stand for the nose to the left, to the right for the right. Each is 5 degrees.
    const which = i < bars / 2 ? -1 : 1, step = which < 0 ? bars / 2 - 1 - i : i - bars / 2;
    const from = top + which * (step + .12) / (bars / 2) * reach, to = top + which * (step + .88) / (bars / 2) * reach;
    const lit = which === side && step * 5 < size;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, Math.min(from, to), Math.max(from, to));
    ctx.lineWidth = thick;
    ctx.strokeStyle = lit ? analysisAngleColor(step * 5 + 5) : '#ffffff17';
    ctx.stroke();
  }
  ctx.fillStyle = '#8a959e';
  ctx.font = `700 ${Math.max(9, radius * .13)}px ui-sans-serif, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const [name, which] of [['L', -1], ['R', 1]]) {
    const angle = top + which * reach * 1.02;
    ctx.fillText(name, cx + Math.cos(angle) * (radius - thick * 1.7), cy + Math.sin(angle) * (radius - thick * 1.7));
  }
}

// The laptop's screen as it is seen in the garage, 240 by 150: the line with the car on it, the angle on its dial,
// and the angle of the whole drive along the bottom with a mark at the moment. `kept` holds the small pictures it
// is put together from, between one painting and the next.
function paintAnalysisGlance(ctx, data, time, kept, make) {
  const index = analysisIndexAt(data, time), angle = data.angle[index], speed = data.speed[index];
  kept.map ??= make(128, 92);
  kept.dial ??= make(104, 62);
  if (kept.of !== data) {
    // The angle of the whole drive, to either side of a middle line, is painted once.
    kept.of = data;
    kept.strip = make(232, 30);
    const pen = kept.strip.getContext('2d'), most = Math.max(60, data.stats.most), middle = 15;
    pen.fillStyle = '#121a21';
    pen.fillRect(0, 0, 232, 30);
    pen.strokeStyle = '#35d3ae';
    pen.lineWidth = 1.2;
    let drawing = false;
    pen.beginPath();
    data.angle.forEach((value, i) => {
      if (value === null) return drawing = false;
      const x = data.times[i] / data.duration * 232, y = middle - value / most * 13;
      drawing ? pen.lineTo(x, y) : pen.moveTo(x, y);
      drawing = true;
    });
    pen.stroke();
    pen.fillStyle = '#ffffff30';
    pen.fillRect(0, middle, 232, 1);
  }
  ctx.fillStyle = '#0b1014';
  ctx.fillRect(0, 0, 240, 150);
  // Panels, as on the screen it opens.
  ctx.fillStyle = '#121a21';
  ctx.fillRect(4, 18, 130, 94);
  ctx.fillRect(138, 18, 98, 94);
  paintAnalysisMap(kept.map.getContext('2d'), 128, 92, data, index);
  ctx.drawImage(kept.map, 5, 19);
  paintAnalysisDial(kept.dial.getContext('2d'), 104, 62, angle);
  ctx.drawImage(kept.dial, 135, 20);
  ctx.drawImage(kept.strip, 4, 116);
  ctx.fillStyle = '#f4f6f7';
  ctx.fillRect(4 + Math.round(time / data.duration * 232), 116, 1.5, 30);
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ff5c4f';
  ctx.fillRect(6, 4, 3, 10);
  ctx.fillStyle = '#b9c2c9';
  ctx.font = '700 9px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText('DRIFT ANALYSIS', 13, 9.5);
  ctx.textAlign = 'right';
  ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(`${Math.floor(time / 60)}:${(time % 60).toFixed(1).padStart(4, '0')}`, 234, 9.5);
  ctx.textAlign = 'center';
  ctx.fillStyle = analysisAngleColor(angle);
  ctx.font = 'italic 800 26px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(angle === null ? '–' : `${Math.round(Math.abs(angle))}°`, 187, 72);
  ctx.fillStyle = '#d5dbe0';
  ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(speed === null ? '– km/h' : `${Math.round(speed)} km/h`, 187, 100);
  ctx.textAlign = 'left';
}

// The whole screen of the analysis as one picture, for a movie: the drone's view and the seat's, the line, the dial,
// the graphs and the numbers so far. `state` holds the drive's numbers ({ data, laps, overlay }) and `kept` the
// pictures it is put together from; `draw.drone` and `draw.seat` paint the two views of the scene, `text` names things.
function paintAnalysisFrame(ctx, width, height, state, time, kept, make, draw, text) {
  const { data, laps, overlay } = state, wide = width >= height, unit = Math.min(width, height) / 720;
  const index = analysisIndexAt(data, time), angle = data.angle[index], speed = data.speed[index];
  const gap = Math.round(8 * unit), head = Math.round(46 * unit), label = Math.max(9, 13 * unit);
  const sans = 'ui-sans-serif, system-ui, sans-serif', mono = 'ui-monospace, SFMono-Regular, Menlo, monospace';
  const clock = value => `${Math.floor(value / 60)}:${(value % 60).toFixed(1).padStart(4, '0')}`;
  ctx.save();
  ctx.fillStyle = '#0b1014';
  ctx.fillRect(0, 0, width, height);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ff5c4f';
  ctx.fillRect(gap * 1.5, head * .3, 4 * unit, head * .4);
  ctx.fillStyle = '#e8ecef';
  ctx.font = `700 ${17 * unit}px ${sans}`;
  ctx.fillText('DRIFT ANALYSIS', gap * 1.5 + 12 * unit, head / 2);
  ctx.textAlign = 'right';
  ctx.font = `600 ${16 * unit}px ${mono}`;
  ctx.fillText(`${clock(time)} / ${clock(data.duration)}`, width - gap * 1.5, head / 2);
  // Where each panel lies, as shares of the room under the head: across for a wide picture, stacked for a tall one.
  const room = height - head - gap, across = width - gap;
  const at = (x, y, w, h) => [gap + across * x, head + room * y, across * w - gap, room * h - gap].map(Math.round);
  const places = wide ? {
    drone: at(0, 0, .25, .5), seat: at(.25, 0, .25, .5), map: at(.5, 0, .22, .5), dial: at(.72, 0, .28, .5),
    graph: at(0, .5, .72, .5), stats: at(.72, .5, .28, .5),
  } : {
    drone: at(0, 0, .5, .2), seat: at(.5, 0, .5, .2), map: at(0, .2, .5, .25), dial: at(.5, .2, .5, .25),
    graph: at(0, .45, 1, .33), stats: at(0, .78, 1, .22),
  };
  const round = (x, y, w, h, r) => {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else ctx.rect(x, y, w, h);
  };
  const panel = ([x, y, w, h], name) => {
    ctx.fillStyle = '#121a21';
    round(x, y, w, h, 8 * unit);
    ctx.fill();
    if (!name) return;
    ctx.fillStyle = '#b9c2c9';
    ctx.textAlign = 'left';
    ctx.font = `700 ${label}px ${sans}`;
    ctx.fillText(name, x + 10 * unit, y + 14 * unit);
  };
  const sheet = (name, w, h) => {
    w = Math.max(2, Math.round(w)), h = Math.max(2, Math.round(h));
    if (kept[name]?.width !== w || kept[name]?.height !== h) kept[name] = make(w, h);
    return kept[name];
  };
  // The two views of the scene fill their panels, with their names over them.
  for (const name of ['drone', 'seat']) {
    const [x, y, w, h] = places[name], picture = sheet(name, w, h);
    draw[name](picture.getContext('2d'), time);
    ctx.save();
    round(x, y, w, h, 8 * unit);
    ctx.clip();
    ctx.drawImage(picture, x, y);
    ctx.restore();
    ctx.fillStyle = '#000000a0';
    ctx.textAlign = 'left';
    ctx.font = `700 ${label}px ${sans}`;
    const named = text(name === 'drone' ? 'replayDrone' : 'analysisSeat');
    ctx.fillRect(x + 6 * unit, y + 6 * unit, ctx.measureText(named).width + 10 * unit, 18 * unit);
    ctx.fillStyle = '#f4f6f7';
    ctx.fillText(named, x + 11 * unit, y + 15.5 * unit);
  }
  const top = 26 * unit, lap = overlay ? analysisLapAt(laps, time) : -1;
  {
    const [x, y, w, h] = places.map, picture = sheet('map', w - 8 * unit, h - top - 6 * unit);
    panel(places.map, text('analysisLine'));
    paintAnalysisMap(picture.getContext('2d'), picture.width, picture.height, data, index, laps, overlay, laps);
    ctx.drawImage(picture, x + 4 * unit, y + top);
  }
  {
    const [x, y, w, h] = places.dial, picture = sheet('dial', w - 8 * unit, (h - top) * .78);
    panel(places.dial, text('analysisAngle'));
    paintAnalysisDial(picture.getContext('2d'), picture.width, picture.height, angle);
    ctx.drawImage(picture, x + 4 * unit, y + top);
    const cx = x + w / 2, size = Math.min(w * .26, h * .26);
    ctx.textAlign = 'center';
    ctx.fillStyle = analysisAngleColor(angle);
    ctx.font = `italic 800 ${size}px ${sans}`;
    const shown = angle === null ? '–' : `${Math.round(Math.abs(angle))}°`;
    ctx.fillText(shown, cx, y + top + picture.height * .66);
    ctx.fillStyle = '#d5dbe0';
    ctx.font = `700 ${size * .34}px ${sans}`;
    if (angle !== null && Math.abs(angle) >= 1) {
      ctx.textAlign = 'left';
      ctx.fillText(angle > 0 ? 'R' : 'L', cx + ctx.measureText(shown).width * 1.55, y + top + picture.height * .72);
      ctx.textAlign = 'center';
    }
    ctx.font = `600 ${size * .32}px ${mono}`;
    ctx.fillText(speed === null ? '– km/h' : `${Math.round(speed)} km/h`, cx, y + h - Math.max(14 * unit, (h - top) * .1));
  }
  {
    const [x, y, w, h] = places.graph, inset = 8 * unit, picture = sheet('graph', w - inset * 2, h - inset * 2);
    panel(places.graph);
    const of = `${overlay ? lap : 'whole'}`;
    if (kept.graphOf !== of || kept.graphData !== data) {
      kept.graphOf = of;
      kept.graphData = data;
      const pen = picture.getContext('2d');
      if (overlay) paintAnalysisOverlay(pen, picture.width, picture.height, data, laps, overlay, lap);
      else paintAnalysisGraph(pen, picture.width, picture.height, data, laps);
    }
    ctx.drawImage(picture, x + inset, y + inset);
    // The marks of the moment: where on the course the car is, over the laps, and the time, over the whole drive.
    const now = time / data.duration * picture.width, thick = Math.max(1.5, 2 * unit);
    ctx.fillStyle = '#f4f6f7';
    if (overlay) {
      const place = analysisPlaceAt(overlay, laps, time), lapped = place / (overlay.count - 1) * picture.width;
      analysisGraphRows(picture.height).forEach(([from, tall], row) => {
        if (row % 2) ctx.fillRect(x + inset + now - thick / 2, y + inset + from, thick, tall);
        else if (place >= 0) ctx.fillRect(x + inset + lapped - thick / 2, y + inset + from, thick, tall);
      });
    } else ctx.fillRect(x + inset + now - thick / 2, y + inset, thick, picture.height);
  }
  {
    // The numbers so far, a tile each: its name, the number in its own color, and a bar for how much of its scale.
    const [x, y, w, h] = places.stats, stats = data.sofar[index], side = value => value > 0 ? 'R' : 'L';
    const tiles = [
      ['analysisPeak', Math.round(stats.peak), '°', analysisAngleColor(stats.peak), stats.peak / 90],
      ['analysisMean', Math.round(stats.mean), '°', analysisAngleColor(stats.mean), stats.mean / 90],
      ['analysisShare', Math.round(stats.share * 100), '%', '#35d3ae', stats.share],
      stats.hold ? ['analysisHold', stats.hold.seconds.toFixed(1), 's', analysisAngleColor(stats.hold.mean),
        stats.hold.seconds / data.duration, `${side(stats.hold.side)} ${Math.round(stats.hold.mean)}°`]
        : ['analysisHold', '–', '', '#66727d', 0],
      ['analysisSwitches', stats.switches, '', '#7fb2ff', stats.switches / Math.max(1, data.duration / 3)],
      ['analysisTop', Math.round(stats.top), 'km/h', '#ffb347', stats.top / Math.max(1, data.stats.top)],
    ];
    const columns = wide ? 2 : 3, rows = tiles.length / columns, tw = (w - gap * (columns - 1)) / columns, th = (h - gap * (rows - 1)) / rows;
    tiles.forEach(([name, number, of, tone, share, more = ''], i) => {
      const tx = x + (tw + gap) * (i % columns), ty = y + (th + gap) * Math.floor(i / columns);
      panel([tx, ty, tw, th], text(name));
      const size = Math.min(th * .42, tw * .26);
      ctx.fillStyle = tone;
      ctx.textAlign = 'left';
      ctx.font = `italic 800 ${size}px ${sans}`;
      ctx.fillText(String(number), tx + 10 * unit, ty + th * .58);
      const past = ctx.measureText(String(number)).width;
      ctx.font = `700 ${size * .42}px ${sans}`;
      ctx.fillText(of, tx + 13 * unit + past, ty + th * .64);
      if (more) {
        ctx.fillStyle = '#d5dbe0';
        ctx.textAlign = 'right';
        ctx.font = `600 ${label}px ${mono}`;
        ctx.fillText(more, tx + tw - 10 * unit, ty + th * .64);
      }
      const bar = Math.max(2, 4 * unit);
      ctx.fillStyle = '#ffffff1c';
      ctx.fillRect(tx + 10 * unit, ty + th - bar - 8 * unit, tw - 20 * unit, bar);
      ctx.fillStyle = tone;
      ctx.fillRect(tx + 10 * unit, ty + th - bar - 8 * unit, (tw - 20 * unit) * Math.max(0, Math.min(1, share || 0)), bar);
    });
  }
  ctx.restore();
}

// The laptop's screen, laid over the garage. `time` tells the moment of the drive, `seek` goes to one.
function createAnalysisScreen({ stage, node, button, viewer, clock, source, turned, closed }) {
  const driveStart = () => source().start;
  const screen = node('section', stage, 'driveAnalysis');
  screen.hidden = true;
  screen.setAttribute('role', 'dialog');
  screen.setAttribute('aria-modal', 'true');
  const head = node('header', screen, 'anHead');
  node('strong', head, '', 'analysisTitle');
  const clockText = node('span', head, 'anTime');
  const play = button(head, 'anPlay', null, () => clock.paused ? clock.play().catch(() => {}) : clock.pause());
  button(head, 'anClose', 'analysisClose', () => close());
  const grid = node('div', screen, 'anGrid');
  const panel = (name, key) => {
    const made = node('div', grid, `anPanel ${name}`);
    if (key) node('span', made, 'anLabel', key);
    return made;
  };
  // The footage plays in a video of its own, kept at the moment of the garage's clock, which only keeps the time.
  const footagePanel = panel('footage'), footageName = node('span', footagePanel, 'anLabel', 'analysisFootage');
  const footage = node('video', footagePanel, '');
  Object.assign(footage, { muted: true, playsInline: true, preload: 'auto' });
  footage.setAttribute('playsinline', '');
  // In the garage the view from its drone is shown in place of the footage: the same picture for every drive, with
  // its video or without.
  const live = Object.assign(node('canvas', footagePanel, 'anLive'), { width: 320, height: 180, hidden: true });
  let filmed = true, liveAt = 0, liveCost = 0;
  const seat = node('canvas', panel('seat', 'analysisSeat'), '');
  // Where the view from the seat cannot be drawn, the footage takes the seat's place too.
  const seated = typeof viewer.drawSeatTo === 'function';
  grid.classList.toggle('noSeat', !seated);
  const linePanel = panel('line', 'analysisLine'), map = node('canvas', linePanel, '');
  // What the two arrows on the car are.
  const legend = node('span', linePanel, 'anLegend');
  for (const [key, color] of [['analysisWay', analysisWayColor], ['analysisNose', analysisNoseColor]]) {
    node('i', legend, '').style.background = color;
    node('span', legend, '', key);
  }
  const dialPanel = panel('dial', 'analysisAngle'), dial = node('canvas', dialPanel, '');
  const reading = node('div', dialPanel, 'anReading'), angleText = node('b', reading, ''), sideText = node('i', reading, '');
  const speedText = node('div', dialPanel, 'anSpeed');
  const graphPanel = panel('graph', 'analysisGraph'), graph = node('canvas', graphPanel, '');
  // A drive with laps shows them over each other, with the whole drive small under each. `stacked` says so.
  let stacked = false;
  const tools = node('div', graphPanel, 'anTools');
  // What the two strong lines are, while the laps lie over each other.
  const key = node('span', tools, 'anKey'), ownKey = node('span', key, ''), nowKey = node('span', key, '');
  node('i', ownKey, '').style.background = '#f4f6f7';
  node('span', ownKey, '', 'analysisOwn');
  node('i', nowKey, '').style.background = analysisNowColor;
  const nowName = node('span', nowKey, '');
  key.hidden = true;
  const spotButtons = node('span', tools, 'anSpots');
  // What stands out of the drive, each number in a tile of its own: large, in the color of what it tells, over a bar
  // that shows how much of its scale it fills.
  const stats = node('div', panel('stats'), 'anStats');
  const stat = key => {
    const tile = node('div', stats, 'anStat');
    node('span', tile, '', key);
    const value = node('b', tile, ''), unit = node('small', tile, ''), note = node('em', tile, '');
    node('i', tile, '');
    return (number, of, tone, share, more = '') => {
      value.textContent = number;
      unit.textContent = of;
      note.textContent = more;
      tile.style.setProperty('--tone', tone);
      tile.style.setProperty('--fill', String(Math.max(0, Math.min(1, share))));
    };
  };
  const peak = stat('analysisPeak'), mean = stat('analysisMean'), share = stat('analysisShare'), hold = stat('analysisHold'),
    switched = stat('analysisSwitches'), top = stat('analysisTop');
  Object.assign(seat, { width: 320, height: 180 });

  let scrubWhole = true;
  let running = false;
  let data = null, laps = null, overlay = null, drawn = null, frame = null, shown, seatAt = 0, seatCost = 0, sized = '';
  const pixels = () => Math.min(2, globalThis.devicePixelRatio || 1);
  // A canvas as sharp as the screen, whatever size the layout gives it.
  function fit(canvas) {
    const width = Math.round(canvas.clientWidth * pixels()), height = Math.round(canvas.clientHeight * pixels());
    if (width && height && (canvas.width !== width || canvas.height !== height)) Object.assign(canvas, { width, height });
    return `${canvas.width}x${canvas.height}`;
  }
  const seconds = time => `${Math.floor(time / 60)}:${(time % 60).toFixed(1).padStart(4, '0')}`;
  const driveTime = () => Math.max(0, Math.min(data.duration, clock.currentTime - driveStart()));

  // The numbers of the drive up to the moment shown: they grow as it runs, and at its end are those of the whole drive.
  function showStats(stats) {
    const side = value => value > 0 ? 'R' : 'L';
    peak(Math.round(stats.peak), '°', analysisAngleColor(stats.peak), stats.peak / 90, stats.peak ? seconds(stats.peakAt) : '');
    mean(Math.round(stats.mean), '°', analysisAngleColor(stats.mean), stats.mean / 90);
    share(Math.round(stats.share * 100), '%', '#35d3ae', stats.share);
    if (stats.hold) {
      hold(stats.hold.seconds.toFixed(1), 's', analysisAngleColor(stats.hold.mean), stats.hold.seconds / data.duration,
        `${side(stats.hold.side)} ${Math.round(stats.hold.mean)}°`);
    } else hold('–', '', '#66727d', 0);
    // A change of side every three seconds fills the bar.
    switched(stats.switches, '', '#7fb2ff', stats.switches / Math.max(1, data.duration / 3));
    top(Math.round(stats.top), 'km/h', '#ffb347', stats.top / Math.max(1, data.stats.top));
  }

  function paint() {
    frame = requestAnimationFrame(paint);
    if (!data) return;
    // The drive goes round again by itself: at its end, while it runs, it starts over. One that was stopped, or was
    // moved to its end by hand, stays where it is.
    const over = clock.ended || clock.currentTime - driveStart() >= data.duration - .04;
    if (over && (clock.ended ? running : !clock.paused) && scrub === null) {
      clock.currentTime = driveStart();
      clock.play().catch(() => {});
    }
    running = !clock.paused;
    const time = driveTime(), now = performance.now(), lap = stacked && overlay ? analysisLapAt(laps, time) : -1;
    const size = [map, dial, graph].map(fit).join(' ') + ` ${stacked} ${lap}`;
    const state = `${time.toFixed(3)} ${clock.paused}`;
    if (size !== sized) {
      // The whole drive is painted once for each size, and kept.
      drawn = Object.assign(document.createElement('canvas'), { width: graph.width, height: graph.height });
      if (stacked && overlay) paintAnalysisOverlay(drawn.getContext('2d'), drawn.width, drawn.height, data, laps, overlay, lap);
      else paintAnalysisGraph(drawn.getContext('2d'), drawn.width, drawn.height, data, laps);
      key.hidden = !(stacked && overlay);
      // The names of the lines stand where the panel's own name stood.
      graphPanel.classList.toggle('stacked', !key.hidden);
      nowKey.hidden = lap < 0;
      nowName.textContent = lap < 0 ? '' : `LAP ${lap + 1}`;
      sized = size;
      shown = null;
    }
    // The footage follows the clock: it runs while the clock runs, and is set right where it has drifted off.
    if (filmed) {
      if (Math.abs(footage.currentTime - clock.currentTime) > (clock.paused ? .02 : .25)) footage.currentTime = clock.currentTime;
      if (footage.playbackRate !== clock.playbackRate) footage.playbackRate = clock.playbackRate;
      if (clock.paused !== footage.paused) clock.paused ? footage.pause() : footage.play().catch(() => {});
    }
    if (state === shown) return;
    shown = state;
    const index = analysisIndexAt(data, time), angle = data.angle[index], speed = data.speed[index];
    showStats(data.sofar[index]);
    // The seat is a second picture of the whole scene. It keeps the pace of the footage where a picture is quick to
    // draw, and half of it where one takes long, so that the rest of the screen is not held up.
    if (seated && (clock.paused || now - seatAt > 1000 / (seatCost > 12 ? 15 : 30) - 4)) {
      seatAt = now;
      viewer.drawSeatTo(seat.getContext('2d'), time);
      seatCost += (performance.now() - now - seatCost) * .2;
    }
    // The drone's view is one more picture of the whole scene, and keeps its pace the way the seat does.
    if (!filmed && (clock.paused || now - liveAt > 1000 / (liveCost > 12 ? 15 : 30) - 4)) {
      liveAt = now;
      const began = performance.now();
      viewer.drawDroneTo(live.getContext('2d'), time);
      liveCost += (performance.now() - began - liveCost) * .2;
    }
    paintAnalysisMap(map.getContext('2d'), map.width, map.height, data, index, laps, overlay, laps);
    paintAnalysisDial(dial.getContext('2d'), dial.width, dial.height, angle);
    // Over each other, the mark stands where on the course the car is; before and after the laps there is none.
    const pen = graph.getContext('2d'), x = time / data.duration * graph.width, wide = 1.5 * pixels();
    pen.clearRect(0, 0, graph.width, graph.height);
    pen.drawImage(drawn, 0, 0);
    pen.fillStyle = '#f4f6f7';
    if (stacked && overlay) {
      // Two marks: where on the course the car is, in the graphs of the laps (none before and after the laps), and
      // the moment, in the graphs of the whole drive.
      const place = analysisPlaceAt(overlay, laps, time), round = place / (overlay.count - 1) * graph.width;
      analysisGraphRows(graph.height).forEach(([top, tall], row) => {
        if (row % 2) pen.fillRect(Math.round(x) - wide / 2, top, wide, tall);
        else if (place >= 0) pen.fillRect(Math.round(round) - wide / 2, top, wide, tall);
      });
    } else pen.fillRect(Math.round(x) - wide / 2, 0, wide, graph.height);
    angleText.textContent = angle === null ? '–' : `${Math.round(Math.abs(angle))}°`;
    angleText.style.color = analysisAngleColor(angle);
    sideText.textContent = angle === null || Math.abs(angle) < 1 ? '' : angle > 0 ? 'R' : 'L';
    speedText.textContent = speed === null ? '– km/h' : `${Math.round(speed)} km/h`;
    clockText.textContent = `${seconds(time)} / ${seconds(data.duration)}`;
    play.textContent = clock.paused ? '▶' : '❚❚';
    play.setAttribute('aria-label', uiText(clock.paused ? 'analysisPlay' : 'analysisPause'));
  }

  // A finger along the graph goes through the drive.
  let scrub = null;
  function seek(event) {
    const box = graph.getBoundingClientRect();
    const along = turned() ? (event.clientY - box.top) / box.height : (event.clientX - box.left) / box.width;
    const share = Math.max(0, Math.min(1, along));
    if (event.type === 'pointerdown') {
      // Which graph the finger came down on decides what it moves through, until it is lifted.
      const [down, tall] = turned() ? [box.right - event.clientX, box.width] : [event.clientY - box.top, box.height];
      const row = analysisGraphRows(tall).findIndex(([top, high]) => down < top + high);
      scrubWhole = !(stacked && overlay) || row % 2 === 1;
    }
    if (scrubWhole) return clock.currentTime = driveStart() + share * data.duration;
    // Over each other, the finger goes round the course in the lap that is being driven.
    const lap = overlay.laps[Math.max(0, analysisLapAt(laps, driveTime()))], time = lap.t[Math.round(share * (overlay.count - 1))];
    if (time !== null) clock.currentTime = driveStart() + time;
  }
  // A button for each place where the laps differ most: it goes there, in the lap that differs most.
  function showSpots() {
    spotButtons.replaceChildren();
    for (const [n, spot] of (overlay?.spots ?? []).entries()) {
      const go = button(spotButtons, 'anSpot', null, () => {
        const time = overlay.laps[spot.lap].t[spot.at];
        if (time !== null) clock.currentTime = driveStart() + time;
      });
      node('b', go, '').textContent = String(n + 1);
      node('span', go, '').textContent = `±${Math.round(spot.degrees)}°`;
      go.title = uiText('analysisSpot');
    }
  }
  graph.onpointerdown = event => {
    if (!data || event.button !== 0) return;
    scrub = event.pointerId;
    graph.setPointerCapture?.(scrub);
    seek(event);
  };
  graph.onpointermove = event => { if (scrub === event.pointerId) seek(event); };
  graph.onpointerup = graph.onpointercancel = event => { if (scrub === event.pointerId) scrub = null; };

  function close() {
    if (screen.hidden) return;
    screen.hidden = true;
    footage.pause();
    if (frame !== null) cancelAnimationFrame(frame);
    frame = scrub = null;
    stage.classList.remove('readingDrive');
    for (const child of stage.children) if (child !== screen) child.inert = false;
    closed?.();
  }
  return {
    get open() { return !screen.hidden; },
    show() {
      const course = viewer.course;
      if (!course || !screen.hidden) return;
      // The numbers are worked out when the screen is opened: the drive may have been read again since.
      data = analyzeDrive(course);
      laps = findDriveLaps(data);
      overlay = overlayDriveLaps(data, laps);
      stacked = Boolean(overlay);
      showSpots();
      const { url } = source();
      // In the garage the picture beside the seat is always the drone's. Only where there is no garage to fly in, with
      // a finished video, is it the footage.
      filmed = typeof viewer.drawDroneTo !== 'function';
      footage.hidden = !filmed;
      live.hidden = filmed;
      setUiText(footageName, filmed ? 'analysisFootage' : 'replayDrone');
      footageName.dataset.i18n = filmed ? 'analysisFootage' : 'replayDrone';
      if (filmed && footage.dataset.url !== url) {
        footage.dataset.url = url;
        footage.src = url;
      }
      sized = '';
      shown = null;
      screen.hidden = false;
      stage.classList.add('readingDrive');
      for (const child of stage.children) if (child !== screen) child.inert = true;
      frame = requestAnimationFrame(paint);
    },
    close,
  };
}
