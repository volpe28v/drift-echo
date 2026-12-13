// This pass only uses saved observations. It does not run the detector or change the export.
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

function analysisTravel(frames, index) {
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
  if (travel === null) return centered;
  const difference = driftAngleDelta(centered, travel);
  if (Math.abs(difference) <= 25) return driftAngleDelta(travel + difference * .5, 0);
  return localTurn <= 32 ? centered : travel;
}

function chooseAnalysisFronts(section, frames, result) {
  if (!section.some(sample => sample.raw !== null)) return;
  const back = new Uint8Array(section.length * 2);
  let costs = [0, 0];
  for (const [i, current] of section.entries()) {
    const previous = section[i - 1];
    const limit = previous ? 10 + 430 * (frames[current.index].t - frames[previous.index].t) : 1;
    const next = [0, 0];
    for (let side = 0; side < 2; side++) {
      const heading = current.axis + side * 180;
      const drift = driftAngleDelta(heading, current.travel);
      const evidence = current.raw === null ? .14 * (1 - Math.cos(drift * Math.PI / 180))
        : .95 * (Math.abs(driftAngleDelta(drift, current.raw)) / 180) ** 2;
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

function directionCurve(frames, result, start, end, key) {
  const from = result[start][key];
  const delta = driftAngleDelta(result[end][key], from);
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
    return { ...point, heading, travel, angle: driftAngleDelta(heading, travel) };
  });
}

function analyzeDriftFrames(frames) {
  let result = frames.map(({ observation }) => ({ raw: observation?.raw ?? null, angle: null, inferred: false }));
  const travel = frames.map((_, index) => analysisTravel(frames, index));
  let section = [];
  for (const [index, { observation }] of frames.entries()) {
    const previous = section.at(-1);
    const usable = !observation?.stopped && Number.isFinite(observation?.axis) && travel[index] !== null;
    if (observation?.stopped || (usable && previous && !canBridgeAngleGap(frames, previous.index, index))) {
      chooseAnalysisFronts(section, frames, result);
      section = [];
    }
    if (usable) {
      section.push({ index, axis: observation.axis, travel: travel[index], raw: observation.raw });
    }
  }
  chooseAnalysisFronts(section, frames, result);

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
      if (hasReliableGapEdges(frames, result, start, index) && canInterpolateDirections(frames, result, start, index)) {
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
