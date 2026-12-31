import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { hiddenFrom, openGarages } from '../test-support/garage-room.mjs';
import { readPageScripts } from '../test-support/page-scripts.mjs';

const { furnishReplayPit, addReplaySofaSender, rug, boxes, box, drivers, vise, tires, tire, pictures, colors, whites, garageLogos, sender } = runInNewContext(
  readPageScripts('replay-cabin-logos.js', 'replay-logos.js', 'replay-room-pit.js', 'replay-garage.js') + `
  ({ furnishReplayPit, addReplaySofaSender, rug: replayPitRug, boxes: replayPitBoxes, box: replayPitBox, drivers: replayPitDrivers, vise: replayPitVise, tires: replayPitTires(), tire: replayPitTire,
    pictures: replayPitPictures, colors: replayPitColors, whites: replayPitWhites, garageLogos: replayGarageLogos, sender: replayPitSender })`, { document: {} });
const bytes = color => [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));

// Notes the triangles instead of drawing them.
function built(build) {
  const faces = [], art = Object.fromEntries(Object.entries({ ...garageLogos, ...pictures }).map(([name, [x, y, w, h]]) => [name, [x / 2048, y / 2048, (x + w) / 2048, (y + h) / 2048]]));
  const tri = (group, corners, normals, uvs) => faces.push({ group, corners, normals, uvs });
  const quad = (group, a, b, c, d, n, [u0, v0, u1, v1]) => { tri(group, [a, b, c], [n], [[u0, v0], [u1, v0], [u1, v1]]); tri(group, [a, c, d], [n], [[u0, v0], [u1, v1], [u0, v1]]); };
  build({ tri, quad, art, hex: color => bytes(color).map(value => value / 255) });
  return { faces, art };
}
const pit = built(kit => furnishReplayPit(kit, 0, 'loft'));
// Where replay-garage.js puts it down: the sofa stands 5.6 along from the middle of the rug.
const onSofa = built(kit => addReplaySofaSender(kit, [5.52, 2.36, 3.3], colors.loft.rim));

// Real rooms, built once: a wide course and a long one, in both garages.
let rooms;
const builtRooms = () => rooms ??= (() => {
  const garages = openGarages();
  return [[5, 3], [3, 5]].flatMap(([wide, deep]) => ['loft', 'wood'].map(kind => ({ kind, name: `${kind} ${wide}x${deep}`, ...garages.build({ duration: 6,
    points: Array.from({ length: 60 }, (_, i) => ({ t: i / 10, x: Math.cos(i / 9.5) * wide, z: Math.sin(i / 9.5) * deep, heading: 0 })) }, kind) })));
})();
const spotOn = ({ at: [x, z], turn }, a, b) => [x + a * Math.cos(turn) - b * Math.sin(turn), z + a * Math.sin(turn) + b * Math.cos(turn)];

test('the things of the pit are light, and of sound faces', () => {
  // Three boxes, a can and two transmitters, 432 triangles, made room for them.
  const added = pit.faces.length + onSofa.faces.length - 432;
  assert.ok(added <= 500, `${added} triangles more`);
  for (const { corners, normals } of [...pit.faces, ...onSofa.faces]) {
    assert.ok(corners.flat().every(Number.isFinite));
    for (const n of normals) assert.ok(Math.abs(Math.hypot(...n) - 1) < 1e-6);
  }
});

test('the things of the pit stand on its rug, clear of its word and the place of the mat', () => {
  let low = Infinity;
  for (const { corners } of pit.faces) for (const [x, y, z] of corners) {
    low = Math.min(low, y);
    // The second car waits from 3.2 on, and the mat begins at 4.05.
    assert.ok(x > -rug.half && x < 3.2 && z > rug.from && z < rug.to, `${[x, z]}`);
    // Where PIT is written, as the picture of the rug has it.
    assert.ok(x < 2 || x > 2.8 || z < 6.55 || z > 6.92, `${[x, z]} is on the word`);
    assert.ok(y >= rug.y - 1e-6);
  }
  assert.ok(Math.abs(low - rug.y) < 1e-6);
});

test('the things of the pit keep clear of each other', () => {
  // What each covers of the rug, as points: the outlines of the boxes and the vise, the lengths of the drivers, the
  // tires that lie, and the foot of the transmitter.
  const outline = (thing, wide, deep) => [-1, -.5, 0, .5, 1].flatMap(k => [[k, 1], [k, -1], [1, k], [-1, k]]).map(([a, b]) => spotOn(thing, a * wide, b * deep));
  const things = [
    ...boxes.map(thing => outline(thing, box.half + .006, box.half + .016)), outline(vise, .18, .125),
    ...drivers.map(({ from, turn }) => Array.from({ length: 14 }, (_, i) => spotOn({ at: from, turn }, i * .62 / 13, 0))),
    ...[tires[0], tires[2]].map(({ from: [x, , z] }) => Array.from({ length: 12 }, (_, i) => [x + Math.cos(i * Math.PI / 6) * tire.radius, z + Math.sin(i * Math.PI / 6) * tire.radius])),
    outline(sender, .4, .18),
  ];
  const inside = ([x, z], thing, wide, deep) => { const dx = x - thing.at[0], dz = z - thing.at[1], c = Math.cos(thing.turn), s = Math.sin(thing.turn); return Math.abs(dx * c + dz * s) < wide && Math.abs(dz * c - dx * s) < deep; };
  things.forEach((points, i) => things.forEach((others, k) => {
    if (i >= k) return;
    assert.ok(Math.min(...points.flatMap(([x, z]) => others.map(([a, b]) => Math.hypot(x - a, z - b)))) > .05, `${i} and ${k} touch`);
  }));
  boxes.forEach((thing, i) => things.forEach((points, k) => { if (i !== k) assert.ok(!points.some(point => inside(point, thing, box.half + .03, box.half + .03)), `${k} is in box ${i}`); }));
});

// The things as they were put together: faces that share a corner are of one part.
function partsOf(faces) {
  const parts = [], at = new Map();
  for (const face of faces) {
    const keys = face.corners.map(p => p.map(value => Math.round(value * 1e5)).join()), found = [...new Set(keys.map(key => at.get(key)).filter(Boolean))];
    const part = found[0] ?? { faces: [], keys: [] };
    if (!found.length) parts.push(part);
    for (const other of found.slice(1)) { part.faces.push(...other.faces); part.keys.push(...other.keys); parts.splice(parts.indexOf(other), 1); }
    part.faces.push(face); part.keys.push(...keys);
    for (const key of part.keys) at.set(key, part);
  }
  return parts.map(({ faces }) => faces);
}

test('every face of a thing looks out of it, for the light falls on the side it looks to', () => {
  const less = (a, b) => a.map((value, k) => value - b[k]), dot = (a, b) => a.reduce((sum, value, k) => sum + value * b[k], 0), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const flat = ({ corners: [a, b, c] }) => { const n = cross(less(b, a), less(c, a)), long = Math.hypot(...n); return n.map(value => value / long); };
  const off = (p, n, far) => p.map((value, k) => value + n[k] * far);
  for (const [name, { faces }] of Object.entries({ pit, onSofa })) {
    const parts = partsOf(faces);
    assert.ok(parts.length >= (name === 'pit' ? 30 : 9), `${name}: ${parts.length} parts`);
    for (const part of parts) {
      const points = part.flatMap(({ corners }) => corners), middle = [0, 1, 2].map(k => (Math.min(...points.map(p => p[k])) + Math.max(...points.map(p => p[k]))) / 2);
      const level = part.every(face => Math.abs(dot(flat(face), less(face.corners[0], middle))) < 1e-6);
      for (const face of part) {
        const g = flat(face), n = dot(g, face.normals[0]) < 0 ? g.map(value => -value) : g, center = [0, 1, 2].map(k => face.corners.reduce((sum, p) => sum + p[k], 0) / 3);
        const what = `${name}: ${face.group} at ${center.map(value => value.toFixed(3))} looks to ${n.map(value => value.toFixed(2))}`;
        for (const normal of face.normals) assert.ok(dot(normal, n) > 0, what);
        const meets = (way, far, among) => hiddenFrom(off(center, n, way * 1e-5), [off(center, n, way * far)], among) > 0;
        // A picture or a panel has what it is stuck on, which lies the same way, right behind it. Of anything else the middle lies behind, but for a
        // lip or a hollow: nothing of the part is before that, and more of it behind.
        if (level) { const along = faces.filter(other => Math.abs(dot(flat(other), n)) > .999); assert.ok(meets(-1, .005, along) && !meets(1, .005, along), what); }
        else assert.ok(dot(n, less(center, middle)) > 0 || !meets(1, 2, part) && meets(-1, 2, part), what);
      }
    }
  }
});

test('a logo lies whole, unbent and the right way round on the flat of its lid, and nothing stands over it', () => {
  // The box with the orange tray is of MRD, and the one with the green of enjoy smile Co.
  assert.deepEqual([...boxes.map(({ logo }) => logo)], ['stickMrdOrange', 'stickBall']);
  boxes.forEach(({ trays: { loft } }, i) => { const [r, g] = bytes(loft); assert.equal(r > g, i === 0); });
  for (const { at: [x, z], turn, logo, wide } of boxes) {
    const [, , w, h] = garageLogos[logo], [u0, v0, u1, v1] = pit.art[logo], own = pit.faces.filter(({ group, uvs }) => group === 'art' && uvs.every(([u, v]) => u >= u0 - 1e-9 && u <= u1 + 1e-9 && v >= v0 - 1e-9 && v <= v1 + 1e-9));
    assert.equal(own.length, 2, logo);
    const spots = own.flatMap(({ corners }) => corners).map(([a, y, b]) => [(a - x) * Math.cos(turn) + (b - z) * Math.sin(turn), y, (b - z) * Math.cos(turn) - (a - x) * Math.sin(turn)]);
    for (const [a, , b] of spots) assert.ok(Math.max(Math.abs(a), Math.abs(b)) < box.top - .01, `${logo} passes the flat of the lid`);
    const long = axis => Math.max(...spots.map(spot => spot[axis])) - Math.min(...spots.map(spot => spot[axis]));
    assert.ok(Math.abs(long(0) / long(2) - w / h) < 1e-6 && Math.abs(long(0) - wide) < 1e-9, logo);
    // To someone who comes from the course, left is the left of the picture, and near is its foot.
    own.flatMap(({ uvs }) => uvs).forEach(([u, v], i) => {
      assert.equal(Math.abs(u - u0) < 1e-9, spots[i][0] < 0, `${logo} is mirrored`);
      assert.equal(Math.abs(v - v1) < 1e-9, spots[i][2] > 0, `${logo} is upside down`);
    });
    const level = spots[0][1];
    for (const { corners } of pit.faces) for (const [a, y, b] of corners) assert.ok(y <= level + 1e-9 || Math.hypot(a - x, b - z) > .2, `${logo} is covered`);
  }
});

test('the pictures of the wheels have places of their own on the sheet of the garage', () => {
  for (const { name, places } of builtRooms()) {
    const same = (a, b) => a.every((value, i) => value === b[i]), own = Object.values(pictures);
    // The rug of the pit and the interactive mat are among the pictures that were painted, so all of them were noted.
    for (const place of [...own, [1120, 660, 900, 200], [1500, 1520, 528, 350]]) assert.equal(places.filter(other => same(place, other)).length, 1, `${name} ${place}`);
    for (const place of own) for (const other of places) {
      const [x, y, w, h] = place, [a, b, c, d] = other;
      assert.ok(same(place, other) || x + w <= a || a + c <= x || y + h <= b || b + d <= y, `${name} ${place} and ${other}`);
    }
  }
});

test('in either garage the things lie in the pit and on the sofa once, and nothing of the old ones is left', () => {
  for (const { kind, name, faces } of builtRooms()) {
    const pitNow = built(kit => furnishReplayPit(kit, 0, kind)).faces, middle = ({ corners }) => [0, 1, 2].map(k => corners.reduce((sum, p) => sum + p[k], 0) / 3);
    const count = (list, [x, z], reach, color, low = rug.y, high = 1) => list.filter(face => {
      const [a, y, b] = middle(face);
      return y > low && y < high && Math.hypot(a - x, b - z) < reach && (!color || face.color.every((value, i) => value === bytes(color)[i]));
    }).length;
    // By where each stands and a color only it has there.
    for (const { at, trays } of boxes) assert.ok(count(faces, at, .2, whites[kind]) >= 8 && count(faces, at, .2, trays[kind]) >= 8, `${name}: a box for cells`);
    assert.ok(count(faces, spotOn(vise, .15, 0), .07, '#c9281f') > 10, `${name}: the vise`);
    for (const { from, turn } of drivers) assert.ok(count(faces, spotOn({ at: from, turn }, .16, 0), .2, '#6cc22f') > 10, `${name}: a driver`);
    for (const { from: [x, y, z] } of tires) assert.ok(count(faces, [x, z], .09, '#1b1c1e', y - .06, y + tire.wide + .03) >= 24, `${name}: a tire`);
    assert.ok(count(faces, sender.at, .4, colors[kind].rim) >= 28, `${name}: the wheel in the pit`);
    assert.ok(count(faces, [5.7, 3.5], .6, colors[kind].rim, 2.4, 3) >= 28, `${name}: the wheel on the sofa`);
    const [u, v, wide, high] = pictures.steer.map(value => value / 2048), spokes = ([x, z], reach) => faces.filter(face => face.uvs.every(([a, b]) => a > u && a < u + wide && b > v && b < v + high) && Math.hypot(middle(face)[0] - x, middle(face)[2] - z) < reach).length;
    assert.deepEqual([spokes(sender.at, .4), spokes([5.7, 3.5], .6)], [12, 12], `${name}: the spokes of both wheels`);
    // Nothing else stands on the rug there, and nothing stands there twice. Farther down are the wheels of the owner's car.
    const within = face => { const [x, y, z] = middle(face); return y > rug.y + .001 && y < 1.2 && x > .8 && x < 3.2 && z > rug.from && z < rug.to; };
    assert.equal(faces.filter(within).length, pitNow.filter(within).length, `${name}: more or less lies in the pit than belongs there`);
    // The silver lid of a can would tell of one anywhere else on the rug.
    assert.equal(faces.filter(face => { const [x, y, z] = middle(face); return Math.abs(x) < rug.half && y > .1 && y < 1 && z > rug.from && z < rug.to && face.color.join() === bytes('#c9cac8').join(); }).length, 0, `${name}: a can`);
    // The old transmitters, by the colors of their bodies and rings, and their aerials.
    for (const color of ['#17191b', '#202325', '#2a2d30', '#b9b9b4']) {
      assert.equal(count(faces, sender.at, .6, color, .031, 1.2), 0, `${name}: ${color} in the pit`);
      assert.equal(count(faces, [5.8, 3.4], .9, color, 2.38, 3.4), 0, `${name}: ${color} on the sofa`);
    }
  }
});

test('the transmitter on the sofa lies on the cushion', () => {
  for (const { name, faces } of builtRooms()) {
    // The cushion beside it, and the lowest of its black body.
    assert.equal(hiddenFrom([5.3, 2.38, 3.9], [[5.3, 2.345, 3.9]], faces), 1, `${name}: the cushion`);
    const low = Math.min(...faces.filter(({ color, corners }) => color.join() === bytes('#1f2023').join() && corners.every(([x, y, z]) => y > 1.8 && Math.hypot(x - 5.8, z - 3.4) < 1)).flatMap(({ corners }) => corners.map(([, y]) => y)));
    assert.ok(Math.abs(low - 2.36) < .01, `${name}: ${low}`);
  }
});

test('from the sofa both logos in the pit are seen whole', () => {
  for (const { name, seat, faces } of builtRooms()) for (const thing of boxes) {
    const [, , w, h] = garageLogos[thing.logo], deep = thing.wide * h / w, spots = [];
    for (let i = 0; i <= 12; i++) for (let k = 0; k <= 12; k++) {
      const a = i / 12 - .5, b = k / 12 - .5;
      if (thing.logo === 'stickBall' && Math.hypot(a, b) > .5) continue;
      const [x, z] = spotOn(thing, a * thing.wide, b * deep);
      spots.push([x, rug.y + box.tall + .003, z]);
    }
    assert.equal(hiddenFrom(seat, spots, faces), 0, `${name}: ${thing.logo}`);
  }
});

test('what is built after the pit looks as it did before there was anything new in it', () => {
  // The chance that colors a room is drawn in turn, so whoever takes more or less of it in the pit changes what comes
  // after. This is the far corner beyond the sofa, as it was in v0.4.2. Who changes that corner itself works these out anew.
  const known = { 'loft 5x3': 'd9ae7457b4d80b6b', 'wood 5x3': 'f2fc9ae1463786aa', 'loft 3x5': '40cbd16cd2f0e035', 'wood 3x5': 'dc2a9421fc0547e4' };
  for (const { name, faces } of builtRooms()) {
    const far = faces.filter(({ corners }) => corners.every(([x]) => x > 13)).map(({ uvs, color }) => [...uvs.flat().map(value => Math.round(value * 1000)), ...color].join());
    assert.ok(far.length > 500, name);
    assert.equal(createHash('sha256').update(far.join('\n')).digest('hex').slice(0, 16), known[name], name);
  }
});
