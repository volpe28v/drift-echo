function createCarObserver(track, interval) {
  let lastFrame = null;
  return (frame, position) => {
    const last = track.samples.at(-1);
    const { x, y, w, h } = track.box;
    const expected = position ?? (last
      ? { x: last.x + last.vx * interval, y: last.y + last.vy * interval }
      : { x: x + w / 2, y: y + h / 2 });
    const observed = motionCar(lastFrame, frame, expected, track.box);
    lastFrame = frame;
    return observed;
  };
}

const reverseSampleInterval = .10;

function createReverseCarSearch(seed, selectedCar, backgroundFrame) {
  const { box, shape } = selectedCar;
  const size = Math.max(box.w, box.h, shape.length) * 1.15;
  const capture = { box: { w: size, h: size } };
  let last = seed, previous = null, laterFrame = null, referenceFrame = null;
  return (frame, time) => {
    const elapsed = last.t - time;
    const scale = previous ? Math.min(2, elapsed / (previous.t - last.t)) : 0;
    const expected = {
      x: last.x + (last.x - (previous?.x ?? last.x)) * scale,
      y: last.y + (last.y - (previous?.y ?? last.y)) * scale,
    };
    const motion = motionCar(laterFrame, frame, expected, box);
    laterFrame = frame;
    if (elapsed <= 0) {
      referenceFrame = frame;
      return null;
    }

    for (const point of [motion, expected]) {
      if (!point || Math.hypot(point.x - expected.x, point.y - expected.y) > size * .85) continue;
      const sprite = captureSpritePixels(frame, point, seed.t - time, capture, { backgroundFrame });
      const rectangle = fitCarRectangle(sprite, capture.mask, shape.length);
      // A foreshortened silhouette can still locate the car even when its body axis is ambiguous.
      if (!rectangle || rectangle.length < shape.length * .22 || rectangle.length > shape.length * 1.75 ||
          Math.hypot(rectangle.x - expected.x, rectangle.y - expected.y) > size * .85) continue;
      previous = last;
      last = { t: time, x: rectangle.x, y: rectangle.y, n: capture.mask.count,
        heading: rectangle.apparentLength !== undefined ? rectangle.heading : undefined };
      referenceFrame = frame;
      return last;
    }
    // A stopped car can be part of the median background. Keep its position only
    // while the actual image around the last confirmed car still matches.
    if (!motion && matchesCarPatch(referenceFrame, frame, last, box)) {
      previous = last;
      last = { ...last, t: time };
      return last;
    }
    return null;
  };
}

function matchesCarPatch(reference, frame, position, box) {
  if (!reference || reference.W !== frame.W || reference.H !== frame.H) return false;
  const centerX = position.x * frame.scale, centerY = position.y * frame.scale;
  const halfWidth = Math.max(3, box.w * frame.scale * .22);
  const halfHeight = Math.max(3, box.h * frame.scale * .22);
  const left = Math.max(0, Math.ceil(centerX - halfWidth)), right = Math.min(frame.W, Math.floor(centerX + halfWidth));
  const top = Math.max(0, Math.ceil(centerY - halfHeight)), bottom = Math.min(frame.H, Math.floor(centerY + halfHeight));
  let total = 0, matching = 0;
  for (let y = top; y < bottom; y += 3) {
    for (let x = left; x < right; x += 3) {
      const k = (y * frame.W + x) * 4;
      const distance = Math.abs(frame.p[k] - reference.p[k]) + Math.abs(frame.p[k + 1] - reference.p[k + 1]) +
        Math.abs(frame.p[k + 2] - reference.p[k + 2]);
      if (distance < 46) matching++;
      total++;
    }
  }
  return total >= 9 && matching >= total * .82;
}

function selectionPositionAt(positions, time) {
  const index = sampleIndexAtOrBefore(positions, time);
  const left = positions[index], right = positions[index + 1];
  if (left && right && right.t - left.t <= reverseSampleInterval * 2.1) {
    const fraction = (time - left.t) / (right.t - left.t);
    const axialOffset = left.heading !== undefined && right.heading !== undefined
      ? .5 * normalizeAngle(2 * (right.heading - left.heading)) : 0;
    const heading = left.heading === undefined ? right.heading : left.heading + fraction * axialOffset;
    return { x: left.x + (right.x - left.x) * fraction, y: left.y + (right.y - left.y) * fraction, n: left.n, heading };
  }
  if (left && time - left.t <= reverseSampleInterval * .65) return left;
  if (right && right.t - time <= reverseSampleInterval * .65) return right;
  return null;
}

function motionCar(last, frame, expected, box) {
  if (!last) return null;
  const scale = frame.scale;
  const centerX = expected.x * scale, centerY = expected.y * scale;
  const radius = Math.max(box.w, box.h) * scale * 2.6;
  const left = Math.max(1, Math.floor(centerX - radius));
  const right = Math.min(frame.W - 1, Math.ceil(centerX + radius));
  const top = Math.max(1, Math.floor(centerY - radius));
  const bottom = Math.min(frame.H - 1, Math.ceil(centerY + radius));
  let sum = 0, mx = 0, my = 0, n = 0;
  for (let y = top; y < bottom; y += 2) {
    for (let x = left; x < right; x += 2) {
      const k = (y * frame.W + x) * 4;
      const r = frame.p[k], g = frame.p[k + 1], b = frame.p[k + 2];
      const change = Math.abs(r - last.p[k]) + Math.abs(g - last.p[k + 1]) + Math.abs(b - last.p[k + 2]);
      if (change <= 74) continue;
      const near = Math.hypot(x - centerX, y - centerY);
      const weight = change * Math.max(.08, 1 - near / radius);
      sum += weight;
      mx += x * weight;
      my += y * weight;
      n++;
    }
  }
  return n < 9 || !sum ? null : { x: mx / sum / scale, y: my / sum / scale, n };
}

function sampleIndexAtOrBefore(samples, time) {
  let low = 0;
  let high = samples.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (samples[mid].t <= time) low = mid + 1;
    else high = mid;
  }
  return low - 1;
}

function normalizeAngle(angle) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

const driftAngleGapSeconds = .12;

// How far `angle` is turned from `reference`, from -180 up to 180 degrees, however many turns apart the two are.
function driftAngleDelta(angle, reference) {
  const turn = (angle - reference + 540) % 360;
  return (turn < 0 ? turn + 360 : turn) - 180;
}

function createDriftAngleFilter() {
  let accepted = null;
  let pending = null;
  let smoothed = null;
  let updatedAt = 0;

  return (time, angle) => {
    if (accepted && time - accepted.t > driftAngleGapSeconds) {
      accepted = pending = smoothed = null;
    }
    if (!Number.isFinite(angle)) {
      pending = null;
      return { angle: smoothed, held: smoothed !== null };
    }

    const jumpLimit = 16 + 180 * Math.min(.1, time - updatedAt);
    if (accepted && Math.abs(driftAngleDelta(angle, accepted.angle)) > jumpLimit) {
      // Hold the previous angle until neighboring frames support a sudden change.
      if (!pending || time - pending.t > .075 || Math.abs(driftAngleDelta(angle, pending.angle)) > jumpLimit) {
        pending = { since: time, t: time, angle, count: 1 };
      } else {
        pending.t = time;
        pending.angle = angle;
        pending.count++;
      }
      if (pending.count < 3 || time - pending.since < .05) {
        updatedAt = time;
        return { angle: smoothed, held: true };
      }
    }

    const weight = 1 - Math.exp(-(time - updatedAt) / .045);
    smoothed = smoothed === null ? angle : driftAngleDelta(smoothed + weight * driftAngleDelta(angle, smoothed), 0);
    accepted = { t: time, angle };
    pending = null;
    updatedAt = time;
    return { angle: smoothed, held: false };
  };
}

function followCarRectangle(rectangle, lastFront, time) {
  const elapsed = Math.max(0, time - lastFront.t);
  const rotation = Math.max(-.60, Math.min(.60, lastFront.turnRate * Math.min(elapsed, .10)));
  const prediction = normalizeAngle(lastFront.heading + rotation);
  if (!rectangle) return { heading: prediction, reliable: false };

  // Project the previous front through the turn, then choose the nearest end of this rectangle.
  const offset = .5 * normalizeAngle(2 * (rectangle.heading - prediction));
  if (Math.abs(offset) > Math.min(1.05, .30 + 8 * elapsed)) {
    return { heading: prediction, reliable: false };
  }

  const heading = normalizeAngle(prediction + offset);
  const rate = elapsed > 0 && elapsed <= .18 ? normalizeAngle(heading - lastFront.heading) / elapsed : 0;
  const turnRate = .55 * lastFront.turnRate + .45 * Math.max(-8, Math.min(8, rate));
  return { heading, turnRate, reliable: true };
}

function createCarOrientation(initialHeading) {
  let front = initialHeading === undefined ? null : { heading: initialHeading, t: 0, turnRate: 0 };
  let locked = false;
  let alignment = null;
  let reverseAlignment = null;
  let projectedReverse = null;
  const maxGap = .75;
  const predictionLimit = .12;
  const alignmentGap = .2;
  const minAlignment = .5;

  function recordReverse(evidence, time) {
    if (!evidence || time - evidence.lastAt > .15) return { since: time, lastAt: time, count: 1 };
    evidence.lastAt = time;
    evidence.count++;
    return evidence;
  }

  return (rectangle, travel, time, projectedAlignment) => {
    if (!front) {
      if (!rectangle) return { heading: undefined, drift: null, frontValid: false };
      front = { heading: rectangle.heading, t: time, turnRate: 0 };
    }
    if (time - front.t > maxGap) {
      locked = false;
      alignment = null;
      reverseAlignment = null;
      projectedReverse = null;
      if (rectangle) front = { heading: rectangle.heading, t: time, turnRate: 0 };
    }
    const pose = followCarRectangle(rectangle, front, time);
    const angleFromTravel = heading => normalizeAngle(heading - travel) * 180 / Math.PI;
    if (!pose.reliable) {
      const frontValid = locked && time - front.t <= predictionLimit;
      const drift = frontValid && travel !== undefined ? angleFromTravel(pose.heading) : null;
      return { heading: pose.heading, drift, frontValid, frontMeasured: false };
    }

    front = { heading: pose.heading, t: time, turnRate: pose.turnRate };
    const projection = travel === undefined ? 0 : Math.cos(front.heading - travel);
    // Match the projected short-edge alignment to the end currently tracked as the front.
    const axisSide = Math.sign(Math.cos(front.heading - rectangle.heading));
    const imageProjection = projectedAlignment * axisSide;
    const shortEdgeAgrees = Math.abs(projection) >= .28 && Math.abs(imageProjection) >= .52 &&
      Math.sign(projection) === Math.sign(imageProjection);
    // The long axis has two ends. Use consistent motion to choose the initial front.
    if (!locked) {
      if (Math.abs(projection) >= minAlignment || shortEdgeAgrees) {
        const side = Math.sign(projection);
        if (alignment?.side !== side || time - alignment.lastAt > alignmentGap) {
          alignment = { side, since: time, lastAt: time, count: 0 };
        }
        alignment.lastAt = time;
        alignment.count++;
        if (alignment.count >= 3 && time - alignment.since >= .12) {
          if (side < 0) front.heading = normalizeAngle(front.heading + Math.PI);
          locked = true;
          alignment = null;
        }
      }
    } else if (travel !== undefined) {
      reverseAlignment = projection <= -.60 ? recordReverse(reverseAlignment, time) : null;
      projectedReverse = shortEdgeAgrees && projection < 0 ? recordReverse(projectedReverse, time) : null;
      if ((reverseAlignment?.count >= 5 && time - reverseAlignment.since >= .4) ||
          (projectedReverse?.count >= 3 && time - projectedReverse.since >= .06)) {
        front.heading = normalizeAngle(front.heading + Math.PI);
        reverseAlignment = null;
        projectedReverse = null;
      }
    }
    const drift = locked && travel !== undefined ? angleFromTravel(front.heading) : null;
    return { heading: front.heading, drift, frontValid: locked, frontMeasured: locked };
  };
}

function estimateBodyAxis({ W, H, p, scale }, center, box) {
  const fallback = box.w >= box.h ? 0 : Math.PI / 2;
  const centerX = center.x * scale, centerY = center.y * scale;
  const radiusX = box.w * scale * .72, radiusY = box.h * scale * .72;
  const outerX = radiusX * 1.45, outerY = radiusY * 1.45;
  let red = 0, green = 0, blue = 0, count = 0;
  for (let y = Math.max(0, Math.floor(centerY - outerY)); y < Math.min(H, Math.ceil(centerY + outerY)); y += 4) {
    for (let x = Math.max(0, Math.floor(centerX - outerX)); x < Math.min(W, Math.ceil(centerX + outerX)); x += 4) {
      if (Math.abs(x - centerX) < radiusX && Math.abs(y - centerY) < radiusY) continue;
      const offset = (y * W + x) * 4;
      red += p[offset];
      green += p[offset + 1];
      blue += p[offset + 2];
      count++;
    }
  }
  if (!count) return fallback;
  const bgR = red / count, bgG = green / count, bgB = blue / count;

  const points = [];
  let sumX = 0, sumY = 0;
  for (let y = Math.max(0, Math.floor(centerY - radiusY)); y < Math.min(H, Math.ceil(centerY + radiusY)); y += 2) {
    for (let x = Math.max(0, Math.floor(centerX - radiusX)); x < Math.min(W, Math.ceil(centerX + radiusX)); x += 2) {
      const offset = (y * W + x) * 4;
      const fromFloor = Math.hypot(p[offset] - bgR, p[offset + 1] - bgG, p[offset + 2] - bgB);
      if (fromFloor <= 48) continue;
      points.push([x, y]);
      sumX += x;
      sumY += y;
    }
  }
  if (points.length < 12) return fallback;
  const meanX = sumX / points.length, meanY = sumY / points.length;
  let xx = 0, xy = 0, yy = 0;
  for (const [x, y] of points) {
    const dx = x - meanX, dy = y - meanY;
    xx += dx * dx;
    xy += dx * dy;
    yy += dy * dy;
  }
  return .5 * Math.atan2(2 * xy, xx - yy);
}

function measureTravel(samples, time, center, carLength) {
  if (!samples.length) return undefined;

  function movement(end, endTime, span) {
    const index = Math.max(0, sampleIndexAtOrBefore(samples, endTime - span));
    const start = samples[index];
    const elapsed = endTime - start.t;
    if (elapsed < .04 || elapsed > .18) return null;
    const dx = end.x - start.x, dy = end.y - start.y;
    return { start, elapsed, distance: Math.hypot(dx, dy), heading: Math.atan2(dy, dx) };
  }

  // Use the short segment to distinguish current movement from stale motion before a stop.
  const recent = movement(center, time, .048);
  if (!recent || recent.distance < Math.max(.55, carLength * .008)) return undefined;

  let chosen = movement(center, time, .09) ?? recent;
  const clearMovement = Math.max(2.5, carLength * .055);
  if (recent.distance >= clearMovement) {
    const earlier = movement(recent.start, recent.start.t, .048);
    if (earlier && earlier.distance >= clearMovement &&
        Math.abs(normalizeAngle(recent.heading - earlier.heading)) >= .16) {
      chosen = recent;
    }
  } else {
    const longer = movement(center, time, .14);
    if (longer && Math.cos(longer.heading - recent.heading) > 0) chosen = longer;
  }

  if (chosen.distance < Math.max(1.5, carLength * .2 * chosen.elapsed)) return undefined;
  return chosen.heading;
}
