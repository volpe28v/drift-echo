import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { runInNewContext } from '../test-support/page-context.mjs';
import { hiddenFrom, openGarages } from '../test-support/garage-room.mjs';
import { readPageScripts } from '../test-support/page-scripts.mjs';

const { furnishReplayPit, addReplaySofaSender, boxes, box, drivers, vise, tires, tire, pictures, colors, whites, garageLogos, sender } = runInNewContext(
  readPageScripts('replay-cabin-logos.js', 'replay-logos.js', 'replay-room-pit.js', 'replay-garage.js') + `
  ({ furnishReplayPit, addReplaySofaSender, boxes: replayPitBoxes, box: replayPitBox, drivers: replayPitDrivers, vise: replayPitVise, tires: replayPitTires(), tire: replayPitTire,
    pictures: replayPitPictures, colors: replayPitColors, whites: replayPitWhites, garageLogos: replayGarageLogos, sender: replayPitSender })`, { document: {} });
const bytes = color => [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));

// Notes the triangles instead of drawing them.
function built(build) {
  const faces = [], art = Object.fromEntries(Object.entries({ ...garageLogos, ...pictures }).map(([name, [x, y, w, h]]) => [name, [x / 2048, y / 2048, (x + w) / 2048, (y + h) / 2048]]));
  const tri = (group, corners, normals, uvs) => faces.push({ group, corners, normals, uvs });
  const shadows = [];
  const quad = (group, a, b, c, d, n, [u0, v0, u1, v1]) => { tri(group, [a, b, c], [n], [[u0, v0], [u1, v0], [u1, v1]]); tri(group, [a, c, d], [n], [[u0, v0], [u1, v1], [u0, v1]]); };
  build({ tri, quad, art, shadow: (x, z, wide, deep, dark, rug) => shadows.push({ x, z, wide, deep, dark, rug }), hex: color => bytes(color).map(value => value / 255) });
  return { faces, art, shadows };
}
// Where the mat is first laid, and where it is when it gave way to the wall as far as it can. Between them is where the
// transmitter and the drivers change places. Told from the middle of the mat.
const laid = { first: 6.2, before: 5.6, after: 5.55, last: 5.1 };
const pitAt = (depth, kind = 'loft') => built(kit => furnishReplayPit(kit, [0, depth], kind)), about = depth => ({ corners, ...face }) => ({ ...face, corners: corners.map(([x, y, z]) => [x, y, z - depth]) });
const pits = Object.fromEntries(Object.entries(laid).map(([name, depth]) => [name, { ...pitAt(depth), faces: pitAt(depth).faces.map(about(depth)) }])), pit = pits.first;
// Where replay-garage.js puts it down: the sofa stands at 5.6.
const onSofa = built(kit => addReplaySofaSender(kit, [5.52, 2.36, 3.3], colors.loft.rim));

// Real rooms, built once: a wide course with the mat where it is first laid, and a long one with the mat at the wall, in
// both garages.
let rooms;
const builtRooms = () => rooms ??= (() => {
  const garages = openGarages();
  return [[5, 3], [3, 5]].flatMap(([wide, deep]) => ['loft', 'wood'].map(kind => ({ kind, name: `${kind} ${wide}x${deep}`, ...garages.build({ duration: 6,
    points: Array.from({ length: 60 }, (_, i) => ({ t: i / 10, x: Math.cos(i / 9.5) * wide, z: Math.sin(i / 9.5) * deep, heading: 0 })) }, kind, wide === 5 ? 0 : 99) })));
})();
const spotOn = ({ at: [x, z], turn }, a, b) => [x + a * Math.cos(turn) - b * Math.sin(turn), z + a * Math.sin(turn) + b * Math.cos(turn)];

test('the things of the pit are light, and of sound faces', () => {
  // Three boxes, a can, two transmitters and a rug, 464 triangles, made room for them and the dark under them.
  const added = pit.faces.length + pit.shadows.reduce((sum, { z, deep }) => sum + (z - deep / 2 < 5.2 && z + deep / 2 > 5.2 ? 4 : 2), 0) + onSofa.faces.length - 464;
  assert.ok(added <= 495, `${added} triangles more`);
  for (const { corners, normals } of [...pit.faces, ...onSofa.faces]) {
    assert.ok(corners.flat().every(Number.isFinite));
    for (const n of normals) assert.ok(Math.abs(Math.hypot(...n) - 1) < 1e-6);
  }
});

test('the things of the pit stand about the mat, not on it, before it or where the second car and the drone wait', () => {
  for (const [name, { faces }] of Object.entries(pits)) {
    let low = Infinity;
    for (const { corners } of faces) for (const [x, y, z] of corners) {
      low = Math.min(low, y);
      assert.ok(Math.abs(x) > .8 || z < -.53, `${name}: ${[x, y, z]} is over the mat or before it`);
      // The second car is 1.42 to the side, with a half of .18 or so. The rotors of the drone turn about 1.3 along and .4 to
      // either side, .27 wide.
      assert.ok(x > (z > -.45 ? -1.24 : -1.42) && x < 1.15 && z > -1.2 && z < .7, `${name}: ${[x, y, z]}`);
    }
    // A car is drawn over the room, so what is high would show through the one that waits. At the wall the arm of the sofa is
    // before both.
    if (name === 'first') assert.ok(faces.every(({ corners }) => corners.every(([x, y]) => y < .1 || x > -.9)), 'something high is by the second car');
    // Only low things lie under the rotors, wherever the drone is by the mat.
    assert.ok(faces.every(({ corners }) => corners.every(([x, y]) => y < .3 || x < 1)), `${name}: something is in the way of the drone`);
    // On the bare floor, or at the wall on the rug of the sofa, which is .02 thick.
    assert.ok(Math.abs(low - (name === 'first' ? 0 : .022)) < 1e-6, `${name}: ${low}`);
    // The front of the sofa hangs over the floor as far as 4.3.
    assert.ok(faces.every(({ corners }) => corners.every(([, y, z]) => y < .4 || z + laid[name] > 4.3)), `${name}: something stands in the sofa`);
    assert.ok(faces.every(({ corners }) => corners.every(([, y, z]) => y > .02 || z + laid[name] > 5.2)), `${name}: something is sunk in the rug of the sofa`);
  }
});

test('where the mat gives way to the wall, the transmitter and the drivers change places', () => {
  // Behind the mat, or at its low end.
  const at = depth => [sender(depth).at, ...drivers(depth).map(({ from, turn }) => spotOn({ at: from, turn }, .31, 0))].map(([x, z]) => z < -.6 ? 'behind' : x < -.8 && 'end');
  for (const name of ['first', 'before']) assert.deepEqual(at(laid[name]), ['behind', 'end', 'end'], name);
  for (const name of ['after', 'last']) assert.deepEqual(at(laid[name]), ['end', 'behind', 'behind'], name);
});

test('the dark lies right under each thing, and is told how far out the rug of the sofa lies', () => {
  for (const [name, { shadows }] of Object.entries(pits)) {
    const depth = laid[name];
    // The middle of each thing that stands or lies there, and points of its foot.
    const foot = (thing, wide, deep) => [thing.at, ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => spotOn(thing, a * wide, b * deep))];
    const things = [...boxes.map(thing => foot(thing, box.half, box.half)), foot(vise, .18, .125), foot({ at: spotOn(sender(depth), .09, 0), turn: sender(depth).turn }, .31, .18),
      ...drivers(depth).map(({ from, turn }) => [.31, 0, .62].map(far => spotOn({ at: from, turn }, far, 0))), ...[tires[0], tires[2]].map(({ from: [x, , z] }) => foot({ at: [x, z], turn: 0 }, tire.radius * .7, tire.radius * .7))];
    assert.equal(shadows.length, things.length, name);
    const left = [...shadows];
    things.forEach((points, i) => {
      const [x, z] = points[0], k = left.findIndex(shade => Math.hypot(shade.x - x, shade.z - depth - z) < .1);
      assert.ok(k >= 0, `${name}: nothing dark under ${i}`);
      const [shade] = left.splice(k, 1);
      for (const [a, b] of points) assert.ok(Math.abs(a - shade.x) < shade.wide / 2 && Math.abs(b + depth - shade.z) < shade.deep / 2, `${name}: ${i} reaches out of its dark`);
      assert.ok(shade.dark > .5, name);
      assert.equal(shade.rug, 5.2, name);
    });
  }
});

function apart(things) {
  const inside = ([x, z], thing, wide, deep) => { const dx = x - thing.at[0], dz = z - thing.at[1], c = Math.cos(thing.turn), s = Math.sin(thing.turn); return Math.abs(dx * c + dz * s) < wide && Math.abs(dz * c - dx * s) < deep; };
  things.forEach((points, i) => things.forEach((others, k) => {
    if (i >= k) return;
    assert.ok(Math.min(...points.flatMap(([x, z]) => others.map(([a, b]) => Math.hypot(x - a, z - b)))) > .05, `${i} and ${k} touch`);
  }));
  boxes.forEach((thing, i) => things.forEach((points, k) => { if (i !== k) assert.ok(!points.some(point => inside(point, thing, box.half + .03, box.half + .03)), `${k} is in box ${i}`); }));
}

test('the things of the pit keep clear of each other', () => {
  // What each covers of the floor, as points: the outlines of the boxes and the vise, the lengths of the drivers, the
  // tires that lie, and the foot of the transmitter.
  const outline = (thing, wide, deep) => [-1, -.5, 0, .5, 1].flatMap(k => [[k, 1], [k, -1], [1, k], [-1, k]]).map(([a, b]) => spotOn(thing, a * wide, b * deep));
  for (const depth of Object.values(laid)) apart([
    ...boxes.map(thing => outline(thing, box.half + .006, box.half + .016)), outline(vise, .18, .125),
    ...drivers(depth).map(({ from, turn }) => Array.from({ length: 14 }, (_, i) => spotOn({ at: from, turn }, i * .62 / 13, 0))),
    ...[tires[0], tires[2]].map(({ from: [x, , z] }) => Array.from({ length: 12 }, (_, i) => [x + Math.cos(i * Math.PI / 6) * tire.radius, z + Math.sin(i * Math.PI / 6) * tire.radius])),
    outline({ at: spotOn(sender(depth), .09, 0), turn: sender(depth).turn }, .31, .18),
  ]);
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
  for (const [name, { faces }] of Object.entries({ ...pits, onSofa })) {
    const parts = partsOf(faces);
    assert.ok(parts.length >= (name === 'onSofa' ? 9 : 30), `${name}: ${parts.length} parts`);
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
    // The mat is among the pictures that were painted, so all of them were noted, and the rug that was here is gone.
    assert.ok(!places.some(other => same([1120, 660, 900, 200], other)), name);
    for (const place of [...own, [1500, 1520, 528, 350]]) assert.equal(places.filter(other => same(place, other)).length, 1, `${name} ${place}`);
    for (const place of own) for (const other of places) {
      const [x, y, w, h] = place, [a, b, c, d] = other;
      assert.ok(same(place, other) || x + w <= a || a + c <= x || y + h <= b || b + d <= y, `${name} ${place} and ${other}`);
    }
  }
});

test('in either garage the things lie in the pit and on the sofa once, and nothing of the old ones is left', () => {
  for (const { kind, name, faces: all, mat: [along, , depth] } of builtRooms()) {
    assert.ok(Math.abs(depth - (name.endsWith('5x3') ? laid.first : laid.last)) < 1e-4, `${name}: the mat is at ${depth}`);
    // Told from the middle of the mat, as the things are. The sofa is at 5.6 less that.
    const pitNow = pitAt(depth, kind).faces.map(about(depth)), faces = all.map(({ corners, ...face }) => ({ ...face, corners: corners.map(([x, y, z]) => [x - along, y, z - depth]) })), held = sender(depth), cushion = [5.7 - along, 3.5 - depth], middle = ({ corners }) => [0, 1, 2].map(k => corners.reduce((sum, p) => sum + p[k], 0) / 3);
    const count = (list, [x, z], reach, color, low = 0, high = 1) => list.filter(face => {
      const [a, y, b] = middle(face);
      return y > low && y < high && Math.hypot(a - x, b - z) < reach && (!color || face.color.every((value, i) => value === bytes(color)[i]));
    }).length;
    // By where each stands and a color only it has there.
    for (const { at, trays } of boxes) assert.ok(count(faces, at, .2, whites[kind]) >= 8 && count(faces, at, .2, trays[kind]) >= 8, `${name}: a box for cells`);
    assert.ok(count(faces, spotOn(vise, .15, 0), .07, '#c9281f') > 10, `${name}: the vise`);
    for (const { from, turn } of drivers(depth)) assert.ok(count(faces, spotOn({ at: from, turn }, .16, 0), .2, '#6cc22f') > 10, `${name}: a driver`);
    for (const { from: [x, y, z] } of tires) assert.ok(count(faces, [x, z], .09, '#1b1c1e', y - .06, y + tire.wide + .05) >= 24, `${name}: a tire`);
    assert.ok(count(faces, held.at, .4, colors[kind].rim) >= 28, `${name}: the wheel in the pit`);
    assert.ok(count(faces, cushion, .6, colors[kind].rim, 2.4, 3) >= 28, `${name}: the wheel on the sofa`);
    const [u, v, wide, high] = pictures.steer.map(value => value / 2048), spokes = ([x, z], reach) => faces.filter(face => face.uvs.every(([a, b]) => a > u && a < u + wide && b > v && b < v + high) && Math.hypot(middle(face)[0] - x, middle(face)[2] - z) < reach).length;
    assert.deepEqual([spokes(held.at, .4), spokes(cushion, .6)], [12, 12], `${name}: the spokes of both wheels`);
    // Nothing else stands about the mat, and nothing stands there twice.
    const within = face => { const [x, y, z] = middle(face); return y > .028 && y < (x < .95 ? .9 : .34) && x > -1.24 && x < 1.16 && z > -1.2 && z + depth > 4.301 && z < .7 && (Math.abs(x) > .82 || z < -.55); };
    assert.equal(faces.filter(within).length, pitNow.filter(within).length, `${name}: more or less lies about the mat than belongs there`);
    // Where the rug and its things were, the floor is bare: all but the owner's car, which begins farther down.
    const old = faces.filter(face => { const [x, y, z] = middle(face); return y > .013 && y < 1 && x + along > .8 && x + along < 3.2 && z + depth > 5.5 && z + depth < 7.1; });
    assert.equal(old.length, 0, `${name}: something is left of the rug`);
    // The old transmitters, by the colors of their bodies and rings, and their aerials.
    for (const color of ['#17191b', '#202325', '#2a2d30', '#b9b9b4']) {
      assert.equal(count(faces, held.at, .6, color, .031, 1.2), 0, `${name}: ${color} in the pit`);
      assert.equal(count(faces, [5.8 - along, 3.4 - depth], .9, color, 2.38, 3.4), 0, `${name}: ${color} on the sofa`);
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

// Of the mats, by the places of their logos on a picture of 528 by 350: ours, that of enjoy smile Co. and that of MRD.
const matLogos = [[98, 52, 84, 18], [264, 39, 140, 22], [442, 52, 58, 24], [82, 290, 50, 50], [446, 290, 50, 50], [264, 131, 157, 157], [264, 241, 327, 50], [45, 164, 20, 126], [486, 164, 20, 94]].map(([x, y, wide, high]) => ({ logo: [x, y],
  spots: Array.from({ length: 45 }, (_, i) => [((x + (i % 9 / 8 - .5) * wide) / 528 - .5) * 1.6, .036, ((y + (Math.floor(i / 9) / 4 - .5) * high) / 350 - .5) * 1.06]) }));

test('nothing of the pit is before a logo of the mat for someone who walks up from the course', () => {
  // The eye of the one who walks is .34 up, and the garage is 6.1 / 4.4 as large as it is told.
  for (let x = -3; x <= 3; x += .5) for (let z = 1; z <= 4; z += .5) for (const { logo, spots } of matLogos) assert.equal(hiddenFrom([x, .34 * 4.4 / 6.1, z], spots, pit.faces), 0, `${logo} from ${[x, z]}`);
});

test('from the sofa no logo is cut by the things of the pit, neither theirs nor those of the mat', () => {
  // Where the mat had to give way to the wall, the arm of the sofa is before it and all that lies about it.
  for (const { name, seat, faces, mat: [along, , depth] } of builtRooms().filter(({ mat }) => mat[2] > 6)) {
    // The lids are behind the arm of the sofa as a whole.
    for (const thing of boxes) {
      const [, , w, h] = garageLogos[thing.logo], deep = thing.wide * h / w, spots = [];
      for (let i = 0; i <= 12; i++) for (let k = 0; k <= 12; k++) {
        const [x, z] = spotOn(thing, (i / 12 - .5) * thing.wide, (k / 12 - .5) * deep);
        spots.push([along + x, box.tall + .003, depth + z]);
      }
      assert.equal(hiddenFrom(seat, spots, faces), spots.length, `${name}: ${thing.logo}`);
    }
    const own = pitAt(depth).faces.map(({ corners }) => ({ corners: corners.map(([x, y, z]) => [x + along, y, z]) }));
    for (const { logo, spots } of matLogos) assert.equal(hiddenFrom(seat, spots.map(([x, y, z]) => [along + x, y, depth + z]), own), 0, `${name}: the logo at ${logo} of a mat`);
  }
});

test('the dark on the rug of the sofa is drawn after the rug, and that before the rug lies on the bare floor', () => {
  for (const { name, faces, mat: [along, , depth], order } of builtRooms()) {
    const flat = (y, from, to) => faces.filter(({ corners }) => corners.every(([a, up, b]) => Math.abs(up - y) < 1e-3 && a > along - from && a < along + to && b < depth + 1));
    const over = flat(.024, 1.6, 1.4), before = flat(.012, 1.6, 1.4), rug = flat(.02, 9, 9), after = Math.max(...rug.map(({ part }) => order.indexOf(part)));
    assert.ok(rug.length && after >= 0, name);
    // Where the mat is first laid, that of the drivers and the tires is all on the bare floor.
    assert.equal(over.length, depth > 6 ? 8 : 16, name);
    if (depth > 6) assert.equal(before.length, 16, name);
    for (const { part, corners } of over) {
      assert.ok(order.indexOf(part) > after, `${name}: the rug is drawn over the dark`);
      assert.ok(corners.every(([, , z]) => z < 5.2 + 1e-4), `${name}: the dark hangs over the floor`);
    }
    for (const { corners } of before) assert.ok(corners.every(([, , z]) => z > 5.2 - 1e-4), `${name}: the dark is under the rug`);
    // Both together are one picture: it is as dark at the edge of the rug on either side.
    const at = faces => faces.flatMap(({ corners, uvs }) => corners.flatMap(([a, , z], k) => Math.abs(z - 5.2) < 1e-4 ? [`${a.toFixed(3)} ${uvs[k][1].toFixed(3)}`] : []));
    if (depth > 6) assert.deepEqual([...new Set(at(over))].sort(), [...new Set(at(before))].sort(), name);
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
