// Angle analysis uses recorded observations without decoding or detecting the car again.
const analysisGapSeconds = .28;
const movingAnalysisGapSeconds = .82;
const toDegrees = radians => radians * 180 / Math.PI;

function nearbyPosition(frames, index, direction) {
  const time = frames[index].t;
  for (let i = index + direction; i >= 0 && i < frames.length; i += direction) {
    const frame = frames[i];
    const distance = Math.abs(frame.t - time);
    if (frame.observation?.stopped || distance > .13) break;
    if (distance >= .045 && frame.observation) return frame.observation;
  }
  return null;
}

function analysisTravel(frames, index, preferTrajectory) {
  const observation = frames[index].observation;
  if (!observation || observation.stopped) return null;
  const { x, y, length, travel } = observation;
  const before = nearbyPosition(frames, index, -1), after = nearbyPosition(frames, index, 1);
  if (!before || !after) return travel;
  const inX = x - before.x, inY = y - before.y, outX = after.x - x, outY = after.y - y;
  const minDistance = Math.max(.5, length * .018);
  if (Math.min(Math.hypot(inX, inY), Math.hypot(outX, outY)) < minDistance) return travel;
  const localTurn = Math.abs(driftAngleDelta(toDegrees(Math.atan2(outY, outX)), toDegrees(Math.atan2(inY, inX))));
  if (localTurn > 65) return travel;
  const centered = toDegrees(Math.atan2(after.y - before.y, after.x - before.x));
  if (preferTrajectory && localTurn <= 40) return centered;
  if (travel === null) return centered;
  const difference = driftAngleDelta(centered, travel);
  if (Math.abs(difference) <= 25) return driftAngleDelta(travel + difference * .5, 0);
  return localTurn <= 32 ? centered : travel;
}

function fitTrajectoryPosition(points) {
  let total = 0, timeSum = 0, squaredSum = 0, cubeSum = 0, fourthSum = 0;
  let xSum = 0, ySum = 0, timeX = 0, timeY = 0, squaredX = 0, squaredY = 0;
  for (const { time, x, y, weight } of points) {
    const squared = time * time;
    total += weight;
    timeSum += weight * time;
    squaredSum += weight * squared;
    cubeSum += weight * squared * time;
    fourthSum += weight * squared * squared;
    xSum += weight * x;
    ySum += weight * y;
    timeX += weight * time * x;
    timeY += weight * time * y;
    squaredX += weight * squared * x;
    squaredY += weight * squared * y;
  }
  // Fit x(t) and y(t) to quadratics with the same time samples and weights.
  const variance = squaredSum - timeSum ** 2 / total;
  const covariance = cubeSum - timeSum * squaredSum / total;
  const squaredVariance = fourthSum - squaredSum ** 2 / total;
  const determinant = variance * squaredVariance - covariance ** 2;
  if (determinant <= 1e-8) return null;
  function coefficients(sum, first, second) {
    const timeCovariance = first - timeSum * sum / total;
    const squaredCovariance = second - squaredSum * sum / total;
    const velocity = (timeCovariance * squaredVariance - squaredCovariance * covariance) / determinant;
    const bend = (variance * squaredCovariance - covariance * timeCovariance) / determinant;
    return { velocity, bend, position: (sum - velocity * timeSum - bend * squaredSum) / total };
  }
  return { x: coefficients(xSum, timeX, squaredX), y: coefficients(ySum, timeY, squaredY) };
}

function fitObservedTrajectory(frames, index) {
  const frame = frames[index];
  const point = frame.observation;
  if (!point || point.stopped) return null;
  const before = nearbyPosition(frames, index, -1), after = nearbyPosition(frames, index, 1);
  if (!before || !after) return undefined;
  const { x, y, length } = point;
  const entering = Math.atan2(y - before.y, x - before.x);
  const leaving = Math.atan2(after.y - y, after.x - x);
  const turn = Math.abs(driftAngleDelta(toDegrees(leaving), toDegrees(entering)));
  const radius = turn > 35 ? .10 : .15;
  const points = [{ time: 0, x: 0, y: 0, weight: 1 }];
  for (const direction of [-1, 1]) {
    const count = points.length;
    let previousTime = frame.t;
    for (let i = index + direction; i >= 0 && i < frames.length; i += direction) {
      const next = frames[i];
      const time = (next.t - frame.t) / radius;
      if (Math.abs(time) > 1 || next.observation?.stopped || Math.abs(next.t - previousTime) > .10) break;
      if (!next.observation) continue;
      points.push({ time, x: next.observation.x - x, y: next.observation.y - y, weight: 1 - .55 * Math.abs(time) });
      previousTime = next.t;
    }
    if (points.length - count < 2) return undefined;
  }

  const initial = fitTrajectoryPosition(points);
  if (!initial) return undefined;
  const residuals = points.map(({ time, x, y }) => {
    const estimate = axis => axis.position + time * (axis.velocity + time * axis.bend);
    return Math.hypot(x - estimate(initial.x), y - estimate(initial.y));
  });
  const sorted = residuals.slice().sort((a, b) => a - b);
  const cutoff = Math.max(.65, length * .025, sorted[Math.floor(sorted.length / 2)] * 2.5);
  for (const [i, sample] of points.entries()) sample.weight *= Math.min(1, cutoff / Math.max(cutoff, residuals[i]));
  const refined = fitTrajectoryPosition(points) ?? initial;
  const vx = refined.x.velocity / radius, vy = refined.y.velocity / radius;
  if (Math.hypot(vx, vy) < Math.max(6, length * .3)) return null;
  return { x: x + refined.x.position, y: y + refined.y.position,
    vx, vy, ax: 2 * refined.x.bend / radius ** 2, ay: 2 * refined.y.bend / radius ** 2 };
}

function trajectoryTravel(frames, index) {
  const fit = fitObservedTrajectory(frames, index);
  return fit ? toDegrees(Math.atan2(fit.vy, fit.vx)) : fit;
}

function supportedFrontAnchor(section, frames, index, observedHeadings) {
  const heading = observedHeadings[index];
  if (heading === null) return null;
  const time = frames[section[index].index].t;
  for (const adjacent of [index - 1, index + 1]) {
    const other = section[adjacent];
    if (!other || observedHeadings[adjacent] === null) continue;
    const elapsed = Math.abs(frames[other.index].t - time);
    if (elapsed <= .12 && Math.abs(driftAngleDelta(heading, observedHeadings[adjacent])) <= 12 + 360 * elapsed) return heading;
  }
  return null;
}

function nearbyFrontSupport(section, frames, anchors, index) {
  const current = section[index];
  const observedTravel = frames[current.index].observation.travel;
  if (!Number.isFinite(observedTravel) || Math.abs(driftAngleDelta(observedTravel, current.travel)) > 20) return null;
  const forwardSide = Math.abs(driftAngleDelta(current.axis, current.travel)) <= 55 ? 0
    : Math.abs(driftAngleDelta(current.axis + 180, current.travel)) <= 55 ? 1 : null;
  if (forwardSide === null) return null;
  const candidate = current.axis + forwardSide * 180;
  let support = 0;
  for (const step of [-1, 1]) {
    for (let i = index + step; i >= 0 && i < section.length; i += step) {
      const other = section[i];
      const elapsed = Math.abs(frames[other.index].t - frames[current.index].t);
      if (elapsed > .65) break;
      if (anchors[i] === null) continue;
      const turn = driftAngleDelta(current.travel, other.travel);
      const expected = anchors[i] + turn;
      if (Math.abs(turn) <= 65 && Math.abs(driftAngleDelta(candidate, expected)) <= 35 &&
          Math.abs(driftAngleDelta(candidate, anchors[i])) <= 18 + 200 * elapsed) support++;
      break;
    }
  }
  return support ? { forwardSide, support } : null;
}

function chooseAnalysisFronts(section, frames, result, refineDirections) {
  if (!section.some(sample => sample.raw !== null)) return;
  const observedHeadings = refineDirections ? section.map(sample => {
    const observedTravel = frames[sample.index].observation.travel;
    if (sample.raw === null || Math.abs(sample.raw) > 75 || sample.frontWeight < .3 || !Number.isFinite(observedTravel) ||
        Math.abs(driftAngleDelta(observedTravel, sample.travel)) > 25) return null;
    const heading = driftAngleDelta(observedTravel + sample.raw, 0);
    const axialDifference = Math.abs(driftAngleDelta(heading, sample.axis));
    return Math.min(axialDifference, 180 - axialDifference) <= 30 ? heading : null;
  }) : null;
  const anchors = observedHeadings?.map((_, i) => supportedFrontAnchor(section, frames, i, observedHeadings));
  const back = new Uint8Array(section.length * 2);
  let costs = [0, 0];
  for (const [i, current] of section.entries()) {
    const previous = section[i - 1];
    const limit = previous ? 10 + 430 * (frames[current.index].t - frames[previous.index].t) : 1;
    const next = [0, 0];
    const anchor = anchors?.[i] ?? null;
    const support = anchors && anchor === null && (current.raw === null || Math.abs(current.raw) >= 125)
      ? nearbyFrontSupport(section, frames, anchors, i) : null;
    for (let side = 0; side < 2; side++) {
      const heading = current.axis + side * 180;
      const drift = driftAngleDelta(heading, current.travel);
      let evidence = current.raw === null ? .14 * (1 - Math.cos(drift * Math.PI / 180))
        : .95 * (Math.abs(driftAngleDelta(drift, current.raw)) / 180) ** 2;
      if (refineDirections) {
        const sideAgreement = Math.max(0, (Math.abs(drift) - 100) / 80);
        evidence = evidence * current.frontWeight + .32 * sideAgreement ** 2;
      }
      if (support) {
        evidence *= support.support === 2 ? .45 : .6;
        if (side !== support.forwardSide) evidence += support.support === 2 ? .9 : .65;
      }
      // Multiple aligned observations fix the front side even when distant frames favor the opposite side.
      if (anchor !== null && Math.abs(driftAngleDelta(heading, anchor)) > 90) evidence = Infinity;
      if (!previous) {
        next[side] = evidence;
        continue;
      }
      const first = costs[0] + (driftAngleDelta(heading, previous.axis) / limit) ** 2;
      const second = costs[1] + (driftAngleDelta(heading, previous.axis + 180) / limit) ** 2;
      back[i * 2 + side] = second < first ? 1 : 0;
      next[side] = evidence + Math.min(first, second);
    }
    costs = next;
  }

  let side = costs[1] < costs[0] ? 1 : 0;
  for (let i = section.length - 1; i >= 0; i--) {
    const { index, axis, travel, raw } = section[i];
    const heading = driftAngleDelta(axis + side * 180, 0);
    result[index] = { raw, heading, travel, angle: driftAngleDelta(heading, travel), inferred: raw === null };
    side = back[i * 2 + side];
  }
}

function isDirectionSpike(before, current, after, span) {
  const into = driftAngleDelta(current, before), out = driftAngleDelta(after, current);
  const minimumJump = 20 + 62 * span;
  return Math.sign(into) !== Math.sign(out) && Math.min(Math.abs(into), Math.abs(out)) > minimumJump &&
    Math.abs(driftAngleDelta(after, before)) <= 14 + 110 * span;
}

function canBridgeAngleGap(frames, start, end) {
  const span = frames[end].t - frames[start].t;
  if (span <= analysisGapSeconds) return true;
  if (span > movingAnalysisGapSeconds) return false;

  // Allow a longer body-angle gap only while position evidence supports continuous movement.
  let previous = frames[start];
  let distance = 0;
  for (let i = start + 1; i <= end; i++) {
    const current = frames[i];
    const dt = current.t - previous.t;
    const point = current.observation;
    if (dt > .14 || point?.stopped) return false;
    if (!point) continue;
    const movement = Math.hypot(point.x - previous.observation.x, point.y - previous.observation.y);
    if (movement > point.length * (.26 + 9 * dt)) return false;
    distance += movement;
    previous = current;
  }
  return previous === frames[end] && distance >= frames[end].observation.length * Math.max(.20, span * .44);
}

function canInterpolateDirections(frames, result, start, end) {
  const span = frames[end].t - frames[start].t;
  const from = result[start], to = result[end];
  const headingChange = Math.abs(driftAngleDelta(to.heading, from.heading));
  const travelChange = Math.abs(driftAngleDelta(to.travel, from.travel));
  const moving = span > analysisGapSeconds;
  return headingChange <= Math.min(moving ? 145 : 110, 14 + 420 * span) &&
    travelChange <= Math.min(moving ? 130 : 85, 12 + 360 * span) && canBridgeAngleGap(frames, start, end);
}

function suppressDriftSpikes(frames, result) {
  const spikes = [];
  for (let start = 1; start < result.length - 1; start++) {
    const before = result[start - 1];
    if (before.angle === null || result[start].angle === null) continue;
    for (let end = start + 1; end < result.length; end++) {
      const after = result[end];
      const span = frames[end].t - frames[start - 1].t;
      if (span > .22 || after.angle === null) break;
      const run = result.slice(start, end);
      const travelSpike = run.every(point => isDirectionSpike(before.travel, point.travel, after.travel, span));
      if (!travelSpike && !run.every(point => isDirectionSpike(before.heading, point.heading, after.heading, span))) continue;
      for (let index = start; index < end; index++) spikes.push(index);
      start = end - 1;
      break;
    }
  }
  for (const index of spikes) result[index].angle = null;
}

function suppressIsolatedDriftRuns(frames, result) {
  const maxSpan = .55;
  const maxEdgeGap = .18;
  for (let start = 0; start < result.length - 2; start++) {
    const from = result[start];
    if (from.angle === null) continue;
    let first = -1, last = -1;
    let departure = 0;
    for (let end = start + 1; end < result.length; end++) {
      const span = frames[end].t - frames[start].t;
      if (span > maxSpan || frames[end].observation?.stopped) break;
      const to = result[end];
      if (to.angle === null) continue;
      if (first < 0) {
        departure = driftAngleDelta(to.angle, from.angle);
        if (span > maxEdgeGap || Math.abs(departure) <= 24 + 150 * span) break;
        first = last = end;
        continue;
      }

      // An isolated run jumps away and back. A sustained turn can pass through the same angles.
      if (first !== last) {
        const exitGap = frames[end].t - frames[last].t;
        const change = driftAngleDelta(to.angle, from.angle);
        const returning = driftAngleDelta(result[last].angle, to.angle);
        if (exitGap <= maxEdgeGap && Math.abs(change) <= 12 + 45 * span && Math.sign(departure) === Math.sign(returning) &&
            Math.abs(returning) > 24 + 150 * exitGap && canInterpolateDirections(frames, result, start, end)) {
          const sign = Math.sign(departure);
          const isolated = result.slice(first, end).every(({ angle }, offset) => {
            const progress = (frames[first + offset].t - frames[start].t) / span;
            return angle === null || sign * driftAngleDelta(angle, from.angle + change * progress) >= 24;
          });
          if (isolated) {
            for (let i = first; i <= last; i++) result[i].angle = null;
            start = end - 1;
            break;
          }
        }
      }
      last = end;
    }
  }
}

function gapEdgeEvidence(frames, result, index, outward) {
  const current = result[index];
  const adjacent = index + outward;
  const neighbor = result[adjacent];
  const dt = neighbor ? Math.abs(frames[adjacent].t - frames[index].t) : Infinity;
  if (!neighbor || neighbor.angle === null || dt <= 0 || dt > .12) return { supported: false };

  const outerIndex = adjacent + outward;
  const outer = result[outerIndex];
  const outerDt = outer ? Math.abs(frames[outerIndex].t - frames[adjacent].t) : Infinity;
  const priorChange = outer && outer.angle !== null && outerDt > 0 && outerDt <= .12
    ? driftAngleDelta(neighbor.angle, outer.angle) * dt / outerDt : 0;
  const turn = driftAngleDelta(current.angle, neighbor.angle);
  const supported = Math.abs(turn) <= 22 + 180 * dt || Math.abs(driftAngleDelta(turn, priorChange)) <= 17 + 130 * dt;
  return { supported, spike: !supported, adjacent };
}

function removeUnreliableGapEdges(frames, result) {
  const rejected = new Set();
  let start = -1;
  for (const [end, frame] of frames.entries()) {
    if (frame.observation?.stopped) start = -1;
    if (result[end].angle === null) continue;
    if (start >= 0 && end - start > 1) {
      const left = gapEdgeEvidence(frames, result, start, -1);
      const right = gapEdgeEvidence(frames, result, end, 1);
      const from = left.spike ? left.adjacent : start;
      const to = right.spike ? right.adjacent : end;
      const change = Math.abs(driftAngleDelta(result[to].angle, result[from].angle));
      // Only discard measured edges if the observations outside them tell a consistent story.
      if ((left.spike || right.spike) && change <= 30 && canInterpolateDirections(frames, result, from, to)) {
        if (left.spike) rejected.add(start);
        if (right.spike) rejected.add(end);
      }
    }
    start = end;
  }
  for (const index of rejected) result[index].angle = null;
}

function hasReliableGapEdges(frames, result, start, end) {
  const left = gapEdgeEvidence(frames, result, start, -1);
  const right = gapEdgeEvidence(frames, result, end, 1);
  if (left.spike || right.spike) return false;
  const change = Math.abs(driftAngleDelta(result[end].angle, result[start].angle));
  return (left.supported && right.supported) || change <= 24;
}

function frontObservationIsAmbiguous(observation) {
  // Tracking can temporarily display a predicted front after rejecting the measured rectangle.
  return Boolean(observation) && (observation.frontMeasured === false ||
    !Number.isFinite(observation.raw) || !Number.isFinite(observation.axis) ||
    (Number.isFinite(observation.aspectRatio) && observation.aspectRatio < 1.25));
}

function canResolveAmbiguousFront(frames, result, start, end) {
  let hasAmbiguousFront = false;
  for (let i = start + 1; i < end; i++) {
    if (frontObservationIsAmbiguous(frames[i].observation)) {
      hasAmbiguousFront = true;
      break;
    }
  }
  if (!hasAmbiguousFront) return true;

  const before = result[start], after = result[end];
  const span = frames[end].t - frames[start].t;
  const frontChange = Math.abs(driftAngleDelta(after.heading, before.heading));
  const travelChange = Math.abs(driftAngleDelta(after.travel, before.travel));
  const driftChange = Math.abs(driftAngleDelta(after.angle, before.angle));
  // A real cutback can cross zero quickly. A nearly opposite front across a short gap is ambiguous.
  return !before.inferred && !after.inferred &&
    gapEdgeEvidence(frames, result, start, -1).supported && gapEdgeEvidence(frames, result, end, 1).supported &&
    frontChange <= Math.min(90, 18 + 300 * span) && travelChange <= Math.min(85, 16 + 300 * span) &&
    driftChange <= Math.min(85, 18 + 300 * span);
}

function repairUnstableFrontRuns(frames, result, travel) {
  const maxSpan = .55;
  const maxFrameGap = .12;
  const reliable = frames.map(({ observation }, i) => Number.isFinite(result[i].heading) && !result[i].inferred &&
    !frontObservationIsAmbiguous(observation) && frontObservationWeight(observation) >= .75);
  const supported = (i, neighbor) => reliable[i] && reliable[neighbor] &&
    Math.abs(frames[i].t - frames[neighbor].t) <= maxFrameGap &&
    Math.abs(driftAngleDelta(result[i].angle, result[neighbor].angle)) <= 16;
  let start = -1;
  for (let end = 0; end < frames.length; end++) {
    if (frames[end].observation?.stopped || !Number.isFinite(travel[end]) ||
        (end > 0 && frames[end].t - frames[end - 1].t > maxFrameGap)) start = -1;
    if (!reliable[end]) continue;
    if (start >= 0 && end - start > 1 && supported(end, end + 1)) {
      const span = frames[end].t - frames[start].t;
      const turn = driftAngleDelta(travel[end], travel[start]);
      const driftChange = driftAngleDelta(result[end].angle, result[start].angle);
      if (span <= maxSpan && Math.abs(turn) <= 60 && Math.abs(driftChange) <= 35) {
        let stableTravel = true, deviates = false;
        for (let i = start + 1; i < end; i++) {
          const elapsed = frames[i].t - frames[i - 1].t;
          const progress = (frames[i].t - frames[start].t) / span;
          stableTravel &&= Math.abs(driftAngleDelta(travel[i], travel[i - 1])) <= 6 + 170 * elapsed &&
            Math.abs(driftAngleDelta(travel[i], travel[start] + turn * progress)) <= 16;
          deviates ||= Number.isFinite(result[i].angle) &&
            Math.abs(driftAngleDelta(result[i].angle, result[start].angle + driftChange * progress)) >= 24;
        }
        if (stableTravel && deviates &&
            Math.abs(driftAngleDelta(travel[end], travel[end - 1])) <= 6 + 170 * (frames[end].t - frames[end - 1].t) &&
            canBridgeAngleGap(frames, start, end)) {
          const driftAt = directionCurve(frames, result, start, end, 'angle');
          for (let i = start + 1; i < end; i++) {
            const angle = driftAngleDelta(driftAt((frames[i].t - frames[start].t) / span), 0);
            result[i] = { ...result[i], angle, heading: driftAngleDelta(travel[i] + angle, 0),
              travel: travel[i], inferred: true };
          }
        }
      }
    }
    start = supported(end, end - 1) ? end : -1;
  }
}

function directionCurve(frames, result, start, end, key, delta = driftAngleDelta(result[end][key], result[start][key])) {
  const from = result[start][key];
  if (Math.abs(delta) < .01) return () => from;
  const span = frames[end].t - frames[start].t;

  function endpointSlope(index, neighbor) {
    const sample = result[neighbor];
    if (!sample || sample.angle === null || sample.inferred) return 1;
    const dt = frames[neighbor].t - frames[index].t;
    if (!dt || Math.abs(dt) > .12) return 1;
    const rate = driftAngleDelta(sample[key], result[index][key]) / dt;
    return Math.max(0, Math.min(2.5, rate * span / delta));
  }

  // Match the measured slopes at the edges, without overshooting either endpoint.
  let entering = endpointSlope(start, start - 1), leaving = endpointSlope(end, end + 1);
  const magnitude = Math.hypot(entering, leaving);
  if (magnitude > 3) {
    entering *= 3 / magnitude;
    leaving *= 3 / magnitude;
  }
  return progress => {
    const rest = 1 - progress;
    const fraction = progress * progress * (3 - 2 * progress) +
      entering * progress * rest * rest - leaving * progress * progress * rest;
    return from + delta * fraction;
  };
}

function smoothDriftAnalysis(frames, result) {
  return result.map((point, index) => {
    if (point.angle === null || point.inferred || index === 0 || index === result.length - 1) return point;
    let left = index, right = index;
    while (left > 0 && frames[index].t - frames[left - 1].t <= .14 && result[left - 1].angle !== null) left--;
    while (right < result.length - 1 && frames[right + 1].t - frames[index].t <= .14 && result[right + 1].angle !== null) right++;
    if (left === index || right === index) return point;
    function smooth(direction) {
      // A local line fit reduces vibration without flattening a continuous change of direction.
      let weight = 0, timeSum = 0, squaredTime = 0, valueSum = 0, timeValue = 0;
      for (let i = left; i <= right; i++) {
        const time = frames[i].t - frames[index].t;
        const sampleWeight = (1 - Math.abs(time) / .15) * (result[i].inferred ? .65 : 1);
        const residual = driftAngleDelta(result[i][direction], point[direction]);
        weight += sampleWeight;
        timeSum += sampleWeight * time;
        squaredTime += sampleWeight * time * time;
        valueSum += sampleWeight * residual;
        timeValue += sampleWeight * time * residual;
      }
      const denominator = weight * squaredTime - timeSum * timeSum;
      if (denominator <= 1e-8) return point[direction];
      const adjustment = (valueSum * squaredTime - timeSum * timeValue) / denominator;
      return Math.abs(adjustment) < 2 ? point[direction]
        : point[direction] + Math.sign(adjustment) * Math.min(10, Math.abs(adjustment) * .65);
    }
    const heading = smooth('heading'), travel = smooth('travel');
    return { ...point, measuredAngle: point.angle, measuredHeading: point.heading, measuredTravel: point.travel,
      heading, travel, angle: driftAngleDelta(heading, travel) };
  });
}

function analyzeDriftFrames(frames, { refineDirections = false } = {}) {
  let result = frames.map(({ observation }) => ({ raw: observation?.raw ?? null, angle: null, inferred: false }));
  const travel = frames.map((_, index) => {
    const refined = refineDirections ? trajectoryTravel(frames, index) : undefined;
    return refined === undefined ? analysisTravel(frames, index, refineDirections) : refined;
  });
  let section = [];
  for (const [index, { observation }] of frames.entries()) {
    const previous = section.at(-1);
    const usable = !observation?.stopped && Number.isFinite(observation?.axis) && travel[index] !== null &&
      (!refineDirections || !frontObservationIsAmbiguous(observation));
    if (observation?.stopped || (usable && previous && !canBridgeAngleGap(frames, previous.index, index))) {
      chooseAnalysisFronts(section, frames, result, refineDirections);
      section = [];
    }
    if (usable) {
      section.push({ index, axis: observation.axis, travel: travel[index], raw: observation.raw,
        frontWeight: frontObservationWeight(observation) });
    }
  }
  chooseAnalysisFronts(section, frames, result, refineDirections);

  if (refineDirections) repairUnstableFrontRuns(frames, result, travel);
  suppressDriftSpikes(frames, result);
  suppressIsolatedDriftRuns(frames, result);
  removeUnreliableGapEdges(frames, result);
  // Build the interpolation from the final measured values so smoothing cannot move the join afterwards.
  result = smoothDriftAnalysis(frames, result);

  let start = -1;
  for (const [index, frame] of frames.entries()) {
    if (frame.observation?.stopped) start = -1;
    if (result[index].angle === null) continue;
    if (start >= 0 && index - start > 1) {
      const span = frame.t - frames[start].t;
      if (hasReliableGapEdges(frames, result, start, index) && canInterpolateDirections(frames, result, start, index) &&
          (!refineDirections || canResolveAmbiguousFront(frames, result, start, index))) {
        const angleAt = directionCurve(frames, result, start, index, 'angle');
        const directionAt = directionCurve(frames, result, start, index, 'travel');
        for (let i = start + 1; i < index; i++) {
          const progress = (frames[i].t - frames[start].t) / span;
          const angle = driftAngleDelta(angleAt(progress), 0);
          const direction = directionAt(progress);
          const heading = driftAngleDelta(direction + angle, 0);
          result[i] = { ...result[i], heading, travel: direction, angle, inferred: true };
        }
      }
    }
    start = index;
  }
  return result;
}

function frontObservationWeight(observation) {
  if (!Number.isFinite(observation?.aspectRatio)) return 1;
  return Math.max(.15, Math.min(1, (observation.aspectRatio - 1) / .6));
}

function solveDriftCurve(diagonal, firstBand, secondBand, target) {
  // Cholesky factorization of the five-diagonal normal equations.
  for (let i = 0; i < target.length; i++) {
    if (i >= 2) secondBand[i] /= diagonal[i - 2];
    if (i >= 1) firstBand[i] = (firstBand[i] - secondBand[i] * firstBand[i - 1]) / diagonal[i - 1];
    diagonal[i] = Math.sqrt(diagonal[i] - firstBand[i] ** 2 - secondBand[i] ** 2);
    if (!Number.isFinite(diagonal[i]) || diagonal[i] <= 0) return false;
    if (i >= 1) target[i] -= firstBand[i] * target[i - 1];
    if (i >= 2) target[i] -= secondBand[i] * target[i - 2];
    target[i] /= diagonal[i];
  }
  for (let i = target.length - 1; i >= 0; i--) {
    if (i + 1 < target.length) target[i] -= firstBand[i + 1] * target[i + 1];
    if (i + 2 < target.length) target[i] -= secondBand[i + 2] * target[i + 2];
    target[i] /= diagonal[i];
  }
  return true;
}

function fitAngularSection(frames, baseline, result, start, end,
  { key, measuredKey, stiffnessTime, observationWeight, inferredWeight = 0, referenceKey }) {
  const size = end - start;
  const values = new Float64Array(size);
  const weights = new Float64Array(size);
  let observations = 0, referenceAngle;
  for (let i = 0; i < size; i++) {
    const sample = baseline[start + i];
    const angle = sample[measuredKey] ?? sample[key];
    if (referenceKey) {
      // Keep the heading on the same revolution as its reference before fitting the curve.
      const reference = sample[referenceKey];
      referenceAngle = i === 0 ? reference : referenceAngle + driftAngleDelta(reference, referenceAngle % 360);
      values[i] = referenceAngle + driftAngleDelta(angle, reference);
    } else {
      values[i] = i === 0 ? angle : values[i - 1] + driftAngleDelta(angle, values[i - 1] % 360);
    }
    weights[i] = sample.inferred ? inferredWeight : (observationWeight?.(frames[start + i].observation) ?? 1);
    if (weights[i] > 0) observations++;
  }
  if (observations < 3) return;

  const penalty = new Float64Array(size), neighborPenalty = new Float64Array(size), skipPenalty = new Float64Array(size);
  for (let i = 1; i < size - 1; i++) {
    const left = (frames[start + i].t - frames[start + i - 1].t) / stiffnessTime;
    const right = (frames[start + i + 1].t - frames[start + i].t) / stiffnessTime;
    // Penalize angular acceleration using the actual spacing of the decoded observations.
    const scale = 2 / (left + right);
    const a = scale / left, c = scale / right, b = -a - c;
    penalty[i - 1] += a * a;
    penalty[i] += b * b;
    penalty[i + 1] += c * c;
    neighborPenalty[i] += a * b;
    neighborPenalty[i + 1] += b * c;
    skipPenalty[i + 1] += a * c;
  }

  const diagonal = new Float64Array(size), firstBand = new Float64Array(size), secondBand = new Float64Array(size);
  let estimate = values;
  for (let pass = 0; pass < 4; pass++) {
    diagonal.set(penalty);
    firstBand.set(neighborPenalty);
    secondBand.set(skipPenalty);
    const target = new Float64Array(size);
    for (let i = 0; i < size; i++) {
      if (!weights[i]) continue;
      const residual = Math.abs(values[i] - estimate[i]);
      // Huber weights limit the pull of an isolated reading.
      const weight = weights[i] * (residual > 9 ? 9 / residual : 1);
      diagonal[i] += weight;
      target[i] = weight * values[i];
    }
    if (!solveDriftCurve(diagonal, firstBand, secondBand, target)) return;
    estimate = target;
  }

  for (let i = 0; i < size; i++) {
    result[start + i] = driftAngleDelta(estimate[i] % 360, 0);
  }
}

function fitAngularSeries(frames, baseline, options) {
  const result = baseline.map(sample => sample.angle === null ? null : (sample[options.key] ?? null));
  let start = 0;
  for (let i = 0; i <= frames.length; i++) {
    if (baseline[i]?.angle == null) {
      if (i - start >= 3) fitAngularSection(frames, baseline, result, start, i, options);
      start = i + 1;
    } else if (i > start && (frames[i].t <= frames[i - 1].t || frames[i].t - frames[i - 1].t > .18 ||
        (options.splitOnFrontFlip && Math.abs(driftAngleDelta(baseline[i].heading, baseline[i - 1].heading)) > 110))) {
      if (i - start >= 3) fitAngularSection(frames, baseline, result, start, i, options);
      start = i;
    }
  }
  return result;
}

function fitDriftCurve(frames, baseline) {
  const angles = fitAngularSeries(frames, baseline, { key: 'angle', measuredKey: 'measuredAngle', stiffnessTime: .055 });
  return baseline.map((sample, i) => sample.angle === null ? sample : { ...sample, previousAngle: sample.angle,
    angle: angles[i], heading: driftAngleDelta(sample.travel + angles[i], 0) });
}

function analyzeDriftDirections(frames) {
  const previous = fitDriftCurve(frames, analyzeDriftFrames(frames));
  const baseline = analyzeDriftFrames(frames, { refineDirections: true });
  const heading = fitAngularSeries(frames, baseline, { key: 'heading', measuredKey: 'measuredHeading', stiffnessTime: .05,
    observationWeight: frontObservationWeight, splitOnFrontFlip: true });
  const travel = fitAngularSeries(frames, baseline, { key: 'travel', measuredKey: 'measuredTravel', stiffnessTime: .065 });
  const directional = baseline.map((sample, i) => ({ ...sample, heading: heading[i], travel: travel[i],
    angle: sample.angle === null ? null : driftAngleDelta(heading[i], travel[i]) }));
  const angles = fitAngularSeries(frames, directional, { key: 'angle', stiffnessTime: .025, splitOnFrontFlip: true });
  return directional.map((sample, i) => ({ ...sample, angle: angles[i], previousAngle: previous[i].angle }));
}
