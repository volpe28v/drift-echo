import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readPageScripts } from '../test-support/page-scripts.mjs';

const { planReplayHands, replayWheelAt, buildReplayCabin, buildReplayCabinWheel, buildReplayCabinHand, buildReplayCabinArms, buildReplayCabinGlass, replayCabinLamps,
  replayDriverAt, replayCabinHandPart, replayCabinWrist, replayCabinArm, replayCabinLevers, replayCabinBrakePart, replayCabinMoved, buildReplayCabinBrake, buildReplayCabinShift, replayCabinShiftPart, buildReplayCabinHead, replayCabinHeadPart, replayCabinNeedles } =
  vm.runInNewContext(`${readPageScripts('replay-cabin.js')}
    ({ planReplayHands, replayWheelAt, buildReplayCabin, buildReplayCabinWheel, buildReplayCabinHand, buildReplayCabinArms, buildReplayCabinGlass, replayCabinLamps,
      replayDriverAt, replayCabinHandPart, replayCabinWrist, replayCabinArm, replayCabinLevers, replayCabinBrakePart, replayCabinMoved, buildReplayCabinBrake, buildReplayCabinShift, replayCabinShiftPart, buildReplayCabinHead, replayCabinHeadPart, replayCabinNeedles })`);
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
  const { replaySteerAt } = vm.runInNewContext(`${readPageScripts('replay-course.js')}${readPageScripts('replay-cabin.js')}
    ({ replaySteerAt })`, { document: {} });
  for (const side of [-1, 1]) {
    // Straight on for a second, and then the nose swings away from where the car goes.
    const points = Array.from({ length: 121 }, (_, i) => {
      const t = i / 40, share = Math.min(1, Math.max(0, (t - 1) / .7));
      return { t, x: t * 4, z: 0, heading: side * .8 * share * share * (3 - 2 * share), travel: 0, distance: t * 4, roll: 0, pitch: 0, stopped: false };
    });
    const course = { points, carScale: 1 }, at = time => side * replaySteerAt(course, time) / degrees;
    assert.ok(Math.max(at(.95), at(1), at(1.05)) > 6, 'no turn into the corner');
    assert.ok(at(1.9) < -30, 'no countersteer');
    assert.ok(Math.abs(at(.5)) < 1, 'the wheel wanders on the straight');
  }
});

test('the gyro turns the front wheels against a slide before it is deep, within what the steering and its servo can do', () => {
  const { replaySteerAt, replayRollAt } = vm.runInNewContext(`${readPageScripts('replay-course.js')}
    ({ replaySteerAt, replayRollAt })`, { document: {} });
  // The nose comes around by so many degrees in so long, while the car goes straight on.
  const slide = (degree, seconds) => ({ carScale: 1, points: Array.from({ length: 161 }, (_, i) => {
    const t = i / 40, share = Math.min(1, Math.max(0, (t - 1) / seconds));
    return { t, x: t * 4, z: 0, heading: degree * degrees * share * share * (3 - 2 * share), travel: 0, distance: t * 4, roll: 0, pitch: 0, stopped: false };
  }) });
  for (const side of [-1, 1]) {
    const deep = slide(side * 40, .8), at = time => -side * replaySteerAt(deep, time) / degrees, rolls = time => -side * replayRollAt(deep, time).angle / degrees;
    // Ahead of the slide while it grows, and as deep as the slide itself once it stands.
    assert.ok(at(1.4) > rolls(1.4) + 3, `the countersteer is late: ${at(1.4)} for ${rolls(1.4)}`);
    assert.ok(Math.abs(at(3) - 40) < .5, `a steady slide is held at ${at(3)}`);
    const wild = slide(side * 85, .3);
    let most = 0, fastest = 0;
    for (let time = 0; time < 4; time += .02) {
      most = Math.max(most, Math.abs(replaySteerAt(wild, time)) / degrees);
      fastest = Math.max(fastest, Math.abs(replaySteerAt(wild, time + .02) - replaySteerAt(wild, time)) / degrees / .02);
    }
    assert.ok(most > 52 && most < 58, `the wheels stand at ${most}`);
    assert.ok(fastest < 390, `the wheels turn ${fastest} degrees a second`);
  }
});

test('the wheel turns six times as far as the front wheels and never jumps', () => {
  assert.ok(Math.abs(replayWheelAt(() => .5, 3) - 3) < 1e-9);
  const step = time => time < 1 ? 0 : 1;
  for (let time = .8; time < 1.2; time += .01) assert.ok(Math.abs(replayWheelAt(step, time + .01) - replayWheelAt(step, time)) < 3);
});

test('the cabin is light enough for a phone and every corner of it can be drawn', () => {
  const hand = buildReplayCabinHand(), wrists = [[-1, [.02, .2, .02], [0, -1, 0]], [1, [.02, .2, .15], [0, -1, 0]]];
  const moving = vm.runInNewContext(`${readPageScripts('replay-cabin.js')}
    [buildReplayCabinLegs(replayCabinFeet()), buildReplayCabinShoe(), buildReplayCabinShoe(), ...Object.keys(replayCabinPedals).map(buildReplayCabinPedal)]`, { document: {} });
  const parts = [buildReplayCabin(), buildReplayCabinWheel(), hand, hand, buildReplayCabinArms(wrists), buildReplayCabinGlass(), buildReplayCabinBrake(), buildReplayCabinShift(), buildReplayCabinHead(), ...moving];
  const triangles = parts.reduce((sum, { order }) => sum + order.length / 3, 0);
  assert.ok(triangles < 11400, `${triangles} triangles`);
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

test('all that is built for the cabin is drawn, and its dial never takes the place of the pictures on the car', () => {
  const bound = {}, buffers = new Set(), drawn = new Set();
  let unit = 'TEXTURE0', made = 0, order = null;
  const gl = new Proxy({ createTexture: () => `picture ${made++}`, activeTexture(name) { unit = name; }, bindTexture(_, picture) { bound[unit] = picture; },
    createBuffer: () => ({}), bindBuffer(kind, buffer) { if (kind === 'ELEMENT_ARRAY_BUFFER') buffers.add(order = buffer); }, drawElements() { drawn.add(order); },
    getUniformLocation: (_, name) => name }, { get: (own, name) => own[name] ?? (/^[A-Z0-9_]+$/.test(name) ? name : () => 1) });
  const pen = new Proxy({ createLinearGradient: () => ({ addColorStop() {} }), measureText: () => ({ width: 1 }) }, { get: (own, name) => own[name] ?? (() => {}), set: () => true });
  const { createReplayCabin, driver, air } = vm.runInNewContext(`${readPageScripts('replay-cabin-logos.js', 'replay-logos.js', 'replay-cabin.js')}
    const createReplayCarProgram = () => ({ program: 1, at: name => name, attributeAt: () => 1 }), replaySun = [.4, .8, .4];
    ({ createReplayCabin, driver: { ...replayDriverAt(planReplayHands(() => 0, 0, 1), 0), head: {}, feet: { clutch: 0, brake: 0, gas: 0, over: 0, ready: 1 } }, air: { sky: [0, 0, 0], horizon: [0, 0, 0], ground: [0, 0, 0], lamps: [1, 1, 1], every: 3, high: 2, sun: 0 } })`,
  { Path2D: class {}, document: { createElement: () => ({ getContext: () => pen }) } });
  const cabin = createReplayCabin(gl);
  bound.TEXTURE0 = 'livery';
  bound.TEXTURE1 = 'details';
  for (const slip of [10, 10, 40]) {
    cabin.draw({ projection: [1, 1, 1, 1], origin: [0, 0, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], eye: [0, 0, 0], driver, dial: { kmh: 47, slip },
      paint: [1, 1, 1], light: [1, 1, 1], air, place: [0, 0], heading: 0 });
    assert.deepEqual([bound.TEXTURE0, bound.TEXTURE1, unit], ['livery', 'details', 'TEXTURE0']);
  }
  // Two parts that go by one name would leave one of them out: the handbrake was once lost to the pedal of the brake.
  assert.equal([...buffers].filter(buffer => !drawn.has(buffer)).length, 0);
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

test('the handbrake is pulled on the way into a slide and for a throw from one deep slide to the other, and both hands do the rest at the wheel', () => {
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
  const over = (deep, other, at = 4.5) => replayBrakePulls(slidingCourse(time => deep * smooth((time - 1) / .6) - (deep + other) * smooth((time - at) / .8))).length;
  assert.equal(over(60, 65), 2);
  // A small change of sides, one that comes soon after a pull, and a slide that dies down are no work for the lever.
  assert.equal(over(40, 40), 1);
  assert.equal(over(60, 65, 2.6), 1);
  assert.equal(replayBrakePulls(slidingCourse(time => 50 * smooth((time - 1) / .6) - 30 * smooth((time - 2.4) / .6) + 40 * smooth((time - 4.6) / .6))).length, 1);
  assert.equal(replayBrakePulls(slidingCourse(time => 55 + 4 * Math.sin(time * 4))).length, 0);
  // However wildly it goes from side to side, there is time for the wheel between two pulls.
  const wild = replayBrakePulls(slidingCourse(time => 60 * Math.sin(time * 2.5), 20));
  assert.ok(wild.length > 3 && wild.every((pull, i) => !i || pull.from - wild[i - 1].to >= 2.49));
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
  const { replayPaintColor } = vm.runInNewContext(`${readPageScripts('replay-livery.js')}${readPageScripts('replay-car-finish.js', 'replay-racing.js', 'replay-cabin.js', 'replay-car.js')}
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
    ({ replayCarTypes, replayMounts, replayCabinWheel, replayCabinStuff, build: () => { const cabin = buildReplayCabin(); return { stride: cabin.stride, values: [...cabin.values, ...buildReplayCabinHead().values] }; } })`);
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

test('the upper edge of the doors comes down to the bonnets in one smooth line, and a sheet leads over to them', () => {
  const { replayCarTypes, replayCabinBelt, replayCabinStuff, build } = vm.runInNewContext(
    `${readPageScripts('replay-car-model.js', 'replay-car-types.js', 'perspective.js', 'replay-course.js', 'replay-view.js', 'replay-cabin.js')}
    ({ replayCarTypes, replayCabinBelt, replayCabinStuff, build: buildReplayCabin })`);
  for (let x = -.36; x < .3; x += .01) assert.ok(replayCabinBelt(x) - replayCabinBelt(x + .01) < .003, `a step at ${x}`);
  for (const [name, { body, positionScale }] of Object.entries(replayCarTypes)) {
    const bytes = Buffer.from(body.vertices, 'base64');
    let bonnet = 0;
    for (let at = 0; at < bytes.length; at += 10) {
      const [x, y, z] = [0, 2, 4].map(k => bytes.readInt16LE(at + k) / positionScale);
      if (Math.abs(x - .3) < .025 && Math.abs(z) > .13) bonnet = Math.max(bonnet, y);
    }
    // A bonnet may stand higher, as that of a tall hatchback does. A lower one would leave a gap to look through.
    const over = bonnet - replayCabinBelt(.24);
    assert.ok(over > -.03 && over < .045, `${name}: ${replayCabinBelt(.24)} and ${bonnet}`);
  }
  // The sheet goes from side to side, from under the windscreen to where every bonnet has begun.
  const { values, stride } = build(), sheet = [];
  for (let i = 0; i < values.length; i += stride) if (values[i + 8] === replayCabinStuff.shell && values[i] > .3) sheet.push(values.slice(i, i + 3));
  assert.ok(Math.max(...sheet.map(([, , z]) => z)) > .2 && Math.min(...sheet.map(([, , z]) => z)) < -.2);
});

test('the wraps of the suit and the helmet lie clear of each other on their picture, and every logo has its whole place on one', () => {
  const { wraps, logos, mesh, arms } = vm.runInNewContext(`${readPageScripts('replay-cabin-logos.js', 'replay-cabin.js')}
    ({ wraps: replayCabinWraps, logos: replayCabinLogoShapes, mesh: buildReplayCabinLegs(replayCabinFeet()), arms: [-1, 1].map(which => buildReplayCabinArms([replayCabinWrist(which, replayCabinHandPart(which, { angle: which * 1.2, off: 0 }))])) })`, { document: {} });
  const { wide, tall, ...places } = wraps, all = Object.values(places);
  // The card makes smaller copies of a picture only where both sides are powers of two.
  for (const side of [wide, tall]) assert.equal(Math.log2(side) % 1, 0);
  for (const [i, { at: [x, y, width, height] }] of all.entries()) {
    assert.ok(x >= 0 && y >= 0 && x + width <= wide && y + height <= tall);
    for (const { at: [a, b, c, d] } of all.slice(i + 1)) assert.ok(x + width + 12 <= a || a + c + 12 <= x || y + height + 12 <= b || b + d + 12 <= y);
  }
  for (const [name, { at, long, round, high, logos: list }] of Object.entries(places)) {
    // The corners of each logo, in its own measures along and about, so that none is cut at an end and none covers another.
    const boxes = list.map(([logo, a, b, size, turn]) => {
      const { wide: w, tall: h } = logos[logo], across = size * h / w, lies = Math.abs(turn) !== 90;
      return long ? [a, b * round, lies ? size : across, lies ? across : size] : [a * 2 * Math.PI, b, size / Math.cos(b), across];
    }), end = long ?? 2 * Math.PI, about = long ? round : 2 * Math.PI;
    for (const [i, [a, b, w, h]] of boxes.entries()) {
      if (long) assert.ok(a - w / 2 > 0 && a + w / 2 < end, `${name} ${list[i][0]} goes over an end`);
      else assert.ok(b + h / 2 < high && b - h / 2 > high - at[3] / at[2] * 2 * Math.PI, `${name} ${list[i][0]} goes over an end`);
      for (const [k, [c, d, v, g]] of boxes.entries()) {
        if (k <= i) continue;
        const near = value => Math.abs(value - Math.round(value / about) * about), apart = long ? [Math.abs(a - c), near(b - d)] : [near(a - c), Math.abs(b - d)];
        assert.ok(apart[0] > (w + v) / 2 || apart[1] > (h + g) / 2, `${name}: ${list[i][0]} ${i} and ${list[k][0]} ${k} meet`);
      }
    }
  }
  // Each limb runs around its wrap once, from 0 to 1 past the number that tells which one it is.
  const cloth = (from, stuff) => { const found = []; for (let i = 0; i < from.values.length; i += from.stride) if (from.values[i + 8] === stuff) found.push(from.values[i + 6]); return found; };
  const span = list => [Math.min(...list), Math.max(...list)];
  assert.deepEqual([...arms.map(arm => span(cloth(arm, 19))), span(cloth(mesh, 19).filter(value => value < 5.5)), span(cloth(mesh, 19).filter(value => value > 5.5))], [[0, 1], [2, 3], [4, 5], [6, 7]]);
});

test('the driver changes up as the car gathers speed and down where it is slow, but never in a deep slide or across a pull', () => {
  const { replayGearShifts, replayBrakePulls, replayCourseDriverAt } = vm.runInNewContext(`${readPageScripts('replay-course.js')}${readPageScripts('replay-cabin.js')}
    ({ replayGearShifts, replayBrakePulls, replayCourseDriverAt })`, { document: {} });
  const smooth = share => { const t = Math.min(1, Math.max(0, share)); return t * t * (3 - 2 * t); };
  // A drive told by its speed and its slide at each moment.
  const drive = (speedAt, slipAt = () => 0, seconds = 8) => {
    let x = 0;
    return { carScale: 1, points: Array.from({ length: seconds * 40 + 1 }, (_, i) => ({ t: i / 40, x: x += speedAt(i / 40) / 40, z: 0, heading: slipAt(i / 40) * degrees, travel: 0, distance: x, roll: 0, pitch: 0, stopped: false })) };
  };
  const gears = (course, pulls = replayBrakePulls(course)) => Array.from(replayGearShifts(course, pulls), ({ gear }) => gear);
  const lap = time => 2 + 3 * smooth((time - 1) / 1.5) - 3 * smooth((time - 4) / 1.5);
  assert.deepEqual(gears(drive(lap)), [3, 2]);
  assert.deepEqual(gears(drive(() => 2)), []);
  assert.deepEqual(gears(drive(() => 5)), []);
  assert.deepEqual(gears(drive(lap, () => 60)), []);
  // A pull of the handbrake is never cut into, and the hand has the time to get there.
  const pulls = [{ from: 1.9, to: 2.4 }];
  for (const { from, to } of replayGearShifts(drive(lap), pulls)) assert.ok(to <= 1.9 - .2 || from >= 2.4 + .4, `${from} to ${to}`);

  // The hand is on the knob whenever the lever moves, and moves without a jump, also from one lever straight to the other.
  const course = drive(lap, time => 50 * smooth((time - 2.55) / .6)), found = replayGearShifts(course, replayBrakePulls(course));
  assert.ok(found.length > 0 && replayBrakePulls(course).length > 0);
  let before = null;
  for (let time = 0; time < 8; time += 1 / 60) {
    const { left } = replayCourseDriverAt(course, time).hands, part = replayCabinHandPart(-1, left), place = Array.from(part).slice(12, 15);
    if (before) {
      const moved = Math.hypot(...place.map((value, k) => value - before.place[k])) * 4.3 * 60;
      assert.ok(moved < 4, `${moved} m/s at ${time}`);
      if (Math.abs(left.gear - before.gear) > .01) {
        assert.ok(left.lever > .97 && left.shift > .97, `the lever moves by itself at ${time}`);
        const knob = replayCabinMoved(replayCabinShiftPart(left.gear), replayCabinLevers.shift[1]);
        assert.ok(Math.hypot(...knob.map((value, k) => value - place[k])) < .008);
      }
    }
    before = { place, gear: left.gear };
  }
});

test('the hands sit at a quarter to three, stay on the rim for a little steering, and one of them stays low in a big turn', () => {
  for (const { hands: { left, right } } of handsOf(() => 0, 2)) assert.ok(Math.abs(left.angle + 94 * degrees) < .01 && Math.abs(right.angle - 94 * degrees) < .01);
  for (const { time, hands: { left, right } } of handsOf(time => .05 * Math.sin(time * 3))) assert.ok(left.off < .01 && right.off < .01, `a hand lets go at ${time}`);
  const turned = handsOf(time => Math.min(.6, Math.max(0, time - 1) * .6)).filter(({ time }) => time > 1.1 && time < 2);
  for (const { time, hands: { right } } of turned) assert.ok(right.angle > 90 * degrees && right.angle < 137 * degrees, `${right.angle / degrees} at ${time}`);

  // Beside the wheel the wrist is below the hand, and over the top it is on the driver's side of it. It is never above.
  for (const which of [-1, 1]) for (let angle = -45; angle <= 135; angle += 15) {
    const part = replayCabinHandPart(which, { angle: which * angle * degrees, off: 0 }), [, wrist] = replayCabinWrist(which, part);
    assert.ok(wrist[1] < part[13] + .012, `the wrist is above the hand at ${angle}`);
    if (angle > 60 && angle < 120) assert.ok(wrist[1] < part[13] - .005, `the wrist is not below the hand at ${angle}`);
  }
});

test('the right forearm lies nearly level as its hand goes across, the left one comes from below, and no wrist is folded', () => {
  for (const which of [-1, 1]) {
    const armAt = angle => {
      const [side, wrist, way] = replayCabinWrist(which, replayCabinHandPart(which, { angle: which * angle * degrees, off: 0 })), { elbow } = replayCabinArm(side, wrist);
      const arm = wrist.map((value, k) => value - elbow[k]), size = Math.hypot(...arm) * Math.hypot(...way);
      return { elbow, wrist, slope: Math.asin(arm[1] / Math.hypot(...arm)) / degrees, bent: Math.acos(arm.reduce((sum, value, k) => sum + value * way[k], 0) / size) / degrees };
    };
    const { slope } = armAt(-38);
    assert.ok(which > 0 ? Math.abs(slope) < 25 : slope > 30 && slope < 65, `the forearm slopes by ${slope}`);
    // At rest each elbow is below its hand: the left one nearly right below, and the right one toward the door.
    const { elbow, wrist } = armAt(94), outside = which * (elbow[2] - wrist[2]);
    assert.ok(elbow[1] < wrist[1] && (which > 0 ? outside > .01 : Math.abs(outside) < .025), `the elbow is ${outside} outside of the hand`);
    for (let angle = which < 0 ? -58 : -44; angle <= 110; angle += 4) assert.ok(armAt(angle).bent < 75, `the wrist is bent by ${armAt(angle).bent} at ${angle}`);
  }
});

test('the arms are as long as those of a person, reach all there is to reach, and keep out of the body', () => {
  const metres = (a, b) => Math.hypot(...a.map((value, k) => value - b[k])) * 4.3;
  const poses = [-135, -120, -94, -60, 0, 42, 58].map(angle => ({ angle: angle * degrees, off: 0 }));
  for (const which of [-1, 1]) for (const pose of [...poses, ...which < 0 ? [{ angle: -1.6, off: 0, lever: 1 }, { angle: -1.6, off: 0, lever: 1, shift: 1, gear: 1 }] : []]) {
    const part = replayCabinHandPart(which, { ...pose, angle: -which * pose.angle }), [side, wrist] = replayCabinWrist(which, part), { shoulder, elbow } = replayCabinArm(side, wrist);
    const upper = metres(shoulder, elbow), lower = metres(elbow, wrist), hand = metres(wrist, Array.from(part).slice(12, 15));
    assert.ok(upper > .27 && upper < .33 && lower > .23 && lower < .28 && hand > .09 && hand < .14, `${upper}, ${lower} and ${hand} m`);
    // The body is about .027 by .04 around where the driver sits.
    if (elbow[1] < .165) assert.ok(Math.hypot((elbow[0] + .076) / .027, (elbow[2] - .086) / .04) > 1.4, `the elbow is in the body at ${pose.angle / degrees}`);
  }
});

test('the driver looks into the corner ahead of the car, leans into it, and the head never jerks', () => {
  const { planReplayHead } = vm.runInNewContext(`${readPageScripts('replay-course.js')}${readPageScripts('replay-cabin.js')}({ planReplayHead })`, { document: {} });
  const smooth = share => { const t = Math.min(1, Math.max(0, share)); return t * t * (3 - 2 * t); };
  // A drive at an even speed: which way it goes at a time, and how far its nose is turned from that, to the right.
  const drive = (wayAt, slipAt, seconds = 8) => {
    let x = 0, z = 0;
    return { carScale: 1, points: Array.from({ length: seconds * 40 + 1 }, (_, i) => {
      const t = i / 40, way = wayAt(t) * degrees;
      x += Math.cos(way) / 10; z += Math.sin(way) / 10;
      return { t, x, z, heading: Math.atan2(Math.sin(way + slipAt(t) * degrees), Math.cos(way + slipAt(t) * degrees)), travel: 0, distance: i / 10, roll: 0, pitch: 0, stopped: false };
    }) };
  };
  const jerks = (headAt, seconds = 8) => { for (let time = 0; time < seconds; time += 1 / 60) assert.ok(Math.abs(headAt(time + 1 / 60).turn - headAt(time).turn) * 60 < 200 * degrees, `the head jerks at ${time}`); };
  for (const value of Object.values(planReplayHead(drive(() => 0, () => 0))(3))) assert.ok(Math.abs(value) < 1e-6);
  for (const side of [-1, 1]) {
    // On a way that goes straight on, with the nose out to one side, the driver looks over to the other.
    const aside = planReplayHead(drive(() => 0, time => side * 50 * smooth((time - 2) / .5)));
    assert.ok(-side * aside(5).turn > 20 * degrees);
    jerks(aside);
    // In a long drift around a corner the driver looks and leans to the inside, although the nose is far inside already.
    // A car that goes around more than once does not turn the head over to the other side.
    const around = planReplayHead(drive(time => side * 130 * time, () => side * 45));
    for (let time = 1; time < 6; time += .1) assert.ok(side * around(time).turn > 10 * degrees && side * around(time).turn < 50 * degrees && side * around(time).sway > 5 * degrees, `${side} at ${time}: ${around(time).turn / degrees}`);
    jerks(around, 6);
    // From one corner into the other, at the fourth second: the eyes are there first, then the shoulders, and then the car.
    const swing = planReplayHead(drive(time => side * (time < 4 ? 100 * time : 800 - 100 * time), time => side * 40 * (1 - 2 * smooth((time - 3.7) / .6))));
    const over = part => { let time = 5; while (time > 2 && side * swing(time)[part] < 0) time -= .01; return time; };
    assert.ok(over('turn') > 2.7 && over('turn') < 3.5 && over('sway') > over('turn') && over('sway') < 3.8, `${over('turn')} ${over('sway')}`);
    jerks(swing);
  }

  // Turned to the right the visor goes to the right, and the neck goes only a little along with the shoulders.
  const part = replayCabinHeadPart({ turn: .6, sway: .1, nod: .05 }), front = replayCabinMoved(part, [1, 0, 0], 0), neck = replayCabinMoved(part, [-.083, .22, .086]);
  assert.ok(front[2] > .5 && replayCabinMoved(part, [0, 1, 0], 0)[2] > 0 && replayCabinMoved(part, [0, 1, 0], 0)[0] > 0);
  assert.ok(neck[2] > .087 && Math.hypot(neck[0] + .083, neck[1] - .22, neck[2] - .086) < .006);
  const still = replayCabinMoved(replayCabinHeadPart(), [-.083, .22, .086]);
  assert.ok(Math.hypot(still[0] + .083, still[1] - .22, still[2] - .086) < 1e-9);
});

test('the shoulder of a hand that goes over the wheel comes along, the body leans with the head, and hips and belts stay where they are', () => {
  const { bodyOf, at, arm, wristOf, neck, headPart, moved } = vm.runInNewContext(`${readPageScripts('replay-cabin.js')}
    ({ bodyOf: replayCabinBody, at: replayCabinBodyAt, arm: replayCabinArm, neck: replayCabinNeck, headPart: replayCabinHeadPart, moved: replayCabinMoved,
      wristOf: (which, angle, more) => replayCabinWrist(which, replayCabinHandPart(which, { angle, off: 0, ...more })) })`, { document: {} });
  const wrists = (left, right, more) => [wristOf(-1, left * degrees, more), wristOf(1, right * degrees)], shoulder = (body, side) => at(body, [-.064, .198, .086 + side * .044]);
  const calm = bodyOf(wrists(-94, 94));
  assert.ok(Math.abs(calm.twist) < .015, `the driver sits askew: ${calm.twist}`);
  for (const [side, set] of [[1, wrists(-120, -35)], [-1, wrists(35, 120)]]) {
    const body = bodyOf(set), ahead = shoulder(body, side)[0] - shoulder(calm, side)[0];
    // Some three to five centimetres of a real driver.
    assert.ok(ahead * 4.3 > .025 && ahead * 4.3 < .05, `${ahead * 4.3} m`);
    assert.ok(shoulder(body, -side)[0] < shoulder(calm, -side)[0]);
    assert.deepEqual(Array.from(arm(side, set[side < 0 ? 0 : 1][1], body).shoulder), Array.from(shoulder(body, side)));
  }
  assert.ok(shoulder(bodyOf(wrists(-94, 75, { lever: 1, pull: 1 })), -1)[0] > shoulder(calm, -1)[0] + .002, 'the shoulder stays behind when the hand is at the lever');
  const head = { sway: .2, nod: .06 }, leant = bodyOf(wrists(-94, 94), head), base = [-.083, .22, .086], was = Array.from(moved(headPart(), base)), is = Array.from(moved(headPart(head), base));
  // The neck of the body and that of the helmet are one.
  at(leant, base).forEach((value, k) => { if (k !== 1) assert.ok(Math.abs(value - at(calm, base)[k] - (is[k] - was[k])) < .0012, 'the neck comes off'); });
  const wild = { twist: .3, lean: neck({ sway: .25, nod: .1 }) };
  for (const place of [[-.07, .085, .11], [-.285, .2, .11]]) at(wild, place).forEach((value, k) => assert.ok(Math.abs(value - place[k]) < 1e-9, 'the seat or the belts let go'));
});

test('no logo on the suit is cut off, covered or crushed, however the driver holds the wheel', () => {
  const cabin = vm.runInNewContext(`${readPageScripts('replay-cabin-logos.js', 'replay-cabin.js')}({ wraps: replayCabinWraps, logos: replayCabinLogoShapes, stuff: replayCabinStuff, still: buildReplayCabin(), hand: buildReplayCabinHand(), legs: [{}, { ready: 1 }, { ready: 1, clutch: 1, gas: 1 }, { ready: 1, clutch: 1, over: 1, brake: 1 }].map(feet => buildReplayCabinLegs(replayCabinFeet(feet))),
    arms: poses => poses.map(([pair, head]) => {
      const wrists = pair.map(([which, pose]) => replayCabinWrist(which, replayCabinHandPart(which, pose))), body = replayCabinBody(wrists, head), torso = buildReplayCabinTorso();
      for (let i = 0; i < torso.values.length; i += torso.stride) replayCabinBodyAt(body, torso.values.slice(i, i + 3)).forEach((value, k) => { torso.values[i + k] = value; });
      return { arms: buildReplayCabinArms(wrists, body), torso };
    }) })`, { document: {} });
  const minus = (a, b) => a.map((value, k) => value - b[k]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const faces = ({ values, order }) => Array.from({ length: order.length / 3 }, (_, i) => {
    const corners = [0, 1, 2].map(k => Array.from(values.slice(order[i * 3 + k] * 10, order[i * 3 + k] * 10 + 10))), places = corners.map(corner => corner.slice(0, 3));
    return { places, ups: corners.map(corner => corner.slice(3, 6)), flat: corners.map(corner => corner.slice(6, 8)), stuff: corners[0][8], low: [0, 1, 2].map(k => Math.min(...places.map(p => p[k])) - .031), high: [0, 1, 2].map(k => Math.max(...places.map(p => p[k])) + .031) };
  });
  const over = (from, way, list, reach = .03) => list.some(({ places: [a, b, c], low, high }) => {
    if (from.some((value, k) => value < low[k] || value > high[k])) return false;
    const e = minus(b, a), f = minus(c, a), h = cross(way, f), k = dot(e, h);
    if (Math.abs(k) < 1e-14) return false;
    const s = minus(from, a), u = dot(s, h) / k, q = cross(s, e), v = dot(way, q) / k, far = dot(f, q) / k;
    return u >= 0 && v >= 0 && u + v <= 1 && far > 0 && far < reach;
  });
  const placeOn = (list, u, v) => {
    for (const { flat: [a, b, c], places, ups } of list) {
      const whole = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      if (Math.abs(whole) < 1e-12) continue;
      const s = ((u - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (v - a[1])) / whole, r = ((b[0] - a[0]) * (v - a[1]) - (u - a[0]) * (b[1] - a[1])) / whole;
      if (s >= -1e-6 && r >= -1e-6 && s + r <= 1 + 1e-6) return [places, ups].map(set => [0, 1, 2].map(k => set[0][k] * (1 - s - r) + set[1][k] * s + set[2][k] * r));
    }
    return null;
  };
  const still = faces(cabin.still), legs = cabin.legs.map(faces), made = cabin.arms([[-94, 94, {}], [-120, 60, {}, { sway: .24, nod: .08 }], [-60, 120, {}, { sway: -.14, nod: .08 }], [-94, 75, { lever: 1, pull: 1 }], [-94, 94, {}, { sway: .24, nod: .08 }], [-94, 94, {}, { sway: -.14, nod: .08 }]].map(([left, right, more, head]) =>
    [[[-1, { angle: left * degrees, off: 0, ...more }], [1, { angle: right * degrees, off: 0 }]], head]));
  const torsos = made.map(({ torso }) => faces(torso)), sets = made.map(({ arms }, i) => [...faces(arms), ...torsos[i]]);
  for (const [name, first] of Object.entries({ left: 0, right: 2, leftLeg: 4, rightLeg: 6, body: 0 })) {
    const arm = name === 'left' || name === 'right', leg = name.endsWith('Leg'), wrap = cabin.wraps[name];
    // The legs move with the pedals, and the arms with the wheel. The body leans, and an arm that swings past it hides a logo only for that moment. One leg passes the other at a hand's breadth, and covers nothing from there.
    for (const set of arm ? sets.map(set => [...set, ...legs[1]]) : leg ? legs.map(set => [...sets[0], ...set]) : [0, 4, 5].map(i => [...sets[i], ...legs[1]])) {
      const cloth = set.filter(face => face.stuff === (name === 'body' ? cabin.stuff.suit : cabin.stuff.jacket) && face.flat.every(([u]) => name === 'body' || (u >= first - .01 && u <= first + 1.01)));
      for (const [logo, along, round, size, turn] of wrap.logos) {
        const tall = size * cabin.logos[logo].tall / cabin.logos[logo].wide, c = Math.cos(turn * degrees), s = Math.sin(turn * degrees), what = `${logo} at ${along}, ${round} of ${name}`;
        for (const y of [-.48, 0, .48]) {
          let before = null;
          for (const x of [-.48, -.24, 0, .24, .48]) {
            const at = placeOn(cloth, first + (((round + (x * size * s + y * tall * c) / wrap.round) % 1) + 1) % 1, along + x * size * c - y * tall * s);
            assert.ok(at, `${what} is cut off`);
            const [place, up] = at, long = Math.hypot(...up), way = up.map(value => value / long);
            assert.ok(!over(place.map((value, k) => value + way[k] * .0009), way, [...still, ...set], leg ? .016 : .03), `${what} is covered`);
            if (before) { const share = Math.hypot(...minus(place, before)) / (size * .24); assert.ok(share > .62 && share < 1.45, `${what} is crushed to ${share}`); }
            before = place;
          }
        }
      }
    }
  }
  // On a glove they keep to the back of the hand, and do not go around its edges.
  const hand = faces(cabin.hand).filter(face => face.flat.every(([u]) => u >= 1.99));
  for (const name of ['leftGlove', 'rightGlove']) for (const [logo, along, round, size, turn] of cabin.wraps[name].logos) {
    assert.equal(turn, -90);
    const ways = [-.5, 0, .5].map(x => { const at = placeOn(hand, 2 + round - x * size / cabin.wraps[name].round, along); assert.ok(at, `${logo} is cut off`); return at[1].map(value => value / Math.hypot(...at[1])); });
    assert.ok(Math.min(dot(ways[0], ways[1]), dot(ways[1], ways[2])) > .72, `${logo} goes around the edge of the ${name}`);
  }
});

test('the logos on the lid of the glove box are whole, and nothing of the cabin stands between them and the camera', () => {
  const { fittings, lid, logos, mesh, mount } = vm.runInNewContext(`${readPageScripts('perspective.js', 'replay-course.js', 'replay-view.js', 'replay-cabin-logos.js', 'replay-cabin.js')}
    ({ fittings: replayCabinFittings, lid: replayCabinLid, logos: replayCabinLogoShapes, mesh: buildReplayCabin(), mount: replayMounts.cockpit })`, { document: {} });
  const eye = [mount.along, mount.up, mount.across], [, , wide, tall] = fittings.places.lid, { values, order, stride } = mesh;
  const sub = (a, b) => a.map((value, i) => value - b[i]), dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const corner = k => Array.from(values.slice(order[k] * stride, order[k] * stride + 3));
  // The lid is as long for its height as its place on the picture, or a logo would be stretched.
  const across = lid[1][2] - lid[0][2], down = lid[0][1] - lid[3][1];
  assert.ok(Math.abs(across / down / (wide / tall) - 1) < .02);
  let last = 0;
  for (const [name, x, size] of fittings.logos) {
    const high = size * logos[name].tall / logos[name].wide;
    assert.ok(x - size / 2 > last + 20 && x + size / 2 < wide - 30 && high < tall * .8, `${name} has no room`);
    last = x + size / 2;
    for (const u of [-.5, -.25, 0, .25, .5]) for (const v of [-.5, .5]) {
      const place = [lid[0][0], lid[0][1] - (.5 + v * high / tall) * down, lid[0][2] + (x + u * size) / wide * across], way = sub(place, eye);
      for (let k = 0; k < order.length; k += 3) {
        const a = corner(k), e = sub(corner(k + 1), a), f = sub(corner(k + 2), a), p = cross(way, f), det = dot(e, p);
        if (Math.abs(det) < 1e-12) continue;
        const from = sub(eye, a), i = dot(from, p) / det, q = cross(from, e), j = dot(way, q) / det, far = dot(f, q) / det;
        assert.ok(!(i >= 0 && j >= 0 && i + j <= 1 && far > .01 && far < .995), `${name} is covered at ${u} ${v}`);
      }
    }
  }
});

const drivenFeet = course => vm.runInNewContext(`${readPageScripts('replay-course.js')}${readPageScripts('replay-cabin.js')}
  const pulls = replayBrakePulls(course), shifts = replayGearShifts(course, pulls); ({ pulls, shifts, plan: planReplayPedals(course, pulls, shifts), at: time => replayCourseDriverAt(course, time).feet })`, { document: {}, course });

test('the clutch is down through every pull of the handbrake, and the right foot is never on two pedals', () => {
  for (const side of [-1, 1]) {
    const { pulls, plan, at } = drivenFeet(slidingCourse(time => side * (60 * smooth((time - 1) / .6) - 125 * smooth((time - 4.5) / .8))));
    assert.equal(pulls.length, 2);
    for (const pull of pulls) {
      for (const share of [.3, .6, 1]) assert.ok(at(pull.from + (pull.to - pull.from) * share).clutch > .9);
      assert.ok(at(pull.to + .4).clutch === 0, 'the clutch is not let up');
    }
    for (let i = 1; i < plan.count; i++) for (const name of ['clutch', 'brake', 'gas', 'over', 'ready']) {
      assert.ok(plan[name][i] >= 0 && plan[name][i] <= 1);
      // A foot is quick, but takes its time from one pedal to the other.
      assert.ok(Math.abs(plan[name][i] - plan[name][i - 1]) < .5, `${name} jumps`);
    }
    assert.ok(plan.gas.every((gas, i) => Math.min(gas, plan.brake[i]) < .02));
    assert.ok(at(2.4).gas > .5, 'nobody holds the slide');
  }
});

test('the clutch is held through a change of gear beside a pull, comes up slowly after it, and the left foot rests when it is not needed', () => {
  const plan = (pulls, shifts, angle = () => 45, long = 14) => vm.runInNewContext(`${readPageScripts('replay-course.js')}${readPageScripts('replay-cabin.js')}
    planReplayPedals(course, pulls, shifts)`, { document: {}, course: slidingCourse(angle, long), pulls, shifts });
  const made = plan([{ from: 3, to: 3.5 }, { from: 6, to: 6.5 }, { from: 12, to: 12.5 }], [{ from: 4.05, to: 4.27 }]), at = (name, time) => made[name][Math.round((time - made.from) / made.step)];
  // The pull and the change of gear leave no time to let the clutch up between them.
  assert.equal(made.spans.clutch.filter(span => !span.kick).length, 3);
  for (let time = 3.2; time < 4.27; time += .05) assert.ok(at('clutch', time) > .9, `the clutch comes up at ${time}`);
  const falls = made.clutch.filter((value, i) => i * made.step + made.from > 6.4 && i * made.step + made.from < 7 && value > .02 && value < .98).length * made.step;
  assert.ok(falls > .15 && falls < .24);
  // Over the clutch between two uses that are close, and on the rest long before and after.
  for (const [time, over] of [[1.5, 0], [5.2, 1], [8, 0], [11, 0], [12.2, 1]]) assert.equal(at('ready', time), over);
  assert.ok(plan([], []).ready.every(value => value === 0), 'the foot hangs over the clutch through a steady slide');
});

test('the right foot does not tremble on the throttle, and still answers a slide that dies down', () => {
  const swing = (list, i, j) => Math.max(...list.slice(i, j)) - Math.min(...list.slice(i, j));
  const shaky = drivenFeet(slidingCourse(time => 45 * smooth((time - .5) / .6) + 3 * Math.sin(time * 9), 8)).plan;
  assert.ok(swing(shaky.gas, Math.round(2.5 / shaky.step), Math.round(6 / shaky.step)) < .06);
  const dying = drivenFeet(slidingCourse(time => 45 * smooth((time - .5) / .6) - 25 * smooth((time - 4) / .7), 8)).plan;
  assert.ok(swing(dying.gas, Math.round(3 / dying.step), Math.round(5 / dying.step)) > .03);
});

test('a slide that dies down and grows again gets a short kick of the clutch with the throttle open, and one that is held gets none', () => {
  const kicks = angle => drivenFeet(slidingCourse(angle));
  const { plan, at } = kicks(time => 45 * smooth((time - .8) / .6) - 9 * smooth((time - 2.6) / .4) + 9 * smooth((time - 3.05) / .4)), found = plan.spans.clutch.filter(span => span.kick);
  assert.equal(found.length, 1);
  const [{ from, to }] = found;
  assert.ok(from > 2.6 && to < 3.5 && to - from < .4);
  assert.ok(at((from + to) / 2).clutch > .9 && at((from + to) / 2).gas > .4);
  assert.equal(kicks(time => 45 * smooth((time - .8) / .6)).plan.spans.clutch.filter(span => span.kick).length, 0);
});

test('the feet stay over the floor and clear of each other, reach their pedals, and the legs keep their length', () => {
  const { feet, knee, pad, moved, ankle, leg } = vm.runInNewContext(`${readPageScripts('replay-cabin.js')}
    ({ feet: replayCabinFeet, knee: replayCabinKnee, pad: replayCabinPadAt, moved: replayCabinMoved, ankle: replayCabinShoe.ankle, leg: replayCabinLeg })`, { document: {} });
  const far = (a, b) => Math.hypot(...a.map((value, i) => value - b[i])), steps = [0, .25, .5, .75, 1];
  for (const clutch of steps) for (const ready of clutch ? [1] : steps) for (const over of steps) for (const press of steps) {
    const { left, right } = feet({ clutch, ready, over, gas: over ? 0 : press, brake: over === 1 ? press : 0 });
    for (const [side, part] of [[-1, left], [1, right]]) {
      for (const x of [0, .03, .06]) assert.ok(moved(part, [x, 0, 0])[1] > .0385, 'a sole goes through the floor');
      assert.ok(moved(part, [.06, .006, 0])[0] < .189, 'a toe goes through the wall');
      const at = moved(part, ankle), { hip, knee: bend } = knee(side, at);
      assert.ok(Math.abs(far(hip, bend) - leg.thigh) < 1e-6 && Math.abs(far(bend, at) - leg.shin) < 1e-6 && far(hip, at) < (leg.thigh + leg.shin) * .97);
      assert.ok(bend[1] > .115 && bend[1] < .142);
    }
    for (const x of [0, .03, .06]) assert.ok(moved(right, [x, 0, 0])[2] - moved(left, [x, 0, 0])[2] > .0205, 'the shoes meet');
    const under = (part, name, pressed) => { const [x, y, z] = pad(name, pressed), sole = moved(part, [far(moved(part, [0, 0, 0]), [x, y, z]), 0, 0]); return far(sole, [x, y, z]); };
    if (clutch >= .25) assert.ok(under(left, 'clutch', clutch) < .004, 'the clutch goes down by itself');
    if (!over) assert.ok(under(right, 'gas', press) < .004);
    if (over === 1) assert.ok(under(right, 'brake', press) < .004);
    // The toes point out on the throttle, and ahead on the brake.
    const [heel, toe] = [0, .06].map(x => moved(right, [x, 0, 0])), out = Math.atan2(toe[2] - heel[2], toe[0] - heel[0]) / degrees;
    if (!over) assert.ok(out > 12.5 && out < 20);
    if (over === 1) assert.ok(Math.abs(out) < 6);
  }
});
