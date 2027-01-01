import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { readPageScripts } from '../test-support/page-scripts.mjs';

const [page, words] = await Promise.all(['index.html', 'i18n.js'].map(name => readFile(new URL(`../src/${name}`, import.meta.url), 'utf8')));
const app = runInNewContext(`${readPageScripts('replay-car-model.js', 'replay-car-types.js', 'replay-livery.js', 'replay-car-finish.js', 'replay-cabin-logos.js',
  'replay-logos.js', 'replay-racing.js', 'replay-cabin.js', 'replay-car.js')}
({ replayCarTypes, replayCarOf, readLiveryMesh, findReplayWing, planRacingLogos, replayRacingDesigns, stuff: replayCarStuff })`, { atob, btoa });
const { stuff } = app, car = app.replayCarTypes.dds28, cell = .002;

// What is seen of a car straight from one side: the kind of the nearest face in each cell, by how far across and how high it is.
const sides = { front: ([x, y, z]) => [z, y, x], back: ([x, y, z]) => [z, y, -x], right: ([x, y, z]) => [x, y, z], left: ([x, y, z]) => [x, y, -z], top: ([x, y, z]) => [x, z, y] };
function seenFrom(model, side) {
  const cells = new Map();
  for (const { kind, corners } of app.readLiveryMesh(model)) {
    const [a, b, c] = Array.from(corners, sides[side]), area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < 1e-10) continue;
    const range = axis => [Math.ceil(Math.min(a[axis], b[axis], c[axis]) / cell), Math.floor(Math.max(a[axis], b[axis], c[axis]) / cell)];
    const [[x0, x1], [y0, y1]] = [range(0), range(1)];
    for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) {
      const [x, y] = [i * cell, j * cell], v = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / area, w = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area;
      if (v < 0 || w < 0 || v + w > 1) continue;
      const near = a[2] + (b[2] - a[2]) * v + (c[2] - a[2]) * w, key = i + ',' + j;
      if (!(cells.get(key)?.near >= near)) cells.set(key, { x, y, near, kind });
    }
  }
  return [...cells.values()];
}

test('the DDS28 can be chosen on the page, by one name in both languages', () => {
  assert.match(page, /<option value="dds28" data-i18n="replayDds28">DDS28<\/option>/);
  for (const key of ['replayDds28', 'carTab_dds28']) assert.match(words, new RegExp(`${key}: \\["DDS28", "DDS28"\\]`));
});

const narrow = app.replayCarTypes.dds28Stock, painted = [stuff.paint, stuff.bare];
const seenSides = new Map(), sideOf = (model, side) => { const key = (model === car ? '' : 'narrow ') + side; if (!seenSides.has(key)) seenSides.set(key, seenFrom(model, side)); return seenSides.get(key); };
// How far out the body is at a wheel, over the tire, where the edge of the wing is.
const wingAt = (model, axle) => Math.max(...sideOf(model, 'right').filter(({ x, y, kind }) => painted.includes(kind) && Math.abs(x - axle) < .05 && y > .10 && y < .19).map(({ near }) => near));

test('without its kit the DDS28 is narrow, and its wheels stand closer together within its wings', () => {
  assert.ok(narrow.track < car.track - .010 && narrow.track > car.track * .85);
  for (const axle of [car.axles.front, car.axles.rear]) {
    const [slim, wide] = [narrow, car].map(model => wingAt(model, axle));
    assert.ok(slim < wide - .010 && slim > wide * .85, `${axle} ${slim} ${wide}`);
  }
  // No tire stands out of the wing over it: what is farthest out over the height of the wheel is paint.
  for (const model of [narrow, car]) for (const axle of [model.axles.front, model.axles.rear]) {
    const tire = Math.max(...app.readLiveryMesh(model).filter(({ kind }) => kind === stuff.tire).flatMap(({ corners }) => [...corners]).filter(([x, y]) => Math.abs(x - axle) < .03 && y > .09).map(([, , z]) => z));
    assert.ok(!(tire > wingAt(model, axle)), `${axle} ${tire}`);
  }
});

test('nothing is bolted on to the narrow one, and it has no wing of its own', () => {
  // The bolts go round each wheel, out in the fender.
  const bolts = model => sideOf(model, 'right').filter(({ kind, x, y }) => kind === stuff.gear && y > .06 && [model.axles.front, model.axles.rear].some(axle => { const far = Math.hypot(x - axle, y - model.wheelRadius); return far > model.wheelRadius * 1.1 && far < model.wheelRadius * 1.5; })).length;
  assert.ok(bolts(car) > 3 && bolts(narrow) === 0, `${bolts(car)} ${bolts(narrow)}`);
  assert.ok(car.bolted && !narrow.bolted);
  const wing = (kit, kind) => { const model = app.replayCarOf('dds28', kit, kind); return app.findReplayWing(app.readLiveryMesh(model), model).length; };
  assert.ok(wing('aero', 'own') > 0 && wing('stock', 'gt3d') > 0);
  assert.equal(wing('stock', 'own'), 0);
});

test('the bonnet, its lamps and its cabin are the same on both', () => {
  // What is seen there is of one kind and lies at one place on both, but for a hair where the faces are divided in another way.
  const same = (side, [left, right, low, high]) => {
    const [a, b] = [car, narrow].map(model => new Map(sideOf(model, side).filter(({ x, y }) => x > left && x < right && y > low && y < high).map(one => [`${one.x},${one.y}`, one])));
    const other = [...a].filter(([at, { kind, near }]) => b.get(at)?.kind !== kind || Math.abs(b.get(at).near - near) > .002);
    assert.ok(a.size > 100 && other.length < a.size * .01, `${side} ${other.length} of ${a.size}`);
  };
  same('top', [.172, .440, -.120, .120]);
  same('top', [-.20, .14, -.12, .12]);
  same('front', [-.150, .150, .105, .128]);
  same('back', [-.150, .150, .150, .180]);
});

test('its wing is black, nearly as broad as the car, and stands over its roof', () => {
  const faces = app.readLiveryMesh(car), wing = app.findReplayWing(faces, car), points = list => list.flatMap(({ corners }) => [...corners]);
  const most = (list, axis) => Math.max(...points(list).map(point => point[axis])), rest = faces.filter(face => !wing.includes(face));
  assert.ok(wing.length && wing.every(({ kind }) => kind === stuff.gear));
  assert.ok(most(wing, 2) > most(rest, 2) * .85);
  assert.ok(most(wing, 1) > most(rest, 1));
});

test('its lamps and the slot between them are where the drawings have them', () => {
  const share = (side, kind, [left, right, low, high]) => {
    const cells = seenFrom(car, side).filter(({ x, y }) => x > left && x < right && y > low && y < high);
    return cells.filter(cell => [kind].flat().includes(cell.kind)).length / cells.length;
  };
  for (const way of [[.08, .15], [-.15, -.08]]) {
    // Dark lenses, with small lights in them.
    const light = share('front', stuff.headlight, [...way, .108, .126]), lens = share('front', [stuff.trim, stuff.headlight, stuff.plate], [...way, .108, .126]);
    assert.ok(light > .05 && light < .25 && lens > .9, `${light} ${lens}`);
    assert.ok(share('back', stuff.taillight, [...way, .158, .172]) > .7);
  }
  assert.ok(share('front', [stuff.trim, stuff.gear], [-.055, .055, .103, .121]) > .9);
  // The bonnet between them and the windscreen is nothing but paint.
  assert.equal(share('top', stuff.paint, [.190, .400, -.120, .120]), 1);
});

test('the lip of its bonnet stands out over the lamps and the slot, which lie in the dark under it', () => {
  const cells = seenFrom(car, 'front'), body = [stuff.paint, stuff.bare];
  for (const at of [0, .03, .06, .09, .12, -.06, -.12]) {
    const column = cells.filter(({ x, y }) => Math.abs(x - at) < cell / 2 && y > .104 && y < .130), lip = column.filter(({ y, kind }) => y > .120 && body.includes(kind)), under = column.filter(({ y, kind }) => y < .120 && !body.includes(kind));
    assert.ok(lip.length && under.length > 3, `${at}`);
    assert.ok(Math.max(...lip.map(({ near }) => near)) > Math.max(...under.slice(-3).map(({ near }) => near)) + .002, `${at}`);
  }
});

test('the side of its front bumper leans forward from its foot to the beak, and the beak leans on forward downward', () => {
  const side = seenFrom(car, 'right').filter(({ near, kind }) => near > .15 && [stuff.paint, stuff.bare].includes(kind)), edge = high => Math.max(...side.filter(({ y }) => Math.abs(y - high) < cell / 2).map(({ x }) => x));
  const lean = Math.atan2(edge(.076) - edge(.048), .028) * 180 / Math.PI;
  assert.ok(lean > 18 && lean < 28, `${lean}`);
  const front = seenFrom(car, 'front').filter(({ x }) => Math.abs(x - .02) < cell / 2), beak = high => front.find(({ y }) => Math.abs(y - high) < cell / 2).near;
  assert.ok(beak(.086) > beak(.094) + .001);
});

for (const [name, model] of [['wide', car], ['narrow', narrow]]) test(`a crease and a ledge rise along the door of the ${name} one to the rear, as edges in the paint`, () => {
  const faces = app.readLiveryMesh(model).filter(({ kind }) => kind === stuff.paint);
  // How far out the door is at a place.
  const out = (x, y) => {
    for (const { corners } of faces) {
      const [a, b, c] = Array.from(corners), area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (Math.min(a[2], b[2], c[2]) < .15 || Math.abs(area) < 1e-10) continue;
      const v = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / area, w = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area;
      if (v >= 0 && w >= 0 && v + w <= 1) return a[2] + (b[2] - a[2]) * v + (c[2] - a[2]) * w;
    }
    return NaN;
  };
  const places = [.100, 0, -.100], found = places.map(x => {
    const column = Array.from({ length: 105 }, (_, i) => [.056 + i * .001, out(x, .056 + i * .001)]), most = rows => rows.reduce((best, row) => row[1] > best[1] ? row : best);
    const low = column.filter(([up]) => up < .095), crease = most(column.filter(([up]) => up > .125)), ledge = most(low.filter(([up]) => up < .083));
    const over = Math.min(...column.filter(([up]) => up > ledge[0] && up < ledge[0] + .012).map(([, z]) => z));
    return { crease: crease[0], ledge: ledge[0], deep: ledge[1] - over, under: ledge[1] - column[0][1] };
  });
  for (const name of ['crease', 'ledge']) assert.ok(found[0][name] < found[1][name] && found[1][name] < found[2][name], `${name} ${found.map(one => one[name])}`);
  for (const { deep, under } of found) assert.ok(deep > .002 && under > .001, `${deep} ${under}`);
});

test('no logo on its side lies across the edges of its door, or across those of the bumper of the narrow one', () => {
  const edges = car.seams.folds.slice(1);
  // The step over the diffuser, as the faces have it, and the upper edge of the door as it runs on behind the door.
  const corner = [[[-.383, .0910], [-.430, .1060], [-.466, .1060]], [[-.1408, .1638], [-.1900, .1620]]];
  // The edges of the door are told to the painter: with none of them told, nothing below would be looked at.
  assert.equal(edges.length, 2);
  for (const design of Object.values(app.replayRacingDesigns)) for (const [kit, lines] of [['aero', edges], ['stock', [...edges, ...corner]]]) {
    const logos = app.planRacingLogos(app.replayCarOf('dds28', kit, 'own'), null, design.above).logos.filter(({ on }) => on === 'side');
    assert.ok(logos.some(({ role }) => role === 'door'));
    for (const { x, y, wide, tall } of logos) for (const line of lines) for (let i = 1; i < line.length; i++) for (let t = 0; t <= 1; t += .02) {
      const [at, up] = line[i].map((value, k) => line[i - 1][k] + (value - line[i - 1][k]) * t);
      assert.ok(Math.abs(at - x) > wide / 2 || Math.abs(up - y) > tall / 2, `${kit} ${at} ${up}`);
    }
  }
});

test('two square pipes stand on either side of its diffuser', () => {
  const cells = seenFrom(car, 'back').filter(({ y }) => Math.abs(y - .073) < .001), runs = [];
  for (const { x, kind } of cells.sort((a, b) => a.x - b.x)) if (kind === stuff.plate && Math.abs(x) > .09) { if (!runs.length || x - runs.at(-1) > cell * 1.5) runs.push(x); else runs[runs.length - 1] = x; }
  // Each pipe has a wall on either side of its mouth; those of two neighbours lie apart.
  assert.equal(runs.length, 8);
});
