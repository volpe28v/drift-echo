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

function captureSpritePixels(frame, pos, time, capture, { backgroundFrame, maskOnly = false }) {
  const scale = frame.scale;
  const footprint = spriteFootprint(pos.heading, capture);
  const w = Math.max(12, Math.round(footprint.w * scale * 1.25));
  const h = Math.max(12, Math.round(footprint.h * scale * 1.25));
  const left = Math.round(pos.x * scale - w / 2);
  const top = Math.round(pos.y * scale - h / 2);
  const pixels = frame.p;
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
  const geometry = { x: pos.x, y: pos.y, w: w / scale, h: h / scale };
  if (maskOnly) return geometry;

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
  return { image, ...geometry };
}

// A pixel of the floor in shade: the floor's own color at a part of its light, down to `carShade`, and off that color
// by no more than `carShadeTint`. What is darker than that is taken for the car, its tyres and its wing.
const carShade = .4, carShadeTint = 12;
function tellCarFromFloor({ p }, { p: floor, noise }) {
  return at => {
    const k = at * 4, r = p[k], g = p[k + 1], b = p[k + 2], fr = floor[k], fg = floor[k + 1], fb = floor[k + 2];
    const limit = Math.max(38, 30 + (noise?.[at] || 0) * 3);
    if ((r - fr) ** 2 + (g - fg) ** 2 + (b - fb) ** 2 <= limit * limit) return false;
    const light = (r * fr + g * fg + b * fb) / (fr * fr + fg * fg + fb * fb || 1);
    return light <= carShade || light >= 1 ||
      (r - light * fr) ** 2 + (g - light * fg) ** 2 + (b - light * fb) ** 2 >= carShadeTint * carShadeTint;
  };
}

// The mask without the shade beside the car. Under a wide sky that shade is as broad as half the car and lies to one
// side of it, so the car with it seems to point toward it. A part of the car with the color of the shade is kept where
// the car surrounds it. The mask as it is where the empty floor is not known, or where little but shade is left: a car
// of the floor's own color cannot be told from it.
const carBodyShare = .4;
function maskCarBody(frame, sprite, mask, backgroundFrame) {
  if (!sprite || !mask || backgroundFrame?.W !== frame.W || backgroundFrame?.H !== frame.H) return mask;
  const { W, H, scale } = frame, { w, h } = mask, area = w * h;
  const left = Math.round(sprite.x * scale - w / 2), top = Math.round(sprite.y * scale - h / 2);
  const isBody = tellCarFromFloor(frame, backgroundFrame), solid = new Uint8Array(area), p = new Uint8Array(area);
  let whole = 0;
  for (let i = 0; i < area; i++) {
    const X = left + i % w, Y = top + Math.floor(i / w);
    if (mask.p[i] !== 1) continue;
    whole++;
    if (X >= 0 && Y >= 0 && X < W && Y < H && isBody(Y * W + X)) solid[i] = 1;
  }
  // Single pixels at the rim of the shade are none of the car.
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    if (!solid[i]) continue;
    let near = -1;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) near += solid[i + dy * w + dx];
    if (near >= 4) p[i] = 1;
  }
  // What cannot be reached from outside is surrounded by the car.
  const stack = [], open = new Uint8Array(area), visit = i => { if (!open[i] && !p[i]) { open[i] = 1; stack.push(i); } };
  for (let x = 0; x < w; x++) { visit(x); visit((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { visit(y * w); visit(y * w + w - 1); }
  while (stack.length) {
    const i = stack.pop(), x = i % w;
    if (x > 0) visit(i - 1);
    if (x < w - 1) visit(i + 1);
    if (i >= w) visit(i - w);
    if (i < area - w) visit(i + w);
  }
  const body = { ...mask, p, count: 0, sumX: 0, sumY: 0, xx: 0, xy: 0, yy: 0 };
  for (let i = 0; i < area; i++) {
    p[i] = mask.p[i] === 1 && !open[i] ? 1 : 0;
    if (!p[i]) continue;
    const x = i % w, y = Math.floor(i / w);
    body.count++; body.sumX += x; body.sumY += y; body.xx += x * x; body.xy += x * y; body.yy += y * y;
  }
  return body.count >= Math.max(16, whole * carBodyShare) ? body : mask;
}

// The car ends where fewer of its pixels lie side by side than this share of its usual width: a wisp of smoke or a line
// on the floor that the car touches is no part of its length.
const carEndShare = .15;

// How long the car itself is in the picture, and along which way, in the video's pixels. The mask also holds the shade
// around the car, which made it 3 to 25 percent too long, and ends at the edge of its crop, which a car nearer the
// camera than where it was selected reaches past: from there the car is followed on into the frame. Null without the
// empty floor to tell shade by, and where the car runs out of the picture.
function measureCarBody(frame, sprite, mask, backgroundFrame) {
  if (!sprite || !mask || backgroundFrame?.W !== frame.W || backgroundFrame?.H !== frame.H) return null;
  const { W, H, scale } = frame, { w, h } = mask;
  const left = Math.round(sprite.x * scale - w / 2), top = Math.round(sprite.y * scale - h / 2);
  const isBody = tellCarFromFloor(frame, backgroundFrame);
  const xs = [], ys = [], edge = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const X = left + x, Y = top + y;
      if (mask.p[y * w + x] !== 1 || X < 0 || Y < 0 || X >= W || Y >= H || !isBody(Y * W + X)) continue;
      xs.push(X);
      ys.push(Y);
      if (x <= 1 || y <= 1 || x >= w - 2 || y >= h - 2) edge.push(Y * W + X);
    }
  }
  if (edge.length) {
    const seen = new Set(edge), reach = Math.max(w, h) / 2;
    while (edge.length) {
      const at = edge.pop(), x = at % W, y = Math.floor(at / W);
      for (let Y = y - 1; Y <= y + 1; Y++) {
        for (let X = x - 1; X <= x + 1; X++) {
          const next = Y * W + X;
          if (X < 0 || Y < 0 || X >= W || Y >= H || seen.has(next)) continue;
          if (X > left && Y > top && X < left + w - 1 && Y < top + h - 1) continue;
          seen.add(next);
          if (!isBody(next)) continue;
          // What goes on that far is something else the car touches.
          if (X < left - reach || Y < top - reach || X >= left + w + reach || Y >= top + h + reach) return null;
          edge.push(next);
          xs.push(X);
          ys.push(Y);
        }
      }
    }
  }
  const count = xs.length;
  if (count < 16) return null;
  let sumX = 0, sumY = 0, xx = 0, xy = 0, yy = 0;
  for (let i = 0; i < count; i++) {
    if (xs[i] < 2 || ys[i] < 2 || xs[i] >= W - 2 || ys[i] >= H - 2) return null;
    sumX += xs[i];
    sumY += ys[i];
    xx += xs[i] ** 2;
    xy += xs[i] * ys[i];
    yy += ys[i] ** 2;
  }
  const axis = .5 * Math.atan2(2 * (xy - sumX * sumY / count), xx - yy - (sumX ** 2 - sumY ** 2) / count);
  const cos = Math.cos(axis), sin = Math.sin(axis), reach = Math.ceil(Math.hypot(w, h) * 1.5);
  const extent = (alongX, alongY) => {
    const slices = new Uint16Array(2 * reach + 1);
    for (let i = 0; i < count; i++) {
      slices[Math.floor((xs[i] - sumX / count) * alongX + (ys[i] - sumY / count) * alongY) + reach]++;
    }
    const usual = Array.from(slices).filter(Boolean).sort((a, b) => a - b), least = usual[Math.floor(usual.length * .75)] * carEndShare;
    let from = 0, to = 2 * reach;
    while (slices[from] < least || !slices[from]) from++;
    while (slices[to] < least || !slices[to]) to--;
    return (to - from + 1) / scale;
  };
  const length = extent(cos, sin), breadth = extent(-sin, cos);
  return length >= 1.18 * breadth ? { length, breadth, axis: axis * 180 / Math.PI } : null;
}
