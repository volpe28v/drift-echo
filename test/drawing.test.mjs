import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { pageScripts, readPageScripts } from '../test-support/page-scripts.mjs';
import { createStrictGl } from '../test-support/strict-gl.mjs';

// The garages are left out: the light in them is worked out for too long to be done in a test.
const surfaces = [];
const pen = canvas => new Proxy({ canvas, createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), createPattern: () => ({}),
  measureText: () => ({ width: 10 }), getImageData: (x, y, width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
  createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }) }, { get: (own, name) => own[name] ?? (() => {}), set: () => true });
const createElement = () => {
  const canvas = { width: 300, height: 150, style: {}, addEventListener() {}, removeEventListener() {} };
  let drawing;
  canvas.getContext = kind => drawing ??= kind === '2d' ? pen(canvas) : (surfaces.push(createStrictGl()), surfaces.at(-1).gl);
  return canvas;
};
const app = runInNewContext(readPageScripts(...pageScripts.filter(name => !['i18n.js', 'drift-dna.js'].includes(name))) +
  '\n  createReplayRoomLight = () => () => [.5, .6, .7]; replayRoomBlocked = () => false;\n({ createReplayGarage, replayCarOf, createReplayCar, createReplayRoad, createReplayDirt, createReplayTrackMat, createReplaySmoke, drawDriveReplay, replayCarModel, replayCarTypes, replayRacingDesigns, replayCourseDriverAt, replayShiftAt, replayShiftCamera })',
{ document: { createElement }, console, Path2D: class { addPath() {} }, performance, atob });

// Round a circle, sliding, once in five seconds.
const points = Array.from({ length: 391 }, (_, i) => {
  const t = i / 30, turn = t / 5 * Math.PI * 2;
  return { t, x: Math.cos(turn) * 3, z: Math.sin(turn) * 3, travel: turn + Math.PI / 2, heading: turn + Math.PI / 2 + .5, distance: t * 3.8, roll: 0, pitch: 0 };
});
const course = { points, duration: 13, carScale: 1, breadth: .43, lengthMm: 155, paint: ['#a03020', '#a03020', '#802010', '#c04030', '#a03020'] };

test('the printed mat is drawn once, from above, and every value reaches a shader', () => {
  const before = surfaces.length, mat = app.createReplayTrackMat(course);
  assert.ok(mat.image.w && mat.covers(3, 0));
  assert.equal(surfaces.length, before + 1);
  const { faults, shaders } = surfaces.pop();
  assert.ok(shaders() > 5);
  assert.deepEqual(faults(), []);
});

test('all of the car, its cabin, the road and the track of earth is drawn, and every value reaches a shader', () => {
  const car = app.createReplayCar(app.replayCarModel), target = pen({ width: 960, height: 540 });
  const smoke = app.createReplaySmoke(course, { amount: 1, startAngle: 14 }), places = [app.createReplayRoad(course), app.createReplayDirt(course)];
  assert.ok(places.every(Boolean));
  // A garage alone is a room: that tells whether a mat can lie there.
  assert.ok(places.every(place => !place.room));
  // On the plain floor the lamps of the car light the ground themselves.
  for (const backdrop of [null, ...places]) {
    for (const view of ['cockpit', 'eyes', 'onboard', 'orbit', 'rear', 'tandemCockpit', 'tandemEyes']) for (const time of [2, 6]) {
      app.drawDriveReplay(target, course, time, view, { car, backdrop, smoke, lights: true, meter: true, chased: true, look: { yaw: 0, pitch: 0 }, orbit: { yaw: .5, pitch: .3, distance: 3 } });
    }
  }
  // The lamps of its bonnet come up, from outside and by the hand of the driver.
  for (const view of ['orbit', 'cockpit']) app.drawDriveReplay(target, course, 2, view, { car, lights: true, raised: .5, switching: { raised: .5, press: .9, flip: .5, rising: 1 }, look: { yaw: 0, pitch: 0 }, orbit: { yaw: .5, pitch: .3, distance: 3 } });
  // The racing liveries bring a picture of their own to the same shader.
  for (const racing of ['mrdBlade', 'mrdStripe']) {
    app.drawDriveReplay(target, { ...course, paint: Object.assign([...course.paint], { racing }) }, 2, 'orbit', { car, orbit: { yaw: .5, pitch: .3, distance: 3 } });
  }
  assert.equal(surfaces.length, 3);
  for (const { faults, shaders } of surfaces) {
    assert.ok(shaders() > 5);
    assert.deepEqual(faults(), []);
  }
});

test('headlamps that are folded away throw no light: none at the lamps, none on the ground and none on the floor of a garage', () => {
  // All that a picture has of them: the glow that is drawn at each, and how bright they are where they shine on something.
  const seen = { heads: 0, tails: 0, bright: [] }, watch = gl => {
    const { uniform1f, uniform4f } = gl;
    gl.uniform1f = (at, value) => { if (at?.name === 'bright') seen.bright.push(value); uniform1f(at, value); };
    gl.uniform4f = (at, ...value) => { if (at?.name === 'glow') seen[value[1] > .5 ? 'heads' : 'tails']++; uniform4f(at, ...value); };
  };
  const before = surfaces.length, garage = app.createReplayGarage(course, 'loft', true, () => false), target = pen({ width: 960, height: 540 });
  assert.ok(garage.room);
  // The course lies on the floor of the garage there, and the room lights the two together.
  const floor = { paint: () => false, image: { pixels: new Uint8Array(4), w: 1, h: 1, corners: [[-1, -1], [1, -1], [-1, 1], [1, 1]] } };
  const look = (car, backdrop, raised, pitch, yaw) => {
    Object.assign(seen, { heads: 0, tails: 0, bright: [] });
    app.drawDriveReplay(target, course, 2, 'orbit', { car, backdrop, floor, lights: true, raised, orbit: { yaw, pitch, distance: 3 } });
    return { ...seen };
  };
  for (const [type, small] of [['sedan', false], ['180sx', false], ['fd3s', true], ['supra', true]]) {
    const car = app.createReplayCar(app.replayCarOf(type, 'aero'));
    for (const { gl } of surfaces.splice(before)) watch(gl);
    for (const [name, backdrop] of [['plain', null], ['garage', garage]]) for (const raised of [0, .5, 1]) {
      const all = [0, 1, 2, 3].map(quarter => look(car, backdrop, raised, .3, quarter * Math.PI / 2)), wanted = small ? 1 : raised;
      assert.ok(all.every(({ bright }) => bright.length && bright.every(value => value === wanted)), `${type} ${name} ${raised}: ${all.map(({ bright }) => bright)}`);
      assert.equal(all.some(({ heads }) => heads > 0), wanted > 0, `${type} ${name} ${raised}`);
      assert.ok(all.some(({ tails }) => tails > 0), `${type} ${name}: the tail lamps`);
    }
  }
});

test('the sky stands where the ground puts it, also for a lens that is between two cameras', () => {
  const place = app.createReplayDirt(course), { gl } = surfaces.pop(), set = gl.uniformMatrix3fv, target = pen({ width: 1280, height: 720 });
  let look;
  gl.uniformMatrix3fv = (at, flipped, value) => { if (at?.name === 'look') look = [...value]; set(at, flipped, value); };
  const filmed = { ...course, origin: { x: 640, y: 360 }, carLength: 90, projection: null };
  for (const lift of [.2, .5, .8, 1]) {
    const { camera, seen, eyeX, eyeHeight, eyeZ } = app.replayShiftCamera(filmed, 2, 1280, 720, { mix: 1, lift, orbit: .1 }, 1), eye = seen ?? [eyeX, eyeHeight, eyeZ];
    place.paintGround(target, camera, 1152, .05, eye, {});
    for (const spot of [[0, 0, 0], [4, 1, -3], [-2, 6, 1]]) {
      const [x, y, z] = camera(...spot), at = [x / z * 1.8, y / z * 3.2, 1], way = [0, 1, 2].map(row => at.reduce((sum, value, k) => sum + value * look[k * 3 + row], 0)), to = spot.map((value, i) => value - eye[i]);
      const along = way.reduce((sum, value, i) => sum + value * to[i], 0) / Math.hypot(...way) / Math.hypot(...to);
      assert.ok(Math.sign(z) * along > 1 - 1e-6, `${lift} ${spot}: ${along}`);
    }
  }
});

test('the rims take the color of the design, or else the one of the car, or else none of their own', () => {
  const { yaris, yarisStock, fd3s, fd3sStock } = app.replayCarTypes, target = pen({ width: 960, height: 540 });
  // White wheels are of the wide bodies alone.
  assert.deepEqual(Object.keys(app.replayCarTypes).filter(name => app.replayCarTypes[name].rimColor), ['yaris', 'fd3s']);
  assert.ok(Math.min(...yaris.rimColor) > 1.3 && Math.max(...yaris.rimColor) - Math.min(...yaris.rimColor) < .05);
  const rims = (model, racing) => {
    const car = app.createReplayCar(model), { gl } = surfaces.at(-1), set = gl.uniform3fv, seen = [];
    gl.uniform3fv = (at, value) => { if (at?.name === 'wheels') seen.push([...value]); set(at, value); };
    app.drawDriveReplay(target, { ...course, paint: Object.assign([...course.paint], { racing }) }, 2, 'orbit', { car, orbit: { yaw: .5, pitch: .3, distance: 3 } });
    assert.ok(seen.length);
    return seen.at(-1);
  };
  assert.deepEqual(rims(yaris), [...yaris.rimColor]);
  assert.deepEqual(rims(fd3s), [...fd3s.rimColor]);
  for (const model of [yarisStock, fd3sStock]) assert.deepEqual(rims(model), [1, 1, 1]);
  for (const racing of ['mrdBlade', 'mrdStripe']) assert.deepEqual(rims(yaris, racing), [...app.replayRacingDesigns[racing].rim]);
});

test('a course in another paint keeps the driver it has, and does not have the whole drive worked out again', () => {
  const { points: own, ...rest } = course;
  let read = 0;
  const watched = { ...rest, points: new Proxy(own, { get(all, name) { read++; return all[name]; } }) };
  const first = app.replayCourseDriverAt(watched, 4);
  assert.ok(read > own.length);
  read = 0;
  assert.deepEqual(app.replayCourseDriverAt({ ...watched, paint: [] }, 4), first);
  assert.ok(read < own.length / 4, `${read} looks at the points`);
});
