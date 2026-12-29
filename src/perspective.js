// Which way a tilted floor lies in the picture: `near` points to where the floor comes closest to the camera, and `side`
// runs along the floor at one distance. `direction` is where the floor falls away, in degrees clockwise from straight up.
function groundTiltAxes(direction = 0) {
  const turn = direction * Math.PI / 180;
  return { near: [-Math.sin(turn), Math.cos(turn)], side: [Math.cos(turn), Math.sin(turn)] };
}

function groundGuideForTilt(width, height, degrees, direction = 0) {
  const tilt = degrees * Math.PI / 180;
  const halfWidth = width * .31, halfDepth = height * .29;
  // Approximate a centered camera with a fixed field of view, tilted toward `direction`. The floor keeps the picture's
  // own left and right, whichever way it falls away.
  const focalLength = groundFocalLength(width, height);
  const { near, side } = groundTiltAxes(direction);
  const corners = [[-halfWidth, -halfDepth], [halfWidth, -halfDepth], [halfWidth, halfDepth], [-halfWidth, halfDepth]]
    .map(([x, y]) => {
      const across = x * side[0] + y * side[1], toward = x * near[0] + y * near[1];
      const scale = focalLength / (focalLength - toward * Math.sin(tilt)), depth = toward * Math.cos(tilt);
      return { x: width / 2 + (across * side[0] + depth * near[0]) * scale, y: height / 2 + (across * side[1] + depth * near[1]) * scale };
    });
  // Where that camera stands over the marked floor, in units of the floor's depth: used to allow for the height of the car.
  const back = focalLength * Math.sin(tilt);
  const eye = { across: .5 + near[0] * back / (2 * halfWidth), along: .5 + near[1] * back / (2 * halfDepth),
    height: focalLength * Math.cos(tilt) / (2 * halfDepth) };
  return { corners, ratio: halfWidth / halfDepth, eye };
}

function groundFocalLength(width, height) {
  return Math.max(width, height) * .9;
}

function createGroundProjection(corners, ratio, eye = null) {
  if (!Number.isFinite(ratio) || ratio < .1 || ratio > 10 || corners.length !== 4) return null;
  const [a, b, c, d] = corners;
  const size = Math.max(...corners.map((p, i) => {
    const next = corners[(i + 1) % 4];
    return Math.hypot(next.x - p.x, next.y - p.y);
  }));
  if (size < 16 || corners.some((p, i) => {
    const q = corners[(i + 1) % 4], r = corners[(i + 2) % 4];
    return (q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x) <= size ** 2 * .015;
  })) return null;

  // Map the unit square to the four points, then invert the projective matrix.
  const dx = b.x - c.x, dy = b.y - c.y, ex = d.x - c.x, ey = d.y - c.y;
  const mx = a.x - b.x + c.x - d.x, my = a.y - b.y + c.y - d.y;
  const determinant = dx * ey - dy * ex;
  const g = (mx * ey - my * ex) / determinant;
  const h = (dx * my - dy * mx) / determinant;
  if (Math.min(1, 1 + g, 1 + h, 1 + g + h) <= .02) return null;
  const m = [
    b.x * (1 + g) - a.x, d.x * (1 + h) - a.x, a.x,
    b.y * (1 + g) - a.y, d.y * (1 + h) - a.y, a.y,
    g, h, 1,
  ];
  const [j, k, l, n, o, p, q, r, s] = m;
  const adj = [
    o * s - p * r, l * r - k * s, k * p - l * o,
    p * q - n * s, j * s - l * q, l * n - j * p,
    n * r - o * q, k * q - j * r, j * o - k * n,
  ];
  const det = j * adj[0] + k * adj[3] + l * adj[6];
  if (!Number.isFinite(det) || det <= 0) return null;
  const inv = adj.map(value => value / det);
  const groundHeight = size, groundWidth = ratio * size;

  return {
    eye: eye && { x: eye.across * groundWidth, y: eye.along * groundHeight, height: eye.height * groundHeight },
    toGround(x, y, point = {}) {
      const w = inv[6] * x + inv[7] * y + inv[8];
      if (w <= .01) return null;
      point.x = (inv[0] * x + inv[1] * y + inv[2]) * groundWidth / w;
      point.y = (inv[3] * x + inv[4] * y + inv[5]) * groundHeight / w;
      return point;
    },
    imagePlane(x, y) {
      const u = x / groundWidth, v = y / groundHeight;
      return [j*u + k*v + l, n*u + o*v + p, g*u + h*v + 1];
    },
    toImage(x, y) {
      const u = x / groundWidth, v = y / groundHeight;
      const w = g * u + h * v + 1;
      if (w <= .01) return null;
      return { x: (j * u + k * v + l) / w, y: (n * u + o * v + p) / w };
    },
  };
}

function estimateGroundTilt(frame, carBox, distantMarkers = false) {
  const longEdge = distantMarkers ? 960 : 360;
  const reduction = Math.min(1, longEdge / Math.max(frame.W, frame.H));
  const W = Math.max(1, Math.round(frame.W * reduction));
  const H = Math.max(1, Math.round(frame.H * reduction));
  const scale = frame.scale * reduction;
  const { p } = frame;
  if (!p?.length) return null;
  const mask = new Uint8Array(W * H);
  const region = new Int32Array(mask.length);
  const { x: carX, y: carY, w: carWidth, h: carHeight } = carBox ?? { x: -Infinity, y: -Infinity, w: 0, h: 0 };
  const left = carX * scale - 3, right = (carX + carWidth) * scale + 3;
  const top = carY * scale - 3, bottom = (carY + carHeight) * scale + 3;
  for (let y = 0; y < H; y++) {
    const row = Math.floor(y * frame.H / H) * frame.W;
    for (let x = 0; x < W; x++) {
      if (x >= left && x <= right && y >= top && y <= bottom) continue;
      const pixel = y * W + x;
      const k = (row + Math.floor(x * frame.W / W)) * 4;
      const r = p[k], g = p[k + 1], b = p[k + 2];
      // Turf islands are often green, but solid light and dark floor markers can also work.
      if (g >= 38 && g > r * 1.12 + 2 && g > b * 1.22 + 5) mask[pixel] = 1;
      else if (!distantMarkers && Math.min(r, g, b) >= 218) mask[pixel] = 2;
      else if (!distantMarkers && Math.max(r, g, b) <= 45) mask[pixel] = 3;
    }
  }

  function hasColoredKerb(x0, y0, x1, y1) {
    const side = Math.max(3, Math.ceil((x1 - x0) * .4));
    const depth = Math.max(2, Math.ceil((y1 - y0) * .8));
    let red = 0, white = 0, left = 0, right = 0;
    for (let y = Math.max(0, y0 - depth); y <= Math.min(H - 1, y1 + depth); y++) {
      const row = Math.floor(y * frame.H / H) * frame.W;
      for (let x = Math.max(0, x0 - side); x <= Math.min(W - 1, x1 + side); x++) {
        if (x >= x0 && x <= x1 && y >= y0 && y <= y1) continue;
        const k = (row + Math.floor(x * frame.W / W)) * 4;
        const r = p[k], g = p[k + 1], b = p[k + 2];
        if (r > 95 && r > g * 1.28 + 5 && r > b * 1.22 + 5) red++;
        else if (Math.min(r, g, b) >= 150 && Math.max(r, g, b) - Math.min(r, g, b) <= 55) white++;
        else continue;
        if (x < x0) left++;
        if (x > x1) right++;
      }
    }
    return red >= 4 && white >= 4 && left >= 2 && right >= 2;
  }

  const candidates = [];
  for (let start = 0; start < mask.length; start++) {
    const color = mask[start];
    if (!color) continue;
    let count = 1;
    region[0] = start;
    mask[start] = 0;
    let x0 = W, y0 = H, x1 = 0, y1 = 0;
    let xSum = 0, ySum = 0, xx = 0, yy = 0, xy = 0;
    for (let i = 0; i < count; i++) {
      const pixel = region[i];
      const x = pixel % W, y = Math.floor(pixel / W);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      xSum += x; ySum += y; xx += x * x; yy += y * y; xy += x * y;
      for (const neighbor of [x ? pixel - 1 : -1, x + 1 < W ? pixel + 1 : -1, pixel - W, pixel + W]) {
        if (mask[neighbor] !== color) continue;
        mask[neighbor] = 0;
        region[count++] = neighbor;
      }
    }
    if (count < (distantMarkers ? 24 : 90) || count > mask.length * .08 ||
        x1 - x0 < (distantMarkers ? 8 : 13) || y1 - y0 < (distantMarkers ? 2 : 8) ||
        x0 < 2 || y0 < 2 || x1 >= W - 2 || y1 >= H - 2 ||
        (x1 >= left && x0 <= right && y1 >= top && y0 <= bottom)) continue;

    const cx = xSum / count, cy = ySum / count;
    const a = xx / count - cx ** 2, b = yy / count - cy ** 2, c = xy / count - cx * cy;
    const determinant = a * b - c * c;
    if (determinant <= 0) continue;
    let inside = 0;
    for (let i = 0; i < count; i++) {
      const dx = region[i] % W - cx, dy = Math.floor(region[i] / W) - cy;
      if (b * dx * dx + a * dy * dy - 2 * c * dx * dy <= 4 * determinant) inside++;
    }
    const ellipseArea = 4 * Math.PI * Math.sqrt(determinant);
    const intersection = Math.min(inside, ellipseArea);
    const overlap = intersection / (count + ellipseArea - intersection);
    const minOverlap = distantMarkers ? .84 : color === 1 ? .87 : .93;
    if (overlap < minOverlap || (distantMarkers && !hasColoredKerb(x0, y0, x1, y1))) continue;
    const points = [];
    const stride = Math.max(1, Math.floor(count / 240));
    for (let i = 0; i < count; i += stride) {
      const pixel = region[i];
      points.push([pixel % W, Math.floor(pixel / W)]);
    }
    const spread = Math.hypot(a - b, 2 * c);
    const marker = {
      x: (cx + .5) / scale,
      y: (cy + .5) / scale,
      radiusX: Math.sqrt(2 * (a + b + spread)) / scale,
      radiusY: Math.sqrt(2 * (a + b - spread)) / scale,
      rotation: .5 * Math.atan2(2 * c, a - b),
    };
    // Pixel rounding matters more for a marker only three or four rows high.
    const maxError = distantMarkers && y1 - y0 >= 4 ? .10 : .14;
    candidates.push({ points, marker, maxError, score: overlap + (color === 1 ? .08 : 0) });
  }

  function roundness(points, degrees) {
    const guide = groundGuideForTilt(W, H, degrees);
    const projection = createGroundProjection(guide.corners, guide.ratio);
    if (!projection) return Infinity;
    let xSum = 0, ySum = 0, xx = 0, yy = 0, xy = 0;
    const point = {};
    for (const [x, y] of points) {
      if (!projection.toGround(x, y, point)) return Infinity;
      xSum += point.x; ySum += point.y;
      xx += point.x ** 2; yy += point.y ** 2; xy += point.x * point.y;
    }
    const count = points.length;
    const a = xx - xSum ** 2 / count, b = yy - ySum ** 2 / count;
    return Math.hypot(a - b, 2 * (xy - xSum * ySum / count)) / (a + b);
  }

  const estimates = [];
  // The shorter axis limits how accurately a flattened circle can be measured.
  candidates.sort((a, b) => b.marker.radiusY - a.marker.radiusY);
  for (const { points, marker, score, maxError } of candidates) {
    if (estimates.length && marker.radiusY < estimates[0].marker.radiusY * .9) break;
    let angle = 0, error = Infinity;
    function tryAngle(degrees) {
      const current = roundness(points, degrees);
      if (current < error) { error = current; angle = degrees; }
    }
    for (let degrees = 0; degrees <= 75; degrees += 3) tryAngle(degrees);
    const coarse = angle;
    for (let degrees = Math.max(0, coarse - 2); degrees <= Math.min(75, coarse + 2); degrees++) tryAngle(degrees);
    if (error <= maxError) estimates.push({ angle, marker, score: score - error });
  }
  const best = estimates[0];
  if (!best || estimates.some(other => Math.abs(best.score - other.score) < .045 && Math.abs(best.angle - other.angle) > 12)) return null;
  return { angle: best.angle < 6 ? 0 : best.angle, marker: best.marker };
}

function findFloorSeams(luma, width, height, vertical) {
  const length = vertical ? height : width;
  const breadth = vertical ? width : height;
  const stride = vertical ? 1 : width;
  const midpoint = (length - 1) / 2;
  const step = .025;
  const maxSlopeBin = vertical ? 28 : 4;
  const votes = new Uint16Array((2 * maxSlopeBin + 1) * breadth);
  const ridges = new Uint8Array(length * breadth);
  for (let along = 4; along < length - 4; along++) {
    for (let across = 4; across < breadth - 4; across++) {
      const index = vertical ? along * width + across : across * width + along;
      // A grout line is darker on both sides of its center. A single shadow edge is insufficient.
      const contrast = Math.min(luma[index - 3 * stride], luma[index + 3 * stride]) - luma[index];
      if (contrast < 8) continue;
      ridges[along * breadth + across] = contrast;
      if (along % 2) continue;
      for (let bin = -maxSlopeBin; bin <= maxSlopeBin; bin++) {
        const center = Math.round(across - bin * step * (along - midpoint));
        if (center > 1 && center < breadth - 2) votes[(bin + maxSlopeBin) * breadth + center]++;
      }
    }
  }

  const peaks = [];
  for (let index = 0; index < votes.length; index++) {
    if (votes[index] >= length * .11) peaks.push(index);
  }
  peaks.sort((a, b) => votes[b] - votes[a]);
  const seams = [];
  for (const peak of peaks.slice(0, 60)) {
    const center = peak % breadth;
    const slope = (Math.floor(peak / breadth) - maxSlopeBin) * step;
    if (seams.some(seam => Math.abs(seam.center - center) < 7)) continue;

    let count = 0, sumX = 0, sumY = 0, sumXX = 0, sumXY = 0;
    let first = Infinity, last = 0;
    const coverage = new Uint16Array(6);
    for (let along = 4; along < length - 4; along++) {
      const x = along - midpoint;
      const guess = Math.round(center + slope * x);
      let best = 0, position = 0;
      for (let across = Math.max(4, guess - 2); across <= Math.min(breadth - 5, guess + 2); across++) {
        const strength = ridges[along * breadth + across];
        if (strength > best || (strength && strength === best && Math.abs(across - guess) < Math.abs(position - guess))) {
          best = strength;
          position = across;
        }
      }
      if (!best) continue;
      count++;
      sumX += x; sumY += position; sumXX += x * x; sumXY += x * position;
      first = Math.min(first, along);
      last = along;
      coverage[Math.floor(along * coverage.length / length)]++;
    }
    if (count < length * .36 || last - first < length * .56 ||
        coverage.filter(samples => samples >= length * .04).length < 4) continue;
    const fitSlope = (sumXY - sumX * sumY / count) / (sumXX - sumX ** 2 / count);
    seams.push({ center: (sumY - fitSlope * sumX) / count, slope: fitSlope, first, last, score: count / length });
    if (seams.length === 10) break;
  }
  return seams;
}

function estimateTileTilt({ W, H, scale, p }) {
  if (!p?.length || Math.min(W, H) < 60) return null;
  const luma = new Uint8Array(W * H);
  for (let i = 0; i < luma.length; i++) {
    const k = i * 4;
    luma[i] = (77 * p[k] + 150 * p[k + 1] + 29 * p[k + 2]) >> 8;
  }
  const crossSeams = findFloorSeams(luma, W, H, false);
  if (!crossSeams.length) return null;
  const depthSeams = findFloorSeams(luma, W, H, true).sort((a, b) => a.center - b.center);
  const midX = (W - 1) / 2, midY = (H - 1) / 2;
  const focalLength = groundFocalLength(W, H);
  const candidates = [];
  for (const [index, left] of depthSeams.entries()) {
    for (let rightIndex = index + 1; rightIndex < depthSeams.length; rightIndex++) {
      const right = depthSeams[rightIndex];
      const width = right.center - left.center;
      if (width < W * .17) continue;
      // In our camera model, the separation grows linearly with image y.
      const convergence = (right.slope - left.slope) / width;
      const sinTilt = convergence * focalLength;
      if (sinTilt < -.025 || sinTilt > 1 ||
          Math.abs(left.slope - convergence * (left.center - midX)) > .075) continue;
      const cross = crossSeams.find(line => {
        if (Math.abs(line.slope) > .065 || Math.abs(line.center - midY) > H * .32) return false;
        return [left, right].every(depth => {
          const x = depth.center + depth.slope * (line.center - midY);
          const y = line.center + line.slope * (x - midX);
          return x >= line.first - 5 && x <= line.last + 5 && y >= depth.first - 5 && y <= depth.last + 5;
        });
      });
      if (!cross) continue;
      const angle = Math.round(Math.asin(Math.min(Math.sin(75 * Math.PI / 180), Math.max(0, sinTilt))) * 180 / Math.PI);
      candidates.push({ angle, left, right, cross, score: left.score + right.score + cross.score + width / W * .3 });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  if (!best || candidates.some(candidate => best.score - candidate.score < .25 && Math.abs(best.angle - candidate.angle) > 10)) return null;

  const depthSegment = ({ center, slope, first, last }) => [first, last].map(y => ({ x: (center + slope * (y - midY)) / scale, y: y / scale }));
  const { center, slope, first, last } = best.cross;
  const crossSegment = [first, last].map(x => ({ x: x / scale, y: (center + slope * (x - midX)) / scale }));
  return { angle: best.angle, marker: { segments: [depthSegment(best.left), depthSegment(best.right), crossSegment] } };
}

function fitGroundRectangle(sprite, mask, projection, workspace, includeUncertain = false) {
  if (!sprite || !mask) return null;
  const { w, h, p } = mask;
  const capacity = Math.ceil(w / 2) * Math.ceil(h / 2);
  if (!workspace.x || workspace.x.length < capacity) {
    workspace.x = new Float64Array(capacity);
    workspace.y = new Float64Array(capacity);
  }
  const { x: xs, y: ys } = workspace;
  const scale = sprite.w / w;
  const left = sprite.x - sprite.w / 2, top = sprite.y - sprite.h / 2;
  const point = {};
  let count = 0, sumX = 0, sumY = 0, xx = 0, xy = 0, yy = 0;
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      if (p[y * w + x] !== 1 || !projection.toGround(left + (x + .5) * scale, top + (y + .5) * scale, point)) continue;
      xs[count] = point.x;
      ys[count++] = point.y;
      sumX += point.x;
      sumY += point.y;
      xx += point.x ** 2;
      xy += point.x * point.y;
      yy += point.y ** 2;
    }
  }
  if (count < 8) return null;
  const a = xx - sumX ** 2 / count, b = yy - sumY ** 2 / count;
  const c = 2 * (xy - sumX * sumY / count);
  const elongated = Math.hypot(a - b, c) >= (a + b) * .23;
  if (!elongated && !includeUncertain) return null;
  const heading = .5 * Math.atan2(c, a - b);
  const cos = Math.cos(heading), sin = Math.sin(heading);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < count; i++) {
    const x = xs[i] * cos + ys[i] * sin, y = ys[i] * cos - xs[i] * sin;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const length = maxX - minX, breadth = maxY - minY;
  if (breadth <= 0) return null;
  const usable = elongated && length >= 1.18 * breadth;
  if (!usable && !includeUncertain) return null;
  const centerX = (minX + maxX) / 2, centerY = (minY + maxY) / 2;
  const corners = [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]].map(([x, y]) =>
    projection.toImage(x * cos - y * sin, x * sin + y * cos));
  if (corners.some(point => !point)) return null;
  return { x: centerX * cos - centerY * sin, y: centerX * sin + centerY * cos, heading, length, breadth, corners, usable };
}

// Every part of the car above the floor is seen against floor farther from the camera. Read flat, a car filmed from
// low down stretches away from the camera by about its own length, which turns its long side toward the camera's line
// of sight. So the car is read as a box instead: the outline a box of its size would have in the picture is laid over
// the car, turned to each heading, and the heading whose outline shares most with the car is taken.
const carBoxBreadth = .46, carBoxHeight = .28, carBoxLong = .35;

function carBoxOutline(projection, x, y, heading, length) {
  const { eye } = projection;
  const cos = Math.cos(heading), sin = Math.sin(heading), half = length / 2, side = length * carBoxBreadth / 2;
  const points = [];
  for (const lift of [1, eye.height / (eye.height - length * carBoxHeight)]) {
    for (const [along, across] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const cornerX = x + along * half * cos - across * side * sin, cornerY = y + along * half * sin + across * side * cos;
      const point = projection.toImage(eye.x + (cornerX - eye.x) * lift, eye.y + (cornerY - eye.y) * lift);
      if (!point) return null;
      points.push(point);
    }
  }
  // The outline is what surrounds the eight corners.
  const sorted = points.slice().sort((a, b) => a.x - b.x || a.y - b.y);
  const turn = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const chain = order => {
    const kept = [];
    for (const point of order) {
      while (kept.length >= 2 && turn(kept.at(-2), kept.at(-1), point) <= 0) kept.pop();
      kept.push(point);
    }
    return kept.slice(0, -1);
  };
  // The corners stay in order: the four on the floor, then the four of the roof above them.
  return { outline: [...chain(sorted), ...chain(sorted.reverse())], frame: points };
}

// The least share of the car and its box together that both cover, for the box to be on the car.
const carBoxFit = .45;
function fitCarBox(sprite, mask, projection, length, includeUncertain = false) {
  if (!sprite || !mask || !projection.eye || !(length > 0)) return null;
  const { w, h, p } = mask;
  const scale = sprite.w / w, left = sprite.x - sprite.w / 2, top = sprite.y - sprite.h / 2;
  let count = 0, sumX = 0, sumY = 0, sumXX = 0, sumYY = 0, sumXY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (p[y * w + x] !== 1) continue;
      count++;
      sumX += x;
      sumY += y;
      sumXX += x * x;
      sumYY += y * y;
      sumXY += x * y;
    }
  }
  if (count < 8) return null;
  // How far from round the car looks in the picture: nothing for a disc, one for a line.
  const spreadX = sumXX / count - (sumX / count) ** 2 + 1 / 12, spreadY = sumYY / count - (sumY / count) ** 2 + 1 / 12;
  const long = Math.hypot(spreadX - spreadY, 2 * (sumXY / count - sumX * sumY / count ** 2)) / (spreadX + spreadY);
  const middleX = left + (sumX / count + .5) * scale, middleY = top + (sumY / count + .5) * scale;
  const start = projection.toGround(middleX, middleY);
  if (!start) return null;

  function shared(heading) {
    let { x, y } = start, size = length, box;
    // Put the middle of the outline on the middle of the car, and make it cover as much of the picture as the car does:
    // the floor is only roughly known, so how large the car looks from each place is not.
    for (let pass = 0; pass < 4; pass++) {
      if (size * carBoxHeight >= projection.eye.height * .8) return null;
      box = carBoxOutline(projection, x, y, heading, size);
      if (!box || pass === 3) break;
      let area = 0, centerX = 0, centerY = 0;
      for (const [i, from] of box.outline.entries()) {
        const to = box.outline[(i + 1) % box.outline.length], cross = from.x * to.y - to.x * from.y;
        area += cross;
        centerX += (from.x + to.x) * cross;
        centerY += (from.y + to.y) * cross;
      }
      const here = projection.toImage(x, y);
      const moved = here && projection.toGround(here.x + middleX - centerX / (3 * area), here.y + middleY - centerY / (3 * area));
      if (!moved || !area) return null;
      ({ x, y } = moved);
      size *= Math.sqrt(count * scale ** 2 / (Math.abs(area) / 2));
    }
    if (!box) return null;
    const { outline } = box;
    let area = 0, inside = 0;
    for (const [i, from] of outline.entries()) {
      const to = outline[(i + 1) % outline.length];
      area += from.x * to.y - to.x * from.y;
    }
    for (let row = 0; row < h; row++) {
      const imageY = top + (row + .5) * scale;
      for (let column = 0; column < w; column++) {
        if (p[row * w + column] !== 1) continue;
        const imageX = left + (column + .5) * scale;
        let within = true;
        for (let i = 0; within && i < outline.length; i++) {
          const from = outline[i], to = outline[(i + 1) % outline.length];
          within = ((to.x - from.x) * (imageY - from.y) - (to.y - from.y) * (imageX - from.x)) * area >= 0;
        }
        if (within) inside++;
      }
    }
    return { x, y, heading, size, frame: box.frame, score: inside / (count + Math.abs(area) / 2 / scale ** 2 - inside) };
  }

  // Every fifteen degrees first, then every three around the best of those.
  const coarse = Array.from({ length: 12 }, (_, i) => shared(i * Math.PI / 12)).filter(Boolean);
  if (!coarse.length) return null;
  let best = coarse.reduce((a, b) => b.score > a.score ? b : a);
  const around = best.heading;
  for (const step of [-4, -3, -2, -1, 1, 2, 3, 4]) {
    const fit = shared(around + step * Math.PI / 60);
    if (fit && fit.score > best.score) best = fit;
  }
  const scores = coarse.map(fit => fit.score).sort((a, b) => a - b);
  // A car lost in smoke, or one whose outline fits as well turned any way, tells nothing about its heading. Nor does
  // one seen as a round blob: end on, or with only part of its body found, a few stray pixels decide which way it leans.
  const usable = long >= carBoxLong && best.score >= carBoxFit && best.score - scores[scores.length >> 1] >= .05;
  if (!usable && !includeUncertain) return null;
  const heading = Math.atan2(Math.sin(2 * best.heading), Math.cos(2 * best.heading)) / 2;
  return { x: best.x, y: best.y, heading, length: best.size, breadth: best.size * carBoxBreadth, corners: best.frame.slice(0, 4), frame: best.frame, usable,
    score: best.score };
}

// The box that fits the car where it was chosen. Read flat, the car is at most too long.
function measureCarBox(sprite, mask, projection, workspace) {
  const flat = fitGroundRectangle(sprite, mask, projection, workspace, true);
  const box = flat && fitCarBox(sprite, mask, projection, flat.length, true);
  return box ? { ...box, box: true } : flat;
}

// The box laid on the car with its shade, or on the car without it: whichever of the two looks more like a box. A car
// beside a broad shade does without it, and a car with dark parts of its own, which are taken for shade and leave it in
// pieces, does with it. Where the better of the two tells no heading, as its `usable` says, the other is no better
// witness. The two boxes lie a little apart, so the one in use, noted in `choice`, stays until the other is clearly
// better: changing between two that fit alike would shake the car.
const carBoxLead = .06;
function fitCarBoxToEither(sprite, mask, body, projection, length, choice) {
  if (body === mask) return fitCarBox(sprite, mask, projection, length, true);
  const whole = fitCarBox(sprite, mask, projection, length, true), bare = fitCarBox(sprite, body, projection, length, true);
  if (whole && bare) choice.bare = bare.score - whole.score > (choice.bare ? -carBoxLead : carBoxLead);
  return whole && bare ? (choice.bare ? bare : whole) : whole ?? bare;
}

function createGroundOrientation(projection, car, startFromObservedHeading = false) {
  const { box, shape, heading } = car;
  const x = box.x + box.w / 2, y = box.y + box.h / 2;
  const center = projection.toGround(x, y);
  const tip = projection.toGround(x + Math.cos(heading) * shape.length / 2, y + Math.sin(heading) * shape.length / 2);
  const selected = car.groundRectangle?.usable ? car.groundRectangle : null;
  const groundLength = selected?.length ?? (center && tip ? 2 * Math.hypot(tip.x - center.x, tip.y - center.y) : shape.length);
  const initialHeading = selected?.heading ?? (center && tip ? Math.atan2(tip.y - center.y, tip.x - center.x) : heading);
  const measureOrientation = createCarOrientation(startFromObservedHeading ? undefined : initialHeading);
  const history = [];
  const workspace = {}, choice = { bare: false };

  // `body` is the mask without the shade beside the car, where that could be told.
  return (sprite, mask, center, time, body = mask) => {
    const box = selected?.box ? fitCarBoxToEither(sprite, mask, body, projection, groundLength, choice) : null;
    const rectangle = selected?.box ? (box?.usable ? box : null) : fitGroundRectangle(sprite, mask, projection, workspace);
    // A car seen end on tells no heading, but its box still stands where the car does. The middle of the picture of it
    // does not: the car is as high as it is, so that lies on the floor behind it, by half a car in a low view. A box that
    // does not fit is not on the car.
    const point = rectangle ?? (box?.score >= carBoxFit ? box : null) ?? projection.toGround(center.x, center.y);
    while (history.length && time - history[0].t > .25) history.shift();
    const travel = point ? measureTravel(history, time, point, groundLength) : undefined;
    if (point) history.push({ t: time, x: point.x, y: point.y });
    if (!point) {
      measureOrientation(null, undefined, time);
      return { drift: null, frontValid: false };
    }

    const origin = projection.toImage(point.x, point.y);
    const toImageAngle = direction => {
      if (!origin || direction === undefined) return undefined;
      const distance = (rectangle?.length ?? groundLength) / 4;
      const tip = projection.toImage(point.x + Math.cos(direction) * distance, point.y + Math.sin(direction) * distance);
      return tip ? Math.atan2(tip.y - origin.y, tip.x - origin.x) : undefined;
    };
    const imageTravel = toImageAngle(travel);
    let projectedAlignment;
    if (rectangle && imageTravel !== undefined) {
      // Compare the same two projected short edges that appear in the preview.
      const [a, b, c, d] = rectangle.corners;
      const axis = Math.atan2(b.y + c.y - a.y - d.y, b.x + c.x - a.x - d.x);
      projectedAlignment = Math.cos(axis - imageTravel);
    }
    const pose = measureOrientation(rectangle, travel, time, projectedAlignment);
    const heading = toImageAngle(pose.heading);
    return { heading, frontValid: pose.frontValid && heading !== undefined, frontMeasured: pose.frontMeasured, drift: pose.drift,
      travel: imageTravel, corners: rectangle?.corners, frame: rectangle?.frame,
      angleGeometry: { x: point.x, y: point.y, length: rectangle?.length ?? groundLength,
        aspectRatio: rectangle && rectangle.length / rectangle.breadth, axis: rectangle?.heading, travel } };
  };
}

// The car is as big wherever it drives and whichever way it points. A tilt that is off makes it come out smaller in
// one part of the floor than in another, so the tilt under which its size is most even is the floor's own. This needs
// nothing of the surroundings, only a car that was read over a spread of the picture.
//
// Its size is taken from how its pixels are spread, not from where its outline ends: one pixel of shadow or smoke
// moves an end, and a small car far away gave lengths that pointed to 57, 35 and 19 degrees in three thirds of one
// drive, where the spread gives 40, 44 and 38. The car is taken as flat. Allowing for its height, as a box of its
// proportions, made its size less even on the drives tried, and the tilt steeper than the one set by eye.

// How the car's pixels are spread in the picture, for each frame where it was read: where, and their variances.
function carSpreadsInPicture(outlines) {
  const spreads = [];
  for (const seen of outlines) {
    if (!seen || !(seen.vx > 0) || !(seen.vy > 0) || !(seen.vx * seen.vy - seen.vxy ** 2 > 0)) continue;
    spreads.push({ x: seen.x, y: seen.y, vx: seen.vx, vy: seen.vy, vxy: seen.vxy });
  }
  return spreads;
}

// How unevenly big the car comes out on the floor of a tilt: how far apart the middle half of its sizes lies, as a
// share of its length. Null where the tilt leaves some of the car off the floor.
function carSizeSpread(spreads, width, height, degrees, direction = 0) {
  const guide = degrees > 0 ? groundGuideForTilt(width, height, degrees, direction) : null;
  const floor = guide && createGroundProjection(guide.corners, guide.ratio);
  if (guide && !floor) return null;
  const sizes = [];
  const here = {}, right = {}, down = {};
  for (const { x, y, vx, vy, vxy } of spreads) {
    let stretch = 1;
    if (floor) {
      if (!floor.toGround(x, y, here) || !floor.toGround(x + 1, y, right) || !floor.toGround(x, y + 1, down)) continue;
      // How much of the floor one pixel covers there.
      stretch = Math.abs((right.x - here.x) * (down.y - here.y) - (down.x - here.x) * (right.y - here.y));
    }
    // The area the spread covers on the floor, which stays the same however the car is turned.
    sizes.push(Math.log((vx * vy - vxy ** 2) * stretch ** 2) / 4);
  }
  if (sizes.length < spreads.length * .9) return null;
  sizes.sort((a, b) => a - b);
  const at = share => sizes[Math.floor((sizes.length - 1) * share)];
  return Math.exp(at(.75) - at(.25)) - 1;
}

// The tilt that makes the car's size most even, with how uneven it is there. Null without enough of the car to go by,
// and where the answer lies at the steepest tilt there is, which is where a search with nothing to find ends up.
// `steady` tells whether the earlier and the later half of the drive point to the same tilt by themselves: where they
// do not, the readings were too rough and the answer is an accident of them.
function estimateTiltFromCar(ends, width, height) {
  const found = fitTiltToCar(ends, width, height);
  if (!found) return null;
  const middle = ends.length >> 1;
  found.steady = [ends.slice(0, middle), ends.slice(middle)].every(half => {
    const part = fitTiltToCar(half, width, height, 45);
    if (!part || Math.abs(part.degrees - found.degrees) > 6) return false;
    return Math.min(part.degrees, found.degrees) < 10 ||
      Math.abs(((part.direction - found.direction) % 360 + 540) % 360 - 180) <= 15;
  });
  return found;
}

function fitTiltToCar(ends, width, height, least = 90) {
  if (ends.length < least) return null;
  const step = Math.ceil(ends.length / 400), few = ends.filter((_, index) => index % step === 0);
  let best = null;
  const tried = (degrees, direction) => {
    const spread = carSizeSpread(few, width, height, degrees, direction);
    const found = spread === null ? null : { degrees, direction: degrees ? direction : 0, spread };
    if (found && (!best || spread < best.spread)) best = found;
    return found;
  };
  tried(0, 0);
  for (let degrees = 3; degrees <= 75; degrees += 3) {
    for (let direction = -180; direction < 180; direction += 15) tried(degrees, direction);
  }
  if (!best) return null;
  const { degrees: about, direction: toward } = best;
  let straight = null;
  for (let degrees = Math.max(1, about - 2); degrees <= Math.min(75, about + 2); degrees++) {
    for (let direction = toward - 12; direction <= toward + 12; direction += 3) tried(degrees, direction);
    const ahead = Math.abs(toward) <= 15 ? carSizeSpread(few, width, height, degrees, 0) : null;
    if (ahead !== null && (!straight || ahead < straight.spread)) straight = { degrees, direction: 0, spread: ahead };
  }
  // A floor that falls straight away is what a camera held level gives. Both drives tried were a little more even ten
  // degrees to the left, one of them set by eye to the right, so a turn needs to gain much to be taken.
  if (straight && straight.spread <= best.spread * 1.5) best = straight;
  if (best.degrees >= 74) return null;
  if (best.direction <= -180) best.direction += 360;
  else if (best.direction > 180) best.direction -= 360;
  return best;
}

// What stands out from the background of a small picture, each thing as how its pixels are spread in that picture:
// their number, their middle and their variances. `edge` marks one that runs out of the picture, whose spread is cut.
function findMovingThings({ W, H, p }, { p: still, noise }, least = 12) {
  const marks = new Uint8Array(W * H), queue = new Int32Array(W * H), things = [];
  for (let i = 0, k = 0; i < marks.length; i++, k += 4) {
    const apart = Math.abs(p[k] - still[k]) + Math.abs(p[k + 1] - still[k + 1]) + Math.abs(p[k + 2] - still[k + 2]);
    if (apart > Math.max(54, noise[i] * 4)) marks[i] = 1;
  }
  for (let from = 0; from < marks.length; from++) {
    if (marks[from] !== 1) continue;
    let head = 0, tail = 0, sumX = 0, sumY = 0, xx = 0, yy = 0, xy = 0, edge = false;
    queue[tail++] = from;
    marks[from] = 2;
    while (head < tail) {
      const i = queue[head++], x = i % W, y = (i - x) / W;
      sumX += x; sumY += y; xx += x * x; yy += y * y; xy += x * y;
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) edge = true;
      if (x > 0 && marks[i - 1] === 1) { marks[i - 1] = 2; queue[tail++] = i - 1; }
      if (x < W - 1 && marks[i + 1] === 1) { marks[i + 1] = 2; queue[tail++] = i + 1; }
      if (y > 0 && marks[i - W] === 1) { marks[i - W] = 2; queue[tail++] = i - W; }
      if (y < H - 1 && marks[i + W] === 1) { marks[i + W] = 2; queue[tail++] = i + W; }
    }
    if (tail < least) continue;
    const middleX = sumX / tail, middleY = sumY / tail;
    things.push({ count: tail, edge, x: middleX + .5, y: middleY + .5, vx: xx / tail - middleX ** 2 + 1 / 12,
      vy: yy / tail - middleY ** 2 + 1 / 12, vxy: xy / tail - middleX * middleY });
  }
  return things;
}

// The chosen car through small pictures of the whole drive, as carSpreadsInPicture takes it, in the video's own pixels.
// It is followed both ways from the picture it was chosen in, `at` in that picture: the thing nearest there, and from
// then on the largest thing within reach of where the car last was, so that a hand or another car elsewhere is left
// alone. Null for a picture the car was not found in, or ran out of.
function followMovingCar(pictures, background, start, at, scale) {
  const { W, H } = pictures[0], reach = Math.max(W, H) * .25, most = W * H * .15;
  const seen = pictures.map(() => null);
  for (const way of [1, -1]) {
    let last = at;
    for (let i = way > 0 ? start : start - 1; i >= 0 && i < pictures.length; i += way) {
      let found = null;
      for (const thing of findMovingThings(pictures[i], background)) {
        const away = Math.hypot(thing.x - last.x, thing.y - last.y);
        if (thing.count > most || away > reach) continue;
        if (!found || (i === start ? away < found.away : thing.count > found.thing.count)) found = { thing, away };
      }
      if (!found) continue;
      last = found.thing;
      if (!found.thing.edge) {
        const { x, y, vx, vy, vxy } = found.thing;
        seen[i] = { x: x / scale, y: y / scale, vx: vx / scale ** 2, vy: vy / scale ** 2, vxy: vxy / scale ** 2 };
      }
    }
  }
  return seen;
}

// Whether the tilt found from the car is worth taking in place of the one in use: clearly more even, and far enough off
// that the drive would be read differently. A car read too roughly stays uneven under every tilt, and the least uneven
// of them says nothing about the floor.
function carTiltDiffers(found, ends, width, height, degrees, direction = 0) {
  if (!found || found.spread > .2 || !found.steady) return false;
  const turned = Math.abs(((found.direction - direction) % 360 + 540) % 360 - 180);
  if (Math.abs(found.degrees - degrees) < 4 && !(Math.min(found.degrees, degrees) >= 10 && turned >= 10)) return false;
  const step = Math.ceil(ends.length / 400);
  const now = carSizeSpread(ends.filter((_, index) => index % step === 0), width, height, degrees, direction);
  return now === null || (found.spread <= now * .8 && now - found.spread >= .015);
}

// A floor is full of straight lines that are square to each other where they lie: the edges of a course mat, the
// straights printed on it, the seams of tiles and boards. Seen at a tilt they run together, and the tilt under which
// the most of them lie along two directions at a right angle is the floor's. The lines need not meet or be whole: a mat
// that runs out of the picture still gives its edges.

// The long straight edges of a picture, as [{ x0, y0, x1, y1, length }] in its own pixels, the longest runs first found.
function findFloorLines({ W, H, p }) {
  if (!p?.length || Math.min(W, H) < 60) return [];
  const luma = new Float32Array(W * H), soft = new Float32Array(W * H);
  for (let i = 0; i < luma.length; i++) luma[i] = .3 * p[i * 4] + .59 * p[i * 4 + 1] + .11 * p[i * 4 + 2];
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      soft[i] = (luma[i - W - 1] + luma[i - W] + luma[i - W + 1] + luma[i - 1] + luma[i] + luma[i + 1] +
        luma[i + W - 1] + luma[i + W] + luma[i + W + 1]) / 9;
    }
  }
  const strength = new Float32Array(W * H), facing = new Float32Array(W * H);
  const strengths = [];
  for (let y = 2; y < H - 2; y++) {
    for (let x = 2; x < W - 2; x++) {
      const i = y * W + x;
      const gx = soft[i - W + 1] + 2 * soft[i + 1] + soft[i + W + 1] - soft[i - W - 1] - 2 * soft[i - 1] - soft[i + W - 1];
      const gy = soft[i + W - 1] + 2 * soft[i + W] + soft[i + W + 1] - soft[i - W - 1] - 2 * soft[i - W] - soft[i - W + 1];
      strength[i] = Math.hypot(gx, gy);
      // Which way the edge faces, as a turn of half a circle: a line is the same line seen from either side.
      facing[i] = (Math.atan2(gy, gx) + Math.PI) % Math.PI;
      strengths.push(strength[i]);
    }
  }
  strengths.sort((a, b) => a - b);
  const least = Math.max(10, strengths[Math.floor(strengths.length * .8)] ?? 0);
  const edges = [];
  for (let y = 2; y < H - 2; y++) {
    for (let x = 2; x < W - 2; x++) {
      const i = y * W + x;
      if (strength[i] < least) continue;
      // Only the crest of an edge, so that a soft one is not a band of lines.
      const step = Math.round(Math.sin(facing[i])) * W + Math.round(Math.cos(facing[i]));
      if (strength[i] >= strength[i + step] && strength[i] >= strength[i - step]) edges.push(i);
    }
  }

  // Every edge votes for the lines through it that face as it does.
  const turns = 360, reach = Math.ceil(Math.hypot(W, H)), span = 2 * reach + 1, loose = 6;
  const cos = Float64Array.from({ length: turns }, (_, turn) => Math.cos(turn * Math.PI / turns));
  const sin = Float64Array.from({ length: turns }, (_, turn) => Math.sin(turn * Math.PI / turns));
  const votes = new Int32Array(turns * span);
  const vote = (i, by) => {
    const x = i % W, y = (i - x) / W, middle = Math.round(facing[i] / Math.PI * turns);
    for (let off = -loose; off <= loose; off++) {
      const turn = ((middle + off) % turns + turns) % turns;
      votes[turn * span + Math.round(x * cos[turn] + y * sin[turn]) + reach] += by;
    }
  };
  for (const i of edges) vote(i, 1);
  const taken = new Uint8Array(edges.length);
  const shortest = W * .07, gap = Math.max(5, W / 120), border = Math.max(3, W * .012);
  const lines = [];
  for (let round = 0; round < 70 && lines.length < 40; round++) {
    let most = 0, at = -1;
    for (let k = 0; k < votes.length; k++) if (votes[k] > most) { most = votes[k]; at = k; }
    if (most < shortest * .5) break;
    const turn = Math.floor(at / span), away = at % span - reach;
    const along = [];
    for (const [n, i] of edges.entries()) {
      if (taken[n]) continue;
      const x = i % W, y = (i - x) / W;
      const off = Math.abs(facing[i] - turn * Math.PI / turns);
      if (Math.abs(x * cos[turn] + y * sin[turn] - away) > 2 || Math.min(off, Math.PI - off) > .2) continue;
      along.push([y * cos[turn] - x * sin[turn], x, y]);
      taken[n] = 1;
      vote(i, -1);
    }
    if (along.length < 2) { votes[at] = 0; continue; }
    along.sort((a, b) => a[0] - b[0]);
    // The longest stretch of it without a break: two edges in one line are not one edge.
    let from = 0, first = 0, last = 0;
    for (let k = 1; k <= along.length; k++) {
      if (k < along.length && along[k][0] - along[k - 1][0] <= gap) continue;
      if (along[k - 1][0] - along[from][0] > along[last][0] - along[first][0]) { first = from; last = k - 1; }
      from = k;
    }
    const run = along.slice(first, last + 1), length = along[last][0] - along[first][0];
    if (length < shortest || run.length < length * .6) continue;
    let mx = 0, my = 0, xx = 0, xy = 0, yy = 0;
    for (const [, x, y] of run) { mx += x; my += y; }
    mx /= run.length; my /= run.length;
    for (const [, x, y] of run) { xx += (x - mx) ** 2; xy += (x - mx) * (y - my); yy += (y - my) ** 2; }
    const way = .5 * Math.atan2(2 * xy, xx - yy), ux = Math.cos(way), uy = Math.sin(way);
    let low = Infinity, high = -Infinity;
    for (const [, x, y] of run) {
      const t = (x - mx) * ux + (y - my) * uy;
      low = Math.min(low, t); high = Math.max(high, t);
    }
    const line = { x0: mx + ux * low, y0: my + uy * low, x1: mx + ux * high, y1: my + uy * high, length: high - low };
    // A line along the rim of the picture itself, as black bars beside a video have, is no line of the floor.
    const rim = (a, b, size) => (a < border && b < border) || (a > size - 1 - border && b > size - 1 - border);
    if (!rim(line.x0, line.x1, W) && !rim(line.y0, line.y1, H)) lines.push(line);
  }
  return lines;
}

// How much of the lines' length lies along two directions at a right angle on the floor of a tilt, to within `within`
// radians, with how far off those lie and which lines they are. Each direction needs two lines: one line is square
// to anything. `alone` asks instead for the lines of one direction only, three of them at least.
function squareFloorLines(lines, W, H, degrees, direction, within = .052, alone = false) {
  const guide = degrees > 0 ? groundGuideForTilt(W, H, degrees, direction) : null;
  const floor = guide && createGroundProjection(guide.corners, guide.ratio);
  if (guide && !floor) return null;
  let all = 0;
  const ways = lines.map(line => {
    all += line.length;
    const a = floor ? floor.toGround(line.x0, line.y0, {}) : { x: line.x0, y: line.y0 };
    const b = floor ? floor.toGround(line.x1, line.y1, {}) : { x: line.x1, y: line.y1 };
    return a && b ? Math.atan2(b.y - a.y, b.x - a.x) : null;
  });
  let best = null;
  for (const base of ways) {
    if (base === null) continue;
    let held = 0, miss = 0, one = 0, other = 0, beside = 0;
    const square = [];
    for (const [n, way] of ways.entries()) {
      if (way === null) continue;
      const off = ((way - base) % Math.PI + Math.PI) % Math.PI;
      const along = Math.min(off, Math.PI - off), across = Math.abs(off - Math.PI / 2);
      if (along >= within && (alone || across >= within)) continue;
      if (along < within) { one++; beside += lines[n].length; }
      else other++;
      held += lines[n].length;
      miss += lines[n].length * Math.min(along, across) ** 2;
      square.push(lines[n]);
    }
    if ((alone ? one < 3 : one < 2 || other < 2) || (best && held <= best.held)) continue;
    // How far the lines lie from the sides of the tilt guide, which is drawn along the way the floor falls.
    const turn = (base % (Math.PI / 2) + Math.PI / 2) % (Math.PI / 2);
    best = { held, score: held / all, miss: Math.sqrt(miss / held), square, thin: Math.min(beside, held - beside) / held,
      askew: Math.min(turn, Math.PI / 2 - turn) };
  }
  return best;
}

// The tilt near a given one under which the most of the lines are square, or null where under none of them half are.
// A room full of furniture has too many other lines for its floor's to be told from them by themselves, and the car's
// size tells the tilt only to within some degrees: 58 to 60 on a mat that is square at 64, where the car then slipped
// out of its box in the far corner. The car says where to look, and the lines there say where exactly.
function squareLinesNear(lines, W, H, degrees, direction) {
  let best = null;
  for (let tilt = Math.max(1, degrees - 8); tilt <= Math.min(72, degrees + 8); tilt++) {
    for (let way = direction - 20; way <= direction + 20; way += 2) {
      const found = squareFloorLines(lines, W, H, tilt, way, .09);
      if (!found) continue;
      const rank = found.score - found.miss * 2 - found.askew * .15;
      if (!best || rank > best.rank) best = { ...found, rank, degrees: tilt, direction: ((way + 180) % 360 + 360) % 360 - 180 };
    }
  }
  return best && best.score >= .5 && best.square.length >= 8 ? best : null;
}

function estimateLineTiltNear(frame, degrees, direction = 0) {
  const { W, H, scale } = frame;
  const best = squareLinesNear(findFloorLines(frame), W, H, degrees, direction);
  return best && {
    angle: best.degrees, direction: best.direction, exact: true,
    marker: { segments: best.square.map(line => [{ x: line.x0 / scale, y: line.y0 / scale }, { x: line.x1 / scale, y: line.y1 / scale }]) },
  };
}

// The tilt under which the picture's lines are square, with the lines it went by to show, or null where too few of
// them agree on one.
function estimateLineTilt(frame) {
  const { W, H, scale } = frame;
  const lines = findFloorLines(frame);
  if (lines.length < 5) return null;
  let best = null;
  let alone = false;
  const tried = (degrees, direction, within) => {
    const found = squareFloorLines(lines, W, H, degrees, direction, within, alone);
    if (!found) return;
    // Over a range of ways to fall the same lines are square, a little steeper one way and a little flatter the other.
    // Of those the one is taken that lays the lines along the sides of the tilt guide, as a hand setting it does: the
    // guide then lies on the mat as the mat lies in the picture.
    const rank = found.score - found.miss * 2 - found.askew * .15;
    if (!best || rank > best.rank) best = { ...found, rank, degrees, direction: (degrees && direction) || 0 };
  };
  const search = (turned, within = .052) => {
    best = null;
    tried(0, 0, .1);
    for (let degrees = 3; degrees <= 72; degrees += 3) {
      for (let direction = -turned; direction <= turned; direction += 5) tried(degrees, direction, .1);
    }
    if (!best) return;
    const { degrees: about, direction: toward } = best, spread = Math.min(turned, 8);
    best = null;
    for (let degrees = Math.max(0, about - 4); degrees <= Math.min(72, about + 4); degrees++) {
      for (let direction = toward - spread; direction <= toward + spread; direction += 2) tried(degrees, degrees ? direction : 0, within);
    }
  };
  search(40);
  // Which way the floor falls is told by both directions together. Where nearly all the lines run one way, as boards
  // do, the few across them are as likely something else: a floor they turn far to the side, as two stray lines once
  // turned a floor of boards by 22 degrees, is taken to fall straight away instead. Without any
  // across them that are square there, it is the tilt that lays the lines side by side. Lines that already lie so in
  // the picture, as ones across it do, tell no tilt.
  if (best && best.thin < .2 && Math.abs(best.direction) > 15) search(0);
  // Seen from low down, a small bend in a line is a large one on the floor: the edge of a mat of cloth, square at 66
  // degrees to the eye, was so only within five degrees there. So what is not found narrowly is looked for more widely.
  if (!best || best.score < .7) {
    search(40, .09);
    if (best && best.thin < .2 && Math.abs(best.direction) > 15) search(0, .09);
  }
  if (!best || best.score < .7) {
    alone = true;
    search(0);
    const flat = squareFloorLines(lines, W, H, 0, 0, .052, true);
    if (best && flat && flat.score >= best.score - .1 && flat.miss <= best.miss + .012) best = null;
  }
  if (!best || best.score < .7 || best.degrees >= 71) return null;
  return {
    angle: best.degrees, direction: best.direction, exact: true,
    marker: { segments: best.square.map(line => [{ x: line.x0 / scale, y: line.y0 / scale }, { x: line.x1 / scale, y: line.y1 / scale }]) },
  };
}
