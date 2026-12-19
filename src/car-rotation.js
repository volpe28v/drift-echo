const rotationPatchRadius = 11;
const rotationPatchSize = rotationPatchRadius * 2 + 1;
const rotationPatchRadians = Math.PI / 180;

function captureRotationPatch(frame, mask, observation, projection, referenceLength) {
  if (!mask || !observation || !(referenceLength > 0) || !(observation.length > 0) || mask.count < 50) return null;
  const left = mask.x - mask.w / 2, top = mask.y - mask.h / 2;
  const step = referenceLength / 17;
  const pixels = new Uint8Array(rotationPatchSize ** 2);
  let count = 0;
  for (let y = -rotationPatchRadius; y <= rotationPatchRadius; y++) {
    for (let x = -rotationPatchRadius; x <= rotationPatchRadius; x++) {
      const px = observation.x + x * step, py = observation.y + y * step;
      const point = projection ? projection.toImage(px, py) : { x: px, y: py };
      if (!point) continue;
      const sx = Math.floor(point.x * frame.scale), sy = Math.floor(point.y * frame.scale);
      const mx = sx - left, my = sy - top;
      if (mx < 1 || my < 1 || mx >= mask.w - 1 || my >= mask.h - 1 ||
          sx < 0 || sy < 0 || sx >= frame.W || sy >= frame.H) continue;
      const at = my * mask.w + mx;
      if (!mask.p[at] || !mask.p[at - 1] || !mask.p[at + 1] ||
          !mask.p[at - mask.w] || !mask.p[at + mask.w]) continue;
      const k = (sy * frame.W + sx) * 4;
      const index = (y + rotationPatchRadius) * rotationPatchSize + x + rotationPatchRadius;
      pixels[index] = 1 + ((77 * frame.p[k] + 150 * frame.p[k + 1] + 28 * frame.p[k + 2]) >> 8);
      count++;
    }
  }
  return count >= 32 ? { pixels, count } : null;
}

function matchCarRotation(previous, current) {
  if (!previous || !current) return null;
  const radius = rotationPatchRadius, size = rotationPatchSize;
  const minimum = Math.max(28, Math.min(previous.count, current.count) * .56);
  const pixels = [];
  for (let i = 0; i < previous.pixels.length; i++) {
    if (previous.pixels[i]) pixels.push([i % size - radius, Math.floor(i / size) - radius, previous.pixels[i]]);
  }

  function score(degrees, dx, dy) {
    const theta = degrees * rotationPatchRadians;
    const cos = Math.cos(theta), sin = Math.sin(theta);
    let n = 0, a = 0, b = 0, aa = 0, bb = 0, ab = 0;
    for (const [x, y, value] of pixels) {
      const u = Math.round(cos * x - sin * y + dx + radius);
      const v = Math.round(sin * x + cos * y + dy + radius);
      if (u < 0 || u >= size || v < 0 || v >= size) continue;
      const other = current.pixels[v * size + u];
      if (!other) continue;
      n++;
      a += value;
      b += other;
      aa += value * value;
      bb += other * other;
      ab += value * other;
    }
    if (n < minimum) return -1;
    const varianceA = aa - a * a / n, varianceB = bb - b * b / n;
    if (Math.min(varianceA, varianceB) < n * 10 ** 2) return -1;
    const correlation = (ab - a * b / n) / Math.sqrt(varianceA * varianceB);
    return correlation * (.75 + .25 * Math.min(1, n / Math.min(previous.count, current.count)));
  }

  const offsets = [-1, 0, 1];
  function bestAt(degrees) {
    let best = -1;
    for (const x of offsets) for (const y of offsets) best = Math.max(best, score(degrees, x, y));
    return { degrees, score: best };
  }
  const candidates = [];
  for (let degrees = -180; degrees < 180; degrees += 15) candidates.push(bestAt(degrees));
  const coarse = candidates.reduce((a, b) => a.score >= b.score ? a : b);
  let best = coarse;
  for (let delta = -12; delta <= 12; delta += 3) {
    const fine = bestAt(coarse.degrees + delta);
    if (fine.score > best.score) best = fine;
  }
  const alternative = Math.max(...candidates.filter(candidate =>
    Math.abs(driftAngleDelta(candidate.degrees, best.degrees)) >= 30).map(candidate => candidate.score));
  const degrees = driftAngleDelta(best.degrees, 0);
  // Repeated or weak textures are ambiguous. A nearly opposite match is also too risky to use between adjacent frames.
  return best.score >= .77 && best.score - alternative >= .08 && Math.abs(degrees) <= 80 ? degrees : null;
}

function refineFrontWithImageRotation(observations, corrections, patches) {
  const result = corrections.slice();
  const pairRotations = new Map();
  const dt = index => observations[index].t - observations[index - 1].t;
  const heading = index => corrections[index]?.heading;
  const finite = Number.isFinite;

  for (let jump = 2; jump < corrections.length - 2; jump++) {
    if (!finite(heading(jump))) continue;
    let start = jump - 1;
    for (; start > 0; start--) {
      const span = observations[jump].t - observations[start].t;
      if (span > .17) break;
      if (finite(heading(start - 1)) && finite(heading(start)) && dt(start) > 0 && dt(start) <= .12 &&
          !observations[start].observation?.stopped && !corrections[start].inferred &&
          Math.abs(driftAngleDelta(heading(start), heading(start - 1))) <= 28 &&
          Math.abs(driftAngleDelta(heading(jump), heading(start))) >= Math.max(65, 30 + 350 * span)) break;
    }
    if (start === 0 || observations[jump].t - observations[start].t > .17) continue;

    const predicted = [heading(start)];
    let agreement = 0;
    for (let end = start + 1; end < corrections.length; end++) {
      const span = observations[end].t - observations[start].t;
      if (span > .85 || dt(end) > .12 || dt(end) <= 0 || observations[end].observation?.stopped) break;
      if (!pairRotations.has(end)) pairRotations.set(end, matchCarRotation(patches[end - 1], patches[end]));
      const rotation = pairRotations.get(end);
      if (rotation === null || Math.abs(rotation) > 15 + 750 * dt(end)) break;
      predicted.push(predicted.at(-1) + rotation);
      const difference = finite(heading(end)) ? driftAngleDelta(heading(end), predicted.at(-1)) : null;
      if (end < jump) continue;
      if (end === jump && Math.abs(difference) < 48) break;
      agreement = difference !== null && Math.abs(difference) <= 22 && !corrections[end].inferred ? agreement + 1 : 0;
      if (agreement < 2) continue;

      // The measured rotation must connect to trusted headings on both sides before any result is changed.
      const last = end - 1;
      const residual = driftAngleDelta(heading(last), predicted[last - start]);
      const elapsed = observations[last].t - observations[start].t;
      for (let index = start + 1; index < last; index++) {
        const original = corrections[index];
        if (!finite(original?.travel)) continue;
        const progress = (observations[index].t - observations[start].t) / elapsed;
        const front = driftAngleDelta(predicted[index - start] + residual * progress, 0);
        if (finite(original.heading) && Math.abs(driftAngleDelta(front, original.heading)) < 8) continue;
        result[index] = { ...original, heading: front, angle: driftAngleDelta(front, original.travel),
          headingBeforeImageRotation: finite(original.heading) ? original.heading : null };
      }
      jump = last;
      break;
    }
  }
  return result;
}
