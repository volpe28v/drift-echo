function fitCarRectangle(sprite, mask, expectedLength) {
  if (!sprite || !mask) return null;
  const { w, h, p, count, sumX, sumY, xx, xy, yy } = mask;
  if (count < 16) return null;
  const area = w * h;
  const a = xx - sumX ** 2 / count, b = yy - sumY ** 2 / count;
  const c = 2 * (xy - sumX * sumY / count);
  const elongated = Math.hypot(a - b, c) >= (a + b) * .23;

  const heading = .5 * Math.atan2(c, a - b);
  const cos = Math.cos(heading), sin = Math.sin(heading);
  let alongMin = Infinity, alongMax = -Infinity, acrossMin = Infinity, acrossMax = -Infinity;
  for (let i = 0; i < area; i++) {
    if (p[i] !== 1) continue;
    const x = i % w, y = Math.floor(i / w);
    const along = cos * x + sin * y, across = -sin * x + cos * y;
    alongMin = Math.min(alongMin, along);
    alongMax = Math.max(alongMax, along);
    acrossMin = Math.min(acrossMin, across);
    acrossMax = Math.max(acrossMax, across);
  }
  const scale = sprite.w / w;
  const length = (alongMax - alongMin + 1) * scale;
  const breadth = (acrossMax - acrossMin + 1) * scale;
  const expectedSize = !expectedLength || (length >= .5 * expectedLength && length <= 1.65 * expectedLength);
  const carShape = elongated && length >= 1.18 * breadth;

  const along = (alongMin + alongMax) / 2, across = (acrossMin + acrossMax) / 2;
  return {
    x: sprite.x - sprite.w / 2 + (along * cos - across * sin + .5) * scale,
    y: sprite.y - sprite.h / 2 + (along * sin + across * cos + .5) * scale,
    heading, length, breadth, usable: carShape && expectedSize,
    apparentLength: carShape && length >= .3 * expectedLength && length <= 1.65 * expectedLength ? length : undefined,
  };
}

function spriteFootprint(heading, { shape, box }) {
  if (!shape || !Number.isFinite(heading)) return box;
  const { length, breadth } = shape;
  const x = Math.abs(Math.cos(heading));
  const y = Math.abs(Math.sin(heading));
  return { w: length * x + breadth * y, h: length * y + breadth * x };
}
const spriteOpacity = [0, 235, 165, 205, 235];

function captureSpritePixels(frame, pos, time, capture, { backgroundFrame, rival }) {
  const scale = frame.scale;
  const footprint = spriteFootprint(pos.heading, capture);
  const w = Math.max(12, Math.round(footprint.w * scale * 1.25));
  const h = Math.max(12, Math.round(footprint.h * scale * 1.25));
  const left = Math.round(pos.x * scale - w / 2);
  const top = Math.round(pos.y * scale - h / 2);
  const pixels = frame.p;
  const ownX = pos.x * scale, ownY = pos.y * scale;
  const otherX = rival ? rival.x * scale : ownX;
  const otherY = rival ? rival.y * scale : ownY;
  const splitX = (ownX + otherX) / 2, splitY = (ownY + otherY) / 2;
  const normalX = otherX - ownX, normalY = otherY - ownY;
  const background = [0, 0, 0];
  let backgroundCount = 0;
  for (let y = top - h * .3; y < top + h * 1.3; y += 4) {
    for (let x = left - w * .3; x < left + w * 1.3; x += 4) {
      if (x >= left && x < left + w && y >= top && y < top + h) continue;
      if (x < 0 || y < 0 || x >= frame.W || y >= frame.H) continue;
      const k = (Math.floor(y) * frame.W + Math.floor(x)) * 4;
      background[0] += pixels[k];
      background[1] += pixels[k + 1];
      background[2] += pixels[k + 2];
      backgroundCount++;
    }
  }
  if (!backgroundCount) return null;
  const [bgR, bgG, bgB] = background.map(sum => sum / backgroundCount);

  const area = w * h;
  const previousMask = capture.mask;
  const prior = previousMask?.w === w && previousMask?.h === h ? previousMask.p : null;
  if (!capture.workspace || capture.workspace.raw.length < area) {
    const capacity = Math.max(area, Math.ceil((capture.workspace?.raw.length ?? 0) * 1.5));
    capture.workspace = {
      raw: new Uint8Array(capacity),
      mask: new Uint8Array(capacity),
      keepA: new Uint8Array(capacity),
      keepB: new Uint8Array(capacity),
      stack: new Int32Array(capacity),
      image: null,
    };
  }
  const { raw, mask, keepA, keepB, stack } = capture.workspace;
  raw.fill(0, 0, area);
  mask.fill(0, 0, area);

  const reference = backgroundFrame?.W === frame.W && backgroundFrame?.H === frame.H ? backgroundFrame.p : null;
  const noise = backgroundFrame?.noise;
  const scaleX = previousMask?.w / w, scaleY = previousMask?.h / h;
  const elapsed = time - previousMask?.time;
  const canRecover = reference && elapsed > 0 && elapsed <= .18 &&
    scaleX >= .8 && scaleX <= 1.2 && scaleY >= .8 && scaleY <= 1.2;
  const cropX = left + w / 2, cropY = top + h / 2;
  let shiftX = 0, shiftY = 0;
  let velocityX = null, velocityY = null;
  if (canRecover) {
    const dx = cropX - previousMask.x, dy = cropY - previousMask.y;
    const vx = previousMask.vx ?? dx / elapsed;
    const vy = previousMask.vy ?? dy / elapsed;
    // Account for small jumps of the crop around the moving car before comparing masks.
    const limit = Math.min(w, h) * .25;
    const residualX = Math.max(-limit, Math.min(limit, dx - vx * elapsed));
    const residualY = Math.max(-limit, Math.min(limit, dy - vy * elapsed));
    shiftX = Math.round(residualX * scaleX);
    shiftY = Math.round(residualY * scaleY);
    const follow = (1 - Math.exp(-elapsed / .12)) / elapsed;
    velocityX = vx + residualX * follow;
    velocityY = vy + residualY * follow;
  }
  const alignedPrior = shiftX === 0 && shiftY === 0 ? prior : null;
  const maskMargin = Math.max(1, Math.round(Math.min(w, h) * .06));
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const sx = left + x, sy = top + y;
      if (sx < 0 || sy < 0 || sx >= frame.W || sy >= frame.H) continue;
      if (rival && (sx - splitX) * normalX + (sy - splitY) * normalY > 0) continue;
      const k = (sy * frame.W + sx) * 4;
      const at = y * w + x;
      const r = pixels[k], g = pixels[k + 1], b = pixels[k + 2];
      const dr = r - (reference ? reference[k] : bgR);
      const dg = g - (reference ? reference[k + 1] : bgG);
      const db = b - (reference ? reference[k + 2] : bgB);
      const distanceSquared = dr * dr + dg * dg + db * db;
      const threshold = reference ? Math.max(38, 30 + (noise?.[k / 4] || 0) * 3) : 58;
      const thresholdSquared = threshold * threshold;
      if (distanceSquared > thresholdSquared || (prior?.[at] === 1 && distanceSquared > thresholdSquared * .52 ** 2)) {
        raw[at] = 1;
      }
    }
  }
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const at = y * w + x;
      if (!raw[at]) continue;
      let neighbors = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) neighbors += raw[at + dy * w + dx];
      }
      if (neighbors >= 4) mask[at] = 1;
    }
  }

  const centerY = Math.floor(h / 2), centerX = Math.floor(w / 2);
  let seed = centerY * w + centerX;
  if (!mask[seed]) {
    seed = -1;
    for (let radius = 1; radius < Math.min(w, h) / 2 && seed < 0; radius++) {
      for (let y = Math.max(0, centerY - radius); y <= Math.min(h - 1, centerY + radius) && seed < 0; y++) {
        for (let x = Math.max(0, centerX - radius); x <= Math.min(w - 1, centerX + radius); x++) {
          if (mask[y * w + x]) {
            seed = y * w + x;
            break;
          }
        }
      }
    }
  }
  if (seed < 0) {
    capture.mask = null;
    return null;
  }

  // Keep the previous frame's mask readable while building the current one.
  const keep = capture.mask?.p === keepA ? keepB : keepA;
  keep.fill(0, 0, area);
  let stackSize = 1;
  stack[0] = seed;
  keep[seed] = 1;
  let count = 0, sumX = 0, sumY = 0, xx = 0, xy = 0, yy = 0;
  while (stackSize) {
    const at = stack[--stackSize];
    const x = at % w, y = Math.floor(at / w);
    // Measure the connected car while visiting it. Recovered fragments are added later.
    count++;
    sumX += x;
    sumY += y;
    xx += x * x;
    xy += x * y;
    yy += y * y;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        const neighbor = ny * w + nx;
        if (nx > 0 && ny > 0 && nx < w - 1 && ny < h - 1 && mask[neighbor] && !keep[neighbor]) {
          keep[neighbor] = 1;
          stack[stackSize++] = neighbor;
        }
      }
    }
  }
  capture.mask = {
    w, h, p: keep, time, x: cropX, y: cropY, vx: velocityX, vy: velocityY,
    count, sumX, sumY, xx, xy, yy,
  };

  // Reuse the pixel buffer until the crop changes size. The caller copies it before the next frame.
  let image = capture.workspace.image;
  if (image?.width === w && image.height === h) {
    image.data.fill(0);
  } else {
    image = capture.workspace.image = { width: w, height: h, data: new Uint8ClampedArray(area * 4) };
  }
  for (let y = 0; y < h; y++) {
    const sy = top + y;
    const row = y * w;
    const pixelRow = (sy * frame.W + left) * 4;
    const previousY = Math.floor((y + .5) * scaleY) + shiftY;
    const recoverRow = canRecover && previousY >= 0 && previousY < previousMask.h;
    for (let x = 0; x < w; x++) {
      const at = row + x;
      let strength = keep[at];
      const k = pixelRow + x * 4;
      if (!strength) {
        if (!recoverRow || (!mask[at] && alignedPrior && alignedPrior[at] < 2)) continue;
        const previousX = Math.floor((x + .5) * scaleX) + shiftX;
        const { w: stride, h: rows, p } = previousMask;
        if (previousX < 0 || previousX >= stride) continue;
        const previousAt = previousY * stride + previousX;
        const previousStrength = p[previousAt];
        const sx = left + x;
        if (rival && (sx - splitX) * normalX + (sy - splitY) * normalY > 0) continue;
        if (!mask[at] && (previousStrength < 2 || sx < 0 || sy < 0 || sx >= frame.W || sy >= frame.H)) continue;
        const supported = previousStrength ||
          (previousX >= maskMargin && p[previousAt - maskMargin]) ||
          (previousX + maskMargin < stride && p[previousAt + maskMargin]) ||
          (previousY >= maskMargin && p[previousAt - stride * maskMargin]) ||
          (previousY + maskMargin < rows && p[previousAt + stride * maskMargin]);
        if (!supported) continue;

        // Copy a visible fragment only if it differs from the stationary background.
        const dr = pixels[k] - reference[k], dg = pixels[k + 1] - reference[k + 1];
        const db = pixels[k + 2] - reference[k + 2];
        // Hold an existing fragment through weak contrast, but drop matching background immediately.
        const threshold = Math.max(38, 30 + (noise?.[k / 4] || 0) * 3) * (previousStrength >= 2 ? .8 : 1);
        if (dr * dr + dg * dg + db * db <= threshold * threshold) continue;
        // Keep opacity stable across a split, and fade in pixels first seen at its edges.
        strength = keep[at] = previousStrength === 0 ? 2 : previousStrength === 2 ? 3 : 4;
      }
      image.data[at * 4] = pixels[k];
      image.data[at * 4 + 1] = pixels[k + 1];
      image.data[at * 4 + 2] = pixels[k + 2];
      image.data[at * 4 + 3] = spriteOpacity[strength];
    }
  }
  return { image, x: pos.x, y: pos.y, w: w / scale, h: h / scale };
}
