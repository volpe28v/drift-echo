// The racing liveries a car can wear: a drawing over the whole body, with the logos of enjoy smile Co. on it as the cars of
// a drift series carry theirs. They are shown by leave of their owner, for a page that earns nothing.
// Lengths are those of the car: [along, up] on a side, [along, across] on the top, and [across, up] on the nose and the tail.

// The picture of a livery: from its top the body from above, its two sides, what lies over the body (the band on the
// windscreen and the wing), and the nose beside the tail. Its sides are powers of two, so that it can be drawn small.
const replayRacingSheet = { width: 1024, height: 2048, top: [0, 512], side: [512, 256], other: [768, 256], over: [1024, 512], ends: [1536, 256] };
const replayRacingInks = { hot: '#d3121c', red: '#8c0a14', deep: '#4a040a', bright: '#a80d18', low: '#5c050c', gold: '#e0a63a', black: '#0b0b0d', white: '#f4f2ee' };
// Which way a logo is turned on the top to be read from ahead of the car. The wing is read from behind.
const replayRacingAhead = -Math.PI / 2;

function createRacingPen(c) {
  const pen = {
    c, flip: 1, up: 1,
    poly(fill, ...points) {
      c.fillStyle = fill;
      c.beginPath();
      points.forEach((point, i) => c[i ? 'lineTo' : 'moveTo'](...point));
      c.closePath();
      c.fill();
    },
    // The same on both halves of the top.
    twin(fill, ...points) {
      pen.poly(fill, ...points);
      pen.poly(fill, ...points.map(([x, z]) => [x, -z]));
    },
    curve(fill, way) {
      c.fillStyle = fill;
      c.beginPath();
      way(c);
      c.closePath();
      c.fill();
    },
    all(fill) { pen.poly(fill, [-.6, -.4], [.6, -.4], [.6, .4], [-.6, .4]); },
    fade(from, to, ...stops) {
      const fade = c.createLinearGradient(...from, ...to);
      for (const stop of stops) fade.addColorStop(...stop);
      return fade;
    },
    // Whatever side the pen is on, what `draw` paints at a place reads the right way round.
    upright(x, y, turn, draw) {
      c.save();
      c.translate(x, y);
      c.scale(pen.flip, pen.up);
      c.rotate(turn);
      draw();
      c.restore();
    },
  };
  return pen;
}

// The designs. `logos` are their inks. The nose and the tail go on in the colors that the sides end in, but for what is drawn there.
const replayRacingDesigns = {
  // Black and gold blades that sweep back from the front wheel, with the tail in black.
  mrdBlade: {
    rim: [1.55, 1.02, .34],
    // How low the logos on the doors may reach before they meet the lines under them.
    above: { door: .072, row: .066 },
    logos: { door: 'white', row: 'white', top: 'white', ball: 'ballWhite', nose: 'black', tail: 'white', band: 'gold', blade: 'black', wing: 'gold' },
    side(p, { hot, red, deep, black, gold, white }) {
      p.all(p.fade([.5, 0], [-.5, 0], [0, hot], [.45, red], [1, deep]));
      p.poly(black, [.60, .040], [.17, .054], [-.12, .058], [-.24, .112], [-.60, .200], [-.60, -.1], [.60, -.1]);
      p.poly(gold, [.18, .054], [-.12, .058], [-.24, .112], [-.60, .200], [-.60, .226], [-.225, .132], [-.105, .068]);
      p.poly(white, [-.125, .076], [-.222, .140], [-.60, .234], [-.60, .246], [-.215, .153]);
      p.poly(black, [-.130, .090], [-.205, .160], [-.60, .254], [-.60, .30], [-.190, .190]);
      p.poly(gold, [-.135, .108], [-.180, .180], [-.60, .30], [-.60, .32], [-.172, .196]);
      p.poly(black, [.60, .118], [.40, .140], [.215, .182], [.40, .172], [.60, .160]);
      p.poly(gold, [.60, .106], [.40, .131], [.205, .180], [.40, .140], [.60, .118]);
    },
    top(p, { hot, red, deep, black, gold }) {
      p.all(p.fade([.5, 0], [-.5, 0], [0, hot], [.45, red], [1, deep]));
      p.twin(black, [.60, .052], [.46, .058], [.18, .125], [.13, .150], [-.12, .105], [-.60, .080], [-.60, .110], [-.12, .130], [.14, .182], [.20, .160], [.47, .085], [.60, .080]);
      p.twin(gold, [.60, .046], [.46, .052], [.18, .116], [.12, .138], [-.12, .097], [-.60, .072], [-.60, .080], [-.12, .105], [.13, .150], [.18, .125], [.46, .058], [.60, .052]);
    },
    // The band on the nose lies wherever the logo found its place.
    nose(p, { gold }, logo) {
      const [y, high] = logo ? [logo.y, logo.tall * .5 + .003] : [.127, .0115];
      p.poly(gold, [-.3, y - high], [.3, y - high], [.3, y + high], [-.3, y + high]);
    },
    tail(p, { black, gold, white }) {
      p.poly(black, [-.3, 0], [.3, 0], [.3, .205], [-.3, .205]);
      p.poly(gold, [-.3, .196], [.3, .196], [.3, .206], [-.3, .206]);
      p.poly(white, [-.3, .209], [.3, .209], [.3, .213], [-.3, .213]);
    },
  },
  // A broad white wave edged in gold along the flanks, and a white band down the middle.
  mrdStripe: {
    rim: [1.55, 1.02, .34],
    above: { door: .090, row: 0 },
    logos: { door: 'white', row: 'red', plate: 'white', top: 'red', ball: 'ball', nose: 'red', tail: 'red', band: 'white', blade: 'red', wing: 'white' },
    side(p, { bright, low, black, gold, white }) {
      p.all(p.fade([0, .24], [0, .03], [0, bright], [1, low]));
      const wave = (over, under) => c => {
        c.moveTo(.60, .128 + over);
        c.bezierCurveTo(.30, .150 + over, .22, .060 + over, .02, .068 + over);
        c.bezierCurveTo(-.18, .076 + over, -.24, .180 + over, -.60, .226 + over);
        c.lineTo(-.60, .140 - under);
        c.bezierCurveTo(-.30, .120 - under, -.20, .046 - under, .02, .042 - under);
        c.bezierCurveTo(.24, .040 - under, .32, .100 - under, .60, .078 - under);
      };
      p.curve(black, wave(.012, .010));
      p.curve(gold, wave(.008, .006));
      p.curve(white, wave(0, 0));
    },
    // A logo that found its place above the wave takes the white up with it.
    nose(p, { gold, white }, logo) {
      const high = logo ? logo.y + logo.tall * .5 + .004 : 0;
      if (high < .140) return;
      p.poly(gold, [-.3, .100], [.3, .100], [.3, high + .004], [-.3, high + .004]);
      p.poly(white, [-.3, .100], [.3, .100], [.3, high], [-.3, high]);
    },
    top(p, { bright, black, gold, white }) {
      p.all(bright);
      p.twin(gold, [.60, .066], [-.60, .066], [-.60, .072], [.60, .072]);
      p.twin(black, [.60, .072], [-.60, .072], [-.60, .078], [.60, .078]);
      p.poly(white, [.60, -.066], [-.60, -.066], [-.60, .066], [.60, .066]);
    },
  },
};

// Where a logo can be stuck without being cut or covered: the body seen flat from one side, in cells. A cell is free where
// what is seen first is the stuff that is asked for, facing the eye, with no step beside it.
// `from` is 'side', 'top', 'nose' or 'tail', and `drawn` tells how much of the paint a line of the panels takes at a place.
// Where there is little room, smaller cells lose less of it.
const replayRacingCell = .004;
// How much of the picture from one side is seen on a face that is turned this way, as the shader of the car mixes them.
function replayRacingShare(from, [x, y, z]) {
  const smooth = (low, high, value) => { const t = Math.max(0, Math.min(1, (value - low) / (high - low))); return t * t * (3 - 2 * t); };
  const over = smooth(.38, .86, y), end = smooth(.60, .72, Math.abs(x));
  return from === 'top' ? over : (1 - over) * (from === 'side' ? 1 - end : end);
}
// The faces of a body as they are drawn: rounded, and each corner with the way it looks. The light and the pictures go by that,
// which is far from how the flat faces lie where the body turns.
function readRacingRound(model) {
  const bytes = text => Uint8Array.from(atob(text), letter => letter.charCodeAt(0));
  const { vertices, order } = roundReplayBody(bytes(model.body.vertices), new Uint16Array(bytes(model.body.indices).buffer), model.shaped);
  const view = new DataView(vertices.buffer, vertices.byteOffset), corners = Array.from(order, index => ({
    at: [0, 2, 4].map(k => view.getInt16(index * 10 + k, true) / model.positionScale), look: [6, 7, 8].map(k => view.getInt8(index * 10 + k)) }));
  return Array.from({ length: corners.length / 3 }, (_, i) => corners.slice(i * 3, i * 3 + 3));
}
// `round` is the body as readRacingRound gives it, and `reachUp` how high the pictures of the car go.
function createRacingSpace(faces, from, stuff, facing, drawn = () => 0, cell = replayRacingCell, round = [], reachUp = liveryReach.up) {
  const [u, v, deep, sign] = { side: [0, 1, 2, 1], top: [0, 2, 1, 1], nose: [2, 1, 0, 1], tail: [2, 1, 0, -1] }[from];
  const left = u === 0 ? -.52 : -.28, low = v === 1 ? 0 : -.28;
  const wide = Math.round(-2 * left / cell), high = Math.round((v === 1 ? Math.max(.36, reachUp) : .56) / cell);
  const depth = new Float32Array(wide * high).fill(-Infinity), fits = new Uint8Array(wide * high), share = new Float32Array(wide * high);
  // The next thing down that would show the same piece of the picture.
  const behind = new Float32Array(wide * high).fill(-Infinity), echoes = new Uint8Array(wide * high);
  // Tells every cell a face lies over, how near it is there, and the shares of its second and its third corner.
  const cover = (a, b, c, visit) => {
    const area = (b[u] - a[u]) * (c[v] - a[v]) - (c[u] - a[u]) * (b[v] - a[v]);
    if (Math.abs(area) < 1e-9) return;
    const span = (axis, start, count) => {
      const values = [a[axis], b[axis], c[axis]].map(value => (value - start) / cell - .5);
      return [Math.max(0, Math.ceil(Math.min(...values))), Math.min(count - 1, Math.floor(Math.max(...values)))];
    };
    const [x0, x1] = span(u, left, wide), [y0, y1] = span(v, low, high);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = left + (x + .5) * cell - a[u], py = low + (y + .5) * cell - a[v];
      const s = (px * (c[v] - a[v]) - (c[u] - a[u]) * py) / area, t = ((b[u] - a[u]) * py - px * (b[v] - a[v])) / area;
      if (s < -.001 || t < -.001 || s + t > 1.001) continue;
      visit(y * wide + x, sign * (a[deep] + s * (b[deep] - a[deep]) + t * (c[deep] - a[deep])), s, t);
    }
  };
  for (const { corners: [a, b, c], kind } of faces) {
    const p = b.map((value, k) => value - a[k]), q = c.map((value, k) => value - a[k]);
    const normal = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    const long = Math.hypot(...normal) * (normal[deep] * sign < 0 ? -1 : 1), good = stuff.includes(kind) && Math.abs(normal[deep] / long) > facing ? 1 : 0;
    const shown = replayRacingShare(from, normal.map(value => value / long)), echo = stuff.includes(kind) && shown > .3;
    cover(a, b, c, (i, near) => {
      if (near > depth[i]) {
        if (echoes[i]) behind[i] = depth[i];
        depth[i] = near; fits[i] = good; share[i] = shown; echoes[i] = echo;
      } else if (echo && near > behind[i]) behind[i] = near;
    });
  }
  // The picture of the sides ends at a height, and nothing is stuck above it.
  const taken = new Uint8Array(wide * high), top = v === 1 ? Math.floor((reachUp - .006 - low) / cell) : high;
  for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) {
    const i = y * wide + x;
    if (!fits[i] || y >= top || drawn(left + (x + .5) * cell, low + (y + .5) * cell) > .3) taken[i] = 1;
    if (x + 1 < wide && Math.abs(depth[i] - depth[i + 1]) > .010) taken[i] = taken[i + 1] = 1;
    if (y + 1 < high && Math.abs(depth[i] - depth[i + wide]) > .010) taken[i] = taken[i + wide] = 1;
  }
  // Where no sticker goes, besides: where a panel ends over another, as a second piece of the sticker would come out from
  // under it when the car turns, and where a trim lies that is thinner than a cell. The first does not hold for a nose,
  // whose bumper stands out as one strip that is too narrow to give up its edges.
  const kept = new Uint8Array(wide * high);
  // Nor where the round of the body turns from the picture, though the face under it does not.
  const nearest = new Float32Array(wide * high).fill(-Infinity);
  const dim = look => { const long = Math.hypot(...look) || 1; return replayRacingShare(from, look.map(value => value / long)) < .5 ? 1 : 0; };
  for (const [a, b, c] of round) {
    const dims = dim(a.look) + dim(b.look) + dim(c.look);
    cover(a.at, b.at, c.at, (i, near, s, t) => {
      if (near <= nearest[i]) return;
      nearest[i] = near;
      // Between corners that agree there is nothing to work out.
      kept[i] = dims % 3 ? dim(a.look.map((value, k) => value * (1 - s - t) + b.look[k] * s + c.look[k] * t)) : dims / 3;
    });
  }
  if (from !== 'nose') for (let i = wide; i < wide * (high - 1); i++) {
    if (!(depth[i] - behind[i] > .002) || behind[i] === -Infinity) continue;
    for (const k of [i - 1, i + 1, i - wide, i + wide]) if (Math.abs(depth[k] - behind[i]) < Math.abs(depth[k] - depth[i])) kept[i] = 1;
  }
  for (const { corners, kind } of faces) if (kind !== null && !stuff.includes(kind)) for (let k = 0; k < 3; k++) {
    const a = corners[k], b = corners[(k + 1) % 3], steps = Math.ceil(Math.max(Math.abs(b[u] - a[u]), Math.abs(b[v] - a[v])) / cell * 2) + 1;
    for (let n = 0; n <= steps; n++) {
      const far = n / steps, i = Math.floor((a[v] + (b[v] - a[v]) * far - low) / cell) * wide + Math.floor((a[u] + (b[u] - a[u]) * far - left) / cell);
      if (sign * (a[deep] + (b[deep] - a[deep]) * far) > depth[i] - .001) kept[i] = 1;
    }
  }
  // Tells whether a board is free, by how many cells in the corner below each cell are not.
  const measure = clear => {
    const sums = new Uint32Array((wide + 1) * (high + 1));
    for (let y = 0; y < high; y++) for (let x = 0, line = 0; x < wide; x++) {
      const i = y * wide + x;
      if (taken[i] || clear && (share[i] < clear || kept[i])) line++;
      sums[(y + 1) * (wide + 1) + x + 1] = sums[y * (wide + 1) + x + 1] + line;
    }
    return (x, y, w, h) => {
      const x0 = Math.floor((x - w / 2 - left) / cell), x1 = Math.floor((x + w / 2 - left) / cell) + 1;
      const y0 = Math.floor((y - h / 2 - low) / cell) * (wide + 1), y1 = (Math.floor((y + h / 2 - low) / cell) + 1) * (wide + 1);
      return x0 >= 0 && y0 >= 0 && x1 <= wide && y1 <= high * (wide + 1) && sums[y1 + x1] - sums[y0 + x1] - sums[y1 + x0] + sums[y0 + x0] === 0;
    };
  };
  return {
    // How far toward the eye what is seen at a place lies.
    height: (x, y) => depth[Math.floor((y - low) / cell) * wide + Math.floor((x - left) / cell)],
    // The place nearest to the one asked for, no farther than `reach`, where a board of this size is free. Where there is
    // none the board shrinks, down to its `least` share. What is found is taken. Null where it does not fit at all.
    // `clear` is how much of its picture has to be seen there.
    find([x, y], [w, h], [reachX, reachY], { least = .6, above = -1, apart = .005, room = .003, clear = 0 } = {}) {
      const places = [], free = measure(clear);
      for (let dx = -Math.floor(reachX / cell); dx <= reachX / cell; dx++) for (let dy = -Math.floor(reachY / cell); dy <= reachY / cell; dy++) places.push([dx * cell, dy * cell, Math.hypot(dx * cell, dy * cell)]);
      places.sort((a, b) => a[2] - b[2]);
      for (let share = 1; share >= least - 1e-6; share -= .05) {
        const place = places.find(([dx, dy]) => y + dy - h * share / 2 >= above && free(x + dx, y + dy, w * share + room * 2, h * share + room * 2));
        if (!place) continue;
        const found = { x: x + place[0], y: y + place[1], share, wide: w * share, tall: h * share };
        for (let row = 0; row < high; row++) if (Math.abs(low + (row + .5) * cell - found.y) < found.tall / 2 + apart) {
          for (let i = 0; i < wide; i++) if (Math.abs(left + (i + .5) * cell - found.x) < found.wide / 2 + apart) taken[row * wide + i] = 1;
        }
        return found;
      }
      return null;
    },
    // The box around all that is free within a stretch, for a part that is painted whole.
    box(fromX, toX) {
      let box = null;
      for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) {
        const at = left + (x + .5) * cell, up = low + (y + .5) * cell;
        if (at < fromX || at > toX || !fits[y * wide + x]) continue;
        box = box ? [Math.min(box[0], at), Math.max(box[1], at), Math.min(box[2], up), Math.max(box[3], up)] : [at, at, up, up];
      }
      return box;
    },
  };
}

// Whether a place is on a line through some points, as the drawing of the panels lays it, or so near that it would look crossed.
function isByRacingLine(line, x, y, reach = .0030) {
  return line.slice(1).some(([bx, by], i) => {
    const [ax, ay] = line[i], [dx, dy] = [bx - ax, by - ay], t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(ax + dx * t - x, ay + dy * t - y) < reach;
  });
}

const replayRacingTall = (name, wide) => wide * replayCabinLogoShapes[name].tall / replayCabinLogoShapes[name].wide;

// Those that are stuck on as stickers, where the paint under them is of any color: the ground each is printed on, and none
// for one that brings its own. The ground stands out by a share of how tall the logo is.
const replayRacingGrounds = { hrd: '#f4f2ee', labo: '#f3c515', laboBar: '#f4f2ee', mrdOrange: '#0c0d10', smileBand: null, zero: null, ball: null };
const replayRacingRim = .16;

// The faces of the wing on a model, out of `faces` as readLiveryMesh gives them: the last ones of its body.
function findReplayWing(faces, model) {
  return model.wing ? faces.slice(model.wing.from, atob(model.body.indices).length / 6) : [];
}

// The faces of headlamps that come up out of the bonnet, on both sides: as they stand when they are up, or `raised` less far.
function readRaisedLamps({ pods, positionScale }, raised = 1) {
  if (!pods) return [];
  const { hinge: [along, high], up } = pods, c = Math.cos(up * raised), s = Math.sin(up * raised);
  return readLiveryMesh({ body: pods, positionScale, axles: {} }).filter(({ kind }) => kind !== replayCarStuff.tire).flatMap(({ corners, kind }) => [1, -1].map(side => ({ kind,
    corners: corners.map(([x, y, z]) => [along + c * (x - along) - s * (y - high), high + s * (x - along) + c * (y - high), side * z]) })));
}
// Logos keep clear of those that `hides` is told of alone: the ones of the FD3S were laid with its lamps folded away.
const readRacingLamps = model => model.pods?.hides ? readRaisedLamps(model) : [];
// The logos of a car, each at a place where it is whole. `drawn` is as for the space, told apart by where it is seen from.
// A row stays together: [name, how far from its middle, wide].
const replayRacingRow = [['zero', -.0985, .038], ['smileWhite', -.0285, .086], ['laboWord', .0505, .056], ['hrd', .098, .030]];
function planRacingLogos(model, drawn, above = {}) {
  // Lamps that are folded away can come up at any time, and no logo may be behind them then.
  const own = [...readLiveryMesh(model), ...readRacingLamps(model)], stuff = replayCarStuff, painted = [stuff.paint, stuff.dark], parts = [stuff.gear, stuff.bare], round = readRacingRound(model), { up: reachUp } = liveryReachOf(model);
  // What is stuck on the body keeps off the wing, painted or not: it would be cut at its edge.
  const wing = findReplayWing(own, model), winged = new Set(wing), faces = own.map(face => winged.has(face) ? { ...face, kind: null } : face);
  const seen = from => (x, y) => drawn?.(from, x, y) ?? 0;
  // The gaps and creases that a car tells of its side. A crease takes no paint, so that the drawing does not tell of it, but
  // it is a dark line all the same.
  const seams = Object.values(model.seams ?? {}).flat(), beside = seen('side');
  const lined = (x, y) => seams.some(line => isByRacingLine(line, x, y)) ? 1 : beside(x, y);
  const logos = [];
  const put = (space, on, role, name, at, wide, reach, { turn = 0, ...rest } = {}) => {
    const tall = replayRacingTall(name, wide), lying = Math.abs(Math.sin(turn)) > .5;
    const found = space.find(at, lying ? [tall, wide] : [wide, tall], reach, rest);
    if (!found) return null;
    const logo = { on, role, name, x: found.x, y: found.y, wide: wide * found.share, tall: tall * found.share, turn };
    logos.push(logo);
    return logo;
  };
  // A sticker is as large as its ground.
  const badge = (space, on, name, at, wide, reach, { turn = 0, ...rest } = {}) => {
    const rim = replayRacingGrounds[name] ? replayRacingRim * replayRacingTall(name, wide) * 2 : 0;
    const size = [wide + rim, replayRacingTall(name, wide) + rim], lying = Math.abs(Math.sin(turn)) > .5;
    const found = space.find(at, lying ? size.reverse() : size, reach, { clear: .85, least: .7, ...rest });
    if (!found) return null;
    const [long, tall] = lying ? [found.tall, found.wide] : [found.wide, found.tall];
    const logo = { on, role: 'badge', name, x: found.x, y: found.y, wide: long, tall, turn, share: found.share };
    logos.push(logo);
    return logo;
  };
  // The first of some that fits.
  const either = (space, on, at, reach, ...ones) => ones.some(([name, wide]) => badge(space, on, name, at, wide, reach));
  // The same on the right and on the left, or on neither.
  const both = (space, on, name, [x, y], wide, [reachX, reachY], rest) => {
    const across = on === 'top' ? way => [x, way * y] : way => [way * x, y];
    const one = badge(space, on, name, across(1), wide, [reachX, reachY], rest);
    if (one && !badge(space, on, name, on === 'top' ? [one.x, -one.y] : [-one.x, one.y], wide * one.share, [replayRacingCell, replayRacingCell], { ...rest, least: .9 })) logos.pop();
  };
  // Where a crease runs over the door, the row goes on top of it, and the logo on the door as far over that as leaves both
  // about as large as they can be. There is just room enough, so it is told in smaller cells.
  const ridge = Math.max(0, ...(model.seams?.creases ?? []).flat().map(([, up]) => up));
  const side = createRacingSpace(faces, 'side', painted, .80, lined, ridge ? .002 : undefined, round, reachUp), tight = ridge ? { apart: .002, room: .001 } : {};
  const door = put(side, 'side', 'door', 'mrd', [.013, .1315], .230, [.08, .03], { least: .5, above: ridge ? ridge + .019 : above.door, apart: .003, ...tight });
  const row = side.find([.010, .080], [.236, .024], [.08, .020], { least: .7, above: above.row, ...tight });
  if (row) logos.push({ on: 'side', role: 'row', name: null, x: row.x, y: row.y, wide: row.wide, tall: row.tall, share: row.share, turn: 0 });
  // Stickers about the wheels: on the front fender, before the rear wheel, on the quarter, on the ends of the bumpers, and
  // on the panel behind the last window of a hatchback.
  badge(side, 'side', 'ball', [.165, .145], .036, [.035, .025]);
  badge(side, 'side', 'labo', [.165, .098], .034, [.035, .025]);
  either(side, 'side', [.415, .095], [.035, .045], ['mrdOrange', .066], ['zero', .046], ['ball', .034]);
  either(side, 'side', [-.178, .140], [.038, .035], ['hrd', .050], ['labo', .034], ['ball', .034]);
  badge(side, 'side', 'smileBand', [-.295, .268], .105, [.045, .025]);
  either(side, 'side', [-.400, .150], [.055, .030], ['smileBand', .095], ['ball', .036]);
  either(side, 'side', [-.410, .085], [.045, .035], ['laboBar', .076], ['labo', .048], ['labo', .034]);

  const top = createRacingSpace(faces, 'top', painted, .80, seen('top'), undefined, round), ahead = { turn: replayRacingAhead };
  put(top, 'top', 'top', 'mrd', [.368, 0], .128, [.05, 0], ahead);
  put(top, 'top', 'top', 'smileWhite', [.316, 0], .082, [.06, 0], ahead);
  put(top, 'top', 'top', 'laboWord', [.283, 0], .070, [.06, 0], ahead);
  put(top, 'top', 'top', 'hrd', [.243, 0], .050, [.06, 0], ahead);
  put(top, 'top', 'ball', 'ballWhite', [-.020, 0], .086, [.06, 0], ahead);
  put(top, 'top', 'top', 'mrd', [-.092, 0], .116, [.05, 0], ahead);
  for (const way of [1, -1]) {
    const turn = way > 0 ? 0 : Math.PI;
    put(top, 'top', 'flank', 'laboWord', [.262, way * .150], .078, [.06, .02], { turn });
    put(top, 'top', 'flank', 'smileWord', [-.300, way * .152], .092, [.07, .024], { turn });
  }
  // Along the edges of the bonnet, and two more down the roof, which is left calm besides.
  // Close behind lamps that stand up on the bonnet they would be hidden from ahead.
  const hidden = at => { const up = top.height(at, .104); return own.some(({ corners }) => corners.some(([x, y, z]) => x > at + .02 && Math.abs(z - .104) < .05 && y - up > (x - at) * .08)); };
  if (!hidden(.368)) both(top, 'top', 'hrd', [.368, .104], .044, [.04, .02], ahead);
  if (!hidden(.300)) both(top, 'top', 'labo', [.300, .108], .036, [.04, .02], ahead);
  // Close before an aerial they would be hidden from behind.
  const masked = at => { const up = top.height(at, .001); return own.some(({ corners }) => corners.some(([x, y, z]) => x < at && x > at - .1 && Math.abs(z) < .02 && y - up > (at - x) * .2)); };
  if (!masked(-.142)) put(top, 'top', 'top', 'smileWhite', [-.142, 0], .115, [.02, 0], { ...ahead, clear: .85 });
  if (!masked(-.185)) put(top, 'top', 'top', 'laboWord', [-.185, 0], .100, [.03, 0], { ...ahead, clear: .85 });
  badge(top, 'top', 'hrd', [-.300, 0], .080, [.03, 0], ahead);
  if (!wing.length) put(top, 'top', 'top', 'smileWhite', [-.400, 0], .115, [.04, 0], { ...ahead, clear: .85 });

  // Where the hood ends between the headlamps, only the bar under it is left for the logo, down to the mouth or to the number
  // plate. Over the bar lies a shelf that takes the colors of the top: the nose has its own where it looks ahead by .72 and more.
  const bar = model.hood ? { at: .0915, facing: .72, cell: .001, room: .0006, least: .55 } : { at: .1265, facing: .60, room: .006 };
  const face = cell => createRacingSpace(faces, 'nose', painted, bar.facing, seen('nose'), cell, round, reachUp), tail = createRacingSpace(faces, 'tail', painted, .60, seen('tail'), undefined, round, reachUp);
  let nose = face(bar.cell), front = put(nose, 'nose', 'nose', 'mrd', [0, bar.at], .070, [0, .020], { room: bar.room, least: bar.least });
  if (!front) {
    // Between two ledges that are thinner than a cell there may be room yet.
    nose = face(.001);
    front = put(nose, 'nose', 'nose', 'mrd', [0, bar.at], .070, [0, .040], { least: .55, room: .001, clear: .7 });
  }
  if (front) {
    const word = (name, way, wide) => put(nose, 'nose', 'nose', name, [way * .092, front.y], wide, [.024, .012], { least: .75, clear: .85 });
    if (word('laboWord', 1, .052) && !word('smileWord', -1, .066)) logos.pop();
  }
  both(nose, 'nose', 'zero', [.130, .070], .046, [.03, .03], { least: .6 });
  // The logo on the doors stays the largest by far.
  put(tail, 'tail', 'tail', 'mrd', [0, .168], Math.min(.130, (door?.wide ?? .230) * .74), [0, .024], { least: .5, room: .006 });
  both(tail, 'tail', 'zero', [.115, .100], .056, [.035, .055]);

  // The wing, where the car has one: its blade from above, and the plates at its ends. A bow and a lip are too steep to
  // read anything on, and stay plain. So does the part of a blade that bends down: from behind it is out of sight.
  const blade = createRacingSpace(wing, 'top', parts, .97), over = blade.box(-.52, -.34);
  if (over && !model.wing.plain) {
    const middle = (over[0] + over[1]) / 2, reach = [(over[1] - over[0]) / 2, 0], behind = { turn: -replayRacingAhead };
    put(blade, 'over', 'wing', 'mrd', [middle, 0], .118, reach, behind);
    for (const way of [1, -1]) put(blade, 'over', 'wing', way > 0 ? 'laboWord' : 'smileWord', [middle, way * .135], .072, [reach[0], .03], behind);
  }
  const plates = createRacingSpace(wing, 'side', parts, .80, undefined, undefined, undefined, reachUp), plate = plates.box(-.52, -.34);
  const end = plate && !model.wing.plain && put(plates, 'side', 'wing', 'mrd', [(plate[0] + plate[1]) / 2, (plate[2] + plate[3]) / 2], .048, [.04, .03], { least: .7 })
    // A plate that is too narrow for it has room for a round one.
    || plate && !model.wing.plain && put(plates, 'side', 'wing', 'ball', [(plate[0] + plate[1]) / 2, (plate[2] + plate[3]) / 2], .034, [.05, .04], { least: .6, room: .002 });
  return { logos, blade: over, plate: end ? plate : null,
    // Whether anything of the wing has a color of its own, and how far out the plates begin, with room for how thick they are.
    colored: wing.some(({ kind }) => parts.includes(kind)), out: Math.max(...wing.flatMap(({ corners }) => corners.map(([, , z]) => Math.abs(z))), 0) - .03, screen: planRacingBand(own) };
}

// The band along the upper edge of the windscreen, bowed as that is: places across, and how far along the glass begins there.
function planRacingBand(faces) {
  const glass = faces.filter(({ corners: [a, b, c], kind }) => {
    if (kind !== replayCarStuff.glass || [a, b, c].some(([x]) => x < -.12)) return false;
    const p = b.map((value, k) => value - a[k]), q = c.map((value, k) => value - a[k]);
    const normal = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    return Math.abs(normal[2]) / Math.hypot(...normal) < .5;
  });
  const edge = z => {
    let least = Infinity;
    for (const { corners } of glass) for (let k = 0; k < 3; k++) {
      const a = corners[k], b = corners[(k + 1) % 3];
      if ((a[2] - z) * (b[2] - z) > 0 || a[2] === b[2]) continue;
      least = Math.min(least, a[0] + (b[0] - a[0]) * (z - a[2]) / (b[2] - a[2]));
    }
    return least;
  };
  const places = [];
  for (let z = 0; z <= .2; z += .008) {
    let along = edge(Math.max(z, .0005));
    if (!Number.isFinite(along)) break;
    // The band goes on as it was going where the glass turns down along the pillar.
    const [last, before] = [places.at(-1)?.[0], places.at(-2)?.[0]];
    if (last !== undefined && along - last > .005) along = last + Math.min(.004, Math.max(0, last - (before ?? last)));
    places.push([along, z]);
  }
  return places.length > 2 ? places : null;
}

// The picture of a livery on the car of a shape. Null where nothing can be drawn.
function paintRacingLivery(id, model) {
  const design = replayRacingDesigns[id], canvas = globalThis.document?.createElement?.('canvas'), c = canvas?.getContext?.('2d');
  if (!design || !c?.roundRect || !globalThis.Path2D) return null;
  const sheet = replayRacingSheet, inks = replayRacingInks, { width } = sheet;
  Object.assign(canvas, { width, height: sheet.height });
  const { logos, blade, plate, colored, out, screen } = planRacingLogos(model, readRacingLines(model), design.above);
  const pen = createRacingPen(c), along = width / liveryReach.along, { up: reachUp } = liveryReachOf(model);
  function region([y, tall], draw, { left = 0, wide = width, scale = along, flat = false, flip = 1 } = {}) {
    c.save();
    c.beginPath();
    c.rect(left, y, wide, tall);
    c.clip();
    c.translate(left + wide / 2, flat ? y + tall / 2 : y + tall);
    c.scale(scale, flat ? tall / liveryReach.across : -tall / reachUp);
    Object.assign(pen, { flip, up: flat ? 1 : -1 });
    draw();
    c.restore();
  }
  function stick({ role, name, x, y, wide, tall, turn, share }) {
    const ink = inks[design.logos[role] ?? 'white'];
    const backed = (name, x, y, wide) => {
      const tall = replayRacingTall(name, wide), rim = tall * .16;
      c.fillStyle = inks.white;
      c.beginPath();
      c.roundRect(x - wide / 2 - rim, y - tall / 2 - rim, wide + 2 * rim, tall + 2 * rim, tall * .14);
      c.fill();
      paintReplayLogo(c, name, x, y, wide);
    };
    pen.upright(x, y, turn, () => {
      if (role === 'row') {
        if (design.logos.plate) {
          c.fillStyle = inks[design.logos.plate];
          c.beginPath();
          c.roundRect(-wide / 2, -tall / 2, wide, tall, tall * .2);
          c.fill();
        }
        for (const [name, at, wide] of replayRacingRow) {
          if (name === 'hrd') backed(name, at * share, 0, wide * share);
          else if (name === 'smileWhite' && design.logos.plate) paintReplayLogo(c, 'smile', at * share, 0, wide * share);
          else paintReplayLogo(c, name, at * share, 0, wide * share, name === 'laboWord' ? ink : undefined);
        }
      } else if (role === 'badge' || name === 'ball') {
        const ground = replayRacingGrounds[name], inner = ground ? wide / (1 + 2 * replayRacingRim * replayRacingTall(name, 1)) : wide;
        if (ground) {
          c.fillStyle = ground;
          c.beginPath();
          c.roundRect(-wide / 2, -tall / 2, wide, tall, tall * .1);
          c.fill();
        }
        paintReplayLogo(c, name, 0, 0, inner);
      } else if (name === 'hrd') backed(name, 0, 0, wide);
      else if (role === 'ball') paintReplayLogo(c, design.logos.ball, 0, 0, wide);
      // In one color the long logo goes without its badge, whose writing would run together.
      else if (name === 'smileWhite' && design.logos.top !== 'white') paintReplayLogo(c, 'smileWord', 0, 0, wide, ink);
      else paintReplayLogo(c, name, 0, 0, wide, name === 'smileWhite' ? undefined : ink);
    });
  }
  const stuck = on => logos.filter(logo => logo.on === on).forEach(stick);
  region(sheet.top, () => { design.top(pen, inks); stuck('top'); }, { flat: true });
  for (const [place, flip] of [[sheet.side, 1], [sheet.other, -1]]) region(place, () => design.side(pen, inks), { flip });
  // The nose and the tail, begun with the last column of the sides.
  const half = width / 2, [endTop, endTall] = sheet.ends;
  for (const [end, at] of [[0, .488], [1, -.488]]) {
    c.drawImage(canvas, Math.round(width / 2 + at * along), sheet.side[0], 1, sheet.side[1], end * half, endTop, half, endTall);
    const on = end ? 'tail' : 'nose';
    region(sheet.ends, () => {
      design[on]?.(pen, inks, logos.find(logo => logo.on === on));
      // The nose is seen from ahead, where what is on the right of the car is on the left.
      logos.filter(logo => logo.on === on).forEach(logo => stick(end ? logo : { ...logo, x: -logo.x }));
    }, { left: end * half, wide: half, scale: half / liveryReach.across });
  }
  for (const [place, flip] of [[sheet.side, 1], [sheet.other, -1]]) region(place, () => {
    if (plate) pen.poly(inks[design.logos.blade], [plate[0] - .01, plate[2] - .01], [plate[1] + .01, plate[2] - .01], [plate[1] + .01, plate[3] + .01], [plate[0] - .01, plate[3] + .01]);
    // Without plates the color of the wing is kept in the corner above the tail, where no car reaches.
    else if (colored) pen.poly(inks[design.logos.blade], [-.52, reachUp - .02], [-.48, reachUp - .02], [-.48, reachUp], [-.52, reachUp]);
    stuck('side');
  }, { flip });
  region(sheet.over, () => {
    if (blade) pen.poly(inks[design.logos.blade], [blade[0] - .02, -.3], [blade[1] + .02, -.3], [blade[1] + .02, .3], [blade[0] - .02, .3]);
    stuck('over');
    if (screen) paintRacingBand(pen, screen, inks, inks[design.logos.band]);
  }, { flat: true });
  canvas.plates = plate ? [plate[0] - .005, plate[2] - .005, out] : colored ? [-.5, reachUp - .01, 1] : null;
  return canvas;
}

function paintRacingBand(pen, places, inks, ink) {
  const across = [...places.slice(1).reverse().map(([x, z]) => [x, -z]), ...places], deep = .031;
  const strip = (from, to) => [...across.map(([x, z]) => [x + from, z]), ...across.map(([x, z]) => [x + to, z]).reverse()];
  pen.poly(inks.black, ...strip(-.03, deep));
  pen.poly(inks.gold, ...strip(deep, deep + .003));
  const at = z => places[Math.min(places.length - 1, Math.round(z / .008))][0], reach = places.at(-1)[1];
  const write = (name, x, z, wide, turn) => pen.upright(x, z, turn, () => paintReplayLogo(pen.c, name, 0, 0, wide, ink));
  write('mrd', at(0) + .0175, 0, .078, replayRacingAhead);
  if (reach > .1) for (const way of [1, -1]) {
    write('smileWord', at(.069) + .018, way * .069, .048, replayRacingAhead - way * .5 * Math.atan((at(.048) - at(.088)) / .04));
  }
}

// How much of the paint the lines of the panels take, for whoever keeps clear of them.
function readRacingLines(model) {
  const drawing = paintReplayCarDetails(model), { size, scale, side, ends, up: reachUp } = replayDetailSheetOf(model);
  if (!drawing) return null;
  const { data } = drawing.getContext('2d').getImageData(0, 0, size, size);
  drawing.width = drawing.height = 0;
  return (from, x, y) => {
    const end = { nose: .25, tail: .75 }[from], down = (reachUp - y) * scale;
    const u = Math.round(end ? size * end + x * scale * .96 : (x + liveryReach.along / 2) * scale);
    const v = Math.round(end ? ends + down : from === 'top' ? Math.abs(y) * scale : side + down);
    let most = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) most = Math.max(most, data[((v + dy) * size + u + dx) * 4] ?? 0);
    return most / 255;
  };
}
