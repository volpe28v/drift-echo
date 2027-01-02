import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from '../test-support/page-context.mjs';
import { pageScripts, readPageScripts } from '../test-support/page-scripts.mjs';
import { readShader } from '../test-support/shader-run.mjs';
import { createStrictGl } from '../test-support/strict-gl.mjs';

// A wing is drawn apart from the body, and painted in another way: see racingColor in the shader of the car.
const surfaces = [], blank = canvas => new Proxy({ canvas, createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), measureText: () => ({ width: 10 }),
  getImageData: (x, y, width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }), createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }) },
{ get: (target, name) => target[name] ?? (() => {}), set: () => true });
const createElement = () => {
  const canvas = { width: 300, height: 150, style: {}, addEventListener() {}, removeEventListener() {} };
  let drawing;
  canvas.getContext = kind => drawing ??= kind === '2d' ? blank(canvas) : watched();
  return canvas;
};
// Keeps what is sent to each buffer, what the shader is given, and every part that is drawn.
function watched() {
  const { gl } = createStrictGl(), { bufferData, bindBuffer, drawElements, uniform1f, uniform3fv, uniform3f } = gl, bound = {};
  const seen = { held: new Map(), values: {}, drawn: [] };
  const note = (at, value) => { if (at) seen.values[at.name] = value; };
  Object.assign(gl, {
    bindBuffer(kind, buffer) { bound[kind] = buffer; bindBuffer(kind, buffer); },
    bufferData(kind, data, use) { seen.held.set(bound[kind], data); bufferData(kind, data, use); },
    uniform1f(at, value) { note(at, value); uniform1f(at, value); },
    uniform3fv(at, value) { note(at, [...value]); uniform3fv(at, value); },
    uniform3f(at, ...value) { note(at, value); uniform3f(at, ...value); },
    drawElements(kind, count, size, start) {
      seen.drawn.push({ winged: seen.values.winged, corners: bound.ARRAY_BUFFER, order: bound.ELEMENT_ARRAY_BUFFER, from: start / 2, count });
      drawElements(kind, count, size, start);
    },
  });
  surfaces.push(seen);
  return gl;
}
const app = runInNewContext(`${readPageScripts(...pageScripts.filter(name => !['i18n.js', 'drift-dna.js'].includes(name)))}
({ createReplayCar, replayCarOf, readLiveryMesh, replayCarFragmentShader, replayRacingSheet })`, { document: { createElement }, console, Path2D: class { addPath() {} }, performance, atob, btoa });

// What was sent of a car drawn in a racing livery.
function draw(model) {
  const from = surfaces.length, car = app.createReplayCar(model), seen = surfaces[from];
  car.paint(blank({ width: 960, height: 540 }), ([x, y, z]) => [x, y - .2, 3 + z], { focal: 1, near: .05, reach: 50, heading: 0, paint: '#a03020',
    steer: 0, distance: 0, smoke: [], light: [1, 1, 1], lit: false, racing: 'mrdBlade' });
  return seen;
}
const wingOf = model => app.readLiveryMesh(model).slice(model.wing.from, atob(model.body.indices).length / 6);
const winged = app.replayCarOf('silvia', 'aero', 'gt3d'), bare = app.replayCarOf('silvia', 'aero', 'none');

test('the faces of the wing, and no others, are drawn as a wing', () => {
  const { drawn, held } = draw(winged), [body, wing, ...rest] = drawn;
  assert.deepEqual([body.winged, wing.winged], [0, 1]);
  assert.ok(rest.every(part => part.winged === 0));
  // The two are one mesh, all of it, one after the other.
  assert.equal(wing.order, body.order);
  assert.deepEqual([body.from, wing.from, body.count + wing.count], [0, body.count, held.get(body.order).length]);
  const order = held.get(wing.order), bytes = held.get(wing.corners), places = new DataView(bytes.buffer, bytes.byteOffset);
  const pointsOf = ({ from, count }) => new Set(Array.from(order.subarray(from, from + count), index => [0, 2, 4].map(off => places.getInt16(index * 10 + off, true) / winged.positionScale).map(value => value.toFixed(4)).join()));
  const points = new Set(wingOf(winged).flatMap(({ corners }) => corners.map(corner => corner.map(value => value.toFixed(4)).join()))), own = pointsOf(wing);
  assert.ok(points.size > 20);
  for (const point of points) assert.ok(own.has(point), `${point} is not drawn as a wing`);
  // Corners halfway along an edge come with the rounding: none of them lies outside of the wing.
  const all = [...points].map(point => point.split(',').map(Number)), far = [0, 1, 2].map(k => [Math.min, Math.max].map(pick => pick(...all.map(point => point[k]))));
  for (const point of own) point.split(',').forEach((value, k) => assert.ok(value > far[k][0] - .01 && value < far[k][1] + .01, `${point} is no part of the wing`));

  const without = draw(bare);
  assert.ok(without.drawn.every(part => part.winged === 0));
  assert.equal(without.drawn[0].count, without.held.get(without.drawn[0].order).length);
});

test('a wing shows its logo on the outside of its plates and on its blade, and its own color everywhere else', () => {
  const { values: { plates, liveryReach } } = draw(winged), sheet = app.replayRacingSheet, colorAt = readShader(app.replayCarFragmentShader);
  assert.ok(plates[2] > .1 && plates[2] < .3, `the plates begin at ${plates[2]}`);
  const plain = [0, 0, 1], printed = { side: [1, 0, 0], other: [1, 0, 1] }, body = [0, 1, 0], blade = [1, 1, 0];
  // The picture that the car wears: the color of the wing by the corner of the plate, and what is printed elsewhere, which
  // is another color on the left of the car than on its right.
  const livery = over => (along, down) => {
    const row = down * sheet.height, [part, [top, tall]] = Object.entries(sheet).filter(([, value]) => Array.isArray(value)).find(([, [top, tall]]) => row >= top && row < top + tall);
    if (part === 'over') return [...blade, over];
    if (part === 'top' || part === 'ends') return [...body, 1];
    const x = (along - .5) * liveryReach[0], up = (1 - (row - top) / tall) * liveryReach[2];
    return [...(Math.hypot(x - plates[0], up - plates[1]) < .004 ? plain : printed[part]), 1];
  };
  // A look at the middle of each face of the wing, from one side of the car or the other.
  const faces = wingOf(winged).map(({ corners: [a, b, c], kind }) => {
    const [p, q] = [b, c].map(corner => corner.map((value, k) => value - a[k])), outward = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    return { kind, panel: a.map((value, k) => (value + b[k] + c[k]) / 3), outward, n: outward.map(value => value / Math.hypot(...outward)) };
  });
  const look = ({ kind, panel, outward }, from, { as = 1, over = 1 } = {}) => colorAt('racingColor', { kind, panel, outward, at: panel, eye: [0, .3, from], winged: as, raised: 0, plates, liveryReach, livery: livery(over) }).map(value => Number(value.toFixed(6)));
  const seen = { outside: 0, between: 0, level: 0, ahead: 0 };
  for (const face of faces) for (const from of [-4, 4]) {
    const { panel: [, , across], n } = face, own = printed[across > 0 ? 'side' : 'other'], where = `${face.panel.map(value => value.toFixed(3))} from ${from}`;
    // Where nothing is printed on the blade, no face shows any of the stripes of the body, however it is turned.
    assert.equal(look(face, from, { over: 0 })[1], 0, `${where} shows the body`);
    if (Math.abs(n[2]) > .95) {
      const outside = Math.abs(across) >= plates[2] && across * from > 0;
      assert.deepEqual(look(face, from), outside ? own : plain, where);
      // On the body the same place has what is printed there.
      assert.deepEqual(look(face, from, { as: 0 }), own, where);
      seen[outside ? 'outside' : 'between']++;
    } else if (n[1] > .9) {
      assert.deepEqual([look(face, from), look(face, from, { over: 0 })], [blade, plain], where);
      seen.level++;
    } else if (Math.abs(n[0]) > .8 && n[1] < .3) {
      assert.deepEqual(look(face, from), plain, where);
      assert.deepEqual(look(face, from, { as: 0 }), body, where);
      seen.ahead++;
    }
  }
  for (const [kind, count] of Object.entries(seen)) assert.ok(count > 3, `${kind}: ${count}`);
});
