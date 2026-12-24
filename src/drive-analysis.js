// The drive in numbers, as the laptop in the garage shows it: the angle the car is held at, its speed and its line,
// each against the time of the drive, beside the footage and the view from the seat.

// From this angle on the car counts as drifting, in degrees.
const analysisDriftFrom = 10;

// The drive sampled at even steps. The angle is in degrees between where the car points and where it goes: positive
// with the nose to the right of its way. Speed is in km/h at the scale the meter uses. Both are null where the car
// was not followed.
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

  // What stands out of the whole drive.
  let peak = 0, peakAt = 0, sum = 0, drifting = 0, followed = 0, top = 0, side = 0, lastAt = null;
  const switches = [];
  let run = null, hold = null;
  for (let i = 0; i < count; i++) {
    const a = angle[i];
    if (a === null) {
      run = null;
      continue;
    }
    followed++;
    if (speed[i] > top) top = speed[i];
    const size = Math.abs(a);
    if (size > peak) [peak, peakAt] = [size, times[i]];
    if (size < analysisDriftFrom) {
      run = null;
      continue;
    }
    drifting++;
    sum += size;
    const now = Math.sign(a);
    // From one side to the other: when it went through, and how long that took from drift to drift.
    if (side && now !== side) switches.push({ t: (lastAt + times[i]) / 2, took: times[i] - lastAt, to: now });
    if (!run || run.side !== now) run = { side: now, from: times[i], to: times[i], sum: 0, count: 0 };
    run.to = times[i];
    run.sum += size;
    run.count++;
    if (!hold || run.to - run.from > hold.to - hold.from) hold = run;
    side = now;
    lastAt = times[i];
  }
  const known = values => values.filter(value => value !== null);
  const xs = known(x), zs = known(z);
  return {
    duration: course.duration, step, times, x, z, heading, travel, angle, speed, switches,
    bounds: xs.length ? { left: Math.min(...xs), right: Math.max(...xs), far: Math.min(...zs), close: Math.max(...zs) } : null,
    stats: {
      peak, peakAt, top, mean: drifting ? sum / drifting : 0, share: followed ? drifting / followed : 0,
      hold: hold && { from: hold.from, seconds: hold.to - hold.from, mean: hold.sum / hold.count, side: hold.side },
    },
  };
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
  let best = null;
  for (let at = 0; at < count; at += 3) {
    if (!moving[at]) continue;
    const passes = crossings(at);
    if (passes.length < 2) continue;
    const laps = passes.slice(1).map((time, i) => time - passes[i]), mean = laps.reduce((sum, lap) => sum + lap, 0) / laps.length;
    const uneven = Math.sqrt(laps.reduce((sum, lap) => sum + (lap - mean) ** 2, 0) / laps.length) / mean;
    const rank = passes.length - uneven * 4;
    if (!best || rank > best.rank) best = { rank, uneven, passes, gate: { x: x[at], z: z[at], way: way[at] } };
  }
  // Laps that differ by half are not laps of one course.
  if (!best || best.uneven > .3) return null;
  const laps = best.passes.slice(1).map((to, i) => ({ from: best.passes[i], to, seconds: to - best.passes[i] }));
  const fastest = laps.reduce((least, lap, i) => lap.seconds < laps[least].seconds ? i : least, 0);
  return { gate: best.gate, passes: best.passes, laps, fastest };
}

// Which lap a moment is in: 0 for the first, -1 before the line is first crossed or after it is crossed last.
function analysisLapAt(laps, time) {
  return laps ? laps.laps.findIndex(lap => time >= lap.from && time < lap.to) : -1;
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

// A color for how far the car is turned: grey while it grips, then teal, amber and red as the angle grows.
function analysisAngleColor(degrees) {
  const size = Math.abs(degrees ?? 0);
  return size < analysisDriftFrom ? '#66727d' : size < 30 ? '#35d3ae' : size < 50 ? '#ffb347' : '#ff5c4f';
}

// The line of the drive from above, colored by the angle, with the car where it is now.
function paintAnalysisMap(ctx, width, height, data, index, laps = null) {
  ctx.clearRect(0, 0, width, height);
  if (!data.bounds) return;
  const { left, right, far, close } = data.bounds, pad = Math.min(width, height) * .1;
  const unit = Math.min((width - pad * 2) / Math.max(.5, right - left), (height - pad * 2) / Math.max(.5, close - far));
  const px = value => width / 2 + (value - (left + right) / 2) * unit, py = value => height / 2 + (value - (far + close) / 2) * unit;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(2, Math.min(width, height) * .014);
  const now = laps ? analysisLapAt(laps, data.times[index]) : -1;
  // By laps, the lap that is being driven lies over the others, which are thinner.
  for (const front of laps ? [false, true] : [true]) {
    for (let i = 1; i < data.times.length; i++) {
      if (data.x[i] === null || data.x[i - 1] === null) continue;
      const lap = laps ? analysisLapAt(laps, data.times[i]) : -1;
      if (laps && (lap === now && lap >= 0) !== front) continue;
      ctx.strokeStyle = laps ? analysisLapColor(laps, lap, now) : analysisAngleColor(data.angle[i]);
      // What is still to come is fainter, so that the way it has gone can be read.
      ctx.globalAlpha = laps ? front ? i <= index ? 1 : .45 : .6 : i <= index ? 1 : .38;
      ctx.lineWidth = Math.max(2, Math.min(width, height) * .014) * (laps && !front ? .6 : 1);
      ctx.beginPath();
      ctx.moveTo(px(data.x[i - 1]), py(data.z[i - 1]));
      ctx.lineTo(px(data.x[i]), py(data.z[i]));
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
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
  if (data.x[index] === null) return;
  // The car, as long as a car is on this map, pointing where it points.
  ctx.save();
  ctx.translate(px(data.x[index]), py(data.z[index]));
  ctx.rotate(data.heading[index]);
  const long = Math.max(unit, Math.min(width, height) * .09), wide = long * .46;
  ctx.fillStyle = '#f4f6f7';
  ctx.strokeStyle = '#0c1115';
  ctx.lineWidth = Math.max(1, long * .07);
  ctx.beginPath();
  ctx.roundRect?.(-long / 2, -wide / 2, long, wide, wide * .28) ?? ctx.rect(-long / 2, -wide / 2, long, wide);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#0c1115';
  ctx.fillRect(long * .12, -wide * .36, long * .2, wide * .72);
  ctx.restore();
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
  const split = height * .64, most = Math.max(60, Math.ceil(data.stats.peak / 10) * 10), fast = Math.max(1, data.stats.top);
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
    const pen = kept.strip.getContext('2d'), most = Math.max(60, data.stats.peak), middle = 15;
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
  const footage = node('video', panel('footage', 'analysisFootage'), '');
  Object.assign(footage, { muted: true, playsInline: true, preload: 'auto' });
  footage.setAttribute('playsinline', '');
  const seat = node('canvas', panel('seat', 'analysisSeat'), '');
  const linePanel = panel('line', 'analysisLine'), map = node('canvas', linePanel, '');
  // The line is colored by the angle, or by the lap where the drive goes round.
  let byLap = false;
  const lapSwitch = button(linePanel, 'anLaps', 'analysisByLap', () => {
    byLap = !byLap;
    lapSwitch.setAttribute('aria-pressed', String(byLap));
    shown = null;
  });
  lapSwitch.setAttribute('aria-pressed', 'false');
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

  let data = null, laps = null, drawn = null, frame = null, shown, seatAt = 0, sized = '';
  const pixels = () => Math.min(2, globalThis.devicePixelRatio || 1);
  // A canvas as sharp as the screen, whatever size the layout gives it.
  function fit(canvas) {
    const width = Math.round(canvas.clientWidth * pixels()), height = Math.round(canvas.clientHeight * pixels());
    if (width && height && (canvas.width !== width || canvas.height !== height)) Object.assign(canvas, { width, height });
    return `${canvas.width}x${canvas.height}`;
  }
  const seconds = time => `${Math.floor(time / 60)}:${(time % 60).toFixed(1).padStart(4, '0')}`;
  const driveTime = () => Math.max(0, Math.min(data.duration, clock.currentTime - driveStart()));

  function showStats() {
    const { stats } = data, side = value => value > 0 ? 'R' : 'L';
    peak(Math.round(stats.peak), '°', analysisAngleColor(stats.peak), stats.peak / 90, seconds(stats.peakAt));
    mean(Math.round(stats.mean), '°', analysisAngleColor(stats.mean), stats.mean / 90);
    share(Math.round(stats.share * 100), '%', '#35d3ae', stats.share);
    if (stats.hold) {
      hold(stats.hold.seconds.toFixed(1), 's', analysisAngleColor(stats.hold.mean), stats.hold.seconds / data.duration,
        `${side(stats.hold.side)} ${Math.round(stats.hold.mean)}°`);
    } else hold('–', '', '#66727d', 0);
    // A change of side every three seconds fills the bar.
    switched(data.switches.length, '', '#7fb2ff', data.switches.length / Math.max(1, data.duration / 3));
    top(Math.round(stats.top), 'km/h', '#ffb347', 1);
  }

  function paint() {
    frame = requestAnimationFrame(paint);
    if (!data) return;
    const size = [map, dial, graph].map(fit).join(' '), time = driveTime(), now = performance.now();
    const state = `${time.toFixed(3)} ${clock.paused}`;
    if (size !== sized) {
      // The whole drive is painted once for each size, and kept.
      drawn = Object.assign(document.createElement('canvas'), { width: graph.width, height: graph.height });
      paintAnalysisGraph(drawn.getContext('2d'), drawn.width, drawn.height, data, laps);
      sized = size;
      shown = null;
    }
    // The footage follows the clock: it runs while the clock runs, and is set right where it has drifted off.
    if (Math.abs(footage.currentTime - clock.currentTime) > (clock.paused ? .02 : .25)) footage.currentTime = clock.currentTime;
    if (footage.playbackRate !== clock.playbackRate) footage.playbackRate = clock.playbackRate;
    if (clock.paused !== footage.paused) clock.paused ? footage.pause() : footage.play().catch(() => {});
    if (state === shown) return;
    shown = state;
    const index = analysisIndexAt(data, time), angle = data.angle[index], speed = data.speed[index];
    // The seat is a second picture of the whole scene: small, and a few times a second while the drive runs.
    if (clock.paused || now - seatAt > 1000 / 15 - 4) {
      seatAt = now;
      viewer.drawSeatTo(seat.getContext('2d'), time);
    }
    paintAnalysisMap(map.getContext('2d'), map.width, map.height, data, index, byLap ? laps : null);
    paintAnalysisDial(dial.getContext('2d'), dial.width, dial.height, angle);
    const pen = graph.getContext('2d'), x = time / data.duration * graph.width;
    pen.clearRect(0, 0, graph.width, graph.height);
    pen.drawImage(drawn, 0, 0);
    pen.fillStyle = '#f4f6f7';
    pen.fillRect(Math.round(x) - .75 * pixels(), 0, 1.5 * pixels(), graph.height);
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
    clock.currentTime = driveStart() + Math.max(0, Math.min(1, along)) * data.duration;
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
      lapSwitch.hidden = !laps;
      if (!laps) byLap = false;
      lapSwitch.setAttribute('aria-pressed', String(byLap));
      const { url } = source();
      if (footage.dataset.url !== url) {
        footage.dataset.url = url;
        footage.src = url;
      }
      showStats();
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
