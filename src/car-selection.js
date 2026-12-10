function createCarSelection(reference, tap) {
  const votes = new Uint8Array(reference.W * reference.H);
  const nearbyVotes = new Uint8Array(votes.length);
  let compared = 0;
  let nearbyComparisons = 0;

  return {
    compare(frame) {
      const evidence = selectionComparison(reference, frame, tap);
      if (!evidence) return;
      nearbyComparisons++;
      for (let i = 0; i < nearbyVotes.length; i++) nearbyVotes[i] += Number(evidence.changes[i] > 0);
      if (!evidence.movedAtTap) return;
      compared++;
      for (let i = 0; i < votes.length; i++) votes[i] += Number(evidence.changes[i] === 2);
    },

    find() {
      const car = findCar() ?? (nearbyComparisons >= 2
        ? selectConnectedCar(reference, nearbyVotes, tap, 2, { requireTap: true }) : null);
      return car ? splitSelectionCar(reference, car, tap) : null;
    },
  };

  function findCar() {
    if (!compared) return null;
    const minVotes = Math.min(2, compared);
    const broad = selectConnectedCar(reference, votes, tap, minVotes);
    const consensusVotes = Math.max(3, Math.ceil(compared / 2));
    const consensus = consensusVotes <= compared
      ? selectConnectedCar(reference, votes, tap, consensusVotes) : null;
    const useConsensus = consensus && (!broad || isUsefulTrim(broad, consensus));
    const car = useConsensus ? consensus : broad;
    if (!car) return null;

    // A shifted car can leave strong differences on the floor even in repeated comparisons.
    const background = estimateSelectionBackground(reference, car);
    if (!background) return car;
    const threshold = useConsensus ? consensusVotes : minVotes;
    const foreground = selectConnectedCar(reference, votes, tap, threshold, { background });
    if (!foreground || !isUsefulTrim(car, foreground)) return car;
    // Restore floor-colored body details within the improved outline.
    return selectConnectedCar(reference, votes, tap, threshold, { bounds: foreground }) ?? car;
  }
}

function isUsefulTrim(original, tighter) {
  return tighter.left >= original.left && tighter.top >= original.top &&
    tighter.left + tighter.w <= original.left + original.w &&
    tighter.top + tighter.h <= original.top + original.h &&
    (tighter.w < original.w * .87 || tighter.h < original.h * .87) &&
    tighter.w >= original.w * .30 && tighter.h >= original.h * .30 &&
    tighter.pixels.length >= original.pixels.length * .35;
}

function estimateSelectionBackground({ W, H, p }, { left, top, w, h }) {
  const margin = Math.max(3, Math.round(Math.min(w, h) * .2));
  let count = 0, red = 0, green = 0, blue = 0, sumSquares = 0;
  for (let y = Math.max(0, top - margin); y < Math.min(H, top + h + margin); y += 2) {
    for (let x = Math.max(0, left - margin); x < Math.min(W, left + w + margin); x += 2) {
      if (x >= left && x < left + w && y >= top && y < top + h) continue;
      const k = (y * W + x) * 4;
      const r = p[k], g = p[k + 1], b = p[k + 2];
      red += r;
      green += g;
      blue += b;
      sumSquares += r * r + g * g + b * b;
      count++;
    }
  }
  if (count < 12) return null;
  const r = red / count, g = green / count, b = blue / count;
  const variance = Math.max(0, sumSquares / count - (r * r + g * g + b * b));
  if (variance > 24 ** 2) return null; // Floor color is too mixed for a reliable comparison.
  return { r, g, b, thresholdSquared: Math.max(24 ** 2, variance * 4) };
}

function selectionSearchStages(time, duration) {
  const lastFrame = Math.max(0, duration - .001);
  const seen = new Set();
  return [
    [.15, .32, .58, .88, 1.25, 1.8, -.25, -.65],
    [2.4, 3.2, 4.2, 5.4, 6.7, 8, -1.3, -2.4, -3.6, -5, -6.5, -8],
  ].map(offsets => {
    const times = [];
    for (const offset of offsets) {
      const target = Math.max(0, Math.min(lastFrame, time + offset));
      if (seen.has(target) || Math.abs(target - time) < .04) continue;
      seen.add(target);
      times.push(target);
    }
    return times;
  });
}

function alignSelectionFrame({ W, H, p }, comparison) {
  const maxShift = 4;
  const step = Math.max(6, Math.floor(Math.min(W, H) / 24));
  function score(dx, dy, inRegion = null) {
    let cost = 0, count = 0;
    for (let y = maxShift; y < H - maxShift; y += step) {
      for (let x = maxShift; x < W - maxShift; x += step) {
        // Estimate camera motion from the outer part of the image, away from most of the car.
        if (inRegion ? !inRegion(x, y) : x > W * .25 && x < W * .75 && y > H * .25 && y < H * .75) continue;
        const a = (y * W + x) * 4, b = ((y + dy) * W + x + dx) * 4;
        const difference = Math.abs(p[a] - comparison.p[b]) + Math.abs(p[a + 1] - comparison.p[b + 1]) +
          Math.abs(p[a + 2] - comparison.p[b + 2]);
        cost += Math.min(96, difference);
        count++;
      }
    }
    return count ? cost / count : 0;
  }

  const original = score(0, 0);
  const offset = { x: 0, y: 0 };
  if (original < 5) return offset;
  let best = original;
  for (let y = -maxShift; y <= maxShift; y++) for (let x = -maxShift; x <= maxShift; x++) {
    const cost = score(x, y);
    // Favor the smaller shift when the background looks similar in more than one position.
    const adjusted = cost + .25 * (Math.abs(x) + Math.abs(y));
    if (adjusted >= best) continue;
    best = adjusted;
    offset.x = x;
    offset.y = y;
  }
  if (best > original * .8 || original - best < 3) return { x: 0, y: 0 };
  // Avoid aligning to a large car moving across a plain background.
  const sides = [
    x => x <= W * .25,
    x => x >= W * .75,
    (_x, y) => y <= H * .25,
    (_x, y) => y >= H * .75,
  ];
  const agrees = sides.filter(side => score(0, 0, side) - score(offset.x, offset.y, side) >= 3);
  return agrees.length >= 3 ? offset : { x: 0, y: 0 };
}

function selectionComparison(reference, comparison, tap) {
  const { W, H, p, scale } = reference;
  if (comparison.W !== W || comparison.H !== H) return null;
  const offset = alignSelectionFrame(reference, comparison);
  const changes = new Uint8Array(W * H);
  let changed = 0;
  let border = 0;
  let changedBorder = 0;
  let changedNearTap = 0;
  let changedAroundTap = 0;
  const tapX = Math.round(tap.x * scale), tapY = Math.round(tap.y * scale);
  const tapRadius = Math.max(2, Math.round(Math.min(W, H) * .035));
  const nearbyRadius = Math.max(tapRadius + 2, Math.round(Math.min(W, H) * .15));
  const rim = Math.max(2, Math.round(Math.min(W, H) * .06));
  const top = Math.max(0, -offset.y), bottom = Math.min(H, H - offset.y);
  const left = Math.max(0, -offset.x), right = Math.min(W, W - offset.x);
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      const at = y * W + x;
      const k = at * 4;
      const other = ((y + offset.y) * W + x + offset.x) * 4;
      const diff = Math.abs(p[k] - comparison.p[other]) + Math.abs(p[k + 1] - comparison.p[other + 1])
        + Math.abs(p[k + 2] - comparison.p[other + 2]);
      const different = diff > 62;
      if (diff > 46) {
        changes[at] = different ? 2 : 1;
        if (Math.abs(x - tapX) <= nearbyRadius && Math.abs(y - tapY) <= nearbyRadius) changedAroundTap++;
      }
      if (different) {
        changed++;
        if (Math.abs(x - tapX) <= tapRadius && Math.abs(y - tapY) <= tapRadius) changedNearTap++;
      }
      if (x < rim || x >= W - rim || y < rim || y >= H - rim) {
        border++;
        if (different) changedBorder++;
      }
    }
  }
  // A comparison needs evidence near the tap, without broad changes from a camera move or cut.
  if (changedAroundTap < Math.max(8, tapRadius * tapRadius) ||
      (changed > W * H * .20 && changedBorder > border * .42)) return null;
  return { changes, movedAtTap: changedNearTap >= Math.max(3, tapRadius * tapRadius * .30) };
}

function selectConnectedCar(frame, votes, tap, minVotes, { background, bounds, requireTap = false } = {}) {
  const { W, H, p, scale } = frame;
  const dilated = new Uint8Array(votes.length);
  const mask = new Uint8Array(votes.length);
  // Close narrow gaps in the silhouette without merging distant motion.
  const xMin = bounds?.left ?? 0, xMax = bounds ? bounds.left + bounds.w : W;
  const yMin = bounds?.top ?? 0, yMax = bounds ? bounds.top + bounds.h : H;
  for (let y = yMin; y < yMax; y++) for (let x = xMin; x < xMax; x++) {
    const i = y * W + x;
    if (votes[i] < minVotes) continue;
    if (background) {
      const k = i * 4;
      const dr = p[k] - background.r, dg = p[k + 1] - background.g, db = p[k + 2] - background.b;
      if (dr * dr + dg * dg + db * db <= background.thresholdSquared) continue;
    }
    dilated[i] = 1;
    if (x) dilated[i - 1] = 1;
    if (x + 1 < W) dilated[i + 1] = 1;
    if (y) dilated[i - W] = 1;
    if (y + 1 < H) dilated[i + W] = 1;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (dilated[i] && (!x || dilated[i - 1]) && (x + 1 === W || dilated[i + 1])
      && (!y || dilated[i - W]) && (y + 1 === H || dilated[i + W])) mask[i] = 1;
  }

  const tapX = Math.max(0, Math.min(W - 1, Math.round(tap.x * scale)));
  const tapY = Math.max(0, Math.min(H - 1, Math.round(tap.y * scale)));
  if (requireTap) {
    const seed = tapY * W + tapX;
    if (!mask[seed] && !fillTapInterior(mask, W, H, tapX, tapY)) return null;
    const car = describeSelection(frame, collectSelectionPixels(mask, W, H, seed));
    return car && car.w * car.h <= W * H * .32 ? car : null;
  }
  const tolerance = Math.max(2, Math.round(Math.min(W, H) * .04));
  let nearest = -1;
  let minDistance = tolerance * tolerance + 1;
  for (let y = Math.max(0, tapY - tolerance); y <= Math.min(H - 1, tapY + tolerance); y++) {
    for (let x = Math.max(0, tapX - tolerance); x <= Math.min(W - 1, tapX + tolerance); x++) {
      const d = (x - tapX) ** 2 + (y - tapY) ** 2;
      if (mask[y * W + x] && d < minDistance) {
        nearest = y * W + x;
        minDistance = d;
      }
    }
  }
  if (nearest < 0) return null;
  return describeSelection(frame, collectSelectionPixels(mask, W, H, nearest));
}

function collectSelectionPixels(mask, W, H, seed, pixels = new Int32Array(mask.length)) {
  let count = 1;
  pixels[0] = seed;
  mask[seed] = 0;
  for (let n = 0; n < count; n++) {
    const i = pixels[n];
    const x = i % W;
    const y = Math.floor(i / W);
    for (let row = Math.max(0, y - 1); row <= Math.min(H - 1, y + 1); row++) {
      for (let col = Math.max(0, x - 1); col <= Math.min(W - 1, x + 1); col++) {
        const neighbor = row * W + col;
        if (mask[neighbor]) {
          mask[neighbor] = 0;
          pixels[count++] = neighbor;
        }
      }
    }
  }
  return pixels.subarray(0, count);
}

function fillTapInterior(mask, W, H, tapX, tapY) {
  const limit = Math.max(4, Math.round(Math.min(W, H) * .34));
  const left = Math.max(0, tapX - limit), right = Math.min(W - 1, tapX + limit);
  const top = Math.max(0, tapY - limit), bottom = Math.min(H - 1, tapY + limit);
  const first = tapY * W + tapX;
  const visited = new Uint8Array(mask.length);
  const hole = [first];
  const offsets = [-1, 1, -W, W];
  visited[first] = 1;
  for (let i = 0; i < hole.length; i++) {
    const at = hole[i], x = at % W, y = Math.floor(at / W);
    if (x === left || x === right || y === top || y === bottom) return false;
    for (const offset of offsets) {
      const neighbor = at + offset;
      if (mask[neighbor] || visited[neighbor]) continue;
      visited[neighbor] = 1;
      hole.push(neighbor);
    }
  }
  for (const at of hole) mask[at] = 1;
  return true;
}

function splitSelectionCar(frame, car, tap) {
  const { W, H, scale } = frame;
  const radius = Math.max(1, Math.min(3, Math.round(Math.min(car.w, car.h) * .05)));
  const minCorePixels = Math.max(24, Math.floor(car.pixels.length * .16));
  const support = new Uint8Array(W * H);
  const cores = new Uint8Array(support.length);
  for (const index of car.pixels) support[index] = 1;

  // Remove thin links between cars while keeping the interior of each body.
  for (const index of car.pixels) {
    const x = index % W, y = Math.floor(index / W);
    if (x < radius || x >= W - radius || y < radius || y >= H - radius) continue;
    let interior = true;
    for (let step = 1; step <= radius && interior; step++) {
      interior = support[index - step] && support[index + step] &&
        support[index - W * step] && support[index + W * step] &&
        support[index - (W + 1) * step] && support[index + (W + 1) * step] &&
        support[index - (W - 1) * step] && support[index + (W - 1) * step];
    }
    if (interior) cores[index] = 1;
  }

  const queue = new Int32Array(car.pixels.length);
  const tapX = tap.x * scale, tapY = tap.y * scale;
  let coreCount = 0;
  let closest, minDistance = Infinity;
  for (const seed of car.pixels) {
    if (!cores[seed]) continue;
    const component = collectSelectionPixels(cores, W, H, seed, queue);
    if (component.length < minCorePixels) continue;
    const outline = describeSelection(frame, component);
    if (!outline) continue;
    coreCount++;
    let distance = Infinity;
    for (const index of component) {
      distance = Math.min(distance, (index % W - tapX) ** 2 + (Math.floor(index / W) - tapY) ** 2);
    }
    if (distance >= minDistance) continue;
    closest = outline;
    minDistance = distance;
  }
  if (coreCount < 2 || minDistance > (radius + 4) ** 2) return car;

  const padding = radius + 1;
  const left = Math.max(car.left, closest.left - padding);
  const top = Math.max(car.top, closest.top - padding);
  const right = Math.min(car.left + car.w, closest.left + closest.w + padding);
  const bottom = Math.min(car.top + car.h, closest.top + closest.h + padding);
  const bounds = { left, top, w: right - left, h: bottom - top };
  return selectConnectedCar(frame, support, tap, 1, { bounds }) ?? car;
}

function describeSelection({ W, H, scale }, pixels) {
  const count = pixels.length;
  let left = W, top = H, right = 0, bottom = 0;
  let sumX = 0, sumY = 0, xx = 0, xy = 0, yy = 0;
  for (const i of pixels) {
    const x = i % W, y = Math.floor(i / W);
    left = Math.min(left, x);
    right = Math.max(right, x + 1);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y + 1);
    sumX += x; sumY += y; xx += x * x; xy += x * y; yy += y * y;
  }
  const w = right - left;
  const h = bottom - top;
  const nearFullFrame = w >= W * .86 && h >= H * .78;
  const widespread = w * h > W * H * .52 && count < w * h * .45;
  if (w < 5 || h < 5 || count < 24 || nearFullFrame || widespread || count < w * h * .22) return null;

  const heading = .5 * Math.atan2(2 * (xy - sumX * sumY / count), xx - yy - (sumX ** 2 - sumY ** 2) / count);
  const c = Math.cos(heading), s = Math.sin(heading);
  let alongMin = Infinity, acrossMin = Infinity, alongMax = -Infinity, acrossMax = -Infinity;
  for (let i = 0; i < count; i++) {
    const x = pixels[i] % W, y = Math.floor(pixels[i] / W);
    const along = c * x + s * y, across = -s * x + c * y;
    alongMin = Math.min(alongMin, along); alongMax = Math.max(alongMax, along);
    acrossMin = Math.min(acrossMin, across); acrossMax = Math.max(acrossMax, across);
  }
  return {
    pixels, left, top, w, h, heading,
    length: (alongMax - alongMin + 1) / scale,
    breadth: (acrossMax - acrossMin + 1) / scale,
  };
}
