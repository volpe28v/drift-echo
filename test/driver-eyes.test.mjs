import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from '../test-support/page-context.mjs';
import { pageScripts, readPageScripts } from '../test-support/page-scripts.mjs';
import { createStrictGl } from '../test-support/strict-gl.mjs';

// Every surface that draws with the graphics card tells here what it drew: how many corners each time, and the lens it was given.
const drawn = [], lenses = [];
const pen = canvas => new Proxy({ canvas, createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), createPattern: () => ({}),
  measureText: () => ({ width: 10 }), getImageData: (x, y, width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
  createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }) }, { get: (own, name) => own[name] ?? (() => {}), set: () => true });
const createElement = () => {
  const canvas = { width: 300, height: 150, style: {}, addEventListener() {}, removeEventListener() {} };
  let drawing;
  canvas.getContext = kind => drawing ??= kind === '2d' ? pen(canvas) : (() => {
    const { gl } = createStrictGl();
    return new Proxy(gl, { get: (all, name) => name === 'drawElements' ? (mode, count, ...rest) => { drawn.push(count); return all.drawElements(mode, count, ...rest); }
      : name === 'uniform4fv' ? (at, value) => { if (at?.name === 'projection') lenses.push([...value]); return all.uniform4fv(at, value); } : all[name] });
  })();
  return canvas;
};
const app = runInNewContext(readPageScripts(...pageScripts.filter(name => !['i18n.js', 'drift-dna.js'].includes(name))) +
  `\n({ createReplayCar, drawDriveReplay, replayCarModel, replayCarTypes, roundReplayBody, replayCourseDriverAt, replayCourseHeadAt, replayCameraAt, replayEyesAim, aimedReplayCamera, replayMounts, replayPoseAt, replayChaserAt, replayLeaned, replaySeatRoll,
    replayCabinHeadPart, replayCabinMoved, replayCabinHelmet, replayCabinWheel, replayGaze, replayChaserSeats, replayVisor, paintReplayVisor, paintReplayVisorRim,
    buildReplayCabin, buildReplayCabinGlass, buildReplayCabinTorso, buildReplayCabinArms, buildReplayCabinHand, buildReplayCabinHead, buildReplayCabinLegs, replayCabinFeet,
    replayCabinBody, replayCabinBodyAt, replayCabinWrist, replayCabinHandPart, planReplayHands, replayDriverAt })`,
{ document: { createElement }, console, Path2D: class { addPath() {} }, performance, atob });
const degree = Math.PI / 180, eyes = app.replayMounts.eyes, still = { up: 0, nod: 0, tip: 0 };

// Round a circle, sliding, once in five seconds, with a body that leans.
const circle = { duration: 13, carScale: 1, breadth: .43, lengthMm: 155, paint: ['#a03020', '#a03020', '#802010', '#c04030', '#a03020'],
  points: Array.from({ length: 391 }, (_, i) => {
    const t = i / 30, turn = t / 5 * Math.PI * 2;
    return { t, x: Math.cos(turn) * 3, z: Math.sin(turn) * 3, travel: turn + Math.PI / 2, heading: turn + Math.PI / 2 + .5, distance: t * 3.8, roll: .12 * Math.sin(t * 2), pitch: .04 * Math.cos(t * 3) };
  }) };

// Straight for two seconds and then round a bend to one side, with the nose along the way it goes. `side` is 1 for a bend
// toward the driver's own side of the car, which is its right, and -1 for one to the left.
function bend(side) {
  const points = [];
  let x = 0, z = 0, heading = .4, distance = 0;
  for (let i = 0; i <= 180; i++) {
    const t = i / 30;
    points.push({ t, x, z, heading, travel: heading, distance, roll: 0, pitch: 0 });
    if (t >= 2) heading += side * 1.1 / 30;
    x += Math.cos(heading) * 3 / 30;
    z += Math.sin(heading) * 3 / 30;
    distance += 3 / 30;
  }
  return { duration: 6, carScale: 1, breadth: .43, lengthMm: 155, points };
}

// The camera of a car that stands at `own`, as the driver's eyes see with the head held as `gaze` tells.
function eyesOf(gaze, own = { heading: .7, x: 1, z: 2, roll: 0, pitch: 0 }, look = null, mount = { ...eyes, pitch: 0, low: 0 }) {
  const aim = app.replayEyesAim(mount, { turn: 0, sway: 0, nod: 0, ...gaze }, still, own, look, 1280, 720), [along, up, across] = aim.seat;
  const cos = Math.cos(own.heading), sin = Math.sin(own.heading);
  const { camera } = app.aimedReplayCamera(own, own.x + cos * along - sin * across, up, own.z + sin * along + cos * across, aim.yaw, aim.pitch, aim.tilt, 600);
  // Where a place is in the picture, as shares of the distance ahead: to the right and upward. The place is told from the car:
  // ahead of it, above the floor and to its right.
  return { aim, seen: ([ahead, high, right]) => { const [x, y, depth] = camera(own.x + cos * ahead - sin * right, high, own.z + sin * ahead + cos * right); return [x / depth, y / depth]; } };
}

test('the eyes look where the head is turned: what is that far to the right of the nose is in the middle of the picture', () => {
  // The driver sits on the right of the car, and what is to the right of the car is on the right of the picture.
  const ahead = eyesOf({});
  assert.ok(ahead.seen([50, eyes.up, 20])[0] > .2 && ahead.seen([50, eyes.up, -20])[0] < -.2);
  assert.ok(eyes.across > 0);
  for (const turn of [-.9, -.5, .3, .5, 1.2]) {
    const { aim, seen } = eyesOf({ turn });
    assert.ok(Math.abs(aim.yaw - .7 - turn) < 1e-9, `turned ${aim.yaw - .7} for ${turn}`);
    // All of the turn, and not a share of it.
    const [x, y] = seen([Math.cos(turn) * 80, eyes.up, Math.sin(turn) * 80]);
    assert.ok(Math.abs(x) < .005 && Math.abs(y) < .005, `${x}, ${y} for ${turn}`);
    // And what was straight ahead has gone to the other side.
    assert.equal(Math.sign(seen([80, eyes.up, eyes.across])[0]), -Math.sign(turn));
  }
});

test('a head that sways over the right shoulder tips the picture the other way, and one that nods looks down', () => {
  for (const sway of [-.14, .1, .24]) {
    const { aim, seen } = eyesOf({ sway });
    assert.ok(Math.abs(aim.tilt + sway) < 1e-9);
    // A pole far ahead: its top goes to the left in the picture of a head that leans to the right.
    const foot = seen([60, eyes.up, eyes.across]), top = seen([60, eyes.up + 8, eyes.across]);
    assert.equal(Math.sign(top[0] - foot[0]), -Math.sign(sway));
    assert.ok(Math.abs(Math.atan2(top[0] - foot[0], top[1] - foot[1]) + sway) < .01);
  }
  for (const nod of [.05, .2]) {
    const { aim, seen } = eyesOf({ nod });
    assert.ok(Math.abs(aim.pitch - nod) < 1e-9);
    // What was level with the eyes is now above the middle.
    assert.ok(Math.abs(seen([60, eyes.up, eyes.across])[1] - Math.tan(nod)) < .01);
  }
});

test('the eyes stay in the helmet wherever the head goes, and the neck takes them along', () => {
  const { at, size } = app.replayCabinHelmet, far = Math.hypot(...at.map((value, k) => value - [eyes.along, eyes.up, eyes.across][k]));
  // Inside the helmet, behind its visor and before its middle.
  assert.ok(far < Math.min(...size) - .005 && eyes.along > at[0] && eyes.across === at[2], `${far} from the middle of the helmet`);
  for (const gaze of [{ turn: 1.2 }, { sway: .24 }, { nod: .09 }, { turn: -.8, sway: -.14, nod: .05 }]) {
    const { aim } = eyesOf(gaze), middle = app.replayCabinMoved(app.replayCabinHeadPart({ turn: 0, sway: 0, nod: 0, ...gaze }), at);
    assert.ok(Math.abs(Math.hypot(...aim.seat.map((value, k) => value - middle[k])) - far) < 1e-9);
  }
  // To the right over the shoulder, and forward with a nod: the way the helmet itself is seen to go from the cage.
  assert.ok(eyesOf({ sway: .24 }).aim.seat[2] > eyes.across + .01 && eyesOf({ sway: -.14 }).aim.seat[2] < eyes.across - .005);
  assert.ok(eyesOf({ nod: .09 }).aim.seat[0] > eyes.along + .004);
  assert.ok(eyesOf({ turn: 1 }).aim.seat[2] > eyes.across + .01);
});

test('looking round by hand starts from where the head is, and the two together reach no further than a neck does', () => {
  const { reach } = eyes;
  assert.ok(Math.abs(eyesOf({ turn: .4 }, undefined, { yaw: .3, pitch: 0 }).aim.yaw - .7 - .7) < 1e-9);
  assert.ok(Math.abs(eyesOf({ turn: .4 }, undefined, { yaw: 2.9, pitch: 0 }).aim.yaw - .7 - reach) < 1e-9);
  assert.ok(Math.abs(eyesOf({ turn: .4 }, undefined, { yaw: -2.9, pitch: 0 }).aim.yaw - .7 + reach) < 1e-9);
  assert.ok(Math.abs(eyesOf({}, undefined, { yaw: 0, pitch: .3 }).aim.pitch - .3) < 1e-9);
  // The body leans, and the eyes with it: by the half of its roll that is shown inside.
  const leaned = eyesOf({}, { heading: 0, x: 0, z: 0, roll: .2, pitch: 0 });
  const [, , across] = app.replayLeaned([eyes.along, eyes.up, eyes.across], .2 * app.replaySeatRoll, 0);
  assert.ok(Math.abs(leaned.aim.seat[2] - across) < 1e-9 && Math.abs(Math.abs(leaned.aim.tilt) - .2 * app.replaySeatRoll) < 1e-9);
  // Pulling away presses the head back, and braking lets it forward: a little, the size of a hand at most.
  const squat = eyesOf({}, { heading: 0, x: 0, z: 0, roll: 0, pitch: .08 }), level = app.replayLeaned([eyes.along, eyes.up, eyes.across], 0, .08);
  assert.ok(squat.aim.seat[0] < level[0] - .003 && squat.aim.seat[0] > level[0] - .01, `${squat.aim.seat[0] - level[0]}`);
});

test('before a bend the picture is already turned into it, to the right for one to the right and to the left for one to the left', () => {
  for (const side of [1, -1]) {
    const course = bend(side), at = 1.9;
    const pose = app.replayPoseAt(course, at), { head } = app.replayCourseDriverAt(course, at);
    // The nose still points straight on.
    assert.ok(Math.abs(pose.heading - .4) < 1e-6);
    assert.ok(side * head.turn > 5 * degree, `the head is turned ${head.turn / degree}°`);
    const seat = app.replayCameraAt(course, at, 'eyes', null, 1, { yaw: 0, pitch: 0 }, 1280, 720), cage = app.replayCameraAt(course, at, 'cockpit', null, 1, { yaw: 0, pitch: 0 }, 1280, 720);
    // As far as the head is turned, but for the little that eyes cast down from a head that leans go to its side.
    assert.ok(Math.abs(seat.yaw - pose.heading - head.turn) < .03, `${seat.yaw - pose.heading} of ${head.turn}`);
    // The middle of the picture is on the inside of where the car goes, which the camera on the cage does not show.
    const inside = [pose.x + Math.cos(pose.heading + head.turn) * 40, pose.z + Math.sin(pose.heading + head.turn) * 40];
    const [x, , depth] = seat.camera(inside[0], seat.eyeHeight, inside[1]), [fixed, , deep] = cage.camera(inside[0], cage.eyeHeight, inside[1]);
    assert.ok(Math.abs(x / depth) < .04, `${x / depth}`);
    assert.ok(side * fixed / deep > .08, `${fixed / deep}`);
    // The head leans into the bend, and the horizon tips against it.
    assert.equal(Math.sign(seat.tilt), -side);
  }
});

test('the chaser\'s driver looks as the driver ahead did at the same place', () => {
  const course = bend(1), time = 2.6, look = { yaw: 0, pitch: 0 };
  const rider = app.replayChaserAt(course, time, 1), { head } = app.replayCourseDriverAt(course, rider.at);
  const seat = app.replayCameraAt(course, time, 'tandemEyes', null, 1, look, 1280, 720), ahead = app.replayCameraAt(course, rider.at, 'eyes', null, 1, look, 1280, 720);
  assert.equal(app.replayChaserSeats.tandemEyes, 'eyes');
  assert.equal(seat.riderMount, 'eyes');
  assert.ok(rider.at < time - .3 && Math.abs(head.turn) > 5 * degree);
  // The same head in the same place, but for the tremble of the road, which goes by the clock.
  assert.ok(Math.abs(seat.yaw - ahead.yaw) < .01 && Math.abs(seat.yaw - rider.heading - head.turn) < .03, `${seat.yaw - ahead.yaw}, ${seat.yaw - rider.heading - head.turn}`);
  assert.ok(Math.hypot(seat.eyeX - ahead.eyeX, seat.eyeZ - ahead.eyeZ, seat.eyeHeight - ahead.eyeHeight) < .003);
  assert.equal(seat.focal, ahead.focal);
});

test('the camera on the cage is where it was, of the car ahead and of the one that chases', () => {
  // As the version before the driver's eyes were added told them: the place of the lens, its three angles and its length.
  const before = {
    'cockpit 1280x720': [1.8683894307700755, 0.28020676212918905, -2.4273019442892942, 7.839868333752872, 0.19969576257284077, 0.029263459293268634, 537.6],
    'cockpit 720x900': [1.8683894307700755, 0.28020676212918905, -2.4273019442892942, 7.844085414511231, 0.33963686297355117, 0.030389688396766697, 415.8],
    'tandemCockpit 1280x720': [0.7585177012308684, 0.2808450359646258, -2.970272007786405, 7.436565321677384, 0.1993928753331009, 0.04621937837740844, 537.6],
    'tandemCockpit 720x900': [0.7585177012308684, 0.2808450359646258, -2.970272007786405, 7.443289192068384, 0.33924306101714485, 0.04801281481433612, 415.8],
  };
  for (const [name, values] of Object.entries(before)) {
    const [view, size] = name.split(' '), [width, height] = size.split('x').map(Number);
    const { eyeX, eyeHeight, eyeZ, yaw, pitch, tilt, focal } = app.replayCameraAt(circle, 4.3, view, null, 1, { yaw: .3, pitch: -.1 }, width, height);
    [eyeX, eyeHeight, eyeZ, yaw, pitch, tilt, focal].forEach((value, k) => assert.ok(Math.abs(value - values[k]) < 1e-12, `${name}: ${value} was ${values[k]}`));
    // And the eyes are not there.
    const own = app.replayCameraAt(circle, 4.3, view === 'cockpit' ? 'eyes' : 'tandemEyes', null, 1, { yaw: .3, pitch: -.1 }, width, height);
    assert.ok(Math.hypot(own.eyeX - eyeX, own.eyeZ - eyeZ) > .03 && Math.abs(own.focal - focal) > 10);
  }
});

test('the head that the eyes follow is the one that is drawn in the cabin, of one plan that is made once', () => {
  const { points: own, ...rest } = bend(1);
  let read = 0;
  const watched = { ...rest, points: new Proxy(own, { get(all, name) { read++; return all[name]; } }) };
  // Asked for the head alone first: the whole drive is worked out then, and not again for the driver.
  const head = app.replayCourseHeadAt(watched, 2.4);
  assert.ok(read > own.length);
  read = 0;
  for (const time of [0, 1.9, 2.4, 2.41, 5.9]) assert.deepEqual(app.replayCourseHeadAt({ ...watched, paint: [] }, time), app.replayCourseDriverAt(watched, time).head);
  assert.deepEqual(app.replayCourseHeadAt(watched, 2.4), head);
  assert.ok(Math.abs(head.turn) > 5 * degree);
  assert.ok(read < own.length / 4, `${read} looks at the points`);
  // The head alone asks nothing of the points once the plan is there: not the hands and not the feet.
  read = 0;
  app.replayCourseHeadAt(watched, 3);
  assert.ok(read <= 1, `${read} looks at the points for a head`);
});

// The painted outside of a car as it is drawn, as flat pieces with three corners, open above its belt as it is seen from inside.
function outsideOf({ body, positionScale, shaped }) {
  const bytes = text => Uint8Array.from(Buffer.from(text, 'base64'));
  const { vertices, order } = app.roundReplayBody(bytes(body.vertices), new Uint16Array(bytes(body.indices).buffer), shaped);
  const view = new DataView(vertices.buffer, vertices.byteOffset), place = i => [0, 2, 4].map(k => view.getInt16(i * 10 + k, true) / positionScale);
  return Array.from({ length: order.length / 3 }, (_, i) => [0, 1, 2].map(k => place(order[i * 3 + k])));
}
// How far ahead of the eye the road comes into sight over the car, straight on.
function roadSeenFrom([x, y, z], model) {
  // Where the pieces cross the upright plane through the eye: lines, of which the one that stands highest in the way counts.
  let slope = Infinity;
  for (const piece of outsideOf(model)) for (const [a, b] of [[0, 1], [1, 2], [2, 0]].map(ends => ends.map(k => piece[k]))) {
    if ((a[2] - z) * (b[2] - z) > 0 || a[2] === b[2]) continue;
    const share = (z - a[2]) / (b[2] - a[2]), along = a[0] + (b[0] - a[0]) * share, up = a[1] + (b[1] - a[1]) * share;
    if (along < x + .1 || (up > model.beltline && along < .34)) continue;
    slope = Math.min(slope, (y - up) / (along - x));
  }
  return y / slope;
}

test('from both seats of the Yaris the road is seen as near as from those of the other cars, though its bonnet is higher', () => {
  const still = { ...bend(1), points: bend(1).points.map(point => ({ ...point, x: 0, z: 0, heading: 0, travel: 0, distance: 0 })) }, look = { yaw: 0, pitch: 0 };
  for (const view of ['cockpit', 'eyes', 'tandemCockpit', 'tandemEyes']) {
    const seen = Object.fromEntries(Object.entries(app.replayCarTypes).map(([name, model]) => {
      const { cabinRise } = app.createReplayCar(model), { rider, eyeX, eyeHeight, eyeZ } = app.replayCameraAt(still, 1, view, null, 1, look, 1280, 720, cabinRise);
      return [name, roadSeenFrom([eyeX - (rider?.x ?? 0), eyeHeight, eyeZ - (rider?.z ?? 0)], model)];
    }));
    const others = Object.entries(seen).filter(([name]) => !name.startsWith('yaris')).map(([, far]) => far);
    assert.equal(others.length, 24);
    for (const name of ['yaris', 'yarisStock']) assert.ok(seen[name] < Math.max(...others) * 1.1, `${view}: ${seen[name]} from the ${name}, and ${Math.max(...others)} at most from the others`);
  }
});

test('the cabin of a tall car stands higher as one piece with both seats and the mirrors, under its roof, and in no other car', () => {
  const look = { yaw: .2, pitch: .1 };
  const { values, stride } = app.buildReplayCabin();
  let top = 0;
  for (let i = 0; i < values.length; i += stride) top = Math.max(top, values[i + 1]);
  for (const [name, model] of Object.entries(app.replayCarTypes)) {
    const { cabinRise: rise } = app.createReplayCar(model);
    assert.equal(rise > 0, name.startsWith('yaris'), name);
    if (rise) assert.ok(top + rise < Math.max(...outsideOf(model).flat().filter(([x]) => Math.abs(x + .1) < .15).map(([, y]) => y)) - .005, `the roof of the ${name}`);
  }
  // With the body level the lens goes straight up, and looks the same way through the same glass.
  const level = { ...circle, points: circle.points.map(point => ({ ...point, roll: 0, pitch: 0 })) };
  for (const view of ['cockpit', 'eyes', 'mirror', 'tandemCockpit', 'tandemEyes', 'tandemMirror', 'onboard', 'road', 'wheel', 'rear', 'tandemRoad']) {
    const [low, high] = [undefined, .036].map(rise => app.replayCameraAt(level, 4.3, view, null, 1, look, 1280, 720, rise)), raised = /cockpit|eyes|mirror/i.test(view);
    assert.ok(Math.abs(high.eyeHeight - low.eyeHeight - (raised ? .036 : 0)) < 1e-12, view);
    for (const key of ['eyeX', 'eyeZ', 'yaw', 'pitch', 'tilt', 'focal']) assert.ok(Math.abs(high[key] - low[key]) < 1e-12, `${view} ${key}`);
  }
  // Seen from its own seats the cabin is where it ever was, however the car leans: nothing in it has moved to the eye.
  const placesOf = (view, cabinRise) => {
    let places;
    app.drawDriveReplay(pen({ width: 800, height: 450 }), circle, 4.3, view, { look, chased: true, car: { cabinRise, paint: () => true, paintBeams() {},
      paintCabin: (_ctx, point) => { places = [[.1, .2, .086], [-.084, .257, .086], [.03, .29, 0]].map(point); return true; } } });
    return places.flat();
  };
  for (const view of ['cockpit', 'eyes', 'tandemCockpit', 'tandemEyes']) {
    const usual = placesOf(view);
    placesOf(view, .036).forEach((value, k) => assert.ok(Math.abs(value - usual[k]) < 1e-9, view));
  }
});

// How far a place is from a flat piece with three corners.
function awayFrom(p, a, b, c) {
  const sub = (u, v) => [u[0] - v[0], u[1] - v[1], u[2] - v[2]], dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2], add = (u, v, k) => [u[0] + v[0] * k, u[1] + v[1] * k, u[2] + v[2] * k];
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap);
  const far = q => Math.hypot(...sub(p, q));
  if (d1 <= 0 && d2 <= 0) return far(a);
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return far(b);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return far(add(a, ab, d1 / (d1 - d3)));
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return far(c);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return far(add(a, ac, d2 / (d2 - d6)));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return far(add(b, sub(c, b), (d4 - d3) / (d4 - d3 + d5 - d6)));
  const all = va + vb + vc;
  return far(add(add(a, ab, vb / all), ac, vc / all));
}
function pieces({ values, order, stride }, move = place => place) {
  const places = [];
  for (let i = 0; i < values.length; i += stride) places.push(move([values[i], values[i + 1], values[i + 2]]));
  return Array.from({ length: order.length / 3 }, (_, i) => [0, 1, 2].map(k => places[order[i * 3 + k]]));
}

test('nothing that is drawn in the cabin comes so near the eyes that the picture would cut it open', () => {
  // What is nearer than `near` straight ahead is cut away, and at the corner of a picture what is further than that from the
  // eyes can still be as near as that straight ahead. The widest corner is that of a wide screen, or of a square one.
  let reach = 0;
  for (const [width, height] of [[390, 844], [720, 720], [844, 390], [1280, 720], [2560, 1080], [3440, 1080], [1600, 480]]) {
    const focal = eyes.lens * Math.max(Math.min(width, height * 1.95), height * 1.1);
    reach = Math.max(reach, eyes.near * Math.hypot(1, Math.hypot(width, height) / 2 / focal));
  }
  assert.ok(reach > eyes.near * 1.5 && reach < eyes.near * 2.5, `${reach}`);
  const hand = app.buildReplayCabinHand(), torso = app.buildReplayCabinTorso(), fixed = [...pieces(app.buildReplayCabin()), ...pieces(app.buildReplayCabinGlass())];
  const plan = app.planReplayHands(time => .9 * Math.sin(time * 2), 0, 6), { most, left, right } = app.replayGaze, { at: hub, radius, thick } = app.replayCabinWheel;
  const nearest = {};
  // A piece that has no size tells no distance, and the pieces beside it share its corners.
  const count = (name, eye, all) => { nearest[name] ??= Infinity; for (const piece of all) { const far = awayFrom(eye, ...piece); if (far < nearest[name]) nearest[name] = far; } };
  // Every way the head is planned to go, with the hands all round the wheel and on the levers.
  for (const turn of [-most, -most / 2, 0, most / 2, most]) for (const sway of [-left, 0, right]) for (const nod of [0, 5]) for (const time of [0, .4, .8, 1.2, 1.7, 2.3, 3.1, 4.4]) {
    const head = { turn: turn * degree, sway: sway * degree, nod: nod * degree }, { hands } = app.replayDriverAt(plan, time);
    const parts = [app.replayCabinHandPart(-1, hands.left), app.replayCabinHandPart(1, hands.right)];
    const wrists = [app.replayCabinWrist(-1, parts[0]), app.replayCabinWrist(1, parts[1])], body = app.replayCabinBody(wrists, head);
    const bent = pieces(torso, place => app.replayCabinBodyAt(body, place)), arms = pieces(app.buildReplayCabinArms(wrists, body));
    const gloves = parts.flatMap(part => pieces(hand, place => app.replayCabinMoved(part, place)));
    // The body squats and dives by five degrees at the most.
    for (const dive of [-5 * degree, 5 * degree]) {
      const eye = app.replayCabinMoved(app.replayCabinHeadPart(head), [eyes.along, eyes.up, eyes.across]);
      eye[0] -= dive * eyes.surge;
      count('cabin', eye, fixed);
      count('body', eye, bent);
      count('arms', eye, arms);
      count('hands', eye, gloves);
      nearest.wheel = Math.min(nearest.wheel ?? Infinity, Math.hypot(...eye.map((value, k) => value - hub[k])) - radius - thick);
    }
  }
  // With half as much again to spare, for the tremble of the road and for a screen wider than any here.
  for (const [name, far] of Object.entries(nearest)) assert.ok(far > reach * 1.5, `the ${name} comes within ${far} of the eyes, and ${reach} is cut away`);
  assert.deepEqual(Object.keys(nearest).sort(), ['arms', 'body', 'cabin', 'hands', 'wheel']);
  // The neck is the nearest of them: the camera on the cage cuts away twice as far, which from here would reach it.
  assert.ok(nearest.body < nearest.cabin && nearest.body < .012 * reach / eyes.near * 1.5);
});

test('through the driver\'s eyes the helmet is left out and nothing else is, and from the cage all is drawn as before', () => {
  const car = app.createReplayCar(app.replayCarModel), target = pen({ width: 960, height: 540 });
  const head = app.buildReplayCabinHead().order.length;
  const options = { car, lights: true, meter: true, look: { yaw: 0, pitch: 0 } };
  const shown = (view, more = {}) => {
    drawn.length = lenses.length = 0;
    app.drawDriveReplay(target, circle, 6, view, { ...options, ...more });
    return { drawn: [...drawn].sort((a, b) => a - b), lenses: lenses.map(lens => [...lens]) };
  };
  const without = (all, one) => { const rest = [...all]; rest.splice(rest.indexOf(one), 1); return rest; };
  for (const [cage, own, more] of [['cockpit', 'eyes', {}], ['tandemCockpit', 'tandemEyes', { chased: true }]]) {
    const from = shown(cage, more), seen = shown(own, more);
    assert.equal(from.drawn.filter(count => count === head).length, 1, 'the helmet is drawn once from the cage');
    assert.equal(seen.drawn.filter(count => count === head).length, 0, 'and not at all from inside it');
    // Every other part is drawn as many times as from the cage: the arms, the hands, the wheel, the dash, the mirrors, the feet.
    assert.deepEqual(seen.drawn, without(from.drawn, head));
    assert.ok(seen.drawn.length > 14);
    // What is cut away before the lens: from the cage as far as ever, and half as far before the eyes.
    const cut = near => { const far = 2; return [(far + near) / (far - near), -2 * far * near / (far - near)]; };
    const has = ({ lenses }, near) => lenses.some(lens => Math.abs(lens[2] - cut(near)[0]) < 1e-12 && Math.abs(lens[3] - cut(near)[1]) < 1e-12);
    assert.ok(has(from, .012) && !has(from, eyes.near));
    assert.ok(has(seen, eyes.near) && !has(seen, .012));
  }
  assert.equal(eyes.near, .006);
});

test('the rim of the helmet is laid over the picture from the driver\'s eyes alone, after the cabin and under what is written over it', () => {
  const course = circle;
  const picture = view => {
    const calls = [];
    const ctx = new Proxy({ canvas: { width: 800, height: 450 } }, { get: (own, name) => own[name] ?? ((...values) => { calls.push([name, ...values]); }), set: (own, name, value) => { calls.push([`set ${name}`, value]); return true; } });
    const cabins = [];
    let mirrors = 0;
    app.drawDriveReplay(ctx, course, 3, view, { look: { yaw: 0, pitch: 0 }, orbit: { yaw: .5, pitch: .3, distance: 3 }, chased: true, car: { paint: () => { calls.push(['car']); return true; }, paintBeams() {},
      get mirror() { mirrors++; return null; }, paintCabin: (_ctx, _point, given) => { calls.push(['cabin']); cabins.push(given); return true; } } });
    // The rim is kept on a small picture of its own, and laid over this one whole.
    const rim = ([name, from, x, y, wide, tall]) => name === 'drawImage' && from.width === 360 && x === 0 && y === 0 && wide === 800 && tall === 450;
    return { calls, cabins, mirrors, names: calls.map(call => rim(call) ? 'rim' : call[0]), rims: calls.filter(rim).length };
  };
  for (const view of ['eyes', 'tandemEyes']) {
    const { calls, cabins, mirrors, rims, names } = picture(view);
    assert.equal(rims, 1, view);
    assert.equal(cabins.length, 1);
    assert.equal(cabins[0].own, true);
    assert.equal(cabins[0].near, eyes.near);
    // The mirror in the cabin is asked for its picture, as from the cage.
    assert.equal(mirrors, 1);
    assert.ok(names.indexOf('rim') > names.lastIndexOf('cabin') && names.lastIndexOf('cabin') > names.lastIndexOf('car'));
    // Nothing that Safari leaves out is asked for, and nothing that is slow to draw for every picture.
    assert.ok(!calls.some(([name]) => name === 'set filter' || name === 'set shadowBlur' || name === 'getImageData'));
  }
  for (const view of ['cockpit', 'tandemCockpit', 'onboard', 'road', 'wheel', 'rear', 'tandemRoad', 'orbit']) {
    const { cabins, rims } = picture(view);
    assert.equal(rims, 0, view);
    for (const given of cabins) {
      assert.ok(!given.own, view);
      assert.equal(given.near, undefined);
    }
    assert.equal(cabins.length, view.endsWith('ockpit') ? 1 : 0, view);
  }
});

test('the switch in the cabin stands as its lamps do: lifted, or lit where they do not fold away', () => {
  const driverOf = (folds, options) => {
    let driver;
    app.drawDriveReplay(new Proxy({ canvas: { width: 800, height: 450 } }, { get: (own, name) => own[name] ?? (() => {}), set: () => true }), circle, 3, 'cockpit', { look: { yaw: 0, pitch: 0 }, ...options,
      car: { folds, paint: () => true, paintBeams() {}, mirror: null, paintCabin: (_ctx, _point, given) => { driver = given.driver; return true; } } });
    return driver;
  };
  for (const on of [0, 1]) {
    assert.equal(driverOf(null, { lights: Boolean(on), raised: 0 }).flip, on);
    assert.equal(driverOf('dial', { lights: !on, raised: on }).flip, on);
  }
  // The left hand goes to it, and the other stays at the wheel.
  const { hands: { left, right } } = driverOf(null, { lights: false, switching: { press: .5, flip: 0, rising: 1 } });
  assert.deepEqual([left.press, left.at, right.press], [.5, 'lever', undefined]);
});

test('the rim leaves the picture open, is drawn once for a size, and costs one picture laid over each after that', () => {
  const { top, low, side, bow, soft } = app.replayVisor;
  // The opening: most of the picture, with the brow and the chin bar no thicker than a twelfth of it each.
  assert.ok(top + soft < .12 && 1 - low + soft < .12 && side + soft < .08 && bow <= top);
  const places = [];
  const record = () => new Proxy({}, { get: (own, name) => own[name] ?? ((...values) => { if (/To$/.test(name)) places.push(values.slice(-2)); }), set: () => true });
  app.paintReplayVisorRim(record(), 800, 450);
  assert.ok(places.length > 8);
  // Its edge keeps to the margins: nowhere does it come into the middle of the picture, where the road and the wheel are.
  for (const [x, y] of places) assert.ok((x <= 800 * .25 || x >= 800 * .75 || y <= 450 * .1 || y >= 450 * .9) && x >= 0 && x <= 800 && y >= 0 && y <= 450, `${x}, ${y}`);

  // With a second picture to keep it on, the rim is drawn once and small, and laid over from there.
  const sheets = [], laid = [];
  const context = runInNewContext(`${readPageScripts('replay-view.js')}\n({ paintReplayVisor })`, { replayRadians: degree, document: { createElement: () => {
    const sheet = { fills: 0 };
    sheet.getContext = () => new Proxy({}, { get: (own, name) => own[name] ?? (name === 'fill' ? () => { sheet.fills++; } : () => {}), set: () => true });
    sheets.push(sheet);
    return sheet;
  } } });
  const ctx = new Proxy({}, { get: (own, name) => own[name] ?? ((...values) => { laid.push([name, ...values]); }), set: () => true });
  for (let i = 0; i < 5; i++) context.paintReplayVisor(ctx, 1920, 1080);
  assert.equal(sheets.length, 1);
  assert.equal(sheets[0].fills, 1);
  assert.deepEqual([sheets[0].width, sheets[0].height], [360, 203]);
  assert.deepEqual(laid.filter(([name]) => name === 'drawImage'), Array.from({ length: 5 }, () => ['drawImage', sheets[0], 0, 0, 1920, 1080]));
  assert.ok(!laid.some(([name]) => name === 'fill' || name === 'stroke'));
  // A picture of another shape gets a rim of its own shape.
  context.paintReplayVisor(ctx, 1080, 1920);
  assert.equal(sheets.length, 2);
  assert.deepEqual([sheets[1].width, sheets[1].height], [203, 360]);
});

test('the driver\'s eyes are a seat that can be chosen, named in both languages and told of where the seats are explained', () => {
  const read = name => readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8');
  const page = read('index.html');
  assert.match(page, /<button id="replayDriverSeat"[^>]*>[^<]*<\/button>\s*<button id="replayEyesSeat" type="button" aria-pressed="false" data-i18n="replayEyesSeat">ドライバーの目線<\/button>/);
  assert.match(read('i18n.js'), /replayEyesSeat: \["ドライバーの目線", "Driver's eyes"\]/);
  assert.match(read('drift-dna.js'), /eyesSeat: \$\('replayEyesSeat'\)/);
  assert.match(read('garage-help.html'), /視点変更<\/span> で、運転席・ドライバーの目線・車なし（路面だけ）・後輪の横・後ろの順に/);
});
