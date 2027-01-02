import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from '../test-support/page-context.mjs';
import { pageScripts, readPageScripts } from '../test-support/page-scripts.mjs';
import { createStrictGl } from '../test-support/strict-gl.mjs';

// The glow of the lamps and the streaks they leave. What is sent to the graphics card is counted here; how it looks shows in a browser alone.
const source = readPageScripts(...pageScripts.filter(name => !['i18n.js', 'drift-dna.js'].includes(name)));
const surfaces = [];
const blank = canvas => new Proxy({ canvas, createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), createPattern: () => ({}), measureText: () => ({ width: 10 }),
  getImageData: (x, y, width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }), createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }) },
{ get: (target, name) => target[name] ?? (() => {}), set: () => true });
const createElement = () => {
  const canvas = { width: 300, height: 150, style: {}, addEventListener() {}, removeEventListener() {} };
  let drawing;
  canvas.getContext = kind => drawing ??= kind === '2d' ? blank(canvas) : (surfaces.push(createStrictGl()), surfaces.at(-1).gl);
  return canvas;
};
const app = runInNewContext(`${source}\n({ replayGlow, replayGlows, replayStreaksOf, replayAirBeamsOf, replayStreakSteps, replayBeamSteps, drawDriveReplay, createReplayCar, createReplayRoad, replayCarTypes, replayPoseAt, replayChaserAt, replayCameraAt, replayLamps, replayMounts })`,
  { document: { createElement }, console, Path2D: class { addPath() {} }, performance, atob, btoa });

// Round a circle, sliding, once in five seconds.
const points = Array.from({ length: 391 }, (_, i) => {
  const t = i / 30, turn = t / 5 * Math.PI * 2;
  return { t, x: Math.cos(turn) * 3, z: Math.sin(turn) * 3, travel: turn + Math.PI / 2, heading: turn + Math.PI / 2 + .9, distance: t * 3.8, roll: 0, pitch: 0 };
});
const course = { points, duration: 13, carScale: 1, breadth: .43, lengthMm: 155, paint: ['#a03020', '#a03020', '#802010', '#c04030', '#a03020'] };
let soaked = Infinity;
const size = { width: 960, height: 540 }, night = { ground: { paint: () => true }, ownBeams: true, air: { sky: [0, 0, 0], horizon: [0, 0, 0], ground: [0, 0, 0], lamps: [0, 0, 0], every: 3, high: 2, sun: 0, dark: 1, wet: (x, z) => Number(Math.hypot(x, z) < soaked) }, lightAt: () => [1, 1, 1], paintGround: () => true, paintRoom() {} };
const behind = time => ({ yaw: app.replayPoseAt(course, time).heading + .5, pitch: .2 });

const before = surfaces.length, car = app.createReplayCar(app.replayCarTypes.supra), { gl } = surfaces[before];
const beamCorners = app.replayBeamSteps * 12;
// What a picture had drawn of the glows, and of the bands of light: how many corners, and the corners themselves.
const seen = { glows: [], bands: [], draws: 0, sizes: [] };
{
  const { uniform4f, uniform1f, bufferData, drawArrays, drawElements } = gl;
  let corners;
  gl.uniform4f = (at, ...value) => { if (at?.name === 'glow') seen.glows.push(value); uniform4f(at, ...value); };
  gl.uniform1f = (at, value) => { if (at?.name === 'size') seen.sizes.push(value); uniform1f(at, value); };
  gl.bufferData = (kind, data, use) => { corners = data; bufferData(kind, data, use); };
  gl.drawArrays = (kind, from, count) => { seen.draws++; if (kind === 'TRIANGLES' && corners?.length === count * 5) seen.bands.push([...corners]); drawArrays(kind, from, count); };
  gl.drawElements = (...all) => { seen.draws++; drawElements(...all); };
}
function look(time, view = 'orbit', options = {}) {
  Object.assign(seen, { glows: [], bands: [], draws: 0, sizes: [] });
  app.drawDriveReplay(blank({ ...size }), course, time, view, { car, backdrop: night, lights: true, look: { yaw: 0, pitch: 0 }, orbit: behind(time), ...options });
  // The beams in the air are bands too, where they are drawn at all. They are no streaks.
  seen.bands = seen.bands.filter(band => band.length !== beamCorners * 5);
  return structuredClone(seen);
}

test('a sliding car leaves a streak from each tail lamp while its lights are on, and none once they are off', () => {
  const lit = look(4), dark = look(4, 'orbit', { lights: false });
  assert.ok(lit.bands.length >= 2, 'over the road, and in it');
  assert.ok(lit.glows.length >= 4);
  assert.deepEqual([dark.bands.length, dark.glows.length], [0, 0]);
});

test('a picture is the same however the drive came to its moment: wound back, stopped or played', () => {
  const first = look(4);
  for (const time of [4.1, 9, 2]) look(time);
  assert.deepEqual(look(4), first);
  assert.deepEqual(look(4), first);
  // Right where the drive begins nothing lies behind the car yet, and it is not a streak from the end of the drive.
  look(12);
  assert.equal(look(0).bands.length, 0);
});

test('a streak lies where the lamps were: it starts at them, and goes no further back than it lasts', () => {
  const { camera } = app.replayCameraAt(course, 4, 'orbit', behind(4), 1, null, size.width, size.height), lamps = { tail: [-.46, .18, .15], half: .03 };
  for (const glow of Object.values(app.replayGlows)) {
    const { above, below } = app.replayStreaksOf(at => app.replayPoseAt(course, at), 4, { camera, from: 0, lamps, mirrored: () => 1 }, glow);
    assert.equal(above.length, below.length);
    const sides = [above.slice(0, above.length / 2), above.slice(above.length / 2)];
    for (const [i, side] of [-1, 1].entries()) {
      const lampAt = time => { const { x, z, heading } = app.replayPoseAt(course, time), c = Math.cos(heading), s = Math.sin(heading); return camera(x + c * -.46 - s * .15 * side, .18, z + s * -.46 + c * .15 * side); };
      const middle = at => [0, 1, 2].map(k => (sides[i][at + k] + sides[i][at + 5 + k]) / 2), near = (a, b) => assert.ok(Math.hypot(...a.map((value, k) => value - b[k])) < .02, `${a} ${b}`);
      near(middle(0), lampAt(4));
      // The last corners are those of the far end: its first edge, its second, and the near one again.
      const last = sides[i].length, end = [0, 1, 2].map(k => (sides[i][last - 10 + k] + sides[i][last - 5 + k]) / 2);
      near(end, lampAt(4 - glow.lasts));
      assert.equal(sides[i][last - 1], 0);
    }
  }
});

test('only ground that is wet shows the lamps again, and only where they are seen in it', () => {
  const powers = bands => bands.flat().filter((_, i) => i % 5 === 4), all = look(4);
  soaked = 0;
  const dry = look(4);
  soaked = Infinity;
  assert.ok(dry.glows.length < all.glows.length);
  // The streaks in the ground come first, under the smoke. All that is left of them is black.
  assert.ok(Math.max(...powers(all.bands.slice(0, 1))) > 0);
  assert.equal(Math.max(...powers(dry.bands.slice(0, 1))), 0);
  assert.deepEqual(dry.bands.at(-1), all.bands.at(-1));
});

test('a car that does not slide hardly leaves a streak, and one that stands still none', () => {
  const powers = heading => {
    const streaks = app.replayStreaksOf(at => ({ x: at * 4, z: 0, heading }), 1, { camera: (x, y, z) => [z, y - 1, x + 3], lamps: { tail: [-.46, .18, .15], half: 0 } });
    return streaks ? Math.max(...streaks.above.filter((_, i) => i % 5 === 4)) : 0;
  };
  assert.ok(powers(.9) > powers(0) * 3, `${powers(.9)} ${powers(0)}`);
  assert.equal(app.replayStreaksOf(() => ({ x: 0, z: 0, heading: 0 }), 1, { camera: (x, y, z) => [z, y - 1, x + 3], lamps: { tail: [-.46, .18, .15], half: 0 } }), null);
  // A place the car was not seen in, and a leap, are not bridged.
  const broken = app.replayStreaksOf(at => ({ x: at * 4, z: 0, heading: .9, gap: at < .9 }), 1, { camera: (x, y, z) => [z, y - 1, x + 3], lamps: { tail: [-.46, .18, .15], half: 0 } });
  assert.ok(broken.above.filter((_, i) => i % 5 === 2).every(z => z > 3 + .88 * 4 - .7));
});

test('seen from a seat in the car its own streak and glow stay out of the way, and those of the other car are there', () => {
  for (const view of Object.keys(app.replayMounts)) {
    const { bands, sizes } = look(4, view);
    assert.equal(bands.length, 0, view);
    // The lamps are as small as they were before they glowed.
    assert.ok(sizes.every(value => value <= .3001), `${view} ${sizes}`);
  }
  // Where streaks show from behind alone, the seat of the chaser has them while the car ahead turns its back to it.
  if (!app.replayGlow.rear) assert.ok(look(4, 'tandem').bands.length > 0);
  // From behind the chaser, which is where its own streaks show in every strength.
  const orbit = { yaw: app.replayChaserAt(course, 4, 1).heading, pitch: .2 };
  assert.ok(look(4, 'orbit', { orbit, chased: true }).bands.length > look(4, 'orbit', { orbit }).bands.length);
  // The car that waits beside the mat has its lights off.
  assert.equal(look(4, 'orbit', { parked: { x: 1, z: 1, heading: 0 } }).bands.length, look(4).bands.length);
});

test('a tail lamp keeps a size that can be seen however far the car is', () => {
  const at = app.replayPoseAt(course, 4), yaw = at.heading, from = far => ({ eye: [at.x - Math.cos(yaw) * far, .4, at.z - Math.sin(yaw) * far], yaw, pitch: 0, tilt: 0, lens: .77 });
  const share = far => { const { sizes } = look(4, 'placed', { orbit: from(far) }); return Math.max(...sizes) * .77 * size.width / (far - .46) / size.height; };
  for (const far of [20, 30]) assert.ok(share(far) > .02, `${far} ${share(far)}`);
  assert.ok(share(3) > share(20));
});

test('a subtle streak is red, shows from behind alone, and comes and goes smoothly', () => {
  const glow = app.replayGlows.subtle, lamps = { tail: [-.46, .18, .15], half: .03 };
  // The brightest it is for a car that slides at `speed` lengths a second, seen from `turn` off its back.
  const power = (turn, speed = 5) => {
    const at = time => ({ x: 0, z: time * speed, heading: 0 }), eye = [-Math.cos(turn) * 3, 1, speed - Math.sin(turn) * 3];
    const yaw = turn, camera = (x, y, z) => { const dx = x - eye[0], dz = z - eye[2]; return [dz * Math.cos(yaw) - dx * Math.sin(yaw), y - eye[1], dx * Math.cos(yaw) + dz * Math.sin(yaw)]; };
    return Math.max(0, ...(app.replayStreaksOf(at, 1, { camera, lamps }, glow)?.above ?? []).filter((_, i) => i % 5 === 4));
  };
  assert.ok(power(0) > .15 && power(0) < .5, `${power(0)}`);
  for (const turn of [1.5, 2, 2.6, Math.PI]) assert.equal(power(turn), 0);
  assert.equal(power(0, .9), 0);
  const round = Array.from({ length: 91 }, (_, i) => power(i * Math.PI / 180));
  for (let i = 1; i < round.length; i++) assert.ok(Math.abs(round[i] - round[i - 1]) < .03, `${i} ${round[i - 1]} ${round[i]}`);
  assert.deepEqual([glow.burn, glow.ember, glow.air, glow.street], [0, 0, 0, 0]);
});

test('the strength that was chosen is the subtle one', () => {
  assert.equal(app.replayGlow, app.replayGlows.subtle);
});

test('right behind the car its streaks leave the plate and the logos between the lamps clear', () => {
  // Seen from straight behind, a car that slides to one side draws the streak of one lamp over the middle of its own back.
  for (const way of [-1, 1]) {
    const at = time => ({ x: 0, z: (time - 1) * 5 * way, heading: 0 }), camera = (x, y, z) => [z, y - .4, x + 3];
    const { above } = app.replayStreaksOf(at, 1, { camera, lamps: { tail: [-.46, .18, .15], half: .03 } });
    const strongest = within => Math.max(...Array.from({ length: above.length / 5 }, (_, i) => above.slice(i * 5, i * 5 + 5)).filter(([aside]) => within(Math.abs(aside))).map(corner => corner[4]));
    assert.ok(strongest(aside => aside < .11) < .08, `${strongest(aside => aside < .11)}`);
    // Beside the car the streak is there to be seen.
    assert.ok(strongest(aside => aside > .2) > .15, `${strongest(aside => aside > .2)}`);
  }
});

test('where the car is somewhere else all at once the streak ends, though it was seen all the time', () => {
  const leapt = app.replayStreaksOf(at => ({ x: at * 4 - (at < .9 ? 5 : 0), z: 0, heading: .9 }), 1, { camera: (x, y, z) => [z, y - 1, x + 3], lamps: { tail: [-.46, .18, .15], half: 0 } });
  const far = leapt.above.filter((_, i) => i % 5 === 2);
  assert.ok(Math.min(...far) > 3 + .88 * 4 - .7, `${Math.min(...far)}`);
  assert.equal(leapt.above.at(-1), 0);
});

// The FD has lamps that shine where they lie folded away, and the 180SX none.
for (const type of ['180sx', 'fd3s']) test(`headlamps that fold away dazzle only while they are up: ${type}`, () => {
  const index = surfaces.length, folding = app.createReplayCar(app.replayCarTypes[type]), { gl: own } = surfaces[index], { uniform1f, drawArrays } = own;
  let hot = [], beams = 0;
  own.uniform1f = (at, value) => { if (at?.name === 'hot') hot.push(value); uniform1f(at, value); };
  own.drawArrays = (kind, from, count) => { if (kind === 'TRIANGLES' && count === beamCorners) beams++; drawArrays(kind, from, count); };
  const ahead = { yaw: app.replayPoseAt(course, 4).heading + Math.PI, pitch: .1 }, burning = raised => {
    hot = [];
    beams = 0;
    app.drawDriveReplay(blank({ ...size }), course, 4, 'orbit', { car: folding, backdrop: night, lights: true, orbit: ahead, raised });
    return Math.max(0, ...hot);
  };
  assert.ok(burning(1) > .3);
  assert.equal(beams, Number(app.replayGlow.air > 0));
  assert.equal(burning(0), 0);
  assert.equal(beams, 0);
});

test('the light costs few faces and few draws, in either strength and for every car', () => {
  const { replayStreakSteps: pieces, replayBeamSteps: beam } = app, { camera } = app.replayCameraAt(course, 4, 'orbit', behind(4), 1, null, size.width, size.height);
  for (const glow of Object.values(app.replayGlows)) for (const [name, model] of Object.entries(app.replayCarTypes)) {
    const lamps = app.replayLamps(Uint8Array.from(atob(model.body.vertices), letter => letter.charCodeAt(0)), model.positionScale);
    assert.ok(lamps.half > .005 && lamps.half < .09, `${name} ${lamps.half}`);
    const { above, below } = app.replayStreaksOf(at => app.replayPoseAt(course, at), 4, { camera, from: 0, lamps, mirrored: () => 1 }, glow);
    assert.ok([...above, ...below].every(Number.isFinite), name);
    assert.ok((above.length + below.length) / 15 <= 120, `${name} ${(above.length + below.length) / 15}`);
    assert.equal(above.length / 15, pieces * 4);
  }
  assert.equal(app.replayAirBeamsOf(place => [place[2], place[1] - 1, place[0] + 3], 1, { head: [.4, .15, .15] }, .4).length / 15, beam * 4);
  assert.equal(app.replayAirBeamsOf(place => place, 1, { head: [.4, .15, .15] }, 0).length, 0);
  assert.ok(look(4).draws - look(4, 'orbit', { lights: false }).draws <= 11);
  // What belongs to other parts of the car is looked after where all of it is drawn.
  assert.deepEqual(surfaces[before].faults().filter(fault => /drawBands|drawHalos|streaks|band/i.test(fault)), []);
});
