// Paints the 3D car with colors read from the source video. The top of the body takes the picture itself. The sides,
// nose, and tail are small and mixed with the floor there, so they go on from the paint at the edges of the top.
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

// How far the pictures of a car reach. Nearly all are lower than the height the pictures were made for. For one that is
// taller they reach higher, so that nothing of its roof lies outside of them, and the pictures of the others stay as they are.
const liveryReaches = new WeakMap();
function liveryReachOf(model) {
  if (!liveryReaches.has(model)) {
    const top = readLiveryMesh(model).reduce((most, { corners }) => Math.max(most, corners[0][1], corners[1][1], corners[2][1]), 0);
    // An outline needs a line of the picture to itself. The sedan is just under this at .3188: a little taller, and all its
    // pictures would change. Over .38 the drawing of the panels has no room on its sheet (`replayDetailSheetOf`).
    liveryReaches.set(model, top <= liveryReach.up - .001 ? liveryReach : { ...liveryReach, up: Math.ceil((top + .006) * 50) / 50 });
  }
  return liveryReaches.get(model);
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

// The shadow of a car keeps the color of the floor and only dims it.
function isLiveryShadow(pixels, k, floor, b) {
  const was = floor[b] + floor[b + 1] + floor[b + 2], is = pixels[k] + pixels[k + 1] + pixels[k + 2];
  if (was < 60 || is > was * .92 || is < was * .12) return false;
  const share = is / was;
  return [0, 1, 2].every(channel => Math.abs(pixels[k + channel] - floor[b + channel] * share) < 9 + was * .012);
}

// Separate the car from the empty course and keep the piece in the middle of the crop.
function outlineLiveryCar(pixels, crop, background) {
  const size = liveryGrid, cell = liveryTile / size;
  let cells = new Uint8Array(size * size), bright = new Uint8Array(size * size);
  const distinct = new Uint8Array(liveryTile * liveryTile);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const bx = Math.floor((crop.x + (x + .5) / size * crop.size) * background.scale);
      const by = Math.floor((crop.y + (y + .5) / size * crop.size) * background.scale);
      if (bx < 0 || by < 0 || bx >= background.W || by >= background.H) continue;
      const b = by * background.W + bx;
      const threshold = Math.max(38, 30 + (background.noise?.[b] || 0) * 3);
      let different = 0, shaded = 0;
      for (let j = 0; j < cell; j++) {
        for (let i = 0; i < cell; i++) {
          const k = ((y * cell + j) * liveryTile + x * cell + i) * 4;
          const red = pixels[k] - background.p[b * 4], green = pixels[k + 1] - background.p[b * 4 + 1], blue = pixels[k + 2] - background.p[b * 4 + 2];
          if (red * red + green * green + blue * blue <= threshold * threshold) continue;
          if (isLiveryShadow(pixels, k, background.p, b * 4)) shaded++;
          different++;
          distinct[k / 4] = 1;
        }
      }
      cells[y * size + x] = different * 2 > cell * cell ? 1 : 0;
      bright[y * size + x] = (different - shaded) * 2 > cell * cell ? 1 : 0;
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
  bright = reshape(reshape(bright, false), true).map((lit, i) => lit & piece[i]);
  return { outline: reshape(piece, true), bare: wrapLiveryCells(bright, size), distinct };
}

// Fill in everything between the given cells, as if a band were drawn tight around them. The dark windows and black
// panels of a car look like its shadow, but they lie between its painted ones, while the shadow lies beside them.
function wrapLiveryCells(cells, size) {
  const rows = [];
  for (let y = 0; y < size; y++) {
    const row = cells.subarray(y * size, (y + 1) * size), left = row.indexOf(1);
    if (left >= 0) rows.push([left, y], [row.lastIndexOf(1), y]);
  }
  if (rows.length < 6) return null;
  const turns = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const chain = points => points.reduce((kept, point) => {
    while (kept.length > 1 && turns(kept.at(-2), kept.at(-1), point) <= 0) kept.pop();
    kept.push(point);
    return kept;
  }, []);
  rows.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const band = [...chain(rows).slice(0, -1), ...chain(rows.toReversed()).slice(0, -1)];
  const result = new Uint8Array(cells.length);
  for (let i = 0; i < result.length; i++) {
    const point = [i % size, Math.floor(i / size)];
    result[i] = band.every((a, k) => turns(a, band[(k + 1) % band.length], point) >= 0) ? 1 : 0;
  }
  return result;
}

// Prefer crisp pictures without lamps glaring on the body. A white car is as bright as a glare in every picture, so
// `usual` tells how much of the car is that bright in most of them.
function rateLiveryPicture(pixels, outline, usual = 0) {
  const { crisp, blown } = measureLiveryPicture(pixels, outline);
  return crisp * Math.max(.05, 1 - Math.max(0, blown - usual) * 5) ** 2;
}

function measureLiveryPicture(pixels, outline) {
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
  return count ? { crisp: sum / count, blown: blown / count } : { crisp: 0, blown: 0 };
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
  const shell = mesh.filter(face => face.kind === 0 || face.kind === 2 || face.kind === 11);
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
function alignLiveryWindows(colors, mesh, main = [128, 128, 128]) {
  const { width, height } = liveryTop, colorful = isLiveryColorful(main);
  const light = Array.from({ length: width }, (_, x) => {
    let sum = 0, count = 0;
    for (let y = Math.round(height * .36); y < height * .64; y++, count++) {
      const k = (y * width + x) * 3;
      const light = .3 * colors[k] + .59 * colors[k + 1] + .11 * colors[k + 2];
      // Glass that mirrors a lamp is not dark, but it is gray beside colorful paint.
      // Gray that outshines the paint is white paint, not glass.
      sum += !colorful ? light : light > liveryLight(main) * 1.4 + 15 ? liveryLight(main) * .5 + 90 :
        light * .5 + 90 * Math.max(0, 1 - liveryHueApart(colors.subarray(k, k + 3), main) * 6);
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
  // From above, a hatchback shows its roof to the very end, and no window behind it. Its roof is the roof of the model.
  if (!behind && ahead) return [[rear[1], -.45], [front[0], ahead[0]], [front[1], ahead[1]]];
  if (behind && ahead && behind[1] + .08 > ahead[0]) return [[front[0], ahead[0]], [front[1], ahead[1]]];
  return [...(behind ? [[rear[0], behind[0]], [rear[1], behind[1]]] : []), ...(ahead ? [[front[0], ahead[0]], [front[1], ahead[1]]] : [])];
}

function liveryPictureAlong(along, matches) {
  const knots = [[-.5, -.5], ...matches, [.5, .5]];
  const next = Math.max(1, knots.findIndex(([model]) => model >= along));
  const [fromModel, from] = knots[along > .5 ? knots.length - 2 : next - 1], [toModel, to] = knots[along > .5 ? knots.length - 1 : next];
  return from + (to - from) * (along - fromModel) / (toModel - fromModel);
}

// The paint a car is known by: of the few colors it is made of, the one that covers most, colorful before gray and
// anything before black.
function mainLiveryColor(colors, known) {
  const cells = [];
  for (let i = 0; i < known.length; i++) if (known[i]) cells.push([colors[i * 3], colors[i * 3 + 1], colors[i * 3 + 2]]);
  if (!cells.length) return [128, 128, 128];
  cells.sort((a, b) => liveryLight(a) - liveryLight(b));
  let centers = [.1, .35, .6, .85].map(share => cells[Math.floor(share * (cells.length - 1))]), groups;
  for (let round = 0; round < 8; round++) {
    groups = centers.map(() => [0, 0, 0, 0]);
    for (const cell of cells) {
      const away = centers.map(center => Math.hypot(...center.map((value, k) => value - cell[k])));
      const group = groups[away.indexOf(Math.min(...away))];
      cell.forEach((value, k) => { group[k] += value; });
      group[3]++;
    }
    centers = groups.map((group, i) => group[3] ? group.slice(0, 3).map(value => value / group[3]) : centers[i]);
  }
  const worth = centers.map((center, i) => {
    const most = Math.max(...center);
    return groups[i][3] * (1 + 2 * (most - Math.min(...center)) / (most + 20)) * (liveryLight(center) < 42 ? .3 : 1);
  });
  // Paint in the light and the same paint in the shade are one color. Take the middle of them.
  const chosen = centers[worth.indexOf(Math.max(...worth))], sum = [0, 0, 0, 0];
  centers.forEach((center, i) => {
    if (center !== chosen && (liveryLight(center) < 42 || liveryHueApart(center, chosen) > .07)) return;
    for (let k = 0; k < 3; k++) sum[k] += center[k] * groups[i][3];
    sum[3] += groups[i][3];
  });
  return sum[3] ? sum.slice(0, 3).map(value => value / sum[3]) : chosen;
}

// How far two colors are apart when their brightness is left aside.
function liveryHueApart(a, b) {
  const one = a[0] + a[1] + a[2] + 1, other = b[0] + b[1] + b[2] + 1;
  return Math.hypot(a[0] / one - b[0] / other, a[1] / one - b[1] / other, a[2] / one - b[2] / other);
}

function isLiveryColorful(color) {
  return Math.max(...color) - Math.min(...color) > Math.max(...color) * .35;
}

// The color most of the pictures speak for: neither the brightest, which are glare, nor the darkest, which are shade.
function settleLiveryColor(said) {
  for (const one of said) one.light = liveryLight(one.color);
  said.sort((a, b) => a.light - b.light);
  const all = said.reduce((sum, { weight }) => sum + weight, 0), sum = [0, 0, 0];
  let passed = 0, counted = 0;
  for (const { color, weight } of said) {
    const part = Math.max(0, Math.min(passed + weight, all * .65) - Math.max(passed, all * .25));
    for (let c = 0; c < 3; c++) sum[c] += color[c] * part;
    counted += part;
    passed += weight;
  }
  return sum.map(value => value / counted);
}

// What all the pictures of a car agree on. Glare and shade move over the body as the car turns, and paint stays, so
// every picture has a say about every place, and so does the same place on the other side of the car.
function agreeLiveryLayers(layers) {
  const { width, height } = liveryTop, count = width * height;
  const reach = Math.max(...layers.map(({ weights }) => weights.reduce((most, weight) => Math.max(most, weight), 0))) || 1;
  // A picture blurred by speed, distance or a slanted view has soft edges once it is laid flat.
  const crisp = layers.map(({ colors, weights }) => {
    let sum = 0, seen = 0;
    for (let y = 12; y < height - 12; y += 2) for (let x = 12; x < width - 12; x++) {
      const at = y * width + x;
      if (!weights[at] || !weights[at + 2] || !weights[at + 2 * width]) continue;
      for (const next of [at + 2, at + 2 * width]) sum += Math.min(60, Math.abs(colors[at * 3 + 1] - colors[next * 3 + 1])) ** 2;
      seen++;
    }
    return Math.sqrt(sum / (seen || 1));
  });
  const crispest = Math.max(...crisp) || 1;
  const views = layers.map(({ colors, weights, heading, score }, k) => {
    // Pictures looking at the car from much the same side show the same glare, and share one voice.
    const alike = layers.reduce((sum, other) => sum + Math.max(0, 1 - Math.abs(Math.atan2(Math.sin(other.heading - heading), Math.cos(other.heading - heading))) / .6), 0);
    const lights = [];
    for (let i = 0; i < count; i += 7) if (weights[i]) lights.push(liveryLight(colors.subarray(i * 3, i * 3 + 3)));
    lights.sort((a, b) => a - b);
    return { colors, weights, voice: score / alike * (crisp[k] / crispest) ** 2, crisp: crisp[k] / crispest, usual: lights[lights.length >> 1] || 1, shift: [0, 0, 1] };
  });
  const usual = views.map(view => view.usual).sort((a, b) => a - b)[views.length >> 1];
  for (const view of views) view.gain = (usual / view.usual) ** .7;
  const middleX = (width - 1) / 2, middleY = (height - 1) / 2;
  const place = ([dx, dy, scale], x, y) => {
    const u = Math.round((x - middleX) * scale + middleX + dx), v = Math.round(y + dy);
    return u >= 0 && v >= 0 && u < width && v < height ? v * width + u : -1;
  };
  const agree = (step, sharp, drawn = null) => {
    const colors = new Float32Array(count * 3), weights = new Float32Array(count), half = height >> 1;
    for (let y = 0; y < half; y += step) for (let x = 0; x < width; x += step) {
      const said = [];
      for (const view of views) for (const row of [y, height - 1 - y]) {
        const at = place(view.shift, x, row), weight = at < 0 ? 0 : view.weights[at] / reach;
        if (weight < .02) continue;
        const color = [0, 1, 2].map(c => Math.min(255, view.colors[at * 3 + c] * view.gain));
        said.push({ color, weight: weight ** sharp * view.voice, crisp: view.crisp ** 8 });
      }
      if (!said.length) continue;
      const color = settleLiveryColor(said), all = said.reduce((sum, { weight }) => sum + weight, 0);
      if (drawn) for (const one of said) one.weight *= one.crisp;
      const line = drawn && settleLiveryColor(said);
      for (const row of [y, height - 1 - y]) for (let j = 0; j < step; j++) for (let k = 0; k < step; k++) {
        const at = (row === y ? y + j : row - j) * width + x + k;
        weights[at] = all;
        for (let c = 0; c < 3; c++) colors[at * 3 + c] = color[c];
        if (drawn) drawn.set(line, at * 3);
      }
    }
    return { colors, weights };
  };
  // The outline places a car to within a few cells. Slide each picture to where it fits what the others show.
  for (let round = 0; round < 3; round++) {
    const whole = agree(4, 1);
    for (const view of views) {
      const miss = shift => {
        let sum = 0, seen = 1e-6;
        for (let y = 14; y < height - 14; y += 5) for (let x = 6; x < width - 6; x += 6) {
          const at = y * width + x, from = place(shift, x, y);
          if (from < 0 || !view.weights[from] || !whole.weights[at]) continue;
          let away = 0;
          for (let c = 0; c < 3; c++) away += Math.abs(whole.colors[at * 3 + c] - view.colors[from * 3 + c] * view.gain);
          sum += Math.min(away, 150) * view.weights[from]; seen += view.weights[from];
        }
        return sum / seen + (Math.abs(shift[0]) + Math.abs(shift[1])) * .25 + Math.abs(shift[2] - 1) * 40;
      };
      let best = view.shift, least = miss(best);
      for (const step of [6, 3, 1]) for (let better = true, turn = 0; better && turn < 6; turn++) {
        better = false;
        for (const move of [[step, 0, 0], [-step, 0, 0], [0, step, 0], [0, -step, 0], [0, 0, step * .01], [0, 0, -step * .01]]) {
          const next = best.map((value, k) => value + move[k]);
          if (Math.abs(next[0]) > 22 || Math.abs(next[1]) > 16 || Math.abs(next[2] - 1) > .1) continue;
          const found = miss(next);
          if (found < least - .01) { least = found; best = next; better = true; }
        }
      }
      view.shift = best; view.miss = least;
    }
    // A picture that does not fit the others was matched badly, and hardly counts.
    const typical = views.map(view => view.miss).sort((a, b) => a - b)[views.length >> 1];
    for (const view of views) view.voice = view.voice * Math.min(1, typical / view.miss) ** 2;
  }
  // Broad light and color come from all of them, and the drawing from the few that are sharp.
  const drawn = new Float32Array(count * 3), broad = agree(1, 1.5, drawn), wide = 5, { weights } = broad;
  const share = blurLiveryMap(Float32Array.from(weights, weight => weight ? 1 : 0), width, height, wide);
  for (let c = 0; c < 3; c++) {
    const smooth = colors => blurLiveryMap(Float32Array.from(weights, (weight, i) => weight ? colors[i * 3 + c] : 0), width, height, wide);
    const all = smooth(broad.colors), few = smooth(drawn);
    for (let i = 0; i < count; i++) if (weights[i]) broad.colors[i * 3 + c] = Math.max(0, Math.min(255, drawn[i * 3 + c] + (all[i] - few[i]) / share[i]));
  }
  return broad;
}

// Returns an image with the view from above on top and the side below it.
function bakeReplayLivery(mesh, frames, camera) {
  const { width, height } = liveryTop;
  const surfaces = measureLiverySurfaces(mesh);
  const ranked = dropReversedLiveryFrames(frames, surfaces, camera).sort((a, b) => b.score - a.score);
  if (!ranked.length) return null;
  const look = frame => {
    const colors = new Float32Array(width * height * 3), weights = new Float32Array(width * height);
    for (let i = 0; i < weights.length; i++) {
      const point = liveryTopPoint(surfaces, i % width, Math.floor(i / width));
      const found = point && sampleLiveryFrame(frame, camera, point, liveryUp);
      if (!found) continue;
      weights[i] = found.weight;
      colors.set(found.color, i * 3);
    }
    return { colors, weights, heading: frame.pose.heading, score: frame.score };
  };
  const layers = ranked.slice(0, 16).map(look);
  const covered = layers[0].weights.map((_, i) => layers.some(layer => layer.weights[i]) ? 1 : 0);
  if (covered.filter(Boolean).length < covered.length * .3) return null;
  const top = agreeLiveryLayers(layers);

  // Bring the windows of the filmed car under those of the model.
  const guess = top.colors.slice(), all = top.weights.slice();
  fillLiveryGaps(guess, all, width, height);
  const main = mainLiveryColor(guess, top.weights.map((weight, i) => weight && Math.abs(Math.floor(i / width) / height - .5) < .33 ? 1 : 0));
  const matches = alignLiveryWindows(guess, mesh, main);
  const colors = new Float32Array(width * height * 3), known = new Uint8Array(width * height);
  for (let x = 0; x < width; x++) {
    const along = ((x + .5) / width - .5) * liveryReach.along;
    const from = Math.max(0, Math.min(width - 1.001, (liveryPictureAlong(along, matches) / liveryReach.along + .5) * width - .5));
    const left = Math.floor(from), part = from - left;
    for (let y = 0; y < height; y++) {
      const a = y * width + left, at = y * width + x;
      known[at] = top.weights[a] && top.weights[a + 1] ? 1 : 0;
      for (let c = 0; c < 3; c++) colors[at * 3 + c] = guess[a * 3 + c] * (1 - part) + guess[a * 3 + 3 + c] * part;
    }
  }
  return finishLivery(colors, known, mesh);
}

// Turns the car as it was seen from above into paint. Windows are not paint, and neither are their dark edges that came
// to lie on the roof or the pillars, nor the shade along the rim. All else stays as it was seen.
function finishLivery(colors, known, mesh) {
  const { width, height } = liveryTop;
  const acrossAt = i => Math.abs((Math.floor(i / width) + .5) / height - .5) * liveryReach.across, alongAt = i => ((i % width + .5) / width - .5) * liveryReach.along;
  const main = mainLiveryColor(colors, known.map((seen, i) => seen && acrossAt(i) < .17 ? 1 : 0)), mainLight = liveryLight(main);
  const glass = rasterLiveryFaces(mesh.filter(face => face.kind === 2).map(face => face.corners.map(([along, , across]) =>
    [(along / liveryReach.along + .5) * width, (across / liveryReach.across + .5) * height, 0])), width, height);
  const beside = blurLiveryMap(Float32Array.from(glass, depth => depth < Infinity ? 1 : 0), width, height, Math.round(width * .035));
  const seen = known.slice();
  for (let i = 0; i < known.length; i++) {
    if (!seen[i]) continue;
    const color = colors.subarray(i * 3, i * 3 + 3), rim = acrossAt(i) > .14 || Math.abs(alongAt(i)) > .45;
    // A dark car is as dark as its windows. There is nothing to tell them by, and nothing to see.
    const dark = mainLight > 42 && liveryLight(color) < mainLight * .55 && Math.max(...color) < Math.max(...main) * .6;
    // Right beside a window its dark blur reaches into the paint, where it is only dim.
    const smudged = mainLight > 42 && liveryLight(color) < mainLight * .85 && Math.max(...color) < Math.max(...main) * .85;
    // The outermost cells mix with the floor.
    const edge = [-1, 1, -width, width].some(step => !seen[i + step]);
    if (glass[i] < Infinity || edge || dark && rim || beside[i] > .02 && smudged) known[i] = 0;
  }
  return clarifyLivery(colors, known, main);
}

const liveryDetail = 2;

// How different two paints look. Shade changes the brightness of a paint more than its hue, so brightness counts less.
function liveryApart(a, b) {
  const light = liveryLight(a) - liveryLight(b);
  return Math.hypot(light * .5, liveryHueApart(a, b) * 260 * Math.min(1, Math.max(liveryLight(a), liveryLight(b)) / 90));
}

// The few paints a car is made of, the main one first. Blurred borders and shades of a paint are no paints of their own.
function findLiveryPalette(colors, known, main) {
  const cells = [];
  const every = Math.max(1, Math.round(known.length / 5000));
  for (let i = 0; i < known.length; i += every) if (known[i]) cells.push(colors.subarray(i * 3, i * 3 + 3));
  const palette = [{ color: main, share: 1 }];
  if (cells.length < 50) return palette;
  // Start from colors as far from each other as there are.
  let centers = [[...main]];
  while (centers.length < 8) {
    const away = cells.map(cell => Math.min(...centers.map(center => liveryApart(center, cell))));
    // Not the very farthest, which may be a single speck.
    const order = away.map((_, i) => i).sort((a, b) => away[b] - away[a]);
    centers.push([...cells[order[Math.floor(cells.length * .01)]]]);
  }
  let counts;
  for (let round = 0; round < 8; round++) {
    const sums = centers.map(() => [0, 0, 0, 0]);
    for (const cell of cells) {
      let best = 0, least = Infinity;
      centers.forEach((center, k) => { const away = liveryApart(center, cell); if (away < least) { least = away; best = k; } });
      for (let c = 0; c < 3; c++) sums[best][c] += cell[c];
      sums[best][3]++;
    }
    counts = sums.map(sum => sum[3] / cells.length);
    centers = sums.map((sum, k) => sum[3] ? sum.slice(0, 3).map(value => value / sum[3]) : centers[k]);
  }
  // Take the colors farthest from the main paint first. What lies on the way to one of them is their blurred border.
  const found = centers.map((color, k) => ({ color, share: counts[k] })).filter(({ share }) => share > .008)
    .sort((a, b) => liveryApart(b.color, main) - liveryApart(a.color, main));
  const borders = [];
  for (const { color, share } of found) {
    if (liveryApart(main, color) < 36) continue;
    const same = palette.slice(1).find(other => liveryApart(other.color, color) < 36);
    if (same) {
      // What comes later is mixed with the main paint already. It only counts while there is little to go by.
      if (same.share < .03) same.color = same.color.map((value, c) => (value * same.share + color[c] * share) / (same.share + share));
      same.share += share;
      continue;
    }
    const between = palette.slice(1).some(other => {
      const way = other.color.map((value, c) => value - main[c]), size = way.reduce((sum, value) => sum + value * value, 0);
      const at = way.reduce((sum, value, c) => sum + value * (color[c] - main[c]), 0) / size;
      return at > 0 && at < .85 && Math.hypot(...way.map((value, c) => main[c] + value * at - color[c])) < 40;
    });
    if (between) borders.push(color);
    else palette.push({ color, share });
  }
  for (let k = palette.length - 1; k > 0; k--) if (palette[k].share < .02) palette.splice(k, 1);
  palette.splice(4);
  // A border belongs to the paint that it is closest to, seen as plain color.
  const plain = (a, b) => Math.hypot(...a.map((value, c) => value - b[c]));
  palette.borders = borders.map(color => ({ color, paint: palette.reduce((best, { color: other }, k) =>
    plain(other, color) < plain(palette[best].color, color) ? k : best, 0) }));
  return palette;
}

function nearestLiveryPaint(palette, color) {
  let best = 0, least = Infinity;
  const look = (other, paint) => { const away = liveryApart(other, color); if (away < least) { least = away; best = paint; } };
  palette.forEach((paint, k) => look(paint.color, k));
  for (const { color: other, paint } of palette.borders ?? []) look(other, paint);
  return best;
}

// How vivid a color is. Silver and white are not, however brightly or dimly they are lit, and that tells them from
// colorful paint more surely than brightness does.
function liveryVividness([red, green, blue]) {
  const most = Math.max(red, green, blue);
  return most ? (most - Math.min(red, green, blue)) / most : 0;
}

function blurLiveryMap(map, width, height, reachX, reachY = reachX) {
  let source = map;
  for (const [reach, step, size, jump, lines] of [[reachX, 1, width, width, height], [reachY, width, height, 1, width]]) {
    for (let pass = 0; pass < 2; pass++) {
      const result = new Float32Array(source.length);
      const last = size - 1;
      for (let line = 0; line < lines; line++) {
        const from = line * jump;
        let sum = 0;
        for (let k = -reach; k <= reach; k++) sum += source[from + (k < 0 ? 0 : k > last ? last : k) * step];
        for (let k = 0; k < size; k++) {
          result[from + k * step] = sum / (2 * reach + 1);
          const enter = k + reach + 1, leave = k - reach;
          sum += source[from + (enter > last ? last : enter) * step] - source[from + (leave < 0 ? 0 : leave) * step];
        }
      }
      source = result;
    }
  }
  return source;
}

function strongestLiveryPaint(maps) {
  return maps[0].map((_, i) => maps.reduce((best, map, k) => map[i] > maps[best][i] ? k : best, 0));
}

// Where nothing was seen the paint around goes on, softly, and far from everything seen it is the main one.
function continueLivery(colors, weights, width, height, main) {
  const gaps = Float32Array.from(weights, weight => weight ? 0 : 1);
  weights = Float32Array.from(weights);
  for (const reach of [2, 5, 11, 24, 48]) {
    const share = blurLiveryMap(weights.map(weight => weight ? 1 : 0), width, height, reach);
    const near = [0, 1, 2].map(c => blurLiveryMap(weights.map((weight, i) => weight ? colors[i * 3 + c] : 0), width, height, reach));
    for (let i = 0; i < gaps.length; i++) if (gaps[i] && share[i] > .08) {
      gaps[i] = 0;
      for (let c = 0; c < 3; c++) colors[i * 3 + c] = near[c][i] / share[i];
    }
  }
  for (let i = 0; i < gaps.length; i++) if (gaps[i]) colors.set(main, i * 3);
}

function enlargeLivery(source, width, height, times, channels = 3) {
  const result = new Float32Array(source.length * times * times), wide = width * times;
  for (let y = 0; y < height * times; y++) for (let x = 0; x < wide; x++) {
    const u = Math.max(0, Math.min(width - 1.001, (x + .5) / times - .5)), v = Math.max(0, Math.min(height - 1.001, (y + .5) / times - .5));
    const left = Math.floor(u), top = Math.floor(v), over = u - left, down = v - top, at = (top * width + left) * channels, below = at + width * channels;
    for (let c = 0; c < channels; c++) result[(y * wide + x) * channels + c] = (source[at + c] * (1 - over) + source[at + channels + c] * over) * (1 - down) +
      (source[below + c] * (1 - over) + source[below + channels + c] * over) * down;
  }
  return result;
}

// The paint at every place, one map for each, with clean borders. Specks of fewer than `least` cells go.
function sortLiveryPaints(labels, count, width, height, least) {
  const votes = Array.from({ length: count }, (_, paint) => blurLiveryMap(Float32Array.from(labels, label => label === paint ? 1 : 0), width, height, 3));
  const settled = strongestLiveryPaint(votes), done = new Uint8Array(labels.length);
  for (let start = 0; start < labels.length; start++) {
    if (done[start] || !settled[start]) continue;
    const patch = [start], paint = settled[start];
    done[start] = 1;
    for (let k = 0; k < patch.length; k++) for (const step of [-1, 1, -width, width]) {
      const near = patch[k] + step;
      if (near < 0 || near >= labels.length || Math.abs(near % width - patch[k] % width) > 1 || done[near] || settled[near] !== paint) continue;
      done[near] = 1;
      patch.push(near);
    }
    if (patch.length < least) for (const i of patch) settled[i] = 0;
  }
  return votes.map((_, paint) => blurLiveryMap(Float32Array.from(settled, label => label === paint ? 1 : 0), width, height, 2));
}

// What was filmed is a hundred odd pixels long. Show it in the clear colors of its paints, and let a little of the
// picture itself through, which keeps the lettering and the small parts alive.
function clarifyLivery(colors, known, main) {
  const { width, height } = liveryTop, deep = liverySide.height, mainLight = liveryLight(main);
  const palette = findLiveryPalette(colors, known, main);
  const acrossAt = i => Math.abs((Math.floor(i / width) + .5) / height - .5) * liveryReach.across, alongAt = i => Math.abs((i % width + .5) / width - .5) * liveryReach.along;
  // On a colorful car, what is pale and not in the dark is silver or white.
  const vivid = liveryVividness(main), colorful = isLiveryColorful(main);
  const isPale = color => colorful && liveryVividness(color) < vivid * .52 && liveryLight(color) > mainLight * .85;
  const pale = [];
  let seen = 0, other = 0;
  for (let i = 0; i < known.length; i++) if (known[i] && acrossAt(i) < .17 && alongAt(i) < .42) {
    const color = colors.subarray(i * 3, i * 3 + 3);
    seen++;
    if (isPale(color)) pale.push(color); else if (acrossAt(i) < .13 && liveryApart(main, color) > 30) other++;
  }
  // A car of one color needs no drawing.
  const plain = other + pale.length < seen * .06;
  let white = palette.findIndex(({ color }, k) => k && !isLiveryColorful(color) && liveryLight(color) > mainLight);
  if (white < 0 && pale.length > seen * .03) {
    pale.sort((a, b) => liveryLight(b) - liveryLight(a));
    palette.push({ color: [...pale[Math.floor(pale.length * .2)]], share: pale.length / seen });
    white = palette.length - 1;
  }
  const picture = colors.slice(), labels = new Uint8Array(known.length), detail = new Float32Array(known.length);
  continueLivery(picture, known, width, height, palette[0].color);
  if (!plain) for (let i = 0; i < known.length; i++) {
    const color = picture.subarray(i * 3, i * 3 + 3), nearest = nearestLiveryPaint(palette, color), across = acrossAt(i), along = alongAt(i);
    const rim = Math.max(0, Math.min(1, Math.max((across - .12) / .05, (along - .4) / .05)));
    const paint = white > 0 && isPale(color) ? white : rim > .3 && nearest === white && colorful ? 0 : nearest;
    labels[i] = across > .2 || along > .46 ? 0 : paint;
    // The wing hides the trunk from most sides.
    detail[i] = known[i] && (i % width + .5) / width > .16 ? .7 * (1 - rim) : 0;
  }
  const maps = sortLiveryPaints(labels, palette.length, width, height, 170);
  const soft = blurLiveryMap(detail, width, height, 3);

  // A camera above the course sees the doors aslant, if at all, and full of its lamps. They get the main paint.
  const doors = new Float32Array(width * deep * liveryDetail ** 2 * 3);
  for (let i = 0; i < doors.length / 3; i++) doors.set(palette[0].color, i * 3);

  // A small car indoors is filmed darker and duller than its paint is.
  const most = Math.max(...main), gain = mainLight > 40 ? Math.max(1, Math.min(1.9, (isLiveryColorful(main) ? 185 : 225) / most)) : 1;
  const wide = width * liveryDetail, tall = (height + deep) * liveryDetail, pixels = new Uint8Array(wide * tall * 4).fill(255);
  // Only the clear lines of the picture go over the paints. Its broad light came from the room, and faint marks look like dirt.
  for (let c = 0; c < 3; c++) blurLiveryMap(Float32Array.from(labels, (_, i) => picture[i * 3 + c]), width, height, 4)
    .forEach((value, i) => {
      const line = picture[i * 3 + c] - value;
      picture[i * 3 + c] = Math.sign(line) * Math.max(0, Math.abs(line) - 14) * soft[i] * 1.4;
    });
  // White is seldom filmed white.
  const raised = (red, green, blue) => {
    const light = liveryLight([red, green, blue]), gray = Math.max(0, Math.min(1, (.4 - liveryVividness([red, green, blue])) / .2));
    const lift = Math.min(gain * (1 + .3 * gray * Math.max(0, Math.min(1, (light - 95) / 60))), Math.max(1, 226 / Math.max(red, green, blue)));
    return { light, lift, strength: 1.2 - .9 * gray };
  };
  const large = maps.map(map => enlargeLivery(map, width, height, liveryDetail, 1)), crisp = enlargeLivery(picture, width, height, liveryDetail);
  for (let i = 0; i < crisp.length / 3; i++) {
    let first = 0, second = 0, most = -1, next = -1;
    for (let k = 0; k < large.length; k++) {
      const value = large[k][i];
      if (value > most) { second = first; next = most; first = k; most = value; } else if (value > next) { second = k; next = value; }
    }
    const share = Math.min(1, .5 + (most - next) * 2);
    for (let c = 0; c < 3; c++) {
      // Beside a border the picture tells of the border once more, and only blurs it.
      crisp[i * 3 + c] = palette[first].color[c] * share + palette[second].color[c] * (1 - share) + Math.max(-22, Math.min(22, crisp[i * 3 + c])) * Math.min(1, Math.max(0, most - next));
    }
  }
  [[crisp, height, 0], [doors, deep, height]].forEach(([clear, rows, from]) => {
    for (let i = 0; i < wide * rows * liveryDetail; i++) {
      const { light, lift, strength } = raised(clear[i * 3], clear[i * 3 + 1], clear[i * 3 + 2]);
      for (let c = 0; c < 3; c++) pixels[(from * liveryDetail * wide + i) * 4 + c] = Math.max(0, Math.min(255, (light + (clear[i * 3 + c] - light) * strength) * lift));
    }
  });
  // How bright and how vivid the car was filmed, next to how it is painted here: where the footage turns into the 3D
  // car, this takes the paint back to what was filmed. A gray car has no color to be vivid.
  const { lift, strength } = raised(...palette[0].color);
  return { width: wide, height: tall, pixels, filmed: { light: 1 / lift, vivid: Math.min(1, 1 / strength) } };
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
      // With its shadow the car looks longer than it is, but a dark car is hard to tell from one. Take whichever
      // outline the shape of a car fits better.
      const { outline, pose, match } = [found.bare, found.outline].filter(Boolean)
        .map(outline => ({ outline, ...fitLiveryPose(mesh, start, crop, camera, outline) }))
        .reduce((one, other) => other.match > one.match + .04 ? other : one);
      // Lamps mirrored in the floor fit loosely. A car fits well.
      if (match < .78) continue;
      const { distinct } = found;
      frames.push({ t, pose, match, crop, pixels, outline, distinct, depth: rasterLiveryCar(mesh, pose, crop, camera, liveryTile) });
    }
    const blown = frames.map(({ pixels, outline }) => measureLiveryPicture(pixels, outline).blown).sort((a, b) => a - b);
    for (const frame of frames) frame.score = rateLiveryPicture(frame.pixels, frame.outline, blown[blown.length >> 1]) * frame.match ** 4;
    return frames.length ? bakeReplayLivery(mesh, frames, camera) : null;
  } finally {
    source.close();
    canvas.width = canvas.height = 0;
  }
}

// If the video cannot be matched to this mesh, orient the selected cutout
// nose-right and extend its masked edges, never the surrounding track.
function replayCutoutLivery({ sprite, introSprite, heading, shape }, model = replayCarModel) {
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
  return finishLivery(new Float32Array(colors), weights, readLiveryMesh(model));
}
