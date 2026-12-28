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
const replayRacingCell = .004;
function createRacingSpace(faces, from, stuff, facing, drawn = () => 0) {
  const [u, v, deep, sign] = { side: [0, 1, 2, 1], top: [0, 2, 1, 1], nose: [2, 1, 0, 1], tail: [2, 1, 0, -1] }[from];
  const cell = replayRacingCell, left = u === 0 ? -.52 : -.28, low = v === 1 ? 0 : -.28;
  const wide = Math.round(-2 * left / cell), high = Math.round((v === 1 ? .36 : .56) / cell);
  const depth = new Float32Array(wide * high).fill(-Infinity), fits = new Uint8Array(wide * high);
  for (const { corners: [a, b, c], kind } of faces) {
    const area = (b[u] - a[u]) * (c[v] - a[v]) - (c[u] - a[u]) * (b[v] - a[v]);
    if (Math.abs(area) < 1e-9) continue;
    const p = b.map((value, k) => value - a[k]), q = c.map((value, k) => value - a[k]);
    const normal = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    const good = stuff.includes(kind) && Math.abs(normal[deep]) / Math.hypot(...normal) > facing ? 1 : 0;
    const span = (axis, start, count) => {
      const values = [a[axis], b[axis], c[axis]].map(value => (value - start) / cell - .5);
      return [Math.max(0, Math.ceil(Math.min(...values))), Math.min(count - 1, Math.floor(Math.max(...values)))];
    };
    const [x0, x1] = span(u, left, wide), [y0, y1] = span(v, low, high);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = left + (x + .5) * cell - a[u], py = low + (y + .5) * cell - a[v];
      const s = (px * (c[v] - a[v]) - (c[u] - a[u]) * py) / area, t = ((b[u] - a[u]) * py - px * (b[v] - a[v])) / area;
      if (s < -.001 || t < -.001 || s + t > 1.001) continue;
      const near = sign * (a[deep] + s * (b[deep] - a[deep]) + t * (c[deep] - a[deep])), i = y * wide + x;
      if (near > depth[i]) { depth[i] = near; fits[i] = good; }
    }
  }
  // The picture of the sides ends at a height, and nothing is stuck above it.
  const taken = new Uint8Array(wide * high), top = v === 1 ? Math.floor((liveryReach.up - .006 - low) / cell) : high;
  for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) {
    const i = y * wide + x;
    const step = (dx, dy) => x + dx < wide && y + dy < high && Math.abs(depth[i] - depth[i + dx + dy * wide]) > .010;
    if (!fits[i] || y >= top || drawn(left + (x + .5) * cell, low + (y + .5) * cell) > .3) taken[i] = 1;
    if (step(1, 0)) taken[i] = taken[i + 1] = 1;
    if (step(0, 1)) taken[i] = taken[i + wide] = 1;
  }
  const free = (x, y, w, h) => {
    const x0 = Math.floor((x - w / 2 - left) / cell), x1 = Math.floor((x + w / 2 - left) / cell);
    const y0 = Math.floor((y - h / 2 - low) / cell), y1 = Math.floor((y + h / 2 - low) / cell);
    if (x0 < 0 || y0 < 0 || x1 >= wide || y1 >= high) return false;
    for (let row = y0; row <= y1; row++) for (let i = row * wide + x0; i <= row * wide + x1; i++) if (taken[i]) return false;
    return true;
  };
  return {
    free,
    // The place nearest to the one asked for, no farther than `reach`, where a board of this size is free. Where there is
    // none the board shrinks, down to its `least` share. What is found is taken. Null where it does not fit at all.
    find([x, y], [w, h], [reachX, reachY], { least = .6, above = -1, apart = .005, room = .003 } = {}) {
      const places = [];
      for (let dx = -Math.floor(reachX / cell); dx <= reachX / cell; dx++) for (let dy = -Math.floor(reachY / cell); dy <= reachY / cell; dy++) places.push([dx * cell, dy * cell]);
      places.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
      for (let share = 1; share >= least - 1e-6; share -= .05) {
        const place = places.find(([dx, dy]) => y + dy - h * share / 2 >= above && free(x + dx, y + dy, w * share + room * 2, h * share + room * 2));
        if (!place) continue;
        const found = { x: x + place[0], y: y + place[1], share, wide: w * share, tall: h * share };
        for (let row = 0; row < high; row++) for (let i = 0; i < wide; i++) {
          if (Math.abs(left + (i + .5) * cell - found.x) < found.wide / 2 + apart && Math.abs(low + (row + .5) * cell - found.y) < found.tall / 2 + apart) taken[row * wide + i] = 1;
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

const replayRacingTall = (name, wide) => wide * replayCabinLogoShapes[name].tall / replayCabinLogoShapes[name].wide;

// The faces of the wing on a model, out of `faces` as readLiveryMesh gives them: the last ones of its body.
function findReplayWing(faces, model) {
  return model.wing ? faces.slice(model.wing.from, atob(model.body.indices).length / 6) : [];
}

// The logos of a car, each at a place where it is whole. `drawn` is as for the space, told apart by where it is seen from.
// A row stays together: [name, how far from its middle, wide].
const replayRacingRow = [['zero', -.0985, .038], ['smileWhite', -.0285, .086], ['laboWord', .0505, .056], ['hrd', .098, .030]];
function planRacingLogos(model, drawn, above = {}) {
  const own = readLiveryMesh(model), stuff = replayCarStuff, painted = [stuff.paint, stuff.dark], parts = [stuff.gear, stuff.bare];
  // What is stuck on the body keeps off the wing, painted or not: it would be cut at its edge.
  const wing = findReplayWing(own, model), winged = new Set(wing), faces = own.map(face => winged.has(face) ? { ...face, kind: null } : face);
  const seen = from => (x, y) => drawn?.(from, x, y) ?? 0;
  const logos = [];
  const put = (space, on, role, name, at, wide, reach, { turn = 0, ...rest } = {}) => {
    const tall = replayRacingTall(name, wide), lying = Math.abs(Math.sin(turn)) > .5;
    const found = space.find(at, lying ? [tall, wide] : [wide, tall], reach, rest);
    if (!found) return null;
    const logo = { on, role, name, x: found.x, y: found.y, wide: wide * found.share, tall: tall * found.share, turn };
    logos.push(logo);
    return logo;
  };
  const side = createRacingSpace(faces, 'side', painted, .80, seen('side'));
  put(side, 'side', 'door', 'mrd', [.013, .1315], .230, [.08, .03], { least: .5, above: above.door, apart: .003 });
  const row = side.find([.010, .080], [.236, .024], [.08, .020], { least: .7, above: above.row });
  if (row) logos.push({ on: 'side', role: 'row', name: null, x: row.x, y: row.y, wide: row.wide, tall: row.tall, share: row.share, turn: 0 });

  const top = createRacingSpace(faces, 'top', painted, .80, seen('top')), ahead = { turn: replayRacingAhead };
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
  put(createRacingSpace(faces, 'nose', painted, .60, seen('nose')), 'nose', 'nose', 'mrd', [0, .1265], .070, [0, .020], { room: .006 });
  put(createRacingSpace(faces, 'tail', painted, .60, seen('tail')), 'tail', 'tail', 'mrd', [0, .168], .130, [0, .024], { least: .5, room: .006 });

  // The wing, where the car has one: its blade from above, and the plates at its ends. A bow and a lip are too steep to
  // read anything on, and stay plain. So does the part of a blade that bends down: from behind it is out of sight.
  const blade = createRacingSpace(wing, 'top', parts, .97), over = blade.box(-.52, -.34);
  if (over && !model.wing.plain) {
    const middle = (over[0] + over[1]) / 2, reach = [(over[1] - over[0]) / 2, 0], behind = { turn: -replayRacingAhead };
    put(blade, 'over', 'wing', 'mrd', [middle, 0], .118, reach, behind);
    for (const way of [1, -1]) put(blade, 'over', 'wing', way > 0 ? 'laboWord' : 'smileWord', [middle, way * .135], .072, [reach[0], .03], behind);
  }
  const plates = createRacingSpace(wing, 'side', parts, .80), plate = plates.box(-.52, -.34);
  const end = plate && !model.wing.plain && put(plates, 'side', 'wing', 'mrd', [(plate[0] + plate[1]) / 2, (plate[2] + plate[3]) / 2], .048, [.04, .03], { least: .7 });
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
  const pen = createRacingPen(c), along = width / liveryReach.along;
  function region([y, tall], draw, { left = 0, wide = width, scale = along, flat = false, flip = 1 } = {}) {
    c.save();
    c.beginPath();
    c.rect(left, y, wide, tall);
    c.clip();
    c.translate(left + wide / 2, flat ? y + tall / 2 : y + tall);
    c.scale(scale, flat ? tall / liveryReach.across : -tall / liveryReach.up);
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
      stuck(on);
    }, { left: end * half, wide: half, scale: half / liveryReach.across });
  }
  for (const [place, flip] of [[sheet.side, 1], [sheet.other, -1]]) region(place, () => {
    if (plate) pen.poly(inks[design.logos.blade], [plate[0] - .01, plate[2] - .01], [plate[1] + .01, plate[2] - .01], [plate[1] + .01, plate[3] + .01], [plate[0] - .01, plate[3] + .01]);
    // Without plates the color of the wing is kept in the corner above the tail, where no car reaches.
    else if (colored) pen.poly(inks[design.logos.blade], [-.52, .30], [-.48, .30], [-.48, .32], [-.52, .32]);
    stuck('side');
  }, { flip });
  region(sheet.over, () => {
    if (blade) pen.poly(inks[design.logos.blade], [blade[0] - .02, -.3], [blade[1] + .02, -.3], [blade[1] + .02, .3], [blade[0] - .02, .3]);
    stuck('over');
    if (screen) paintRacingBand(pen, screen, inks, inks[design.logos.band]);
  }, { flat: true });
  canvas.plates = plate ? [plate[0] - .005, plate[2] - .005, out] : colored ? [-.5, .31, 1] : null;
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
  const drawing = paintReplayCarDetails(model), { size, scale, side, ends } = replayDetailSheet;
  if (!drawing) return null;
  const { data } = drawing.getContext('2d').getImageData(0, 0, size, size);
  drawing.width = drawing.height = 0;
  return (from, x, y) => {
    const end = { nose: .25, tail: .75 }[from], down = (liveryReach.up - y) * scale;
    const u = Math.round(end ? size * end + x * scale * .96 : (x + liveryReach.along / 2) * scale);
    const v = Math.round(end ? ends + down : from === 'top' ? Math.abs(y) * scale : side + down);
    let most = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) most = Math.max(most, data[((v + dy) * size + u + dx) * 4] ?? 0);
    return most / 255;
  };
}
