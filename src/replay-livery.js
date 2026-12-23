// Paints the 3D car with colors read from the source video. The top of the body takes the picture
// itself, while the sides, nose, and tail take a soft blend because they are small and blurred there.
const liveryTile = 256;
const liveryGrid = 64;
const liveryTop = { width: 256, height: 128 };
const liverySide = { width: 256, height: 32 };
const liveryReach = { along: 1.04, across: .52, up: .32 };

// Recover the centered camera that groundGuideForTilt assumes, with the floor in pixels at its center.
function createLiveryCamera(width, height, degrees, projection, direction = 0) {
  const focal = groundFocalLength(width, height);
  const tilt = projection ? degrees * Math.PI / 180 : 0;
  const sin = Math.sin(tilt), cos = Math.cos(tilt);
  const { near, side } = groundTiltAxes(projection ? direction : 0);
  return {
    eye: [near[0] * focal * sin, near[1] * focal * sin, focal * cos],
    place(x, y) {
      const image = projection ? projection.toImage(x, y) : { x, y };
      if (!image) return null;
      const right = image.x - width / 2, below = image.y - height / 2;
      const down = right * near[0] + below * near[1];
      const depth = focal * down / (focal * cos + down * sin);
      const across = (right * side[0] + below * side[1]) * (focal - depth * sin) / focal;
      return [across * side[0] + depth * near[0], across * side[1] + depth * near[1]];
    },
    shoot(x, y, up) {
      const across = x * side[0] + y * side[1], toward = x * near[0] + y * near[1];
      const distance = focal - toward * sin - up * cos;
      const aside = focal * across / distance, down = focal * (toward * cos - up * sin) / distance;
      return [width / 2 + aside * side[0] + down * near[0], height / 2 + aside * side[1] + down * near[1], distance];
    },
  };
}

function readLiveryMesh(model) {
  const bytes = text => Uint8Array.from(atob(text), letter => letter.charCodeAt(0)).buffer;
  const vertices = new DataView(bytes(model.body.vertices)), order = new Uint16Array(bytes(model.body.indices));
  const point = index => [0, 2, 4].map(offset => vertices.getInt16(index * 10 + offset, true) / model.positionScale);
  const faces = [];
  for (let i = 0; i < order.length; i += 3) {
    faces.push({ corners: [point(order[i]), point(order[i + 1]), point(order[i + 2])], kind: vertices.getUint8(order[i] * 10 + 9) });
  }
  const { wheelRadius: radius, track } = model;
  for (const along of [model.axles.front, model.axles.rear]) {
    for (const across of [-track - .03, track + .03]) {
      const rim = step => [along + radius * Math.cos(step * Math.PI / 5), radius + radius * Math.sin(step * Math.PI / 5), across];
      for (let step = 0; step < 10; step++) faces.push({ corners: [[along, radius, across], rim(step), rim(step + 1)], kind: 6 });
    }
  }
  return faces;
}

// Fill triangles whose corners are [x, y, depth] and keep the nearest depth. Uncovered cells stay infinite.
function rasterLiveryFaces(triangles, width, height) {
  const nearest = new Float32Array(width * height).fill(Infinity);
  for (const [a, b, c] of triangles) {
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(area) < 1e-6) continue;
    const left = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]) - .5)), right = Math.min(width - 1, Math.ceil(Math.max(a[0], b[0], c[0]) - .5));
    const top = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]) - .5)), bottom = Math.min(height - 1, Math.ceil(Math.max(a[1], b[1], c[1]) - .5));
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        const px = x + .5 - a[0], py = y + .5 - a[1];
        const u = (px * (c[1] - a[1]) - (c[0] - a[0]) * py) / area, v = ((b[0] - a[0]) * py - px * (b[1] - a[1])) / area;
        if (u < -.01 || v < -.01 || u + v > 1.01) continue;
        const depth = a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2]);
        if (depth < nearest[y * width + x]) nearest[y * width + x] = depth;
      }
    }
  }
  return nearest;
}

// Where a point of the car lands in the cropped picture, from 0 to 1, followed by its distance.
function projectLivery({ x, y, heading, length }, crop, camera, [along, up, across]) {
  const cos = Math.cos(heading), sin = Math.sin(heading);
  const image = camera.shoot(x + length * (along * cos - across * sin), y + length * (along * sin + across * cos), length * up);
  return [(image[0] - crop.x) / crop.size, (image[1] - crop.y) / crop.size, image[2]];
}

function rasterLiveryCar(mesh, pose, crop, camera, size) {
  return rasterLiveryFaces(mesh.map(face => face.corners.map(corner => {
    const point = projectLivery(pose, crop, camera, corner);
    return [point[0] * size, point[1] * size, point[2]];
  })), size, size);
}

// The crop leaves room around the car, so a close car's crop reaches past the picture. Only the car itself has to fit.
function isLiveryCarInside({ x, y, heading, length }, camera, width, height) {
  const cos = Math.cos(heading), sin = Math.sin(heading);
  for (const along of [-.5, .5]) {
    for (const across of [-.22, .22]) {
      for (const up of [0, .25]) {
        const [u, v] = camera.shoot(x + length * (along * cos - across * sin), y + length * (along * sin + across * cos), length * up);
        if (u < 0 || v < 0 || u > width || v > height) return false;
      }
    }
  }
  return true;
}

// Pick slow, close moments from every side of the car, away from places where front and rear swapped.
function chooseLiveryMoments(samples, course, camera, width, height, limit = 24) {
  const sides = 8, spacing = .2;
  const { points } = course;
  const jumps = [];
  for (let i = 1; i < points.length; i++) {
    if (points[i].t - points[i - 1].t < .2 && Math.cos(points[i].heading - points[i - 1].heading) < .5) jumps.push(points[i].t);
  }
  const groups = Array.from({ length: sides }, () => []);
  let next = 0;
  for (const sample of samples) {
    const seen = sample.angleObservation;
    while (next < points.length - 1 && points[next].t < sample.t) next++;
    const point = points[next];
    if (!seen || !Number.isFinite(seen.axis) || !(seen.aspectRatio >= 1.25) || !point || Math.abs(point.t - sample.t) > .001 ||
        !Number.isFinite(point.heading) || jumps.some(t => Math.abs(t - sample.t) < .3)) continue;
    const at = camera.place(seen.x, seen.y), beside = camera.place(seen.x + 1, seen.y);
    if (!at || !beside) continue;
    let heading = seen.axis * Math.PI / 180;
    if (Math.cos(heading - point.heading) < 0) heading += Math.PI;
    const length = course.carLength * course.carScale * Math.hypot(beside[0] - at[0], beside[1] - at[1]);
    const middle = camera.shoot(at[0], at[1], 0), ahead = camera.shoot(at[0] + length, at[1], 0);
    const size = (ahead[0] - middle[0]) * 1.7;
    const crop = { x: middle[0] - size / 2, y: middle[1] - size / 2, size };
    const pose = { x: at[0], y: at[1], heading, length };
    if (!isLiveryCarInside(pose, camera, width, height)) continue;
    const before = points[Math.max(0, next - 2)], after = points[Math.min(points.length - 1, next + 2)];
    const elapsed = after.t - before.t;
    const turn = Math.abs(Math.atan2(Math.sin(after.heading - before.heading), Math.cos(after.heading - before.heading)));
    const blur = elapsed > 0 ? (Math.hypot(after.x - before.x, after.z - before.z) + turn * .4) / elapsed : 0;
    const around = Math.atan2(camera.eye[1] - at[1], camera.eye[0] - at[0]) - heading;
    const side = Math.floor((around / (2 * Math.PI) % 1 + 1) % 1 * sides) % sides;
    groups[side].push({ t: sample.t, pose, crop, cost: (blur + .5) * 100 / size });
  }
  const chosen = [];
  for (const group of groups) {
    const kept = [];
    for (const moment of group.sort((a, b) => a.cost - b.cost)) {
      if (kept.length >= limit / sides) break;
      if (kept.every(other => Math.abs(other.t - moment.t) >= spacing)) kept.push(moment);
    }
    chosen.push(...kept);
  }
  return chosen.sort((a, b) => a.t - b.t);
}

// Separate the car from the empty course and keep the piece in the middle of the crop.
function outlineLiveryCar(pixels, crop, background) {
  const size = liveryGrid, cell = liveryTile / size;
  let cells = new Uint8Array(size * size);
  const distinct = new Uint8Array(liveryTile * liveryTile);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const bx = Math.floor((crop.x + (x + .5) / size * crop.size) * background.scale);
      const by = Math.floor((crop.y + (y + .5) / size * crop.size) * background.scale);
      if (bx < 0 || by < 0 || bx >= background.W || by >= background.H) continue;
      const b = by * background.W + bx;
      const threshold = Math.max(38, 30 + (background.noise?.[b] || 0) * 3);
      let different = 0;
      for (let j = 0; j < cell; j++) {
        for (let i = 0; i < cell; i++) {
          const k = ((y * cell + j) * liveryTile + x * cell + i) * 4;
          const red = pixels[k] - background.p[b * 4], green = pixels[k + 1] - background.p[b * 4 + 1], blue = pixels[k + 2] - background.p[b * 4 + 2];
          if (red * red + green * green + blue * blue <= threshold * threshold) continue;
          different++;
          distinct[k / 4] = 1;
        }
      }
      cells[y * size + x] = different * 2 > cell * cell ? 1 : 0;
    }
  }
  const reshape = (source, grow) => {
    const result = new Uint8Array(source.length);
    for (let y = 1; y < size - 1; y++) {
      for (let x = 1; x < size - 1; x++) {
        const i = y * size + x, sum = source[i] + source[i - 1] + source[i + 1] + source[i - size] + source[i + size];
        result[i] = grow ? Number(sum > 0) : Number(sum === 5);
      }
    }
    return result;
  };
  // Close small holes, then cut thin links to floor lines and headlight reflections.
  cells = reshape(reshape(reshape(cells, true), false), false);
  let seed = -1, closest = (size * .2) ** 2;
  for (let i = 0; i < cells.length; i++) {
    const distance = (i % size - size / 2) ** 2 + (Math.floor(i / size) - size / 2) ** 2;
    if (cells[i] && distance < closest) { closest = distance; seed = i; }
  }
  if (seed < 0) return null;
  const piece = new Uint8Array(cells.length), stack = [seed];
  piece[seed] = 1;
  while (stack.length) {
    const i = stack.pop();
    for (const near of [i - 1, i + 1, i - size, i + size]) {
      if (cells[near] && !piece[near]) { piece[near] = 1; stack.push(near); }
    }
  }
  return { outline: reshape(piece, true), distinct };
}

// Prefer crisp pictures without lamps glaring on the body.
function rateLiveryPicture(pixels, outline) {
  const step = liveryTile / liveryGrid;
  let sum = 0, count = 0, blown = 0;
  for (let y = 2; y < liveryTile - 2; y++) {
    for (let x = 2; x < liveryTile - 2; x++) {
      if (!outline[Math.floor(y / step) * liveryGrid + Math.floor(x / step)]) continue;
      const k = (y * liveryTile + x) * 4 + 1;
      const light = Math.min(200, pixels[k]);
      sum += (light - Math.min(200, pixels[k + 8])) ** 2 + (light - Math.min(200, pixels[k + liveryTile * 8])) ** 2;
      if (Math.min(pixels[k - 1], pixels[k], pixels[k + 1]) > 215) blown++;
      count++;
    }
  }
  return count ? sum / count * Math.max(.05, 1 - blown / count * 5) ** 2 : 0;
}

// Slide, turn, and resize the 3D car until its outline covers the car in the picture.
function fitLiveryPose(mesh, start, crop, camera, outline) {
  const overlap = pose => {
    const car = rasterLiveryCar(mesh, pose, crop, camera, liveryGrid);
    let both = 0, either = 0;
    for (let i = 0; i < car.length; i++) {
      const covered = car[i] < Infinity;
      if (covered && outline[i]) both++;
      if (covered || outline[i]) either++;
    }
    return both / either;
  };
  let pose = start, match = overlap(start);
  const moves = { x: start.length * .06, y: start.length * .06, heading: .12, length: start.length * .06 };
  for (const step of [2, 1, .5, .25]) {
    for (let round = 0, improved = true; improved && round < 6; round++) {
      improved = false;
      for (const [name, size] of Object.entries(moves)) {
        for (const direction of [-1, 1]) {
          const next = { ...pose, [name]: pose[name] + direction * size * step };
          if (Math.abs(next.heading - start.heading) > .45 || next.length < start.length * .6 || next.length > start.length * 1.6) continue;
          const value = overlap(next);
          if (value > match) { match = value; pose = next; improved = true; }
        }
      }
    }
  }
  return { pose, match };
}

// Height of the painted body seen from above, and its half-width seen from the side.
function measureLiverySurfaces(mesh) {
  const shell = mesh.filter(face => face.kind === 0 || face.kind === 2);
  const flatten = (map, project) => rasterLiveryFaces(shell.map(face => face.corners.map(project)), map.width, map.height);
  const column = (along, map) => (along / liveryReach.along + .5) * map.width;
  const up = flatten(liveryTop, ([along, height, across]) =>
    [column(along, liveryTop), (across / liveryReach.across + .5) * liveryTop.height, -height]);
  const out = flatten(liverySide, ([along, height, across]) =>
    [column(along, liverySide), (1 - height / liveryReach.up) * liverySide.height, -Math.abs(across)]);
  return { up, out };
}

function sampleLiveryFrame(frame, camera, point, normal) {
  const { pose, crop, pixels, outline, distinct, depth } = frame;
  const [u, v, distance] = projectLivery(pose, crop, camera, point);
  const x = Math.floor(u * liveryTile), y = Math.floor(v * liveryTile);
  if (!(x >= 2 && y >= 2 && x < liveryTile - 2 && y < liveryTile - 2)) return null;
  // Soften the edge of hidden areas so that the wing does not cut a ragged line into the trunk.
  let seen = 0, inside = 0, apart = 0;
  for (let j = -2; j <= 2; j += 2) {
    for (let i = -2; i <= 2; i += 2) {
      const at = (y + j) * liveryTile + x + i;
      if (distance <= depth[at] + pose.length * .035) seen++;
      apart += distinct[at];
      const step = liveryTile / liveryGrid;
      inside += outline[Math.floor((y + j) / step) * liveryGrid + Math.floor((x + i) / step)];
    }
  }
  const cos = Math.cos(pose.heading), sin = Math.sin(pose.heading);
  const ex = camera.eye[0] - pose.x, ey = camera.eye[1] - pose.y, ez = camera.eye[2];
  const facing = (normal[0] * (ex * cos + ey * sin) + normal[1] * ez + normal[2] * (ey * cos - ex * sin)) / Math.hypot(ex, ey, ez);
  // The floor beside the car slips into the outline, so trust colors that differ from the empty course.
  const weight = Math.max(0, facing - .1) * (seen / 9) ** 2 * (inside / 9) ** 2 * (.02 + (apart / 9) ** 2);
  if (!weight) return null;
  const left = Math.floor(u * liveryTile - .5), top = Math.floor(v * liveryTile - .5);
  const fx = u * liveryTile - .5 - left, fy = v * liveryTile - .5 - top, k = (top * liveryTile + left) * 4;
  const color = [0, 1, 2].map(channel => (pixels[k + channel] * (1 - fx) + pixels[k + 4 + channel] * fx) * (1 - fy) +
    (pixels[k + liveryTile * 4 + channel] * (1 - fx) + pixels[k + liveryTile * 4 + 4 + channel] * fx) * fy);
  return { color, weight };
}

function liveryLight([red, green, blue]) {
  return .3 * red + .59 * green + .11 * blue;
}

const liveryUp = [0, 1, 0];

function liveryTopPoint(surfaces, x, y) {
  const height = surfaces.up[y * liveryTop.width + x];
  return height < Infinity ? [((x + .5) / liveryTop.width - .5) * liveryReach.along, -height,
    ((y + .5) / liveryTop.height - .5) * liveryReach.across] : null;
}

// Frames whose front and rear were swapped match the others better once turned round. Drop the clear cases.
function dropReversedLiveryFrames(frames, surfaces, camera) {
  const step = 8, columns = liveryTop.width / step, rows = liveryTop.height / step;
  const looks = frames.map(frame => Array.from({ length: columns * rows }, (_, i) => {
    const point = liveryTopPoint(surfaces, i % columns * step + step / 2, Math.floor(i / columns) * step + step / 2);
    const color = point && sampleLiveryFrame(frame, camera, point, liveryUp)?.color;
    return color ? liveryLight(color) : null;
  }));
  const likeness = (a, b, turned) => {
    let count = 0, sa = 0, sb = 0, aa = 0, bb = 0, ab = 0;
    for (let i = 0; i < a.length; i++) {
      const p = a[i], q = b[turned ? a.length - 1 - i : i];
      if (p === null || q === null) continue;
      count++; sa += p; sb += q; aa += p * p; bb += q * q; ab += p * q;
    }
    return count < 40 ? 0 : (ab - sa * sb / count) / Math.sqrt((aa - sa * sa / count) * (bb - sb * sb / count) + 1);
  };
  const votes = looks.map(a => looks.map(b => a === b ? 0 : likeness(a, b, false) - likeness(a, b, true)));
  let kept = frames.map((_, i) => i);
  while (kept.length > 2) {
    const doubt = kept.map(i => kept.reduce((sum, j) => sum + votes[i][j], 0) / (kept.length - 1));
    const worst = doubt.indexOf(Math.min(...doubt));
    if (doubt[worst] > -.15) break;
    kept = kept.filter((_, at) => at !== worst);
  }
  return kept.map(i => frames[i]);
}

// Spread known colors into the cells no frame could see.
function fillLiveryGaps(colors, weights, width, height) {
  let pending = [];
  for (let i = 0; i < weights.length; i++) if (!weights[i]) pending.push(i);
  while (pending.length && pending.length < weights.length) {
    const found = [], rest = [];
    for (const i of pending) {
      const x = i % width, y = Math.floor(i / width), sum = [0, 0, 0];
      let count = 0;
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        if (x + dx < 0 || y + dy < 0 || x + dx >= width || y + dy >= height) continue;
        const near = i + dy * width + dx;
        if (!weights[near]) continue;
        count++;
        for (let channel = 0; channel < 3; channel++) sum[channel] += colors[near * 3 + channel];
      }
      if (count) found.push([i, sum.map(value => value / count)]);
      else rest.push(i);
    }
    for (const [i, color] of found) { colors.set(color, i * 3); weights[i] = 1; }
    pending = rest;
  }
}

// Real cars carry their windows farther forward or back than the model. Find the dark bands along
// the roof and return the matching places as [along on the model, along in the picture].
function alignLiveryWindows(colors, mesh) {
  const { width, height } = liveryTop;
  const light = Array.from({ length: width }, (_, x) => {
    let sum = 0, count = 0;
    for (let y = Math.round(height * .36); y < height * .64; y++, count++) {
      const k = (y * width + x) * 3;
      sum += .3 * colors[k] + .59 * colors[k + 1] + .11 * colors[k + 2];
    }
    return sum / count;
  });
  const total = [0];
  for (const value of light) total.push(total.at(-1) + value);
  const column = along => Math.round((along / liveryReach.along + .5) * width);
  const mean = (from, to) => (total[to] - total[from]) / (to - from);
  const glass = mesh.filter(face => face.kind === 2 && face.corners.every(corner => Math.abs(corner[2]) < .1))
    .flatMap(face => face.corners.map(corner => corner[0]));
  const band = values => values.length ? [Math.min(...values), Math.max(...values)] : null;
  const rear = band(glass.filter(along => along < -.1)), front = band(glass.filter(along => along >= -.1));
  if (!rear || !front) return [];
  const spread = Math.sqrt(light.reduce((sum, value) => sum + (value - total.at(-1) / width) ** 2, 0) / width);
  const beside = column(.07) - column(0);
  const find = ([from, to]) => {
    let best = null, bestScore = Math.max(8, spread * .3);
    for (let a = column(from - .16); a <= column(from + .24); a++) {
      for (let b = a + column(.05) - column(0); b <= a + column(.2) - column(0); b++) {
        if (a - beside < 0 || b + beside > width) continue;
        const inside = mean(a, b);
        const contrast = Math.min(mean(a - beside, a), mean(b, b + beside)) - inside;
        const moved = (Math.abs(a - column(from)) + Math.abs(b - column(to))) / width;
        const score = contrast - spread * 2 * moved;
        if (score > bestScore) { bestScore = score; best = [a, b]; }
      }
    }
    return best?.map(x => (x / width - .5) * liveryReach.along);
  };
  const behind = find(rear), ahead = find(front);
  if (behind && ahead && behind[1] + .08 > ahead[0]) return [[front[0], ahead[0]], [front[1], ahead[1]]];
  return [...(behind ? [[rear[0], behind[0]], [rear[1], behind[1]]] : []), ...(ahead ? [[front[0], ahead[0]], [front[1], ahead[1]]] : [])];
}

function liveryPictureAlong(along, matches) {
  const knots = [[-.5, -.5], ...matches, [.5, .5]];
  const next = Math.max(1, knots.findIndex(([model]) => model >= along));
  const [fromModel, from] = knots[along > .5 ? knots.length - 2 : next - 1], [toModel, to] = knots[along > .5 ? knots.length - 1 : next];
  return from + (to - from) * (along - fromModel) / (toModel - fromModel);
}

// A low camera hardly sees the top, and details land in the wrong place. Keep broad patches
// of color and repeat them on both halves, as most paint schemes do.
function softenLiveryTop(colors) {
  const { width, height } = liveryTop, reach = 7;
  const mirrored = colors.slice();
  for (let i = 0; i < colors.length; i++) {
    const y = Math.floor(i / 3 / width);
    mirrored[i] = (colors[i] + colors[i + (height - 1 - 2 * y) * width * 3]) / 2;
  }
  const blur = (source, size, step, count, jump) => {
    const result = new Float32Array(source.length);
    for (let line = 0; line < count; line++) {
      for (let at = 0; at < size; at++) {
        for (let channel = 0; channel < 3; channel++) {
          let sum = 0, weights = 0;
          for (let offset = -reach; offset <= reach; offset++) {
            const near = Math.max(0, Math.min(size - 1, at + offset)), weight = reach + 1 - Math.abs(offset);
            sum += source[(line * jump + near * step) * 3 + channel] * weight;
            weights += weight;
          }
          result[(line * jump + at * step) * 3 + channel] = sum / weights;
        }
      }
    }
    return result;
  };
  colors.set(blur(blur(mirrored, width, 1, height, width), height, width, width, 1));
}

// Returns an image with the view from above on top and the softened side below it.
function bakeReplayLivery(mesh, frames, camera) {
  const surfaces = measureLiverySurfaces(mesh);
  const ranked = dropReversedLiveryFrames(frames, surfaces, camera).sort((a, b) => b.score - a.score);
  if (!ranked.length) return null;
  const gather = (map, pointAt, importance) => {
    const colors = new Float32Array(map.width * map.height * 3), weights = new Float32Array(map.width * map.height);
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const i = y * map.width + x;
        for (const { point, normal } of pointAt(x, y)) {
          for (const [rank, frame] of ranked.entries()) {
            const found = sampleLiveryFrame(frame, camera, point, normal);
            if (!found) continue;
            const weight = found.weight * importance(frame, rank, found.color);
            weights[i] += weight;
            for (let channel = 0; channel < 3; channel++) colors[i * 3 + channel] += found.color[channel] * weight;
          }
        }
        if (weights[i]) for (let channel = 0; channel < 3; channel++) colors[i * 3 + channel] /= weights[i];
      }
    }
    return { colors, weights };
  };

  // Blending many frames smears stripes and numbers. Show the best one and only patch what it misses.
  const top = gather(liveryTop, (x, y) => {
    const point = liveryTopPoint(surfaces, x, y);
    return point ? [{ point, normal: liveryUp }] : [];
  }, (frame, rank) => .02 ** Math.min(rank, 3) * frame.score);
  if (top.weights.filter(Boolean).length < top.weights.length * .3) return null;
  fillLiveryGaps(top.colors, top.weights, liveryTop.width, liveryTop.height);
  const { pose } = ranked[0];
  const overhead = camera.eye[2] / Math.hypot(camera.eye[0] - pose.x, camera.eye[1] - pose.y, camera.eye[2]);
  if (overhead < .6) softenLiveryTop(top.colors);

  const coarse = { width: 12, height: 4 };
  const side = gather(coarse, (x, y) => {
    const points = [];
    for (let j = 0; j < 4; j++) {
      for (let i = 0; i < 6; i++) {
        const sx = Math.floor((x + (i + .5) / 6) / coarse.width * liverySide.width), sy = Math.floor((y + (j + .5) / 4) / coarse.height * liverySide.height);
        const out = surfaces.out[sy * liverySide.width + sx];
        if (!(out < Infinity)) continue;
        for (const across of [-1, 1]) {
          points.push({ point: [((sx + .5) / liverySide.width - .5) * liveryReach.along, (1 - (sy + .5) / liverySide.height) * liveryReach.up, -out * across],
            normal: [0, 0, across] });
        }
      }
    }
    return points;
  }, (frame, _rank, color) => frame.score * (1 + (Math.max(...color) - Math.min(...color)) / 6)); // Over gray floor and shade.
  if (!side.weights.some(Boolean)) {
    // A camera overhead never sees the sides, so continue them from the edges of the roof view.
    for (let x = 0; x < coarse.width; x++) {
      for (let y = 0; y < coarse.height; y++) {
        const from = (Math.round(liveryTop.height * .16) * liveryTop.width + Math.floor((x + .5) / coarse.width * liveryTop.width)) * 3;
        side.colors.set(top.colors.subarray(from, from + 3), (y * coarse.width + x) * 3);
        side.weights[y * coarse.width + x] = 1;
      }
    }
  }
  fillLiveryGaps(side.colors, side.weights, coarse.width, coarse.height);

  const width = liveryTop.width, height = liveryTop.height + liverySide.height;
  const pixels = new Uint8Array(width * height * 4).fill(255);
  const matches = alignLiveryWindows(top.colors, mesh);
  for (let x = 0; x < width; x++) {
    const along = ((x + .5) / width - .5) * liveryReach.along;
    const from = Math.max(0, Math.min(width - 1.001, (liveryPictureAlong(along, matches) / liveryReach.along + .5) * width - .5));
    const left = Math.floor(from), part = from - left;
    for (let y = 0; y < liveryTop.height; y++) {
      for (let channel = 0; channel < 3; channel++) {
        const a = top.colors[(y * width + left) * 3 + channel], b = top.colors[(y * width + left + 1) * 3 + channel];
        pixels[(y * width + x) * 4 + channel] = a + (b - a) * part;
      }
    }
    const cx = Math.max(0, Math.min(coarse.width - 1.001, (x + .5) / width * coarse.width - .5));
    for (let y = 0; y < liverySide.height; y++) {
      const cy = Math.max(0, Math.min(coarse.height - 1.001, (y + .5) / liverySide.height * coarse.height - .5));
      const i = Math.floor(cy) * coarse.width + Math.floor(cx), fx = cx % 1, fy = cy % 1;
      for (let channel = 0; channel < 3; channel++) {
        const at = offset => side.colors[(i + offset) * 3 + channel];
        pixels[((liveryTop.height + y) * width + x) * 4 + channel] = (at(0) * (1 - fx) + at(1) * fx) * (1 - fy) +
          (at(coarse.width) * (1 - fx) + at(coarse.width + 1) * fx) * fy;
      }
    }
  }
  return { width, height, pixels };
}

// Reads the source again at full size. Resolves to null when no frame shows the car clearly enough.
async function readReplayLivery({ file, samples, course, projection, tilt, direction = 0, background, model, signal }) {
  if (!background || !course) return null;
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  const source = createVideoSource(video);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = liveryTile;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  try {
    await source.open(file);
    const { videoWidth: width, videoHeight: height } = video;
    const camera = createLiveryCamera(width, height, tilt, projection, direction), mesh = readLiveryMesh(model);
    const frames = [];
    for (const { t, pose: start, crop } of chooseLiveryMoments(samples, course, camera, width, height)) {
      signal?.throwIfAborted();
      await source.seek(t + .001);
      signal?.throwIfAborted();
      // Keep to the picture, and clear the rest of the tile, which still shows the previous moment.
      const left = Math.max(0, crop.x), top = Math.max(0, crop.y), zoom = liveryTile / crop.size;
      const wide = Math.min(width, crop.x + crop.size) - left, high = Math.min(height, crop.y + crop.size) - top;
      ctx.clearRect(0, 0, liveryTile, liveryTile);
      ctx.drawImage(video, left, top, wide, high, (left - crop.x) * zoom, (top - crop.y) * zoom, wide * zoom, high * zoom);
      const pixels = ctx.getImageData(0, 0, liveryTile, liveryTile).data;
      const found = outlineLiveryCar(pixels, crop, background);
      if (!found) continue;
      const { outline, distinct } = found;
      const { pose, match } = fitLiveryPose(mesh, start, crop, camera, outline);
      if (match < .7) continue;
      frames.push({ t, pose, match, crop, pixels, outline, distinct, depth: rasterLiveryCar(mesh, pose, crop, camera, liveryTile),
        score: rateLiveryPicture(pixels, outline) * match ** 4 });
    }
    return frames.length ? bakeReplayLivery(mesh, frames, camera) : null;
  } finally {
    source.close();
    canvas.width = canvas.height = 0;
  }
}

// If the video cannot be matched to this mesh, orient the selected cutout
// nose-right and extend its masked edges, never the surrounding track.
function replayCutoutLivery({ sprite, introSprite, heading, shape }) {
  if (introSprite?.canvas?.width) sprite = introSprite;
  if (!sprite?.canvas?.width || !sprite.canvas.height || !Number.isFinite(heading) ||
      !(shape?.length > 0 && shape.breadth > 0)) return null;
  const { width, height: top } = liveryTop;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = top;
  const ctx = canvas.getContext('2d');
  ctx.translate(width/2,top/2);
  ctx.scale(width/(shape.length*liveryReach.along),top/shape.breadth);
  ctx.rotate(-heading);
  ctx.drawImage(sprite.canvas,-sprite.w/2,-sprite.h/2,sprite.w,sprite.h);
  const rgba = ctx.getImageData(0,0,width,top).data;
  const colors = new Uint8ClampedArray(width*top*3), weights = new Uint8Array(width*top);
  let count = 0;
  for (let i=0; i<weights.length; i++) {
    if (rgba[i*4+3] < 128) continue;
    weights[i] = 1;
    count++;
    for (let c=0; c<3; c++) colors[i*3+c] = rgba[i*4+c];
  }
  if (count < width*top*.12) return null;
  fillLiveryGaps(colors,weights,width,top);
  const height = top+liverySide.height;
  const pixels = new Uint8Array(width*height*4).fill(255);
  for (let i=0; i<weights.length; i++) {
    for (let c=0; c<3; c++) pixels[i*4+c] = colors[i*3+c];
  }
  // The side strip is shared by both doors. Sample the outer body panels.
  for (let y=0; y<liverySide.height; y++) {
    const edge = Math.round((1-y/liverySide.height)*top*.17);
    for (let x=0; x<width; x++) for (let c=0; c<3; c++) {
      pixels[((top+y)*width+x)*4+c] = (colors[(edge*width+x)*3+c] +
        colors[((top-1-edge)*width+x)*3+c])/2;
    }
  }
  return { width, height, pixels };
}
