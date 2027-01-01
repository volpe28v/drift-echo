// The stand in a garage where the cars somebody made of their own are shown: how light each of them is made for it, what
// it wears there, and where the eye goes to look at one.

// The newest of the kept cars, as many as the stand has places for.
const replayDisplayPlaces = 5;
const replayDisplayed = cards => cards.slice(0, replayDisplayPlaces);

// How many faces the body of a car on the stand may keep. With its wheels it comes to about a fifth of the car that is driven.
const replayDisplayFaces = 760;

// Takes faces out of a body where they are missed least, until `most` are left. An edge goes by moving one end of it onto
// the other, so that every corner that stays is one of the car's own. `faces` are { corners, kind, part }: where two kinds
// or parts meet, the line between them is held.
function thinReplayFaces(faces, most) {
  const spots = [], known = new Map(), minus = (a, b) => a.map((value, k) => value - b[k]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (u, w) => [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  const spotOf = corner => {
    const key = corner.map(value => Math.round(value * 5000)).join();
    if (!known.has(key)) { known.set(key, spots.length); spots.push(corner); }
    return known.get(key);
  };
  let left = faces.map(({ corners, kind, part = 0 }) => ({ at: corners.map(spotOf), kind, part })).filter(({ at: [a, b, c] }) => a !== b && b !== c && c !== a);
  const areaOf = ([a, b, c]) => cross(minus(spots[b], spots[a]), minus(spots[c], spots[a]));
  // What it costs to move a corner off the planes that met in it, as the ten sums of their squares.
  const costs = spots.map(() => new Float64Array(10));
  const plane = (n, point, weight, to) => {
    const d = -dot(n, point), [x, y, z] = n;
    [x * x, x * y, x * z, x * d, y * y, y * z, y * d, z * z, z * d, d * d].forEach((value, i) => { for (const spot of to) costs[spot][i] += value * weight; });
  };
  const cost = (q, [x, y, z]) => q[0] * x * x + 2 * (q[1] * x * y + q[2] * x * z + q[3] * x) + q[4] * y * y + 2 * (q[5] * y * z + q[6] * y) + q[7] * z * z + 2 * q[8] * z + q[9];
  const edgesOf = list => {
    const edges = new Map();
    for (const face of list) for (let i = 0; i < 3; i++) {
      const a = face.at[i], b = face.at[(i + 1) % 3], key = a < b ? a * 65536 + b : b * 65536 + a;
      (edges.get(key) ?? edges.set(key, []).get(key)).push(face);
    }
    return edges;
  };
  for (const { at } of left) {
    const area = areaOf(at), long = Math.hypot(...area);
    if (long) plane(area.map(value => value / long), spots[at[0]], long / 2, at);
  }
  for (const [key, beside] of edgesOf(left)) {
    if (beside.length === 2 && beside[0].kind === beside[1].kind && beside[0].part === beside[1].part) continue;
    const ends = [Math.floor(key / 65536), key % 65536], along = minus(spots[ends[1]], spots[ends[0]]);
    for (const face of beside) {
      const n = cross(along, areaOf(face.at)), long = Math.hypot(...n);
      if (long) plane(n.map(value => value / long), spots[ends[0]], dot(along, along) * 2, ends);
    }
  }
  while (left.length > most) {
    const around = spots.map(() => []), ways = [];
    for (const face of left) for (const spot of face.at) around[spot].push(face);
    for (const key of edgesOf(left).keys()) {
      const a = Math.floor(key / 65536), b = key % 65536, both = costs[a].map((value, i) => value + costs[b][i]);
      const [toA, toB] = [cost(both, spots[a]), cost(both, spots[b])];
      ways.push(toA < toB ? { from: b, to: a, price: toA } : { from: a, to: b, price: toB });
    }
    ways.sort((a, b) => a.price - b.price);
    // The cheapest of them go together, those that do not touch, and the prices are made again.
    const touched = new Set();
    let gone = 0;
    const dearest = ways[Math.floor(ways.length * .3)].price;
    for (const { from, to, price } of ways) {
      if (price > dearest || left.length - gone <= most) break;
      if (touched.has(from) || touched.has(to)) continue;
      const moved = around[from].filter(({ at }) => !at.includes(to));
      // No face may turn over.
      if (moved.some(({ at }) => { const was = areaOf(at), is = areaOf(at.map(spot => spot === from ? to : spot)); return dot(was, is) < .25 * Math.hypot(...was) * Math.hypot(...is); })) continue;
      gone += around[from].length - moved.length;
      for (const face of [...around[from], ...around[to]]) for (const spot of face.at) touched.add(spot);
      for (const face of moved) face.at = face.at.map(spot => spot === from ? to : spot);
      for (const face of around[from]) if (face.at.includes(from)) face.gone = true;
      costs[to] = costs[to].map((value, i) => value + costs[from][i]);
    }
    if (!gone) break;
    left = left.filter(face => !face.gone);
  }
  return left.map(({ at, kind, part }) => ({ corners: at.map(spot => spots[spot]), kind, part }));
}

// What a car on the stand wears, in one picture for all of them. A share of each car's sheet is copied small, one under
// the other: where it begins there and how tall it is, and then the same here. Under them lie the wheel and plain white.
const replayDisplaySheet = { width: 2048, height: 1024, wide: 408, parts: {
  top: [...replayRacingSheet.top, 0, 256], side: [...replayRacingSheet.side, 256, 160], other: [...replayRacingSheet.other, 416, 160],
  ends: [...replayRacingSheet.ends, 576, 160], over: [...replayRacingSheet.over, 736, 160] }, foot: 904, wheel: 112 };

// The wheel as it is seen from outside, in the color of the rims in the photos.
function paintReplayDisplayWheel(c, x, y, size, rim) {
  const middle = size / 2, tone = [0, 1, 2].map(k => Math.round(255 * Math.min(1, Math.pow(.42 * (rim?.[k] ?? 1), 1 / 2.2))));
  c.save();
  c.translate(x + middle, y + middle);
  const disc = (radius, color) => { c.fillStyle = color; c.beginPath(); c.arc(0, 0, radius, 0, Math.PI * 2); c.fill(); };
  disc(middle, '#1a1a1b');
  disc(middle * .74, `rgb(${tone})`);
  disc(middle * .66, '#0c0d0e');
  c.strokeStyle = `rgb(${tone})`;
  c.lineWidth = middle * .11;
  for (let i = 0; i < 10; i++) {
    const turn = (i - i % 2 + (i % 2 ? .62 : 0)) * Math.PI / 5;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(Math.cos(turn) * middle * .7, Math.sin(turn) * middle * .7);
    c.stroke();
  }
  disc(middle * .17, `rgb(${tone})`);
  c.restore();
}

// The small copy of a sheet that `paintOwnBody` made, which is all that is kept of it while the car stands there.
function shrinkReplayDisplayCar(picture) {
  const { wide, height, parts, foot, wheel } = replayDisplaySheet;
  const small = Object.assign(document.createElement('canvas'), { width: wide, height }), c = small.getContext('2d');
  c.fillStyle = `rgb(${picture.color})`;
  c.fillRect(0, 0, wide, height);
  c.imageSmoothingQuality = 'high';
  for (const [from, tall, to, high] of Object.values(parts)) c.drawImage(picture, 0, from, picture.width, tall, 0, to, wide, high);
  c.fillStyle = '#fff';
  c.fillRect(wheel, foot, wide - wheel, height - foot);
  paintReplayDisplayWheel(c, 0, foot, wheel, picture.rim);
  return small;
}

// Where a point of the car is on that copy, in shares of it: `flat` is the way its face looks, and `reachUp` is how high
// the pictures of this car go.
function replayDisplaySpot([x, y, z], flat, kind, winged, reachUp) {
  const { height, parts, foot } = replayDisplaySheet, stuff = replayCarStuff, inside = value => Math.max(0, Math.min(1, value));
  const on = (name, along, down) => { const [, , from, tall] = parts[name]; return [.004 + inside(along) * .992, (from + 1.5 + inside(down) * (tall - 3)) / height]; };
  const along = x / liveryReach.along + .5, across = z / liveryReach.across + .5, down = 1 - y / reachUp, flank = (flat[2] || z) > 0 ? 'side' : 'other';
  if (![stuff.paint, stuff.dark, stuff.gear, stuff.bare].includes(kind)) return [.7, (foot + 60) / height];
  const added = kind === stuff.gear, up = flat[1] > .62;
  if (winged && (added || kind === stuff.bare)) return up ? on('over', along, across) : on(flank, -.5 / liveryReach.along + .5, 1 - (reachUp - .01) / reachUp);
  if (added && (up || y < .07)) return on(flank, along, y < .07 ? .97 : down);
  if (up && y > .085) return on('top', along, across);
  if (Math.abs(flat[0]) > .66) return on('ends', flat[0] > 0 ? (1 - across) * .5 : .5 + across * .5, down);
  return on(flank, along, down);
}

// A car for the stand: [x, y, z, nx, ny, nz, kind, u, v] for each corner, a car long, with its place on the small copy.
function carveReplayDisplayCar(model, most = replayDisplayFaces, up = false) {
  const packed = readReplayMesh(model.body, model.positionScale), stuff = replayCarStuff, faces = [], wing = model.wing?.from ?? Infinity, { up: reachUp } = liveryReachOf(model);
  const flatOf = ([a, b, c]) => {
    const u = b.map((value, k) => value - a[k]), w = c.map((value, k) => value - a[k]);
    return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  };
  for (let i = 0; i < packed.length; i += 3) {
    const own = packed.slice(i, i + 3), corners = own.map(corner => corner.slice(0, 3)), area = flatOf(corners), long = Math.hypot(...area);
    if (!long) continue;
    // The mesh may be wound either way. Its own normals tell which side is out.
    if (area.reduce((sum, value, k) => sum + value * own[0][3 + k], 0) < 0) corners.reverse();
    // What looks at the stand is not seen.
    if (own[0][4] < -.8 && corners.every(corner => corner[1] < .09)) continue;
    faces.push({ corners, kind: own[0][6], part: i / 3 >= wing ? 1 : 0 });
  }
  // One that was photographed with its headlamps up has them as solid parts, which look away from their own middle.
  if (up) {
    const raised = readRaisedLamps(model), middle = [1, -1].map(side => {
      const all = raised.flatMap(({ corners }) => corners).filter(([, , z]) => z * side > 0);
      return [0, 1, 2].map(k => all.reduce((sum, corner) => sum + corner[k], 0) / all.length);
    });
    for (const { corners, kind } of raised) {
      const heart = middle[corners[0][2] > 0 ? 0 : 1];
      if (flatOf(corners).reduce((sum, value, k) => sum + value * (corners[0][k] + corners[1][k] + corners[2][k] - 3 * heart[k]), 0) < 0) corners.reverse();
      faces.push({ corners, kind, part: 0 });
    }
  }
  const thin = thinReplayFaces(faces, most), crease = Math.cos(46 * Math.PI / 180), around = new Map(), out = [];
  const nameOf = ({ kind, part }, corner) => `${kind} ${part} ${corner.map(value => value.toFixed(4))}`;
  for (const face of thin) {
    face.area = flatOf(face.corners);
    const long = Math.hypot(...face.area) || 1;
    face.flat = face.area.map(value => value / long);
    for (const corner of face.corners) (around.get(nameOf(face, corner)) ?? around.set(nameOf(face, corner), []).get(nameOf(face, corner))).push(face);
  }
  for (const face of thin) for (const corner of face.corners) {
    const sum = [0, 0, 0];
    for (const other of around.get(nameOf(face, corner))) if (other.flat.reduce((total, value, k) => total + value * face.flat[k], 0) > crease) for (let k = 0; k < 3; k++) sum[k] += other.area[k];
    const long = Math.hypot(...sum), normal = long ? sum.map(value => value / long) : face.flat;
    out.push([...corner, ...normal, face.kind, ...replayDisplaySpot(corner, face.flat, face.kind, face.part, reachUp)]);
  }
  // A wheel is a picture on a disc, with its tread around it and the dark of the arch behind.
  const { wide, height, foot, wheel } = replayDisplaySheet, { wheelRadius: radius, track, axles } = model, seg = 12;
  const plain = [.7, (foot + 60) / height], painted = (a, b) => [(.5 + a * .49) * wheel / wide, (foot + (.5 - b * .49) * wheel) / height];
  for (const x of [axles.front, axles.rear]) for (const s of [-1, 1]) {
    const face = s * (track + .034), back = s * (track - .034), ring = i => [Math.cos(i / seg * 2 * Math.PI), Math.sin(i / seg * 2 * Math.PI)];
    for (let i = 0; i < seg; i++) {
      const [p, q] = [ring(i), ring(i + 1)], spot = ([a, b], z) => [x + a * radius, radius + b * radius, z];
      for (const [a, b] of [[0, 0], p, q]) out.push([...spot([a, b], face), 0, 0, s, stuff.rim, ...painted(a, b)]);
      for (const [e, z] of [[p, face], [q, face], [q, back], [p, face], [q, back], [p, back]]) out.push([...spot(e, z), e[0], e[1], 0, stuff.tire, ...plain]);
      if (i % 2) continue;
      const well = e => [x + e[0] * radius * 1.35, Math.max(.03, radius + e[1] * radius * 1.35), s * (track - .05)];
      for (const e of [[0, 0], p, ring(i + 2)]) out.push([...well(e), 0, 0, s, stuff.glass, ...plain]);
    }
  }
  return out;
}

// How a car on the stand can be set up besides: another wing, the next of those that make it look different, or the other
// state of its body. Null where its type has no other.
function nextReplaySetting({ carType, carKit, carWing = 'own' }, part) {
  if (part === 'aero') return { carKit: carKit === 'stock' ? 'aero' : 'stock', carWing };
  const now = replayCarOf(carType, carKit, carWing), wings = replayWingsFor(carType).filter((wing, i, all) =>
    all.findIndex(other => replayCarOf(carType, carKit, other) === replayCarOf(carType, carKit, wing)) === i);
  if (wings.length < 2) return null;
  return { carKit, carWing: wings[(wings.findIndex(wing => replayCarOf(carType, carKit, wing) === now) + 1) % wings.length] };
}
// Where on the car the names of these parts are: over its tail, and before its nose.
const replayDisplayParts = { wing: [-.44, .37, 0], aero: [.5, .02, 0] };

// The eye before a car on the stand: a little above it and near enough to fill the picture. `rise` is how far up it looks
// down from, and the car is what turns.
function replayDisplayEye({ at: [x, y, z], facing: [dx, dz] }, rise) {
  const far = 2.1, flat = Math.cos(rise) * far;
  return aimReplayCamera([x + dx * flat, y + .12 + Math.sin(rise) * far, z + dz * flat], [x, y + .12, z], 1.12);
}

// The light on the car that is drawn in full, from what falls on it there: see `spot.light` in replay-garage.js. Both are
// drawn by rules of their own, and with this the one is as bright as the other.
const replayDisplayTone = falls => falls?.map(level => Math.pow(level / .58, 1 / 2.2));

// The card on the stand while no car is kept: the outline that the photos of a car are taken to, and a camera.
function paintReplayDisplayCard(c, w = 512, h = 256) {
  c.fillStyle = '#f1ede2';
  c.fillRect(0, 0, w, h);
  c.strokeStyle = '#17181a';
  c.lineWidth = 3;
  c.strokeRect(14, 14, w - 28, h - 28);
  // Its thin line is laid a few times side by side, to be seen from afar.
  const outline = drawCarCaptureGuide(replayCarTypes.silvia, 'side', '#17181a');
  for (const [x, y] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) c.drawImage(outline, 0, 60, 1024, 196, 40 + x, 62 + y, w - 80, (w - 80) * .224);
  c.fillStyle = '#17181a';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = '700 34px ui-sans-serif, system-ui, sans-serif';
  c.fillText('YOUR CAR HERE', w / 2 + 28, 206, w - 150);
  // The camera stands before the words.
  const x = 66, y = 206;
  c.beginPath();
  c.rect(x - 24, y - 13, 48, 31);
  c.rect(x - 10, y - 20, 20, 8);
  c.fill();
  c.fillStyle = '#f1ede2';
  c.beginPath();
  c.arc(x, y + 2, 10, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#e0561f';
  c.beginPath();
  c.arc(x, y + 2, 6, 0, Math.PI * 2);
  c.fill();
}
