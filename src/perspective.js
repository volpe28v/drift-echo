function groundGuideForTilt(width, height, degrees) {
  const tilt = degrees * Math.PI / 180;
  const halfWidth = width * .31, halfDepth = height * .29;
  // Approximate a centered camera with no roll and a fixed field of view.
  const focalLength = Math.max(width, height) * .9;
  const corners = [[-halfWidth, -halfDepth], [halfWidth, -halfDepth], [halfWidth, halfDepth], [-halfWidth, halfDepth]]
    .map(([x, y]) => {
      const scale = focalLength / (focalLength - y * Math.sin(tilt));
      return { x: width / 2 + x * scale, y: height / 2 + y * Math.cos(tilt) * scale };
    });
  return { corners, ratio: halfWidth / halfDepth };
}

function createGroundProjection(corners, ratio) {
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
    toGround(x, y, point = {}) {
      const w = inv[6] * x + inv[7] * y + inv[8];
      if (w <= .01) return null;
      point.x = (inv[0] * x + inv[1] * y + inv[2]) * groundWidth / w;
      point.y = (inv[3] * x + inv[4] * y + inv[5]) * groundHeight / w;
      return point;
    },
    toImage(x, y) {
      const u = x / groundWidth, v = y / groundHeight;
      const w = g * u + h * v + 1;
      if (w <= .01) return null;
      return { x: (j * u + k * v + l) / w, y: (n * u + o * v + p) / w };
    },
  };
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
  return { x: centerX * cos - centerY * sin, y: centerX * sin + centerY * cos, heading, length, corners, usable };
}

function createGroundOrientation(projection, car) {
  const { box, shape, heading } = car;
  const x = box.x + box.w / 2, y = box.y + box.h / 2;
  const center = projection.toGround(x, y);
  const tip = projection.toGround(x + Math.cos(heading) * shape.length / 2, y + Math.sin(heading) * shape.length / 2);
  const selected = car.groundRectangle?.usable ? car.groundRectangle : null;
  const groundLength = selected?.length ?? (center && tip ? 2 * Math.hypot(tip.x - center.x, tip.y - center.y) : shape.length);
  const initialHeading = selected?.heading ?? (center && tip ? Math.atan2(tip.y - center.y, tip.x - center.x) : heading);
  const measureOrientation = createCarOrientation(initialHeading);
  const history = [];
  const workspace = {};

  return (sprite, mask, center, time) => {
    const rectangle = fitGroundRectangle(sprite, mask, projection, workspace);
    const point = rectangle ?? projection.toGround(center.x, center.y);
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
    return { heading, frontValid: pose.frontValid && heading !== undefined, drift: pose.drift,
      travel: imageTravel, corners: rectangle?.corners };
  };
}
