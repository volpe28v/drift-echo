import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from '../test-support/page-context.mjs';
import { readPageScripts } from '../test-support/page-scripts.mjs';

const { createReplayRoomLight, replayRoomBlocked, packReplayRoomLight, carveReplayToy, smoothReplayBody, replayCarTypes, replayParkedCoats, replayParkedShines, liveryReach, replayWorkshopOpenings, replaySofaPlace, liveryReachOf, replayDetailSheetOf } = runInNewContext(
  readPageScripts('replay-car-model.js', 'replay-car-types.js', 'replay-livery.js', 'replay-car-finish.js', 'replay-room-light.js', 'replay-room-cars.js', 'replay-room-workshop.js', 'replay-garage.js') +
  '\n({ createReplayRoomLight, replayRoomBlocked, packReplayRoomLight, carveReplayToy, smoothReplayBody, replayCarTypes, replayParkedCoats, replayParkedShines, liveryReach, replayWorkshopOpenings, replaySofaPlace, liveryReachOf, replayDetailSheetOf })', { atob });

const dark = [0, 0, 0], up = [0, 1, 0];
const lamp = { at: [0, 10, 0], aim: [0, -1, 0], power: 100, cone: -1, color: [1, .5, .25], size: .2 };
const table = [-2, 3, -2, 2, 3.2, 2];

test('a table throws a shadow on the floor under it, and none beside it or on its own top', () => {
  assert.equal(replayRoomBlocked(0, 0, 0, 0, 10, 0, [table]), true);
  assert.equal(replayRoomBlocked(6, 0, 0, 0, 10, 0, [table]), false);
  // What lies beyond the lamp is not in the way.
  assert.equal(replayRoomBlocked(0, 0, 0, 0, 2, 0, [table]), false);
  const open = createReplayRoomLight({ lamps: [lamp], sky: dark, ground: dark }), laid = createReplayRoomLight({ lamps: [lamp], blocks: [table], sky: dark, ground: dark });
  assert.equal(laid([0, 0, 0], up)[0], 0);
  assert.ok(Math.abs(laid([9, 0, 0], up)[0] - open([9, 0, 0], up)[0]) < 1e-9);
  assert.ok(laid([0, 3.2, 0], up)[0] > .5);
  // The edge of the shadow is soft: somewhere part of the lamp is seen.
  const shares = Array.from({ length: 80 }, (_, i) => laid([2 + i * .03, 0, 0], up)[0] / open([2 + i * .03, 0, 0], up)[0]);
  assert.ok(shares.some(share => share > .1 && share < .8));
  const [red, green, blue] = open([1, 0, 1], up);
  assert.ok(Math.abs(green / red - .5) < 1e-9 && Math.abs(blue / red - .25) < 1e-9);
});

test('a floor inside a cupboard is dark, a tube of light fades away from the wall, and corners are dim', () => {
  const cupboard = [-1, 0, -1, 1, 4, 1], lit = createReplayRoomLight({ blocks: [cupboard], sky: [1, 1, 1], ground: dark });
  assert.deepEqual([...lit([0, 0, 0], up, true)], [0, 0, 0]);
  assert.ok(lit([0, .5, 0], up)[0] > .9);
  assert.ok(lit([1.3, 0, 0], up)[0] < lit([8, 0, 0], up)[0]);
  const tube = createReplayRoomLight({ lines: [{ from: [-10, .4, 0], to: [10, .4, 0], power: 1, color: [.3, .7, 1] }], sky: dark, ground: dark });
  const falls = [.3, 1, 2, 5, 9].map(z => tube([0, 0, z], up)[2]);
  assert.ok(falls.every((value, i) => value > 0 && Number.isFinite(value) && (!i || value < falls[i - 1])), String(falls));
  // Right on the tube, and in line with its end, there is still a light to tell.
  for (const place of [[0, .4, 0], [10, .4, 0], [30, .4, 0]]) assert.ok(tube(place, up).every(Number.isFinite), String(place));
  const room = createReplayRoomLight({ sky: [1, 1, 1], ground: dark, bounds: [-10, 0, -10, 10, 8, 10] });
  assert.ok(room([-9.9, 0, -9.9], up)[0] < room([-9.9, 0, 0], up)[0] && room([-9.9, 0, 0], up)[0] < room([0, 0, 0], up)[0]);
});

test('light packs into a byte without passing its ends', () => {
  assert.deepEqual([-1, 0, 1, 4, 90].map(packReplayRoomLight), [0, 0, 128, 255, 255]);
});

test('the cars of a garage keep the outline of their type, and those on the shelves take few faces', () => {
  for (const [name, model] of Object.entries(replayCarTypes)) {
    const toy = carveReplayToy(model), full = smoothReplayBody(model);
    assert.ok(toy.length / 3 < 200, `${name}: ${toy.length / 3}`);
    const reach = (corners, axis) => { const values = corners.filter(corner => corner[6] === 0).map(corner => corner[axis]); return [Math.min(...values), Math.max(...values)]; };
    for (const axis of [0, 2]) reach(toy, axis).forEach((value, end) => assert.ok(Math.abs(value - reach(full, axis)[end]) < .05, `${name} ${axis} ${value} ${reach(full, axis)[end]}`));
    for (const corner of [...toy, ...full]) {
      assert.ok(corner.every(Number.isFinite), name);
      // Every material has its color and its shine in the garage.
      assert.ok(replayParkedCoats[corner[6]] !== undefined && replayParkedShines[corner[6]] !== undefined, `${name}: material ${corner[6]}`);
      assert.ok(Math.abs(Math.hypot(...corner.slice(3, 6)) - 1) < .02, name);
    }
    // A cabin with windows stands on it.
    assert.ok(toy.some(corner => corner[6] === 2), name);
    assert.ok(Math.max(...toy.map(corner => corner[1])) > .2, name);
    // The drawing of the panels is looked up inside its sheet.
    assert.ok(full.every(corner => corner[7] >= 0 && corner[7] <= 1 && corner[8] >= 0 && corner[8] <= 1), name);
  }
});

test('the door and the windows of the workshop fit in its wall without touching, however long the wall is', () => {
  // A garage about the smallest course has a wall of some 24 units, of which the room is 11.2 high.
  for (const long of [24, 28, 34, 50]) {
    const gates = replayWorkshopOpenings(long).map(({ gate }) => gate).sort((a, b) => a[0] - b[0]);
    assert.ok(gates[0][0] > -long / 2 + .9 && gates.at(-1)[2] < long / 2 - .9, String(long));
    gates.slice(1).forEach((gate, i) => assert.ok(gate[0] - gates[i][2] > .8, `${long} ${i}`));
    for (const [from, low, to, high] of gates) assert.ok(low >= 0 && high < 10 && from < to && low < high);
  }
});

test('the sofa stands clear of the car, and what is beside it fits between it and the far corner', () => {
  for (const side of [{ wide: 5, off: 3.2, more: 0 }, { wide: 7.15, off: .05, more: 2.98 }]) for (let long = 24; long <= 50; long += .5) {
    const car = 9.5 - long / 2, place = replaySofaPlace(long, car, side, side.more), name = `${side.wide} at ${long}`;
    assert.ok(place.x - 5 >= car + .5 - 1e-9 && place.x + 5 < long / 2, name);
    let taken = place.x + 5 + (place.table ? 2.36 : 0);
    if (place.beside) {
      const half = (side.wide + (place.whole ? side.more : 0)) / 2;
      assert.ok(place.middle - half >= taken - 1e-9 && place.middle + half <= long / 2, name);
    } else assert.ok(taken <= long / 2, name);
  }
  // A course of the usual size has room for all of it, with the sofa a meter nearer the middle than a sixth of the wall.
  const usual = replaySofaPlace(34, -7.5, { wide: 7.15, off: .05 }, 2.98);
  assert.deepEqual([usual.beside, usual.whole, usual.table], [true, true, true]);
  assert.ok(Math.abs(usual.x - (4.4 - 34 * .16)) < 1e-9);
});

test('the drawing on a car in the room is looked for where its own sheet has it, however tall the car is', () => {
  for (const name of ['yaris', 'supra']) {
    const model = replayCarTypes[name], { size, scale, side, ends } = replayDetailSheetOf(model), { up } = liveryReachOf(model), found = { side: 0, end: 0 };
    for (const [, y, z, , , , kind, , v] of smoothReplayBody(model)) {
      if (kind) continue;
      const down = (up - y) * scale, places = { top: Math.min(Math.abs(z) * scale, .247 * size), side: side + down, end: ends + down };
      const part = Object.keys(places).find(part => Math.abs(places[part] - v * size) < .01);
      assert.ok(part, `${name}: ${v * size} is no place for ${y}`);
      if (part !== 'top') found[part]++;
    }
    assert.ok(found.side > 100 && found.end > 100);
  }
});
