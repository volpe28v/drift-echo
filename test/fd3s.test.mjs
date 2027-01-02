import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from '../test-support/page-context.mjs';
import { patches, seenFrom as seenOf } from '../test-support/car-views.mjs';
import { readPageScripts } from '../test-support/page-scripts.mjs';

const app = runInNewContext(`${readPageScripts('replay-car-model.js', 'replay-car-types.js', 'replay-livery.js', 'replay-car-finish.js', 'replay-cabin-logos.js',
  'replay-logos.js', 'replay-racing.js', 'replay-cabin.js', 'replay-car.js')}
({ replayCarTypes, readLiveryMesh, stuff: replayCarStuff })`, { atob, btoa });
const { stuff } = app, cars = { aero: app.replayCarTypes.fd3s, stock: app.replayCarTypes.fd3sStock }, cell = .002;

const seenFrom = (model, side) => seenOf(app.readLiveryMesh, model, side);

test('the lamps of the FD3S are seen on both sides: round ones in front, and three in a row behind', () => {
  for (const [name, model] of Object.entries(cars)) {
    const front = seenFrom(model, 'front'), back = seenFrom(model, 'back');
    for (const s of [-1, 1]) {
      const on = (cells, kind) => cells.filter(at => at.kind === stuff[kind] && at.x * s > .05);
      // Without the kit there is a fog lamp below the small lamp.
      assert.equal(patches(on(front, 'headlight')), name === 'stock' ? 2 : 1, `${name} ${s}`);
      assert.equal(patches(on(front, 'amber')), 1, `${name} ${s}`);
      assert.equal(patches(on(back, 'taillight')), 2, `${name} ${s}`);
      assert.equal(patches(on(back, 'amber')), 1, `${name} ${s}`);
      assert.ok(on(back, 'reflector').length >= 20, `${name} ${s}`);
    }
    // The lamp in the middle of the band over the panel.
    assert.equal(patches(back.filter(at => at.kind === stuff.taillight && Math.abs(at.x) < .05)), 1, name);
  }
});

test('nothing of the kit of the FD3S reaches out before its bumper', () => {
  for (const [name, model] of Object.entries(cars)) {
    const points = app.readLiveryMesh(model).flatMap(({ kind, corners }) => Array.from(corners, ([x, y, z]) => ({ kind, x, y, z })));
    const tip = Math.max(...points.filter(({ kind, y }) => kind === stuff.paint && y > .06).map(({ x }) => x));
    for (const { x, y } of points) if (y < .05) assert.ok(x < tip + .003, `${name}: ${x} at ${y}, and the bumper to ${tip}`);
  }
});

test('the air gets out of the fenders and the bonnet of the FD3S with its kit', () => {
  for (const side of ['right', 'left']) for (const axle of [cars.aero.axles.front, cars.aero.axles.rear]) {
    const slots = seenFrom(cars.aero, side).filter(({ kind, x, y }) => kind === stuff.trim && x < axle - .080 && x > axle - .125 && y > .072 && y < .135);
    assert.equal(patches(slots), 3, `${side} ${axle}`);
    // Each has a frame, which tells it from a dark drawing on the car.
    const frames = seenFrom(cars.aero, side).filter(({ kind, x, y }) => kind === stuff.plate && x < axle - .070 && x > axle - .135 && y > .066 && y < .141);
    assert.ok(frames.length >= 20, `${side} ${axle}: ${frames.length}`);
  }
  const slots = seenFrom(cars.aero, 'top').filter(({ kind, x, y }) => kind === stuff.trim && x > .23 && x < .35 && Math.abs(y) < .09);
  assert.equal(patches(slots), 7);
});

test('the wing of the kit of the FD3S is of the black stuff, not in the color of the car, but for the bright edges of its end plates', () => {
  const { wing, body } = cars.aero, faces = app.readLiveryMesh(cars.aero).slice(wing.from, atob(body.indices).length / 6);
  const across = kind => faces.filter(face => face.kind === stuff[kind]).flatMap(({ corners }) => Array.from(corners, ([, , z]) => Math.abs(z)));
  assert.deepEqual([...new Set(faces.map(({ kind }) => kind))].sort(), [stuff.gear, stuff.plate].sort());
  // The blade, the necks and the plates themselves are of the black, from the middle out to the ends.
  assert.ok(Math.min(...across('gear')) < .001 && Math.max(...across('gear')) > .2);
  assert.ok(Math.min(...across('plate')) > .199);
});
