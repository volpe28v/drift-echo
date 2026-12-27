import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readPageScripts } from '../test-support/page-scripts.mjs';

const { planReplayHands, replayWheelAt, buildReplayCabin, buildReplayCabinWheel, buildReplayCabinHand, buildReplayCabinArms, buildReplayCabinGlass, replayCabinLamps,
  replayDriverAt, replayCabinHandPart, replayCabinWrist, replayCabinArm, replayCabinLevers, replayCabinBrakePart, replayCabinMoved, buildReplayCabinBrake, replayCabinNeedles } =
  vm.runInNewContext(`${readPageScripts('replay-cabin.js')}
    ({ planReplayHands, replayWheelAt, buildReplayCabin, buildReplayCabinWheel, buildReplayCabinHand, buildReplayCabinArms, buildReplayCabinGlass, replayCabinLamps,
      replayDriverAt, replayCabinHandPart, replayCabinWrist, replayCabinArm, replayCabinLevers, replayCabinBrakePart, replayCabinMoved, buildReplayCabinBrake, replayCabinNeedles })`);
const degrees = Math.PI / 180;

// Everything a drive has the hands do, a thirtieth of a second apart.
function handsOf(steerAt, seconds = 6) {
  const plan = planReplayHands(steerAt, 0, seconds);
  return Array.from({ length: seconds * 30 }, (_, i) => ({ time: i / 30, ...replayDriverAt(plan, i / 30) }));
}
const swings = [[.3, 2], [.6, 1.2], [1, 2], [1, 4]].map(([swing, pace]) => handsOf(time => swing * Math.sin(time * pace)));

test('a hand carries the wheel over the top and across, as a drifter does, and the two never meet', () => {
  for (const drive of swings) for (const { time, hands: { left, right } } of drive) {
    assert.ok(right.angle - left.angle > 45 * degrees, `they meet at ${time}`);
    assert.ok(right.angle > -60 * degrees && right.angle < 165 * degrees && left.angle < 60 * degrees && left.angle > -165 * degrees, `out of reach at ${time}`);
  }
  // To the left the right hand goes across, and to the right the left one.
  const left = handsOf(time => -Math.min(.6, Math.max(0, time - 1) * .6)), right = handsOf(time => Math.min(.6, Math.max(0, time - 1) * .6));
  assert.ok(Math.min(...left.map(({ hands }) => hands.right.angle)) < -20 * degrees);
  assert.ok(Math.max(...right.map(({ hands }) => hands.left.angle)) > 20 * degrees);
});

test('a hand that holds a slow wheel goes with it, and a wheel that runs is let through open hands', () => {
  const slow = handsOf(time => time * .05, 4), fast = handsOf(time => Math.min(1, Math.max(0, time - 1) * 3), 3);
  let held = 0;
  for (let i = 1; i < slow.length; i++) held += ['left', 'right'].some(side => Math.abs(slow[i].hands[side].angle - slow[i - 1].hands[side].angle - slow[i].turn + slow[i - 1].turn) < .2 * degrees);
  assert.ok(held > slow.length * .8, `${held} of ${slow.length}`);
  const thrown = fast.find(({ time }) => time > 1.15);
  assert.ok(thrown.hands.left.off > .3 && thrown.hands.right.off > .3);
  assert.ok(fast.at(-1).hands.left.off < .05 && fast.at(-1).hands.right.off < .05, 'the wheel is not caught');
});

test('the wheel goes into the corner before the slide, and to the other side once the tail is out', () => {
  const { replayDrivenSteerAt, replaySteerAt } = vm.runInNewContext(`${readPageScripts('replay-course.js')}${readPageScripts('replay-cabin.js')}
    ({ replayDrivenSteerAt, replaySteerAt })`, { document: {} });
  for (const side of [-1, 1]) {
    // Straight on for a second, and then the nose swings away from where the car goes.
    const points = Array.from({ length: 121 }, (_, i) => {
      const t = i / 40, share = Math.min(1, Math.max(0, (t - 1) / .7));
      return { t, x: t * 4, z: 0, heading: side * .8 * share * share * (3 - 2 * share), travel: 0, distance: t * 4, roll: 0, pitch: 0, stopped: false };
    });
    const course = { points, carScale: 1 }, at = time => side * replayDrivenSteerAt(course, time) / degrees;
    assert.ok(Math.max(at(.95), at(1), at(1.05)) > 6, 'no turn into the corner');
    assert.ok(at(1.9) < -30, 'no countersteer');
    assert.ok(Math.abs(at(.5)) < 1, 'the wheel wanders on the straight');
    assert.ok(Math.sign(at(1.9)) === Math.sign(side * replaySteerAt(course, 1.9)));
  }
});

test('the wheel turns eight times as far as the front wheels and never jumps', () => {
  assert.ok(Math.abs(replayWheelAt(() => .5, 3) - 4) < 1e-9);
  const step = time => time < 1 ? 0 : 1;
  for (let time = .8; time < 1.2; time += .01) assert.ok(Math.abs(replayWheelAt(step, time + .01) - replayWheelAt(step, time)) < 3);
});

test('the cabin is light enough for a phone and every corner of it can be drawn', () => {
  const hand = buildReplayCabinHand(), wrists = [[-1, [.02, .2, .02], [0, -1, 0]], [1, [.02, .2, .15], [0, -1, 0]]];
  const parts = [buildReplayCabin(), buildReplayCabinWheel(), hand, hand, buildReplayCabinArms(wrists), buildReplayCabinGlass(), buildReplayCabinBrake()];
  const triangles = parts.reduce((sum, { order }) => sum + order.length / 3, 0);
  assert.ok(triangles < 10000, `${triangles} triangles`);
  for (const { values, order, stride } of parts) {
    assert.ok(values.every(Number.isFinite));
    assert.ok(values.length / stride < 65536);
    assert.ok(order.every(index => index < values.length / stride));
  }
});

test('the light of the lamps comes and goes smoothly as the car passes under them', () => {
  const air = { every: 2.8, high: 2.6, lamps: [1.5, 1.4, 1.3], sun: .3 };
  const total = x => replayCabinLamps({ air, place: [x, .7], heading: .3, light: [1, 1, 1] }).reduce((sum, { color }) => sum + color[0], 0);
  for (let x = 0; x < 6; x += .01) assert.ok(Math.abs(total(x + .01) - total(x)) < .12, `at ${x}`);
  assert.equal(replayCabinLamps({ air, place: [0, 0], heading: 0, light: [1, 1, 1] }).length, 4);
});

test('the hands move no faster than a driver could, however the car is thrown about', () => {
  for (const drive of swings) for (let i = 1; i < drive.length; i++) for (const side of ['left', 'right']) {
    assert.ok(Math.abs(drive[i].hands[side].angle - drive[i - 1].hands[side].angle) * 30 < 520 * degrees, `${side} at ${drive[i].time}`);
  }
});

test('the arms pass clear of the levers wherever the hands are', () => {
  const apart = (a, b, c, d) => {
    let least = 9;
    for (let i = 0; i <= 20; i++) for (let j = 0; j <= 20; j++) least = Math.min(least,
      Math.hypot(...[0, 1, 2].map(k => a[k] + (b[k] - a[k]) * i / 20 - c[k] - (d[k] - c[k]) * j / 20)));
    return least;
  };
  for (let angle = -55; angle <= 160; angle += 5) for (const off of [0, 1]) for (const which of [-1, 1]) {
    const [, wrist] = replayCabinWrist(which, replayCabinHandPart(which, { angle: which * angle * degrees, off })), { shoulder, elbow } = replayCabinArm(which, wrist);
    for (const [name, lever] of Object.entries(replayCabinLevers)) for (let i = 1; i < lever.length; i++) {
      // The sleeve and the knob or the grip have half their widths between their middles.
      for (const [from, to] of [[shoulder, elbow], [elbow, wrist]]) assert.ok(apart(from, to, lever[i - 1], lever[i]) > .024, `${name} at ${which * angle}`);
    }
  }
});

test('the dial in the cabin never takes the place of the pictures on the car', () => {
  const bound = {};
  let unit = 'TEXTURE0', made = 0;
  const gl = new Proxy({ createTexture: () => `picture ${made++}`, activeTexture(name) { unit = name; }, bindTexture(_, picture) { bound[unit] = picture; },
    getUniformLocation: (_, name) => name }, { get: (own, name) => own[name] ?? (/^[A-Z0-9_]+$/.test(name) ? name : () => 1) });
  const pen = new Proxy({}, { get: (own, name) => own[name] ?? (() => {}), set: () => true });
  const { createReplayCabin, driver, air } = vm.runInNewContext(`${readPageScripts('replay-cabin.js')}
    const createReplayCarProgram = () => ({ program: 1, at: name => name, attributeAt: () => 1 }), replaySun = [.4, .8, .4];
    ({ createReplayCabin, driver: replayDriverAt(planReplayHands(() => 0, 0, 1), 0), air: { sky: [0, 0, 0], horizon: [0, 0, 0], ground: [0, 0, 0], lamps: [1, 1, 1], every: 3, high: 2, sun: 0 } })`,
  { document: { createElement: () => ({ getContext: () => pen }) } });
  const cabin = createReplayCabin(gl);
  bound.TEXTURE0 = 'livery';
  bound.TEXTURE1 = 'details';
  for (const slip of [10, 10, 40]) {
    cabin.draw({ projection: [1, 1, 1, 1], origin: [0, 0, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], eye: [0, 0, 0], ...driver, dial: { kmh: 47, slip },
      paint: [1, 1, 1], light: [1, 1, 1], air, place: [0, 0], heading: 0 });
    assert.deepEqual([bound.TEXTURE0, bound.TEXTURE1, unit], ['livery', 'details', 'TEXTURE0']);
  }
});

test('the elbows stay bent wherever the hands reach, even over the top of the wheel', () => {
  for (const which of [-1, 1]) for (let angle = -55; angle <= 160; angle += 5) {
    const [, wrist] = replayCabinWrist(which, replayCabinHandPart(which, { angle: which * angle * degrees, off: 0 })), { shoulder, elbow } = replayCabinArm(which, wrist);
    const [upper, lower, reach] = [[shoulder, elbow], [elbow, wrist], [shoulder, wrist]].map(([a, b]) => Math.hypot(...a.map((value, k) => value - b[k])));
    assert.ok(Math.acos((upper ** 2 + lower ** 2 - reach ** 2) / (2 * upper * lower)) < (angle ? 155 : 125) * degrees, `at ${which * angle}`);
  }
});

// A drive told by how far the car slides, in degrees, at each moment. It goes straight on at four car lengths a second.
function slidingCourse(slipAt, seconds = 6) {
  const points = Array.from({ length: seconds * 40 + 1 }, (_, i) => ({ t: i / 40, x: i / 10, z: 0, heading: slipAt(i / 40) * degrees, travel: 0, distance: i / 10, roll: 0, pitch: 0, stopped: false }));
  return { points, carScale: 1 };
}
const smooth = value => { const share = Math.min(1, Math.max(0, value)); return share * share * (3 - 2 * share); };

test('the handbrake is pulled on the way into a slide, and whenever the tail swings out again, and not on the straight, for a wobble, or in a slide that is held', () => {
  const { replayBrakePulls, replayCourseDriverAt } = vm.runInNewContext(`${readPageScripts('replay-course.js')}${readPageScripts('replay-cabin.js')}
    ({ replayBrakePulls, replayCourseDriverAt })`, { document: {} });
  for (const side of [-1, 1]) {
    const entry = slidingCourse(time => side * 50 * smooth((time - 2) / .6)), pulls = replayBrakePulls(entry);
    assert.equal(pulls.length, 1);
    // From when the nose starts to turn until the car is well around, and no longer.
    assert.ok(pulls[0].from > 1.8 && pulls[0].from < 2.25 && pulls[0].to - pulls[0].from > .3 && pulls[0].to < 2.8);
    const middle = (pulls[0].from + pulls[0].to) / 2, { left, right } = replayCourseDriverAt(entry, middle).hands;
    assert.ok(left.lever > .99 && left.pull > .9);
    assert.ok(right.off < .8, 'nobody steers');
    for (const time of [1.2, 3.6]) assert.equal(replayCourseDriverAt(entry, time).hands.left.lever, 0);
  }
  assert.equal(replayBrakePulls(slidingCourse(() => 0)).length, 0);
  assert.equal(replayBrakePulls(slidingCourse(time => 18 * Math.sin(time * 3))).length, 0);
  // Over to the other side, and out again after the slide has died down.
  assert.equal(replayBrakePulls(slidingCourse(time => 50 * smooth((time - 1) / .6) - 100 * smooth((time - 3) / .8))).length, 2);
  assert.equal(replayBrakePulls(slidingCourse(time => 50 * smooth((time - 1) / .6) - 30 * smooth((time - 2.4) / .6) + 40 * smooth((time - 3.6) / .6))).length, 2);
  assert.equal(replayBrakePulls(slidingCourse(time => 55 + 4 * Math.sin(time * 4))).length, 0);
  // However wildly it goes from side to side, there is time for the wheel between two pulls.
  const wild = replayBrakePulls(slidingCourse(time => 60 * Math.sin(time * 2.5), 20));
  assert.ok(wild.length > 5 && wild.every((pull, i) => !i || pull.from - wild[i - 1].to >= 1.29));
});

test('the hand on the handbrake closes around its grip, wherever it is pulled to, and its arm passes clear of the shift lever', () => {
  const [, below, top] = replayCabinLevers.brake, [foot, knob] = replayCabinLevers.shift;
  for (const pull of [0, .5, 1]) {
    const part = replayCabinHandPart(-1, { angle: -75 * degrees, off: 0, lever: 1, pull }), lever = replayCabinBrakePart(pull);
    const [low, high] = [below, top].map(at => replayCabinMoved(lever, at)), hand = [part[12], part[13], part[14]];
    const long = Math.hypot(...high.map((value, k) => value - low[k])), along = high.map((value, k) => (value - low[k]) / long);
    const share = hand.reduce((sum, value, k) => sum + (value - low[k]) * along[k], 0);
    assert.ok(Math.hypot(...hand.map((value, k) => value - low[k] - along[k] * share)) < .001 && share > long / 2 && share < long * 1.1);
    const [, wrist] = replayCabinWrist(-1, part), { elbow } = replayCabinArm(-1, wrist);
    for (let i = 0; i <= 20; i++) for (let j = 0; j <= 20; j++) assert.ok(Math.hypot(...wrist.map((value, k) => value + (elbow[k] - value) * i / 20 - foot[k] - (knob[k] - foot[k]) * j / 20)) > .019, `at ${pull}`);
  }
});

test('the bar of the handbrake has its edge toward the driver, as it is pulled along its broad way', () => {
  const { values, stride } = buildReplayCabinBrake(), foot = values.slice(0, stride * 2);
  const span = k => Math.abs(foot[k] - foot[stride + k]);
  assert.ok(span(0) > .01 && span(2) < .001, 'its broad side is turned the wrong way');
});

test('the needles of the gauges stay on their faces, and the boost rises as the car slides', () => {
  for (const kmh of [0, 40, 90, 200]) for (const slip of [0, 30, 90, 180]) {
    assert.ok(replayCabinNeedles({ kmh, slip }).every(value => value >= 0 && value <= 1));
  }
  assert.ok(replayCabinNeedles({ kmh: 60, slip: 50 })[0] > replayCabinNeedles({ kmh: 60, slip: 0 })[0] + .3);
});

test('a car takes its color however it is written', () => {
  const { replayPaintColor } = vm.runInNewContext(`${readPageScripts('replay-livery.js')}${readPageScripts('replay-car-finish.js')}${readPageScripts('replay-car.js')}
    ({ replayPaintColor })`, { document: {} });
  assert.deepEqual([...replayPaintColor('#3d4a57')], [...replayPaintColor('rgb(61, 74, 87)')]);
});

test('the mirrors on both doors are in the picture and face the eye, in a wide movie and in a square one', () => {
  const { replayMounts, aimedReplayCamera, replayCabinStuff, build } = vm.runInNewContext(
    `${readPageScripts('perspective.js', 'replay-course.js', 'replay-view.js', 'replay-cabin.js')}\n({ replayMounts, aimedReplayCamera, replayCabinStuff, build: buildReplayCabin })`);
  const { along, up, across, pitch, lens, turn } = replayMounts.cockpit, { values, stride } = build();
  const corners = [];
  for (let i = 0; i < values.length; i += stride) if (values[i + 8] === replayCabinStuff.wing) corners.push(values.slice(i, i + 6));
  assert.equal(corners.length, 8);
  for (const [width, height] of [[1280, 720], [720, 720]]) {
    const focal = lens * Math.max(Math.min(width, height * 1.95), height * 1.1), { camera } = aimedReplayCamera({}, along, up, across, turn, pitch, 0, focal);
    const seen = corners.map(([x, y, z]) => { const [a, b, ahead] = camera(x, y, z); return [a * focal / ahead / width, b * focal / ahead / height]; });
    assert.ok(seen.every(([x, y]) => Math.abs(x) < .5 && Math.abs(y) < .5), `${seen}`);
    // One at each side, clear of the middle.
    assert.equal(seen.filter(([x]) => x < -.2).length, 4);
    assert.equal(seen.filter(([x]) => x > .2).length, 4);
  }
  for (const [x, y, z, nx, ny, nz] of corners) {
    const way = [along - x, up - y, across - z];
    assert.ok(Math.abs(way[0] * nx + way[1] * ny + way[2] * nz) / Math.hypot(...way) > .8);
  }
});

test('the cabin has the measures of a real car: it fits under the roof of every kind, and the wheel is one that hands can hold', () => {
  const { replayCarTypes, replayMounts, replayCabinWheel, replayCabinStuff, build } = vm.runInNewContext(
    `${readPageScripts('replay-car-model.js', 'replay-car-types.js', 'perspective.js', 'replay-course.js', 'replay-view.js', 'replay-cabin.js')}
    ({ replayCarTypes, replayMounts, replayCabinWheel, replayCabinStuff, build: buildReplayCabin })`);
  const { values, stride } = build();
  let top = 0, crown = 0;
  for (let i = 0; i < values.length; i += stride) {
    top = Math.max(top, values[i + 1]);
    if (values[i + 8] === replayCabinStuff.helmet) crown = Math.max(crown, values[i + 1]);
  }
  // All kinds share one cabin, so it is a little high for the lowest of them.
  for (const [name, { body, positionScale }] of Object.entries(replayCarTypes)) {
    const bytes = Buffer.from(body.vertices, 'base64');
    let roof = 0;
    for (let at = 0; at < bytes.length; at += 10) if (Math.abs(bytes.readInt16LE(at) / positionScale + .05) < .1) roof = Math.max(roof, bytes.readInt16LE(at + 2) / positionScale);
    assert.ok(top < roof * 1.25, `${top} over the ${name}, which is ${roof} high`);
  }
  // The eye and the helmet are under that roof. A car length is a little over four meters.
  assert.ok(replayMounts.cockpit.up < top - .02 && crown < top - .01);
  const wide = 2 * (replayCabinWheel.radius + replayCabinWheel.thick) * 4.3;
  assert.ok(wide > .32 && wide < .42, `a wheel of ${wide} m`);
});

test('the handbrake stands next to the wheel, and the shift lever on the far side of it', () => {
  const { replayCabinWheel } = vm.runInNewContext(`${readPageScripts('replay-cabin.js')}({ replayCabinWheel })`);
  const wheel = replayCabinWheel.at[2] - replayCabinWheel.radius, { brake, shift } = replayCabinLevers;
  for (const [, , across] of brake) assert.ok(across < wheel - .03 && across > shift[0][2] + .02);
});

test('the driver sits close to the wheel: both elbows are bent wherever the hands hold it', () => {
  const { replayCabinWheel, replayCabinArm } = vm.runInNewContext(`${readPageScripts('replay-car-model.js', 'perspective.js', 'replay-course.js', 'replay-view.js', 'replay-cabin.js')}({ replayCabinWheel, replayCabinArm })`);
  const { at, radius } = replayCabinWheel;
  for (const side of [-1, 1]) {
    const { shoulder } = replayCabinArm(side, at), far = Math.hypot(at[0] - shoulder[0], at[1] - shoulder[1], at[2] + side * radius - shoulder[2]) * 4.3;
    assert.ok(far > .35 && far < .52, `${far} m from the shoulder to the wheel`);
  }
});
