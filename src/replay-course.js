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

// A single frame in which the car lies well off a place it is back at in the next one, where its body was not made out
// and its place is a rough one: no car goes out and comes back within two frames. Left there, one such reading of a car
// that is about to stop turns it right around.
function mendReplayBlips(points) {
  return points.map((point, i) => {
    const before = points[i - 1], after = points[i + 1];
    if (point.axis !== null || !before || !after || after.t - before.t > .14) return point;
    const out = Math.hypot(point.x - before.x, point.z - before.z), back = Math.hypot(after.x - point.x, after.z - point.z);
    if (Math.min(out, back) < .3 || Math.hypot(after.x - before.x, after.z - before.z) > .25 * Math.min(out, back)) return point;
    const u = (point.t - before.t) / (after.t - before.t);
    return { ...point, x: before.x + (after.x - before.x) * u, z: before.z + (after.z - before.z) * u };
  });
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
      : i > 0 && joined(i, i - 1) ? turned[i - 1] + driftAngleDelta(angle, turned[i - 1]) : angle);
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
    return driftAngleDelta(spreadOut > 1e-9 ? (t2 * v0 - t1 * v1) / spreadOut : v0 / n, 0);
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
    return fronts[before] + driftAngleDelta(fronts[after], fronts[before]) * weight;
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
    if (slip !== null && Math.abs(slip) >= 140) {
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
// Longer times make the car heavier: it then starts a swing early and stops short of how deep the swing was read.
const replayTurnTime = .15;
// The time over which the turning of the car's body itself is evened out.
const replayBodyTime = .11;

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
    deep.push(Math.abs(driftAngleDelta(measured[i], model.travel)));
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
      path.push(k ? path[k - 1] + driftAngleDelta(model.travel, path[k - 1]) : model.travel);
      guide.push(path[k] + model.drift * depth);
    }
    // Follow the readings round, however many times the car turns, and keep the guide on the same turn.
    let last = -1, shift = 0;
    const shifts = Array(n).fill(null);
    for (let k = 0; k < n; k++) {
      if (measured[from + k] === null) continue;
      const near = last >= 0 && points[from + k].t - points[from + last].t <= replayGap
        ? seen[last] + guide[k] - guide[last] : guide[k] + shift;
      seen[k] = near + driftAngleDelta(measured[from + k], near);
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
  const fronts = bridgeReplayFronts(points, settled.map(front => front === null ? null : driftAngleDelta(front, 0)),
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
    return { angle: driftAngleDelta(angle, 0) };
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
    return { angle: driftAngleDelta(angle, 0) };
  });
  const follow = fitAngularSeries(points, targets, { key: 'angle', stiffnessTime: .16 });
  return points.map((point, i) => ({ ...point, follow: follow[i] * replayRadians }));
}

// How many times a second the body swings on its springs, and how soon it settles: 1 would not swing at all.
const replayChassisBeat = 1.9, replayChassisDamping = .26;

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
  // The body leans away from the acceleration measured along the path, far enough for the weight to be seen going
  // from one side to the other. It rides on springs: thrown over, it swings past where it comes to rest and settles
  // back, so a quick change of direction rocks the car as its weight follows.
  const lean = (axis, limit) => {
    const wanted = fitAngularSeries(points,
      loads.map(load => ({ angle: limit * Math.tanh(load[axis] / 9) })), { key: 'angle', stiffnessTime: .05 });
    const pull = (2 * Math.PI * replayChassisBeat) ** 2, hold = 2 * replayChassisDamping * 2 * Math.PI * replayChassisBeat;
    let angle = wanted[0] ?? 0, speed = 0;
    return wanted.map((target, i) => {
      const elapsed = i ? points[i].t - points[i - 1].t : 0;
      // After a silence the car is found again at rest on its springs.
      if (elapsed > replayGap || points[i].stopped) { angle = target; speed = 0; return angle; }
      const steps = Math.max(1, Math.ceil(elapsed * 240)), step = elapsed / steps, from = i ? wanted[i - 1] : target;
      for (let k = 1; k <= steps; k++) {
        speed += (pull * (from + (target - from) * k / steps - angle) - hold * speed) * step;
        angle += speed * step;
      }
      return angle;
    });
  };
  const roll = lean(0, 9), pitch = lean(1, 5);
  // The push itself, to the side and ahead, evened out a little: what a meter of it shows.
  const push = axis => fitAngularSeries(points, loads.map(load => ({ angle: load[axis] })), { key: 'angle', stiffnessTime: .06 });
  const aside = push(0), ahead = push(1);
  let distance = 0;
  return points.map((point, i) => {
    const from = points[i - 1];
    if (from && point.t - from.t <= replayGap) distance += Math.hypot(point.x - from.x, point.z - from.z);
    return { ...point, distance, roll: roll[i] * replayRadians, pitch: pitch[i] * replayRadians, aside: aside[i], ahead: ahead[i] };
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

// How much narrower than its model the car is drawn, from the breadth that was read of it. Kept near one: a reading far
// off it is a bad reading, not another car. Never wider: the reading holds the car's height and its shade as well, and
// on every drive tried it said wider where the car itself was not.
function replayBreadthScale(course) {
  return Math.max(.92, Math.min(1, course.breadth / .43));
}

// The size at which the 3D car is as long in the picture as the car in the footage, over the whole drive: what a
// person finds by laying one over the other. The length of a box fitted on the floor is not that size. It came out
// at 65 to 90 percent where 80 to 135 looked right, and this within 7 of the right one on three drives of five, and
// 20 to 25 short on the two with the steepest tilt. Null where the car's outline in the picture was not read.
//
// The outline holds the shade around the car too, so the car's body is measured wherever it could be told from it, and
// the outline only for a drive where it could not, or that was kept before bodies were measured.
function fitReplayCarScale(course, samples, model = replayCarModel) {
  const read = pick => samples.map(sample => ({ t: sample.t, ...pick(sample) }))
    .filter(({ aspectRatio, length }) => aspectRatio >= 1.25 && length > 0);
  const bodies = read(({ outline }) => outline?.body && { ...outline.body, aspectRatio: outline.body.length / outline.body.breadth });
  const seen = bodies.length >= 15 ? bodies : read(({ outline }) => outline);
  if (seen.length < 15 || (course.projection && !course.projection.imagePlane)) return null;
  const { sourceWidth: width, sourceHeight: height } = course;
  const camera = replaySourceCamera(course, width, height), focal = groundFocalLength(width, height);
  const breadth = replayBreadthScale(course);
  const known = new Set(), corners = [];
  for (const face of readLiveryMesh(model)) {
    for (const corner of face.corners) {
      const name = corner.join();
      if (!known.has(name)) { known.add(name); corners.push(corner); }
    }
  }
  const sizes = [], every = Math.max(1, Math.floor(seen.length / 160));
  for (let i = 0; i < seen.length; i += every) {
    const { t, axis, length } = seen[i], pose = replayPoseAt(course, t);
    if (pose.gap || !Number.isFinite(pose.heading)) continue;
    const cos = Math.cos(pose.heading), sin = Math.sin(pose.heading);
    const alongX = Math.cos(axis * replayRadians), alongY = Math.sin(axis * replayRadians);
    let size = 1;
    // Twice more, since a car of another size has its nearest and farthest points at other depths.
    for (let pass = 0; pass < 3 && size > 0; pass++) {
      let min = Infinity, max = -Infinity;
      for (const [along, up, across] of corners) {
        const [x, y, z] = camera(pose.x + size * (along * cos - across * breadth * sin), size * up,
          pose.z + size * (along * sin + across * breadth * cos));
        if (!(z > 0)) { min = NaN; break; }
        const pixel = focal * (x * alongX - y * alongY) / z;
        min = Math.min(min, pixel);
        max = Math.max(max, pixel);
      }
      size *= length / (max - min);
    }
    if (size > 0 && Number.isFinite(size)) sizes.push(size);
  }
  if (sizes.length < 15) return null;
  sizes.sort((a, b) => a - b);
  return Math.max(.5, Math.min(1.5, Math.round(sizes[sizes.length >> 1] * 100) / 100));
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
  const points = dropReplayLeaps(repairReplayPositions(mendReplayBlips(sourcePoints)));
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
  if (hasDetectedHeading) {
    fillReplayHeadings(sourcePoints);
    // A point whose place was mended is another one than was read.
    fillReplayHeadings(points);
  }
  const replayPoints = evenReplayPace(smoothReplayPositions(matched?.aligned ?? points));
  for (const point of matched ? replayPoints : []) {
    const reading = matched.readings.get(point.t);
    if (reading && point.travel !== null) {
      reading.reference = driftAngleDelta(toDegrees(point.heading - point.travel), 0);
    }
  }
  const path = replayCoursePath(replayPoints);
  if (!path.length) return null;
  const cameraPoints = addReplayChassis(addReplayFollow(addReplayOnboardGaze(replayPoints)));
  const priorByTime = before && fillReplayHeadings(before) ? new Map(before.map(point => [point.t, point.heading])) : null;
  const course = { points: cameraPoints, path, origin, carLength, projection, sourceWidth: width, sourceHeight: height,
    referenceReadings: matched?.readings ?? new Map(),
    before: priorByTime && cameraPoints.map(point => ({ ...point, heading: priorByTime.get(point.t) ?? point.heading })),
    duration: Math.max(previous.t, duration || 0),
    paint: replayPaintPalette(car.sprite?.canvas),
    breadth: Math.max(.29, Math.min(.68, shape.breadth / shape.length || .46)) };
  course.carScale = fitReplayCarScale(course, samples) ?? measureReplayCarScale(samples, carLength, projection);
  // Cars of one length differ in how far their wings and corners reach in the picture, so each shape has its own size.
  // The speed and the pushes of the drive stay with `carScale`, whichever car is shown.
  const sizes = new Map();
  course.carScaleOf = model => {
    if (!sizes.has(model)) sizes.set(model, fitReplayCarScale(course, samples, model) ?? course.carScale);
    return sizes.get(model);
  };
  return course;
}

// The curve through a run of values that stays close to them while bending as little as it can: over a time much
// shorter than `ease` it does not bend at all. The first `held` values and the last one are kept as they are.
function easeReplaySeries(time, values, ease, held = 1) {
  const n = values.length;
  const diagonal = Array(n).fill(0), first = Array(n).fill(0), second = Array(n).fill(0), right = Array(n).fill(0);
  for (let k = 0; k < n; k++) {
    const trust = k < held || k === n - 1 ? 200 : 1;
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
        model.travel += driftAngleDelta(toward, model.travel);
      }
      model.x = placed[k].x;
      model.z = placed[k].z;
    }
  }
}

// The time over which the car's speed along its path is evened out.
const replayPaceTime = .16, replayPaceReach = .6, replayRestReach = .15, replayRestPace = .5;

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
    // A car that stood where it starts to move is known to have been at rest until then, though it was hardly read
    // while it stood. With that it gathers speed from nothing, and is not at once as fast as it is a moment later.
    // One that was still moving when it was last read before that only passed there.
    const first = points[from], stood = points[from - 1], before = points[from - 2];
    const slow = stood && (!before || Math.hypot(stood.x - before.x, stood.z - before.z) < replayRestPace * (stood.t - before.t));
    const rest = slow && Math.hypot(first.x - stood.x, first.z - stood.z) < replayRestReach ? 12 : 0;
    const time = k => k < rest ? first.t - (rest - k) / 30 : points[from + k - rest].t;
    const even = easeReplaySeries(time, [...Array(rest).fill(0), ...along], replayPaceTime, rest + 1).slice(rest);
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
    aside: (from.aside ?? 0) + ((to.aside ?? 0) - (from.aside ?? 0)) * weight,
    ahead: (from.ahead ?? 0) + ((to.ahead ?? 0) - (from.ahead ?? 0)) * weight,
    heading: mixReplayAngle(from.heading, to.heading, weight), stopped: from.stopped && to.stopped, gap: false };
}

// How hard the car is pushed at a moment, in g as the model itself is: `aside` toward its right, `ahead` toward its
// nose. A model that slides on hard tyres is pushed far less than a car of full size, a tenth of a g or two.
function replayLoadAt(course, time) {
  const pose = replayPoseAt(course, time);
  if (pose.gap) return { aside: 0, ahead: 0 };
  const g = (course.lengthMm ?? 155) / 1000 / 9.81 / (course.carScale || 1);
  return { aside: (pose.aside ?? 0) * g, ahead: (pose.ahead ?? 0) * g };
}

// Scale speed for a 1:28 RC car. Convert millimetres per second to km/h.
function replayScaleKmh(lengthsPerSecond, lengthMm = 155) {
  return lengthsPerSecond * lengthMm * 28 * .0036;
}

// The angle at which the front wheels would roll straight on: where the front axle is actually moving, against the nose. In a
// slide this is countersteer.
function replayRollAt(course, time) {
  const window = .1;
  const before = replayPoseAt(course, time - window), pose = replayPoseAt(course, time), after = replayPoseAt(course, time + window);
  if (before.gap || pose.gap || after.gap) return { angle: 0, speed: 0, slip: 0 };
  const vx = (after.x - before.x) / (2 * window), vz = (after.z - before.z) / (2 * window);
  const turn = (mixReplayAngle(before.heading, after.heading, 1) - before.heading) / (2 * window);
  const cos = Math.cos(pose.heading), sin = Math.sin(pose.heading);
  const axle = .3, speed = Math.hypot(vx, vz);
  const forward = vx * cos + vz * sin, aside = vz * cos - vx * sin;
  const slip = speed > .3 ? Math.abs(Math.atan2(aside, forward)) / replayRadians : 0;
  return { angle: Math.atan2(aside + turn * axle, Math.max(.05, forward)) * Math.min(1, speed / .6), speed, slip };
}
// How hard the nose starts to turn, or stops turning, a moment from now.
function replaySwingAt(course, time) {
  const w = .1, [a, b, c] = [-w, 0, w].map(by => replayPoseAt(course, time + by));
  if (a.gap || b.gap || c.gap || a.stopped || c.stopped) return 0;
  const turned = (from, to) => mixReplayAngle(from.heading, to.heading, 1) - from.heading;
  return Math.max(-7, Math.min(7, (turned(b, c) - turned(a, b)) / (w * w)));
}

// How the front wheels of an MRD stand, the same outside as for the driver in the cockpit. Nothing of this is seen in the
// film, where the wheels are small and under the body: it is how such a car is driven. The driver turns into the corner,
// which starts the slide, and then holds the wheel. The gyro does the rest: it feels the car come around and turns the
// wheels against it at once, before the slide is deep. `early` is how far it is ahead of the slide itself. Both wheels
// stand parallel, as the maker has them set for full countersteer, and the gyro's tremble is left out: a good one has none.
// `fastest` is how many degrees the servo turns the wheels in a second.
const replaySteering = { early: .1, enter: .2, into: 3.6, bends: 45, most: 58, fastest: 380, step: .02 };
function planReplaySteer(course) {
  const { early, enter, into, bends, most, fastest, step } = replaySteering, from = course.points[0].t, last = course.points[course.points.length - 1].t;
  const ease = value => { const share = Math.min(1, Math.max(0, value)); return share * share * (3 - 2 * share); };
  // Towards its stops the steering gives way more and more slowly, and never hits them.
  const within = angle => { const size = Math.abs(angle); return Math.sign(angle) * (size < bends ? size : bends + (most - bends) * (1 - Math.exp((bends - size) / (most - bends)))); };
  const wanted = moment => {
    const now = replayRollAt(course, moment), ahead = Math.min(Math.max(moment, last - .1), moment + early), soon = replayRollAt(course, ahead);
    const roll = soon.speed ? soon : now;
    if (!now.speed) return 0;
    const sliding = ease((roll.slip - 4) / 16), moving = ease((now.speed / (course.carScale || 1) - .5) / 1.5);
    return within(roll.angle / replayRadians + moving * (1 - sliding) * into * replaySwingAt(course, moment + enter));
  };
  // The servo follows no faster than it can. Half of what it misses is made up for ahead of time, so that it is not late.
  const asked = Array.from({ length: Math.max(1, Math.ceil((last - from) / step) + 1) }, (_, i) => wanted(from + i * step));
  const chase = values => { let at = values[0]; return values.map(value => at += Math.max(-fastest * step, Math.min(fastest * step, value - at))); };
  const late = chase(asked), soon = chase([...asked].reverse()).reverse();
  const turned = late.map((value, i) => (value + soon[i]) / 2);
  return { from, angles: turned.map((value, i) => ((turned[i - 1] ?? value) + 2 * value + (turned[i + 1] ?? value)) / 4 * replayRadians) };
}
// Worked out once for a drive, since the car, the driver's hands and the gauges all ask for it at every moment.
const replaySteers = new WeakMap();
function replaySteerAt(course, time) {
  if (!replaySteers.has(course.points)) replaySteers.set(course.points, planReplaySteer(course));
  const { from, angles } = replaySteers.get(course.points), at = Math.min(angles.length - 1, Math.max(0, (time - from) / replaySteering.step));
  const i = Math.floor(at), next = angles[Math.min(angles.length - 1, i + 1)];
  return angles[i] + (next - angles[i]) * (at - i);
}
