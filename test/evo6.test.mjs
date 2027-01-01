import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { readPageScripts } from '../test-support/page-scripts.mjs';

const [page, words] = await Promise.all(['index.html', 'i18n.js'].map(name => readFile(new URL(`../src/${name}`, import.meta.url), 'utf8')));
const app = runInNewContext(`${readPageScripts('replay-car-model.js', 'replay-car-types.js', 'replay-livery.js', 'replay-car-finish.js', 'replay-cabin-logos.js',
  'replay-logos.js', 'replay-racing.js', 'replay-cabin.js', 'replay-car.js')}
({ replayCarTypes, readLiveryMesh, stuff: replayCarStuff, roundReplayBody })`, { atob, btoa });
const { stuff } = app, cars = { aero: app.replayCarTypes.evo6, stock: app.replayCarTypes.evo6Stock }, cell = .002;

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
// How many separate patches the cells of a kind make.
const patches = cells => {
  const left = new Set(cells.map(({ x, y }) => Math.round(x / cell) + ',' + Math.round(y / cell)));
  let count = 0;
  for (const first of left) {
    count++;
    const queue = [first];
    left.delete(first);
    while (queue.length) {
      const [i, j] = queue.pop().split(',').map(Number);
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (left.delete((i + a) + ',' + (j + b))) queue.push((i + a) + ',' + (j + b));
    }
  }
  return count;
};

const on = (cells, kind, side) => cells.filter(at => at.kind === stuff[kind] && at.x * side > .05);

test('the Evo VI can be chosen and has its names in both languages', () => {
  assert.match(page, /<option value="evo6" data-i18n="replayEvo6">エボVI風</);
  for (const key of ['carTab_evo6', 'replayEvo6']) assert.match(words, new RegExp(`\\b${key}: \\["エボVI[^"]*", "Evo VI[^"]*"\\]`));
});

test('the lamps of the Evo VI are seen on both sides, and fog lamps only without the kit', () => {
  for (const [name, model] of Object.entries(cars)) {
    const front = seenFrom(model, 'front'), back = seenFrom(model, 'back');
    for (const s of [-1, 1]) {
      const fogs = on(front, 'headlight', s).filter(({ y }) => y < .1), lamps = on(front, 'headlight', s).filter(({ y }) => y > .1);
      // Two nearly square ones stand side by side.
      assert.equal(patches(lamps), 2, `${name} ${s}`);
      assert.equal(patches(fogs), name === 'stock' ? 1 : 0, `${name} ${s}`);
      // Together they are wide and low.
      const size = axis => Math.max(...lamps.map(at => at[axis])) - Math.min(...lamps.map(at => at[axis]));
      assert.ok(size('x') > size('y') * 1.2, `${name} ${s}: ${size('x')} by ${size('y')}`);
      assert.equal(on(front, 'amber', s).length > 20, name === 'aero', `${name} ${s}`);
      assert.equal(patches(on(back, 'taillight', s)), 2, `${name} ${s}`);
      assert.ok(on(back, 'amber', s).length > 10, `${name} ${s}`);
    }
  }
});

test('the bonnet of the Evo VI has two large ducts and a small one on its left', () => {
  for (const [name, model] of Object.entries(cars)) {
    const ducts = seenFrom(model, 'top').filter(({ kind, x, y }) => [stuff.trim, stuff.gear].includes(kind) && x > .22 && x < .40 && Math.abs(y) < .14);
    // Cells right on the middle, where the two halves meet, may fall between them.
    assert.equal(patches(ducts.filter(({ y }) => Math.abs(y) < .085 && Math.abs(y) > cell / 2)), 2, name);
    for (const s of [-1, 1]) assert.ok(ducts.filter(({ y }) => y * s > 0 && Math.abs(y) < .085).length > 50, `${name} ${s}`);
    assert.equal(patches(ducts.filter(({ y }) => y < -.085)), 1, name);
    assert.equal(ducts.filter(({ y }) => y > .085).length, 0, name);
  }
});

test('the Evo VI has the gaps of four doors, and a handle on each', () => {
  for (const [name, model] of Object.entries(cars)) {
    const [front, rear] = model.seams.gaps, ends = line => line.map(([x]) => x);
    assert.equal(model.seams.gaps.length, 2, name);
    // It tells where its own door ends, so the page draws no gap of its own over these.
    assert.equal(typeof model.door, 'number', name);
    // The two share the gap at the pillar between them.
    assert.equal(Math.min(...ends(front)), Math.max(...ends(rear)), name);
    assert.ok(Math.max(...ends(front)) > .15 && Math.min(...ends(rear)) < -.25, name);
    for (const side of ['right', 'left']) {
      const handles = seenFrom(model, side).filter(({ kind, x, y }) => kind === stuff.trim && y > .165 && y < .205 && x > -.26 && x < .15);
      for (const [from, to] of [[-.054, .15], [-.26, -.054]]) assert.ok(handles.some(({ x }) => x > from && x < to), `${name} ${side}`);
    }
  }
});

test('the lip of the Evo VI reaches only a little out before its bumper', () => {
  for (const [name, model] of Object.entries(cars)) {
    const points = app.readLiveryMesh(model).flatMap(({ kind, corners }) => Array.from(corners, ([x, y]) => ({ kind, x, y })));
    const tip = Math.max(...points.filter(({ kind, y }) => kind === stuff.paint && y > .06).map(({ x }) => x));
    for (const { x, y } of points) if (y < .05) assert.ok(x < tip + .013, `${name}: ${x} at ${y}, and the bumper to ${tip}`);
  }
});

test('the Evo VI sits lower with its kit, and its wing is black, while the one from the works has two blades in the color of the car', () => {
  const wingOf = model => app.readLiveryMesh(model).slice(model.wing.from, atob(model.body.indices).length / 6), kinds = faces => [...new Set(faces.map(({ kind }) => kind))];
  const roof = model => Math.max(...app.readLiveryMesh(model).flatMap(({ corners }) => Array.from(corners)).filter(([x]) => x > -.25 && x < .1).map(([, y]) => y));
  assert.ok(roof(cars.aero) < roof(cars.stock) - .004);
  const black = wingOf(cars.aero), own = wingOf(cars.stock);
  assert.ok(!kinds(black).some(kind => kind === stuff.paint || kind === stuff.bare));
  assert.ok(kinds(own).every(kind => kind === stuff.paint || kind === stuff.bare));
  // Straight through the middle of the car there is a blade, air, and another blade.
  const middle = own.flatMap(({ corners }) => { const all = Array.from(corners), z = all.map(at => at[2]); return Math.min(...z) < .005 && Math.max(...z) > .005 ? all.map(at => at[1]) : []; }).sort((a, b) => a - b);
  const jumps = middle.slice(1).map((up, i) => up - middle[i]).filter(up => up > .015);
  assert.equal(jumps.length, 1, String(middle));
});

test('each of the two cars of the Evo VI takes less than 10,000 triangles, and has no lamps that fold', () => {
  const bytes = text => Uint8Array.from(atob(text), letter => letter.charCodeAt(0));
  for (const [name, { body, wheel, shaped, pods }] of Object.entries(cars)) {
    const faces = app.roundReplayBody(bytes(body.vertices), new Uint16Array(bytes(body.indices).buffer), shaped).order.length / 3 + 4 * bytes(wheel.indices).length / 6;
    assert.ok(faces < 10000, `${name}: ${faces}`);
    assert.ok(!pods, name);
  }
});
