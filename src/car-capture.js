// A person's own car: photos of it from five sides, laid over the body of a 3D car, and kept on this device.
// Every photo is kept as it would be seen square from its side, measured in car lengths as the body is. The picture the
// car wears is made of them for the shape that wears it, so that nothing of the floor or the tires lands on its panels.
// A photo without a height of its own (`up`) is from when all pictures went as high as `liveryReach`.
const ownBodyVersion = 1;
// Tells a paint that is somebody's own car from the ones that come with the page.
const ownBodyPrefix = 'own-';
const isOwnBody = id => typeof id === 'string' && /^own-[\w-]+$/.test(id);

// The sides in the order they are asked for. Seen square on, what runs to the right of the picture, what runs up in it,
// and what is nearer to the camera: the axis of the body, and which way along it.
const carCaptureViews = {
  side: { right: [0, 1], up: [1, 1], near: [2, 1], width: 1024, height: 256 },
  other: { right: [0, -1], up: [1, 1], near: [2, -1], width: 1024, height: 256 },
  nose: { right: [2, -1], up: [1, 1], near: [0, 1], width: 512, height: 256 },
  tail: { right: [2, 1], up: [1, 1], near: [0, -1], width: 512, height: 256 },
  top: { right: [0, 1], up: [2, -1], near: [1, 1], width: 1024, height: 512 },
};
const carCaptureNames = Object.keys(carCaptureViews);

// How wide and tall a side is in car lengths, and the height in the middle of it. `reachUp` is how high the pictures of the
// car go, as `liveryReachOf` tells it.
function carCaptureReach(name, reachUp = liveryReach.up) {
  const view = carCaptureViews[name];
  return { wide: view.right[0] === 0 ? liveryReach.along : liveryReach.across, tall: view.up[0] === 1 ? reachUp : liveryReach.across,
    middle: view.up[0] === 1 ? reachUp / 2 : 0 };
}

// Where a point of the body is in the picture of a side, in its pixels, and how near it is.
function carCapturePlace(name, reachUp) {
  const { right, up, near, width, height } = carCaptureViews[name], { wide, tall, middle } = carCaptureReach(name, reachUp);
  return point => [(right[1] * point[right[0]] / wide + .5) * width, (.5 - (up[1] * point[up[0]] - middle) / tall) * height, near[1] * point[near[0]]];
}

// What is seen of a body from a side: the material in each pixel, 255 for nothing. `parts` tells the faces of the wing
// from the others, which are marked in `wing`.
function readCarCaptureSide(faces, name, parts = new Set(), reachUp = liveryReach.up) {
  const { width, height } = carCaptureViews[name], place = carCapturePlace(name, reachUp);
  const kinds = new Uint8Array(width * height).fill(255), wing = new Uint8Array(width * height), depth = new Float32Array(width * height).fill(-Infinity);
  for (const face of faces) {
    const [a, b, c] = face.corners.map(place), area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(area) < 1e-6) continue;
    const winged = parts.has(face) ? 1 : 0;
    const x0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]) - .5)), x1 = Math.min(width - 1, Math.floor(Math.max(a[0], b[0], c[0]) - .5));
    const y0 = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]) - .5)), y1 = Math.min(height - 1, Math.floor(Math.max(a[1], b[1], c[1]) - .5));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + .5 - a[0], py = y + .5 - a[1];
      const s = (px * (c[1] - a[1]) - (c[0] - a[0]) * py) / area, t = ((b[0] - a[0]) * py - px * (b[1] - a[1])) / area;
      if (s < -.001 || t < -.001 || s + t > 1.001) continue;
      const at = a[2] + s * (b[2] - a[2]) + t * (c[2] - a[2]), i = y * width + x;
      if (at <= depth[i]) continue;
      depth[i] = at;
      kinds[i] = face.kind;
      wing[i] = winged;
    }
  }
  return { width, height, kinds, wing };
}

// A car whose headlamps fold away is photographed with them up, or folded. Its card tells which, as `lamps`. Cars kept before
// there was a choice do not: the outlines of two types had them up then, and the one of the third had them folded.
const ownLampsOf = ({ carType, lamps }) => ['up', 'folded'].includes(lamps) ? lamps : ['sedan', '180sx'].includes(carType) ? 'up' : 'folded';
// The body as it was photographed. Only the type the photos were taken of can have its lamps up in them.
const standsOwnUp = (design, model) => Boolean(model?.pods && design?.up && design.up === replayCarNameOf(model).replace(/Stock$/, ''));
const readOwnMesh = (model, up) => up ? [...readLiveryMesh(model), ...readRaisedLamps(model)] : readLiveryMesh(model);

// The outline a photo is taken to: the edge of the car and of its windows, lamps and wheels, as seen from a side.
function drawCarCaptureGuide(model, name, color = '#ffd23f', up = false) {
  const { width, height, kinds } = readCarCaptureSide(readOwnMesh(model, up), name, undefined, liveryReachOf(model).up);
  const canvas = Object.assign(document.createElement('canvas'), { width, height }), c = canvas.getContext('2d');
  const stuff = replayCarStuff, wheel = kind => kind === stuff.tire || kind === stuff.rim;
  // Panels of one color with the body are no line to look for on a real car.
  const group = kind => [stuff.dark, stuff.gear, stuff.bare, stuff.trim].includes(kind) ? stuff.paint : wheel(kind) ? stuff.tire : kind;
  c.fillStyle = color;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const own = group(kinds[y * width + x]);
    const beside = x + 1 < width ? group(kinds[y * width + x + 1]) : 255, below = y + 1 < height ? group(kinds[(y + 1) * width + x]) : 255;
    if (own === beside && own === below) continue;
    const rim = [own, beside, below].includes(255);
    c.globalAlpha = rim ? 1 : .6;
    c.fillRect(x - .5, y - .5, rim ? 3 : 2, rim ? 3 : 2);
  }
  return canvas;
}

// Where a photo lies under the outline: the middle of it, its width in widths of the side, how far it is turned, and how
// far it is stretched upright.
const carCaptureLaid = { x: 0, y: 0, size: 1, turn: 0, stretch: 1 };

// Draws a photo as it lies, with the middle of the side at [x, y] and the side `wide` pixels wide.
function drawCarCapturePhoto(c, photo, laid, x, y, wide) {
  const width = photo.videoWidth || photo.width, height = photo.videoHeight || photo.height;
  if (!width || !height) return;
  const scale = laid.size * wide / width;
  c.save();
  c.translate(x + laid.x * wide, y + laid.y * wide);
  c.scale(1, laid.stretch);
  c.rotate(laid.turn);
  c.scale(scale, scale);
  c.drawImage(photo, -width / 2, -height / 2);
  c.restore();
}

// Two fingers, or one, on a photo: what lay under them stays under them.
function moveCarCapturePhoto(laid, from, to, wide) {
  const middle = points => [0, 1].map(k => points.reduce((sum, point) => sum + point[k], 0) / points.length / wide);
  const [fx, fy] = middle(from), [tx, ty] = middle(to);
  let grown = 1, turned = 0;
  if (from.length > 1 && to.length > 1) {
    const before = [from[1][0] - from[0][0], from[1][1] - from[0][1]], after = [to[1][0] - to[0][0], to[1][1] - to[0][1]];
    if (Math.hypot(...before) > 1 && Math.hypot(...after) > 1) {
      grown = Math.hypot(...after) / Math.hypot(...before);
      turned = Math.atan2(before[0] * after[1] - before[1] * after[0], before[0] * after[0] + before[1] * after[1]);
    }
  }
  const size = Math.max(.2, Math.min(12, laid.size * grown));
  grown = size / laid.size;
  const dx = (laid.x - fx) * grown, dy = (laid.y - fy) * grown, cos = Math.cos(turned), sin = Math.sin(turned);
  return { ...laid, size, turn: laid.turn + turned, x: tx + dx * cos - dy * sin, y: ty + dx * sin + dy * cos };
}

// The photo as it is kept: the side it was taken of, square on, and the four corners of the photo in that picture, as
// nothing is known of the car beyond them. How high the picture goes stays with it.
function squareCarCapture(name, photo, laid, reachUp = liveryReach.up) {
  const { width, height } = carCaptureViews[name], { wide, tall } = carCaptureReach(name, reachUp), squash = height / (width * tall / wide);
  const image = Object.assign(document.createElement('canvas'), { width, height }), c = image.getContext('2d');
  c.scale(1, squash);
  drawCarCapturePhoto(c, photo, laid, width / 2, height / squash / 2, width);
  const across = laid.size * width / 2, down = across * photo.height / photo.width, cos = Math.cos(laid.turn), sin = Math.sin(laid.turn);
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [
    width / 2 + laid.x * width + x * across * cos - y * down * sin,
    (height / squash / 2 + laid.y * width + laid.stretch * (x * across * sin + y * down * cos)) * squash]);
  return { image, corners, up: reachUp };
}

// A kept photo in a picture that goes as high as those of the car that wears it. One from before a tall car had taller
// pictures ends at a height, above which nothing is known of the car.
function fitCarCapture(name, taken, reachUp) {
  const share = (taken.up ?? liveryReach.up) / reachUp;
  if (share === 1 || carCaptureViews[name].up[0] !== 1) return taken;
  const { width, height } = carCaptureViews[name], end = height * (1 - share);
  const image = Object.assign(document.createElement('canvas'), { width, height });
  image.getContext('2d').drawImage(taken.image, 0, end, width, height * share);
  return { image, corners: cutCarCaptureCorners(taken.corners.map(([x, y]) => [x, end + y * share]), end), up: reachUp };
}
// What of a shape lies below a line across the picture.
function cutCarCaptureCorners(corners, line) {
  return corners.flatMap(([x, y], k) => {
    const [nextX, nextY] = corners[(k + 1) % corners.length], own = y >= line ? [[x, y]] : [];
    return y >= line === nextY >= line ? own : [...own, [x + (nextX - x) * (line - y) / (nextY - y), line]];
  });
}

function insideCarCapture(corners, x, y) {
  // Nothing is left of a photo that lies outside of the picture.
  if (corners.length < 3) return false;
  let sign = 0;
  for (let k = 0; k < corners.length; k++) {
    const [ax, ay] = corners[k], [bx, by] = corners[(k + 1) % corners.length], side = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    if (sign * side < 0) return false;
    if (side) sign = Math.sign(side);
  }
  return true;
}

// Takes the pixels near the edge of what is kept away from it: a photo never fits its outline to the pixel.
function shrinkCarCapture(keep, width, height, by) {
  const run = (from, count, step, lines, across) => {
    const next = new Uint8Array(from.length);
    for (let line = 0; line < lines; line++) {
      let since = 0;
      for (let i = 0; i < count + by; i++) {
        since = i < count && from[line * across + i * step] ? since + 1 : 0;
        if (i >= by && since > 2 * by) next[line * across + (i - by) * step] = 1;
      }
    }
    return next;
  };
  return run(run(keep, width, 1, height, width), height, width, width, 1);
}

// Fills what is not kept of a picture with the colors around it, near ones first. `spare` is for where nothing is kept.
function fillCarCapture(pixels, keep, width, height, spare = [128, 128, 128]) {
  const levels = [{ width, height, color: new Float32Array(width * height * 3), known: new Uint8Array(width * height) }];
  const first = levels[0];
  for (let i = 0; i < keep.length; i++) if (keep[i]) {
    first.known[i] = 1;
    for (let k = 0; k < 3; k++) first.color[i * 3 + k] = pixels[i * 4 + k];
  }
  for (let from = first; from.width > 1 || from.height > 1; from = levels.at(-1)) {
    const w = Math.ceil(from.width / 2), h = Math.ceil(from.height / 2), color = new Float32Array(w * h * 3), count = new Float32Array(w * h);
    for (let y = 0; y < from.height; y++) for (let x = 0; x < from.width; x++) {
      const i = y * from.width + x, to = (y >> 1) * w + (x >> 1);
      if (!from.known[i]) continue;
      count[to]++;
      for (let k = 0; k < 3; k++) color[to * 3 + k] += from.color[i * 3 + k];
    }
    const known = new Uint8Array(w * h);
    for (let i = 0; i < count.length; i++) if (count[i]) {
      known[i] = 1;
      for (let k = 0; k < 3; k++) color[i * 3 + k] /= count[i];
    }
    levels.push({ width: w, height: h, color, known });
  }
  const last = levels.at(-1);
  if (!last.known[0]) last.color.set(spare);
  for (let level = levels.length - 2; level >= 0; level--) {
    const to = levels[level], from = levels[level + 1];
    for (let y = 0; y < to.height; y++) for (let x = 0; x < to.width; x++) {
      const i = y * to.width + x;
      if (to.known[i]) continue;
      const u = Math.max(0, Math.min(from.width - 1, (x - .5) / 2)), v = Math.max(0, Math.min(from.height - 1, (y - .5) / 2));
      const x0 = Math.floor(u), y0 = Math.floor(v), x1 = Math.min(from.width - 1, x0 + 1), y1 = Math.min(from.height - 1, y0 + 1), s = u - x0, t = v - y0;
      for (let k = 0; k < 3; k++) {
        const at = (x, y) => from.color[(y * from.width + x) * 3 + k];
        to.color[i * 3 + k] = (at(x0, y0) * (1 - s) + at(x1, y0) * s) * (1 - t) + (at(x0, y1) * (1 - s) + at(x1, y1) * s) * t;
      }
    }
  }
  for (let i = 0; i < keep.length; i++) if (!keep[i]) {
    for (let k = 0; k < 3; k++) pixels[i * 4 + k] = first.color[i * 3 + k];
    pixels[i * 4 + 3] = 255;
  }
}

// Lays the lids of headlamps that were up in the photo from above back into the bonnet: what the photo has on a lid is stretched to
// where that lies when it is folded away. All around it, where the photo looks at the lens or down into the hole, or may do so
// as it was laid by hand, nothing is kept, and the colors beside it go on. A lid that leaned away from the light gets the
// shine of the bonnet around it, unless the two are so far apart that it must have a color of its own.
// How much around the lamps is let go of, in pixels of the picture, which is as wide whatever size the photo had: enough for one that
// is off by half a hundredth, and mostly for twice that. More would break the patterns of the bonnet, and reach past the car.
const carCaptureSlip = 20;
function foldCarCaptureLids(model, { width, height, pixels, keep }, reachUp) {
  const place = carCapturePlace('top', reachUp), lamps = [0, 1].map(raised => readRaisedLamps(model, raised).map(face => ({ ...face, right: face.corners[0][2] > 0, corners: face.corners.map(place) })));
  const photo = pixels.slice(), known = keep.slice(), high = new Float32Array(width * height).fill(-Infinity);
  const over = (corners, paint) => {
    const [a, b, c] = corners, area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]), [xs, ys] = [0, 1].map(k => corners.map(corner => corner[k]));
    if (Math.abs(area) < 1e-6) return;
    for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= Math.min(height - 1, Math.max(...ys)); y++) for (let x = Math.max(0, Math.floor(Math.min(...xs))); x <= Math.min(width - 1, Math.max(...xs)); x++) {
      const px = x + .5 - a[0], py = y + .5 - a[1], s = (px * (c[1] - a[1]) - (c[0] - a[0]) * py) / area, t = ((b[0] - a[0]) * py - px * (b[1] - a[1])) / area;
      if (s >= -.001 && t >= -.001 && s + t <= 1.001) paint(x, y, s, t);
    }
  };
  // A mask of the pixels within a reach of some faces.
  const around = (faces, reach) => {
    let mask = new Uint8Array(width * height);
    for (const { corners } of faces) over(corners, (x, y) => { mask[y * width + x] = 1; });
    for (const [count, step, lines, across] of [[width, 1, height, width], [height, width, width, 1]]) {
      const next = new Uint8Array(width * height);
      for (let line = 0; line < lines; line++) for (let i = 0, last = -Infinity; i < count + reach; i++) {
        if (i < count && mask[line * across + i * step]) last = i;
        if (i >= reach && i - last <= 2 * reach) next[line * across + (i - reach) * step] = 1;
      }
      mask = next;
    }
    return mask;
  };
  const far = (i, color, by) => [0, 1, 2].some(k => Math.abs(photo[i * 4 + k] - color[k]) > by);
  const colorAt = i => photo.subarray(i * 4, i * 4 + 3);
  // Close to the lamps nothing is kept. Farther off only what goes on there from beyond: the bonnet, or the wing beside it where
  // that has another color, but not a lens that the photo has there.
  const near = around(lamps.flat(), carCaptureSlip), close = around(lamps.flat(), 6), edge = [];
  const beside = i => [i % width ? i - 1 : -1, i % width < width - 1 ? i + 1 : -1, i - width, i + width].filter(to => to >= 0 && to < near.length);
  // Which pixel of those beyond each of the others goes on from.
  const origin = new Int32Array(width * height).fill(-1);
  const spread = (queue, goesOn) => {
    for (let at = 0; at < queue.length; at++) for (const to of beside(queue[at])) {
      if (!near[to] || origin[to] >= 0 || !goesOn(to, origin[queue[at]])) continue;
      origin[to] = origin[queue[at]];
      queue.push(to);
    }
    return queue;
  };
  near.forEach((is, i) => { if (is) keep[i] = 0; });
  around(lamps.flat(), carCaptureSlip + 1).forEach((is, i) => { if (is && !near[i] && keep[i] && beside(i).some(to => near[to])) { origin[i] = i; edge.push(i); } });
  const going = spread(edge, (to, from) => known[to] && !close[to] && !far(to, colorAt(from), 30));
  for (const i of going) keep[i] = 1;
  spread([...going], () => true);
  // The bonnet is what lies behind the lids and between them. Beside them there may be a wing, and before them a bumper.
  const middle = place([0, 0, 0])[1], rings = [[], []], bonnets = [true, false].map(right => {
    const faces = lamps[0].filter(face => face.right === right), points = faces.flatMap(({ corners }) => corners), front = Math.max(...points.map(([x]) => x)), out = Math.max(...points.map(([, y]) => Math.abs(y - middle)));
    const beyond = rings[right ? 0 : 1];
    around(faces, carCaptureSlip + 12).forEach((is, i) => { if (is && !near[i] && keep[i] && i % width < front - 6 && Math.abs(Math.floor(i / width) - middle) < out - 6) beyond.push(i); });
    return beyond.length ? [0, 1, 2].map(k => middleOf(beyond.map(i => photo[i * 4 + k]))) : null;
  });
  const sideOf = i => (Math.floor(i / width) < middle) === (lamps[0].find(face => face.right).corners[0][1] < middle) ? 0 : 1;
  const lids = [new Map(), new Map()];
  const painted = [replayCarStuff.paint, replayCarStuff.dark, replayCarStuff.gear, replayCarStuff.bare];
  // Of a lid only what lies well inside it is taken: at its edge the photo may have the bonnet beside it already.
  const seen = new Uint8Array(width * height);
  for (const { corners, kind } of lamps[1]) if (painted.includes(kind)) over(corners, (x, y) => { seen[y * width + x] = known[y * width + x]; });
  const inside = shrinkCarCapture(seen, width, height, 8);
  // What is a wall of a lamp when it is up lies under the bonnet when it is folded: only what faces up in both is a lid.
  const source = new Int32Array(width * height).fill(-1);
  const spanOf = ([a, b, c]) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]));
  lamps[0].forEach(({ corners, right }, face) => spanOf(lamps[1][face].corners) > spanOf(corners) / 2 && over(corners, (x, y, s, t) => {
    const i = y * width + x, [up, [fromX, fromY]] = [corners, lamps[1][face].corners].map(([a, b, c]) => a.map((value, k) => value + s * (b[k] - value) + t * (c[k] - value)));
    if (up[2] <= high[i]) return;
    high[i] = up[2];
    const from = Math.floor(fromY) * width + Math.floor(fromX);
    source[i] = from;
    keep[i] = inside[from];
    if (keep[i]) lids[right ? 0 : 1].set(i, from);
    else lids[right ? 0 : 1].delete(i);
    for (let k = 0; k < 3; k++) pixels[i * 4 + k] = photo[from * 4 + k];
  }));
  const plain = lids.map(lid => lid.size ? [0, 1, 2].map(k => middleOf([...lid.values()].map(from => photo[from * 4 + k]))) : null);
  // How far a color is on the way from that of a lid to white, or to black: the same for red, green and blue, as a shine is.
  const shineOf = (color, lid) => middleOf([...color].map((value, k) => value > lid[k] ? (value - lid[k]) / (255 - lid[k]) : (value - lid[k]) / Math.max(1, lid[k])));
  const shone = (value, shine) => value + shine * (shine > 0 ? 255 - value : value);
  const apart = plain.map((lid, side) => lid && bonnets[side] ? Math.abs(middleOf(lid.map((value, k) => bonnets[side][k] - value))) : Infinity), alike = Math.min(...apart) < 80;
  // The bonnet has the color of its lids with more or less shine on it. A white wing beside a black one would be far too much of that.
  const isBonnet = i => {
    const side = sideOf(i), lid = plain[side], bonnet = bonnets[side];
    if (!alike || !lid || !bonnet) return Boolean(bonnet) && !far(i, bonnet, 60);
    const shine = shineOf(colorAt(i), lid), usual = shineOf(bonnet, lid);
    return Math.abs(shine - usual) < Math.max(.35, usual + .1) && !far(i, lid.map(value => shone(value, shine)), 45);
  };
  // Beside stripes and logos there is no bonnet of one color to go on over the lids: some of it has the color of the lid and some another.
  const isOfLid = (i, lid, by, shine = shineOf(colorAt(i), lid)) => Math.abs(shine) < .6 && !far(i, lid.map(value => shone(value, shine)), by);
  const patterned = rings.some((ring, side) => {
    const [both, lid, bonnet, none] = [[true, true], [true, false], [false, true], [false, false]].map(([ofLid, ofBonnet]) =>
      plain[side] ? ring.filter(i => isOfLid(i, plain[side], 60) === ofLid && !far(i, bonnets[side], 60) === ofBonnet).length / ring.length : 0);
    return none > .12 || lid > .12 && bonnet > .12;
  });
  if (patterned) {
    // Around them all stays that has a color of what is beyond: a stripe may begin there, but the photo has a lens there too.
    const colors = new Set();
    around(lamps.flat(), carCaptureSlip + 12).forEach((is, i) => { if (is && !near[i] && known[i]) for (let k = 0; k < 27; k++) colors.add([1, 3, 9].map((step, c) => (photo[i * 4 + c] >> 4) + Math.floor(k / step) % 3 - 1).join()); });
    near.forEach((is, i) => { if (is && known[i] && !close[i] && high[i] === -Infinity && colors.has([0, 1, 2].map(c => photo[i * 4 + c] >> 4).join())) keep[i] = 1; });
    // What is painted on a lid goes on to its edge, and all of the lid has as much shine as the bonnet has where it is of the same color.
    const within = shrinkCarCapture(seen, width, height, 2);
    lids.forEach((lid, side) => {
      if (!plain[side]) return;
      const shine = middleOf(rings[side].filter(i => isOfLid(i, plain[side], 30)).map(i => shineOf(colorAt(i), plain[side]))) ?? 0;
      for (const [i, from] of lid) for (const to of beside(i)) if (!keep[to] && within[source[to]] && !far(source[to], colorAt(from), 30)) {
        keep[to] = 1;
        lid.set(to, source[to]);
      }
      for (const i of lid.keys()) for (let k = 0; k < 3; k++) pixels[i * 4 + k] = shone(pixels[i * 4 + k], shine);
    });
    return;
  }
  // The bonnet as it would go on where the lids are, and close around them: its shine runs on over them.
  const columns = lamps.flat().flatMap(({ corners }) => corners.map(([x]) => x)), left = Math.max(0, Math.floor(Math.min(...columns)) - carCaptureSlip * 3), wide = Math.min(width, Math.ceil(Math.max(...columns)) + carCaptureSlip * 3) - left;
  const under = new Uint8ClampedArray(wide * height * 4), shown = new Uint8Array(wide * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < wide; x++) {
    const i = y * width + left + x, to = y * wide + x;
    shown[to] = keep[i] && !lids.some(lid => lid.has(i)) && isBonnet(i) ? 1 : 0;
    for (let k = 0; k < 3; k++) under[to * 4 + k] = photo[i * 4 + k];
  }
  fillCarCapture(under, shown, wide, height);
  const underAt = i => (Math.floor(i / width) * wide + i % width - left) * 4;
  near.forEach((is, i) => {
    // A lid of the same color has the bonnet up to its edge, whatever is beside it.
    if (!is || keep[i] || (high[i] > -Infinity ? !alike : origin[i] < 0 || !isBonnet(origin[i]))) return;
    keep[i] = 1;
    for (let k = 0; k < 3; k++) pixels[i * 4 + k] = under[underAt(i) + k];
  });
  // A lid of a color of its own has that up to its edge, where the photo may have the bonnet if it was laid too far off.
  if (!alike) {
    const deep = shrinkCarCapture(seen, width, height, 16);
    lids.forEach((lid, side) => {
      for (const [i, from] of lid) if (!deep[from] && far(from, plain[side], 45)) {
        keep[i] = 0;
        lid.delete(i);
      }
      for (const [i] of lid) for (const to of beside(i)) if (high[to] > -Infinity && !keep[to]) {
        keep[to] = 1;
        lid.set(to, i);
        for (let k = 0; k < 3; k++) pixels[to * 4 + k] = pixels[i * 4 + k];
      }
    });
  }
  if (alike) lids.forEach((lid, side) => {
    for (const i of lid.keys()) {
      const to = underAt(i);
      // Patterns on the lid are not tinted by it.
      const shine = shineOf(under.subarray(to, to + 3), plain[side]);
      for (let k = 0; k < 3; k++) pixels[i * 4 + k] = shone(pixels[i * 4 + k], shine);
    }
  });
}

const middleOf = values => values.length ? values.sort((a, b) => a - b)[values.length >> 1] : null;

// The color most of the kept pixels have, or null for none.
function mainCarCaptureColor(pictures) {
  const bins = new Map();
  for (const { pixels, keep } of pictures) for (let i = 0; i < keep.length; i += 3) {
    if (!keep[i]) continue;
    const color = [pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]], key = color.map(value => value >> 5).join();
    const bin = bins.get(key) ?? bins.set(key, [0, 0, 0, 0]).get(key);
    bin[3]++;
    for (let k = 0; k < 3; k++) bin[k] += color[k];
  }
  const most = [...bins.values()].sort((a, b) => b[3] - a[3])[0];
  return most ? most.slice(0, 3).map(sum => Math.round(sum / most[3])) : null;
}

// How much brighter each photo has to be, as a logarithm, for neighbours to agree where they meet: a room lights the roof of
// a car and its flanks differently, and the 3D car is lit again by its own.
function matchCarCaptures(faces, pictures, reachUp) {
  const seams = new Map(), logs = Array.from({ length: 256 }, (_, value) => Math.log(Math.max(4, value)));
  const spot = Object.fromEntries(Object.keys(pictures).map(name => [name, carCapturePlace(name, reachUp)]));
  // Near the edge of a drawing two photos may be on either side of it, so a place counts only where its color goes on.
  const colorAt = (name, at) => {
    const { width, height, pixels, keep } = pictures[name], [x, y] = spot[name](at).map(Math.floor), index = y * width + x;
    if (x < 5 || y < 5 || x >= width - 5 || y >= height - 5 || !keep[index]) return null;
    const color = [0, 1, 2].map(k => pixels[index * 4 + k]);
    return [-5, 5, -5 * width, 5 * width].every(step => keep[index + step] && color.every((value, k) => Math.abs(value - pixels[(index + step) * 4 + k]) <= 26)) ? color : null;
  };
  // Only the same paint tells of the light on it.
  const compare = (one, two, first, second) => {
    if (!first || !second) return;
    const [a, b] = [first, second].map(color => color.map(value => value / (color[0] + color[1] + color[2] + 1)));
    if (Math.hypot(...a.map((value, k) => value - b[k])) > .10) return;
    const key = `${one} ${two}`;
    (seams.get(key) ?? seams.set(key, []).get(key)).push(first.reduce((sum, value, k) => sum + (logs[second[k]] - logs[value]) / 3, 0));
  };
  for (const { corners: [a, b, c], kind } of faces) {
    if (kind !== replayCarStuff.paint && kind !== replayCarStuff.dark) continue;
    const p = b.map((value, k) => value - a[k]), q = c.map((value, k) => value - a[k]);
    const normal = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], size = Math.hypot(...normal);
    if (!(size > 0)) continue;
    const facing = normal.map(value => Math.abs(value) / size), steps = Math.max(1, Math.min(12, Math.round(Math.sqrt(size) / .02)));
    // Places all over the face: a door is one face, and a lamp's surround is many.
    for (let i = 0; i < steps; i++) for (let k = 0; k < steps - i; k++) {
      const s = (i + 1 / 3) / steps, t = (k + 1 / 3) / steps, at = a.map((value, axis) => value + s * p[axis] + t * q[axis]);
      // Which way the winding goes is not told, so a face looks away from the middle of the car.
      const seen = [facing[0] > .3 && (at[0] > 0 ? 'nose' : 'tail'), facing[1] > .3 && at[1] > .08 && 'top', facing[2] > .3 && (at[2] > 0 ? 'side' : 'other')]
        .filter(name => name && pictures[name]);
      const colors = seen.map(name => colorAt(name, at));
      for (let one = 0; one < seen.length; one++) for (let two = one + 1; two < seen.length; two++) compare(seen[one], seen[two], colors[one], colors[two]);
      // The flanks do not meet, but most cars have the same paint on both.
      if (facing[2] > .6 && at[2] > 0 && pictures.side && pictures.other) compare('side', 'other', colorAt('side', at), colorAt('other', [at[0], at[1], -at[2]]));
    }
  }
  const gains = Object.fromEntries(Object.keys(pictures).map(name => [name, 0]));
  const pairs = [...seams].filter(([, steps]) => steps.length >= 12).map(([key, steps]) => [...key.split(' '), middleOf(steps), Math.min(4, steps.length / 20)]);
  for (let round = 0; round < 40; round++) for (const name in gains) {
    let sum = 0, weight = .15;
    for (const [one, two, step, trust] of pairs) {
      if (one === name) sum += trust * (gains[two] + step);
      else if (two === name) sum += trust * (gains[one] - step);
      else continue;
      weight += trust;
    }
    gains[name] = Math.max(-.8, Math.min(.8, sum / weight));
  }
  // The photo in the best light stays as it is, and the others are brought up to it.
  const least = Math.min(...Object.values(gains));
  for (const name in gains) gains[name] -= least;
  return gains;
}

// What the wheels are multiplied by to have the color of the ones in the photos, or null where none is seen.
function readCarCaptureRims(model, shots) {
  const seen = [[], [], []];
  for (const name of ['side', 'other']) {
    const shot = shots[name];
    if (!shot) continue;
    const place = carCapturePlace(name, liveryReachOf(model).up), { width } = carCaptureViews[name], pixels = shot.pixels;
    for (const along of [model.axles.front, model.axles.rear]) for (let step = 0; step < 48; step++) for (const share of [.22, .34, .46]) {
      const turn = step * Math.PI / 24, reach = model.wheelRadius * share;
      const [x, y] = place([along + Math.cos(turn) * reach, model.wheelRadius + Math.sin(turn) * reach, 0]).map(Math.floor);
      if (insideCarCapture(shot.corners, x, y)) for (let k = 0; k < 3; k++) seen[k].push(pixels[(y * width + x) * 4 + k]);
    }
  }
  if (seen[0].length < 40) return null;
  // The spokes, rather than the dark between them.
  return seen.map(values => Math.max(.12, Math.min(1.7, Math.pow(values.sort((a, b) => a - b)[Math.floor(values.length * .7)] / 255, 2.2) / .42)));
}

// The picture of somebody's own car for the shape that wears it, laid out as `replayRacingSheet` is.
// `design.views` has a square picture for each side that was taken. Null where nothing can be drawn.
function paintOwnBody(design, model) {
  // A car that was just put together was drawn to see what color it is.
  if (design.drawn?.model === model) {
    const { picture } = design.drawn;
    design.drawn = null;
    return picture;
  }
  const canvas = globalThis.document?.createElement?.('canvas'), c = canvas?.getContext?.('2d');
  if (!c?.getImageData) return null;
  const faces = readOwnMesh(model, standsOwnUp(design, model)), wing = findReplayWing(faces, model), stuff = replayCarStuff, { up: reachUp } = liveryReachOf(model);
  const parts = new Set(wing.filter(({ kind }) => kind === stuff.gear || kind === stuff.bare));
  const painted = new Set([stuff.paint, stuff.dark, stuff.gear, stuff.bare]);
  const shots = {}, pictures = {}, surfaces = {};
  for (const name of carCaptureNames) {
    if (!design.views[name]) continue;
    const taken = fitCarCapture(name, design.views[name], reachUp);
    const { width, height } = carCaptureViews[name];
    const surface = surfaces[name] = readCarCaptureSide(faces, name, parts, reachUp);
    const { data: pixels } = taken.image.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, width, height);
    // A picture made for this drawing alone gives its memory back.
    if (taken !== design.views[name]) taken.image.width = taken.image.height = 0;
    const keep = new Uint8Array(width * height), blade = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (!painted.has(surface.kinds[i]) || !insideCarCapture(taken.corners, x + .5, y + .5)) continue;
      (surface.wing[i] ? blade : keep)[i] = 1;
    }
    shots[name] = { pixels: pixels.slice(), corners: taken.corners };
    pictures[name] = { width, height, pixels, keep: shrinkCarCapture(keep, width, height, 5), blade: shrinkCarCapture(blade, width, height, 2) };
  }
  if (!Object.keys(pictures).length) return null;
  const color = mainCarCaptureColor(Object.values(pictures)) ?? [128, 128, 128];
  const gains = matchCarCaptures(faces, pictures, reachUp), light = design.light ?? 1;
  const lit = (name, value) => value * Math.exp(gains[name]) * light;
  // The wing has one color but for its upper face: whatever is behind its plates in a photo is not on them.
  const fromTop = pictures.top, wingColor = [0, 1, 2].map(k => {
    const values = [];
    if (fromTop) for (let i = 0; i < fromTop.blade.length; i += 2) if (fromTop.blade[i]) values.push(fromTop.pixels[i * 4 + k]);
    return values.length > 30 ? lit('top', middleOf(values)) : color[k] * light;
  });
  // Skirts and lips take one color as well.
  const skirt = [0, 1, 2].map(k => {
    const values = [];
    for (const name of ['side', 'other']) {
      const picture = pictures[name];
      if (!picture) continue;
      const { width, height } = picture, from = Math.floor((1 - .07 / reachUp) * height);
      for (let i = from * width; i < width * height; i++) if (surfaces[name].kinds[i] === stuff.gear && !surfaces[name].wing[i] && insideCarCapture(shots[name].corners, i % width, i / width)) values.push(lit(name, shots[name].pixels[i * 4 + k]));
    }
    return values.length > 60 ? middleOf(values) : null;
  });

  const sheet = replayRacingSheet;
  Object.assign(canvas, { width: sheet.width, height: sheet.height });
  const ink = rgb => `rgb(${rgb.map(value => Math.max(0, Math.min(255, Math.round(value)))).join(',')})`;
  c.fillStyle = ink(color.map(value => value * light));
  c.fillRect(0, 0, sheet.width, sheet.over[0]);
  c.fillRect(0, sheet.ends[0], sheet.width, sheet.ends[1]);
  const place = Object.assign(document.createElement('canvas'), { width: 1024, height: 512 }), pen = place.getContext('2d');
  // One picture onto the sheet, in the light of its neighbours, mirrored where the sheet runs the other way.
  function lay(name, keep, x, y, wide, tall, mirrored = false, box = null) {
    const { width, height, pixels } = pictures[name], data = new ImageData(width, height);
    data.data.set(pixels);
    fillCarCapture(data.data, keep, width, height, color);
    const share = Uint8ClampedArray.from({ length: 256 }, (_, value) => lit(name, value));
    for (let i = 0; i < data.data.length; i += 4) for (let k = 0; k < 3; k++) data.data[i + k] = share[data.data[i + k]];
    pen.clearRect(0, 0, place.width, place.height);
    pen.putImageData(data, 0, 0);
    c.save();
    if (box) {
      c.beginPath();
      c.rect(...box);
      c.clip();
    }
    c.translate(mirrored ? x + wide : x, y);
    c.scale(mirrored ? -1 : 1, 1);
    c.drawImage(place, 0, 0, width, height, 0, 0, wide, tall);
    c.restore();
  }
  // The bonnet is drawn as it is with its lamps folded away. Where they come up out of it, the walls they stand on are in the other photos.
  if (pictures.top && standsOwnUp(design, model)) foldCarCaptureLids(model, pictures.top, reachUp);
  if (pictures.top) lay('top', pictures.top.keep, 0, sheet.top[0], sheet.width, sheet.top[1]);
  // A side that was not taken is the other one, seen in a mirror.
  for (const [part, own, spare] of [['side', 'side', 'other'], ['other', 'other', 'side']]) {
    const name = pictures[own] ? own : pictures[spare] ? spare : null;
    if (name) lay(name, pictures[name].keep, 0, sheet[part][0], sheet.width, sheet[part][1], name === 'other');
    if (skirt.every(value => value !== null)) {
      c.fillStyle = ink(skirt);
      c.fillRect(0, sheet[part][0] + sheet[part][1] * .945, sheet.width, sheet[part][1] * .055);
    }
    c.fillStyle = ink(wingColor);
    const corner = [(-.52 / liveryReach.along + .5) * sheet.width, sheet[part][0], .04 / liveryReach.along * sheet.width, .02 / reachUp * sheet[part][1]];
    if (parts.size) c.fillRect(...corner);
  }
  if (pictures.nose) lay('nose', pictures.nose.keep, 0, sheet.ends[0], 512, sheet.ends[1]);
  if (pictures.tail) lay('tail', pictures.tail.keep, 512, sheet.ends[0], 512, sheet.ends[1]);
  if (parts.size) {
    const ends = [...parts].flatMap(({ corners }) => corners.map(([x]) => x)), at = x => (x / liveryReach.along + .5) * sheet.width;
    const box = [at(Math.min(...ends)) - 12, sheet.over[0], at(Math.max(...ends)) - at(Math.min(...ends)) + 24, sheet.over[1]];
    c.fillStyle = ink(wingColor);
    c.fillRect(...box);
    if (pictures.top && pictures.top.blade.some(Boolean)) lay('top', pictures.top.blade, 0, sheet.over[0], sheet.width, sheet.over[1], false, box);
  }
  canvas.plates = parts.size ? [-.5, reachUp - .01, 1] : null;
  canvas.rim = readCarCaptureRims(model, shots);
  canvas.color = color;
  return canvas;
}

// The card of a kept car as it was read from the storage, which other pages can write to as well. What is not as it is
// written here is left out, so that the car is still shown and can be taken down.
function soundOwnCard(card) {
  const broken = ['name', 'carType', 'carKit', 'carWing', 'lamps', 'photo'].filter(name => card[name] != null && typeof card[name] !== 'string');
  if (card.color != null && !(Array.isArray(card.color) && card.color.length === 3 && card.color.every(Number.isFinite))) broken.push('color');
  return broken.length ? { ...card, ...Object.fromEntries(broken.map(name => [name, undefined])) } : card;
}
// Whether a kept photo tells where on the car it lies.
function carCaptureHolds(taken) {
  return taken?.bytes?.byteLength > 0 && (taken.up == null || (Number.isFinite(taken.up) && taken.up > 0)) &&
    Array.isArray(taken.corners) && taken.corners.length <= 64 &&
    taken.corners.every(corner => Array.isArray(corner) && Number.isFinite(corner[0]) && Number.isFinite(corner[1]));
}

// The cars somebody made of their own, kept on this device: a small card of each to choose it by, and its pictures
// beside it, which are read when the car is first worn.
function createOwnBodies(platform) {
  let storage;
  try {
    storage = platform.indexedDB;
  } catch {
    // An origin without storage keeps nothing. A car can be made there, for as long as the page is open.
  }
  let database, cards = [], loaded = false, marks = 0;
  // The cars that are being set up another way: each as it was last kept, and how many changes are still on their way.
  const changing = new Map();
  const worn = new Map(), waiting = new Map(), listeners = new Set();
  const changed = () => listeners.forEach(listener => listener());
  function open() {
    database ??= new Promise((resolve, reject) => {
      const request = storage.open('drift-echo-bodies', 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('bodies', { keyPath: 'id' });
        request.result.createObjectStore('pictures', { keyPath: 'id' });
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); database = undefined; };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Saved cars are unavailable'));
    }).catch(error => { database = undefined; throw error; });
    return database;
  }
  async function run(mode, work) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(['bodies', 'pictures'], mode);
      const result = work(transaction.objectStore('bodies'), transaction.objectStore('pictures'));
      transaction.oncomplete = () => resolve(result?.result);
      transaction.onabort = transaction.onerror = () => reject(transaction.error);
    });
  }
  // The pictures of a few cars are held at a time: each takes some megabytes.
  function hold(id, design) {
    worn.delete(id);
    worn.set(id, { ...design, mark: `${id}#${++marks}` });
    for (const old of worn.keys()) {
      if (worn.size <= 3) break;
      worn.delete(old);
    }
  }
  async function picture({ bytes, type, corners, up = liveryReach.up }, name) {
    const { width, height } = carCaptureViews[name], url = URL.createObjectURL(new Blob([bytes], { type }));
    try {
      const photo = new Image();
      photo.src = url;
      await photo.decode();
      const image = Object.assign(document.createElement('canvas'), { width, height });
      image.getContext('2d').drawImage(photo, 0, 0, width, height);
      return { image, corners, up };
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  // The pictures of a kept car. They are handed over, and not held on to: a car that is driven keeps its own.
  async function read(id) {
    if (worn.has(id)) return worn.get(id);
    // The card may be asked for before the cards are read.
    const card = api.card(id) ?? (storage && await run('readonly', bodies => bodies.get(id)));
    const kept = storage && await run('readonly', (_bodies, pictures) => pictures.get(id));
    if (!kept || kept.version !== ownBodyVersion) return null;
    const views = {};
    // A side whose photo is broken is one that was not taken.
    for (const name of carCaptureNames) if (carCaptureHolds(kept.views?.[name])) views[name] = await picture(kept.views[name], name);
    return { views, light: kept.light == null || Number.isFinite(kept.light) ? kept.light : 1, up: upOf(card) };
  }
  // The type whose lamps are up in the photos of a car, or null where they are not.
  const upOf = card => card && ownLampsOf(card) === 'up' ? card.carType : null;
  const api = {
    get cards() { return cards; },
    read,
    // Whether the kept cars are known yet: until then one that is asked for may still turn up.
    get loaded() { return loaded; },
    card: id => cards.find(card => card.id === id) ?? null,
    watch(listener) { listeners.add(listener); },
    async load() {
      if (storage) {
        try {
          const all = await run('readonly', bodies => bodies.getAll());
          const time = ({ saved }) => Number.isFinite(saved) ? saved : 0;
          cards = all.filter(card => card.version === ownBodyVersion).map(soundOwnCard).sort((a, b) => time(b) - time(a));
        } catch (error) {
          console.warn('Could not read the kept cars:', error);
        }
      }
      loaded = true;
      changed();
    },
    // Whether a paint is a car that was photographed with its headlamps up, and is worn by its own type: it has them up when it is
    // chosen. It is told of by its pictures too, as { views, light, up }.
    standsUp: (id, model) => standsOwnUp(id?.views ? id : isOwnBody(id) ? worn.get(id) ?? { up: upOf(api.card(id)) } : null, model),
    // The pictures of a car as they are now, or null while they are not read yet.
    worn: id => worn.get(id) ?? null,
    // Reads the pictures of a kept car, and tells whether it can be worn.
    async ready(id) {
      if (!isOwnBody(id)) return false;
      if (worn.has(id)) {
        hold(id, worn.get(id));
        return true;
      }
      if (!storage) return false;
      if (!waiting.has(id)) waiting.set(id, (async () => {
        const design = await read(id);
        if (!design) return false;
        hold(id, design);
        return true;
      })().catch(error => {
        console.warn('Could not read the pictures of a car:', error);
        return false;
      }).finally(() => waiting.delete(id)));
      return waiting.get(id);
    },
    // A car that is still being made, worn before it is kept.
    tryOn(design) { hold('own-draft', design); },
    dropDraft() { worn.delete('own-draft'); },
    // Keeps a car and gives its id. An older car it was made from is replaced.
    async save({ views, light = 1, ...card }, older = null) {
      const id = `${ownBodyPrefix}${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      const kept = {};
      for (const name of carCaptureNames) if (views[name]) {
        const image = await new Promise((resolve, reject) => views[name].image.toBlob(blob => blob ? resolve(blob) : reject(new Error('The photo could not be packed')), 'image/jpeg', .9));
        kept[name] = { bytes: await image.arrayBuffer(), type: image.type, corners: views[name].corners, up: views[name].up };
      }
      const record = { ...card, id, version: ownBodyVersion, saved: Date.now() };
      if (storage) await run('readwrite', (bodies, pictures) => {
        bodies.put(record);
        pictures.put({ id, version: ownBodyVersion, light, views: kept });
        if (older) {
          bodies.delete(older);
          pictures.delete(older);
        }
      });
      cards = [record, ...cards.filter(card => card.id !== older)];
      worn.delete(older);
      hold(id, { views, light, up: upOf(record) });
      changed();
      return id;
    },
    // Sets a kept car up another way: its photos fit any setting of its type, as they are kept by where they are on a car.
    // It stays the same car, at its place among the others. It is changed at once, and is again as it was last kept where the
    // change could not be: a later change that is still on its way is left to itself. What another page did to it meanwhile
    // stands: the setting alone goes over what is kept, and a car that was taken away there is gone here as well.
    async change(id, setting) {
      const card = api.card(id);
      if (!card) return null;
      const withSetting = card => ({ ...card, ...setting, id, saved: card.saved }), record = withSetting(card);
      let stored = record;
      cards = cards.map(kept => kept === card ? record : kept);
      const asked = changing.get(id) ?? { kept: card, waiting: 0 };
      changing.set(id, asked);
      asked.waiting++;
      try {
        if (storage) await run('readwrite', bodies => {
          const reading = bodies.get(id);
          reading.onsuccess = () => {
            stored = reading.result ? withSetting(reading.result) : null;
            if (stored) bodies.put(stored);
          };
        });
        if (stored) {
          stored = soundOwnCard(stored);
          asked.kept = stored;
          cards = cards.map(now => now === record ? stored : now);
        } else {
          cards = cards.filter(now => now.id !== id);
          worn.delete(id);
        }
      } catch (error) {
        if (api.card(id) === record) {
          cards = cards.map(now => now === record ? asked.kept : now);
          changed();
        }
        throw error;
      } finally {
        if (!--asked.waiting) changing.delete(id);
      }
      changed();
      return stored;
    },
    async remove(id) {
      if (storage) await run('readwrite', (bodies, pictures) => {
        bodies.delete(id);
        pictures.delete(id);
      });
      cards = cards.filter(card => card.id !== id);
      worn.delete(id);
      changed();
    },
  };
  return api;
}

const ownBodies = createOwnBodies(globalThis);
