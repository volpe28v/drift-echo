function createCarObserver(tracks, interval, backgroundFrame) {
  let lastFrame = null;
  const recovery = { nextAt: 0 };
  return (frame, time) => {
    const observations = chooseCarObservations(tracks, lastFrame, frame, time, interval, recovery, backgroundFrame);
    lastFrame = frame;
    return observations;
  };
}

function motionCar(last, frame, expected, box, rival, backgroundFrame) {
  if (!last) return null;
  const scale = frame.scale;
  const centerX = expected.x * scale, centerY = expected.y * scale;
  const radius = Math.max(box.w, box.h) * scale * (rival ? 1.65 : 2.6);
  const left = Math.max(1, Math.floor(centerX - radius));
  const right = Math.min(frame.W - 1, Math.ceil(centerX + radius));
  const top = Math.max(1, Math.floor(centerY - radius));
  const bottom = Math.min(frame.H - 1, Math.ceil(centerY + radius));
  const otherX = rival ? rival.x * scale : centerX;
  const otherY = rival ? rival.y * scale : centerY;
  const splitX = (centerX + otherX) / 2, splitY = (centerY + otherY) / 2;
  const normalX = otherX - centerX, normalY = otherY - centerY;
  const background = rival && backgroundFrame?.W === frame.W && backgroundFrame?.H === frame.H
    ? backgroundFrame.p : null;
  let sum = 0, mx = 0, my = 0, n = 0;
  for (let y = top; y < bottom; y += 2) {
    for (let x = left; x < right; x += 2) {
      if (rival && (x - splitX) * normalX + (y - splitY) * normalY > 0) continue;
      const k = (y * frame.W + x) * 4;
      const r = frame.p[k], g = frame.p[k + 1], b = frame.p[k + 2];
      const change = Math.abs(r - last.p[k]) + Math.abs(g - last.p[k + 1]) + Math.abs(b - last.p[k + 2]);
      if (change <= 74) continue;
      if (background && Math.abs(r - background[k]) + Math.abs(g - background[k + 1]) + Math.abs(b - background[k + 2]) < 42) continue;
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

function findMovingComponents(last, frame, recovery, backgroundFrame) {
  if (backgroundFrame?.W !== frame.W || backgroundFrame?.H !== frame.H) return [];
  const stride = 3;
  const width = Math.ceil(frame.W / stride), height = Math.ceil(frame.H / stride);
  const area = width * height;
  if (recovery.mask?.length !== area) {
    recovery.mask = new Uint8Array(area);
    recovery.queue = new Int32Array(area);
  }
  const { mask, queue } = recovery;
  const bg = backgroundFrame.p, pixels = frame.p, previous = last.p;
  for (let y = 0; y < height; y++) {
    const offset = y * stride * frame.W * 4;
    for (let x = 0; x < width; x++) {
      const k = offset + x * stride * 4;
      const r = pixels[k], g = pixels[k + 1], b = pixels[k + 2];
      const change = Math.abs(r - bg[k]) + Math.abs(g - bg[k + 1]) + Math.abs(b - bg[k + 2]);
      const moving = change >= 65 &&
        Math.abs(r - previous[k]) + Math.abs(g - previous[k + 1]) + Math.abs(b - previous[k + 2]) >= 66;
      mask[y * width + x] = change < 65 ? 0 : moving ? 2 : 1;
    }
  }

  const result = [];
  const offsets = [-1, 1, -width, width];
  for (let start = 0; start < area; start++) {
    if (!mask[start] || (mask[start] & 4)) continue;
    let count = 1, changed = 0, sumX = 0, sumY = 0, r = 0, g = 0, b = 0;
    let left = width, right = 0, top = height, bottom = 0;
    queue[0] = start;
    mask[start] |= 4;
    for (let i = 0; i < count; i++) {
      const at = queue[i], x = at % width, y = Math.floor(at / width);
      if (mask[at] & 2) changed++;
      sumX += x;
      sumY += y;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      const k = (y * frame.W + x) * stride * 4;
      r += pixels[k]; g += pixels[k + 1]; b += pixels[k + 2];
      for (let side = 0; side < 4; side++) {
        if ((side === 0 && x === 0) || (side === 1 && x === width - 1) ||
            (side === 2 && y === 0) || (side === 3 && y === height - 1)) continue;
        const neighbor = at + offsets[side];
        if (!mask[neighbor] || (mask[neighbor] & 4)) continue;
        mask[neighbor] |= 4;
        queue[count++] = neighbor;
      }
    }
    if (count < 7 || changed < Math.max(3, count * .06)) continue;
    const length = Math.max(right - left + 1, bottom - top + 1) * stride / frame.scale;
    const breadth = Math.min(right - left + 1, bottom - top + 1) * stride / frame.scale;
    const total = r + g + b;
    result.push({
      x: sumX / count * stride / frame.scale, y: sumY / count * stride / frame.scale,
      n: changed, length, breadth, chroma: total ? [r / total, g / total, b / total] : null, recovered: true,
    });
  }
  return result;
}

function recoverCarObservations(tracks, components, predicted, observations, stale, time, separation) {
  const choices = tracks.map((track, i) => {
    if (!stale[i]) return [{ car: observations[i], score: 0 }];
    const guess = predicted[i], length = track.shape.length;
    const since = time - (track.samples.at(-1)?.t ?? 0);
    const radius = 1.7 + Math.min(4.5, since * 3.5);
    const other = observations[1 - i];
    const candidates = [];
    for (const car of components) {
      if (car.length < length * .28 || car.length > length * 1.65 || car.breadth < track.shape.breadth * .24) continue;
      if (other && Math.hypot(car.x - other.x, car.y - other.y) < separation) continue;
      const distance = Math.hypot(car.x - guess.x, car.y - guess.y) / length;
      if (distance > radius) continue;
      const a = track.chroma, b = car.chroma;
      const difference = a && b ? Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) : 0;
      if (difference > .23) continue;
      const score = distance / radius + difference * 4 + Math.abs(car.length / length - 1) * .22;
      if (score < 1.15) candidates.push({ car, score });
    }
    candidates.sort((a, b) => a.score - b.score);
    return [...candidates.slice(0, 5), { car: null, score: 1.22 }];
  });
  const pairs = [];
  for (const left of choices[0]) for (const right of choices[1]) {
    if (left.car && right.car && Math.hypot(left.car.x - right.car.x, left.car.y - right.car.y) < separation) continue;
    pairs.push({ left: left.car, right: right.car, score: left.score + right.score });
  }
  pairs.sort((a, b) => a.score - b.score);
  const best = pairs[0];
  if (!best) return observations;
  const close = pairs.filter(pair => pair.score - best.score < .12);
  return [close.every(pair => pair.left === best.left) ? best.left : null,
    close.every(pair => pair.right === best.right) ? best.right : null];
}

function chooseCarObservations(tracks, lastFrame, frame, time, interval, recovery, backgroundFrame) {
  const twoCars = tracks.length === 2;
  const predicted = tracks.map(track => {
    const last = track.samples.at(-1);
    const { x, y, w, h } = track.box;
    if (!last) return { x: x + w / 2, y: y + h / 2 };
    const elapsed = twoCars ? Math.min(.65, time - last.t) : interval;
    const vx = twoCars ? track.vx : last.vx;
    const vy = twoCars ? track.vy : last.vy;
    return { x: last.x + vx * elapsed, y: last.y + vy * elapsed };
  });
  const separation = twoCars ? Math.max(4, Math.min(tracks[0].shape.length, tracks[1].shape.length) * .62) : 0;
  const overlapping = twoCars && tracks.every(track => track.samples.length > 1) &&
    Math.hypot(predicted[0].x - predicted[1].x, predicted[0].y - predicted[1].y) < separation;
  const ages = twoCars ? tracks.map(track => time - (track.samples.at(-1)?.t ?? 0)) : [];

  const observations = overlapping ? [null, null] : tracks.map((track, i) => {
    if (ages[i] > .32) return null;
    const guess = predicted[i];
    const observed = motionCar(lastFrame, frame, guess, track.box, predicted[1 - i], backgroundFrame);
    if (twoCars && observed && Math.hypot(observed.x - guess.x, observed.y - guess.y) > track.shape.length) return null;
    return observed;
  });
  if (twoCars && observations.every(Boolean) &&
      Math.hypot(observations[0].x - observations[1].x, observations[0].y - observations[1].y) < separation) {
    observations.fill(null);
  }
  // Even if both predictions are stuck at the same point, inspect the image after a short gap.
  const stale = twoCars && ages.map((age, i) => age > .18 && !observations[i]);
  if (lastFrame && stale && stale.some(Boolean) && time >= recovery.nextAt) {
    recovery.nextAt = time + .2;
    const candidates = findMovingComponents(lastFrame, frame, recovery, backgroundFrame);
    return recoverCarObservations(tracks, candidates, predicted, observations, stale, time, separation);
  }
  return observations;
}
