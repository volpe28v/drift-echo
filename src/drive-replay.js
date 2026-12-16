const replayGap = .45;
const replayRadians = Math.PI / 180;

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
  for (const [i, model] of reference.entries()) {
    if (model) model.travel = travel[i];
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

function bridgeReplayAxes(points, reference, measured) {
  const bridged = [];
  let left = -1;
  for (const [i, point] of points.entries()) {
    const model = reference[i];
    if (!model || point.t - points[i - 1]?.t > .14 || (left >= 0 && point.t - points[left].t > replayGap)) left = -1;
    if (!model || measured[i] === null) continue;
    if (left >= 0 && i > left + 1) {
      const from = driftAngleDelta(measured[left], reference[left].travel);
      const to = driftAngleDelta(measured[i], model.travel);
      const change = driftAngleDelta(to, from);
      if (Math.abs(change) <= 65) {
        const span = point.t - points[left].t;
        for (let j = left + 1; j < i; j++) {
          const fraction = (points[j].t - points[left].t) / span;
          const slip = from + change * fraction;
          const next = reference[j];
          // Avoid extending a doubtful outward pose through the middle of a steady bend.
          if (Math.abs(next.drift) < 25 || slip * Math.sign(next.drift) > -25) {
            bridged[j] = next.travel + slip;
          }
        }
      }
    }
    left = i;
  }
  return bridged;
}

function guideInferredReplayTurns(points, reference, orientations, headings) {
  const smoothed = headings.map((angle, i) => ({ angle, inferred: orientations[i].inferred }));
  let left = -1;
  for (const [i, point] of points.entries()) {
    if (!reference[i] || point.t - points[i - 1]?.t > .14 || (left >= 0 && point.t - points[left].t > replayGap)) left = -1;
    if (!reference[i] || orientations[i].inferred) continue;
    if (left >= 0 && i > left + 1) {
      let pathTurn = 0, pathRotation = 0, clockwise = 0, counterclockwise = 0;
      for (let j = left + 1; j <= i; j++) {
        const turn = driftAngleDelta(reference[j].travel, reference[j - 1].travel);
        pathTurn += turn;
        pathRotation += Math.abs(turn);
        const step = driftAngleDelta(headings[j], headings[j - 1]);
        clockwise += Math.max(0, step);
        counterclockwise += Math.max(0, -step);
      }
      const shortest = driftAngleDelta(headings[i], headings[left]);
      const rotation = shortest + 360 * Math.round((pathTurn - shortest) / 360);
      const opposite = pathTurn > 0 ? counterclockwise : clockwise;
      // Use the course to resolve ambiguous rotation only when both measured ends can support it.
      if (Math.abs(pathTurn) >= 22 && Math.abs(pathTurn) >= .8 * pathRotation && opposite > .5 &&
          rotation * pathTurn >= 0 && Math.abs(rotation - pathTurn) <= 65) {
        const headingAt = directionCurve(points, smoothed, left, i, 'angle', rotation);
        const span = point.t - points[left].t;
        for (let j = left + 1; j < i; j++) {
          headings[j] = driftAngleDelta(headingAt((points[j].t - points[left].t) / span) % 360, 0);
        }
      }
    }
    left = i;
  }
}

function smoothReplayDrift(points, reference, measured, headings) {
  const drift = reference.map((model, i) => ({
    angle: model ? driftAngleDelta(headings[i], model.travel) : null,
    inferred: measured[i] === null,
  }));
  let left = -1;
  for (const [i, point] of points.entries()) {
    if (!reference[i] || point.t - points[i - 1]?.t > .14 || (left >= 0 && point.t - points[left].t > .36)) left = -1;
    if (!reference[i] || measured[i] === null) continue;
    if (left >= 0 && i > left + 1) {
      const from = driftAngleDelta(measured[left], reference[left].travel);
      const to = driftAngleDelta(measured[i], reference[i].travel);
      const change = driftAngleDelta(to, from);
      // Similar readings on both sides support a short gap without pulling it toward the ideal run.
      if (Math.abs(change) <= 25) {
        const span = point.t - points[left].t;
        for (let j = left + 1; j < i; j++) {
          const fraction = (points[j].t - points[left].t) / span;
          drift[j].angle = from + change * fraction;
        }
      }
    }
    left = i;
  }
  const options = { key: 'angle', stiffnessTime: .035, inferredWeight: .3 };
  return smoothReplayVibration(points, drift, fitAngularSeries(points, drift, options), options);
}

function alignReplayToReference(points, ideal, reference) {
  const measured = resolveReplayAxes(points, ideal, reference);
  rejectRearFacingReplayRuns(points, reference, measured);
  const bridged = bridgeReplayAxes(points, reference, measured);
  const orientations = reference.map((model, i) => ({
    angle: model ? driftAngleDelta((measured[i] ?? bridged[i] ?? model.travel + model.drift) % 360, 0) : null,
    travel: model?.travel,
    inferred: measured[i] === null,
  }));
  // Smooth the body rotation in time, then measure its offset from the same path tangent used by the replay.
  const options = { key: 'angle', stiffnessTime: .045, inferredWeight: .2, referenceKey: 'travel' };
  const headings = smoothReplayVibration(points, orientations, fitAngularSeries(points, orientations, options), options);
  const angles = smoothReplayDrift(points, reference, measured, headings);
  for (const [i, model] of reference.entries()) {
    if (model) headings[i] = driftAngleDelta((model.travel + angles[i]) % 360, 0);
  }
  guideInferredReplayTurns(points, reference, orientations, headings);
  const readings = new Map();
  let firstCorrection;
  const aligned = points.map((point, i) => {
    const model = reference[i];
    if (!model) return { ...point, travel: null, heading: point.heading ?? ideal[i].heading };
    const front = headings[i];
    const { inferred } = orientations[i];
    readings.set(point.t, { reference: driftAngleDelta(front, model.travel), inferred });
    if (firstCorrection === undefined && (inferred || !Number.isFinite(point.heading) ||
        Math.abs(driftAngleDelta(front, toDegrees(point.heading))) >= 25)) firstCorrection = point.t;
    return { ...point, x: model.x, z: model.z, travel: model.travel * replayRadians, heading: front * replayRadians };
  });
  return { aligned, readings, firstCorrection };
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
  const points = repairReplayPositions(sourcePoints);
  const reference = fitReplayReference(points, carLength);
  const ideal = points.map((point, i) => {
    const model = reference[i];
    return { ...point, x: model?.x ?? point.x, z: model?.z ?? point.z,
      travel: model ? model.travel * replayRadians : null,
      heading: model ? (model.travel + model.drift) * replayRadians : null };
  });
  const hasIdeal = fillReplayHeadings(ideal);
  const path = replayCoursePath(hasIdeal ? ideal : points);
  if (!path.length) return null;
  const hasDetectedHeading = sourcePoints.some(point => Number.isFinite(point.heading));
  if (!hasDetectedHeading && !hasIdeal) return null;
  const matched = hasIdeal ? alignReplayToReference(points, ideal, reference) : null;
  if (hasDetectedHeading) fillReplayHeadings(sourcePoints);
  return { points: matched?.aligned ?? points, path, origin, carLength, projection, sourcePoints: points,
    referenceReadings: matched?.readings ?? new Map(),
    before: before && fillReplayHeadings(before) ? before : null,
    beforeReference: hasDetectedHeading && hasIdeal ? sourcePoints : null, ideal: hasIdeal ? ideal : null, firstCorrection: matched?.firstCorrection,
    duration: Math.max(previous.t, duration || 0),
    breadth: Math.max(.29, Math.min(.68, shape.breadth / shape.length || .46)) };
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
  if (to.t - from.t > replayGap) return { ...from, gap: true };
  const weight = (time - from.t) / (to.t - from.t);
  return { x: from.x + (to.x - from.x) * weight, z: from.z + (to.z - from.z) * weight,
    travel: Number.isFinite(from.travel) && Number.isFinite(to.travel) ? mixReplayAngle(from.travel, to.travel, weight) : null,
    heading: mixReplayAngle(from.heading, to.heading, weight), gap: false };
}

function replayFrontArrow(course, time) {
  if (time < course.points[0].t || time > course.points.at(-1).t) return null;
  const pose = replayPoseAt(course, time);
  if (pose.gap) return null;
  const position = course.sourcePoints ? replayPoseAt({ points: course.sourcePoints }, time) : pose;
  const x = course.origin.x + position.x * course.carLength;
  const y = course.origin.y + position.z * course.carLength;
  const radius = course.carLength / 2;
  const center = course.projection ? course.projection.toImage(x, y) : { x, y };
  const projectTip = angle => {
    const tipX = x + Math.cos(angle) * radius, tipY = y + Math.sin(angle) * radius;
    return course.projection ? course.projection.toImage(tipX, tipY) : { x: tipX, y: tipY };
  };
  const tip = projectTip(pose.heading);
  if (!center || !tip) return null;
  const travelTip = Number.isFinite(pose.travel) ? projectTip(pose.travel) : null;
  return { x: center.x, y: center.y, length: Math.hypot(tip.x - center.x, tip.y - center.y) * 2,
    travel: travelTip ? Math.atan2(travelTip.y - center.y, travelTip.x - center.x) : null,
    front: Math.atan2(tip.y - center.y, tip.x - center.x) };
}

function createReplayFootage({ panel, video, paint }) {
  let source, loaded = false, state, starting, blocked = false;

  function draw() {
    paint(state && panel.open && !video.seeking && video.readyState >= 2
      ? replayFrontArrow(state.course, video.currentTime) : null);
  }

  function align() {
    if (!state || !source || !panel.open) {
      if (loaded && !video.paused) video.pause();
      return;
    }
    if (!loaded) {
      loaded = true;
      video.src = source;
    }
    if (!video.readyState) return;
    const { time, playing, rate } = state;
    const end = Number.isFinite(video.duration) ? video.duration : state.course.duration;
    const target = Math.min(end, time);
    const run = playing && target < end;
    if (Math.abs(video.currentTime - target) > (run ? .10 : .005)) video.currentTime = target;
    if (run) {
      video.playbackRate = rate;
      if (video.paused && !starting && !blocked) {
        const attempt = video.play();
        starting = attempt;
        attempt.catch(() => {
          if (starting === attempt) blocked = true;
        }).finally(() => {
          if (starting === attempt) starting = undefined;
        });
      }
    } else {
      if (!video.paused) video.pause();
      blocked = false;
    }
    draw();
  }

  panel.ontoggle = align;
  video.onloadedmetadata = align;
  video.onseeked = video.onloadeddata = draw;
  return {
    setSource(url) {
      state = null;
      if (loaded) {
        video.pause();
        video.removeAttribute('src');
        video.load();
      }
      source = url;
      starting = undefined;
      loaded = blocked = false;
      panel.hidden = !url;
    },
    update(next) {
      state = next;
      align();
    },
    draw,
  };
}

function drawDriveReplay(ctx, course, time, view, orbit) {
  const { width, height } = ctx.canvas;
  const pose = replayPoseAt(course, time);
  const onboard = view === 'onboard';
  const free = view === 'orbit';
  const nearby = replayPoseAt(course, time + .12);
  const heading = onboard || pose.gap || nearby.gap ? pose.heading : mixReplayAngle(pose.heading, nearby.heading, .25);
  const earlier = onboard ? pose : replayPoseAt(course, time - .15);
  const anchor = pose.gap || earlier.gap || Math.hypot(pose.x - earlier.x, pose.z - earlier.z) > 1.5 ? pose : earlier;
  const followHeading = mixReplayAngle(heading, anchor.heading, .35);
  const offset = onboard ? .09 : -2.45;
  const orbitDistance = free ? 3.35 * Math.cos(orbit.pitch) : 0;
  const eyeX = free ? pose.x - Math.cos(orbit.yaw) * orbitDistance : anchor.x + Math.cos(followHeading) * offset;
  const eyeZ = free ? pose.z - Math.sin(orbit.yaw) * orbitDistance : anchor.z + Math.sin(followHeading) * offset;
  const yaw = free ? orbit.yaw : onboard ? heading :
    Math.atan2(pose.z + Math.sin(heading) * .7 - eyeZ, pose.x + Math.cos(heading) * .7 - eyeX);
  const forwardX = Math.cos(yaw), forwardZ = Math.sin(yaw);
  const eyeHeight = free ? .17 + 3.35 * Math.sin(orbit.pitch) : onboard ? .46 : 1.16;
  const pitch = free ? orbit.pitch : onboard ? .15 : .33;
  const pitchCos = Math.cos(pitch), pitchSin = Math.sin(pitch);
  const focal = width * (onboard ? .61 : .77);
  const near = .12, reach = 34;

  function camera(x, y, z) {
    const dx = x - eyeX, dz = z - eyeZ, dy = y - eyeHeight;
    const ahead = dx * forwardX + dz * forwardZ;
    return [dz * forwardX - dx * forwardZ, dy * pitchCos + ahead * pitchSin, ahead * pitchCos - dy * pitchSin];
  }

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

  const horizon = Math.max(0, Math.min(height, height / 2 - focal * Math.tan(pitch)));
  ctx.fillStyle = '#ede5d3';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#d9cdb6';
  ctx.fillRect(0, horizon, width, height - horizon);
  const grid = 2;
  const gridX = Math.round(eyeX / grid) * grid, gridZ = Math.round(eyeZ / grid) * grid;
  ctx.strokeStyle = '#c1b49b';
  ctx.lineWidth = 1;
  for (let offset = -reach; offset <= reach; offset += grid) {
    const x = gridX + offset, z = gridZ + offset;
    if (drawPath([camera(x, 0, gridZ - reach), camera(x, 0, gridZ + reach)], false)) ctx.stroke();
    if (drawPath([camera(gridX - reach, 0, z), camera(gridX + reach, 0, z)], false)) ctx.stroke();
  }

  for (const [from, to] of course.path) {
    const dx = to.x - from.x, dz = to.z - from.z;
    const length = Math.hypot(dx, dz);
    if (length === 0 || length > 4 || Math.hypot(from.x - eyeX, from.z - eyeZ) > reach) continue;
    const offsetX = -.12 * dz / length, offsetZ = .12 * dx / length;
    const vertices = [camera(from.x + offsetX, .005, from.z + offsetZ), camera(to.x + offsetX, .005, to.z + offsetZ),
      camera(to.x - offsetX, .005, to.z - offsetZ), camera(from.x - offsetX, .005, from.z - offsetZ)];
    ctx.fillStyle = '#9a6551';
    if (drawPath(vertices, true)) ctx.fill();
  }

  const carForwardX = Math.cos(pose.heading), carForwardZ = Math.sin(pose.heading);
  function carPoint([along, y, across]) {
    return camera(pose.x + carForwardX * along - carForwardZ * across, y,
      pose.z + carForwardZ * along + carForwardX * across);
  }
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
    ['#255953', '#2e665e', '#214842', '#2a6860', '#53877b']);
  if (!onboard) {
    addBody(-.27, .24, .265, .401, halfWidth * .84, -.17, .10, halfWidth * .66,
      ['#293d3e', '#304746', '#384b4c', '#516c69', '#385b57']);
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

function createDriveReplayViewer({ panel, canvas, onboard, chase, orbitButton, orbitHelp,
  original, referenceOriginal, corrected, ideal, rotationComparison, unchangedHeading, jumpToCorrection, play, seek, timeLabel,
  status, video, driveStart, footage }) {
  const views = { chase, onboard, orbit: orbitButton };
  const headingModes = { before: original, beforeReference: referenceOriginal, points: corrected, ideal };
  let loadCourse, course, context, frame, renderedAt, playLabel;
  let view = 'chase', orbit, pointer, headingMode = 'points';

  function paint(force = false) {
    if (!panel.open || !course || !context) return;
    const time = video.currentTime;
    seek.value = String(time);
    const label = formatTimelineTime(time);
    if (timeLabel.textContent !== label) timeLabel.textContent = label;

    const trackTime = Math.max(0, Math.min(course.duration, time - driveStart()));
    const visiblePoints = course[headingMode] ?? course.points;
    const visibleCourse = { ...course, points: visiblePoints,
      sourcePoints: headingMode === 'before' || headingMode === 'beforeReference' ? visiblePoints : course.sourcePoints };
    footage?.update({ course: visibleCourse, time: trackTime,
      playing: !video.paused && !video.ended && !video.seeking && time >= driveStart() && time < driveStart() + course.duration,
      rate: video.playbackRate });
    if (!force && renderedAt === trackTime) return;
    renderedAt = trackTime;
    drawDriveReplay(context, visibleCourse, trackTime, view, orbit);
    const inDrive = time >= driveStart() && time <= driveStart() + course.duration;
    const message = inDrive && replayPoseAt(course, trackTime).gap ? 'replayMissingPosition' : '';
    if (status.dataset.message !== message) {
      status.dataset.message = message;
      setUiText(status, message);
    }
  }

  function stopDrawing() {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
  }

  function tick() {
    frame = undefined;
    sync();
  }

  function sync() {
    if (!panel.open || !course || !context) return;
    const knownDuration = Number.isFinite(video.duration) && video.duration > 0;
    seek.disabled = !knownDuration;
    jumpToCorrection.disabled = !knownDuration;
    if (knownDuration && Number(seek.max) !== video.duration) seek.max = String(video.duration);
    const playing = !video.paused && !video.ended;
    const label = playing ? 'replayPause' : 'replayPlay';
    if (label !== playLabel) {
      setUiText(play, label);
      playLabel = label;
    }
    paint();
    if (playing && frame === undefined) frame = requestAnimationFrame(tick);
    if (!playing) stopDrawing();
  }

  function setView(next) {
    if (next === 'orbit' && !orbit && course) {
      const pose = replayPoseAt(course, video.currentTime - driveStart());
      orbit = { yaw: pose.heading - .7, pitch: .47 };
    }
    pointer = undefined;
    view = next;
    for (const [name, button] of Object.entries(views)) button.setAttribute('aria-pressed', String(name === view));
    orbitHelp.hidden = view !== 'orbit';
    canvas.tabIndex = view === 'orbit' ? 0 : -1;
    canvas.classList.toggle('orbitCamera', view === 'orbit');
    if (view === 'orbit') canvas.setAttribute('aria-describedby', orbitHelp.id);
    else canvas.removeAttribute('aria-describedby');
    paint(true);
  }

  function selectHeading(mode) {
    headingMode = mode;
    for (const [name, button] of Object.entries(headingModes)) button.setAttribute('aria-pressed', String(name === mode));
    paint(true);
  }

  function rotate(dx, dy) {
    orbit.yaw += dx;
    orbit.pitch = Math.max(.12, Math.min(1.42, orbit.pitch + dy));
    paint(true);
  }

  panel.ontoggle = () => {
    if (!panel.open) {
      stopDrawing();
      footage?.update(null);
      pointer = undefined;
      return;
    }
    if (!loadCourse) return;
    if (course === undefined) course = loadCourse();
    context ??= canvas.getContext('2d');
    const available = Boolean(course && context);
    rotationComparison.hidden = !available || !(course.before || course.beforeReference || course.ideal);
    original.hidden = !available || !course.before;
    referenceOriginal.hidden = !available || !course.beforeReference;
    ideal.hidden = !available || !course.ideal;
    unchangedHeading.hidden = !available || Number.isFinite(course.firstCorrection);
    jumpToCorrection.hidden = !available || !Number.isFinite(course.firstCorrection);
    if (available) setUiText(corrected, course.beforeReference ? 'replayAfterReference' :
      course.before ? 'replayAfterRotation' : 'replayDetectedRun');
    canvas.hidden = !available;
    play.disabled = !available;
    for (const button of Object.values(views)) button.disabled = !available;
    if (!available) {
      seek.disabled = true;
      setUiText(status, 'replayUnavailable');
      return;
    }
    sync();
  };

  for (const [name, button] of Object.entries(views)) button.onclick = () => setView(name);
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
  jumpToCorrection.onclick = () => {
    if (!Number.isFinite(course?.firstCorrection) || !Number.isFinite(video.duration)) return;
    video.currentTime = Math.min(video.duration, driveStart() + course.firstCorrection);
    sync();
  };

  canvas.onpointerdown = event => {
    if (view !== 'orbit' || !orbit || pointer || event.button !== 0) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  };
  canvas.onpointermove = event => {
    if (pointer?.id !== event.pointerId) return;
    const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    rotate(-dx * .012, dy * .012);
  };
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = event => {
    if (pointer?.id === event.pointerId) pointer = undefined;
  };
  canvas.onkeydown = event => {
    if (view !== 'orbit' || !orbit) return;
    const arrows = { ArrowLeft: [-.14, 0], ArrowRight: [.14, 0], ArrowUp: [0, .12], ArrowDown: [0, -.12] };
    if (!arrows[event.key]) return;
    event.preventDefault();
    rotate(...arrows[event.key]);
  };

  return {
    setCourse(load, sourceUrl) {
      stopDrawing();
      footage?.setSource(sourceUrl);
      loadCourse = load;
      course = orbit = renderedAt = undefined;
      panel.open = false;
      panel.hidden = !load;
      status.dataset.message = '';
      setUiText(status, '');
      rotationComparison.hidden = true;
      unchangedHeading.hidden = true;
      jumpToCorrection.hidden = true;
      selectHeading('points');
      setView('chase');
    },
    sync,
  };
}
