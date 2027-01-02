// What makes the 3D cars look built rather than carved: a rounder body, and the fine drawing on its panels.

// What a car mirrors where no place says otherwise: an overcast sky over a pale floor. Colors are light, not paint.
// `lamps` hang in rows over the course, `every` car lengths apart, and slide over the body as the car passes under them.
// `dark` is how much the lamps of a car glow there, and a `wet` place has them in its road.
const replayOpenAir = { sky: [.10, .17, .28], horizon: [.42, .48, .54], ground: [.10, .09, .08], lamps: [.55, .58, .62], every: 2.6, high: 2.4, sun: 1, dark: .5 };

// The paint of a car, the same in every place and between the footage: `gloss` is how much it glitters under the lamps,
// and `depth` how far its shade falls away. With less gloss than depth it looks driven, not new.
const replayCarFinish = { gloss: .35, depth: 1 };

// The room a small car was filmed in: dark, with bright lamps overhead.
const replayFilmedAir = { sky: [.035, .04, .05], horizon: [.20, .21, .23], ground: [.05, .048, .045], lamps: [2.6, 2.65, 2.7], every: 3, high: 2.6, sun: .5, dark: .6, ...replayCarFinish };

// Splits the painted panels and the windows of a body in four and lets them swell between their corners, so that
// neither their outline nor the light on them breaks along the faces. Edges meant to be sharp stay straight, and all
// that is flat stays as it is: more faces would not show there. A `shaped` body tells by its normals where it is sharp.
// Takes and returns the packed vertices of ten bytes, and the order they are drawn in.
function roundReplayBody(vertices, order, shaped = false) {
  const from = new DataView(vertices.buffer, vertices.byteOffset, vertices.byteLength);
  const crease = Math.cos(58 * Math.PI / 180), swell = .7;
  const corners = [], faces = [];
  for (const index of order) {
    const at = index * 10;
    corners.push({ at: [0, 2, 4].map(offset => from.getInt16(at + offset, true)), kind: vertices[at + 9],
      normal: [6, 7, 8].map(offset => from.getInt8(at + offset) / 127) });
  }
  const around = new Map();
  for (let i = 0; i < corners.length; i += 3) {
    const [a, b, c] = corners.slice(i, i + 3), u = b.at.map((v, k) => v - a.at[k]), w = c.at.map((v, k) => v - a.at[k]);
    const area = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const size = Math.hypot(...area) || 1;
    const face = { corners: [a, b, c], area, flat: area.map(value => value / size), round: a.kind === 0 || a.kind === 2 };
    // The mesh may be wound either way. Its own normals tell which side is out.
    if (face.flat.reduce((sum, value, k) => sum + value * (a.normal[k] + b.normal[k] + c.normal[k]), 0) < 0) {
      face.area = area.map(value => -value);
      face.flat = face.flat.map(value => -value);
    }
    faces.push(face);
    if (face.round && !shaped) for (const corner of face.corners) {
      const key = corner.kind + ':' + corner.at;
      if (!around.has(key)) around.set(key, []);
      around.get(key).push(face);
    }
  }
  const edges = new Map();
  const edgeKey = (a, b) => [String(a.at), String(b.at)].sort().join('|');
  for (const face of faces) {
    if (face.round && !shaped) face.corners = face.corners.map(corner => {
      const sum = [0, 0, 0];
      for (const other of around.get(corner.kind + ':' + corner.at)) {
        if (other.flat.reduce((total, value, k) => total + value * face.flat[k], 0) < crease) continue;
        for (let k = 0; k < 3; k++) sum[k] += other.area[k];
      }
      const size = Math.hypot(...sum);
      return size ? { ...corner, normal: sum.map(value => value / size) } : corner;
    });
    face.corners.forEach((a, i) => {
      const b = face.corners[(i + 1) % 3], key = edgeKey(a, b);
      if (!edges.has(key)) edges.set(key, []);
      edges.get(key).push({ face, ends: String(a.at) < String(b.at) ? [a, b] : [b, a] });
    });
  }
  // Where both sides of an edge agree on how the body turns, its middle moves out onto the round. Otherwise the two
  // sides would part and show a gap. The middle is found once for each edge, so that both sides share it to the digit.
  const middles = new Map();
  const middle = (a, b) => {
    const key = edgeKey(a, b);
    if (!middles.has(key)) middles.set(key, findMiddle(a, b, edges.get(key)));
    return middles.get(key);
  };
  const findMiddle = (a, b, sides) => {
    const half = a.at.map((value, k) => (value + b.at[k]) / 2);
    const smooth = sides.length === 2 && sides.every(({ face }) => face.round) && [0, 1].every(end =>
      sides[0].ends[end].normal.every((value, k) => Math.abs(value - sides[1].ends[end].normal[k]) < .02));
    if (!smooth) return half;
    // The lamps and trim lie on the panels by less than two thousandths of a car, and must not drown in the swell.
    const reach = Math.min(48, Math.hypot(...a.at.map((value, k) => value - b.at[k])) * .12), move = [0, 0, 0];
    for (const end of [a, b]) {
      const off = half.reduce((sum, value, k) => sum + (value - end.at[k]) * end.normal[k], 0);
      for (let k = 0; k < 3; k++) move[k] -= off * end.normal[k] * swell / 2;
    }
    const size = Math.hypot(...move), share = size > reach ? reach / size : 1;
    return half.map((value, k) => value + move[k] * share);
  };
  const packed = [], indices = [], known = new Map();
  const put = ({ at, normal, kind }) => {
    const vertex = [...at.map(Math.round), ...normal.map(value => Math.round(value * 127)), kind], name = vertex.join();
    if (!known.has(name)) { known.set(name, packed.length); packed.push(vertex); }
    indices.push(known.get(name));
  };
  for (const { corners: [a, b, c], round } of faces) {
    if (!round) {
      for (const corner of [a, b, c]) put(corner);
      continue;
    }
    const between = (p, q) => {
      const sum = p.normal.map((value, k) => value + q.normal[k]), size = Math.hypot(...sum) || 1;
      return { at: middle(p, q), normal: sum.map(value => value / size), kind: a.kind };
    };
    const ab = between(a, b), bc = between(b, c), ca = between(c, a);
    for (const corner of [a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca]) put(corner);
  }
  const result = new Uint8Array(packed.length * 10), into = new DataView(result.buffer);
  for (const [i, vertex] of packed.entries()) {
    for (let k = 0; k < 3; k++) {
      into.setInt16(i * 10 + k * 2, vertex[k], true);
      into.setInt8(i * 10 + 6 + k, vertex[k + 3]);
    }
    result[i * 10 + 9] = vertex[6];
  }
  return { vertices: result, order: new Uint16Array(indices) };
}

// The sheet of fine drawing: the car from above (one half, since both are alike), from the side, and from both ends, all
// at one scale. Red is how much of the paint is lost to a gap or a seal, green how much of the sky a hollow hides, and
// blue the bright edge that a gap catches.
const replayDetailSheet = { size: 1024, scale: 1024 / liveryReach.along, side: 256, ends: 576 };
// The sheet of one car, with how high its drawings of the sides and the ends go. Those of a tall car take more room.
function replayDetailSheetOf(model) {
  const { up } = liveryReachOf(model), { scale, side } = replayDetailSheet;
  return { ...replayDetailSheet, up, ends: side + Math.ceil(up * scale) + 4 };
}

function replayCarOutline(model) {
  const faces = readLiveryMesh(model).map(({ corners, kind }) => {
    const [a, b, c] = corners, u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]].map(Math.abs), size = Math.hypot(...n) || 1;
    return { corners, kind, along: n[0] / size, up: n[1] / size, across: n[2] / size };
  });
  const glass = faces.filter(face => face.kind === 2);
  const reach = (list, axis, rest) => {
    const values = list.flatMap(face => face.corners.map(corner => corner[axis]));
    return values.length ? [Math.min(...values), Math.max(...values)] : rest;
  };
  const beside = glass.filter(face => face.across > .6), front = glass.filter(face => face.across <= .6 && face.corners[0][0] > -.08);
  const rear = glass.filter(face => face.across <= .6 && face.corners[0][0] <= -.08);
  return { faces, window: reach(beside, 0, [-.2, .15]), sillLine: reach(beside, 1, [.2, .26])[0], windshield: reach(front, 0, [.05, .19]),
    rearGlass: reach(rear, 0, [-.34, -.23]) };
}

function paintReplayCarDetails(model) {
  const { size, scale, side, ends, up: high } = replayDetailSheetOf(model);
  const canvas = globalThis.document?.createElement?.('canvas'), c = canvas?.getContext?.('2d');
  if (!c?.arcTo) return null;
  canvas.width = canvas.height = size;
  c.fillStyle = '#000';
  c.fillRect(0, 0, size, size);
  c.globalCompositeOperation = 'lighter';
  c.lineJoin = c.lineCap = 'round';
  const { faces, window: [windowRear, windowFront], sillLine, windshield, rearGlass } = replayCarOutline(model);
  const { front, rear } = model.axles, radius = model.wheelRadius;
  const X = along => (along + liveryReach.along / 2) * scale, tall = high * scale;
  const above = ([along, across]) => [X(along), Math.abs(across) * scale];
  const beside = ([along, up]) => [X(along), side + tall - up * scale];
  const ahead = ([across, up]) => [size / 4 + across * scale * .96, ends + tall - up * scale];
  const behind = ([across, up]) => [size * .75 + across * scale * .96, ends + tall - up * scale];
  const within = (top, height, paint, left = 0, width = size) => {
    c.save();
    c.beginPath();
    c.rect(left, top, width, height);
    c.clip();
    paint();
    c.restore();
  };
  function trace(place, points, bend = .012, closed = false) {
    const at = points.map(place);
    c.beginPath();
    if (closed) {
      const last = at.at(-1);
      c.moveTo((last[0] + at[0][0]) / 2, (last[1] + at[0][1]) / 2);
      at.forEach((p, i) => c.arcTo(...p, ...at[(i + 1) % at.length], bend * scale));
      c.closePath();
    } else {
      c.moveTo(...at[0]);
      for (let i = 1; i < at.length - 1; i++) c.arcTo(...at[i], ...at[i + 1], bend * scale);
      c.lineTo(...at.at(-1));
    }
  }
  // A gap between two panels: dark, soft beside it, and bright along the lower lip.
  function gap(place, points, bend, closed) {
    c.save();
    c.translate(0, 2);
    c.strokeStyle = 'rgb(0,0,120)';
    c.lineWidth = 1.6;
    trace(place, points, bend, closed);
    c.stroke();
    c.restore();
    for (const [color, width] of [['rgb(0,46,0)', 9], ['rgb(215,0,0)', 2.6]]) {
      c.strokeStyle = color;
      c.lineWidth = width;
      trace(place, points, bend, closed);
      c.stroke();
    }
  }
  function hollow(place, points, bend) {
    trace(place, points, bend, true);
    c.fillStyle = 'rgb(235,120,0)';
    c.fill();
    c.strokeStyle = 'rgb(0,60,90)';
    c.lineWidth = 3;
    c.stroke();
  }
  // Black rubber around the windows, and a dark seam around the lamps. Headlamps that the line of the hood runs down to
  // stand in a dark frame, and need none.
  function seal(place, fits, own = model.hood ? [2, 5] : [2, 4, 5]) {
    c.save();
    c.globalCompositeOperation = 'lighten';
    for (const [kinds, color, width] of [[[2], 'rgb(0,90,0)', 20], [[4, 5], 'rgb(0,90,0)', 14], [[2], 'rgb(238,90,0)', 9], [[4, 5], 'rgb(225,90,0)', 5]]) {
      c.strokeStyle = c.fillStyle = color;
      c.lineWidth = width;
      for (const face of faces) {
        if (!kinds.includes(face.kind) || !own.includes(face.kind) || !fits(face)) continue;
        c.beginPath();
        face.corners.forEach((corner, i) => c[i ? 'lineTo' : 'moveTo'](...place(corner)));
        c.closePath();
        c.fill();
        c.stroke();
      }
    }
    c.restore();
  }

  within(0, side, () => {
    seal(([along, , across]) => above([along, across]), face => face.up > .3);
    const base = windshield[1], hood = .152;
    // The hood runs from the windshield to the nose, or down to the lamps along a line of the car's own, and the trunk from the rear window to the tail,
    // or to the lamps there, on the same cars: the shelf under them would show the rest.
    gap(above, [[base + .004, -.02], [base + .004, hood * .82], ...model.bonnet ?? model.hood ?? [[base + .03, hood], [.40, hood * .9], [.452, hood * .55], [.456, 0]]], .03);
    if (rearGlass[0] > -.4) gap(above, [[rearGlass[0] - .014, -.02], [rearGlass[0] - .014, .132], ...model.hood ? [[-.450, .142]] : [[-.462, .142], [-.49, .142]]], .02);
    // The lids that a car folds its headlamps away under.
    for (const lid of model.lids ?? []) gap(above, lid, .012, true);
    // Washer jets, and the wipers at rest under the glass.
    c.fillStyle = 'rgb(200,0,0)';
    c.fillRect(...above([base + .026, .055]), 5, 5);
  });

  within(side, tall, () => {
    seal(([along, up]) => beside([along, up]), face => face.across > .45);
    const hinge = Math.min(front - radius * 1.45, windowFront + .03), latch = Math.max(rear + radius * 1.12, windowRear - .02);
    // Four doors where the window is long enough for them, unless the car says where its only door ends.
    const split = model.door ?? (windowFront - windowRear > .36 ? (windowFront + windowRear) / 2 - .02 : latch < windowRear + .1 ? Math.max(latch, windowRear + .03) : latch), four = model.door === undefined && split > latch + .08;
    const door = (from, to) => gap(beside, [[from, sillLine + .004], [from - .003, .13], [from + .004, .048], [to, .048], [to + .004, .13], [to - .012, sillLine + .004]], .018);
    // A car whose side is shaped tells its own gaps, and has its handles and its creases for real.
    if (model.seams) {
      for (const line of model.seams.gaps) gap(beside, line, .012);
      // A crease is no gap: the paint goes on over it, shaded, with light along its upper lip.
      for (const line of model.seams.creases) for (const [color, width, up] of [['rgb(0,70,0)', 7, 0], ['rgb(0,170,0)', 2.6, 0], ['rgb(0,0,150)', 1.6, -.0022]]) {
        c.strokeStyle = color;
        c.lineWidth = width;
        trace(beside, line.map(([x, y]) => [x, y + up]), .012);
        c.stroke();
      }
    } else door(split, hinge);
    if (four) door(latch, split - .001);
    for (const at of model.seams ? [] : four ? [split, latch] : [split]) {
      const [x, y] = beside([at + .016, sillLine - .034]);
      c.fillStyle = 'rgb(150,80,0)';
      c.fillRect(x, y, 34, 7);
      c.fillStyle = 'rgb(0,0,170)';
      c.fillRect(x, y + 6, 34, 3);
    }
    // Where the bumpers meet the wings, unless fenders `bolted` over them hide it.
    if (!model.bolted) {
      gap(beside, [[front + radius * 1.16, .108], [front + radius * 1.55, .118], [.47, .122]], .01);
      gap(beside, [[rear - radius * 1.16, .108], [rear - radius * 1.5, .124], [-.47, .13]], .01);
    }
    // A crease along the doors, no gap but a turn of the light.
    c.strokeStyle = 'rgb(0,44,0)';
    c.lineWidth = 7;
    trace(beside, [[rear + radius * 1.5, .098], [0, .090], [front - radius * 1.5, .096]], .05);
    if (!model.seams) c.stroke();
    // The arches lie in their own shade, and so does the foot of the body.
    for (const axle of [front, rear]) {
      const [x, y] = beside([axle, radius]), shade = c.createRadialGradient(x, y, radius * 1.1 * scale, x, y, radius * 1.42 * scale);
      shade.addColorStop(0, 'rgb(0,150,0)');
      shade.addColorStop(1, 'rgb(0,0,0)');
      c.fillStyle = shade;
      c.fillRect(x - 120, y - 120, 240, 240);
    }
  });

  within(ends, tall, () => {
    seal(([, up, across]) => ahead([across, up]), face => face.along > .3 && face.corners[0][0] > .1, model.hood ? [] : model.shaped ? [4] : undefined);
    // A shaped body has openings of its own.
    if (model.shaped) return;
    hollow(ahead, [[-.105, .098], [.105, .098], [.088, .060], [-.088, .060]], .012);
    c.save();
    c.globalCompositeOperation = 'source-atop';
    for (let i = -12; i <= 12; i++) {
      c.strokeStyle = 'rgba(150,40,40,.5)';
      c.lineWidth = 1.5;
      trace(ahead, [[i * .008, .096], [i * .008, .062]]);
      c.stroke();
    }
    c.restore();
    for (const s of [-1, 1]) hollow(ahead, [[s * .128, .088], [s * .172, .092], [s * .166, .060], [s * .132, .058]], .008);
    gap(ahead, [[-.2, .122], [-.12, .112], [.12, .112], [.2, .122]], .02);
  }, 0, size / 2);
  within(ends, tall, () => {
    seal(([, up, across]) => behind([across, up]), face => face.along > .3 && face.corners[0][0] < -.1, model.shaped ? [5] : undefined);
    if (model.shaped) return;
    gap(behind, [[-.142, .215], [-.142, .112], [.142, .112], [.142, .215]], .014);
    gap(behind, [[-.21, .096], [-.142, .1], [.142, .1], [.21, .096]], .01);
  }, size / 2, size / 2);
  return canvas;
}
