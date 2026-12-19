const replayGap = .45;
const replayRadians = Math.PI / 180;
const defaultReplayPaint = ['rgb(37, 89, 83)', 'rgb(46, 102, 94)', 'rgb(33, 72, 66)', 'rgb(42, 104, 96)', 'rgb(83, 135, 123)'];

function replayPaintPalette(canvas) {
  if (!canvas?.width || !canvas.height) return defaultReplayPaint;
  let pixels;
  try {
    pixels = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data;
  } catch {
    return defaultReplayPaint;
  }
  if (!pixels) return defaultReplayPaint;

  const hueCount = 18;
  const hues = Array.from({ length: hueCount }, () => ({ count: 0, red: 0, green: 0, blue: 0 }));
  const shades = new Uint32Array(256);
  let visible = 0, neutral = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 192) continue;
    const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
    const light = Math.max(r, g, b), chroma = light - Math.min(r, g, b);
    visible++;
    if (light < 58 || chroma < Math.max(22, light * .24)) {
      shades[Math.round(.2126 * r + .7152 * g + .0722 * b)]++;
      neutral++;
      continue;
    }
    const hue = light === r ? (g - b) / chroma : light === g ? 2 + (b - r) / chroma : 4 + (r - g) / chroma;
    const group = hues[(Math.round(hue * hueCount / 6) + hueCount) % hueCount];
    group.count++;
    group.red += r;
    group.green += g;
    group.blue += b;
  }
  if (!visible) return defaultReplayPaint;

  let paint = null, strongest = 0;
  for (let i = 0; i < hues.length; i++) {
    const previous = hues[(i + hueCount - 1) % hueCount], current = hues[i], next = hues[(i + 1) % hueCount];
    const count = previous.count + current.count + next.count;
    if (count <= strongest) continue;
    strongest = count;
    paint = ['red', 'green', 'blue'].map(channel => (previous[channel] + current[channel] + next[channel]) / count);
  }
  if (!paint || (strongest < visible * .18 && neutral >= visible * .35)) {
    // For monochrome bodies, pick a brighter percentile so windows and tires do not dominate.
    let remaining = Math.ceil(neutral * .65);
    const light = shades.findIndex(count => (remaining -= count) <= 0);
    paint = [light, light, light];
  }
  return [.84, .96, .70, .90, 1.08].map(shade =>
    `rgb(${paint.map(channel => Math.min(255, Math.round(channel * shade))).join(', ')})`);
}

// Where the tracking loses the car, at the edge of the picture or once it has stopped, it finds something else for a
// frame or a few and the car seems to leap there. A step no car could take, most of a car length at once and far
// faster than this one ever drove, marks such a place. What was found only for a moment is left out where the car
// leapt there and back, or where nothing was found before or after it, so that the car waits where it was instead of
// jumping. A leap onward from which the car drives on is the wavering of where it was found, and stays.
function dropReplayLeaps(points) {
  const driven = points.slice(1).map((point, i) => ({ elapsed: point.t - points[i].t, distance: Math.hypot(point.x - points[i].x, point.z - points[i].z) }))
    .filter(step => step.elapsed <= .12).map(step => step.distance / step.elapsed).sort((a, b) => a - b);
  if (driven.length < 20) return points;
  // The speed the car mostly keeps below, read low enough that the leaps themselves do not raise it.
  const limit = Math.max(12, 3 * driven[Math.floor(driven.length * .8)]);
  let kept = points;
  for (let pass = 0; pass < 8; pass++) {
    const step = i => {
      const x = kept[i].x - kept[i - 1].x, z = kept[i].z - kept[i - 1].z, elapsed = kept[i].t - kept[i - 1].t;
      const distance = Math.hypot(x, z);
      return { x, z, distance, lost: elapsed > replayGap, leap: distance >= .8 && distance / elapsed > limit };
    };
    const next = [];
    for (let start = 0, end; start < kept.length; start = end) {
      for (end = start + 1; end < kept.length && !step(end).lost && !step(end).leap; end++);
      const into = start > 0 ? step(start) : null, out = end < kept.length ? step(end) : null;
      const brief = kept[end - 1].t - kept[start].t < .3 && (into || out);
      const alone = !into || into.lost || !out || out.lost;
      const back = !alone && into.x * out.x + into.z * out.z < -.4 * into.distance * out.distance;
      if (!(brief && (alone || back))) next.push(...kept.slice(start, end));
    }
    if (next.length === kept.length) break;
    kept = next;
  }
  return kept;
}

function repairReplayPositions(points) {
  const steps = points.map((point, i) => {
    const previous = points[i - 1];
    const elapsed = point.t - previous?.t;
    if (!(elapsed > 0 && elapsed <= .12) || point.stopped || previous.stopped) return null;
    const x = point.x - previous.x, z = point.z - previous.z;
    const distance = Math.hypot(x, z);
    return { x, z, distance, speed: distance / elapsed };
  });
  const repaired = [];
  for (let i = 0; i < points.length; i++) {
    const from = points[i], approach = steps[i], jump = steps[i + 1];
    repaired.push(from);
    // Distances are in car lengths. A jump must be abrupt compared with the approach and exit.
    if (!approach || !steps[i - 1] || !jump || jump.distance < .55 ||
        jump.speed < 3 * Math.max(approach.speed, steps[i - 1].speed)) continue;

    for (let j = i + 2; points[j + 2] && points[j].t - from.t <= .82; j++) {
      const back = steps[j], exit = steps[j + 1], next = steps[j + 2];
      if (!back) break;
      if (!exit || !next || back.distance < .55 || back.speed < 3 * Math.max(exit.speed, next.speed) ||
          jump.x * back.x + jump.z * back.z > -.4 * jump.distance * back.distance) continue;

      const to = points[j], span = to.t - from.t;
      const plausibleDistance = .28 + span * 1.25 * Math.max(approach.speed, steps[i - 1].speed, exit.speed, next.speed);
      if (Math.hypot(to.x - from.x, to.z - from.z) > plausibleDistance) continue;

      if (span <= replayGap) {
        const before = points[i - 2], after = points[j + 2];
        const entering = span / (from.t - before.t), leaving = span / (after.t - to.t);
        for (let k = i + 1; k < j; k++) {
          const t = points[k].t, u = (t - from.t) / span, rest = 1 - u;
          const mix = u * u * (3 - 2 * u);
          const at = axis => from[axis] + (to[axis] - from[axis]) * mix +
            (from[axis] - before[axis]) * entering * u * rest * rest -
            (after[axis] - to[axis]) * leaving * u * u * rest;
          repaired.push({ t, x: at('x'), z: at('z'), heading: null, travel: null, axis: null });
        }
      }
      // Longer losses leave a gap in the replay path and in the analysis.
      i = j - 1;
      break;
    }
  }
  return repaired;
}

function mixReplayAngle(from, to, weight) {
  const delta = to - from;
  return from + Math.atan2(Math.sin(delta), Math.cos(delta)) * weight;
}

function fillReplayHeadings(points) {
  const anchors = points.filter(point => point.heading !== null);
  if (!anchors.length) return false;
  let next = 0;
  for (const point of points) {
    while (anchors[next] && anchors[next].t < point.t) next++;
    if (point.heading !== null) continue;
    const before = anchors[next - 1], after = anchors[next];
    point.heading = before && after && after.t - before.t <= replayGap
      ? mixReplayAngle(before.heading, after.heading, (point.t - before.t) / (after.t - before.t))
      : (before ?? after).heading;
  }
  return true;
}

function smoothReplayVibration(points, samples, angles, options) {
  const observed = samples.map(sample => sample.inferred ? null : sample.angle);
  const weights = new Float64Array(points.length);
  for (const [i, point] of points.entries()) {
    if (!Number.isFinite(observed[i])) continue;
    let start = i;
    while (start > 0 && Number.isFinite(observed[start - 1]) && point.t - points[start - 1].t <= .15 &&
        points[start].t - points[start - 1].t <= .12) start--;
    let positive = 0, negative = 0, reversals = 0, previousSide = 0;
    for (let j = start + 1; points[j] && points[j].t - point.t <= .15; j++) {
      if (!Number.isFinite(observed[j]) || points[j].t - points[j - 1].t > .12) break;
      const step = driftAngleDelta(observed[j], observed[j - 1]);
      if (Math.abs(step) < 2) continue;
      const side = Math.sign(step);
      if (previousSide && side !== previousSide) reversals++;
      positive += Math.max(0, step);
      negative += Math.max(0, -step);
      previousSide = side;
    }
    // A single cutback changes direction once. Vibration repeatedly swings both ways.
    const smaller = Math.min(positive, negative), larger = Math.max(positive, negative);
    if (reversals >= 2 && smaller >= Math.max(7, larger * .25)) weights[i] = 1;
  }
  let start = 0;
  for (let i = 0; i <= points.length; i++) {
    if (weights[i]) continue;
    if (i > start && points[i - 1].t - points[start].t < .06) weights.fill(0, start, i);
    start = i + 1;
  }
  if (!weights.some(Boolean)) return angles;

  // Taper the extra smoothing into the surrounding samples without crossing gaps.
  for (const direction of [1, -1]) {
    for (let i = direction === 1 ? 1 : points.length - 2; points[i]; i += direction) {
      const previous = i - direction;
      if (!Number.isFinite(observed[i]) || !Number.isFinite(observed[previous])) continue;
      weights[i] = Math.max(weights[i], weights[previous] - Math.abs(points[i].t - points[previous].t) / .10);
    }
  }
  const stronger = fitAngularSeries(points, samples, { ...options, stiffnessTime: .085 });
  return angles.map((angle, i) => weights[i] && Number.isFinite(angle) && Number.isFinite(stronger[i])
    ? angle + driftAngleDelta(stronger[i], angle) * weights[i] : angle);
}

// The direction of travel is read from positions a frame apart, so it wobbles by several degrees between frames and
// now and then jumps for a frame or two. The front is drawn from it, and a real car can do neither: drop the jumps,
// then ease the rest over about a quarter of a second. Angles are in degrees; null marks a moment without one.
function steadyReplayAngles(points, angles, spread) {
  const reach = .07;
  const turned = [];
  const joined = (i, j) => angles[i] !== null && angles[j] !== null && Math.abs(points[i].t - points[j].t) <= .14;
  for (const [i, angle] of angles.entries()) {
    turned.push(angle === null ? null
      : i > 0 && joined(i, i - 1) ? turned[i - 1] + driftAngleDelta((angle - turned[i - 1]) % 360, 0) : angle);
  }
  // Stay on one side of a break in the tracking: what happened during it is unknown.
  const side = (i, direction, within) => {
    const found = [];
    for (let j = i + direction; points[j] && joined(j, j - direction) && Math.abs(points[j].t - points[i].t) <= within; j += direction) {
      found.push(j);
    }
    return found;
  };
  // Looking equally far both ways keeps a steadily turning car where it was measured, also at the ends of a run.
  const steady = turned.map((angle, i) => {
    if (angle === null) return null;
    const before = side(i, -1, reach), after = side(i, 1, reach), each = Math.min(before.length, after.length);
    return [i, ...before.slice(0, each), ...after.slice(0, each)].map(j => turned[j]).sort((a, b) => a - b)[each];
  });
  return steady.map((angle, i) => {
    if (angle === null) return null;
    // The line through the neighbors, read at this moment.
    let n = 0, t1 = 0, t2 = 0, v0 = 0, v1 = 0;
    for (const j of [i, ...side(i, -1, spread * 3), ...side(i, 1, spread * 3)]) {
      const time = points[j].t - points[i].t, weight = Math.exp(-.5 * (time / spread) ** 2);
      n += weight;
      t1 += weight * time;
      t2 += weight * time * time;
      v0 += weight * steady[j];
      v1 += weight * time * steady[j];
    }
    const spreadOut = n * t2 - t1 * t1;
    return driftAngleDelta((spreadOut > 1e-9 ? (t2 * v0 - t1 * v1) / spreadOut : v0 / n) % 360, 0);
  });
}


// Where the path could not be fitted, as when the car stands still, the front read from the picture is on its own and
// often points the other way. The car keeps turning the way it was between the fitted moments on both sides, and holds
// its front where there is a fitted moment on one side only.
function bridgeReplayFronts(points, fronts, measured) {
  const known = fronts.map((front, i) => front === null ? null : i).filter(i => i !== null);
  let next = 0;
  return fronts.map((front, i) => {
    while (known[next] < i) next++;
    if (front !== null) return front;
    const before = known[next - 1], after = known[next];
    if (before === undefined && after === undefined) return measured(i);
    if (before === undefined || after === undefined) return fronts[before ?? after];
    const weight = (points[i].t - points[before].t) / (points[after].t - points[before].t);
    return fronts[before] + driftAngleDelta(fronts[after] % 360, fronts[before] % 360) * weight;
  });
}

function fitReplayReference(points, carLength) {
  const frames = points.map(point => ({ t: point.t, observation: {
    x: point.x * carLength, y: point.z * carLength, length: carLength, stopped: point.stopped,
  } }));
  const motion = frames.map((_, i) => fitObservedTrajectory(frames, i));
  const rates = motion.map(fit => fit ? (fit.vx * fit.ay - fit.vy * fit.ax) / (fit.vx ** 2 + fit.vy ** 2) : null);
  const reference = motion.map((fit, i) => {
    if (!fit) return null;
    let sum = Math.max(-8, Math.min(8, rates[i])), weight = 1;
    for (const direction of [-1, 1]) {
      for (let j = i + direction; j >= 0 && j < points.length; j += direction) {
        const span = Math.abs(points[j].t - points[i].t);
        if (span > .19 || points[j].stopped || Math.abs(points[j].t - points[j - direction].t) > .14) break;
        if (rates[j] === null) continue;
        const w = 1 - span / .19;
        sum += Math.max(-8, Math.min(8, rates[j])) * w;
        weight += w;
      }
    }
    const travel = toDegrees(Math.atan2(fit.vy, fit.vx));
    // A representative drift points into the turn. On straights and at an inflection the offset approaches zero.
    const bend = sum / weight;
    const drift = 34 * Math.max(-1, Math.min(1, bend / .9));
    return { travel, drift, bend, x: fit.x / carLength, z: fit.y / carLength };
  });
  // A centered fit cannot reach a clip edge. Extend the adjacent tangent only where the recorded
  // positions are continuous and move in the same direction.
  for (const direction of [1, -1]) {
    const start = direction === 1 ? reference.findIndex(Boolean) : reference.findLastIndex(Boolean);
    if (start < 0) break;
    const anchor = points[start], model = reference[start];
    for (let i = start - direction; points[i]; i -= direction) {
      const point = points[i], elapsed = point.t - anchor.t;
      if (point.stopped || Math.abs(elapsed) > .16 || Math.abs(point.t - points[i + direction].t) > .14) break;
      const dx = direction * (anchor.x - point.x), dz = direction * (anchor.z - point.z);
      if (Math.hypot(dx, dz) < .025 ||
          Math.abs(driftAngleDelta(toDegrees(Math.atan2(dz, dx)), model.travel)) > 38) break;
      reference[i] = { ...model, travel: model.travel + toDegrees(model.bend * elapsed), x: point.x, z: point.z,
        estimated: true };
    }
  }
  let left = -1;
  for (let i = 0; i < points.length; i++) {
    if (points[i].stopped || points[i].t - points[i - 1]?.t > .14) left = -1;
    if (!reference[i]) continue;
    if (left >= 0 && i > left + 1 && points[i].t - points[left].t <= .24) {
      const from = reference[left], to = reference[i];
      for (let j = left + 1; j < i; j++) {
        const fraction = (points[j].t - points[left].t) / (points[i].t - points[left].t);
        reference[j] = {
          travel: from.travel + driftAngleDelta(to.travel, from.travel) * fraction,
          drift: from.drift + (to.drift - from.drift) * fraction,
          x: points[j].x,
          z: points[j].z,
          estimated: true,
        };
      }
    }
    left = i;
  }
  const travelSamples = reference.map(model => ({ angle: model?.travel ?? null, inferred: !model || model.estimated }));
  const travel = smoothReplayVibration(points, travelSamples, travelSamples.map(sample => sample.angle),
    { key: 'angle', inferredWeight: .2 });
  const steady = steadyReplayAngles(points, travel.map((angle, i) => reference[i] ? angle : null), .08);
  for (const [i, model] of reference.entries()) {
    if (model) model.travel = steady[i];
  }
  return reference;
}

function replayAxisDistance(a, b) {
  const distance = Math.abs(driftAngleDelta(a, b));
  return Math.min(distance, 180 - distance);
}

function resolveReplayAxes(points, ideal, reference) {
  const measured = Array(points.length).fill(null);
  let run = [];

  function finishRun() {
    if (!run.length) return;
    const { cost } = run.at(-1);
    let side = Number(cost[1] < cost[0]);
    for (let i = run.length - 1; i >= 0; i--) {
      const { index, headings, preceding } = run[i];
      measured[index] = headings[side];
      side = preceding[side];
    }
    run = [];
  }

  for (const [index, point] of points.entries()) {
    const model = reference[index];
    if (!model || point.t - points[index - 1]?.t > .14) finishRun();
    if (!model || point.axis === null) continue;
    const before = points[index - 1], after = points[index + 1];
    if (Number.isFinite(before?.axis) && Number.isFinite(after?.axis) && after.t - before.t <= .16 &&
        replayAxisDistance(before.axis, after.axis) <= 18 &&
        replayAxisDistance(point.axis, before.axis) > 35 && replayAxisDistance(point.axis, after.axis) > 35) continue;

    if (run.length && point.t - points[run.at(-1).index].t > .24) finishRun();
    const previous = run.at(-1);
    const headings = [point.axis, driftAngleDelta(point.axis + 180, 0)];
    const expected = toDegrees(ideal[index].heading);
    const preceding = [];
    // Compare both ends of the same measured axis over the run. The path supplies a prior,
    // and an implausible jump from one frame to the next makes that sequence less likely.
    const cost = headings.map(heading => {
      const prior = Math.abs(driftAngleDelta(heading, expected)) * (model.estimated ? .5 : 1);
      if (!previous) return prior;
      const elapsed = point.t - points[previous.index].t;
      const allowed = 24 + 420 * elapsed;
      const transitions = previous.headings.map((front, side) => previous.cost[side] +
        Math.max(0, Math.abs(driftAngleDelta(heading, front)) - allowed) * 4);
      const side = Number(transitions[1] < transitions[0]);
      preceding.push(side);
      return prior + transitions[side];
    });
    run.push({ index, headings, preceding, cost });
  }
  finishRun();
  return measured;
}

function rejectRearFacingReplayRuns(points, reference, headings) {
  let start = 0, firstRear = -1, lastRear = -1;
  for (let i = 0; i <= points.length; i++) {
    const model = reference[i];
    const slip = model && Number.isFinite(headings[i]) ? driftAngleDelta(headings[i], model.travel) : null;
    const reliable = slip !== null && Math.abs(driftAngleDelta(slip, model.drift)) <= 45;
    if (!model || reliable || points[i].t - points[i - 1]?.t > .14) {
      if (firstRear >= 0) {
        // Once a backwards-facing excursion is found, discard the nearby entry and exit too.
        // Those samples can otherwise pull the smoothing through the same wrong half-turn.
        for (let j = start; j < i; j++) {
          if (points[j].t >= points[firstRear].t - .18 && points[j].t <= points[lastRear].t + .18) headings[j] = null;
        }
        firstRear = lastRear = -1;
      }
      start = !model || reliable ? i + 1 : i;
    }
    if (slip !== null && Math.abs(slip) >= 125) {
      if (firstRear < 0) firstRear = i;
      lastRear = i;
    }
  }
}




// Solves a symmetric system whose entries lie within two places of the diagonal.
function solveReplayBand(diagonal, first, second, right) {
  const n = diagonal.length, d = diagonal.slice(), a = first.slice(), b = second.slice(), x = right.slice();
  for (let i = 0; i < n; i++) {
    if (i >= 1) {
      a[i - 1] -= i >= 2 ? b[i - 2] * a[i - 2] : 0;
      a[i - 1] /= d[i - 1];
    }
    if (i >= 2) b[i - 2] /= d[i - 2];
    d[i] -= (i >= 1 ? a[i - 1] ** 2 * d[i - 1] : 0) + (i >= 2 ? b[i - 2] ** 2 * d[i - 2] : 0);
    x[i] -= (i >= 1 ? a[i - 1] * x[i - 1] : 0) + (i >= 2 ? b[i - 2] * x[i - 2] : 0);
  }
  for (let i = n - 1; i >= 0; i--) {
    x[i] = x[i] / d[i] - (i + 1 < n ? a[i] * x[i + 1] : 0) - (i + 2 < n ? b[i] * x[i + 2] : 0);
  }
  return x;
}

// The replay shows the drive as a clean drift that passes through what was read of it, and no longer follows every
// reading. This is the time over which the angle between the car and its path is evened out: the side the car leans
// to, how deep, and when it swings back all come from the readings, and the wavering in between does not.
const replayTurnTime = .18;
// The time over which the turning of the car's body itself is evened out.
const replayBodyTime = .14;

// The readings of the front are evidence, not the answer. Over each stretch of driving the drift angle taken is the one
// curve that stays closest to the readings while changing its swing as little as it can. A reading far from the curve
// pulls no harder than a near one, so a few misread frames cannot bend it, and a sharp change of swing costs little
// more than a gentle one, so a real flick from one side to the other is kept.
function settleReplayFronts(points, reference, measured) {
  const fronts = Array(points.length).fill(null);
  // How deep this driver drifts next to the representative drift: it sets the depth where nothing could be read.
  const deep = [], usual = [];
  for (const [i, model] of reference.entries()) {
    if (!model || measured[i] === null || Math.abs(model.drift) < 20) continue;
    deep.push(Math.abs(driftAngleDelta(measured[i] % 360, ((model.travel % 360) + 360) % 360)));
    usual.push(Math.abs(model.drift));
  }
  const middle = list => list.slice().sort((a, b) => a - b)[list.length >> 1];
  const depth = deep.length >= 10 ? Math.max(.6, Math.min(2.2, middle(deep) / middle(usual))) : 1;
  let start = -1;
  for (let i = 0; i <= points.length; i++) {
    const joined = i < points.length && reference[i] && start >= 0 && points[i].t - points[i - 1].t <= .14;
    if (joined) continue;
    if (start >= 0) settle(start, i);
    start = i < points.length && reference[i] ? i : -1;
  }
  return fronts;

  function settle(from, to) {
    const n = to - from;
    const guide = [], seen = Array(n).fill(null), path = [];
    for (let k = 0; k < n; k++) {
      const model = reference[from + k];
      path.push(k ? path[k - 1] + driftAngleDelta(model.travel % 360, path[k - 1] % 360) : model.travel);
      guide.push(path[k] + model.drift * depth);
    }
    // Follow the readings round, however many times the car turns, and keep the guide on the same turn.
    let last = -1, shift = 0;
    const shifts = Array(n).fill(null);
    for (let k = 0; k < n; k++) {
      if (measured[from + k] === null) continue;
      const near = last >= 0 && points[from + k].t - points[from + last].t <= replayGap
        ? seen[last] + guide[k] - guide[last] : guide[k] + shift;
      seen[k] = near + driftAngleDelta(measured[from + k] % 360, ((near % 360) + 360) % 360);
      shift = shifts[k] = 360 * Math.round((seen[k] - guide[k]) / 360);
      last = k;
    }
    for (let k = 0, held = shifts.find(value => value !== null) ?? 0; k < n; k++) {
      held = shifts[k] ?? held;
      guide[k] += held;
    }
    if (n < 3) {
      for (let k = 0; k < n; k++) fronts[from + k] = seen[k] ?? guide[k];
      return;
    }
    // From here on the angle is the one between the car and its path: that is what a drift holds steady.
    for (let k = 0; k < n; k++) {
      guide[k] -= path[k];
      if (seen[k] !== null) seen[k] -= path[k];
    }
    const time = k => points[from + k].t;
    const room = Array.from({ length: n }, (_, k) => ((time(Math.min(n - 1, k + 1)) - time(Math.max(0, k - 1))) /
      (Math.min(n - 1, k + 1) - Math.max(0, k - 1))));
    // Where nothing was read for a while the representative drift stands in, lightly.
    const lean = Array.from({ length: n }, (_, k) => {
      let gap = Infinity;
      for (let j = k; j >= 0 && time(k) - time(j) <= .3; j--) if (seen[j] !== null) { gap = time(k) - time(j); break; }
      for (let j = k; j < n && time(j) - time(k) <= .3; j++) if (seen[j] !== null) { gap = Math.min(gap, time(j) - time(k)); break; }
      return gap > .3 ? .25 : .01;
    });
    let answer = null;
    for (let pass = 0; pass < 12; pass++) {
      const diagonal = Array(n).fill(0), first = Array(n).fill(0), second = Array(n).fill(0), right = Array(n).fill(0);
      for (let k = 0; k < n; k++) {
        let trust = seen[k] === null ? 0 : 1, read = seen[k] ?? 0;
        if (trust && answer) {
          // What was read is the line of the car's body. Which end of it is the front was settled frame by frame,
          // before the drift around it was known: now that it is, the end nearer the drift is the front.
          read += 180 * Math.round((answer[k] - read) / 180);
          trust *= Math.min(1, 10 / Math.abs(answer[k] - read));
        }
        diagonal[k] = (trust + lean[k]) * room[k];
        right[k] = (trust * read + lean[k] * guide[k]) * room[k];
      }
      for (let k = 1; k < n - 1; k++) {
        const before = time(k) - time(k - 1), after = time(k + 1) - time(k);
        const c = [2 / (before * (before + after)), -2 / (before * after), 2 / (after * (before + after))];
        let stiff = replayTurnTime ** 4 * (before + after) / 2;
        if (answer) {
          const jerk = Math.abs(c[0] * answer[k - 1] + c[1] * answer[k] + c[2] * answer[k + 1]), free = 300;
          stiff *= free / (free + jerk);
        }
        // The body has weight of its own: where the path kinks, the car does not whip round with it.
        const heavy = replayBodyTime ** 4 * (before + after) / 2;
        const bend = c[0] * path[k - 1] + c[1] * path[k] + c[2] * path[k + 1];
        stiff += heavy;
        right[k - 1] -= heavy * c[0] * bend;
        right[k] -= heavy * c[1] * bend;
        right[k + 1] -= heavy * c[2] * bend;
        diagonal[k - 1] += stiff * c[0] * c[0];
        diagonal[k] += stiff * c[1] * c[1];
        diagonal[k + 1] += stiff * c[2] * c[2];
        first[k - 1] += stiff * c[0] * c[1];
        first[k] += stiff * c[1] * c[2];
        second[k - 1] += stiff * c[0] * c[2];
      }
      // Nothing says how the drift was changing where the driving starts and ends, so it is held level there.
      for (const k of [0, n - 2]) {
        const level = replayTurnTime ** 2 / (time(k + 1) - time(k));
        diagonal[k] += level;
        diagonal[k + 1] += level;
        first[k] -= level;
      }
      answer = solveReplayBand(diagonal, first, second, right);
    }
    for (let k = 0; k < n; k++) fronts[from + k] = answer[k] + path[k];
  }
}

function alignReplayToReference(points, ideal, reference) {
  const measured = resolveReplayAxes(points, ideal, reference);
  rejectRearFacingReplayRuns(points, reference, measured);
  const settled = settleReplayFronts(points, reference, measured);
  const readings = new Map();
  const fronts = bridgeReplayFronts(points, settled.map(front => front === null ? null : driftAngleDelta(((front % 360) + 360) % 360, 0)),
    i => toDegrees(points[i].heading ?? ideal[i].heading));
  const aligned = points.map((point, i) => {
    const model = reference[i];
    if (!model) return { ...point, travel: null, heading: fronts[i] * replayRadians };
    readings.set(point.t, { reference: driftAngleDelta(fronts[i], model.travel), inferred: measured[i] === null });
    return { ...point, x: model.x, z: model.z, travel: model.travel * replayRadians, heading: fronts[i] * replayRadians };
  });
  return { aligned, readings };
}

function replayCoursePath(points) {
  const path = [];
  let previous, lastLine;
  for (const point of points) {
    if (!previous || point.t - previous.t > replayGap) {
      if (lastLine && lastLine !== previous) path.push([lastLine, previous]);
      lastLine = point;
    } else if (Math.hypot(point.x - lastLine.x, point.z - lastLine.z) >= .22) {
      path.push([lastLine, point]);
      lastLine = point;
    }
    previous = point;
  }
  if (lastLine && lastLine !== previous) path.push([lastLine, previous]);
  return path;
}

function smoothReplayPositions(points) {
  return points.map((point, i) => {
    const before = points[i - 1], after = points[i + 1];
    if (!before || !after || point.stopped || before.stopped || after.stopped) return point;
    const entering = Math.atan2(point.z - before.z, point.x - before.x);
    const leaving = Math.atan2(after.z - point.z, after.x - point.x);
    const radius = Math.abs(mixReplayAngle(entering, leaving, 1) - entering) > .60 ? .11 : .20;
    const neighbors = [{ time: 0, x: 0, y: 0, weight: 1 }];
    for (const direction of [-1, 1]) {
      const start = neighbors.length;
      for (let j = i + direction; points[j]; j += direction) {
        const sample = points[j];
        const time = (sample.t - point.t) / radius;
        if (Math.abs(time) > 1 || sample.stopped || Math.abs(sample.t - points[j - direction].t) > .12) break;
        neighbors.push({ time, x: sample.x - point.x, y: sample.z - point.z, weight: 1 - .75 * Math.abs(time) });
      }
      if (neighbors.length - start < 2) return point;
    }
    const fit = fitTrajectoryPosition(neighbors);
    if (!fit) return point;
    const dx = fit.x.position, dz = fit.y.position;
    // Limit movement of each tracked point so a narrow corner keeps its shape.
    const influence = Math.min(1, .12 / Math.max(.12, Math.hypot(dx, dz)));
    return { ...point, x: point.x + dx * influence, z: point.z + dz * influence };
  });
}

function addReplayOnboardGaze(points) {
  const course = { points };
  const targets = points.map((point, i) => {
    const body = toDegrees(point.heading);
    // A drifting body already points into the bend, so a shorter lead leaves the eyes resting on the nose.
    const lookAhead = point.t + .85;
    let next = i;
    while (!point.stopped && points[next + 1] && points[next].t < lookAhead &&
        !points[next + 1].stopped && points[next + 1].t - points[next].t <= .18) next++;
    const lead = replayPoseAt(course, Math.min(lookAhead, points[next].t));
    const dx = lead.x - point.x, dz = lead.z - point.z;
    const distance = Math.hypot(dx, dz);
    const influence = Math.min(.90, Math.max(0, (distance - .15) / .65));
    const glance = driftAngleDelta(toDegrees(Math.atan2(dz, dx)), body);
    // In a tight reversal the distant target can cross behind the driver's seat.
    const forward = Math.min(1, Math.max(0, (170 - Math.abs(glance)) / 30));
    const angle = body + Math.max(-48, Math.min(48, glance)) * influence * forward;
    return { angle: driftAngleDelta(angle % 360, 0) };
  });
  const gaze = fitAngularSeries(points, targets, { key: 'angle', stiffnessTime: .19 });
  return points.map((point, i) => ({ ...point, gaze: gaze[i] * replayRadians }));
}

// Keep the tail in view even in a deep slide: past 35 degrees the angle eases toward a limit of 55.
// Closing again toward 180 degrees avoids a jump from one side to the other.
function limitReplaySlide(slide) {
  const size = Math.abs(slide);
  const eased = size <= 35 ? size : 35 + 20 * Math.tanh((size - 35) / 20);
  return Math.sign(slide) * eased * Math.min(1, (180 - size) / 60);
}

function addReplayFollow(points) {
  const course = { points };
  const window = .2;
  const targets = points.map(point => {
    const body = toDegrees(point.heading);
    const before = replayPoseAt(course, point.t - window), after = replayPoseAt(course, point.t + window);
    const dx = after.x - before.x, dz = after.z - before.z;
    const elapsed = Math.min(points.at(-1).t, point.t + window) - Math.max(points[0].t, point.t - window);
    if (point.stopped || before.gap || after.gap || !(elapsed > 0)) return { angle: driftAngleDelta(body, 0) };
    // A slow car has no reliable direction of travel, so the camera settles behind the body instead.
    const influence = Math.min(1, Math.max(0, (Math.hypot(dx, dz) / elapsed - .3) / .9));
    const slide = driftAngleDelta(toDegrees(Math.atan2(dz, dx)), body);
    const angle = body + limitReplaySlide(slide) * influence;
    return { angle: driftAngleDelta(angle % 360, 0) };
  });
  const follow = fitAngularSeries(points, targets, { key: 'angle', stiffnessTime: .16 });
  return points.map((point, i) => ({ ...point, follow: follow[i] * replayRadians }));
}

function addReplayChassis(points) {
  const course = { points };
  const window = .15;
  const loads = points.map(point => {
    const before = replayPoseAt(course, point.t - window), after = replayPoseAt(course, point.t + window);
    if (point.stopped || before.gap || after.gap || point.t - window < points[0].t || point.t + window > points.at(-1).t) return [0, 0];
    const ax = (after.x - 2 * point.x + before.x) / window ** 2, az = (after.z - 2 * point.z + before.z) / window ** 2;
    const cos = Math.cos(point.heading), sin = Math.sin(point.heading);
    return [az * cos - ax * sin, ax * cos + az * sin];
  });
  // The body leans away from the acceleration measured along the path, and the suspension softens sudden changes.
  const lean = (axis, limit) => fitAngularSeries(points,
    loads.map(load => ({ angle: limit * Math.tanh(load[axis] / 9) })), { key: 'angle', stiffnessTime: .08 });
  const roll = lean(0, 5), pitch = lean(1, 2.2);
  let distance = 0;
  return points.map((point, i) => {
    const from = points[i - 1];
    if (from && point.t - from.t <= replayGap) distance += Math.hypot(point.x - from.x, point.z - from.z);
    return { ...point, distance, roll: roll[i] * replayRadians, pitch: pitch[i] * replayRadians };
  });
}

// Seen at a slant, the top of the body lands on the floor farther from the camera than its wheels,
// so a car pointing toward or away from the camera measures too long. Return by how much.
function replayHeightStretch({ x, y, axis }, projection) {
  const image = projection?.toImage(x, y);
  const near = image && projection.toGround(image.x, image.y + 2), far = image && projection.toGround(image.x, image.y - 2);
  const left = image && projection.toGround(image.x - 2, image.y), right = image && projection.toGround(image.x + 2, image.y);
  if (!near || !far || !left || !right) return 1;
  const awayX = far.x - near.x, awayY = far.y - near.y;
  const depth = Math.hypot(awayX, awayY);
  const squash = depth / Math.hypot(right.x - left.x, right.y - left.y);
  const reach = Math.sqrt(Math.max(0, squash ** 2 - 1));
  const facing = Math.abs(Math.cos(axis * replayRadians) * awayX + Math.sin(axis * replayRadians) * awayY) / depth;
  const height = .15; // Of the bumpers and wing, in car lengths.
  return 1 + height * reach * facing;
}

// The unit length comes from the one frame where the car was selected, which can be well off.
// Take the size of the 3D car from how long the car measured over the whole drive instead.
function measureReplayCarScale(samples, carLength, projection) {
  const lengths = samples.map(sample => sample.angleObservation)
    .filter(seen => Number.isFinite(seen?.axis) && seen.aspectRatio >= 1.25 && seen.length > 0)
    .map(seen => seen.length / replayHeightStretch(seen, projection) / carLength).sort((a, b) => a - b);
  if (lengths.length < 15) return 1;
  return Math.max(.5, Math.min(1.5, Math.round(lengths[Math.floor(lengths.length / 2)] * 20) / 20));
}

function createReplayCourse(samples, projection, car, width, height, duration) {
  const { box, shape, heading } = car;
  const x = box.x + box.w / 2, y = box.y + box.h / 2;
  const origin = projection ? projection.toGround(x, y) : { x, y };
  if (!origin) return null;
  const half = shape.length / 2;
  const nose = projection?.toGround(x + Math.cos(heading) * half, y + Math.sin(heading) * half);
  const tail = projection?.toGround(x - Math.cos(heading) * half, y - Math.sin(heading) * half);
  const carLength = (car.groundRectangle?.usable && car.groundRectangle.length) ||
    (nose && tail ? Math.hypot(nose.x - tail.x, nose.y - tail.y) : shape.length);
  if (!(carLength > 0)) return null;

  // Real-time export has observations too. Correct those here without decoding the source again.
  const checkedImageRotation = samples.some(sample => 'replayAnalysis' in sample || 'replayHeading' in sample);
  const corrections = checkedImageRotation ? null :
    analyzeDriftDirections(samples.map(sample => ({ t: sample.t, observation: sample.angleObservation })));
  const sourcePoints = [];
  const priorHeadings = new Map();
  let previous;
  for (const [index, sample] of samples.entries()) {
    if (!Number.isFinite(sample.t) || !(sample.trackingValid || sample.zoomValid || sample.frontValid) ||
        !(sample.x >= 0 && sample.y >= 0 && sample.x < width && sample.y < height) ||
        (previous && sample.t <= previous.t)) continue;
    const floor = projection ? (sample.angleObservation ?? projection.toGround(sample.x, sample.y)) : sample;
    if (!floor || !Number.isFinite(floor.x) || !Number.isFinite(floor.y)) continue;

    const analysis = sample.replayAnalysis ?? corrections?.[index];
    const front = analysis?.heading ?? sample.replayHeading;
    const point = { t: sample.t, x: (floor.x - origin.x) / carLength, z: (floor.y - origin.y) / carLength,
      heading: Number.isFinite(front) ? front * replayRadians : null, stopped: sample.angleObservation?.stopped === true };
    const observation = sample.angleObservation;
    const travel = analysis?.travel ?? observation?.travel;
    point.travel = Number.isFinite(travel) ? travel * replayRadians : null;
    // The rectangle supplies an undirected axis even when the 2D front lock failed.
    point.axis = Number.isFinite(observation?.axis) && observation.aspectRatio >= 1.25
      ? driftAngleDelta(observation.axis, 0) : null;
    if ('replayHeadingBefore' in sample) {
      priorHeadings.set(point, Number.isFinite(sample.replayHeadingBefore) ? sample.replayHeadingBefore * replayRadians : null);
    }
    sourcePoints.push(point);
    previous = point;
  }
  const before = priorHeadings.size ? sourcePoints.map(point => ({
    ...point, heading: priorHeadings.has(point) ? priorHeadings.get(point) : point.heading,
  })) : null;
  const points = dropReplayLeaps(repairReplayPositions(sourcePoints));
  const reference = fitReplayReference(points, carLength);
  if (replayLineTime) easeReplayLine(points, reference);
  const ideal = points.map((point, i) => {
    const model = reference[i];
    return { ...point, x: model?.x ?? point.x, z: model?.z ?? point.z,
      travel: model ? model.travel * replayRadians : null,
      heading: model ? (model.travel + model.drift) * replayRadians : null };
  });
  const hasIdeal = fillReplayHeadings(ideal);
  const hasDetectedHeading = sourcePoints.some(point => Number.isFinite(point.heading));
  if (!hasDetectedHeading && !hasIdeal) return null;
  const matched = hasIdeal ? alignReplayToReference(points, ideal, reference) : null;
  if (hasDetectedHeading) fillReplayHeadings(sourcePoints);
  const replayPoints = evenReplayPace(smoothReplayPositions(matched?.aligned ?? points));
  for (const point of matched ? replayPoints : []) {
    const reading = matched.readings.get(point.t);
    if (reading && point.travel !== null) {
      reading.reference = driftAngleDelta(((toDegrees(point.heading - point.travel) % 360) + 360) % 360, 0);
    }
  }
  const path = replayCoursePath(replayPoints);
  if (!path.length) return null;
  const cameraPoints = addReplayChassis(addReplayFollow(addReplayOnboardGaze(replayPoints)));
  const priorByTime = before && fillReplayHeadings(before) ? new Map(before.map(point => [point.t, point.heading])) : null;
  return { points: cameraPoints, path, origin, carLength, projection, carScale: measureReplayCarScale(samples, carLength, projection),
    referenceReadings: matched?.readings ?? new Map(),
    before: priorByTime && cameraPoints.map(point => ({ ...point, heading: priorByTime.get(point.t) ?? point.heading })),
    duration: Math.max(previous.t, duration || 0),
    paint: replayPaintPalette(car.sprite?.canvas),
    breadth: Math.max(.29, Math.min(.68, shape.breadth / shape.length || .46)) };
}

// The curve through a run of values that stays close to them while bending as little as it can: over a time much
// shorter than `ease` it does not bend at all. The first and last values are kept as they are.
function easeReplaySeries(time, values, ease) {
  const n = values.length;
  const diagonal = Array(n).fill(0), first = Array(n).fill(0), second = Array(n).fill(0), right = Array(n).fill(0);
  for (let k = 0; k < n; k++) {
    const trust = k === 0 || k === n - 1 ? 200 : 1;
    const room = (time(Math.min(n - 1, k + 1)) - time(Math.max(0, k - 1))) / (Math.min(n - 1, k + 1) - Math.max(0, k - 1));
    diagonal[k] = trust * room;
    right[k] = trust * room * values[k];
  }
  for (let k = 1; k < n - 1; k++) {
    const before = time(k) - time(k - 1), after = time(k + 1) - time(k);
    const c = [2 / (before * (before + after)), -2 / (before * after), 2 / (after * (before + after))];
    const stiff = ease ** 4 * (before + after) / 2;
    diagonal[k - 1] += stiff * c[0] * c[0];
    diagonal[k] += stiff * c[1] * c[1];
    diagonal[k + 1] += stiff * c[2] * c[2];
    first[k - 1] += stiff * c[0] * c[1];
    first[k] += stiff * c[1] * c[2];
    second[k - 1] += stiff * c[0] * c[2];
  }
  return solveReplayBand(diagonal, first, second, right);
}

// The time over which the line the car drove is evened out, and how far, in car lengths, that may move it.
const replayLineTime = .1, replayLineReach = .5;

// Where the car is found wavers from frame to frame, and through a tight bend that draws a crooked line the car then
// shakes along. A car's line is smooth, so the line is drawn as the smooth one through where the car was found, and
// the way the car is going is taken from that line.
function easeReplayLine(points, reference) {
  let start = -1;
  for (let i = 0; i <= points.length; i++) {
    const joined = i < points.length && reference[i] && start >= 0 && points[i].t - points[i - 1].t <= .14;
    if (joined) continue;
    if (start >= 0 && i - start >= 5) ease(start, i);
    start = i < points.length && reference[i] ? i : -1;
  }

  function ease(from, to) {
    const n = to - from, time = k => points[from + k].t;
    const line = ['x', 'z'].map(axis => easeReplaySeries(time, Array.from({ length: n }, (_, k) => reference[from + k][axis]), replayLineTime));
    const placed = [];
    for (let k = 0; k < n; k++) {
      const model = reference[from + k], dx = line[0][k] - model.x, dz = line[1][k] - model.z;
      const held = Math.min(1, replayLineReach / Math.max(replayLineReach, Math.hypot(dx, dz)));
      placed.push({ x: model.x + dx * held, z: model.z + dz * held });
    }
    for (let k = 0; k < n; k++) {
      const model = reference[from + k], before = placed[Math.max(0, k - 1)], after = placed[Math.min(n - 1, k + 1)];
      const span = time(Math.min(n - 1, k + 1)) - time(Math.max(0, k - 1));
      // A car hardly moving has no direction to read from its line: there the one it had stands.
      // Nor do the two ends, which have a neighbor on one side only.
      if (k > 0 && k < n - 1 && Math.hypot(after.x - before.x, after.z - before.z) / span >= .6) {
        const toward = toDegrees(Math.atan2(after.z - before.z, after.x - before.x));
        model.travel += driftAngleDelta(toward, ((model.travel % 360) + 360) % 360);
      }
      model.x = placed[k].x;
      model.z = placed[k].z;
    }
  }
}

// The time over which the car's speed along its path is evened out.
const replayPaceTime = .16, replayPaceReach = .6;

// Where the car is found wavers a little from frame to frame, most of all far from the camera, and along the path that
// reads as braking and darting forward. The line it drove stays as it is: only how far along it the car has come at
// each moment is evened out, so that it gathers and sheds speed the way a car does.
function evenReplayPace(points) {
  const paced = points.slice();
  let start = -1;
  for (let i = 0; i <= points.length; i++) {
    const joined = i < points.length && start >= 0 && !points[i].stopped && points[i].t - points[i - 1].t <= .12;
    if (joined) continue;
    if (start >= 0 && i - start >= 5) pace(start, i);
    start = i < points.length && !points[i].stopped ? i : -1;
  }
  return paced;

  function pace(from, to) {
    const n = to - from, along = [0];
    for (let k = 1; k < n; k++) {
      const point = points[from + k], last = points[from + k - 1];
      // Measured along the way the car is going, so a step back is not counted as ground covered.
      const ahead = points[from + Math.min(n - 1, k + 2)], behind = points[from + Math.max(0, k - 3)];
      const reach = Math.hypot(ahead.x - behind.x, ahead.z - behind.z);
      const step = reach > 1e-6 ? ((point.x - last.x) * (ahead.x - behind.x) + (point.z - last.z) * (ahead.z - behind.z)) / reach
        : Math.hypot(point.x - last.x, point.z - last.z);
      along.push(along[k - 1] + Math.max(0, step));
    }
    const time = k => points[from + k].t;
    const even = easeReplaySeries(time, along, replayPaceTime);
    for (let k = 1, at = 0; k < n - 1; k++) {
      // The car never rolls back along its path, and is never shown far from where it was found.
      const near = Math.max(along[k] - replayPaceReach, Math.min(along[k] + replayPaceReach, even[k]));
      const want = Math.min(along[n - 1], Math.max(near, k > 1 ? even[k - 1] : 0));
      even[k] = want;
      while (at < n - 2 && along[at + 1] < want) at++;
      const a = points[from + at], b = points[from + at + 1], span = along[at + 1] - along[at];
      const part = span > 1e-9 ? Math.max(0, Math.min(1, (want - along[at]) / span)) : 0;
      const point = points[from + k], moved = { ...point, x: a.x + (b.x - a.x) * part, z: a.z + (b.z - a.z) * part };
      if (point.travel !== null && a.travel !== null && b.travel !== null) {
        // The body keeps the way it was facing: only the path under it is the path where the car now is.
        moved.travel = mixReplayAngle(a.travel, b.travel, part);
      }
      paced[from + k] = moved;
    }
  }
}

function replayPositionSlope(before, point, after, axis) {
  if (point.stopped) return 0;
  const left = point.t - before?.t, right = after?.t - point.t;
  const incoming = left <= .12 ? (point[axis] - before[axis]) / left : null;
  const outgoing = right <= .12 ? (after[axis] - point[axis]) / right : null;
  if (incoming === null || outgoing === null) return incoming ?? outgoing ?? 0;
  if (incoming * outgoing <= 0) return 0;
  // A monotone cubic keeps this segment within the extrema of the measured points.
  const w1 = 2 * right + left, w2 = right + 2 * left;
  return (w1 + w2) / (w1 / incoming + w2 / outgoing);
}

function replayPoseAt(course, time) {
  const { points } = course;
  let low = 0, high = points.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (points[middle].t <= time) low = middle;
    else high = middle - 1;
  }
  const from = points[low], to = points[low + 1];
  if (time <= from.t || !to) return { ...from, gap: Math.abs(time - from.t) > replayGap };
  const span = to.t - from.t;
  if (span > replayGap) return { ...from, gap: true };
  const weight = (time - from.t) / span;
  const rest = 1 - weight;
  function position(axis) {
    if (span > .12) return from[axis] + (to[axis] - from[axis]) * weight;
    const start = replayPositionSlope(points[low - 1], from, to, axis);
    const end = replayPositionSlope(from, to, points[low + 2], axis);
    return from[axis] + (to[axis] - from[axis]) * weight * weight * (3 - 2 * weight) +
      span * weight * rest * (rest * start - weight * end);
  }
  return { x: position('x'), z: position('z'),
    travel: Number.isFinite(from.travel) && Number.isFinite(to.travel) ? mixReplayAngle(from.travel, to.travel, weight) : null,
    gaze: Number.isFinite(from.gaze) && Number.isFinite(to.gaze) ? mixReplayAngle(from.gaze, to.gaze, weight) : null,
    follow: Number.isFinite(from.follow) && Number.isFinite(to.follow) ? mixReplayAngle(from.follow, to.follow, weight) : null,
    distance: from.distance + (to.distance - from.distance) * weight,
    roll: from.roll + (to.roll - from.roll) * weight,
    pitch: from.pitch + (to.pitch - from.pitch) * weight,
    heading: mixReplayAngle(from.heading, to.heading, weight), gap: false };
}

function replaySteerAt(course, time) {
  const window = .1;
  const before = replayPoseAt(course, time - window), pose = replayPoseAt(course, time), after = replayPoseAt(course, time + window);
  if (before.gap || pose.gap || after.gap) return 0;
  const vx = (after.x - before.x) / (2 * window), vz = (after.z - before.z) / (2 * window);
  const turn = (mixReplayAngle(before.heading, after.heading, 1) - before.heading) / (2 * window);
  const cos = Math.cos(pose.heading), sin = Math.sin(pose.heading);
  // Point the front wheels where the front axle is actually moving. In a slide this becomes countersteer.
  const axle = .3;
  const forward = vx * cos + vz * sin, sideways = vz * cos - vx * sin + turn * axle;
  const limit = 42 * replayRadians;
  const angle = Math.atan2(sideways, Math.max(.05, forward));
  return Math.max(-limit, Math.min(limit, angle)) * Math.min(1, Math.hypot(vx, vz) / .6);
}

// The chasing car's paint, apart from any the car ahead wears.
const replayChaserPaint = '#3d4a57';

// How far each view leans into a bend, relative to how far the body rolls out of it.
const replayViewLean = { onboard: 1, road: 1, rear: -1, chase: .2 };

// Cameras fixed to the car: their place in car lengths, the downward pitch, and the lens.
// The driver cannot look further back than `reach`, where the opened cabin would show.
// The road view leaves the car out, and the wheel view looks along its right side instead of into the bend.
const replayMounts = {
  onboard: { along: .09, up: .34, across: 0, pitch: .15, lens: .61, reach: 95 * replayRadians },
  road: { along: .30, up: .20, across: 0, pitch: .18, lens: .61 },
  wheel: { along: -.78, up: .20, across: .40, pitch: .12, lens: .61, turn: -.24 },
  // Look back along the road just driven, where the smoke hangs, not along the tail of a sliding car.
  rear: { along: -.40, up: .30, across: 0, pitch: .13, lens: .61, back: true },
};

// Follow the direction of travel rather than the nose, so a drifting car shows its angle.
// The camera swings round a beat late, but only by a limited angle so a fast spin cannot leave it behind.
function replayFollowAt(course, time) {
  const pose = replayPoseAt(course, time);
  if (!Number.isFinite(pose.follow)) return pose.heading;
  const earlier = replayPoseAt(course, Math.max(course.points[0].t, time - .25));
  const lag = pose.gap || earlier.gap ? 0 : driftAngleDelta(toDegrees(earlier.follow), toDegrees(pose.follow));
  const body = toDegrees(pose.heading);
  // Limit the angle last, because smoothing and lag also open it up when the body rotates quickly.
  const slide = driftAngleDelta((toDegrees(pose.follow) + 12 * Math.tanh(lag / 12)) % 360, body);
  return (body + limitReplaySlide(slide)) * replayRadians;
}

// Look toward where the car was a moment ago. The trail bends in a corner, so straight back would miss the smoke.
function replayTrailAt(course, time) {
  const pose = replayPoseAt(course, time);
  // The tail's direction decides only while the car has barely moved.
  let x = -.3 * Math.cos(pose.heading), z = -.3 * Math.sin(pose.heading);
  for (const ago of [.3, .6, .9]) {
    const past = replayPoseAt(course, time - ago);
    x += past.x - pose.x;
    z += past.z - pose.z;
  }
  return Math.atan2(z, x);
}

// A second car chases the first through the same line, as two cars drift in tandem: it takes each place and angle
// a moment after the car ahead, closes up to its door while that one slides deep, and drops back as it straightens.
// Before the car ahead has driven that far, the chaser waits in line behind where it set off.
function replayChaserAt(course, time, carScale) {
  const { points } = course;
  const lead = replayPoseAt(course, time);
  let slide = 0;
  for (const ago of [0, .15, .3, .45]) {
    const past = replayPoseAt(course, time - ago);
    if (Number.isFinite(past.travel)) slide += Math.abs(Math.sin(past.heading - past.travel)) / 4;
  }
  const room = (1.75 - .65 * Math.min(1, slide / .6)) * carScale;
  const behind = lead.distance - room;
  const first = points[0];
  if (behind <= first.distance) {
    const back = first.distance - behind;
    return { ...first, x: first.x - Math.cos(first.heading) * back, z: first.z - Math.sin(first.heading) * back, roll: 0, pitch: 0, at: first.t };
  }
  let low = 0, high = points.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (points[middle].distance <= behind) low = middle;
    else high = middle - 1;
  }
  const from = points[low], to = points[Math.min(points.length - 1, low + 1)];
  const span = to.distance - from.distance;
  const at = span > 0 ? from.t + (to.t - from.t) * (behind - from.distance) / span : from.t;
  return { ...replayPoseAt(course, at), at };
}

function replayCameraAt(course, time, view, orbit, carScale, look, width, height) {
  const pose = replayPoseAt(course, time);
  if (view === 'tandem') {
    // The chaser's driver keeps the eyes on the car ahead, as far as the head turns.
    const rider = replayChaserAt(course, time, carScale);
    const { up, pitch, lens } = replayMounts.onboard;
    // A little behind the driver's seat, so the bonnet stays in the picture while the eyes follow the car ahead.
    const along = -.06 * carScale;
    const eyeX = rider.x + Math.cos(rider.heading) * along, eyeZ = rider.z + Math.sin(rider.heading) * along;
    const toward = mixReplayAngle(rider.heading, Math.atan2(pose.z - eyeZ, pose.x - eyeX), 1) - rider.heading;
    const glance = Math.max(-1.1, Math.min(1.1, toward * .85 + (look ? look.yaw : 0)));
    return { ...aimedReplayCamera(pose, eyeX, up * carScale, eyeZ, rider.heading + glance, pitch + (look ? look.pitch : 0),
      -(rider.roll ?? 0), lens * Math.max(width, height * 1.1)), rider };
  }
  if (view === 'placed') {
    const { eye: [x, y, z], yaw, pitch, tilt, lens } = orbit;
    return aimedReplayCamera(pose, x, y, z, yaw, pitch, tilt, lens * Math.max(width, height * 1.1));
  }
  const mount = replayMounts[view];
  const free = view === 'orbit';
  const follow = mount ? pose.heading : replayFollowAt(course, time);
  const earlier = mount ? pose : replayPoseAt(course, time - .15);
  const anchor = pose.gap || earlier.gap || Math.hypot(pose.x - earlier.x, pose.z - earlier.z) > 1.5 ? pose : earlier;
  // Trail the car along the viewing direction and drop back a little with speed.
  const offset = mount ? mount.along * carScale : -2.45 - Math.hypot(pose.x - anchor.x, pose.z - anchor.z);
  const aside = mount ? mount.across * carScale : 0;
  const orbitDistance = free ? 3.35 * Math.cos(orbit.pitch) : 0;
  const eyeX = free ? pose.x - Math.cos(orbit.yaw) * orbitDistance : pose.x + Math.cos(follow) * offset - Math.sin(follow) * aside;
  const eyeZ = free ? pose.z - Math.sin(orbit.yaw) * orbitDistance : pose.z + Math.sin(follow) * offset + Math.cos(follow) * aside;
  const ahead = mount?.back ? replayTrailAt(course, time)
    : mount && mount.turn === undefined ? pose.gaze ?? follow : follow + (mount?.turn ?? 0);
  const glance = mixReplayAngle(follow, ahead, 1) - follow + (mount && look ? look.yaw : 0);
  const reachable = mount?.reach ?? Infinity;
  const yaw = free ? orbit.yaw : follow + Math.max(-reachable, Math.min(reachable, glance));
  const eyeHeight = free ? .17 + 3.35 * Math.sin(orbit.pitch) : mount ? mount.up * carScale : 1.16;
  const tilt = -(pose.roll ?? 0) * (replayViewLean[view] ?? 0);
  const pitch = free ? orbit.pitch : mount ? mount.pitch + (look ? look.pitch : 0) : .33;
  // A portrait video keeps a similar lens instead of shrinking the road into a strip.
  const focal = mount ? mount.lens * Math.max(width, height * 1.1) : width * .77;
  return aimedReplayCamera(pose, eyeX, eyeHeight, eyeZ, yaw, pitch, tilt, focal);
}

function aimedReplayCamera(pose, eyeX, eyeHeight, eyeZ, yaw, pitch, tilt, focal) {
  const forwardX = Math.cos(yaw), forwardZ = Math.sin(yaw);
  const tiltCos = Math.cos(tilt), tiltSin = Math.sin(tilt);
  const pitchCos = Math.cos(pitch), pitchSin = Math.sin(pitch);
  function camera(x, y, z) {
    const dx = x - eyeX, dz = z - eyeZ, dy = y - eyeHeight;
    const ahead = dx * forwardX + dz * forwardZ;
    const across = dz * forwardX - dx * forwardZ, up = dy * pitchCos + ahead * pitchSin;
    return [across * tiltCos + up * tiltSin, up * tiltCos - across * tiltSin, ahead * pitchCos - dy * pitchSin];
  }
  return { camera, pose, eyeX, eyeHeight, eyeZ, yaw, tilt, tiltCos, tiltSin, pitch, focal };
}

// The floor averages the views at each of the `exposures`, in seconds around `time`, like an open shutter.
function drawDriveReplay(ctx, course, time, view, orbit, floor, carScale = 1, car = null, smoke = null, look = null, backdrop = null,
  exposures = [0], lights = false, chased = false) {
  const { width, height } = ctx.canvas;
  const near = .12, reach = 34;
  const cameraAt = moment => replayCameraAt(course, moment, view, orbit, carScale, look, width, height);
  const { camera, pose, eyeX, eyeHeight, eyeZ, yaw, tilt, tiltCos, tiltSin, pitch, focal, rider } = cameraAt(time);
  // The car that chases: the one the view rides in, or a second car to watch from outside.
  const chaser = rider ?? (chased ? replayChaserAt(course, time, carScale) : null);

  function drawPath(vertices, closed) {
    ctx.beginPath();
    let drawing = false;
    for (let i = 0; i < vertices.length; i++) {
      const point = vertices[i];
      const previous = vertices[i - 1] ?? (closed ? vertices.at(-1) : point);
      if (previous[2] < near && point[2] < near) continue;
      if (previous[2] < near || point[2] < near) {
        const weight = (near - previous[2]) / (point[2] - previous[2]);
        const x = width / 2 + (previous[0] + (point[0] - previous[0]) * weight) * focal / near;
        const y = height / 2 - (previous[1] + (point[1] - previous[1]) * weight) * focal / near;
        if (drawing) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
        drawing = true;
      }
      if (point[2] >= near) {
        const x = width / 2 + point[0] * focal / point[2];
        const y = height / 2 - point[1] * focal / point[2];
        if (drawing) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
        drawing = true;
      }
    }
    if (closed) ctx.closePath();
    return drawing;
  }

  function paintSurroundings(blurred) {
    const horizon = Math.max(0, Math.min(height, height / 2 - focal * Math.tan(pitch)));
    ctx.fillStyle = '#ede5d3';
    ctx.fillRect(0, 0, width, height);
    if (blurred) {
      // Wrap the strip once around the horizon so it slides past as the camera turns.
      const span = focal * 2 * Math.PI, rise = focal * Math.tan(pitch);
      const turn = ((yaw / (2 * Math.PI)) % 1 + 1) % 1;
      ctx.save();
      ctx.translate(width / 2, height / 2);
      ctx.rotate(tilt);
      for (let x = -turn * span - span; x < width * 1.5; x += span) {
        ctx.drawImage(blurred.strip, x, -rise - height * 1.2, span + 1, height * 1.2 + 2);
      }
      // Settle the sky into the ground's color just above the horizon so the two meet without an edge.
      const settle = height * .16;
      const fade = ctx.createLinearGradient(0, -rise - settle, 0, -rise);
      fade.addColorStop(0, `rgba(${blurred.ground}, 0)`);
      fade.addColorStop(1, `rgb(${blurred.ground})`);
      ctx.fillStyle = fade;
      ctx.fillRect(-width * 2, -rise - settle, width * 4, settle + 2);
      ctx.restore();
    }
    ctx.fillStyle = blurred ? `rgb(${blurred.ground})` : '#d9cdb6';
    if (tilt) {
      const rise = focal * Math.tan(pitch), reachX = width * 2;
      const horizonAt = x => [width / 2 + x * tiltCos + rise * tiltSin, height / 2 - rise * tiltCos + x * tiltSin];
      ctx.beginPath();
      ctx.moveTo(...horizonAt(-reachX));
      ctx.lineTo(...horizonAt(reachX));
      ctx.lineTo(width * 3, height * 4);
      ctx.lineTo(-width * 3, height * 4);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillRect(0, horizon, width, height - horizon);
    }
  }

  const garage = backdrop?.paintGround?.(ctx, camera, focal, near, [eyeX, eyeHeight, eyeZ]) ? backdrop : null;
  if (!garage) paintSurroundings(backdrop?.strip ? backdrop : null);
  const textured = floor?.paint(ctx, exposures.map(offset => offset ? cameraAt(time + offset).camera : camera), focal, near, reach);
  if (!textured) {
    const grid = 2;
    const gridX = Math.round(eyeX / grid) * grid, gridZ = Math.round(eyeZ / grid) * grid;
    ctx.strokeStyle = '#c1b49b';
    ctx.lineWidth = 1;
    for (let offset = -reach; offset <= reach; offset += grid) {
      const x = gridX + offset, z = gridZ + offset;
      if (drawPath([camera(x, 0, gridZ - reach), camera(x, 0, gridZ + reach)], false)) ctx.stroke();
      if (drawPath([camera(gridX - reach, 0, z), camera(gridX + reach, 0, z)], false)) ctx.stroke();
    }
  }

  const carForwardX = Math.cos(pose.heading), carForwardZ = Math.sin(pose.heading);
  function carPoint([along, y, across]) {
    return camera(pose.x + (carForwardX * along - carForwardZ * across) * carScale, y * carScale,
      pose.z + (carForwardZ * along + carForwardX * across) * carScale);
  }
  const hidden = view === 'road' || view === 'rear';
  if (lights) car?.paintBeams(ctx, carPoint, { focal, near, reach, hidden });
  garage?.paintRoom(ctx);

  const breadthScale = Math.max(.92, Math.min(1.1, course.breadth / .43));
  function paintChaser() {
    const cos = Math.cos(chaser.heading), sin = Math.sin(chaser.heading);
    return car?.paint(ctx, ([along, y, across]) => camera(chaser.x + (cos * along - sin * across * breadthScale) * carScale, y * carScale,
      chaser.z + (sin * along + cos * across * breadthScale) * carScale), {
      focal, near, reach, heading: chaser.heading, paint: replayChaserPaint, steer: replaySteerAt(course, chaser.at),
      distance: (chaser.distance ?? 0) / carScale, open: Boolean(rider), hidden: false, roll: chaser.roll ?? 0, pitch: chaser.pitch ?? 0,
      smoke: [], light: garage ? garage.lightAt(chaser.x, chaser.z) : [1, 1, 1], lit: lights && !rider,
    });
  }
  // Each car is laid over the picture whole, so the farther one goes first. The car the view rides in is always nearest.
  const chaserBeyond = chaser && !rider && camera(chaser.x, 0, chaser.z)[2] > camera(pose.x, 0, pose.z)[2];
  if (chaserBeyond) paintChaser();
  if (car?.paint(ctx, ([along, y, across]) => carPoint([along, y, across * breadthScale]), {
    focal, near, reach, heading: pose.heading, paint: course.paint[4], steer: replaySteerAt(course, time),
    distance: (pose.distance ?? 0) / carScale, open: view === 'onboard', hidden, roll: pose.roll ?? 0, pitch: pose.pitch ?? 0,
    smoke: smoke ? replaySmokeAt(smoke, time, camera, carScale) : [],
    light: garage ? garage.lightAt(pose.x, pose.z) : [1, 1, 1], lit: lights,
  })) {
    if (chaser && !chaserBeyond) paintChaser();
    return;
  }

  if (hidden) return;

  // Without WebGL, draw a simple car from sorted flat faces.
  const faces = [];
  function addFace(color, corners) {
    const vertices = corners.map(carPoint);
    if (!vertices.some(point => point[2] >= near)) return;
    faces.push({ color, vertices, depth: vertices.reduce((sum, point) => sum + point[2], 0) / vertices.length });
  }
  function addBody(back, front, base, roof, halfWidth, upperBack, upperFront, upperWidth, colors) {
    const a = [back, base, -halfWidth], b = [front, base, -halfWidth];
    const c = [front, base, halfWidth], d = [back, base, halfWidth];
    const e = [upperBack, roof, -upperWidth], f = [upperFront, roof, -upperWidth];
    const g = [upperFront, roof, upperWidth], h = [upperBack, roof, upperWidth];
    addFace(colors[0], [a, b, f, e]);
    addFace(colors[1], [d, c, g, h]);
    addFace(colors[2], [a, d, h, e]);
    addFace(colors[3], [b, c, g, f]);
    addFace(colors[4], [e, f, g, h]);
  }
  const halfWidth = course.breadth / 2;
  for (const center of [-.31, .31]) {
    for (const side of [-1, 1]) {
      const outer = side * (halfWidth + .012);
      addFace('#252727', Array.from({ length: 10 }, (_, i) => {
        const angle = i * Math.PI / 5;
        return [center + Math.cos(angle) * .112, .113 + Math.sin(angle) * .112, outer];
      }));
    }
  }
  addBody(-.5, .5, .095, .265, halfWidth, -.46, .46, halfWidth * .95,
    course.paint);
  if (view !== 'onboard') {
    addBody(-.27, .24, .265, .401, halfWidth * .84, -.17, .10, halfWidth * .66,
      ['#293d3e', '#304746', '#384b4c', '#516c69', course.paint[4]]);
    for (const side of [-1, 1]) {
      const outer = halfWidth * .87 * side, inner = halfWidth * .44 * side;
      addFace('#e67a5e', [[-.495, .139, outer], [-.495, .139, inner], [-.482, .193, inner], [-.482, .193, outer]]);
    }
  }
  faces.sort((a, b) => b.depth - a.depth);
  for (const face of faces) {
    ctx.fillStyle = face.color;
    if (drawPath(face.vertices, true)) ctx.fill();
  }
}

function createDriveReplayViewer({ panel, canvas, onboard, chase, orbitButton, watchButton, spots, broadcastSpot, sofaSpot, walkSpot, trackCar,
  orbitHelp, seats, driverSeat, roadSeat, wheelSeat, rearSeat, tandemSeat,
  original, corrected, rotationComparison, play, seek, timeLabel, carSize, carSizeValue, carType, realColor, realColorStatus, carLights, backdropChoice,
  status, video, driveStart, chaseCar, getOut }) {
  const views = { chase, onboard, orbit: orbitButton, watch: watchButton };
  const spotButtons = { broadcast: broadcastSpot, sofa: sofaSpot, walk: walkSpot };
  const seatButtons = { onboard: driverSeat, road: roadSeat, wheel: wheelSeat, rear: rearSeat, tandem: tandemSeat };
  const headingModes = { before: original, points: corrected };
  let stage = { full: false, turned: false };
  let loadCourse, course, context, frame, renderedAt, playLabel, background, floor, backdrop, car, smokeSettings, smoke;
  let sizeChosen = false;
  let readLivery, livery;
  let view = 'chase', seat = 'onboard', orbit, pointer, headingMode = 'points';
  // Where the rider has turned to look, relative to the seat. It swings back once released.
  const look = { yaw: 0, pitch: 0 };
  let returning = false, relaxedAt;
  let spot = 'broadcast', shots, walk, stick, steppedAt;
  const keys = new Set();
  const isWalking = () => view === 'watch' && spot === 'walk';
  const isChased = () => Boolean(chaseCar?.checked);
  // In the car and on the sofa the head swings back once let go. On foot it stays where it was turned.
  const isSeated = () => view === 'onboard' || (view === 'watch' && spot === 'sofa');
  const isPlaying = () => !video.paused && !video.ended;
  const driveTime = () => Math.max(0, Math.min(course.duration, shownTime() - driveStart()));

  // A busy phone shows the video late while its clock runs on. Follow the picture, so that both stay together,
  // and fall back to the clock when no pictures are reported, as when the video is scrolled out of sight.
  let videoFrame, shown, paintedAt;
  const isShownFresh = now => shown !== undefined && now - shown.at < 250;
  function shownTime() {
    return isPlaying() && !video.seeking && isShownFresh(performance.now()) ? shown.time : video.currentTime;
  }
  function watchVideoFrames() {
    if (videoFrame !== undefined || !video.requestVideoFrameCallback) return;
    videoFrame = video.requestVideoFrameCallback((_now, { mediaTime }) => {
      videoFrame = undefined;
      shown = { time: mediaTime, at: performance.now(), painted: false };
      if (panel.open && isPlaying()) watchVideoFrames();
    });
  }
  // While playing, draw once for each picture of the video and never more than about 30 times a second.
  function isWaitingForVideo(now) {
    return isPlaying() && (now - paintedAt < 28 || (isShownFresh(performance.now()) && shown.painted));
  }

  // Draw no more pixels than the page can show. Beyond two per point the difference is lost in the motion.
  function fitCanvas() {
    const visible = canvas.clientWidth;
    if (!visible) return;
    const width = Math.min(1280, Math.max(480, Math.ceil(visible * Math.min(2, devicePixelRatio || 1) / 16) * 16));
    // Filling the screen, the picture takes the shape of the screen.
    const shape = stage.full && canvas.clientHeight ? Math.max(.3, Math.min(1, canvas.clientHeight / visible)) : 9 / 16;
    const height = Math.round(width * shape);
    if (canvas.width === width && canvas.height === height) return;
    canvas.width = width;
    canvas.height = height;
    paint(true);
  }

  // Where a touch lies on the picture, and how far it moved along it, also while the picture is shown on its side.
  function touchAt(event) {
    const { left, top, right, width, height } = canvas.getBoundingClientRect();
    return stage.turned
      ? { x: event.clientY - top, y: right - event.clientX, width: height, height: width }
      : { x: event.clientX - left, y: event.clientY - top, width, height };
  }
  const movedBy = (event, from) => stage.turned
    ? [event.clientY - from.y, from.x - event.clientX] : [event.clientX - from.x, event.clientY - from.y];

  function watchFrom(time) {
    const room = backdrop?.room ?? replayRoomAround(course);
    if (spot === 'sofa') return replaySofaAt(course, time, room, look);
    if (spot === 'walk') return (walk ??= createReplayWalker(course, room, time, carScaleFor(course))).view(time, carScaleFor(course), isChased());
    return replayBroadcastAt(course, shots ??= planReplayShots(course), time, room);
  }

  function walkingPush() {
    const pressed = (...names) => names.some(name => keys.has(name)) ? 1 : 0;
    return [pressed('arrowup', 'w') - pressed('arrowdown', 's') + (stick ? -stick.dy : 0),
      pressed('arrowright', 'd') - pressed('arrowleft', 'a') + (stick ? stick.dx : 0)];
  }

  function stepWalk(now) {
    const elapsed = Number.isFinite(now - steppedAt) ? Math.max(0, Math.min(.05, (now - steppedAt) / 1000)) : 1 / 60;
    steppedAt = now;
    if (!walk) return;
    walk.step(elapsed, walkingPush(), driveTime(), isChased());
    renderedAt = undefined;
    if (walk.walker.touched) climbIn(walk.walker.touched);
  }

  // A person who walks into a car rides in it, and steps out beside it again.
  function climbIn(name) {
    walk.walker.touched = null;
    setView('onboard');
    selectSeat(name);
  }

  function climbOut() {
    if (!course || view !== 'onboard') return;
    const time = driveTime(), scale = carScaleFor(course);
    walk ??= createReplayWalker(course, backdrop?.room ?? replayRoomAround(course), time, scale);
    walk.leave(seat === 'tandem' ? replayChaserAt(course, time, scale) : replayPoseAt(course, time), scale);
    // Turn to the car at once, even while the video is paused.
    walk.step(1, [0, 0], time, isChased());
    spot = 'walk';
    for (const [name, button] of Object.entries(spotButtons)) button.setAttribute('aria-pressed', String(name === spot));
    setView('watch');
    showTracking();
    paint(true);
  }

  // The stick shows where to put the thumb, and how far it is pushed.
  function paintStick() {
    const scale = canvas.width / (canvas.clientWidth || canvas.getBoundingClientRect().width || canvas.width), radius = 34 * scale;
    const x = 56 * scale, y = canvas.height - 50 * scale;
    context.save();
    context.lineWidth = 1.5 * scale;
    context.strokeStyle = 'rgba(255, 255, 255, .55)';
    context.fillStyle = 'rgba(20, 20, 20, .22)';
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = 'rgba(255, 255, 255, .7)';
    context.beginPath();
    context.arc(x + (stick?.dx ?? 0) * radius, y + (stick?.dy ?? 0) * radius, radius * .38, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  function paint(force = false) {
    if (!panel.open || !course || !context) return;
    const time = shownTime();
    seek.value = String(time);
    const label = formatTimelineTime(time);
    if (timeLabel.textContent !== label) timeLabel.textContent = label;

    const trackTime = Math.max(0, Math.min(course.duration, time - driveStart()));
    const visibleCourse = headingMode === 'before' ? { ...course, points: course.before } : course;
    if (!force && renderedAt === trackTime) return;
    renderedAt = trackTime;
    if (shown) shown.painted = true;
    draw(context, visibleCourse, trackTime);
    if (isWalking()) paintStick();
    const inDrive = time >= driveStart() && time <= driveStart() + course.duration;
    const message = inDrive && replayPoseAt(course, trackTime).gap ? 'replayMissingPosition' : '';
    if (status.dataset.message !== message) {
      status.dataset.message = message;
      setUiText(status, message);
    }
  }

  function draw(target, shownCourse, trackTime) {
    const placed = view === 'watch' ? watchFrom(trackTime) : null;
    // A broadcast also cuts to a camera on the car, which is drawn as that seat.
    const shownView = placed ? placed.view ?? 'placed' : view === 'onboard' ? seat : view;
    drawDriveReplay(target, shownCourse, trackTime, shownView, placed?.view ? undefined : placed ?? orbit, floor,
      Number(carSize.value) / 100, car, smoke, placed?.view ? null : look, backdrop, undefined, carLights.checked, isChased());
  }

  // Dragging reports faster than the video moves on, so leave the drawing to the next picture while it plays.
  function refresh() {
    if (isPlaying()) renderedAt = undefined;
    else paint(true);
  }

  function stopDrawing() {
    if (frame !== undefined) cancelAnimationFrame(frame);
    if (videoFrame !== undefined) video.cancelVideoFrameCallback(videoFrame);
    frame = videoFrame = shown = paintedAt = undefined;
  }

  function faceForward() {
    look.yaw = look.pitch = 0;
    returning = false;
    relaxedAt = undefined;
  }

  function relaxLook(now) {
    if (!returning) return;
    const elapsed = Number.isFinite(now - relaxedAt) ? Math.max(0, Math.min(.05, (now - relaxedAt) / 1000)) : 1 / 60;
    relaxedAt = now;
    const keep = Math.exp(-elapsed / .22);
    look.yaw *= keep;
    look.pitch *= keep;
    if (Math.hypot(look.yaw, look.pitch) < .004) faceForward();
    renderedAt = undefined;
  }

  function releaseLook() {
    if (!isSeated() || !(look.yaw || look.pitch)) return;
    returning = true;
    relaxedAt = undefined;
    sync();
  }

  function tick(now) {
    if (isWaitingForVideo(now)) {
      frame = requestAnimationFrame(tick);
      return;
    }
    frame = undefined;
    paintedAt = now;
    relaxLook(now);
    if (isWalking()) stepWalk(now);
    sync();
  }

  function sync() {
    if (!panel.open || !course || !context) return;
    const knownDuration = Number.isFinite(video.duration) && video.duration > 0;
    seek.disabled = !knownDuration;
    if (knownDuration && Number(seek.max) !== video.duration) seek.max = String(video.duration);
    const playing = isPlaying();
    if (playing) watchVideoFrames();
    const label = playing ? 'replayPause' : 'replayPlay';
    if (label !== playLabel) {
      setUiText(play, label);
      playLabel = label;
    }
    paint();
    const moving = playing || returning || (isWalking() && walkingPush().some(Boolean));
    if (moving && frame === undefined) frame = requestAnimationFrame(tick);
    if (!moving) {
      stopDrawing();
      steppedAt = undefined;
    }
  }

  function setView(next) {
    if (next === 'orbit' && !orbit && course) {
      const pose = replayPoseAt(course, video.currentTime - driveStart());
      orbit = { yaw: pose.heading - .7, pitch: .47 };
    }
    pointer = undefined;
    faceForward();
    view = next;
    for (const [name, button] of Object.entries(views)) button.setAttribute('aria-pressed', String(name === view));
    const turnable = view === 'orbit' || isSeated() || isWalking();
    seats.hidden = view !== 'onboard';
    spots.hidden = view !== 'watch';
    trackCar.hidden = !isWalking();
    stick = undefined;
    keys.clear();
    orbitHelp.hidden = !turnable;
    setUiText(orbitHelp, isWalking() ? 'replayWalkHelp' : isSeated() ? 'replayLookHelp' : 'replayOrbitHelp');
    canvas.tabIndex = turnable ? 0 : -1;
    canvas.classList.toggle('orbitCamera', turnable);
    if (turnable) canvas.setAttribute('aria-describedby', orbitHelp.id);
    else canvas.removeAttribute('aria-describedby');
    paint(true);
  }

  function selectSeat(next) {
    seat = next;
    faceForward();
    for (const [name, button] of Object.entries(seatButtons)) button.setAttribute('aria-pressed', String(name === seat));
    paint(true);
  }

  function selectSpot(next) {
    spot = next;
    for (const [name, button] of Object.entries(spotButtons)) button.setAttribute('aria-pressed', String(name === spot));
    setView(view);
  }

  function showTracking() {
    trackCar.setAttribute('aria-pressed', String(walk?.walker.tracking ?? true));
  }

  function selectHeading(mode) {
    headingMode = mode;
    for (const [name, button] of Object.entries(headingModes)) button.setAttribute('aria-pressed', String(name === mode));
    paint(true);
  }

  function rotate(dx, dy) {
    if (isWalking()) {
      walk?.turn(dx, dy);
      showTracking();
      refresh();
      return;
    }
    if (isSeated()) {
      returning = false;
      look.yaw = Math.max(-2.9, Math.min(2.9, look.yaw + dx));
      look.pitch = Math.max(-.35, Math.min(.75, look.pitch - dy));
      refresh();
      return;
    }
    orbit.yaw += dx;
    orbit.pitch = Math.max(.12, Math.min(1.42, orbit.pitch + dy));
    refresh();
  }

  // Where a garage cannot be drawn, the colors of the video surround the course instead.
  function buildBackdrop() {
    backdrop?.dispose?.();
    backdrop = floor && (createReplayGarage(course, backdropChoice.value) ?? createReplayBackdrop(background));
  }
  function showBackdrop() {
    if (!floor) return;
    buildBackdrop();
    paint(true);
  }
  function setBackdrop(name) {
    const known = name === 'video' || Object.hasOwn(replayGarageStyles, name) ? name : 'loft';
    if (backdropChoice.value === known) return;
    backdropChoice.value = known;
    showBackdrop();
  }

  const carModel = () => replayCarTypes[carType.value] ?? replayCarModel;

  function showCarType() {
    if (!car) return;
    car.dispose();
    car = createReplayCar(carModel());
    // The colors were fitted to the outline of the previous shape.
    livery = undefined;
    realColor.disabled = !car;
    setUiText(realColorStatus, '');
    paint(true);
    applyLivery();
  }
  function setCarType(name) {
    const known = Object.hasOwn(replayCarTypes, name) ? name : 'sedan';
    if (carType.value === known) return;
    carType.value = known;
    showCarType();
  }

  // Read the colors only once someone asks for them, since that seeks through the source again.
  async function applyLivery() {
    const painted = car;
    if (!painted) return;
    painted.setLivery(realColor.checked && livery?.image ? livery.image : null);
    paint(true);
    if (!realColor.checked) {
      setUiText(realColorStatus, '');
      return;
    }
    if (!livery) {
      const reading = livery = { image: undefined };
      setUiText(realColorStatus, 'replayReadingColor');
      try {
        reading.image = await readLivery?.(carModel()) ?? null;
      } catch (error) {
        if (livery === reading) console.warn('Could not read the car colors:', error);
        reading.image = null;
      }
      if (livery === reading && car === painted) applyLivery();
      return;
    }
    setUiText(realColorStatus, livery.image === undefined ? 'replayReadingColor' : livery.image ? '' : 'replayNoColor');
  }

  panel.ontoggle = () => {
    if (!panel.open) {
      stopDrawing();
      pointer = undefined;
      return;
    }
    if (!loadCourse) return;
    if (course === undefined) course = loadCourse();
    context ??= canvas.getContext('2d');
    const available = Boolean(course && context);
    rotationComparison.hidden = !available || !course.before;
    if (available && floor === undefined) {
      floor = createReplayFloor(course, background);
      buildBackdrop();
    }
    if (available && !car) car = createReplayCar(carModel());
    if (available && smokeSettings && !smoke) smoke = createReplaySmoke(course, smokeSettings);
    if (available) setUiText(corrected, 'replayAfterReference');
    canvas.hidden = !available;
    play.disabled = !available;
    carSize.disabled = !available;
    carType.disabled = realColor.disabled = carLights.disabled = !available || !car;
    backdropChoice.disabled = !available || !floor;
    for (const button of [...Object.values(views), ...Object.values(seatButtons), ...Object.values(spotButtons), trackCar, ...(getOut ? [getOut] : [])]) {
      button.disabled = !available;
    }
    if (!available) {
      seek.disabled = true;
      setUiText(status, 'replayUnavailable');
      return;
    }
    if (!sizeChosen) setCarSize(null);
    fitCanvas();
    sync();
    applyLivery();
  };

  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fitCanvas).observe(canvas);

  for (const [name, button] of Object.entries(views)) button.onclick = () => setView(name);
  for (const [name, button] of Object.entries(seatButtons)) button.onclick = () => selectSeat(name);
  if (chaseCar) chaseCar.onchange = () => paint(true);
  if (getOut) getOut.onclick = climbOut;
  for (const [name, button] of Object.entries(spotButtons)) button.onclick = () => selectSpot(name);
  trackCar.onclick = () => {
    if (!walk) return;
    walk.walker.tracking = !walk.walker.tracking;
    // Face the car at once, even while the video is paused.
    if (walk.walker.tracking) walk.step(1, [0, 0], driveTime());
    showTracking();
    paint(true);
  };
  for (const [name, button] of Object.entries(headingModes)) button.onclick = () => selectHeading(name);
  play.onclick = async () => {
    if (!course || !context) return;
    if (status.dataset.message === 'replayPlayFailed') paint(true);
    if (!video.paused && !video.ended) {
      video.pause();
    } else {
      const activeCourse = course;
      try {
        await video.play();
      } catch {
        if (course === activeCourse) {
          status.dataset.message = 'replayPlayFailed';
          setUiText(status, 'replayPlayFailed');
        }
      }
    }
    sync();
  };
  seek.oninput = () => {
    if (!course || !Number.isFinite(video.duration)) return;
    video.currentTime = Number(seek.value);
    sync();
  };
  function updateCarSize() {
    bindUiText(carSizeValue, () => {
      const label = sizeChosen ? `${carSize.value}%` : uiText('replayAutoCarSize', carSize.value);
      carSizeValue.textContent = label;
      carSize.setAttribute('aria-valuetext', label);
    });
    paint(true);
  }
  carSize.oninput = () => {
    sizeChosen = true;
    updateCarSize();
  };
  function carScaleFor(drive) {
    return sizeChosen ? Number(carSize.value) / 100 : drive?.carScale ?? 1;
  }
  // Without a size the user chose, follow the one measured in the video.
  function setCarSize(percent) {
    sizeChosen = percent >= 50 && percent <= 150;
    carSize.value = String(sizeChosen ? percent : Math.round(carScaleFor(course) * 100));
    updateCarSize();
  }
  setCarSize(null);
  function setRealColor(chosen) {
    realColor.checked = chosen;
    applyLivery();
  }
  const isTurnable = () => isSeated() || isWalking() || (view === 'orbit' && orbit);
  canvas.onpointerdown = event => {
    if (!isTurnable() || event.button !== 0) return;
    if (isWalking() && !stick) {
      const { x, y, width, height } = touchAt(event);
      // One thumb walks from the lower left while the other looks around.
      if (x < Math.min(width * .42, 150) && y > height * .4) {
        stick = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, dy: 0 };
        canvas.setPointerCapture(event.pointerId);
        paint(true);
        return;
      }
    }
    if (pointer) return;
    returning = false;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  };
  canvas.onpointermove = event => {
    if (stick?.id === event.pointerId) {
      const [alongX, alongY] = movedBy(event, stick);
      const dx = alongX / 34, dy = alongY / 34, size = Math.max(1, Math.hypot(dx, dy));
      stick.dx = dx / size;
      stick.dy = dy / size;
      sync();
      return;
    }
    if (pointer?.id !== event.pointerId) return;
    const [dx, dy] = movedBy(event, pointer);
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    // Every view turns the way the finger goes, as in a game.
    rotate(dx * .012, dy * .012);
  };
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = event => {
    if (stick?.id === event.pointerId) {
      stick = undefined;
      paint(true);
      return;
    }
    if (pointer?.id !== event.pointerId) return;
    pointer = undefined;
    releaseLook();
  };
  canvas.onkeydown = event => {
    if (!isTurnable()) return;
    const key = event.key.toLowerCase();
    if (isWalking()) {
      if (!['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(key) || event.metaKey || event.ctrlKey) return;
      event.preventDefault();
      keys.add(key);
      sync();
      return;
    }
    const arrows = { ArrowLeft: [-.14, 0], ArrowRight: [.14, 0], ArrowUp: [0, .12], ArrowDown: [0, -.12] };
    if (!arrows[event.key]) return;
    event.preventDefault();
    rotate(...arrows[event.key]);
  };
  canvas.onkeyup = event => {
    keys.delete(event.key.toLowerCase());
    if (event.key.startsWith('Arrow') && !pointer) releaseLook();
  };
  canvas.onblur = () => {
    keys.clear();
    if (!pointer) releaseLook();
  };

  return {
    // Draws a moment of the drive, as it is shown now, onto another canvas to make a video of it.
    get duration() { return course?.duration ?? 0; },
    drawTo(target, trackTime) {
      if (!course) return false;
      draw(target, headingMode === 'before' ? { ...course, points: course.before } : course,
        Math.max(0, Math.min(course.duration, trackTime)));
      return true;
    },
    // Called when the picture starts or stops filling the screen, or is turned on its side there.
    fit(shown) {
      stage = shown;
      fitCanvas();
    },
    setCourse(load, sourceBackground, smokeEffect = null, loadLivery = null) {
      stopDrawing();
      floor?.dispose();
      car?.dispose();
      backdrop?.dispose?.();
      floor = backdrop = car = smoke = undefined;
      smokeSettings = smokeEffect;
      readLivery = loadLivery;
      livery = undefined;
      setUiText(realColorStatus, '');
      background = sourceBackground;
      loadCourse = load;
      course = orbit = renderedAt = shots = walk = undefined;
      if (!sizeChosen) setCarSize(null);
      panel.open = false;
      panel.hidden = !load;
      status.dataset.message = '';
      setUiText(status, '');
      rotationComparison.hidden = true;
      selectHeading('points');
      selectSeat('onboard');
      selectSpot('broadcast');
      showTracking();
      setView('chase');
    },
    setCarSize,
    setCarType,
    showCarType,
    setRealColor,
    setBackdrop,
    showBackdrop,
    setLights(chosen) {
      carLights.checked = chosen;
      paint(true);
    },
    showLights: () => paint(true),
    showLivery: applyLivery,
    carScaleFor,
    isCarSizeChosen: () => sizeChosen,
    sync,
  };
}
