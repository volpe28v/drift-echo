import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from '../test-support/page-context.mjs';
import { pageScripts, readPageScripts } from '../test-support/page-scripts.mjs';

// Every script of the page but the one that runs the page itself. The texts are left out too, so that a label reads as
// its name here.
const source = readPageScripts(...pageScripts.filter(name => !['i18n.js', 'drift-dna.js'].includes(name)));
const { replayDroneAt, driveSlides, createReplayCourse, replayPoseAt, replaySteerAt, drawDriveReplay, buildReplayFloorTexture, replayCarTypes, replayLamps, createReplaySmoke, replaySmokeAt, planReplayCuts, createReplayCutaway, replayDriftAngleAt, paintFilmFrame, chooseRearCut, replayWipeBox, chooseWipeCorner, mixReplayWipeBox, replayRoomAround, planReplayShots, replayBroadcastAt, replaySofaAt, createReplayWalker, replayChaserAt, aimedReplayCamera, replayGarageWalls, replayGarageStyles } = runInNewContext(
  source + '\n({ replayDroneAt, driveSlides, createReplayCourse, replayPoseAt, replaySteerAt, drawDriveReplay, buildReplayFloorTexture, replayCarTypes, replayLamps, createReplaySmoke, replaySmokeAt, planReplayCuts, createReplayCutaway, replayDriftAngleAt, paintFilmFrame, chooseRearCut, replayWipeBox, chooseWipeCorner, mixReplayWipeBox, replayRoomAround, planReplayShots, replayBroadcastAt, replaySofaAt, createReplayWalker, replayChaserAt, aimedReplayCamera, replayGarageWalls, replayGarageStyles });',
);
const car = { box: { x: 0, y: 0, w: 20, h: 10 }, shape: { length: 20, breadth: 10 }, heading: 0 };

// Everything on the page that a replay viewer is given: the parts a test names, and a stand-in made on demand for each
// of the rest, so that a control added to the viewer needs no change here.
function replayViewerParts(make, given) {
  return new Proxy({ ...given }, { get: (parts, name) => parts[name] ??= make(name) });
}
const samples = [
  { t: 0, x: 10, y: 5, replayHeading: 170, trackingValid: true },
  { t: .2, x: 20, y: 5, replayHeading: -170, trackingValid: true },
  { t: 1, x: 50, y: 5, replayHeading: -90, trackingValid: true },
  { t: 1.2, x: 60, y: 8, replayHeading: -80, trackingValid: true },
];
const projection = { toGround: (x, y) => ({ x: x * 3, y: y * 2 }), toImage: (x, y) => ({ x: x / 3, y: y / 2 }) };

function sampleDrive(shape, count = 90) {
  return Array.from({ length: count }, (_, index) => {
    const t = index / 30;
    const { x, y, dx, dy, drift } = shape(t);
    const replayHeading = Math.atan2(dy, dx) * 180 / Math.PI + drift;
    return { t, x: x + Math.sin(index * 1.8) * .4, y: y + Math.cos(index * 2.1) * .4, replayHeading,
      angleObservation: { axis: (replayHeading + 630) % 180 - 90, aspectRatio: 1.6 }, trackingValid: true };
  });
}

const circle = t => ({
  x: 120 + 48 * Math.cos(t * 2), y: 100 + 48 * Math.sin(t * 2),
  dx: -96 * Math.sin(t * 2), dy: 96 * Math.cos(t * 2), drift: 36,
});

function headingAgreement(a, b) {
  return Math.cos(a - b);
}

// A drawing surface that takes every call, and measures text as a real one does.
// `own` are the calls a test watches.
function blankSurface(own = {}) {
  return new Proxy(own, { get: (surface, name) => surface[name] ?? (name === 'measureText' ? text => ({ width: 6 * text.length })
    : name === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {}),
    set: () => true });
}

test('the turn between two angles is the short way round, however many turns apart they are', () => {
  const delta = runInNewContext(source + '\ndriftAngleDelta', {});
  for (const [angle, reference, turn] of [[10, 350, 20], [350, 10, -20], [190, 0, -170], [-1000, 0, 80], [0, 1000, 80],
    [725, -725, 10], [-3600, 3600, 0], [180, 0, -180]]) {
    assert.ok(Math.abs(delta(angle, reference) - turn) < 1e-9, `${angle} from ${reference} gave ${delta(angle, reference)}`);
  }
});

test('the replay uses the fitted path and resolves a reversed front from the same measured axis', () => {
  const drive = sampleDrive(circle);
  const distorted = drive.map((sample, i) => i >= 29 && i <= 47 ? {
    ...sample, replayHeading: sample.replayHeading + 180,
    angleObservation: { ...sample.angleObservation, axis: sample.angleObservation.axis + 180 },
  } : sample);
  const course = createReplayCourse(distorted, null, car, 250, 220, 3);
  for (const [i, point] of course.points.entries()) {
    assert.ok(headingAgreement(point.heading, drive[i].replayHeading * Math.PI / 180) > .999);
    const position = circle(point.t);
    assert.ok(Math.hypot(point.x * 20 + 10 - position.x, point.z * 20 + 5 - position.y) < 1);
    assert.equal(point.t, drive[i].t);
  }
  assert.ok(headingAgreement(course.points[35].heading, distorted[35].replayHeading * Math.PI / 180) < -.999);
  assert.ok(headingAgreement(course.points[35].travel, Math.atan2(circle(drive[35].t).dy, circle(drive[35].t).dx)) > .999);
});

test('the measured axis and fitted tangent determine drift even when the 2D result disagrees', () => {
  for (const direction of [-1, 1]) {
    const drive = sampleDrive(t => {
      const shape = circle(t);
      return { ...shape, y: 200 + direction * (shape.y - 100), dy: direction * shape.dy, drift: 72 * direction };
    }).map(sample => ({
      ...sample,
      replayAnalysis: { angle: 10, travel: sample.replayHeading + 20, heading: sample.replayHeading + 180, inferred: true },
      angleObservation: { ...sample.angleObservation, raw: null, frontMeasured: false },
    }));
    const course = createReplayCourse(drive, null, car, 250, 300, 3);
    const i = 36;
    const reading = course.referenceReadings.get(drive[i].t);
    assert.equal(reading.inferred, false);
    assert.ok(Math.abs(reading.reference - 72 * direction) < 3);
    assert.ok(headingAgreement(course.points[i].heading, drive[i].replayHeading * Math.PI / 180) > .999);
  }
});

test('the replay calculates drift on the floor plane and omits angles at a stop', () => {
  const drive = sampleDrive(circle).map((sample, index) => {
    const { x, y } = projection.toImage(sample.x, sample.y);
    return { ...sample, x, y, angleObservation: {
      ...sample.angleObservation, x: sample.x, y: sample.y, stopped: index === 45,
    } };
  });
  const course = createReplayCourse(drive, projection, car, 250, 220, 3);
  const t = drive[35].t;
  const reading = course.referenceReadings.get(t);
  assert.ok(Math.abs(reading.reference - 36) < 3);
  assert.equal(course.referenceReadings.has(drive[45].t), false);
});

test('short missing or square axes interpolate between measured drift peaks and are marked estimated', () => {
  const observed = sampleDrive(t => ({ ...circle(t), drift: 68 + 7 * Math.cos((t - 1.2) * 3) }));
  const drive = observed.map((sample, i) => i >= 32 && i <= 40 ? {
    ...sample, replayHeading: sample.replayHeading - 120,
    angleObservation: i % 2 ? null : { ...sample.angleObservation, aspectRatio: 1.05 },
  } : sample);
  const course = createReplayCourse(drive, null, car, 250, 220, 3);
  const peak = course.referenceReadings.get(drive[36].t);
  assert.equal(peak.inferred, true);
  assert.ok(peak.reference > 68 && peak.reference < 78);
  assert.equal(course.referenceReadings.get(drive[31].t).inferred, false);
  assert.equal(course.referenceReadings.get(drive[41].t).inferred, false);
});

test('an isolated sideways axis and a prolonged missing axis fall back without adopting the old wrong front', () => {
  const drive = sampleDrive(circle).map((sample, i) => {
    if (i === 15) return { ...sample, angleObservation: { ...sample.angleObservation, axis: sample.angleObservation.axis + 65 } };
    return i >= 30 && i <= 52 ? { ...sample, replayHeading: sample.replayHeading - 85, angleObservation: null } : sample;
  });
  const course = createReplayCourse(drive, null, car, 250, 220, 3);
  for (const index of [15, 42]) {
    const reading = course.referenceReadings.get(drive[index].t);
    assert.equal(reading.inferred, true);
    assert.ok(reading.reference > 25 && reading.reference < 45);
  }
  assert.ok(Math.abs(course.referenceReadings.get(drive[42].t).reference - 34) < 3);
});

test('the reference resolves the other short edge without mirroring a measured axis', () => {
  const drive = sampleDrive(t => ({ ...circle(t), drift: -106 }));
  const course = createReplayCourse(drive, null, car, 250, 220, 3);
  const i = 36;
  assert.ok(headingAgreement(course.points[i].heading, drive[i].replayHeading * Math.PI / 180) < -.999);
  const reading = course.referenceReadings.get(drive[i].t);
  assert.equal(reading.inferred, false);
  assert.ok(Math.abs(reading.reference - 74) < 3);
});

test('smoothing keeps the observed front and signed drift through figure-eight cutbacks', () => {
  const eight = sampleDrive(t => ({
    x: 120 + 58 * Math.sin(t * 2), y: 100 + 33 * Math.sin(t * 4),
    dx: 116 * Math.cos(t * 2), dy: 132 * Math.cos(t * 4),
    drift: 58 * Math.tanh(4 * Math.sin((t - .3) * 4)),
  }));
  const course = createReplayCourse(eight, null, car, 250, 220, 3);
  // The replay rounds a cutback this abrupt into a swing, so the front is held to the reading only once the car has
  // settled into each drift. The side it leans to changes when the reading's does.
  const drift = t => 58 * Math.tanh(4 * Math.sin((t - .3) * 4));
  const shown = course.points.map(point => course.referenceReadings.get(point.t).reference);
  for (const [i, point] of course.points.entries()) {
    const off = Math.acos(Math.min(1, headingAgreement(point.heading, eight[i].replayHeading * Math.PI / 180))) * 180 / Math.PI;
    assert.ok(off < 60, `front at frame ${i} was ${off} degrees off`);
    if ([-5, 0, 5].every(step => Math.abs(drift((i + step) / 30)) > 55)) assert.ok(off < 25, `settled front at frame ${i} was ${off} degrees off`);
    if (i && Math.sign(drift(i / 30)) !== Math.sign(drift((i - 1) / 30))) {
      assert.ok(shown.slice(Math.max(0, i - 5), i + 5).some((angle, j, near) => j && Math.sign(angle) !== Math.sign(near[j - 1])),
        `cutback at frame ${i}`);
    }
  }
  // Between the readings the drift swings one way at a time: it does not waver.
  let turns = 0;
  for (let i = 2; i < shown.length; i++) {
    if (Math.abs(shown[i] - shown[i - 1]) > 1 && (shown[i] - shown[i - 1]) * (shown[i - 1] - shown[i - 2]) < -1) turns++;
  }
  assert.ok(turns <= 4, `the drift changed direction ${turns} times`);
  for (const t of [Math.PI / 8, Math.PI / 4, 3 * Math.PI / 8]) {
    const { x, z } = replayPoseAt(course, t);
    const off = Math.hypot(x * 20 + 10 - (120 + 58 * Math.sin(t * 2)), z * 20 + 5 - (100 + 33 * Math.sin(t * 4)));
    assert.ok(off < 2, `position at ${t} was ${off} off`);
  }
  // Deep to one side, through the middle, and deep to the other: the swing is rounded, and its sides are kept.
  const at = i => course.referenceReadings.get(eight[i].t).reference;
  assert.ok(at(45) < -45, `frame 45: ${at(45)}`);
  assert.ok(at(51) < 0, `frame 51: ${at(51)}`);
  assert.ok(at(58) > 0, `frame 58: ${at(58)}`);
  assert.ok(at(68) > 40, `frame 68: ${at(68)}`);
});

test('a stretch of doubtful readings does not make the car waver through a steady drift', () => {
  // Six frames in a row read 18 degrees off, the way a car is misread while it points along the camera's line of sight.
  const drive = sampleDrive(t => ({ ...circle(t), drift: 50 })).map((sample, i) => i >= 40 && i < 46 ? {
    ...sample, replayHeading: sample.replayHeading - 18,
    angleObservation: { ...sample.angleObservation, axis: sample.angleObservation.axis - 18 },
  } : sample);
  const course = createReplayCourse(drive, null, car, 250, 220, 3);
  const shown = drive.slice(30, 56).map(sample => course.referenceReadings.get(sample.t).reference);
  assert.ok(Math.min(...shown) > 42, `the drift dipped to ${Math.min(...shown)}`);
  assert.ok(Math.max(...shown) < 53);
});

test('the car gathers speed and turns its body evenly where its position was found unevenly', () => {
  const measure = course => {
    const points = course.points.slice(8, 82);
    const speeds = points.slice(1).map((point, i) => Math.hypot(point.x - points[i].x, point.z - points[i].z) * 30);
    const turns = points.slice(1).map((point, i) => Math.atan2(Math.sin(point.heading - points[i].heading),
      Math.cos(point.heading - points[i].heading)) * 180 / Math.PI * 30);
    for (const point of points) {
      const reading = course.referenceReadings.get(point.t);
      assert.ok(Math.abs(Math.atan2(Math.sin(point.heading - point.travel), Math.cos(point.heading - point.travel)) * 180 / Math.PI -
        reading.reference) < 1e-6);
    }
    // How much the line changes direction from one step to the next, beyond turning evenly.
    const ways = points.slice(1).map((point, i) => Math.atan2(point.z - points[i].z, point.x - points[i].x) * 180 / Math.PI);
    const kinks = ways.slice(2).map((way, i) => Math.abs((way - 2 * ways[i + 1] + ways[i] + 540) % 360 - 180));
    return { usual: speeds.reduce((sum, speed) => sum + speed, 0) / speeds.length, swing: Math.max(...speeds) - Math.min(...speeds),
      slowest: Math.min(...turns), fastest: Math.max(...turns), crooked: Math.max(...kinks) };
  };
  // The car is found now ahead of and now behind where it was, as it is far from the camera.
  const along = sampleDrive(t => ({ ...circle(t), drift: 40 })).map((sample, i) => {
    const { dx, dy } = circle(sample.t), slide = 2 * Math.sin(i * .9) / Math.hypot(dx, dy);
    return { ...sample, x: sample.x + dx * slide, y: sample.y + dy * slide };
  });
  const paced = measure(createReplayCourse(along, null, car, 250, 220, 3));
  // The circle is driven at 4.8 car lengths a second, turning 115 degrees a second.
  assert.ok(Math.abs(paced.usual - 4.8) < .2, `speed ${paced.usual}`);
  assert.ok(paced.swing < .5, `speed swung by ${paced.swing}`);
  // Found to one side and the other of its line, the path kinks: the body does not whip round with it.
  const across = sampleDrive(t => ({ ...circle(t), drift: 40 })).map((sample, i) => {
    const { dx, dy } = circle(sample.t), slide = 6 * Math.sin(i * .6) / Math.hypot(dx, dy);
    return { ...sample, x: sample.x - dy * slide, y: sample.y + dx * slide };
  });
  const turned = measure(createReplayCourse(across, null, car, 250, 220, 3));
  assert.ok(turned.slowest > 30 && turned.fastest < 200, `turning between ${turned.slowest} and ${turned.fastest}`);
  // Found unevenly from frame to frame, the car still draws a smooth line, close to the one it drove.
  const shaken = sampleDrive(t => ({ ...circle(t), drift: 40 })).map((sample, i) => ({ ...sample,
    x: sample.x + 2 * Math.sin(i * 1.3) + 1.5 * Math.sin(i * .5), y: sample.y + 2 * Math.cos(i * 1.1) + 1.5 * Math.sin(i * .7 + 1) }));
  const course = createReplayCourse(shaken, null, car, 250, 220, 3);
  const drawn = measure(course);
  assert.ok(drawn.crooked < 4, `the line kinked by ${drawn.crooked} degrees`);
  for (const point of course.points.slice(8, 82)) {
    const { x, y } = circle(point.t);
    const off = Math.hypot(point.x * 20 + 10 - x, point.z * 20 + 5 - y);
    assert.ok(off < 1.6, `line at ${point.t} was ${off} off`);
  }
});

test('brief jumps in the measured axis are smoothed in the replay and analysis', () => {
  const drive = sampleDrive(t => ({ ...circle(t), drift: 57 })).map((sample, i) => i === 35 || i === 36 ? {
    ...sample, replayHeading: sample.replayHeading + 32,
    angleObservation: { ...sample.angleObservation, axis: sample.angleObservation.axis + 32 },
  } : sample);
  const course = createReplayCourse(drive, null, car, 250, 220, 3);
  const t = drive[35].t;
  const readings = drive.slice(32, 40).map(sample => course.referenceReadings.get(sample.t).reference);
  const maxStep = Math.max(...readings.slice(1).map((angle, i) => Math.abs(angle - readings[i])));
  assert.ok(maxStep < 12, `largest drift step was ${maxStep} degrees`);
  const pose = replayPoseAt(course, t);
  assert.ok(Math.abs(Math.atan2(Math.sin(pose.heading - pose.travel), Math.cos(pose.heading - pose.travel)) * 180 / Math.PI -
    course.referenceReadings.get(t).reference) < 1e-8);
  assert.ok(Math.abs(course.referenceReadings.get(drive[55].t).reference - 57) < 3);
});

test('repeated tangent and axis vibration is attenuated locally without flattening a deep drift', () => {
  for (const [positionNoise, axisNoise, tolerance] of [[5, 0, 6], [0, 26, 1.6], [5, 26, 6]]) {
    const drive = sampleDrive(t => ({ ...circle(t * .7), drift: 70 }), 120).map((sample, i) => {
      if (i < 25 || i >= 88) return sample;
      const vibration = Math.sin(i * 1.1);
      const rad = 1.4 * sample.t;
      return { ...sample, x: sample.x + positionNoise * vibration * Math.cos(rad),
        y: sample.y + positionNoise * vibration * Math.sin(rad),
        angleObservation: { ...sample.angleObservation, axis: sample.angleObservation.axis + axisNoise * vibration } };
    });
    const course = createReplayCourse(drive, null, car, 250, 220, 4);
    const angles = drive.slice(32, 81).map(({ t }) => course.referenceReadings.get(t).reference);
    const error = Math.sqrt(angles.reduce((sum, angle) => sum + (angle - 70) ** 2, 0) / angles.length);
    assert.ok(error < tolerance, `position noise ${positionNoise}, axis noise ${axisNoise}, RMS ${error}`);
    for (const i of [10, 105]) {
      assert.ok(Math.abs(course.referenceReadings.get(drive[i].t).reference - 70) < 3);
    }
    const t = drive[55].t;
    const pose = replayPoseAt(course, t);
    assert.ok(headingAgreement(pose.heading - pose.travel, course.referenceReadings.get(t).reference * Math.PI / 180) > .999999);
  }
});

test('a missing stretch in either direction of a bend follows the turn without winding back', () => {
  for (const side of [1, -1]) {
    const drive = sampleDrive(t => {
      const shape = circle(t);
      return { ...shape, y: 100 + side * (shape.y - 100), dy: side * shape.dy, drift: -40 * side };
    }).map((sample, i) => i >= 32 && i <= 42 ? { ...sample, angleObservation: null } : sample);
    const course = createReplayCourse(drive, null, car, 250, 220, 3);
    for (let i = 32; i <= 43; i++) {
      const delta = course.points[i].heading - course.points[i - 1].heading;
      assert.ok(side * Math.atan2(Math.sin(delta), Math.cos(delta)) >= -1e-8, `side ${side}, frame ${i}`);
    }
    assert.equal(course.referenceReadings.get(drive[37].t).inferred, true);
    assert.equal(course.referenceReadings.get(drive[43].t).inferred, false);
    assert.ok(Math.abs(course.referenceReadings.get(drive[54].t).reference + 40 * side) < 3);
  }
});

test('the final drift curve removes short dips between steady measured angles', () => {
  const drive = sampleDrive(t => ({ ...circle(t * .5), drift: -43 })).map((sample, i) => i >= 34 && i <= 40
    ? { ...sample, angleObservation: null } : sample);
  const course = createReplayCourse(drive, null, car, 250, 220, 3);
  for (let i = 32; i <= 42; i++) {
    const t = drive[i].t;
    const { reference, inferred } = course.referenceReadings.get(t);
    assert.ok(Math.abs(reference + 43) < 9, `frame ${i}, drift ${reference}`);
    assert.equal(inferred, i >= 34 && i <= 40);
    const { heading, travel } = replayPoseAt(course, t);
    assert.ok(headingAgreement(heading - travel, reference * Math.PI / 180) > .999999);
  }
});

test('the front turns without shaking: wobble in the direction of travel is eased, and a standing car keeps its front', () => {
  const { steadyReplayAngles, bridgeReplayFronts } = runInNewContext(
    source + '\n({ steadyReplayAngles, bridgeReplayFronts })', {});
  const points = Array.from({ length: 60 }, (_, i) => ({ t: i / 30 }));
  const turning = i => 170 + i * 6;
  const reversals = angles => angles.slice(2).filter((angle, i) => {
    const first = wrapped(angles[i + 1] - angles[i]), second = wrapped(angle - angles[i + 1]);
    return first * second < 0 && Math.min(Math.abs(first), Math.abs(second)) > 2;
  }).length;
  const wrapped = angle => ((angle % 360) + 540) % 360 - 180;

  // A car turning steadily through 180 degrees, read with a wobble and one frame that points far away.
  const wobbly = points.map((_, i) => wrapped(turning(i) + 7 * Math.sin(i * 2.3) + (i === 30 ? 150 : 0)));
  assert.ok(reversals(wobbly) > 10);
  const eased = steadyReplayAngles(points, wobbly, .08);
  assert.equal(reversals(eased), 0);
  for (const [i, angle] of eased.entries()) assert.ok(Math.abs(wrapped(angle - turning(i))) < 4, `frame ${i}`);
  // A steady turn is not held back, also at both ends, and a break in the tracking is not smoothed across.
  for (const [i, angle] of steadyReplayAngles(points, points.map((_, i) => wrapped(turning(i))), .08).entries()) {
    assert.ok(Math.abs(wrapped(angle - turning(i))) < 1e-9);
  }
  const broken = steadyReplayAngles(points, points.map((_, i) => i === 20 ? null : i < 20 ? 0 : 90), .08);
  assert.equal(broken[20], null);
  assert.ok(Math.abs(broken[19]) < 1e-9 && Math.abs(broken[21] - 90) < 1e-9);

  // While the car stands still its path gives no front. It turns on between the moments on both sides
  // instead of taking the front read from the picture, which points anywhere.
  const stopped = points.map((_, i) => i >= 20 && i < 26 ? null : i < 20 ? 170 : -160);
  const bridged = bridgeReplayFronts(points, stopped, () => 0);
  for (let i = 20; i < 26; i++) assert.ok(Math.abs(wrapped(bridged[i] - (170 + 30 * (i - 19) / 7))) < 1e-9, `frame ${i}`);
  // After the last fitted moment the car keeps its front. With no fitted moment at all, the picture is all there is.
  assert.equal(bridgeReplayFronts(points, points.map((_, i) => i < 50 ? 10 : null), () => 33)[55], 10);
  assert.equal(bridgeReplayFronts(points, points.map((_, i) => i > 50 ? 10 : null), () => 33)[5], 10);
  assert.equal(bridgeReplayFronts(points, points.map(() => null), () => 33)[25], 33);
});

test('rear-facing excursions in either direction do not wrap the 3D drift trace at 180 degrees', () => {
  for (const { side, speed, drift, duration, inferred } of [
    { side: 1, speed: 1, drift: 36, duration: .4, inferred: true },
    { side: -1, speed: 1, drift: 36, duration: .4, inferred: true },
    { side: -1, speed: 3, drift: 100, duration: 38 / 30, inferred: false },
  ]) {
    const drive = sampleDrive(t => ({ ...circle(t * speed), drift: drift + side * 360 * Math.max(0, Math.min(1, (t - 1) / duration)) }));
    const course = createReplayCourse(drive, null, car, 250, 220, 3);
    const angles = drive.slice(26, Math.ceil((1.16 + duration) * 30)).map(({ t }) => course.referenceReadings.get(t));
    assert.ok(angles.every(({ reference }) => Math.abs(reference) < 120), `side ${side}`);
    assert.ok(angles.slice(1).every(({ reference }, i) => Math.abs(reference - angles[i].reference) < 35), `side ${side}, speed ${speed}`);
    assert.equal(angles.some(reading => reading.inferred), inferred);
    assert.ok(Math.abs(course.referenceReadings.get(drive[80].t).reference - drift) < 3);
  }
});

test('3D replay projects the course and uses the corrected heading across the angle boundary', () => {
  const course = createReplayCourse(samples, projection, car, 100, 80, 1.5);
  const pose = replayPoseAt(course, .1);
  assert.equal(pose.x, .25);
  assert.equal(pose.z, 0);
  assert.ok(Math.abs(pose.heading - Math.PI) < 1e-9);
  assert.equal(course.duration, 1.5);
});

test('3D replay holds position and avoids drawing a line across a tracking gap', () => {
  const course = createReplayCourse(samples, null, car, 100, 80, 1.5);
  const pose = replayPoseAt(course, .7);
  assert.equal(pose.gap, true);
  assert.equal(pose.x, .5);
  assert.ok(course.path.every(([from, to]) => to.t - from.t < .45));
});

test('the replay smooths position jumps between adjacent frames without changing when the samples occur', () => {
  const drive = sampleDrive(circle).map((sample, i) => ({ ...sample, x: sample.x + 1.8 * Math.sin(i * 1.3) }));
  const course = createReplayCourse(drive, null, car, 250, 220, 3);
  const index = 35, t = drive[index].t, dt = .0001;
  const before = replayPoseAt(course, t - dt), center = replayPoseAt(course, t), after = replayPoseAt(course, t + dt);
  assert.equal(center.t, t);
  // A piecewise linear track changes velocity at the fitted points.
  assert.ok(Math.hypot(after.x - 2 * center.x + before.x, after.z - 2 * center.z + before.z) / dt < .04);
  assert.ok(Math.hypot(center.x * 20 + 10 - circle(t).x, center.z * 20 + 5 - circle(t).y) < 1);
});

test('the line of a car that is lost again and again is as smooth as one that is seen all the way', () => {
  // Each stretch is short, so that what is left of the jitter after the earlier steps is smoothed away at the end alone.
  const drive = sampleDrive(circle).map((sample, i) => ({ ...sample, x: sample.x + 1.8 * Math.sin(i * 1.3), trackingValid: i % 16 <= 9 }));
  const { points } = createReplayCourse(drive, null, car, 250, 220, 3), bends = [];
  for (let i = 1; i < points.length - 1; i++) {
    const [from, at, to] = points.slice(i - 1, i + 2);
    if (to.t - from.t < .1) bends.push(Math.hypot(to.x - 2 * at.x + from.x, to.z - 2 * at.z + from.z));
  }
  assert.ok(bends.length > 40, String(bends.length));
  // The circle itself bends by .011 from one picture to the next. Without that last step it was .024.
  const mean = bends.reduce((sum, bend) => sum + bend, 0) / bends.length;
  assert.ok(mean < .021, `${mean}`);
});

test('positions are smoothed among their neighbors, by little, and not across a stop or a gap', () => {
  const smooth = runInNewContext(source + '\nsmoothReplayPositions', {});
  const line = Array.from({ length: 40 }, (_, i) => ({ t: i / 30, x: i * .1, z: (i % 2 ? 1 : -1) * .03 }));
  const made = smooth(line);
  assert.deepEqual(Array.from(made, ({ t }) => t), line.map(({ t }) => t));
  // A jitter about a straight line goes, but for the two points at each end, which have too few neighbors.
  for (const [i, point] of made.entries()) {
    if (i < 2 || i > 37) assert.equal(point, line[i], `point ${i}`);
    else assert.ok(Math.abs(point.z) < .01 && Math.abs(point.x - line[i].x) < .01, `point ${i}: ${point.x} ${point.z}`);
  }
  // A point far off its place comes nearer, by no more than a part of the car.
  const leap = smooth(line.map((point, i) => i === 20 ? { ...point, z: 1 } : point))[20];
  assert.ok(Math.abs(Math.hypot(leap.x - 2, leap.z - 1) - .12) < 1e-9 && leap.z < .9, `${leap.x} ${leap.z}`);
  // What lies beyond a stop, or beyond a time without the car, is no neighbor.
  const aside = line.map((point, i) => ({ ...point, z: point.z + (i > 20 ? 5 : 0) }));
  const stopped = smooth(aside.map((point, i) => i === 20 || i === 21 ? { ...point, stopped: true } : point));
  const parted = smooth(aside.map((point, i) => i > 20 ? { ...point, t: point.t + .2 } : point));
  for (const i of [20, 21]) assert.deepEqual([stopped[i].x, stopped[i].z], [aside[i].x, aside[i].z]);
  for (const [name, points] of Object.entries({ stopped, parted })) for (const i of [17, 18, 23, 24]) assert.ok(Math.abs(points[i].z - (i > 20 ? 5 : 0)) < .031, `${name} ${i}: ${points[i].z}`);
  // A shorter time without the car, whose far side is still within reach of a gentle line, parts it as well: the two points
  // on either side of it have too few neighbors, and stay. Without it they move.
  const gentle = line.map(point => ({ ...point, z: point.z / 3 })), paused = gentle.map((point, i) => i > 20 ? { ...point, t: point.t + .1 } : point);
  const [whole, halved] = [gentle, paused].map(points => smooth(points));
  for (const i of [19, 20, 21, 22]) {
    assert.equal(halved[i], paused[i], `point ${i}`);
    assert.ok(Math.abs(whole[i].z - gentle[i].z) > .005, `point ${i}: ${whole[i].z}`);
  }
});

test('a car that is lost before it sets off and after it stops does not leap to what was found in its place', () => {
  const clean = sampleDrive(circle);
  // Two frames of something else before the car is found, and four more once it has been lost at the end.
  const drive = clean.map((sample, i) => i < 2 ? { ...sample, x: sample.x + 60 } :
    i < 17 ? { ...sample, trackingValid: false } :
      i >= 86 ? { ...sample, x: sample.x + [50, -40, 30, -60][i - 86], y: sample.y + [-30, 40, -50, 20][i - 86] } : sample);
  const course = createReplayCourse(drive, null, car, 250, 220, 3);
  assert.equal(course.points[0].t, clean[17].t);
  assert.equal(course.points.at(-1).t, clean[85].t);
  for (const [i, point] of course.points.slice(1).entries()) {
    const from = course.points[i];
    assert.ok(Math.hypot(point.x - from.x, point.z - from.z) < .3, `leap at ${point.t}`);
  }
  // Until it is found the car waits where it sets off from, and it stays where it was last seen.
  for (const [time, sample] of [[0, clean[17]], [clean[89].t, clean[85]]]) {
    const pose = replayPoseAt(course, time);
    assert.ok(Math.hypot(pose.x * 20 + 10 - sample.x, pose.z * 20 + 5 - sample.y) < 3, `waiting at ${time}`);
  }
});

test('a short tracking jump is replaced before the replay tangent and drift are calculated', () => {
  const clean = sampleDrive(circle);
  const drive = clean.map((sample, i) => i >= 33 && i <= 39 ? {
    ...sample, x: sample.x + 35, replayHeading: sample.replayHeading + 100,
    angleObservation: { ...sample.angleObservation, axis: sample.angleObservation.axis + 100 },
  } : sample);
  const course = createReplayCourse(drive, null, car, 250, 220, 3);
  for (let i = 29; i <= 43; i++) {
    const { t, x, y } = clean[i];
    const reading = course.referenceReadings.get(t);
    assert.ok(Math.abs(reading.reference - 36) < 8, `frame ${i}, drift ${reading.reference}`);
    assert.equal(reading.inferred, i >= 33 && i <= 39);
    const pose = replayPoseAt(course, t);
    assert.ok(Math.hypot(pose.x * 20 + 10 - x, pose.z * 20 + 5 - y) < 3, `position at frame ${i}`);
  }
});

test('one rough reading off to the side does not turn a car that is about to stop', () => {
  // It rolls to a stop, and the frame before the last one is found half a length to the side.
  const at = t => 20 + 60 * (t - t * t / 6);
  const clean = sampleDrive(t => ({ x: at(t), y: 100, dx: 60, dy: 0, drift: 0 }), 88);
  const stray = axis => clean.map((sample, i) => i === 86 ? { ...sample, y: sample.y + 11,
    angleObservation: { ...sample.angleObservation, aspectRatio: axis ? 1.6 : undefined } } : sample);
  const course = createReplayCourse(stray(false), null, car, 250, 220, 3);
  for (let i = 60; i < 88; i++) {
    const { x, z, heading } = replayPoseAt(course, i / 30);
    assert.ok(headingAgreement(heading, 0) > .94, `it points ${(heading * 180 / Math.PI).toFixed(0)} degrees off at frame ${i}`);
    assert.ok(Math.abs(z * 20 + 5 - 100) < 2 && x * 20 + 10 < 112, `it stays on its line at frame ${i}`);
  }
});

test('a car that hardly moves points one way throughout, though one frame of it was read off to the side', () => {
  const drive = Array.from({ length: 40 }, (_, i) => ({ t: i / 30, x: 100, y: i === 20 ? 112 : 100, trackingValid: true,
    replayHeading: i === 20 ? null : 90, angleObservation: { axis: i === 20 ? null : 90, aspectRatio: i === 20 ? undefined : 1.6 } }));
  const course = createReplayCourse(drive, null, car, 250, 220, 2);
  for (const point of course.points) {
    assert.ok(point.heading !== null && headingAgreement(point.heading, Math.PI / 2) > .99, `it points to ${point.heading} at ${point.t}`);
  }
});

test('a car that spins far past sideways keeps its readings, and one read back to front does not', () => {
  const rejectRearFacingReplayRuns = runInNewContext(source + '\nrejectRearFacingReplayRuns', {});
  // It goes along 0 degrees and drifts by 30, but for the readings in the middle.
  const kept = turned => {
    const points = Array.from({ length: 40 }, (_, i) => ({ t: i / 30 })), reference = points.map(() => ({ travel: 0, drift: 30 }));
    const headings = points.map((_, i) => i >= 15 && i < 25 ? turned : 30);
    rejectRearFacingReplayRuns(points, reference, headings);
    return headings.filter(heading => heading === turned).length;
  };
  assert.equal(kept(131), 10);
  assert.equal(kept(-131), 10);
  assert.equal(kept(170), 0);
});

test('a prolonged tracking jump leaves a break in the path and no computed drift in the gap', () => {
  const drive = sampleDrive(circle).map((sample, i) => i >= 28 && i <= 45 ? { ...sample, x: sample.x + 60 } : sample);
  const course = createReplayCourse(drive, null, car, 250, 220, 3);
  const t = drive[35].t;
  assert.equal(course.referenceReadings.has(t), false);
  assert.equal(replayPoseAt(course, t).gap, true);
  assert.ok(course.path.every(([from, to]) => !(from.t < t && to.t > t)));
});

test('all replay views draw finite perspective coordinates, including at the near plane', () => {
  const course = createReplayCourse(samples, null, car, 100, 80, 1.5);
  function render(view) {
    const points = [];
    const ctx = {
      canvas: { width: 800, height: 450 },
      beginPath() {}, closePath() {}, fill() {}, stroke() {}, fillRect() {},
      moveTo(x, y) { points.push(x, y); },
      lineTo(x, y) { points.push(x, y); },
    };
    drawDriveReplay(ctx, course, .1, view, { orbit: { yaw: 2, pitch: .8 } });
    assert.ok(points.length > 30 && points.every(Number.isFinite));
    return points;
  }
  assert.notDeepEqual(render('onboard'), render('chase'));
  assert.notDeepEqual(render('orbit'), render('chase'));
});

test('the onboard camera looks into both directions of a bend from the car seat', () => {
  for (const side of [1, -1]) {
    const drive = sampleDrive(t => {
      const shape = circle(t);
      return { ...shape, y: 100 + side * (shape.y - 100), dy: side * shape.dy, drift: 0 };
    });
    const course = createReplayCourse(drive, null, car, 250, 220, 3);
    const t = drive[35].t + .01;
    const pose = replayPoseAt(course, t);
    const relative = Math.atan2(Math.sin(pose.gaze - pose.heading), Math.cos(pose.gaze - pose.heading));
    assert.ok(side * relative > .25 && side * relative < .80);
    const ctx = { canvas: { width: 800, height: 450 }, beginPath() {}, closePath() {}, fillRect() {}, stroke() {},
      moveTo() {}, lineTo() {}, fill() {} };
    drawDriveReplay(ctx, course, t, 'onboard', { floor: {
      paint(_context, [camera]) {
        const ahead = camera(pose.x + Math.cos(pose.gaze), 0, pose.z + Math.sin(pose.gaze));
        const here = camera(pose.x, 0, pose.z);
        // Only the driver's small lean moves the point off the center line.
        assert.ok(Math.abs(ahead[0] - here[0]) < .03);
        return true;
      },
    } });
  }
});

test('onboard gaze turns progressively through a figure eight and is independent of seek order', () => {
  const drive = sampleDrive(t => ({
    x: 120 + 58 * Math.sin(t * 2), y: 100 + 33 * Math.sin(t * 4),
    dx: 116 * Math.cos(t * 2), dy: 132 * Math.cos(t * 4),
    drift: 58 * Math.tanh(4 * Math.sin((t - .3) * 4)),
  }));
  const course = createReplayCourse(drive, null, car, 250, 220, 3);
  const first = replayPoseAt(course, 1.52).gaze;
  replayPoseAt(course, 2.23);
  assert.equal(replayPoseAt(course, 1.52).gaze, first);
  const changes = course.points.slice(1).map(({ gaze }, i) => {
    const d = gaze - course.points[i].gaze;
    return Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
  });
  assert.ok(Math.max(...changes) < .32);
});

test('onboard gaze reaches into a corner before the drifting body and settles on the exit', () => {
  for (const side of [1, -1]) {
    const path = [];
    let x = 60, y = 200, direction = 0;
    for (let i = 0; i < 120; i++) {
      const t = i / 30;
      const bend = Math.max(0, Math.min(1, (t - 1) / .2, (2.4 - t) / .2));
      direction += bend * 2.2 / 30;
      const dx = Math.cos(direction), dy = side * Math.sin(direction);
      x += dx * 3;
      y += dy * 3;
      path.push({ x, y, dx, dy, drift: side * 35 * bend });
    }
    const course = createReplayCourse(sampleDrive(t => path[Math.round(t * 30)], 120), null, car, 400, 400, 4);
    const inward = t => {
      const { gaze, heading } = replayPoseAt(course, t);
      return side * Math.atan2(Math.sin(gaze - heading), Math.cos(gaze - heading)) * 180 / Math.PI;
    };
    assert.ok(inward(.9) > 20, 'looks in before the car turns');
    assert.ok(inward(1.2) > 12, 'stays ahead while the body swings in');
    assert.ok(inward(1.6) > 10, 'keeps looking inside during the drift');
    assert.ok(Math.abs(inward(3)) < 5, 'looks straight ahead after the exit');
  }
});

test('the replay renders the mapped floor without painting the recorded path over it', () => {
  const course = createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3);
  const fills = [];
  const ctx = { canvas: { width: 800, height: 450 }, beginPath() {}, closePath() {}, fillRect() {}, stroke() {},
    moveTo() {}, lineTo() {}, fill() { fills.push(this.fillStyle); } };
  let floorDrawn = false;
  drawDriveReplay(ctx, course, .5, 'chase', { floor: { paint() { floorDrawn = true; return true; } } });
  assert.equal(floorDrawn, true);
  assert.ok(fills.includes(course.paint[0]));
  assert.ok(!fills.includes('rgba(255, 235, 203, .28)'));
  assert.ok(!fills.includes('#9a6551'));
});

test('front wheels countersteer in a slide, turn into a grip corner, and stay straight at rest', () => {
  for (const side of [1, -1]) {
    const bend = drift => createReplayCourse(sampleDrive(t => {
      const shape = circle(t);
      return { ...shape, y: 100 + side * (shape.y - 100), dy: side * shape.dy, drift: side * drift };
    }), null, car, 250, 220, 3);
    const slide = side * replaySteerAt(bend(36), 1.5) * 180 / Math.PI;
    assert.ok(slide < -18 && slide > -40, `slide ${slide}`);
    const grip = side * replaySteerAt(bend(0), 1.5) * 180 / Math.PI;
    assert.ok(grip > 2 && grip < 15, `grip ${grip}`);
  }
  const still = { points: [0, .1, .2, .3, .4].map(t => ({ t, x: 1, z: 1, heading: t, distance: 0 })) };
  assert.equal(Math.abs(replaySteerAt(still, .2)), 0);
});

test('the car renderer receives wheel travel that follows the path, and the flat car remains as a fallback', () => {
  const course = createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3);
  const render = renderer => {
    let fills = 0;
    const ctx = { canvas: { width: 800, height: 450 }, beginPath() {}, closePath() {}, fillRect() {}, stroke() {},
      moveTo() {}, lineTo() {}, fill() { fills += course.paint.includes(this.fillStyle); } };
    const draw = (time, scale = 1) => drawDriveReplay(ctx, course, time, 'onboard', { floor: null, carScale: scale, car: renderer });
    return { draw, count: () => fills };
  };
  const seen = [];
  const drawn = render({ paint(_ctx, _point, state) { seen.push(state); return true; } });
  drawn.draw(1);
  drawn.draw(2);
  drawn.draw(2, .5);
  assert.equal(drawn.count(), 0);
  // The circle has a radius of 2.4 car lengths and turns by two radians in this second.
  assert.ok(Math.abs(seen[1].distance - seen[0].distance - 4.8) < .15);
  assert.ok(Math.abs(seen[2].distance - seen[1].distance * 2) < 1e-9);
  assert.ok(seen.every(state => state.open));
  const lost = render({ paint: () => false });
  lost.draw(1);
  assert.ok(lost.count() > 0);
});

test('the body leans out of either bend and settles on a straight', () => {
  for (const side of [1, -1]) {
    const bend = createReplayCourse(sampleDrive(t => {
      const shape = circle(t);
      return { ...shape, y: 100 + side * (shape.y - 100), dy: side * shape.dy, drift: 0 };
    }), null, car, 250, 220, 3);
    const roll = side * replayPoseAt(bend, 1.5).roll * 180 / Math.PI;
    // A positive roll raises the right side, which is the inside of a right-hand bend.
    assert.ok(roll > 3 && roll <= 7, `roll ${roll}`);
  }
  const straight = createReplayCourse(sampleDrive(t => ({ x: 20 + 60 * t, y: 100, dx: 60, dy: 0, drift: 0 })), null, car, 250, 220, 3);
  const { roll, pitch } = replayPoseAt(straight, 1.5);
  assert.ok(Math.max(Math.abs(roll), Math.abs(pitch)) * 180 / Math.PI < 1);
});

test('thrown into a bend, the body swings past where it settles', () => {
  // Straight for a second and a half, then at once round a circle of the same pace.
  const turnIn = createReplayCourse(sampleDrive(t => {
    if (t < 1.5) return { x: 168, y: 100 + 96 * (t - 1.5), dx: 0, dy: 96, drift: 0 };
    return { ...circle(t - 1.5), drift: 0 };
  }, 180), null, car, 250, 220, 6);
  const rolls = [];
  for (let t = 1.5; t <= 4.5; t += 1 / 60) rolls.push(Math.abs(replayPoseAt(turnIn, t).roll) * 180 / Math.PI);
  const settled = rolls.slice(-45).reduce((sum, roll) => sum + roll, 0) / 45, most = Math.max(...rolls.slice(0, 60));
  assert.ok(settled > 3, `settled ${settled}`);
  assert.ok(most > settled * 1.12, `swings to ${most} and settles at ${settled}`);
});

test('the driver leans into either bend while the body rolls out and the outside views barely tilt', () => {
  for (const side of [1, -1]) {
    const course = createReplayCourse(sampleDrive(t => {
      const shape = circle(t);
      return { ...shape, y: 100 + side * (shape.y - 100), dy: side * shape.dy, drift: 0 };
    }), null, car, 250, 220, 3);
    const pose = replayPoseAt(course, 1.5);
    assert.ok(side * pose.roll > 0);
    const tiltIn = view => {
      let tilt, roll;
      const ctx = { canvas: { width: 800, height: 450 }, beginPath() {}, closePath() {}, fillRect() {}, stroke() {},
        moveTo() {}, lineTo() {}, fill() {} };
      drawDriveReplay(ctx, course, 1.5, view, { orbit: { yaw: 0, pitch: .4 }, floor: { paint(_ctx, [camera]) {
        const low = camera(0, 0, 0), high = camera(0, 1, 0);
        tilt = Math.atan2(high[0] - low[0], high[1] - low[1]) * 180 / Math.PI;
      } }, carScale: 1, car: { paint(_ctx, _carPoint, options) { roll = options.roll; return true; } } });
      assert.equal(roll, pose.roll);
      return tilt;
    };
    // Leaning right in a right-hand bend makes upright objects lean left on screen.
    const lean = -side * tiltIn('onboard');
    assert.ok(lean > 1.5 && lean < 6, `lean ${lean}`);
    const chase = -side * tiltIn('chase');
    assert.ok(chase > .3 && chase <= 1.1, `chase lean ${chase}`);
    assert.ok(Math.abs(tiltIn('orbit')) < 1e-9);
  }
});

test('the chase camera trails the direction of travel and never swings round to the nose', () => {
  // How far the nose points away from the viewing direction, with right-hand turns positive.
  const noseAt = (course, t) => {
    let yaw;
    const ctx = { canvas: { width: 800, height: 450 }, beginPath() {}, closePath() {}, fillRect() {}, stroke() {},
      moveTo() {}, lineTo() {}, fill() {} };
    drawDriveReplay(ctx, course, t, 'chase', { floor: null, carScale: 1, car: { paint(_ctx, carPoint) {
      const tail = carPoint([0, 0, 0]), nose = carPoint([.5, 0, 0]);
      yaw = Math.atan2(nose[0] - tail[0], (nose[2] - tail[2]) / Math.cos(.33)) * 180 / Math.PI;
      assert.ok(Math.abs(tail[0]) < .1 && tail[2] > 1.5, 'the car stays in the middle of the view');
      return true;
    } } });
    return yaw;
  };
  const turn = (drift, side = 1) => createReplayCourse(sampleDrive(t => {
    const shape = circle(t);
    return { ...shape, y: 100 + side * (shape.y - 100), dy: side * shape.dy, drift: side * drift };
  }), null, car, 250, 220, 3);
  for (const side of [1, -1]) {
    const slide = turn(36, side), deep = turn(75, side);
    for (const t of [.8, 1.5, 2.2]) {
      const angle = side * noseAt(slide, t);
      assert.ok(angle > 32 && angle < 55, `slide ${angle}`);
      const limited = side * noseAt(deep, t);
      assert.ok(limited > 40 && limited < 57, `deep slide ${limited}`);
    }
  }
  const straight = createReplayCourse(sampleDrive(t => ({ x: 20 + 60 * t, y: 100, dx: 60, dy: 0, drift: 0 })), null, car, 250, 220, 3);
  assert.ok(Math.abs(noseAt(straight, 1.5)) < 4);
});

test('the road view hides the car, and looking around turns the camera in its seat', () => {
  const course = createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3);
  const pose = replayPoseAt(course, 1.5);
  const draw = (view, look) => {
    let shot;
    const ctx = { canvas: { width: 800, height: 450 }, beginPath() {}, closePath() {}, fillRect() {}, stroke() {},
      moveTo() {}, lineTo() {}, fill() { shot.fills++; } };
    shot = { fills: 0 };
    drawDriveReplay(ctx, course, 1.5, view, { floor: null, carScale: 1, car: { paint(_ctx, carPoint, options) {
      Object.assign(shot, { hidden: options.hidden, open: options.open, at: carPoint });
      return false;
    } }, smoke: null, look });
    return shot;
  };
  const driver = draw('onboard'), road = draw('road'), wheel = draw('wheel');
  assert.deepEqual([driver.hidden, road.hidden, wheel.hidden], [false, true, false]);
  assert.deepEqual([driver.open, road.open, wheel.open], [true, false, false]);
  // Only the tilted ground is filled when the flat car would have been drawn.
  assert.ok(road.fills <= 1 && driver.fills > road.fills);
  const rearWheel = wheel.at([-.31, .07, .19]), frontWheel = wheel.at([.30, .07, .19]);
  assert.ok(rearWheel[2] > .12 && frontWheel[2] > rearWheel[2]);
  for (const point of [rearWheel, frontWheel]) assert.ok(Math.abs(point[0] / point[2]) < .8);

  const right = [pose.x - Math.sin(pose.gaze) * 5, 0, pose.z + Math.cos(pose.gaze) * 5];
  const along = (right[0] - pose.x) * Math.cos(pose.heading) + (right[2] - pose.z) * Math.sin(pose.heading);
  const across = (right[2] - pose.z) * Math.cos(pose.heading) - (right[0] - pose.x) * Math.sin(pose.heading);
  const beside = [along, 0, across];
  assert.ok(Math.abs(driver.at(beside)[2]) < 1);
  const beforeBack = draw('onboard', { yaw: 1, pitch: 0 }).at(beside)[2];
  assert.ok(beforeBack > 3.5);
  // The driver stops beside the car, while the road view can turn to see the smoke behind.
  const behind = [-5, 0, 0];
  for (const yaw of [2.9, -2.9]) {
    assert.ok(draw('onboard', { yaw, pitch: 0 }).at(behind)[2] < 1);
    assert.ok(draw('road', { yaw, pitch: 0 }).at(behind)[2] > 3);
  }
});

// Slides a whole lap apart share a corner.
const lap = (t, seconds) => {
  const turn = 2 * Math.PI * t / seconds;
  return { x: 125 + 80 * Math.cos(turn), y: 110 + 80 * Math.sin(turn),
    dx: -80 * Math.sin(turn), dy: 80 * Math.cos(turn) };
};

test('the rear view hides the car and keeps the smoke trail in the middle of a sliding corner', () => {
  for (const side of [1, -1]) {
    const course = createReplayCourse(sampleDrive(t => {
      const shape = circle(t);
      return { ...shape, y: 100 + side * (shape.y - 100), dy: side * shape.dy, drift: side * 45 };
    }), null, car, 250, 220, 3);
    const pose = replayPoseAt(course, 2);
    const ctx = { canvas: { width: 800, height: 450 }, beginPath() {}, closePath() {}, fillRect() {}, stroke() {},
      moveTo() {}, lineTo() {}, fill() {} };
    drawDriveReplay(ctx, course, 2, 'rear', { floor: null, carScale: 1, car: { paint(_ctx, carPoint, { hidden }) {
      assert.equal(hidden, true);
      for (const ago of [.5, .8]) {
        const past = replayPoseAt(course, 2 - ago);
        const x = past.x - pose.x, z = past.z - pose.z;
        const point = carPoint([x * Math.cos(pose.heading) + z * Math.sin(pose.heading), 0,
          z * Math.cos(pose.heading) - x * Math.sin(pose.heading)]);
        assert.ok(point[2] > 0 && Math.abs(point[0] / point[2]) < .45, `trail ${point[0] / point[2]}`);
      }
      return true;
    } } });
  }
});

test('the chase car view rides close behind the drifting car and keeps it in the windscreen', () => {
  const course = createReplayCourse(sampleDrive(t => ({ ...circle(t), drift: 45 })), null, car, 250, 220, 3);
  const ctx = { canvas: { width: 800, height: 450 }, beginPath() {}, closePath() {}, fillRect() {}, stroke() {},
    moveTo() {}, lineTo() {}, fill() {} };
  for (const time of [0, .1, 1, 1.7, 2.4]) {
    const drawn = [];
    drawDriveReplay(ctx, course, time, 'tandem', { floor: null, carScale: 1, car: { paint(_ctx, carPoint, { open, heading }) {
      drawn.push({ open, heading, middle: carPoint([0, .2, 0]), nose: carPoint([.5, .2, 0]), tail: carPoint([-.5, .2, 0]) });
      return true;
    } } });
    // The car ahead whole, then the one the view rides in, opened like the driver's seat.
    assert.deepEqual(drawn.map(({ open }) => open), [false, true]);
    const [ahead, own] = drawn;
    assert.ok(ahead.middle[2] > .7 && ahead.middle[2] < 2.2, `car ahead ${ahead.middle[2]} away at ${time}`);
    assert.ok(Math.abs(ahead.middle[0] / ahead.middle[2]) < .45, `car ahead off to the side at ${time}`);
    // The eye sits inside its own car, between the nose and the tail.
    assert.ok(Math.hypot(own.middle[0], own.middle[2]) < .2, `eye ${Math.hypot(own.middle[0], own.middle[2])} from its car at ${time}`);
    if (time >= 1) {
      // It slides through the place the car ahead just left, at the angle that one held there.
      const pose = replayPoseAt(course, time);
      const turned = Math.atan2(Math.sin(pose.heading - own.heading), Math.cos(pose.heading - own.heading)) * 180 / Math.PI;
      assert.ok(turned > 12 && turned < 60, `chaser ${turned} degrees behind in the turn at ${time}`);
    }
  }
});

test('a chase car watched from outside is drawn whole, with the farther car first', () => {
  const course = createReplayCourse(sampleDrive(t => ({ ...circle(t), drift: 45 })), null, car, 250, 220, 3);
  const ctx = { canvas: { width: 800, height: 450 }, beginPath() {}, closePath() {}, fillRect() {}, stroke() {},
    moveTo() {}, lineTo() {}, fill() {} };
  const shoot = (view, orbit, chased) => {
    const drawn = [];
    drawDriveReplay(ctx, course, 2, view, { orbit, floor: null, carScale: 1, car: { paint(_ctx, carPoint, { open, smoke }) {
      drawn.push({ open, depth: carPoint([0, 0, 0])[2], smoke });
      return true;
    } }, smoke: null, look: null, backdrop: null, exposures: [0], lights: false, chased });
    return drawn;
  };
  assert.equal(shoot('chase', undefined, false).length, 1);
  const pose = replayPoseAt(course, 2);
  // From behind the chaser is the nearer car, and from ahead of the pair it is the farther one.
  for (const [view, orbit] of [['chase', undefined], ['orbit', { yaw: pose.travel + Math.PI, pitch: .4 }]]) {
    const drawn = shoot(view, orbit, true);
    assert.deepEqual(drawn.map(({ open }) => open), [false, false]);
    assert.ok(drawn[0].depth > drawn[1].depth, `${view} drew the nearer car first`);
    assert.ok(Math.abs(drawn[0].depth - drawn[1].depth) > .3);
  }
});

test('an open shutter blurs the floor across its exposures but draws the scene once', () => {
  const course = createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3);
  const ctx = { canvas: { width: 800, height: 450 }, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {} };
  const shots = [];
  let cars = 0;
  const floor = { paint(_ctx, cameras) { shots.push(cameras.map(camera => camera(0, 0, 0))); return true; } };
  const draw = (time, exposures) => drawDriveReplay(ctx, course, time, 'road', { floor, carScale: 1, car: { paint() { cars++; return true; } }, smoke: null, look: null, backdrop: null, exposures });
  draw(1.5, [-.01, 0, .01]);
  assert.equal(cars, 1);
  for (const time of [1.49, 1.5, 1.51]) draw(time);
  const [blurred, ...sharp] = shots;
  assert.deepEqual(blurred, sharp.map(([place]) => place));
  assert.notDeepEqual(blurred[0], blurred[2]);
});

test('one later cut faces back, where the smoke is thickest and the road behind was filmed', () => {
  const course = createReplayCourse(sampleDrive(t => ({ ...lap(t, 13), drift: 45 }), 900), null, car, 250, 220, 30);
  const cuts = [4, 12, 20].map(start => ({ start, end: start + 2 }));
  const puffs = [[5, 9], [13, 1], [21, 3]].map(([t, alpha]) => ({ t, alpha }));
  const everywhere = { W: 250, H: 220, scale: 1 };
  assert.equal(chooseRearCut(course, everywhere, cuts, puffs), cuts[2]);
  assert.equal(chooseRearCut(course, everywhere, cuts.slice(0, 1), puffs), null);
  assert.equal(chooseRearCut(course, everywhere, cuts, []), null);
  assert.equal(chooseRearCut(course, { W: 10, H: 10, scale: 1 }, cuts, puffs), null);
});

test('the view in the corner has the shape of the video and keeps to the corner the car visits least', () => {
  for (const [width, height] of [[1920, 1080], [1080, 1920]]) {
    for (const corner of ['bottom-right', 'bottom-left', 'top-left']) {
      const box = replayWipeBox(width, height, corner);
      assert.ok(Math.abs(box.w / box.h - width / height) < .01);
      assert.ok(box.x > 0 && box.y > 0 && box.x + box.w < width && box.y + box.h < height);
      assert.equal(box.x < width / 2, corner.endsWith('left'));
      assert.equal(box.y < height / 2, corner.startsWith('top'));
    }
  }
  const loop = (cx, cy) => createReplayCourse(sampleDrive(t => ({ x: cx + 25 * Math.cos(t * 2), y: cy + 25 * Math.sin(t * 2),
    dx: -Math.sin(t * 2), dy: Math.cos(t * 2), drift: 20 }), 200), null, car, 250, 220, 7);
  const picture = { W: 250, H: 220, scale: 1 };
  assert.equal(chooseWipeCorner(loop(50, 50), picture), 'bottom-right');
  assert.equal(chooseWipeCorner(loop(200, 170), picture), 'bottom-left');
  assert.equal(chooseWipeCorner(loop(125, 170), picture), 'top-left');
  // Half way through changing places, a picture is half way between the corner and the whole frame.
  const corner = replayWipeBox(1920, 1080, 'bottom-right');
  const half = mixReplayWipeBox(corner, { x: 0, y: 0, w: 1920, h: 1080 }, .5);
  assert.deepEqual({ ...half }, { x: corner.x / 2, y: corner.y / 2, w: (corner.w + 1920) / 2, h: (corner.h + 1080) / 2 });
});

test('onboard cuts land on separate slides and stay clear of the start, the end, and lost tracking', () => {
  const run = (drift, skip = () => false) => createReplayCourse(
    sampleDrive(t => ({ ...lap(t, 13), drift: drift(t) }), 900).filter(sample => !skip(sample.t)), null, car, 250, 220, 30);
  const slides = [6, 15, 24];
  const near = t => slides.some(slide => Math.abs(t - slide) < 1.2);
  // The slides here are short, so they are planned with cuts of two seconds.
  const cuts = planReplayCuts(run(t => near(t) ? 45 : 0), null, 2);
  assert.equal(cuts.length, 3);
  for (const [i, cut] of cuts.entries()) {
    assert.ok(Math.abs((cut.start + cut.end) / 2 - slides[i]) < 1, `cut ${cut.start}`);
    assert.ok(cut.start >= 3 && cut.end <= 28);
    assert.ok(Math.abs(cut.end - cut.start - 2) < 1e-9);
  }
  // Left to itself a cut lasts long enough to see the video go to the corner, and a short drive holds fewer of them
  // so the car's view never takes more than a quarter of it.
  const usual = planReplayCuts(run(t => near(t) ? 45 : 0));
  assert.equal(usual.length, 1);
  assert.ok(Math.abs(usual[0].end - usual[0].start - 4) < 1e-9);
  const lost = planReplayCuts(run(t => near(t) ? 45 : 0, t => t > 14.5 && t < 15.6), null, 2);
  assert.ok(lost.length > 0);
  assert.ok(lost.every(cut => cut.end < 14.6 || cut.start > 15.5));
  assert.equal(planReplayCuts(createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3)).length, 0);
  assert.equal(createReplayCutaway(null, null), null);
});

test('onboard cuts visit different corners, drop repeats, and skip jumps and unfilmed floor', () => {
  const plan = (slides, seconds, { jump = null, background = null } = {}) => planReplayCuts(createReplayCourse(sampleDrive(t => {
    const shape = lap(t, seconds);
    if (jump) shape.x += 120 * Math.max(0, 1 - Math.abs(t - jump) / .2);
    return { ...shape, drift: slides.find(([at]) => Math.abs(t - at) < 1.2)?.[1] ?? 0 };
  }, 900), null, car, 250, 220, 30), background, 2).map(cut => (cut.start + cut.end) / 2);
  const closeTo = (centers, expected) => {
    assert.equal(centers.length, expected.length, `${centers}`);
    for (const [i, center] of centers.entries()) assert.ok(Math.abs(center - expected[i]) < 1, `${centers}`);
  };
  // The strongest three are 5, 15, and 25 seconds, all in one corner.
  closeTo(plan([[5, 50], [12, 35], [15, 45], [18, 35], [25, 45]], 10), [5, 12, 18]);
  closeTo(plan([[5, 45], [15, 50], [25, 45]], 10), [15]);
  // The strongest slide, at 8 seconds, is too close to 4.5 but comes round again at 22.
  closeTo(plan([[4.5, 40], [8, 50], [13.5, 45], [22, 45]], 14), [4.5, 13.5, 22]);
  closeTo(plan([[6, 50], [15, 50], [24, 50]], 13), [6, 15, 24]);
  // A jump adds speed and angle that were never driven.
  const jumped = plan([[6, 50], [24, 50]], 13, { jump: 15 });
  assert.ok(jumped.length >= 2 && jumped.every(center => Math.abs(center - 15) > 1.2), `${jumped}`);
  // Only the left of the course was filmed, so the slides on the right would look at blank floor.
  const filmed = plan([[6, 50], [15, 50], [24, 50]], 13, { background: { W: 280, H: 440, scale: 2 } });
  assert.ok(Math.abs(filmed[0] - 6) < 1, `${filmed}`);
  assert.ok(filmed.every(center => Math.abs(center - 15) > 1 && Math.abs(center - 24) > 1), `${filmed}`);
  // Nothing else is worth showing, so the other places stay empty.
  closeTo(plan([[6, 50]], 13), [6]);
});

test('the onboard cut shows the measured drift angle inside the bars in either orientation', () => {
  for (const side of [1, -1]) {
    const course = createReplayCourse(sampleDrive(t => {
      const shape = circle(t);
      return { ...shape, y: 100 + side * (shape.y - 100), dy: side * shape.dy, drift: side * 36 };
    }), null, car, 250, 220, 3);
    assert.ok(Math.abs(replayDriftAngleAt(course, 1.5) - 36) < 4);
  }
  const draw = (width, height, angle, amount) => {
    const bars = [], texts = [];
    paintFilmFrame({ canvas: { width, height }, save() {}, restore() {},
      fillRect(x, y, w, h) { bars.push({ x, y, w, h }); },
      fillText(text, x, y) { texts.push({ text, x, y }); } }, angle, amount);
    return { bars, texts };
  };
  // The bars close in while the view from the car grows out of its corner.
  assert.equal(draw(1920, 1080, 40, 0).bars.length, 0);
  assert.equal(draw(1920, 1080, 40, .5).bars[0].h * 2, draw(1920, 1080, 40).bars[0].h);
  for (const [width, height] of [[1920, 1080], [1080, 1920]]) {
    const { bars, texts } = draw(width, height, 41.6);
    assert.deepEqual(bars.map(bar => [bar.x, bar.w]), [[0, width], [0, width]]);
    assert.equal(bars[0].y, 0);
    assert.equal(bars[1].y + bars[1].h, height);
    assert.ok(bars[0].h + bars[1].h < height * .27);
    assert.deepEqual(texts.map(({ text }) => text), ['DRIFT', '42', '°']);
    assert.ok(texts.every(({ x, y }) => y > bars[1].y && y < height && x > 0 && x < width));
  }
  // Without a measured direction the bars stay and no number is invented.
  const unknown = draw(1920, 1080, null);
  assert.equal(unknown.bars.length, 2);
  assert.equal(unknown.texts.length, 0);
});

test('the drone lifts off the floor where it stood, up before out, watching the car', () => {
  const course = createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3);
  const room = { left: -40, right: 40, far: -40, close: 40 }, from = [9, 1, -7];
  const at = rise => replayDroneAt(course, 1, room, { yaw: .4, pitch: .85, distance: 6, chase: 0, rise, from });
  const flying = replayDroneAt(course, 1, room, { yaw: .4, pitch: .85, distance: 6, chase: 0 });
  const ground = at(0), half = at(.5);
  assert.deepEqual([ground.eye[0], ground.eye[2]], [9, -7]);
  assert.ok(ground.eye[1] < .5 && flying.eye[1] > 4);
  // Half way through it has most of its height and less of its way.
  assert.ok((half.eye[1] - ground.eye[1]) / (flying.eye[1] - ground.eye[1]) > .7);
  assert.ok((half.eye[0] - 9) / (flying.eye[0] - 9) < .4);
  // It leaves the floor gently.
  assert.ok(at(.05).eye[1] - ground.eye[1] < .1);
  assert.deepEqual({ ...at(1) }, { ...flying });
  // Landing runs the same way back, also from behind the car where it chased.
  const chasing = rise => replayDroneAt(course, 1, room, { yaw: .4, pitch: .85, distance: 6, chase: 1, rise, from });
  assert.deepEqual([chasing(0).eye[0], chasing(0).eye[2]], [9, -7]);
  assert.ok(chasing(0).eye[1] < .5 && chasing(.6).eye[1] < chasing(1).eye[1]);
  // From the floor it looks along the floor toward the car, not down on it yet.
  assert.ok(ground.pitch < .1 && flying.pitch > .7);
});

test('the garage raises dust on a track of earth and where it is asked for, and a movie starts with the same smoke', () => {
  const drawn = [];
  const viewerFactory = runInNewContext(source + `
    createReplayFloor = (_course, background) => background && { dispose() {} };
    createReplayGarage = (_course, kind) => ({ kind, dispose() {} });
    createReplayRoad = createReplayDirt = () => ({ ground: { paint: () => true }, dispose() {} });
    createReplayCar = () => null;
    createReplaySmoke = (_course, settings) => ({ ...settings });
    drawDriveReplay = (...args) => drawn.push(args[4].smoke);
    createDriveReplayViewer`, { drawn, setUiText() {}, bindUiText() {}, formatTimelineTime: String, cancelAnimationFrame() {} });
  const control = () => ({ dataset: {}, classList: { toggle() {} }, setAttribute() {}, removeAttribute() {}, getBoundingClientRect: () => ({ left: 0, top: 0, right: 400, width: 400, height: 225 }) });
  const panel = control(), backdropChoice = control(), rallySmoke = { ...control(), checked: false };
  const viewer = viewerFactory(replayViewerParts(control, { panel, backdropChoice, rallySmoke,
    canvas: { ...control(), width: 800, height: 450, getContext: () => blankSurface() },
    video: { currentTime: 1, duration: 3, paused: true, ended: false, pause() {} }, driveStart: () => 0 }));
  const course = createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3);
  viewer.setBackdrop('loft');
  // The video is made without smoke of its own, and the garage shows the drive with its own all the same.
  viewer.setCourse(() => course, { p: new Uint8ClampedArray(4), W: 1, H: 1 }, null, null, { amount: 2, startAngle: 20 });
  panel.open = true;
  panel.ontoggle();
  const white = drawn.at(-1);
  assert.deepEqual({ ...white }, { amount: 2, startAngle: 20 });
  assert.equal(viewer.smokeKind, 'white');
  // Asked for, the dust is as thick as the smoke was, and is worked out once.
  rallySmoke.checked = true;
  rallySmoke.onchange();
  const dust = drawn.at(-1);
  assert.deepEqual({ ...dust }, { amount: 2, startAngle: 20, dust: true });
  assert.equal(viewer.smokeKind, 'dust');
  rallySmoke.onchange();
  assert.equal(drawn.at(-1), dust);
  rallySmoke.checked = false;
  rallySmoke.onchange();
  assert.equal(drawn.at(-1), white);
  // Going on to the earth turns the dust on, and coming off it, off again. Either can be chosen over after.
  viewer.setBackdrop('dirt');
  assert.equal(rallySmoke.checked, true);
  assert.equal(drawn.at(-1), dust);
  rallySmoke.checked = false;
  rallySmoke.onchange();
  assert.equal(drawn.at(-1), white);
  viewer.setBackdrop('road');
  assert.equal(rallySmoke.checked, false);
  viewer.setBackdrop('dirt');
  assert.equal(viewer.smokeKind, 'dust');
  // A movie has the smoke it asks for, and it is the very smoke the garage shows.
  const target = { canvas: { width: 800, height: 450 } }, cameras = ['orbit'];
  viewer.drawShiftTo(target, viewer.shiftTime(1, 1, false), null, { cameras, smoke: 'dust', footage: false });
  assert.equal(drawn.at(-1), dust);
  viewer.drawShiftTo(target, viewer.shiftTime(1, 1, false), null, { cameras, smoke: 'white', footage: false });
  assert.equal(drawn.at(-1), white);
  viewer.drawShiftTo(target, viewer.shiftTime(1, 1, false), null, { cameras, smoke: false, footage: false });
  assert.equal(drawn.at(-1), null);
  // Another drive has smoke of its own.
  viewer.setCourse(() => course, { p: new Uint8ClampedArray(4), W: 1, H: 1 }, null, null, { amount: 1, startAngle: 14 });
  panel.open = true;
  panel.ontoggle();
  assert.deepEqual({ ...drawn.at(-1) }, { amount: 1, startAngle: 14, dust: true });
});

test('the floor of a garage is the filmed one or the printed mat, in the garages alone, and in a movie as well', () => {
  const drawn = [], log = [], blocked = [], filmed = { covers: 'filmed', dispose() {} };
  const viewerFactory = runInNewContext(source + `
    createReplayFloor = () => filmed;
    createReplayGarage = (course, kind, _smooth, covers) => { log.push([kind, covers]); return { room: replayRoomAround(course), dispose() {} }; };
    createReplayTrackMat = () => { const mat = { covers: 'mat', image: {}, dispose() { log.push('rolled up'); } }; log.push('made'); return mat; };
    createReplayRoad = createReplayDirt = () => { if (blocked.length) return null; log.push('road'); return { ground: { covers: 'road' }, dispose() {} }; };
    createReplayCar = () => null;
    drawDriveReplay = (...args) => drawn.push(args[4].floor.covers);
    createDriveReplayViewer`, { drawn, log, blocked, filmed, setUiText() {}, bindUiText() {}, formatTimelineTime: String, cancelAnimationFrame() {} });
  const control = () => ({ dataset: {}, classList: { toggle() {} }, setAttribute() {}, removeAttribute() {}, getBoundingClientRect: () => ({ left: 0, top: 0, right: 400, width: 400, height: 225 }) });
  const panel = control(), backdropChoice = { ...control(), value: 'loft' }, floorChoice = { ...control(), value: 'video' };
  const viewer = viewerFactory(replayViewerParts(control, { panel, backdropChoice, floorChoice,
    canvas: { ...control(), width: 800, height: 450, getContext: () => blankSurface() },
    video: { currentTime: 1, duration: 3, paused: true, ended: false, pause() {} }, driveStart: () => 0 }));
  const course = createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3), took = () => log.splice(0).map(String);
  viewer.setCourse(() => course, { p: new Uint8ClampedArray(4), W: 1, H: 1 }, null, null, null);
  panel.open = true;
  panel.ontoggle();
  assert.deepEqual([took(), drawn.at(-1), floorChoice.disabled], [['loft,filmed'], 'filmed', false]);
  viewer.setFloor('track');
  assert.deepEqual([took(), drawn.at(-1)], [['made', 'loft,mat'], 'mat']);
  // The same mat is laid in the other room.
  viewer.setBackdrop('wood');
  assert.deepEqual([took(), drawn.at(-1)], [['wood,mat'], 'mat']);
  const target = { canvas: { width: 800, height: 450 } };
  viewer.drawShiftTo(target, viewer.shiftTime(0, 1, false), null, { cameras: ['orbit'], smoke: false, footage: false });
  assert.equal(drawn.at(-1), 'mat');
  // A road is its own ground. The choice waits for the next garage.
  viewer.setBackdrop('road');
  assert.deepEqual([took(), drawn.at(-1), floorChoice.value], [['road', 'rolled up'], 'road', 'track']);
  viewer.setFloor('video');
  viewer.setFloor('track');
  assert.deepEqual([took(), drawn.at(-1)], [[], 'road']);
  viewer.setBackdrop('loft');
  assert.deepEqual([took(), drawn.at(-1)], [['made', 'loft,mat'], 'mat']);
  viewer.setFloor('no such floor');
  assert.deepEqual([took(), drawn.at(-1), floorChoice.value], [['rolled up', 'loft,filmed'], 'filmed', 'video']);
  // Where a road cannot be laid a garage stands in for it, with the mat. Going back to the film takes it up there too.
  viewer.setFloor('track');
  blocked.push('road');
  viewer.setBackdrop('road');
  assert.equal(drawn.at(-1), 'mat');
  took();
  viewer.setFloor('video');
  assert.deepEqual([took(), drawn.at(-1)], [['rolled up', 'loft,filmed'], 'filmed']);
  // And the mat is laid there as it is in any garage.
  viewer.setFloor('track');
  assert.deepEqual([took(), drawn.at(-1)], [['made', 'loft,mat'], 'mat']);
  blocked.pop();
  viewer.setBackdrop('loft');
  // The mat of one drive is not laid for another.
  viewer.setFloor('track');
  took();
  viewer.setCourse(null);
  assert.deepEqual(took(), ['rolled up']);
});

test('white smoke is wisps on a shallow slide and gone soon on the straight, and dust rises on the straight and thickens in a slide', () => {
  // Along +x at two car lengths a second, with the nose `slideAt(t)` degrees off its way.
  const drive = (seconds, slideAt) => ({ duration: seconds, carScale: 1, points: Array.from({ length: Math.round(seconds * 30) + 1 }, (_, i) => {
    const t = i / 30;
    return { t, x: 2 * t, z: 0, travel: 0, heading: slideAt(t) * Math.PI / 180, stopped: false, roll: 0, pitch: 0 };
  }) });
  const smokeOf = (angle, dust = false) => createReplaySmoke(drive(4, () => angle), { amount: 1, startAngle: 14, dust }).filter(puff => puff.t > 1);
  const strength = puffs => puffs.reduce((sum, puff) => sum + puff.alpha, 0);
  const [straight, shallow, middling, deep] = [0, 24, 40, 65].map(angle => smokeOf(angle));
  assert.equal(straight.length, 0);
  // Fewer puffs, and fainter ones: a shallow slide shows a small part of what a deep one does.
  assert.ok(shallow.length > 0 && shallow.length < deep.length * .4, `${shallow.length} of ${deep.length} puffs`);
  assert.ok(strength(shallow) < strength(deep) * .12, `${strength(shallow)} of ${strength(deep)}`);
  assert.ok(strength(middling) > strength(shallow) * 3 && strength(middling) < strength(deep) * .8, `${strength(middling)} of ${strength(deep)}`);
  // Dust comes off the earth under any wheel, and more of it in a slide.
  const dusty = smokeOf(0, true), thrown = smokeOf(40, true);
  assert.ok(strength(thrown) > strength(dusty) * 1.3, `${strength(thrown)} of ${strength(dusty)}`);
  // On a straight at speed it is a cloud to be seen: a good part of what a deep slide throws up at that speed.
  const fast = angle => strength(createReplaySmoke({ ...drive(4, () => angle), points: drive(4, () => angle).points.map(point => ({ ...point, x: point.x * 2.5 })) },
    { amount: 1, startAngle: 14, dust: true }));
  assert.ok(fast(0) > fast(65) * .5 && fast(0) < fast(65) * .9, `${fast(0)} of ${fast(65)}`);
  assert.ok(fast(0) > strength(dusty) * 1.3, `${fast(0)} of ${strength(dusty)}`);
  // Straightened after a deep slide, the tires smoke for well under a second more. The dust keeps coming.
  const after = dust => createReplaySmoke(drive(5, t => t < 2 ? 65 : 0), { amount: 1, startAngle: 14, dust }).filter(puff => !puff.haze).at(-1).t;
  assert.ok(after(false) > 2.2 && after(false) < 2.9, `white until ${after(false)}`);
  assert.ok(after(true) > 4.5, `dust until ${after(true)}`);
});

test('tire smoke follows the drift setting, stays put for a seek, and leaves the rear wheels', () => {
  const settings = { amount: 1, startAngle: 14, dust: false };
  const slide = createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3);
  const grip = createReplayCourse(sampleDrive(t => ({ ...circle(t), drift: 0 })), null, car, 250, 220, 3);
  const smoke = createReplaySmoke(slide, settings);
  assert.ok(smoke.length > 60);
  assert.deepEqual(createReplaySmoke(slide, settings), smoke);
  assert.equal(createReplaySmoke(grip, settings).length, 0);
  assert.ok(createReplaySmoke(grip, { ...settings, dust: true }).length > 0);
  const strength = puffs => puffs.reduce((sum, puff) => sum + puff.alpha, 0);
  assert.ok(strength(createReplaySmoke(slide, { ...settings, startAngle: 23 })) < strength(smoke));
  assert.ok(strength(createReplaySmoke(slide, { ...settings, amount: .45 })) < strength(smoke));

  const puff = smoke.find(({ t }) => t > 1.5), pose = replayPoseAt(slide, puff.t);
  assert.ok(puff.offsetX * Math.cos(pose.heading) + puff.offsetZ * Math.sin(pose.heading) < -.3);
  const ahead = (x, y, z) => [x, y, z + 20];
  const first = replaySmokeAt(smoke, 2, ahead, 1);
  replaySmokeAt(smoke, .5, ahead, 1);
  assert.deepEqual(replaySmokeAt(smoke, 2, ahead, 1), first);
  assert.ok(first.length && first.every((cloud, i) => i === 0 || cloud.z <= first[i - 1].z));
  assert.equal(replaySmokeAt(smoke, 2, (x, y, z) => [x, y, z - 50], 1).length, 0);
});

test('every car type stands on the ground with unit length and valid mesh data', () => {
  const cars = ['sedan', 'corvette', 'supra', 'silvia', 'yaris', '180sx', 'sileighty', 'r34', 'gr86', 'f430', 'fd3s', 'evo6', 'dds28'];
  assert.deepEqual(Object.keys(replayCarTypes), [...cars, ...cars.map(name => `${name}Stock`)]);
  // Without its kit a car is slimmer, and stands on wheels of the same size, if not the same ones.
  for (const name of cars) {
    const [kitted, stock] = [replayCarTypes[name], replayCarTypes[`${name}Stock`]];
    assert.ok(stock.wheelRadius === kitted.wheelRadius && stock.track < kitted.track, name);
    assert.notEqual(stock.body.vertices, kitted.body.vertices);
  }
  for (const model of Object.values(replayCarTypes)) {
    const read = ({ vertices, indices }) => {
      const data = Buffer.from(vertices, 'base64'), order = Buffer.from(indices, 'base64');
      const points = Array.from({ length: data.length / 10 }, (_, i) => ({
        at: [0, 2, 4].map(offset => data.readInt16LE(i * 10 + offset) / model.positionScale),
        normal: Math.hypot(...[6, 7, 8].map(offset => data.readInt8(i * 10 + offset) / 127)), material: data[i * 10 + 9] }));
      for (let i = 0; i < order.length; i += 2) assert.ok(order.readUInt16LE(i) < points.length);
      assert.equal(order.length % 6, 0);
      assert.ok(points.every(point => Math.abs(point.normal - 1) < .02));
      return { points, range: axis => [Math.min(...points.map(p => p.at[axis])), Math.max(...points.map(p => p.at[axis]))] };
    };
    const body = read(model.body), wheel = read(model.wheel);
    const [back, front] = body.range(0);
    // One brought to the overhangs of its Mini-Z body is a little shorter, most of all without its kit.
    assert.ok(back > -.52 && back < -.47 && front > .47 && front < .52, `${back} ${front}`);
    assert.ok(body.range(1)[0] > 0 && body.range(1)[1] < .37);
    assert.ok(Math.abs(wheel.range(1)[1] - model.wheelRadius) < .001);
    // Indicators, reflectors, bare paint and black paint are on some cars only.
    const own = new Set(body.points.map(p => p.material));
    // Headlamps that fold away are a mesh of their own.
    if (!own.has(4) && model.pods) for (const { material } of read(model.pods).points) own.add(material);
    assert.ok([0, 1, 2, 3, 4, 5].every(kind => own.has(kind)));
    assert.ok([...own].every(kind => kind < 6 || (kind > 7 && kind < 13)));
    assert.deepEqual([...new Set(wheel.points.map(p => p.material))].sort(), [6, 7]);
  }
});

test('replay paint uses the masked car color and keeps light monochrome cars neutral', () => {
  const coloredCar = (colors) => {
    const pixels = new Uint8ClampedArray(colors.flatMap(([count, rgba]) => Array.from({ length: count }, () => rgba).flat()));
    const canvas = { width: pixels.length / 4, height: 1, getContext: () => ({ getImageData: () => ({ data: pixels }) }) };
    return { ...car, sprite: { canvas } };
  };
  const wheels = [38, [29, 29, 30, 235]];
  const strayBackground = [100, [122, 183, 40, 0]];
  const badge = [5, [227, 42, 28, 235]];
  const blue = coloredCar([wheels, strayBackground, badge, [32, [26, 107, 175, 235]], [25, [172, 174, 174, 235]]]);
  const white = coloredCar([wheels, strayBackground, badge, [57, [224, 223, 222, 235]]]);
  const blueCourse = createReplayCourse(samples, null, blue, 100, 80, 1.5);
  const whiteCourse = createReplayCourse(samples, null, white, 100, 80, 1.5);
  assert.equal(blueCourse.paint[4], 'rgb(28, 116, 189)');
  assert.equal(whiteCourse.paint[4], 'rgb(241, 241, 241)');
  const drawn = [];
  const ctx = { canvas: { width: 800, height: 450 }, beginPath() {}, closePath() {}, fillRect() {}, stroke() {},
    moveTo() {}, lineTo() {}, fill() { drawn.push(this.fillStyle); } };
  drawDriveReplay(ctx, blueCourse, .1, 'chase');
  assert.ok(drawn.includes(blueCourse.paint[4]));
  assert.ok(drawn.includes('#252727'));
});

test('the floor image samples the same projection and scale used by the trajectory', () => {
  const W = 96, H = 96, scale = .5;
  const p = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) p.set([2 * x, 2 * y, 80, 255], (y * W + x) * 4);
  }
  const course = {
    path: [[{ x: -1, z: -1 }, { x: 1, z: 1 }]], carLength: 8, origin: { x: 62, y: 55 },
    projection: { toImage: (x, y) => ({ x: .8 * x + 10, y: 1.2 * y + 6 }) },
  };
  const image = buildReplayFloorTexture(course, { W, H, p, scale });
  const x = Math.floor(image.w / 2), y = Math.floor(image.h / 2);
  const pixel = (y * image.w + x) * 4;
  assert.deepEqual([...image.pixels.slice(pixel, pixel + 4)], [60, 72, 80, 255]);
  assert.equal(image.pixels[3], 0);
  assert.equal(buildReplayFloorTexture(course, null), null);
});

test('the 3D car takes its size from the whole drive rather than the selected frame', () => {
  const scaleFor = (length, { count = 90, aspectRatio = 1.6 } = {}) => createReplayCourse(
    sampleDrive(circle, count).map((sample, i) => ({ ...sample,
      angleObservation: { ...sample.angleObservation, aspectRatio, length: length(i) * car.shape.length } })),
    null, car, 250, 220, 3).carScale;
  assert.equal(scaleFor(() => .7), .7);
  assert.equal(scaleFor(i => i % 5 ? .68 : 2.4), .7);
  assert.equal(scaleFor(() => .2), .5);
  assert.equal(scaleFor(() => 3), 1.5);
  assert.equal(scaleFor(() => .7, { count: 12 }), 1);
  assert.equal(scaleFor(() => .7, { aspectRatio: 1.1 }), 1);
});

test('a slanted camera does not make the 3D car longer', () => {
  const measure = runInNewContext(source + '\nmeasureReplayCarScale', {});
  // The floor looks half as deep as it is, so the camera looks down at 30 degrees.
  const slanted = { toGround: (x, y) => ({ x, y: y * 2 }), toImage: (x, y) => ({ x, y: y / 2 }) };
  const scaleFor = (axis, length, projection) => measure(Array.from({ length: 30 }, () => (
    { angleObservation: { x: 50, y: 80, axis, length, aspectRatio: 1.6 } })), 100, projection);
  const stretched = 100 * (1 + .15 * Math.sqrt(3));
  assert.equal(scaleFor(90, stretched, slanted), 1);
  assert.equal(scaleFor(0, 100, slanted), 1);
  assert.equal(scaleFor(90, stretched, null), 1.25);
  assert.equal(scaleFor(90, 100, { ...slanted, toImage: () => null }), 1);
});

test('the sky settles into one flat ground color at the horizon', () => {
  const createElement = () => ({ getContext: () => ({
    drawImage() {}, translate() {}, scale() {}, putImageData() {},
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  }) });
  const { createBackdrop, draw } = runInNewContext(
    source + '\n({ createBackdrop: createReplayBackdrop, draw: drawDriveReplay })', { document: { createElement } });
  const backdrop = createBackdrop({ W: 16, H: 16, p: new Uint8ClampedArray(16 * 16 * 4).fill(100) });
  const events = [];
  let fillStyle;
  const ctx = new Proxy({ canvas: { width: 800, height: 450 },
    drawImage(_image, _x, y, _w, h) { events.push({ kind: 'sky', bottom: y + h }); },
    createLinearGradient: (_x, _y, _x2, end) => ({ end, stops: [], addColorStop(at, color) { this.stops.push([at, color]); } }),
    fillRect(_x, y, _w, h) { events.push({ kind: 'fill', style: fillStyle, bottom: y + h }); },
    fill() { events.push({ kind: 'fill', style: fillStyle }); } },
  { get: (target, key) => target[key] ?? (() => {}),
    set(_target, key, value) { if (key === 'fillStyle') fillStyle = value; return true; } });
  const course = createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3);
  draw(ctx, course, 1, 'onboard', { orbit: null, floor: { paint: () => true }, carScale: 1, car: null, smoke: null, look: null, backdrop });
  const sky = events.findLastIndex(event => event.kind === 'sky');
  const [fade, ground] = events.slice(sky + 1);
  assert.deepEqual(fade.style.stops, [[0, 'rgba(100, 100, 100, 0)'], [1, 'rgb(100, 100, 100)']]);
  assert.ok(Math.abs(fade.bottom - events[sky].bottom) < 1e-6);
  assert.ok(Math.abs(fade.style.end - (fade.bottom - 2)) < 1e-6);
  assert.equal(ground.style, 'rgb(100, 100, 100)');
});

test('the viewer surrounds the floor with colors from the current video', () => {
  const drawn = [];
  const viewerFactory = runInNewContext(source + `
    createReplayFloor = (_course, background) => background && { dispose() {} };
    createReplayBackdrop = background => 'blurred ' + background;
    createReplayCar = () => null;
    drawDriveReplay = (...args) => drawn.push(args[4].backdrop);
    createDriveReplayViewer`, { drawn, setUiText() {}, bindUiText() {}, formatTimelineTime: String, cancelAnimationFrame() {} });
  const control = () => ({ dataset: {}, classList: { toggle() {} }, setAttribute() {}, removeAttribute() {}, getBoundingClientRect: () => ({ left: 0, top: 0, right: 400, width: 400, height: 225 }) });
  const panel = control();
  const viewer = viewerFactory(replayViewerParts(control, { panel,
    canvas: { ...control(), width: 800, height: 450, getContext: () => blankSurface() },
    video: { currentTime: 1, duration: 3, paused: true, ended: false }, driveStart: () => 0 }));
  const course = createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3);
  for (const [video, backdrop] of [['first', 'blurred first'], ['second', 'blurred second'], [null, null]]) {
    viewer.setCourse(() => course, video);
    panel.open = true;
    panel.ontoggle();
    assert.equal(drawn.at(-1), backdrop);
  }
});

test('a garage is laid under the course, furnished over it, and lights the car', () => {
  const steps = [], lights = [];
  const course = createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3);
  const ctx = new Proxy({ canvas: { width: 800, height: 450 }, fillRect() { steps.push('plain'); } },
    { get: (target, key) => target[key] ?? (() => {}), set: () => true });
  const floor = { paint: () => steps.push('course') };
  const painted = { paint(_ctx, _point, { light }) { steps.push('car'); lights.push([...light]); return true; } };
  let lost = false;
  const garage = { paintGround: () => !lost && Boolean(steps.push('ground')), paintRoom: () => steps.push('room'), lightAt: () => [.9, .8, .7] };
  const draw = () => drawDriveReplay(ctx, course, 1, 'chase', { orbit: null, floor, carScale: 1, car: painted, smoke: null, look: null, backdrop: garage });
  draw();
  assert.deepEqual(steps, ['ground', 'course', 'room', 'car']);
  assert.deepEqual(lights, [[.9, .8, .7]]);

  // A phone may drop the garage's graphics at any time. The replay goes on over plain ground.
  lost = true;
  steps.length = 0;
  draw();
  assert.deepEqual(steps, ['plain', 'course', 'car']);
  assert.deepEqual(lights[1], [1, 1, 1]);
});

test('the beams fall on the course before the furniture covers them, and only with the lights on', () => {
  const steps = [];
  const course = createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3);
  const ctx = new Proxy({ canvas: { width: 800, height: 450 } }, { get: (target, key) => target[key] ?? (() => {}), set: () => true });
  const floor = { paint: () => steps.push('course') };
  const painted = { paintBeams: () => steps.push('beams'), paint(_ctx, _point, { lit }) { steps.push(lit ? 'lit car' : 'car'); return true; } };
  const garage = { paintGround: () => Boolean(steps.push('ground')), paintRoom: () => steps.push('room'), lightAt: () => [1, 1, 1] };
  const draw = lights => drawDriveReplay(ctx, course, 1, 'chase', { orbit: null, floor, carScale: 1, car: painted, smoke: null, look: null, backdrop: garage, lights });
  draw(true);
  assert.deepEqual(steps.splice(0), ['ground', 'course', 'beams', 'room', 'lit car']);
  draw(false);
  assert.deepEqual(steps.splice(0), ['ground', 'course', 'room', 'car']);
  // A place that lays the course by itself gets its picture and the lamps, and neither is painted a second time.
  let given = null;
  const own = { ...garage, paintGround: (...all) => { given = all.at(-1); steps.push('ground'); return 'laid'; } };
  drawDriveReplay(ctx, course, 1, 'chase', { orbit: null, floor: { ...floor, image: 'picture' }, carScale: 1, car: { ...painted, lamps: { head: [1, 0, 0], tail: [-1, 0, 0] } }, smoke: null, look: null, backdrop: own, lights: true });
  assert.deepEqual(steps.splice(0), ['ground', 'room', 'lit car']);
  assert.equal(given.laid, 'picture');
  assert.deepEqual([...given.beams.head], [1, 0, 0]);
  // A place that lights itself with the lamps of the cars is told where they are, and no second light is laid on it.
  let told = null;
  Object.assign(garage, { ownBeams: true, paintGround: (...given) => { told = given.at(-1); return Boolean(steps.push('ground')); } });
  draw(true);
  assert.deepEqual(steps.splice(0), ['ground', 'course', 'room', 'lit car']);
  assert.equal(told.lights, true);
  assert.equal(told.time, 1);
  assert.equal(told.cars.length, 1);
  assert.equal(told.cars[0].x, replayPoseAt(course, 1).x);
});

test('the 3D car is as dark as it was filmed where it meets the footage, and only there', () => {
  const seen = [], airs = [];
  const viewerFactory = runInNewContext(source + `
    createReplayFloor = () => null;
    createReplayBackdrop = () => ({ strip: null });
    createReplayGarage = () => null;
    createReplayCar = () => ({ filmed: { light: .5, vivid: .8 }, setLivery() {}, paint: () => true, dispose() {} });
    drawDriveReplay = (...args) => { seen.push(args[4].dimmed); airs.push(args[4].air); };
    createDriveReplayViewer`, { seen, airs, setUiText() {}, bindUiText() {}, formatTimelineTime: String, cancelAnimationFrame() {} });
  const control = () => ({ dataset: {}, classList: { toggle() {} }, setAttribute() {}, removeAttribute() {}, getBoundingClientRect: () => ({ left: 0, top: 0, right: 400, width: 400, height: 225 }) });
  const panel = control();
  const viewer = viewerFactory(replayViewerParts(control, { panel, canvas: { ...control(), width: 800, height: 450, getContext: () => blankSurface() },
    video: { currentTime: 1, duration: 3, paused: true, ended: false }, driveStart: () => 0 }));
  const course = createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3);
  viewer.setCourse(() => course, { p: new Uint8ClampedArray(4), W: 1, H: 1 });
  panel.open = true;
  panel.ontoggle();
  // What was drawn so far is the garage.
  assert.ok(airs.every(air => !air));
  airs.length = 0;
  const blank = new Proxy({ canvas: { width: 800, height: 450 } }, { get: (target, key) => target[key] ?? (() => {}), set: () => true });
  const { start, end, pace } = runInNewContext(source + "\nreplayShiftClock", {})(course), options = { cameras: ['orbit'], smoke: false };
  const draw = (time, more = {}) => { viewer.drawShiftTo(blank, time, {}, { ...options, ...more }); return seen.at(-1); };
  // The 3D car's own shade does the rest of the darkening.
  const met = .5 ** .3;
  for (const time of [start + pace * .12, end - pace * .12]) assert.deepEqual({ ...draw(time) }, { light: met, vivid: .8 });
  // Away from the footage it comes a little toward its paint, still among a floor as dark as it was filmed, and never jumps.
  const middle = draw((start + end) / 2).light;
  assert.ok(middle > met + .02 && middle < .9, `${middle}`);
  let last = met;
  for (let share = .1; share <= .5; share += .01) {
    const { light } = draw(start + pace * share);
    assert.ok(light >= last - 1e-9 && light - last < .05, `${share}: ${last} to ${light}`);
    last = light;
  }
  // It glitters like a filmed car all the while, and a movie without footage or a comparison is left as it is.
  assert.ok(airs.length > 40 && airs.every(air => air?.gloss > 0 && air.depth > 0));
  for (const more of [{ footage: false }, { compare: true }]) {
    assert.equal(draw((start + end) / 2, more), null);
    assert.equal(airs.at(-1), null);
  }
});

test('a movie with footage goes to the chosen place once the lens is up, and is the movie it was where none is chosen', () => {
  const calls = [], steps = [];
  const viewerFactory = runInNewContext(source + `
    createReplayFloor = () => ({ name: 'filmed', dispose() {} });
    createReplayBackdrop = () => ({ strip: 'filmed' });
    createReplayGarage = () => ({ name: 'garage', room: null, ground: 'mat', dispose() {} });
    createReplayRoad = () => ({ name: 'road', ground: 'asphalt', dispose() {} });
    createReplayDirt = () => ({ name: 'dirt', ground: 'earth', dispose() {} });
    createReplaySmoke = (_course, { dust }) => dust ? 'dust' : 'white';
    paintShiftSmoke = (...given) => calls.push({ footage: given[4] });
    createReplayCar = () => ({ filmed: { light: .5, vivid: .8 }, setLivery() {}, paint: () => true, dispose() {} });
    drawDriveReplay = (pen, _course, time, view, given) => calls.push({ sheet: pen.canvas.sheet === true, view, ...given });
    spreadReplayPlace = (pen, x, y, share) => steps.push(['spread', pen.canvas.sheet === true, x, y, share]);
    createDriveReplayViewer`, { calls, steps, setUiText() {}, bindUiText() {}, formatTimelineTime: String, cancelAnimationFrame() {},
    document: { createElement: () => { const canvas = { sheet: true }; canvas.getContext = () => blankSurface({ canvas }); return canvas; } } });
  const control = () => ({ dataset: {}, classList: { toggle() {} }, setAttribute() {}, removeAttribute() {}, getBoundingClientRect: () => ({ left: 0, top: 0, right: 400, width: 400, height: 225 }) });
  const panel = control(), backdropChoice = control(), carLights = { ...control(), checked: true };
  const viewer = viewerFactory(replayViewerParts(control, { panel, backdropChoice, carLights, canvas: { ...control(), width: 800, height: 450, getContext: () => blankSurface() },
    video: { currentTime: 1, duration: 3, paused: true, ended: false }, driveStart: () => 0 }));
  const course = createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3);
  const shiftWorks = runInNewContext(source + '\n({ replayShiftClock, replayPlaceAt, replayShiftAt, replayShiftCamera })', {}), { start, span, pace } = shiftWorks.replayShiftClock(course);
  const draw = (share, more = {}) => {
    calls.length = steps.length = 0;
    const result = viewer.drawShiftTo(blankSurface({ canvas: { width: 800, height: 450 }, drawImage: picture => steps.push(['laid', picture.sheet === true]) }), start + pace * share, {}, { scale: 1, cameras: ['orbit'], smoke: 'white', surroundings: 'video', ...more });
    return Object.assign(calls.splice(0), { result });
  };
  const plain = given => given.map(call => JSON.stringify(call, (key, value) => key === 'car' ? undefined : value));
  for (const [name, ground] of [['loft', 'mat'], ['wood', 'mat'], ['road', 'asphalt'], ['dirt', 'earth']]) {
    viewer.setBackdrop(name);
    viewer.setCourse(() => course, { p: new Uint8ClampedArray(4), W: 1, H: 1 }, { amount: 1 });
    panel.open = true;
    panel.ontoggle();
    calls.length = 0;
    // Until the lens is up each picture is the one of a movie that stays, and so is every one where the cars are compared.
    for (const share of [0, .1, .13, .17, .19]) assert.deepEqual(plain(draw(share, { place: true })), plain(draw(share)));
    assert.deepEqual(plain(draw(.5, { place: true, compare: true })), plain(draw(.5, { compare: true })));
    // On its way the two are drawn on two sheets, through the same lens, and only then.
    const between = draw(.25, { place: true });
    assert.deepEqual(between.map(({ sheet, lights, floor }) => [sheet, lights, floor.name ?? floor]), [[false, false, 'filmed'], [true, true, ground]]);
    assert.deepEqual([between[0].shift, between[0].carScale], [between[1].shift, between[1].carScale]);
    assert.deepEqual([between[0].backdrop.strip, between[1].backdrop.ground], ['filmed', ground]);
    // The place is cut to what there is of it, around where the car is in the picture, and laid over the filmed floor.
    const at = start + pace * .25, { x, z } = replayPoseAt(course, at), { replayPlaceAt, replayShiftAt, replayShiftCamera } = shiftWorks;
    const [across, up, deep] = replayShiftCamera(course, at, 800, 450, replayShiftAt(course, at), 1).camera(x, 0, z), [[cut, onSheet, ...spot], ...laid] = steps;
    assert.deepEqual([cut, onSheet, [...laid]], ['spread', true, [['laid', true]]]);
    [400 + across * 720 / deep, 225 - up * 720 / deep, replayPlaceAt(course, at)].forEach((value, i) => assert.ok(Math.abs(spot[i] - value) < 1, `${spot} ${value}`));
    // Earth is the one that raises dust. The rest of the movie keeps its smoke.
    assert.deepEqual(between.map(({ smoke }) => smoke), ['white', name === 'dirt' ? 'dust' : 'white']);
    assert.ok(draw(.25, { place: true, smoke: false }).every(({ smoke }) => !smoke));
    // The place is told of the tour that sets out before the lens is there, for it is part of the way.
    const touring = draw(.31, { place: true, cameras: ['orbit'], tour: true }).at(-1).shift;
    assert.ok(touring.plan.frames.length > 10 && touring.tour && !between[0].shift.plan);
    // There, it is drawn once, just as 3D alone is drawn in that place.
    for (const camera of ['orbit', 'tour', 'cockpit', 'eyes', 'road', 'rear', 'monitor']) {
      const there = draw(.5, { cameras: [camera], place: true }), alone = draw(.5, { cameras: [camera], footage: false });
      assert.equal(there.length, 1, camera);
      const { floor, backdrop, lights, dimmed, air, carScale, raised, view, look } = there[0];
      assert.deepEqual([floor, backdrop, lights, dimmed, air, carScale, raised, view, look],
        ['floor', 'backdrop', 'lights', 'dimmed', 'air', 'carScale', 'raised', 'view', 'look'].map(key => alone[0][key]), camera);
      assert.equal(draw(.5, { cameras: [camera] })[0].lights, false);
    }
    // Back on the filmed floor it is the same again.
    assert.deepEqual(plain(draw(span / pace - .15, { place: true })), plain(draw(span / pace - .15)));
  }
  // Where the car was lost in the middle, a movie that stays shows the footage. One that is away stays there, as 3D alone does.
  const middle = start + pace * .5, lost = { ...course, points: course.points.filter(({ t }) => Math.abs(t - middle) > .5) };
  viewer.setCourse(() => lost, { p: new Uint8ClampedArray(4), W: 1, H: 1 }, { amount: 1 });
  panel.open = true;
  panel.ontoggle();
  calls.length = 0;
  const stays = draw(.5), away = draw(.5, { place: true });
  assert.deepEqual([stays.length, 'footage' in stays[0], stays.result.gap], [1, true, true]);
  assert.deepEqual([away.length, away[0].floor, away.result.gap], [1, 'earth', false]);
  // Nor does the footage come up where the car was lost while the place was coming, or going.
  for (const share of [.2, .25, .3, span / pace - .25]) {
    const gone = { ...course, points: course.points.filter(({ t }) => Math.abs(t - start - pace * share) > .35) };
    viewer.setCourse(() => gone, { p: new Uint8ClampedArray(4), W: 1, H: 1 }, { amount: 1 });
    panel.open = true;
    panel.ontoggle();
    assert.equal(replayPoseAt(gone, start + pace * share).gap, true);
    const there = draw(share, { place: true });
    assert.deepEqual([there.some(call => 'footage' in call), there.length, there.result.gap], [false, 2, false]);
    assert.equal(draw(share).result.gap, true);
  }
  // The colors of the video are no place to go to.
  viewer.setBackdrop('video');
  calls.length = 0;
  assert.deepEqual(plain(draw(.5, { place: true })), plain(draw(.5)));
});

test('a place is seen from where the lens is while it comes from the camera that filmed', () => {
  const course = createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3), { replayShiftAt, replayShiftCamera } = runInNewContext(source + '\n({ replayShiftAt, replayShiftCamera })', {});
  const ctx = new Proxy({ canvas: { width: 800, height: 450 } }, { get: (target, key) => target[key] ?? (() => {}), set: () => true });
  let given;
  const place = { paintGround: (...all) => { given = all; return true; }, paintRoom() {}, lightAt: () => [1, 1, 1] };
  for (const [lift, arriving] of [[.3, true], [.8, true], [1, false]]) {
    const shift = { ...replayShiftAt(course, 1.5), mix: 1, lift, orbit: .2 };
    drawDriveReplay(ctx, course, 1.5, 'shift', { shift, orbit: null, floor: { paint: () => true }, carScale: 1, car: { paint: () => true }, smoke: null, look: null, backdrop: place });
    const [, camera, , , eye, moment] = given;
    assert.ok(camera(...eye).every(value => Math.abs(value) < 1e-9), `${lift}: ${camera(...eye)}`);
    assert.equal(Boolean(moment.arriving?.eyes.length), arriving);
  }
  // A tour that sets out on the way is part of it.
  const ends = [null, { start: 0, rate: 30, frames: Array(91).fill([.5, 1, .2, 3, 0, 0]) }].map(plan => {
    drawDriveReplay(ctx, course, .6, 'shift', { shift: { ...replayShiftAt(course, .6), plan }, orbit: null, floor: { paint: () => true }, carScale: 1, car: { paint: () => true }, smoke: null, look: null, backdrop: place });
    return [...given.at(-1).arriving.eyes.at(-1).eye];
  });
  assert.notDeepEqual(ends[0], ends[1]);
});

test('every type of car has its headlights in front, its tail lamps behind, and both at lamp height', () => {
  for (const [name, model] of Object.entries(replayCarTypes)) {
    const { head, tail } = replayLamps(Uint8Array.from(atob(model.body.vertices), letter => letter.charCodeAt(0)), model.positionScale);
    assert.ok(head[0] > .35 && head[0] < .52, `${name} head ${head}`);
    assert.ok(tail[0] < -.42 && tail[0] > -.53, `${name} tail ${tail}`);
    for (const [, up, across] of [head, tail]) assert.ok(up > .08 && up < .24 && across > .09 && across < .21, `${name} ${up} ${across}`);
  }
});

test('switching the background keeps one garage at a time and falls back to the video colors', () => {
  const drawn = [], floors = [], alive = new Set();
  // What stands in for a garage that cannot be built: its ground is a color, and is no floor to paint.
  const videoColors = { strip: 'video colors', groundColor: '1, 2, 3' };
  const viewerFactory = runInNewContext(source + `
    createReplayFloor = (_course, background) => background && { dispose() {} };
    createReplayBackdrop = () => videoColors;
    createReplayGarage = (_course, kind) => {
      if (kind === 'video' || unsupported.has(kind)) return null;
      const garage = { kind, dispose() { alive.delete(garage); } };
      alive.add(garage);
      return garage;
    };
    createReplayCar = () => null;
    drawDriveReplay = (...args) => { drawn.push(args[4].backdrop); floors.push(args[4].floor); };
    createDriveReplayViewer`, { drawn, floors, videoColors, alive, unsupported: new Set(['wood']), setUiText() {}, bindUiText() {}, formatTimelineTime: String, cancelAnimationFrame() {} });
  const control = () => ({ dataset: {}, classList: { toggle() {} }, setAttribute() {}, removeAttribute() {}, getBoundingClientRect: () => ({ left: 0, top: 0, right: 400, width: 400, height: 225 }) });
  const panel = control(), backdropChoice = control();
  const viewer = viewerFactory(replayViewerParts(control, { panel, backdropChoice,
    canvas: { ...control(), width: 800, height: 450, getContext: () => blankSurface() },
    video: { currentTime: 1, duration: 3, paused: true, ended: false }, driveStart: () => 0 }));
  const course = createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3);
  viewer.setBackdrop(undefined);
  assert.equal(backdropChoice.value, 'loft');
  viewer.setCourse(() => course, 'video');
  assert.equal(alive.size, 0);
  panel.open = true;
  panel.ontoggle();
  assert.equal(drawn.at(-1).kind, 'loft');
  viewer.setBackdrop('wood');
  assert.equal(drawn.at(-1), videoColors);
  assert.equal(typeof floors.at(-1).dispose, 'function');
  viewer.setBackdrop('video');
  assert.equal(drawn.at(-1), videoColors);
  assert.equal(typeof floors.at(-1).dispose, 'function');
  assert.equal(alive.size, 0);
  // A garage that is no longer there opens as the concrete one.
  for (const gone of ['mono', 'day']) {
    viewer.setBackdrop('video');
    viewer.setBackdrop(gone);
    assert.equal(backdropChoice.value, 'loft');
    assert.deepEqual([...alive].map(({ kind }) => kind), ['loft']);
  }
  // A movie that turns the footage into 3D shows its cameras in the garage, or in the video's own surroundings when asked to.
  viewer.setCourse(() => course, { p: new Uint8ClampedArray(4), W: 1, H: 1 });
  panel.open = true;
  panel.ontoggle();
  const cameras = ['monitor', 'monitor', 'monitor'], target = { canvas: { width: 800, height: 450 } };
  viewer.drawShiftTo(target, viewer.shiftTime(1), {}, { cameras, smoke: false });
  assert.equal(drawn.at(-1).kind, 'loft');
  viewer.drawShiftTo(target, viewer.shiftTime(1), {}, { cameras, smoke: false, surroundings: 'video' });
  assert.equal(drawn.at(-1), videoColors);
  assert.equal(typeof floors.at(-1).dispose, 'function');
  viewer.setCourse(null);
  assert.equal(alive.size, 0);
});

const livery = runInNewContext(source + `
  ({ createLiveryCamera, readLiveryMesh, projectLivery, rasterLiveryCar, chooseLiveryMoments, outlineLiveryCar, fitLiveryPose,
    rateLiveryPicture, bakeReplayLivery, liveryTile, liveryTop, liverySide, groundGuideForTilt, createGroundProjection, replayCarModel })`, { atob });

// A car on a gray floor with a red front, a blue rear, and a green stripe along either edge.
function filmCar(mesh, camera, pose, crop) {
  const size = livery.liveryTile, pixels = new Uint8ClampedArray(size * size * 4).fill(90);
  const nearest = new Float32Array(size * size).fill(Infinity);
  for (const face of mesh) {
    const depth = livery.rasterLiveryCar([face], pose, crop, camera, size);
    const along = face.corners.reduce((sum, corner) => sum + corner[0], 0) / 3;
    const across = face.corners.reduce((sum, corner) => sum + corner[2], 0) / 3;
    const color = Math.abs(across) > .12 ? [20, 220, 20] : along > 0 ? [220, 20, 20] : [20, 20, 220];
    for (let i = 0; i < depth.length; i++) {
      if (!(depth[i] < nearest[i])) continue;
      nearest[i] = depth[i];
      pixels.set(color, i * 4);
    }
  }
  return pixels;
}

test('the livery camera agrees with the floor projection', () => {
  const guide = livery.groundGuideForTilt(1920, 1080, 46);
  const floor = livery.createGroundProjection(guide.corners, guide.ratio);
  const camera = livery.createLiveryCamera(1920, 1080, 46, floor);
  for (const [x, y] of [[300, 200], [900, 700]]) {
    const image = camera.shoot(...camera.place(x, y), 0), expected = floor.toImage(x, y);
    assert.ok(Math.hypot(image[0] - expected.x, image[1] - expected.y) < 1e-6);
  }
  const overhead = livery.createLiveryCamera(1920, 1080, 0, null);
  assert.ok(Math.hypot(...overhead.place(1060, 440).map((value, i) => value - [100, -100][i])) < 1e-9);
  // The same holds whichever way the floor was tilted, with the camera on the side the floor comes closest.
  for (const direction of [90, -45, 180]) {
    const turned = livery.groundGuideForTilt(1920, 1080, 46, direction);
    const ground = livery.createGroundProjection(turned.corners, turned.ratio);
    const eye = livery.createLiveryCamera(1920, 1080, 46, ground, direction);
    for (const [x, y] of [[300, 200], [900, 700]]) {
      const image = eye.shoot(...eye.place(x, y), 0), expected = ground.toImage(x, y);
      assert.ok(Math.hypot(image[0] - expected.x, image[1] - expected.y) < 1e-6, `direction ${direction}`);
      // What stands up from the floor leans away from the camera in the picture.
      const top = eye.shoot(...eye.place(x, y), 40), foot = eye.place(x, y);
      const lean = [top[0] - image[0], top[1] - image[1]], out = [foot[0] - eye.eye[0], foot[1] - eye.eye[1]];
      const base = eye.shoot(foot[0] + out[0] * .01, foot[1] + out[1] * .01, 0);
      assert.ok(lean[0] * (base[0] - image[0]) + lean[1] * (base[1] - image[1]) > 0, `lean ${direction}`);
    }
  }
  assert.ok(livery.createLiveryCamera(1920, 1080, 46, floor, 90).eye[0] < 0);
});

test('the car colors land on the matching end and side, and reversed frames are ignored', () => {
  const mesh = livery.readLiveryMesh(livery.replayCarModel);
  const camera = livery.createLiveryCamera(1920, 1080, 40, { toImage: (x, y) => ({ x, y }) });
  const background = { W: 1920, H: 1080, scale: 1, p: new Uint8ClampedArray(1920 * 1080 * 4).fill(90) };
  const frames = [.4, 1.9, 3.6, 5].map((heading, i) => {
    const pose = { x: i * 20 - 30, y: 15 * i, heading, length: 160 };
    const [x, y] = camera.shoot(pose.x, pose.y, 0), crop = { x: x - 136, y: y - 136, size: 272 };
    const pixels = filmCar(mesh, camera, pose, crop);
    const { outline, distinct } = livery.outlineLiveryCar(pixels, crop, background);
    const fitted = livery.fitLiveryPose(mesh, { ...pose, x: pose.x + 14, heading: heading + .15, length: 175 }, crop, camera, outline);
    assert.ok(fitted.match > .85, `match ${fitted.match}`);
    assert.ok(Math.abs(fitted.pose.heading - heading) < .1);
    return { pose: fitted.pose, crop, pixels, outline, distinct, score: livery.rateLiveryPicture(pixels, outline),
      depth: livery.rasterLiveryCar(mesh, fitted.pose, crop, camera, livery.liveryTile) };
  });
  const [first] = frames;
  const reversedPose = { ...first.pose, heading: first.pose.heading + Math.PI };
  const reversed = { ...first, pose: reversedPose, score: first.score * 100,
    depth: livery.rasterLiveryCar(mesh, reversedPose, first.crop, camera, livery.liveryTile) };
  const { width, pixels } = livery.bakeReplayLivery(mesh, [reversed, ...frames], camera);
  // The paint is drawn larger than the car was read.
  const larger = width / livery.liveryTop.width;
  const strongest = (atColumn, atRow) => {
    const column = Math.round((atColumn + .5) * larger), row = Math.round((atRow + .5) * larger);
    const color = [...pixels.slice((row * width + column) * 4, (row * width + column) * 4 + 3)];
    return color.indexOf(Math.max(...color));
  };
  const middle = livery.liveryTop.height / 2, side = livery.liveryTop.height + livery.liverySide.height / 2;
  assert.equal(strongest(215, middle), 0);
  assert.equal(strongest(90, middle), 2);
  assert.equal(strongest(215, Math.round(middle * 1.72)), 1);
  assert.equal(strongest(215, Math.round(middle * .28)), 1);
  // The doors take the main paint, whichever of the two that is.
  assert.notEqual(strongest(128, side), 1);
  // Clean paint with a few fine lines over it, not a picture: most of it is one of three colors.
  const tones = new Map();
  for (let i = 0; i < pixels.length; i += 4) tones.set(pixels.slice(i, i + 3).join(), (tones.get(pixels.slice(i, i + 3).join()) ?? 0) + 1);
  const main = [...tones.values()].sort((a, b) => b - a).slice(0, 3).reduce((sum, count) => sum + count, 0);
  assert.ok(main > pixels.length / 4 * .75, `${main / pixels.length * 4}`);
});

test('livery frames avoid the moments where the front and rear swapped', () => {
  const drive = sampleDrive(t => ({ ...circle(t), x: circle(t).x + 400, y: circle(t).y + 300 }), 120);
  const course = createReplayCourse(drive, null, car, 1000, 800, 4);
  const points = course.points.map((point, i) => ({ ...point, heading: point.heading + (i >= 50 && i < 60 ? Math.PI : 0) }));
  const seen = drive.map(sample => ({ ...sample, angleObservation: { ...sample.angleObservation, x: sample.x, y: sample.y } }));
  const camera = livery.createLiveryCamera(1000, 800, 0, null);
  const chosen = livery.chooseLiveryMoments(seen, { ...course, points }, camera, 1000, 800);
  assert.ok(chosen.length >= 5, `${chosen.length} frames`);
  assert.ok(chosen.every(({ t }) => t < 50 / 30 - .29 || t > 60 / 30 + .29));
});

test('a close car can be read as long as the car itself fits in the picture', () => {
  // The car circles near the left edge, where the room around it no longer fits but the car still does.
  const read = left => {
    const drive = sampleDrive(t => ({ ...circle(t), x: circle(t).x - 72 + left, y: circle(t).y + 300 }), 120);
    const course = createReplayCourse(drive, null, car, 1000, 800, 4);
    const seen = drive.map(sample => ({ ...sample, angleObservation: { ...sample.angleObservation, x: sample.x, y: sample.y } }));
    return livery.chooseLiveryMoments(seen, course, livery.createLiveryCamera(1000, 800, 0, null), 1000, 800);
  };
  const size = read(400)[0].crop.size, length = size / 1.7;
  assert.ok(read(length * .62).some(({ crop }) => crop.x < 0));
  assert.ok(read(0).every(({ crop }) => crop.x + size / 2 > 0));

  const mesh = livery.readLiveryMesh(livery.replayCarModel);
  const camera = livery.createLiveryCamera(400, 300, 0, null), tile = livery.liveryTile;
  const background = { W: 400, H: 300, scale: 1, p: new Uint8ClampedArray(400 * 300 * 4).fill(90) };
  const pose = { x: 0, y: 0, heading: 0, length: 300 }, crop = { x: -55, y: -105, size: 510 };
  const pixels = filmCar(mesh, camera, pose, crop);
  // Nothing was filmed past the edge of the picture.
  const isOutside = (x, y) => crop.x + x * crop.size < 0 || crop.y + y * crop.size < 0 || crop.x + x * crop.size >= 400 || crop.y + y * crop.size >= 300;
  for (let i = 0; i < tile * tile; i++) if (isOutside((i % tile + .5) / tile, (Math.floor(i / tile) + .5) / tile)) pixels.fill(0, i * 4, i * 4 + 4);
  const { outline, distinct } = livery.outlineLiveryCar(pixels, crop, background);
  assert.ok(livery.fitLiveryPose(mesh, pose, crop, camera, outline).match > .85);
  assert.ok(distinct.every((value, i) => !value || !isOutside((Math.floor(i % tile / 4) + .5) / (tile / 4), (Math.floor(i / tile / 4) + .5) / (tile / 4))));
});

test('the real colors are read once when asked for and can be turned off again', async () => {
  const shown = [], disposed = [], warnings = [];
  const viewerFactory = runInNewContext(source + `
    createReplayFloor = () => null;
    createReplayCar = model => ({ setLivery: image => shown.push(image), dispose() { disposed.push(model); } });
    drawDriveReplay = () => {};
    createDriveReplayViewer`, { shown, disposed, console: { warn: (...args) => warnings.push(args) }, bindUiText() {}, formatTimelineTime: String,
    atob, btoa, cancelAnimationFrame() {}, setUiText(element, key) { element.textContent = key; } });
  const control = () => ({ dataset: {}, classList: { toggle() {} }, setAttribute() {}, removeAttribute() {}, getBoundingClientRect: () => ({ left: 0, top: 0, right: 400, width: 400, height: 225 }) });
  const controls = new Proxy({}, { get: (made, name) => made[name] ??= control() });
  const viewer = viewerFactory(replayViewerParts(name => controls[name], { canvas: { ...control(), width: 800, height: 450, getContext: () => blankSurface() },
    video: { currentTime: 1, duration: 3, paused: true, ended: false }, driveStart: () => 0 }));
  const course = createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3);
  const open = read => {
    viewer.setCourse(() => course, null, null, read);
    controls.panel.open = true;
    controls.panel.ontoggle();
  };
  let reads = 0, finish;
  open(() => { reads++; return new Promise(resolve => { finish = resolve; }); });
  assert.equal(reads, 0);
  viewer.setRealColor(true);
  assert.equal(controls.realColorStatus.textContent, 'replayReadingColor');
  finish('colors');
  await new Promise(setImmediate);
  assert.equal(shown.at(-1), 'colors');
  assert.equal(controls.realColorStatus.textContent, '');
  viewer.setRealColor(false);
  assert.equal(shown.at(-1), null);
  viewer.setRealColor(true);
  assert.equal(shown.at(-1), 'colors');
  assert.equal(reads, 1);

  // Another shape has another outline, so its colors are read again, and late ones for the old shape are ignored.
  const models = [];
  open(model => { models.push(model); return new Promise(resolve => { finish = resolve; }); });
  const sedanColors = finish;
  disposed.length = 0;
  viewer.setCarType('yaris');
  assert.equal(controls.carType.value, 'yaris');
  assert.deepEqual(disposed, [models[0]]);
  assert.equal(models.length, 2);
  assert.notEqual(models[1], models[0]);
  sedanColors('sedan colors');
  await new Promise(setImmediate);
  assert.equal(shown.at(-1), null);
  finish('yaris colors');
  await new Promise(setImmediate);
  assert.equal(shown.at(-1), 'yaris colors');
  // So has the same car without its aero.
  viewer.setCarKit('stock');
  assert.equal(controls.carKit.value, 'stock');
  assert.ok(models.length === 3 && models[2] !== models[1]);
  viewer.setCarKit('no such kit');
  assert.equal(controls.carKit.value, 'aero');
  assert.equal(models[3], models[1]);
  // And the same car with another wing, but for a wing that does not fit it.
  viewer.setCarWing('none');
  assert.ok(models.length === 5 && models[4] !== models[1]);
  viewer.setCarWing('hoop');
  assert.equal(models.length, 6);
  assert.equal(models[5], models[1]);
  viewer.setCarWing('gt3d');
  assert.equal(models.length, 6);
  viewer.setCarWing('no such wing');
  assert.equal(controls.carWing.value, 'own');
  // The key of a body without its kit is not the name of a car.
  viewer.setCarType('yarisStock');
  assert.equal(controls.carType.value, 'sedan');
  finish(null);
  await new Promise(setImmediate);

  // Colors that arrive after another video was opened belong to the old car.
  open(() => new Promise(resolve => { finish = resolve; }));
  const late = finish;
  open(() => { throw new Error('unreadable'); });
  await new Promise(setImmediate);
  late('old colors');
  await new Promise(setImmediate);
  assert.equal(shown.at(-1), null);
  assert.equal(controls.realColorStatus.textContent, 'replayNoColor');
  assert.equal(warnings.length, 1);
});

test('the viewer follows its clock from its own controls and from the clock itself', async () => {
  const course = createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3);
  let pendingFrame;
  const [viewerFactory, shapes] = runInNewContext(source + '\n[createDriveReplayViewer, replayCarTypes]', {
    performance,
    document: { createElement: () => ({ getContext: () => null }) },
    requestAnimationFrame(callback) { pendingFrame = callback; return 1; },
    cancelAnimationFrame() { pendingFrame = undefined; },
    setUiText(element, key) { element.textContent = key; },
    bindUiText: (_element, render) => render(),
    uiText: (_key, value) => `auto ${value}%`,
    formatTimelineTime: String,
  });
  const control = () => ({
    dataset: {}, classList: { toggle() {} }, setPointerCapture() {},
    setAttribute(name, value) { this[name] = value; }, removeAttribute(name) { delete this[name]; },
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 400, width: 400, height: 225 }),
  });
  const panel = control(), onboard = control(), chase = control(), play = control(), seek = control();
  const carSize = control(), carSizeValue = control();
  const orbitButton = control(), orbitHelp = { id: 'replayOrbitHelp' };
  const canvas = { ...control(), width: 800, height: 450 };
  let marks = [];
  canvas.getContext = () => blankSurface({ canvas, createLinearGradient: () => ({ addColorStop() {} }),
    fillRect(x, y) { if (x === 0 && y === 0) marks = []; },
    moveTo(x, y) { marks.push(x, y); }, lineTo(x, y) { marks.push(x, y); } });
  const video = { currentTime: .2, duration: 4.1, paused: true, ended: false,
    async play() { this.paused = false; }, pause() { this.paused = true; } };
  const watchButton = control(), spots = control(), broadcastSpot = control(), sofaSpot = control(), walkSpot = control(), trackCar = control();
  const seats = control(), driverSeat = control(), eyesSeat = control(), roadSeat = control(), wheelSeat = control(), rearSeat = control(), tandemSeat = control();
  const viewer = viewerFactory({ panel, canvas, onboard, drone: chase, orbitButton, watchButton, spots, broadcastSpot, sofaSpot, walkSpot, trackCar, orbitHelp, seats, driverSeat, eyesSeat, roadSeat, wheelSeat, rearSeat, tandemSeat,
    original: control(), corrected: control(), rotationComparison: control(), play, seek, timeLabel: control(), carSize, carSizeValue,
    carType: control(), carKit: control(), carWing: control(), realColor: control(), realColorStatus: control(), carLights: control(), backdropChoice: control(),
    status: control(), video, driveStart: () => .9 });
  viewer.setCourse(() => course);
  panel.open = true;
  panel.ontoggle();
  const openingView = [...marks];
  assert.equal(carSizeValue.textContent, 'auto 100%');
  carSize.value = '65';
  carSize.oninput();
  assert.equal(carSize['aria-valuetext'], '65%');
  assert.equal(carSizeValue.textContent, '65%');
  assert.notDeepEqual(marks, openingView);
  assert.deepEqual(marks.slice(0, 20), openingView.slice(0, 20));
  assert.equal(video.currentTime, .2);
  carSize.value = '100';
  carSize.oninput();
  assert.deepEqual(marks, openingView);
  video.currentTime = .8;
  viewer.sync();
  assert.deepEqual(marks, openingView);
  assert.equal(Number(seek.max), 4.1);

  await video.play();
  viewer.sync();
  video.currentTime = 2;
  pendingFrame();
  assert.equal(Number(seek.value), 2);
  assert.notDeepEqual(marks, openingView);
  onboard.onclick();
  assert.equal(onboard['aria-pressed'], 'true');
  assert.equal(chase['aria-pressed'], 'false');
  assert.equal(seats.hidden, false);
  assert.equal(driverSeat['aria-pressed'], 'true');
  const driverView = [...marks];
  roadSeat.onclick();
  assert.equal(roadSeat['aria-pressed'], 'true');
  assert.equal(driverSeat['aria-pressed'], 'false');
  const roadView = [...marks];
  assert.notDeepEqual(roadView, driverView);
  rearSeat.onclick();
  assert.equal(rearSeat['aria-pressed'], 'true');
  wheelSeat.onclick();
  assert.equal(rearSeat['aria-pressed'], 'false');
  assert.notDeepEqual(marks, roadView);
  // The driver's own eyes are a seat like the others, and not the same picture as the driver's seat.
  eyesSeat.onclick();
  assert.equal(eyesSeat['aria-pressed'], 'true');
  assert.equal(wheelSeat['aria-pressed'], 'false');
  assert.notDeepEqual(marks, driverView);
  driverSeat.onclick();
  assert.deepEqual(marks, driverView);

  // Looking around swings back to the front after release, even while the video is paused.
  video.pause();
  canvas.onpointerdown({ pointerId: 2, button: 0, clientX: 100, clientY: 120 });
  canvas.onpointermove({ pointerId: 2, clientX: 220, clientY: 120 });
  assert.notDeepEqual(marks, driverView);
  canvas.onpointerup({ pointerId: 2 });
  let frames = 0;
  while (pendingFrame && frames < 300) {
    const next = pendingFrame;
    pendingFrame = undefined;
    next(frames++ * 1000 / 60);
  }
  assert.ok(frames > 20 && frames < 200, `returned in ${frames} frames`);
  assert.deepEqual(marks, driverView);
  await video.play();
  viewer.sync();

  orbitButton.onclick();
  assert.equal(seats.hidden, true);
  assert.equal(orbitButton['aria-pressed'], 'true');
  assert.equal(orbitHelp.hidden, false);
  const orbitBefore = [...marks];
  canvas.onpointerdown({ pointerId: 3, button: 0, clientX: 100, clientY: 120 });
  canvas.onpointermove({ pointerId: 3, clientX: 140, clientY: 98 });
  // While the video plays, a drag shows with its next picture.
  pendingFrame();
  assert.notDeepEqual(marks, orbitBefore);
  assert.equal(video.currentTime, 2);

  seek.value = '1.4';
  seek.oninput();
  assert.equal(video.currentTime, 1.4);
  await play.onclick();
  assert.equal(video.paused, true);
  assert.equal(play.textContent, 'replayPlay');
  assert.equal(pendingFrame, undefined);

  await play.onclick();
  panel.open = false;
  panel.ontoggle();
  // Putting the replay away stops its sound along with its picture.
  assert.equal(pendingFrame, undefined);
  assert.equal(video.paused, true);
  viewer.setCarSize(70);
  viewer.setCourse(() => course);
  assert.equal(carSizeValue.textContent, '70%');

  // A size nobody chose follows each video's own measurement, in the viewer and in the onboard shots.
  const open = drive => {
    viewer.setCourse(() => drive);
    panel.open = true;
    panel.ontoggle();
  };
  viewer.setCarSize(null);
  open({ ...course, carScale: .8, carScaleOf: undefined });
  assert.equal(carSizeValue.textContent, 'auto 80%');
  assert.equal(viewer.carScaleFor({ carScale: .65 }), .65);
  open({ ...course, carScale: .65, carScaleOf: undefined });
  assert.equal(carSize.value, '65');
  // Another shape of car reaches farther or less far in the picture, and is given its own size as it is chosen.
  open({ ...course, carScale: .65, carScaleOf: model => model === shapes.supra ? .61 : .65 });
  viewer.setCarType('supra');
  assert.equal(carSize.value, '61');
  viewer.setCarType('sedan');
  assert.equal(carSize.value, '65');
  assert.equal(viewer.isCarSizeChosen(), false);
  carSize.value = '90';
  carSize.oninput();
  assert.equal(viewer.isCarSizeChosen(), true);
  assert.equal(viewer.carScaleFor({ carScale: .65 }), .9);
  open({ ...course, carScale: .8, carScaleOf: undefined });
  assert.equal(carSizeValue.textContent, '90%');
});

test('a drive of any length gets its cuts, down to a fraction of a second', () => {
  const course = { ...createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3) };
  // Lengths that are no round number of frames, and those that once never ended for a hair of rounding.
  const lengths = [.267, .3, .533, .9, 1.033, 1.3, 1.8, 1.833, 2, 2.5, 7.1, 13.37, ...Array.from({ length: 200 }, (_, i) => .05 + i * .0173)];
  for (const duration of lengths) {
    const points = course.points.filter(({ t }) => t <= duration);
    // The watchdog stops a plan that would spin forever, so that it fails here and does not hang the run.
    const shots = runInNewContext('plan(course)', { plan: planReplayShots, course: { ...course, points, duration } }, { timeout: 2000 });
    const last = shots.at(-1);
    assert.ok(shots.every(({ length }) => length > Math.min(duration, 2) - 1e-9), `flashes a shot in ${duration} s`);
    assert.ok(Math.abs(last.start + last.length - duration) < 1e-9, `ends away from the end of ${duration} s`);
  }
});

test('the broadcast covers the whole drive, keeps the car in the picture, and never hits it', () => {
  const course = { ...createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3) };
  const room = replayRoomAround(course), shots = planReplayShots(course);
  assert.equal(shots[0].start, 0);
  for (let i = 1; i < shots.length; i++) assert.ok(Math.abs(shots[i].start - shots[i - 1].start - shots[i - 1].length) < 1e-9);
  const last = shots.at(-1);
  assert.ok(last.start + last.length >= course.points.at(-1).t - 1e-9);
  // Try every kind of shot, because a short drive only reaches the first few.
  for (const kind of ['crane', 'lead', 'corner', 'spin', 'ground', 'side', 'top']) {
    const staged = [{ ...shots[0], kind }];
    let previous;
    for (let time = .5; time < 2.5; time += 1 / 30) {
      const view = replayBroadcastAt(course, staged, time, room), pose = replayPoseAt(course, time);
      const [across, up, ahead] = aimedReplayCamera(pose, ...view.eye, view.yaw, view.pitch, 0, view.lens).camera(pose.x, .15, pose.z);
      assert.ok(ahead > .1 && Math.abs(across / ahead) < .5 && Math.abs(up / ahead) < .28, `${kind} loses the car at ${time}`);
      assert.ok(Math.hypot(view.eye[0] - pose.x, view.eye[1] - .15, view.eye[2] - pose.z) > .6, `${kind} hits the car at ${time}`);
      if (previous) assert.ok(Math.cos(view.yaw - previous.yaw) > Math.cos(.45), `${kind} jumps at ${time}`);
      previous = view;
    }
  }
  // Between the cameras around the mat, the broadcast rides along with no car in the picture.
  assert.deepEqual({ ...replayBroadcastAt(course, [{ ...shots[0], kind: 'road' }], 1, room) }, { view: 'road' });
  const kinds = planReplayShots({ ...course, duration: 60 }).map(shot => shot.kind);
  assert.ok(kinds.includes('road'));
  assert.ok(kinds.every((kind, i) => kind !== 'road' || (i > 0 && kinds[i - 1] !== 'road')));
  // The same moment always shows the same picture, so seeking agrees with playing.
  assert.deepEqual(replayBroadcastAt(course, shots, 1.2, room), replayBroadcastAt(course, planReplayShots(course), 1.2, room));
});

test('the sofa faces the long side of the mat, whichever way the video was filmed', () => {
  // Walls are [far, right, near, left]. Turning them together keeps every neighbor where it was.
  for (const { walls } of Object.values(replayGarageStyles)) {
    const wide = replayGarageWalls(walls, true), tall = replayGarageWalls(walls, false);
    assert.equal(wide[2], 'sofa');
    assert.ok(tall[1] === 'sofa' || tall[3] === 'sofa');
    for (const turned of [wide, tall]) {
      const by = turned.indexOf(walls[0]);
      assert.deepEqual(Array.from(turned, (_, i) => turned[(i + by) % 4]), [...walls]);
    }
  }
  // Without a garage the seat does the same.
  const spread = (width, depth) => ({ points: [{ x: 0, z: 0 }, { x: width, z: depth }] });
  const [wideX, , wideZ] = replayRoomAround(spread(30, 10)).seat, [tallX, , tallZ] = replayRoomAround(spread(10, 30)).seat;
  assert.ok(wideZ > 10 && wideX === 15);
  assert.ok(tallX > 10 && tallZ === 15);
});

test('the sofa view turns its head with the car but stays in the seat', () => {
  const course = createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3), room = replayRoomAround(course);
  const still = { yaw: 0, pitch: 0 };
  const first = replaySofaAt(course, 1, room, still), later = replaySofaAt(course, 2.2, room, still);
  assert.deepEqual([...first.eye], [...room.seat]);
  assert.deepEqual([...later.eye], [...room.seat]);
  assert.notEqual(first.yaw, later.yaw);
  assert.ok(Math.abs(replaySofaAt(course, 1, room, { yaw: .3, pitch: 0 }).yaw - first.yaw - .3) < 1e-9);
});

test('a walker stays in the room, follows the car until turned by hand, and steps out of its way', () => {
  const course = createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3), room = replayRoomAround(course);
  const { walker, step, turn, view } = createReplayWalker(course, room, 1);
  const before = walker.yaw;
  for (let i = 0; i < 60; i++) step(1 / 60, [0, 0], 2.2);
  assert.notEqual(walker.yaw, before);
  turn(.2, 0);
  const chosen = walker.yaw;
  for (let i = 0; i < 60 * 30; i++) step(1 / 60, [1, 0], 2.2);
  assert.equal(walker.yaw, chosen);
  assert.ok(walker.x >= room.left && walker.x <= room.right && walker.z >= room.far && walker.z <= room.close);
  const pose = replayPoseAt(course, 1.5);
  for (const [x, z] of [[pose.x, pose.z], [pose.x + .2, pose.z]]) {
    Object.assign(walker, { x, z });
    view(1.5);
    assert.ok(Math.hypot(walker.x - pose.x, walker.z - pose.z) > .84);
  }
  // The person shrinks with the car instead of towering over a small one.
  assert.ok(Math.abs(view(1.5, .6).eye[1] / view(1.5, 1).eye[1] - .6) < 1e-9);
  Object.assign(walker, { x: 0, z: 0, yaw: 0 });
  step(1, [1, 1], 1.5);
  assert.ok(Math.abs(Math.hypot(walker.x, walker.z) - 2.6) < 1e-9);
  assert.ok(walker.x > 0 && walker.z > 0);
});

test('a walker who walks into a car is given its seat, and steps out beside it', () => {
  const course = createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3), room = replayRoomAround(course);
  const { walker, step, view, leave } = createReplayWalker(course, room, 1);
  const pose = replayPoseAt(course, 1.5);
  const facing = (x, z) => Object.assign(walker, { x, z, yaw: Math.atan2(pose.z - z, pose.x - x), tracking: false });
  // Walking up to the car reaches it, but standing by it or walking away from it does not.
  facing(pose.x - 1.2, pose.z);
  step(.05, [1, 0], 1.5);
  assert.equal(walker.touched, null);
  facing(pose.x - .9, pose.z);
  step(.05, [1, 0], 1.5);
  assert.equal(walker.touched, 'onboard');
  step(.05, [0, 0], 1.5);
  assert.equal(walker.touched, null);
  facing(pose.x - .86, pose.z);
  step(.01, [-1, 0], 1.5);
  assert.equal(walker.touched, null);
  // The chase car is only there to walk into while it runs, and gives its own seat.
  const chaser = replayChaserAt(course, 1.5, 1);
  Object.assign(walker, { x: chaser.x - .9, z: chaser.z, yaw: 0 });
  step(.05, [1, 0], 1.5);
  assert.equal(walker.touched, null);
  Object.assign(walker, { x: chaser.x - .9, z: chaser.z, yaw: 0 });
  step(.05, [1, 0], 1.5, true);
  assert.equal(walker.touched, 'tandem');
  Object.assign(walker, { x: chaser.x, z: chaser.z });
  view(1.5, 1, true);
  assert.ok(Math.hypot(walker.x - chaser.x, walker.z - chaser.z) > .84);
  // Out of the car the person stands clear of it, so letting go of the stick does not put them back in.
  leave(pose, 1);
  const apart = Math.hypot(walker.x - pose.x, walker.z - pose.z);
  assert.ok(apart > .85 * 1.2 && apart < 1.3, `${apart} from the car`);
  assert.equal(walker.yaw, pose.heading);
  assert.equal(walker.tracking, true);
});

test('walking works while the video is paused, with keys or a thumb, and stops when let go', () => {
  let pendingFrame;
  const eyes = [];
  const viewerFactory = runInNewContext(source + `
    createReplayFloor = createReplayCar = () => null;
    drawDriveReplay = (...args) => eyes.push([args[3], args[4].orbit?.eye?.slice(), args[4].orbit?.yaw, args[4].look?.yaw, args[2], args[1].paint[4], args[4].plain, args[4].eye]);
    createDriveReplayViewer`, { eyes, performance, document: { createElement: () => ({ getContext: () => blankSurface() }) }, bindUiText() {}, formatTimelineTime: String,
    requestAnimationFrame(callback) { pendingFrame = callback; return 1; }, cancelAnimationFrame() { pendingFrame = undefined; },
    setUiText(element, key) { element.textContent = key; } });
  const control = () => ({ dataset: {}, classList: { toggle() {} }, setPointerCapture() {}, removeAttribute() {},
    setAttribute(name, value) { this[name] = value; }, getBoundingClientRect: () => ({ left: 0, top: 0, right: 400, width: 400, height: 225 }) });
  const controls = new Proxy({}, { get: (made, name) => made[name] ??= control() });
  const context = blankSurface();
  const canvas = { ...control(), width: 800, height: 450, getContext: () => context };
  const viewer = viewerFactory(replayViewerParts(name => controls[name], { canvas,
    video: { currentTime: 1, duration: 3, paused: true, ended: false, pause() {} }, driveStart: () => 0 }));
  viewer.setCourse(() => createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3));
  controls.panel.open = true;
  controls.panel.ontoggle();
  // The seat that was taken is kept while the replay is put away.
  controls.onboard.onclick();
  controls.rearSeat.onclick();
  assert.equal(eyes.at(-1)[0], 'rear');
  controls.panel.open = false;
  controls.panel.ontoggle();
  controls.panel.open = true;
  controls.panel.ontoggle();
  assert.equal(eyes.at(-1)[0], 'rear');
  controls.drone.onclick();
  // The picture is drawn for the time the bar is moved to.
  const seekTo = at => { controls.seek.value = String(at); controls.seek.oninput(); };
  let now = 0;
  const run = count => {
    for (let i = 0; i < count && pendingFrame; i++) {
      const next = pendingFrame;
      pendingFrame = undefined;
      next(now += 1000 / 60);
    }
  };
  const place = () => eyes.at(-1)[1];

  controls.watchButton.onclick();
  assert.equal(controls.spots.hidden, false);
  assert.equal(controls.trackCar.hidden, true);
  controls.walkSpot.onclick();
  assert.equal(controls.trackCar.hidden, false);
  assert.equal(eyes.at(-1)[0], 'placed');
  const start = place();
  const press = { key: 'a', preventDefault() {} };
  canvas.onkeydown(press);
  run(20);
  const walked = place();
  assert.ok(Math.hypot(walked[0] - start[0], walked[2] - start[2]) > .3);
  canvas.onkeyup(press);
  run(5);
  assert.equal(pendingFrame, undefined);

  canvas.onpointerdown({ pointerId: 1, button: 0, clientX: 40, clientY: 180 });
  canvas.onpointermove({ pointerId: 1, clientX: 80, clientY: 180 });
  let canReturn;
  const garage = { entering: () => false, choosing: () => false, leave() {}, openBench() {}, viewChanged() {}, liveryChanged() {},
    trackingChanged(lost) { canReturn = lost; } };
  viewer.attach(garage);
  // The other thumb looks around at the same time, which stops the automatic tracking.
  assert.equal(controls.trackCar['aria-pressed'], 'true');
  canvas.onpointerdown({ pointerId: 2, button: 0, clientX: 300, clientY: 80 });
  const facing = eyes.at(-1)[2];
  canvas.onpointermove({ pointerId: 2, clientX: 320, clientY: 80 });
  assert.equal(controls.trackCar['aria-pressed'], 'false');
  // Dragging to the right looks to the right: the screen's right is the side a growing yaw turns to.
  assert.ok(eyes.at(-1)[2] > facing);
  const beforeStick = place();
  run(20);
  assert.ok(Math.hypot(place()[0] - beforeStick[0], place()[2] - beforeStick[2]) > .3);
  canvas.onpointerup({ pointerId: 1 });
  canvas.onpointerup({ pointerId: 2 });
  run(5);
  assert.equal(pendingFrame, undefined);

  assert.equal(canReturn, true);
  const position = place();
  viewer.act('focusCar');
  assert.equal(canReturn, false);
  assert.equal(controls.trackCar['aria-pressed'], 'true');
  assert.equal(place()[0], position[0]);
  assert.equal(place()[2], position[2]);

  // The sofa is watched with the same eyes, so a drag turns the head the same way.
  controls.sofaSpot.onclick();
  const seated = eyes.at(-1)[2];
  canvas.onpointerdown({ pointerId: 3, button: 0, clientX: 300, clientY: 80 });
  canvas.onpointermove({ pointerId: 3, clientX: 320, clientY: 80 });
  assert.ok(eyes.at(-1)[2] > seated);
  canvas.onpointerup({ pointerId: 3 });

  // So is the driver's seat.
  controls.onboard.onclick();
  canvas.onpointerdown({ pointerId: 4, button: 0, clientX: 300, clientY: 80 });
  canvas.onpointermove({ pointerId: 4, clientX: 320, clientY: 80 });
  assert.ok(eyes.at(-1)[3] > 0);
  canvas.onpointerup({ pointerId: 4 });

  // And the view that circles the car.
  controls.orbitButton.onclick();
  const circling = eyes.at(-1)[2];
  canvas.onpointerdown({ pointerId: 5, button: 0, clientX: 300, clientY: 80 });
  canvas.onpointermove({ pointerId: 5, clientX: 320, clientY: 80 });
  assert.ok(eyes.at(-1)[2] > circling);
  canvas.onpointerup({ pointerId: 5 });

  // Shown on its side on an upright phone, the picture's right is the screen's bottom.
  viewer.fit({ full: true, turned: true });
  const sideways = eyes.at(-1)[2];
  canvas.onpointerdown({ pointerId: 6, button: 0, clientX: 80, clientY: 180 });
  canvas.onpointermove({ pointerId: 6, clientX: 80, clientY: 200 });
  // Filling the screen in the garage, a drag is drawn with the next frame and not once for each move of the finger.
  run(1);
  assert.ok(eyes.at(-1)[2] > sideways);
  canvas.onpointerup({ pointerId: 6 });
  // The walking thumb sits at the picture's lower left, which is then the screen's upper left.
  controls.watchButton.onclick();
  controls.walkSpot.onclick();
  const stood = place();
  canvas.onpointerdown({ pointerId: 7, button: 0, clientX: 20, clientY: 30 });
  canvas.onpointermove({ pointerId: 7, clientX: 60, clientY: 30 });
  run(20);
  assert.ok(Math.hypot(place()[0] - stood[0], place()[2] - stood[2]) > .3);
  canvas.onpointerup({ pointerId: 7 });
  viewer.fit({ full: false, turned: false });

  // From the sofa the drive is seen from where it stands, at whatever moment is shown.
  controls.sofaSpot.onclick();
  assert.equal(viewer.duration, 3);
  seekTo(1.2);
  assert.deepEqual([eyes.at(-1)[0], eyes.at(-1)[4]], ['placed', 1.2]);
  seekTo(1);
  // The editor uses the same camera for paused previews and exported frames.
  // It never changes the current seat or switches the original audio.
  // The bonnet camera is not one of them: it shows each body's bonnet from too near.
  viewer.drawShiftTo({ canvas }, viewer.shiftTime(0), {}, { cameras: ['onboard'], smoke: false });
  assert.notEqual(eyes.at(-1)[0], 'onboard');
  for (const camera of ['cockpit', 'eyes', 'road', 'rear']) {
    for (let i = 0; i < 3; i++) {
      const cameras = ['orbit', 'orbit', 'orbit'];
      cameras[i] = camera;
      assert.ok(viewer.drawShiftTo({ canvas }, viewer.shiftTime(i), {}, { cameras, smoke: false }));
      assert.equal(eyes.at(-1)[0], camera);
      assert.equal(eyes.at(-1)[3], 0);
    }
  }
  // The sofa is a camera too, set down in the room, and so are any number of cameras with or without the footage.
  viewer.drawShiftTo({ canvas }, viewer.shiftTime(1, 2, true), {}, { cameras: ['orbit', 'sofa'], smoke: false });
  assert.equal(eyes.at(-1)[0], 'placed');
  viewer.drawShiftTo({ canvas }, viewer.shiftTime(0, 2, true), {}, { cameras: ['orbit', 'sofa'], smoke: false });
  assert.equal(eyes.at(-1)[0], 'shift');
  assert.ok(viewer.drawShiftTo({ canvas }, viewer.shiftTime(0, 1, false), null, { cameras: ['sofa'], smoke: false, footage: false }));
  assert.equal(eyes.at(-1)[0], 'placed');
  // A movie from the drone is the picture alone, without what its pilot sees over it.
  for (const footage of [false, true]) {
    const texts = [];
    assert.ok(viewer.drawShiftTo(blankSurface({ canvas, fillText: text => texts.push(text) }), viewer.shiftTime(0, 1, footage), {},
      { cameras: ['tour'], smoke: false, footage }));
    assert.deepEqual(texts, []);
  }
  // Laid over the footage to compare, the car is seen from the footage's own camera whatever cameras were chosen,
  // in a color of its own that is kept out of every other picture.
  const usual = eyes.at(-1)[5];
  viewer.drawShiftTo(blankSurface({ canvas }), viewer.shiftTime(1), {}, { cameras: ['cockpit', 'cockpit', 'cockpit'], compare: true });
  assert.equal(eyes.at(-1)[0], 'shift');
  assert.equal(eyes.at(-1)[5], 'rgb(255, 69, 229)');
  assert.notEqual(usual, eyes.at(-1)[5]);
  // The picture of the filmed car is left off it too: wearing that, it could not be told from the car in the footage.
  assert.equal(eyes.at(-1)[6], true);
  viewer.drawShiftTo(blankSurface({ canvas }), viewer.shiftTime(1), {}, { cameras: ['cockpit', 'cockpit', 'cockpit'] });
  assert.equal(eyes.at(-1)[6], false);
  // A movie cuts from camera to camera unless it is asked to `glide`: without that word every picture is drawn as it
  // was. With it the lens flies from one camera to the next around each cut, and each camera still has a while alone.
  const flown = ['orbit', 'cockpit', 'sofa'], film = more => Array.from({ length: 90 }, (_, index) => {
    const before = eyes.length;
    viewer.drawShiftTo(blankSurface({ canvas }), index / 30, null, { cameras: flown, smoke: false, footage: false, ...more });
    return eyes.slice(before);
  });
  const cut = film(), glided = film({ glide: true });
  assert.ok(cut.every(drawn => drawn.length === 1 && drawn[0][7] === undefined));
  assert.deepEqual(new Set(cut.map(([drawn]) => drawn[0])), new Set(['shift', 'cockpit', 'placed']));
  const between = glided.map(drawn => Boolean(drawn[0][7]));
  assert.ok(between.includes(true) && between.includes(false));
  for (const [index, drawn] of glided.entries()) {
    if (!between[index]) assert.deepEqual(drawn, cut[index]);
    // On the way the car is drawn as one of the two cameras shows it, or as both while one gives way to the other.
    else assert.ok(drawn.length <= 2 && drawn.every(each => ['placed', 'cockpit'].includes(each[0]) && each[7] === drawn[0][7]));
  }
  for (const index of [0, 1, 2]) assert.equal(between[Math.round(viewer.shiftTime(index, 3, false) * 30)], false);
  // The lens never jumps: from one picture to the next it moves a little, where a cut moves it across the room at once.
  const lens = glided.map((drawn, index) => drawn[0][7]?.eye ?? null);
  for (let index = 1; index < 90; index++) {
    if (lens[index] && lens[index - 1]) assert.ok(Math.hypot(...lens[index].map((value, i) => value - lens[index - 1][i])) < 2);
  }
  // What a video was made of leaves the garage's own picture as it was.
  seekTo(1.1);
  assert.equal(eyes.at(-1)[0], 'placed');
  assert.equal(eyes.at(-1)[5], usual);
  controls.onboard.onclick();
  assert.notEqual(eyes.at(-1)[0], 'placed');
  // A broadcast is seen from beside the course, and cuts to a camera on the car now and then.
  controls.watchButton.onclick();
  controls.broadcastSpot.onclick();
  const rides = Array.from({ length: 90 }, (_, index) => {
    seekTo(index / 30);
    assert.equal(eyes.at(-1)[4], index / 30);
    return eyes.at(-1)[0] !== 'placed';
  });
  assert.ok(rides.includes(false));
  seekTo(1);
  controls.watchButton.onclick();
  controls.walkSpot.onclick();
  const carAt = replayPoseAt(createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3), 1);
  const fromCar = () => Math.hypot(place()[0] - carAt.x, place()[2] - carAt.z);
  const away = fromCar();
  viewer.act('ride');
  // The seats come round in turn, without the camera on the bonnet. The driver's own eyes come right after the driver's seat.
  for (const expected of ['cockpit', 'eyes', 'road', 'wheel', 'rear', 'cockpit']) {
    assert.equal(eyes.at(-1)[0], expected);
    viewer.act('next');
  }
  // Getting out puts the walker down beside the car, wherever they stood before getting in.
  viewer.act('back');
  assert.equal(eyes.at(-1)[0], 'placed');
  assert.ok(away > 3 && fromCar() < 1.5, `stood ${fromCar()} from the car, after ${away}`);
  controls.watchButton.onclick();
  viewer.setCourse(null);
  // With no drive there is nothing to draw.
  const drawnBefore = eyes.length;
  seekTo(2);
  assert.equal(eyes.length, drawnBefore);
  viewer.setCourse(() => createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3));
  controls.panel.ontoggle();
  controls.drone.onclick();
  assert.equal(controls.spots.hidden, true);
  assert.equal(controls.trackCar.hidden, true);
});

test('the pilot of the drone reads the numbers over the picture until they are put away', () => {
  const painted = [];
  const viewerFactory = runInNewContext(source + `
    createReplayFloor = createReplayCar = () => null;
    drawDriveReplay = () => {};
    paintReplayDroneView = (_ctx, _course, time) => painted.push(time);
    createDriveReplayViewer`, { painted, performance: { now: () => 0 }, setUiText() {}, bindUiText() {}, formatTimelineTime: String,
    matchMedia: () => ({ matches: true }), requestAnimationFrame: () => 1, cancelAnimationFrame() {} });
  const control = () => ({ dataset: {}, classList: { toggle() {} }, setAttribute() {}, removeAttribute() {}, getBoundingClientRect: () => ({ left: 0, top: 0, right: 400, width: 400, height: 225 }) });
  const panel = control(), drone = control();
  const viewer = viewerFactory(replayViewerParts(control, { panel, drone,
    canvas: { ...control(), width: 800, height: 450, getContext: () => blankSurface() },
    video: { currentTime: 1, duration: 3, paused: true, ended: false, pause() {} }, driveStart: () => 0 }));
  viewer.setCourse(() => createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3));
  panel.open = true;
  panel.ontoggle();
  assert.equal(painted.length, 0);
  drone.onclick();
  assert.ok(painted.length > 0);
  painted.length = 0;
  viewer.setDroneReadings(false);
  viewer.setLights(true);
  assert.equal(painted.length, 0);
  viewer.setDroneReadings(true);
  assert.equal(painted.length, 1);
});

test('the replay draws each shown picture of the video once and stays with it when the video falls behind its clock', () => {
  let pendingFrame, pendingPicture, now = 0;
  const drawn = [];
  const viewerFactory = runInNewContext(source + `
    createReplayFloor = createReplayCar = () => null;
    drawDriveReplay = (_ctx, _course, time) => drawn.push(time);
    createDriveReplayViewer`, { drawn, performance: { now: () => now }, bindUiText() {}, formatTimelineTime: String,
    requestAnimationFrame(callback) { pendingFrame = callback; return 1; }, cancelAnimationFrame() { pendingFrame = undefined; },
    setUiText(element, key) { element.textContent = key; } });
  const control = () => ({ dataset: {}, classList: { toggle() {} }, setAttribute() {}, removeAttribute() {}, getBoundingClientRect: () => ({ left: 0, top: 0, right: 400, width: 400, height: 225 }) });
  const controls = new Proxy({}, { get: (made, name) => made[name] ??= control() });
  const video = { currentTime: 0, duration: 3, paused: true, ended: false,
    requestVideoFrameCallback(callback) { pendingPicture = callback; return 1; }, cancelVideoFrameCallback() { pendingPicture = undefined; } };
  const viewer = viewerFactory(replayViewerParts(name => controls[name], { video, driveStart: () => 0,
    canvas: { ...control(), width: 1280, height: 720, getContext: () => blankSurface() } }));
  viewer.setCourse(() => createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3));
  controls.panel.open = true;
  controls.panel.ontoggle();
  const screen = picture => {
    now += 1000 / 60;
    video.currentTime += 1 / 60;
    if (picture !== undefined) {
      const callback = pendingPicture;
      pendingPicture = undefined;
      callback(now, { mediaTime: picture });
    }
    const callback = pendingFrame;
    pendingFrame = undefined;
    callback(now);
  };

  video.paused = false;
  viewer.sync();
  screen(0);
  drawn.length = 0;
  // The screen refreshes at 60 and the video is filmed at 30, but only 20 pictures a second arrive.
  const pictures = [];
  for (let i = 1; i <= 60; i++) {
    const picture = i % 3 ? undefined : i / 90;
    if (picture !== undefined) pictures.push(picture);
    screen(picture);
  }
  assert.deepEqual(drawn, pictures);
  assert.ok(video.currentTime - drawn.at(-1) > .3);

  // Out of sight, some browsers report no pictures: go on with the clock at a calmer pace than the screen.
  for (let i = 0; i < 20; i++) screen();
  drawn.length = 0;
  for (let i = 0; i < 60; i++) screen();
  assert.ok(drawn.length >= 25 && drawn.length <= 31, `${drawn.length} drawings`);
  assert.ok(video.currentTime - drawn.at(-1) < 1 / 25);

  video.paused = true;
  video.currentTime = 2.7;
  viewer.sync();
  assert.equal(drawn.at(-1), 2.7);
  assert.equal(pendingFrame, undefined);
  assert.equal(pendingPicture, undefined);
});

test('cockpit and CSV use 1:28 scale speed in km/h', () => {
  const kmh = runInNewContext(source + '\nreplayScaleKmh');
  assert.equal(kmh(0), 0);
  assert.equal(Math.round(kmh(3)), 47);
  assert.equal(Math.round(kmh(3, 150)), 45);
});

test('a masked cutout supplies the roof and side strip when video fitting fails', () => {
  const data = new Uint8ClampedArray(256*128*4);
  let rotation, drawn;
  const ctx = { translate(){}, scale(){}, rotate(angle){rotation=angle;},
    drawImage(canvas){drawn=canvas;}, getImageData:()=>({data}) };
  const cutout = runInNewContext(source+'\nreplayCutoutLivery', {
    atob, document:{createElement:()=>({getContext:()=>ctx})},
  });
  const sprite = {canvas:{width:40,height:20},w:80,h:40};
  const input = {sprite, introSprite:{...sprite,canvas:{width:80,height:40}}, heading:.7,shape:{length:80,breadth:40}};
  assert.equal(cutout(input),null);
  for(let i=0;i<256*128;i++) data.set(i%256<128?[0,0,245,235]:[220,0,0,235],4*i);
  data.set([0,255,0,0],0);
  const result=cutout(input);
  assert.equal(drawn,input.introSprite.canvas);
  assert.equal(rotation,-.7);
  // Blue at the back, red in front, on the roof as it was cut out.
  assert.equal(result.width/result.height,256/160);
  for(const row of [.1,.4,.7]){
    const at=part=>{const i=(Math.floor(row*result.height)*result.width+Math.floor(part*result.width))*4;return [...result.pixels.slice(i,i+3)];};
    assert.ok(at(.2)[2]>200&&at(.2)[0]<40,`${at(.2)}`);
    assert.ok(at(.8)[0]>180&&at(.8)[2]<40,`${at(.8)}`);
  }
});

const pit = runInNewContext(source + '\n({ replayFloorCover, replayPitDepth, replayDialAt })', { atob });

test('the pit mat keeps to the side of the course, and gives way only as far as the filmed floor reaches', () => {
  // A picture of four by two tiles over a floor from 10 to 18 across and 0 to 4 deep, seen in its left half only.
  const pixels = new Uint8Array(4 * 2 * 4);
  for (const tile of [0, 1, 4, 5]) pixels[tile * 4 + 3] = 255;
  // A faint rim does not count: nothing can be made out there.
  pixels[2 * 4 + 3] = 20;
  const covered = pit.replayFloorCover({ pixels, w: 4, h: 2, corners: [[10, 0], [18, 0], [10, 4], [18, 4]] });
  assert.deepEqual([[11, 1], [13.9, 3.9], [14.1, 1], [17, 3], [9.9, 1], [11, -.1], [11, 4.1]].map(([x, z]) => covered(x, z)),
    [true, true, false, false, false, false, false]);

  // The mat's place is asked for by its depth from the wall. Here it covers one spot, .6 nearer the course than its middle.
  const samplesAt = depth => [[0, depth + .6]];
  const laid = reach => pit.replayPitDepth((_x, z) => z > reach, samplesAt);
  // Where the filmed floor stays away, the mat lies where it was laid out, and so it does without a filmed floor at all.
  assert.equal(laid(7), 6.2);
  assert.equal(pit.replayPitDepth(null, samplesAt), 6.2);
  // Where the floor reaches under it, it moves back just far enough.
  const moved = laid(6.5);
  assert.ok(moved < 6.2 && moved + .6 <= 6.5 && moved + .6 > 6.5 - .051, `laid at ${moved}`);
  // It never goes under the sofa, however far the floor reaches, also where there would be a clear place under it.
  assert.equal(laid(-Infinity), 5.1);
  assert.equal(laid(5.3), 5.1);
});

test('the gauges of the chasing car read its own run, not the run of the car ahead', () => {
  const course = createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3);
  const scale = 1, ahead = time => pit.replayDialAt(course, time, scale);
  const chasing = time => pit.replayDialAt(course, time, scale, at => replayChaserAt(course, at, scale));
  // Deep in the drive it slides through the same bend at much the same pace.
  assert.ok(Math.abs(chasing(2).slip - ahead(2).slip) < 15 && ahead(2).slip > 20, `${chasing(2).slip} behind ${ahead(2).slip}`);
  assert.ok(Math.abs(chasing(2).kmh / ahead(2).kmh - 1) < .35, `${chasing(2).kmh} behind ${ahead(2).kmh}`);
  // At the start it comes up straight behind the line, at the pace of the car it follows, while that one already slides.
  const early = .12;
  assert.ok(chasing(early).slip < 2 && ahead(early).slip > 10, `${chasing(early).slip} behind ${ahead(early).slip}`);
  assert.ok(chasing(early).kmh > 0 && Math.abs(chasing(early).kmh / ahead(early).kmh - 1) < .35, `${chasing(early).kmh} behind ${ahead(early).kmh}`);

  // The driver's seat of each car shows its own angle.
  const shown = view => {
    const texts = [];
    drawDriveReplay(blankSurface({ canvas: { width: 800, height: 450 }, fillText: text => texts.push(String(text)),
      createLinearGradient: () => ({ addColorStop() {} }) }), course, early, view,
      { floor: null, carScale: scale, car: { paint: () => true }, chased: true });
    return texts.filter(text => text.endsWith('°'));
  };
  assert.deepEqual(shown('tandemCockpit'), [`${Math.round(chasing(early).slip)}°`]);
  assert.deepEqual(shown('cockpit'), [`${Math.round(ahead(early).slip)}°`]);
  assert.notDeepEqual(shown('tandemCockpit'), shown('cockpit'));
});

// A viewer shown in the garage, with a clock of the test's own: frames are drawn when asked for, and time passes with them.
function garageViewer({ monitorAt = [7.5, 1.5], facing = [-.7, -.7], seconds = 3 } = {}) {
  let pendingFrame, clock = 1000;
  const drawn = [], fed = [], onLaptop = [], framed = [], opened = [], texts = [], laid = [], planned = [];
  const course = createReplayCourse(sampleDrive(circle, seconds * 30), null, car, 250, 220, seconds), around = replayRoomAround(course);
  const [standX, standZ] = around.stand;
  // The corners of a screen from the upper left on, as it is read.
  const glassAt = ([x, z], y, half, tall) => [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) =>
    [standX + x - facing[1] * a * half, y + b * tall, standZ + z + facing[0] * a * half]);
  const room = { ...around,
    bench: { x: standX - 6, z: standZ, at: [standX - 6, .6, standZ], surface: .05, radiusX: 1.1, radiusZ: .7 },
    monitor: { x: standX + 6, z: standZ, at: [standX + monitorAt[0], 1.4, standZ + monitorAt[1]], facing, glass: glassAt(monitorAt, 1.4, .8, .45) },
    laptop: { x: standX + 5, z: standZ, at: [standX + monitorAt[0], .3, standZ + monitorAt[1]], glass: glassAt(monitorAt, .3, .3, .2) },
    drone: { x: standX + 3, z: standZ - 3, at: [standX + 3, 1, standZ - 3] } };
  const context = blankSurface({ fillText: text => texts.push(text), drawImage: picture => laid.push(picture) });
  const viewerFactory = runInNewContext(source + `
    createReplayFloor = () => ({ dispose() {}, covers: () => false });
    createReplayGarage = () => ({ room, showOnScreen: (picture, name = 'screen') => (name === 'screen' ? fed : onLaptop).push(picture), dispose() {} });
    createReplayCar = () => null;
    { const plan = planReplayCinema; planReplayCinema = (...given) => { planned.push(given[3].puffs); return plan(...given); }; }
    paintReplayScreenFrame = () => framed.push(drawn.length);
    drawDriveReplay = (target, _course, time, view, options) => drawn.push({ onPicture: target === context, time, view,
      eye: options.orbit?.eye?.slice(), meter: options.meter, flown: options.flown });
    createDriveReplayViewer`, { room, fed, onLaptop, framed, drawn, planned, context, performance: { now: () => clock }, matchMedia: () => ({ matches: false }),
    document: { createElement: () => ({ getContext: () => blankSurface() }) }, bindUiText() {}, formatTimelineTime: String,
    requestAnimationFrame(callback) { pendingFrame = callback; return 1; }, cancelAnimationFrame() { pendingFrame = undefined; },
    setUiText(element, key) { element.textContent = key; } });
  const control = () => ({ dataset: {}, classList: { toggle() {} }, setPointerCapture() {}, removeAttribute() {},
    setAttribute(name, value) { this[name] = value; }, getBoundingClientRect: () => ({ left: 0, top: 0, right: 400, width: 400, height: 225 }) });
  const controls = new Proxy({}, { get: (made, name) => made[name] ??= control() });
  const canvas = { ...control(), width: 800, height: 450, getContext: () => context };
  const video = { currentTime: 1, duration: seconds, paused: true, ended: false, pause() {} };
  const viewer = viewerFactory(replayViewerParts(name => controls[name], { canvas, video, driveStart: () => 0, rallySmoke: controls.rallySmoke }));
  viewer.attach({ entering: () => false, choosing: () => false, leave() {}, viewChanged() {}, liveryChanged() {}, trackingChanged() {},
    openBench: () => opened.push(drawn.length) });
  viewer.setCourse(() => course);
  controls.panel.open = true;
  controls.panel.ontoggle();
  // Runs the frames that are waiting, a `step` of milliseconds apart, and tells how many there were.
  const run = (count, step = 50, each = () => {}) => {
    let ran = 0;
    for (; ran < count && pendingFrame; ran++) {
      const next = pendingFrame;
      pendingFrame = undefined;
      each();
      next(clock += step);
    }
    return ran;
  };
  const shown = () => drawn.findLast(({ onPicture }) => onPicture);
  return { viewer, course, room, video, canvas, controls, drawn, fed, onLaptop, framed, opened, texts, laid, planned, run, shown, waiting: () => Boolean(pendingFrame) };
}

test('in the garage the eye moves over to another place, and the picture comes to rest once it is there', () => {
  const { viewer, room, run, shown, waiting } = garageViewer();
  viewer.act('walk');
  run(40);
  assert.equal(waiting(), false);
  const afoot = shown().eye;
  viewer.act('sofa');
  // The first picture is still seen from where the person stood.
  assert.deepEqual(shown().eye, afoot);
  const way = [];
  while (run(1)) way.push(shown());
  // The eye takes about .7 seconds, a frame at a time, each closer to the seat than the last.
  assert.ok(way.length >= 13 && way.length <= 16, `${way.length} frames on the way`);
  const left = way.map(({ eye }) => Math.hypot(...eye.map((value, i) => value - room.seat[i])));
  assert.ok(left.every((distance, i) => i === 0 || distance <= left[i - 1] + 1e-9));
  assert.ok(way.every(({ view }) => view === 'placed'));
  assert.deepEqual(shown().eye, room.seat);
  // Half way there it has gone half the way.
  const half = way[6].eye, whole = Math.hypot(...afoot.map((value, i) => value - room.seat[i]));
  assert.ok(Math.abs(Math.hypot(...half.map((value, i) => value - afoot[i])) / whole - .5) < .12);
});

test('the monitor in the garage shows the broadcast a few times a second, and frames it for someone who goes up to it', () => {
  // Beside whoever walks toward the mat, the monitor is out of sight, and nothing is drawn for it.
  const aside = garageViewer();
  aside.viewer.act('walk');
  aside.run(40);
  const unseen = aside.fed.length;
  aside.run(50, 20, () => { aside.video.currentTime += .002; });
  assert.equal(aside.fed.length, unseen);
  // Nor from behind it, though it stands in the middle of the picture.
  const behind = garageViewer({ monitorAt: [0, -4], facing: [0, -1] });
  behind.viewer.act('walk');
  behind.run(40);
  assert.equal(behind.fed.length + behind.onLaptop.length, 0);

  const { viewer, video, canvas, drawn, fed, onLaptop, framed, run, shown } = garageViewer({ monitorAt: [0, -4], facing: [0, 1] });
  viewer.act('walk');
  run(40);
  const before = fed.length, laptopBefore = onLaptop.length;
  // A second of walking, drawn every 20 milliseconds while the video moves on.
  canvas.onkeydown({ key: 'w', preventDefault() {} });
  run(50, 20, () => { video.currentTime += .002; });
  canvas.onkeyup({ key: 'w', preventDefault() {} });
  const live = fed.length - before;
  assert.ok(live >= 9 && live <= 15, `${live} pictures on the monitor in a second`);
  // The laptop beside it shows the line of the drive, a little less often.
  const lines = onLaptop.length - laptopBefore;
  assert.ok(lines >= 6 && lines <= 13, `${lines} pictures on the laptop in a second`);
  // Its picture is a small one of its own, with the dial, and without the drone left out.
  const feed = drawn.findLast(({ onPicture }) => !onPicture);
  assert.deepEqual([feed.meter, feed.flown], [true, false]);
  // The same moment is not drawn twice: walking on while the video stands still adds nothing.
  const still = fed.length;
  canvas.onkeydown({ key: 'w', preventDefault() {} });
  assert.equal(run(40, 20), 40);
  canvas.onkeyup({ key: 'w', preventDefault() {} });
  run(5);
  // One picture at most, of the moment the video stopped at.
  assert.ok(fed.length - still <= 1, `${fed.length - still} pictures of one moment`);

  // Going up to the monitor, its screen takes the whole picture. The frame of a screen comes once the eye is there.
  const frames = framed.length, watching = fed.length;
  viewer.act('monitor');
  assert.equal(framed.length, frames);
  run(10, 50, () => { video.currentTime += .002; });
  assert.equal(framed.length, frames);
  assert.ok(run(40, 50, () => { video.currentTime += .002; }) > 5);
  assert.ok(framed.length > frames);
  // Then the dial keeps clear of the frame. The screen in the room is not drawn on the way there or in front of it.
  assert.equal(shown().meter, Math.min(canvas.width, canvas.height) * .06);
  assert.equal(fed.length, watching);
});

test('while the drive plays, the screens in the garage are painted between two pictures and never on top of one', () => {
  const { viewer, video, drawn, fed, run } = garageViewer({ monitorAt: [0, -4], facing: [0, 1] });
  viewer.act('walk');
  run(40);
  video.paused = false;
  video.currentTime = .5;
  viewer.act('walk');
  drawn.length = fed.length = 0;
  let frame = 0, crowded = 0;
  // Sixty frames a second, and a picture of the video every other one.
  for (; frame < 60; frame++) {
    const before = drawn.length;
    assert.equal(run(1, 1000 / 60, () => { if (frame % 2) video.currentTime += 1 / 30; }), 1);
    // The first pictures after the change of view may follow each other at once.
    if (frame > 3 && drawn.length - before > 1) crowded++;
  }
  assert.ok(fed.length >= 3, `${fed.length} pictures on the monitor in a second`);
  assert.equal(crowded, 0);
});

test('a screen in the room is seen from the front only, and as large as it is in the picture', () => {
  const seen = runInNewContext(`${source}\nreplayGlassSeen`, { Math });
  const camera = (x, y, z) => [x, y, z], glass = [[-1, 1, 4], [1, 1, 4], [1, -1, 4], [-1, -1, 4]];
  // Two wide at a distance of four through a lens of 200: a hundred of the picture's four hundred.
  assert.ok(Math.abs(seen(glass, camera, 200, 400, 400) - 1 / 16) < 1e-9);
  assert.equal(seen(glass.toReversed(), camera, 200, 400, 400), 0);
  const moved = (by, back = 0) => glass.map(([x, y, z]) => [x + by, y, z + back]);
  assert.equal(seen(moved(9), camera, 200, 400, 400), 0);
  assert.equal(seen(moved(0, -9), camera, 200, 400, 400), 0);
  // Half of it past the edge.
  assert.ok(Math.abs(seen(moved(4), camera, 200, 400, 400) - 1 / 32) < 1e-9);
});

test('the chasing car has its own round of seats, and its rider gets out beside it', () => {
  const { viewer, course, canvas, texts, run, shown } = garageViewer();
  viewer.act('walk');
  run(40);
  viewer.act('tandem');
  for (const seat of ['tandemCockpit', 'tandemEyes', 'tandemRoad', 'tandemWheel', 'tandemRear', 'tandemCockpit']) {
    run(40);
    assert.equal(shown().view, seat);
    viewer.act('next');
  }
  texts.length = 0;
  run(40);
  // The way out is the one button over the picture, at the bottom in the middle.
  assert.ok(texts.includes('replayGetOut'));
  canvas.onpointerdown({ pointerId: 1, button: 0, clientX: 20, clientY: 20, preventDefault() {} });
  canvas.onpointerup({ pointerId: 1 });
  assert.notEqual(shown().view, 'placed');
  canvas.onpointerdown({ pointerId: 2, button: 0, clientX: 200, clientY: 225 - 34, preventDefault() {} });
  run(40);
  assert.equal(shown().view, 'placed');
  const chaser = replayChaserAt(course, 1, course.carScale ?? 1);
  const from = ({ x, z }) => Math.hypot(shown().eye[0] - x, shown().eye[2] - z);
  // The eye has come all the way out of the car, also with the video paused, and stands clear of it.
  assert.ok(from(chaser) > .9 && from(chaser) < 1.6 && from(chaser) < from(replayPoseAt(course, 1)),
    `stood ${from(chaser)} from the car that chased, and ${from(replayPoseAt(course, 1))} from the one ahead`);
});

test('a visit that is sent to the sofa it starts on stays seated there', () => {
  const { viewer, run, shown } = garageViewer();
  run(40);
  const seated = shown().eye;
  viewer.act('sofa');
  // No step is taken on the way: the very next picture is the one from the sofa.
  assert.deepEqual(shown().eye, seated);
  run(40);
  assert.deepEqual(shown().eye, seated);
  // From anywhere else the sofa is gone to.
  viewer.act('walk');
  run(40);
  assert.notDeepEqual(shown().eye, seated);
  viewer.act('sofa');
  run(40);
  assert.deepEqual(shown().eye, seated);
});

test('whoever is sent from a place to the pit mat is put back there once it is done with', () => {
  const { viewer, opened, run, shown } = garageViewer();
  run(40);
  const seated = shown().eye;
  viewer.act('bench');
  run(600);
  assert.equal(opened.length, 1);
  assert.notDeepEqual(shown().eye, seated);
  viewer.act('return');
  run(40);
  assert.deepEqual(shown().eye, seated);
  // There is a place to go back to only once.
  viewer.act('walk');
  run(40);
  const afoot = shown().eye;
  viewer.act('return');
  run(40);
  assert.deepEqual(shown().eye, afoot);
  // Whoever walked up to the mat stays where they stand.
  viewer.act('bench');
  run(600);
  assert.equal(opened.length, 2);
  const atMat = shown().eye;
  viewer.act('return');
  run(40);
  assert.deepEqual(shown().eye, atMat);
  // Out of a seat the way back is into the same seat.
  viewer.act('ride');
  viewer.act('next');
  run(40);
  const riding = shown().view;
  viewer.act('bench');
  run(600);
  assert.equal(opened.length, 3);
  assert.notEqual(shown().view, riding);
  viewer.act('return');
  run(40);
  assert.equal(shown().view, riding);
});

test('the pit mat is walked up to, and opens once the person is there', () => {
  const { viewer, room, opened, run, shown } = garageViewer();
  viewer.act('sofa');
  run(40);
  viewer.act('bench');
  assert.deepEqual(opened, []);
  const from = Math.hypot(shown().eye[0] - room.bench.x, shown().eye[2] - room.bench.z);
  run(8);
  assert.deepEqual(opened, []);
  run(600);
  assert.equal(opened.length, 1);
  const reached = Math.hypot(shown().eye[0] - room.bench.x, shown().eye[2] - room.bench.z);
  assert.ok(from > 3 && reached < 1.2, `${reached} from the mat, after ${from}`);
});

// A car of one size, driven over a floor that a camera sees at a known tilt, as its pixels come out spread in the
// picture. `rough` scatters the sizes as a small car far away is read.
function carEndsOnTiltedFloor(degrees, direction, { count = 240, rough = 0 } = {}) {
  const { groundGuideForTilt, createGroundProjection } = tilts;
  const width = 1280, height = 720, guide = groundGuideForTilt(width, height, degrees, direction);
  const floor = degrees ? createGroundProjection(guide.corners, guide.ratio) : null;
  const at = (x, y) => floor ? floor.toImage(x, y) : { x, y };
  const middle = floor ? floor.toGround(width / 2, height / 2) : { x: width / 2, y: height / 2 };
  const unit = floor ? Math.hypot(floor.toGround(width / 2 + 40, height / 2).x - middle.x, floor.toGround(width / 2 + 40, height / 2).y - middle.y) : 40;
  const ends = [];
  for (let index = 0; index < count; index++) {
    // Round a course that reaches over the picture, pointing every way.
    const around = index / count * Math.PI * 2, axis = around * 3 + .4;
    const x = middle.x + Math.cos(around) * unit * 5, y = middle.y + Math.sin(around) * unit * 2.5;
    const noisy = (1 + rough * Math.sin(index * 12.9898)) ** 2;
    // A body twice as long as wide, as its spread lies on the floor.
    const long = unit ** 2 / 12 * noisy, wide = long / 4, cos = Math.cos(axis), sin = Math.sin(axis);
    const a = long * cos * cos + wide * sin * sin, b = long * sin * sin + wide * cos * cos, c = (long - wide) * cos * sin;
    // How the floor there lies in the picture.
    const here = at(x, y), right = at(x + 1, y), down = at(x, y + 1);
    if (!here || !right || !down) continue;
    const j11 = right.x - here.x, j21 = right.y - here.y, j12 = down.x - here.x, j22 = down.y - here.y;
    ends.push({ x: here.x, y: here.y,
      vx: j11 * (j11 * a + j12 * c) + j12 * (j11 * c + j12 * b),
      vy: j21 * (j21 * a + j22 * c) + j22 * (j21 * c + j22 * b),
      vxy: j21 * (j11 * a + j12 * c) + j22 * (j11 * c + j12 * b) });
  }
  return { ends, width, height };
}
const tilts = runInNewContext(source + '\n({ groundGuideForTilt, createGroundProjection, carSpreadsInPicture, carSizeSpread, estimateTiltFromCar, carTiltDiffers })');

test('the tilt of the floor is found from a car that stays one size wherever it drives', () => {
  const { estimateTiltFromCar, carTiltDiffers, carSizeSpread } = tilts;
  for (const [degrees, direction] of [[26, 0], [48, 0], [34, 40], [30, -120]]) {
    const { ends, width, height } = carEndsOnTiltedFloor(degrees, direction);
    const found = estimateTiltFromCar(ends, width, height);
    assert.ok(Math.abs(found.degrees - degrees) <= 2, `${degrees}@${direction}: found ${found.degrees}@${found.direction}`);
    assert.ok(Math.abs(found.direction - direction) <= 6, `${degrees}@${direction}: found ${found.degrees}@${found.direction}`);
    assert.ok(found.spread < .02);
    assert.equal(found.steady, true);
    // Seen flat, the same car is far from one size, which is what the search goes by.
    assert.ok(carSizeSpread(ends, width, height, 0) > found.spread * 3 + .02);
    // It is worth taking over no tilt at all, and not over itself or a tilt a degree or two off.
    assert.equal(carTiltDiffers(found, ends, width, height, 0), true);
    assert.equal(carTiltDiffers(found, ends, width, height, found.degrees, found.direction), false);
    assert.equal(carTiltDiffers(found, ends, width, height, found.degrees + 2, found.direction), false);
  }
});

test('a floor seen from straight above is left without a tilt', () => {
  const { estimateTiltFromCar, carTiltDiffers } = tilts;
  const { ends, width, height } = carEndsOnTiltedFloor(0, 0);
  const found = estimateTiltFromCar(ends, width, height);
  assert.ok(found.degrees <= 3, `found ${found.degrees}`);
  assert.equal(carTiltDiffers(found, ends, width, height, 0), false);
});

test('a car read too roughly, or too little of it, says nothing about the tilt', () => {
  const { estimateTiltFromCar, carTiltDiffers, carSpreadsInPicture, carSizeSpread } = tilts;
  const rough = carEndsOnTiltedFloor(55, 0, { rough: .3 });
  const found = estimateTiltFromCar(rough.ends, rough.width, rough.height);
  assert.ok(found.spread > .2, `spread ${found.spread}`);
  // Its best tilt is far better than none, and still not taken: the lengths stay uneven there too.
  assert.ok(carSizeSpread(rough.ends, rough.width, rough.height, 0) > found.spread + .05);
  assert.ok(found.degrees >= 4);
  assert.equal(carTiltDiffers(found, rough.ends, rough.width, rough.height, 0), false);
  const few = carEndsOnTiltedFloor(40, 0, { count: 60 });
  assert.equal(estimateTiltFromCar(few.ends, few.width, few.height), null);
  assert.equal(carTiltDiffers(null, few.ends, few.width, few.height, 0), false);
  // Two halves of a drive that point to different tilts make no answer between them.
  const one = carEndsOnTiltedFloor(20, 0), other = carEndsOnTiltedFloor(50, 0);
  const mixed = estimateTiltFromCar([...one.ends, ...other.ends], one.width, one.height);
  assert.equal(mixed.steady, false);
  assert.equal(carTiltDiffers({ ...mixed, spread: .01 }, one.ends, one.width, one.height, 0), false);
  // Only a frame where the car was read, with pixels that spread over an area, counts.
  const seen = carSpreadsInPicture([null, { x: 10, y: 20, vx: 9, vy: 4, vxy: 1 }, { x: 0, y: 0, vx: 9, vy: 4, vxy: 6 }, { x: 0, y: 0 }]);
  assert.equal(JSON.stringify(seen), '[{"x":10,"y":20,"vx":9,"vy":4,"vxy":1}]');
});

test('the 3D car takes the size at which it is as long in the picture as the car in the footage', () => {
  const page = runInNewContext(source + '\n({ createReplayCourse, replayPoseAt, replaySourceCamera, groundFocalLength, groundGuideForTilt, createGroundProjection, readLiveryMesh, replayCarModel, replayCarTypes })', { atob });
  const width = 1280, height = 720, guide = page.groundGuideForTilt(width, height, 45);
  const floor = page.createGroundProjection(guide.corners, guide.ratio, guide.eye);
  const chosen = { box: { x: 590, y: 380, w: 100, h: 40 }, shape: { length: 100, breadth: 46 }, heading: 0 };
  const drive = outline => Array.from({ length: 60 }, (_, i) => {
    const x = 400 + i * 8, y = 400, on = floor.toGround(x, y);
    return { t: i / 30, x, y, trackingValid: true, replayHeading: 0, outline: outline?.(i / 30),
      angleObservation: { x: on.x, y: on.y, length: 100, aspectRatio: 2.2, axis: 0, travel: 0 } };
  });
  // The drive as it comes out with no outline read, then the outline a car of 1.2 times the size would leave on it.
  const plain = page.createReplayCourse(drive(), floor, chosen, width, height, 2);
  const camera = page.replaySourceCamera(plain, width, height), focal = page.groundFocalLength(width, height);
  const breadth = Math.max(.92, Math.min(1, plain.breadth / .43));
  const corners = page.readLiveryMesh(page.replayCarModel).flatMap(face => face.corners);
  const outlineOf = size => time => {
    const pose = page.replayPoseAt(plain, time), cos = Math.cos(pose.heading), sin = Math.sin(pose.heading);
    const across = corners.map(([along, up, side]) => {
      const [x, , z] = camera(pose.x + size * (along * cos - side * breadth * sin), size * up, pose.z + size * (along * sin + side * breadth * cos));
      return focal * x / z;
    });
    return { length: Math.max(...across) - Math.min(...across), axis: 0, aspectRatio: 2.2 };
  };
  assert.equal(page.createReplayCourse(drive(outlineOf(1.2)), floor, chosen, width, height, 2).carScale, 1.2);
  assert.equal(page.createReplayCourse(drive(outlineOf(.8)), floor, chosen, width, height, 2).carScale, .8);
  // A car too round in the picture to have a length says nothing, and the size falls back on the floor's.
  const round = time => ({ ...outlineOf(1.2)(time), aspectRatio: 1.1 });
  assert.equal(page.createReplayCourse(drive(round), floor, chosen, width, height, 2).carScale, plain.carScale);
  // The outline holds the shade around the car as well. The body, where it was told from the shade, is what counts.
  const shaded = page.createReplayCourse(drive(time => {
    const { length, axis } = outlineOf(.97)(time);
    return { length: length * 1.12, axis, aspectRatio: 2, body: { length, breadth: length / 2.2, axis } };
  }), floor, chosen, width, height, 2);
  assert.equal(shaded.carScale, .97);
  // A shape that is longer than the one the drive was fitted with is drawn that much smaller.
  const reach = model => { const along = page.readLiveryMesh(model).flatMap(face => face.corners.map(corner => corner[0])); return Math.max(...along) - Math.min(...along); };
  const longer = Object.values(page.replayCarTypes).reduce((a, b) => reach(b) > reach(a) ? b : a);
  assert.equal(shaded.carScaleOf(page.replayCarModel), .97);
  assert.ok(shaded.carScaleOf(longer) < .97);
});

test('a car that stood gathers speed from rest, though it was hardly read while it stood', () => {
  const evenReplayPace = runInNewContext(source + '\nevenReplayPace', {});
  // Read twice where it stands, then in every frame from when it goes, at a length a second at once as the readings have it.
  const drive = stood => [{ t: .2, x: stood, z: 0 }, { t: .8, x: stood, z: 0 },
    ...Array.from({ length: 40 }, (_, i) => ({ t: 1.4 + i / 30, x: i * i * .001 + i * .03, z: 0 }))];
  const paced = evenReplayPace(drive(0));
  const speeds = paced.slice(2).map((point, i, all) => i ? (point.x - all[i - 1].x) * 30 : 0).slice(1);
  assert.ok(speeds[0] < .8, `it starts at ${speeds[0].toFixed(2)} lengths a second`);
  assert.ok(speeds.slice(0, 8).every((speed, i) => !i || speed - speeds[i - 1] < .25), speeds.slice(0, 8).map(s => s.toFixed(2)).join());
  assert.ok(paced.every((point, i) => !i || point.x >= paced[i - 1].x), 'it never rolls back');
  // A car found again far from where it was last seen was moving all along.
  const passing = evenReplayPace(drive(-3)), step = (passing[3].x - passing[2].x) * 30;
  assert.ok(step > speeds[0] + .2, `it goes on at ${step.toFixed(2)}`);
  // Nor did one stand that came by at speed just before, though it is found where it was last seen.
  const [, stood, ...going] = drive(0), passed = evenReplayPace([{ t: .7, x: -.3, z: 0 }, stood, ...going]);
  assert.ok((passed[3].x - passed[2].x) * 30 > speeds[0] + .2);
});

test('the heading goes by the car without its shade only where that looks more like a car', () => {
  const page = runInNewContext(source + `
    ;let fits = {}; fitCarBox = (sprite, mask, floor, length, uncertain = false) => fits[mask]?.usable || uncertain ? fits[mask] ?? null : null;
    ({ createGroundOrientation, say(told) { fits = told; } })`, {});
  const flat = { toGround: (x, y) => ({ x, y }), toImage: (x, y) => ({ x, y }) };
  const fit = (degrees, score, usable = true) => {
    const heading = degrees * Math.PI / 180, x = Math.cos(heading) * 20, y = Math.sin(heading) * 20;
    return { x: 50, y: 50, heading, length: 40, breadth: 18, score, usable, corners: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) =>
      ({ x: 50 + a * x - b * y * .45, y: 50 + a * y + b * x * .45 })) };
  };
  const read = (told, body = 'bare') => {
    page.say(told);
    const orient = page.createGroundOrientation(flat, { box: { x: 30, y: 40, w: 40, h: 20 }, shape: { length: 40, breadth: 18 }, heading: 0,
      groundRectangle: { usable: true, box: true, length: 40, heading: 0 } });
    const { axis } = orient({}, 'whole', { x: 50, y: 50 }, 0, body).angleGeometry;
    return axis === undefined ? null : Math.round(axis * 180 / Math.PI);
  };
  // The one in use stays while the other fits only a little better.
  const orient = page.createGroundOrientation(flat, { box: { x: 30, y: 40, w: 40, h: 20 }, shape: { length: 40, breadth: 18 }, heading: 0,
    groundRectangle: { usable: true, box: true, length: 40, heading: 0 } });
  const chosen = [[.6, .64], [.6, .7], [.64, .6], [.7, .6], [.6, .64]].map(([whole, bare], i) => {
    page.say({ whole: fit(40, whole), bare: fit(5, bare) });
    return Math.round(orient({}, 'whole', { x: 50, y: 50 }, i / 30, 'bare').angleGeometry.axis * 180 / Math.PI);
  });
  assert.deepEqual(chosen, [40, 5, 5, 40, 40]);
  // A broad shade to one side, a car whose dark parts went with the shade, and one seen end on beside its shade.
  assert.equal(read({ whole: fit(40, .6), bare: fit(5, .8) }), 5);
  assert.equal(read({ whole: fit(40, .7), bare: fit(5, .5) }), 40);
  assert.equal(read({ whole: fit(40, .6), bare: fit(5, .8, false) }), null);
  assert.equal(read({ whole: fit(40, .6) }), 40);
  assert.equal(read({ whole: fit(40, .6), bare: fit(5, .8) }, 'whole'), 40);

  // Where no heading can be told the car still stands where its box does, not behind it where the middle of its picture
  // lies on the floor. A box that does not fit is not on the car, and says nothing of its place.
  const place = (score, body) => {
    page.say({ whole: { ...fit(40, score, false), x: 58, y: 71 } });
    const { x, y, axis } = page.createGroundOrientation(flat, { box: { x: 30, y: 40, w: 40, h: 20 }, shape: { length: 40, breadth: 18 }, heading: 0,
      groundRectangle: { usable: true, box: true, length: 40, heading: 0 } })({}, 'whole', { x: 50, y: 50 }, 0, body).angleGeometry;
    assert.equal(axis, undefined);
    return [x, y];
  };
  for (const body of ['bare', 'whole']) {
    assert.deepEqual(place(.6, body), [58, 71]);
    assert.deepEqual(place(.3, body), [50, 50]);
  }
});

test('the length of the car leaves out the shade around it, and goes on past the edge of its crop', () => {
  const measureCarBody = runInNewContext(source + '\nmeasureCarBody', {});
  const W = 200, H = 120, blank = () => ({ W, H, scale: .5, p: new Uint8ClampedArray(W * H * 4).fill(150), noise: new Uint8Array(W * H) });
  const paint = (picture, left, top, wide, tall, color) => {
    for (let y = top; y < top + tall; y++) for (let x = left; x < left + wide; x++) picture.p.set(color, (y * W + x) * 4);
    return picture;
  };
  // A blue car of 60 by 26 at 70, 47, with the floor at six tenths of its light for 6 pixels around it, and a thin line.
  const floor = blank(), frame = blank();
  paint(frame, 64, 41, 72, 38, [90, 90, 90]);
  paint(frame, 70, 47, 60, 26, [20, 60, 200]);
  paint(frame, 130, 58, 12, 1, [240, 240, 240]);
  const crop = (w, h) => {
    const left = 100 - w / 2, top = 60 - h / 2, p = new Uint8Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) p[y * w + x] = frame.p[((top + y) * W + left + x) * 4] === 150 ? 0 : 1;
    return [{ x: 200, y: 120, w: w * 2, h: h * 2 }, { w, h, p }];
  };
  // In the video's pixels, which are twice as many.
  const whole = measureCarBody(frame, ...crop(90, 60), floor);
  assert.ok(Math.abs(whole.length - 120) <= 4 && Math.abs(whole.breadth - 52) <= 4, JSON.stringify(whole));
  assert.ok(Math.abs(whole.axis) < 2);
  const cut = measureCarBody(frame, ...crop(50, 50), floor);
  assert.ok(Math.abs(cut.length - 120) <= 4, JSON.stringify(cut));
  // Without the empty floor there is nothing to tell shade by, and a car half out of the picture has no length.
  assert.equal(measureCarBody(frame, ...crop(90, 60), null), null);
  paint(frame, 0, 47, 70, 26, [20, 60, 200]);
  assert.equal(measureCarBody(frame, ...crop(90, 60), floor), null);
});

test('the way the car points is read without the shade that lies to one side of it', () => {
  const maskCarBody = runInNewContext(source + '\nmaskCarBody', {});
  const W = 200, H = 120, w = 90, h = 80, left = 55, top = 20;
  const blank = () => ({ W, H, scale: 1, p: new Uint8ClampedArray(W * H * 4).fill(150), noise: new Uint8Array(W * H) });
  const paint = (picture, x0, y0, wide, tall, color) => {
    for (let y = y0; y < y0 + tall; y++) for (let x = x0; x < x0 + wide; x++) picture.p.set(color, (y * W + x) * 4);
  };
  const cut = frame => {
    const mask = { w, h, p: new Uint8Array(w * h), count: 0, sumX: 0, sumY: 0, xx: 0, xy: 0, yy: 0, time: 1 };
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      if (frame.p[((top + y) * W + left + x) * 4] === 150) continue;
      mask.p[y * w + x] = 1;
      mask.count++; mask.sumX += x; mask.sumY += y; mask.xx += x * x; mask.xy += x * y; mask.yy += y * y;
    }
    return mask;
  };
  const axis = ({ count, sumX, sumY, xx, xy, yy }) =>
    .5 * Math.atan2(2 * (xy - sumX * sumY / count), xx - yy - (sumX ** 2 - sumY ** 2) / count) * 180 / Math.PI;
  const sprite = { x: left + w / 2, y: top + h / 2, w, h }, floor = blank(), frame = blank(), shade = [90, 90, 90];
  // A blue car of 24 by 44 pointing up the picture, with a grey patch on its roof, and its shade to the lower left.
  paint(frame, 64, 62, 60, 26, shade);
  paint(frame, 88, 38, 24, 44, [20, 60, 200]);
  paint(frame, 95, 55, 8, 8, shade);
  const whole = cut(frame), before = Array.from(whole.p), body = maskCarBody(frame, sprite, whole, floor);
  assert.ok(Math.abs(Math.abs(axis(whole)) - 90) > 20, `with its shade ${axis(whole)}`);
  assert.ok(Math.abs(Math.abs(axis(body)) - 90) < 3, `without it ${axis(body)}`);
  assert.ok(Math.abs(body.count - 24 * 44) <= 8, `the patch on the roof stays: ${body.count}`);
  assert.equal(body.p.reduce((a, b) => a + b), body.count);
  // The mask that the next frame goes by is left as it was.
  assert.deepEqual(Array.from(whole.p), before);
  // Without the empty floor, and for a car that is all of the color of shade, there is nothing to tell the two apart by.
  assert.equal(maskCarBody(frame, sprite, whole, null), whole);
  const grey = blank();
  paint(grey, 88, 38, 24, 44, shade);
  const plain = cut(grey);
  assert.equal(maskCarBody(grey, sprite, plain, floor), plain);
});

test('the chosen car is followed through small pictures of the drive, past a larger thing that moves elsewhere', () => {
  const { findMovingThings, followMovingCar } = runInNewContext(source + '\n({ findMovingThings, followMovingCar })');
  const W = 80, H = 60;
  const blank = () => ({ W, H, p: new Uint8ClampedArray(W * H * 4).fill(90) });
  const paint = (picture, left, top, wide, tall) => {
    for (let y = top; y < top + tall; y++) for (let x = left; x < left + wide; x++) picture.p.fill(250, (y * W + x) * 4, (y * W + x) * 4 + 3);
    return picture;
  };
  const background = { p: blank().p, noise: new Uint8Array(W * H) };
  // The car, eight by four, drives to the right along the top. A hand twice its size waves at the bottom.
  const pictures = Array.from({ length: 12 }, (_, i) => paint(paint(blank(), 10 + i * 4, 10, 8, 4), 30 + (i % 3) * 5, 44, 14, 9));
  const things = findMovingThings(pictures[0], background);
  assert.equal(things.map(thing => thing.count).sort((a, b) => a - b).join(), '32,126');

  const seen = followMovingCar(pictures, background, 5, { x: 34, y: 12 }, .5);
  assert.equal(seen.length, 12);
  for (const [i, spread] of seen.entries()) {
    // In the video's pixels, which are half as large as the picture's here.
    assert.ok(Math.abs(spread.x - (14 + i * 4) * 2) < 1e-6 && Math.abs(spread.y - 24) < 1e-6, `frame ${i}`);
    assert.ok(Math.abs(spread.vx - 64 / 12 * 4) < 1e-6 && Math.abs(spread.vy - 16 / 12 * 4) < 1e-6 && Math.abs(spread.vxy) < 1e-6);
  }
  // A car that runs out of the picture is still followed, but its cut spread is not kept.
  const leaving = [...pictures.slice(0, 4), paint(blank(), 0, 10, 5, 4), paint(blank(), 20, 10, 8, 4)];
  const kept = followMovingCar(leaving, background, 0, { x: 14, y: 12 }, 1);
  assert.equal(kept[4], null);
  assert.ok(kept[3] && kept[5]);
});

test('the lines of a floor settle the tilt near the one the car points to, in a room of other lines', () => {
  const { groundGuideForTilt, createGroundProjection, squareLinesNear } =
    runInNewContext(source + '\n({ groundGuideForTilt, createGroundProjection, squareLinesNear })');
  const W = 960, H = 540, guide = groundGuideForTilt(W, H, 64, 0), floor = createGroundProjection(guide.corners, guide.ratio);
  const line = (x0, y0, x1, y1) => ({ x0, y0, x1, y1, length: Math.hypot(x1 - x0, y1 - y0) });
  // A mat lying square on a floor seen at 64 degrees: its long edges and the straights across it, as they come out in
  // the picture.
  const middle = floor.toGround(W / 2, H * .62), unit = Math.hypot(...Object.values(floor.toGround(W / 2 + 40, H * .62)).map((v, i) => v - [middle.x, middle.y][i]));
  const mat = [];
  for (const step of [-3, -1.5, 0, 1.5, 3]) {
    const along = [[-4, step], [4, step]], across = [[step, -2.2], [step, 1.6]];
    for (const [[ax, ay], [bx, by]] of [along, across]) {
      const a = floor.toImage(middle.x + ax * unit, middle.y + ay * unit), b = floor.toImage(middle.x + bx * unit, middle.y + by * unit);
      mat.push(line(a.x, a.y, b.x, b.y));
    }
  }
  const length = lines => lines.reduce((sum, { length }) => sum + length, 0);
  // Furniture and shadows: lines that are square under no tilt together, a third of all there is.
  const others = [20, 47, 74, 101, 128, 155].map((degrees, i) => {
    const way = degrees * Math.PI / 180, reach = length(mat) / 12 / 2;
    return line(150 + i * 130 - Math.cos(way) * reach, 60 - Math.sin(way) * reach + 60, 150 + i * 130 + Math.cos(way) * reach, 120 + Math.sin(way) * reach);
  });
  const found = squareLinesNear([...mat, ...others], W, H, 59, 0);
  assert.ok(found && Math.abs(found.degrees - 64) <= 1 && Math.abs(found.direction) <= 2, JSON.stringify(found && [found.degrees, found.direction]));
  assert.equal(found.square.length, mat.length);
  // Too far from where the car points, the floor's own tilt is not reached, and no other is made up from the rest.
  assert.equal(squareLinesNear(others, W, H, 59, 0), null);
  assert.equal(squareLinesNear([...mat.slice(0, 4), ...others, ...others.map(o => line(o.x0, o.y0 + 200, o.x1, o.y1 + 200))], W, H, 59, 0), null);
});

test('the longest hold is one drift: a valley in the angle parts two, and a dip does not', () => {
  const { analyzeDrive } = runInNewContext(source + '\n({ analyzeDrive })');
  // Always to the right. `slip` gives the angle through the nine seconds.
  const hold = slip => {
    const points = [];
    for (let i = 0; i <= 270; i++) {
      const t = i / 30;
      points.push({ t, x: t * 2, z: 0, travel: 0, heading: slip(t) * Math.PI / 180, distance: t * 2, roll: 0, pitch: 0 });
    }
    return analyzeDrive({ points, duration: 9, carScale: 1, lengthMm: 155 }).stats.hold;
  };
  const between = (t, from, to, low, high) => low + (high - low) * (.5 - .5 * Math.cos((t - from) / (to - from) * Math.PI));
  // Up to 80 degrees, down to 25 at four seconds and up to 80 again, to nothing at eight: two drifts, of which the
  // second, three and a half seconds from the valley, is the longer.
  const parted = hold(t => t < 1 ? 0 : t < 2 ? between(t, 1, 2, 0, 80) : t < 4 ? between(t, 2, 4, 80, 25)
    : t < 6 ? between(t, 4, 6, 25, 80) : t < 8 ? between(t, 6, 8, 80, 0) : 0);
  assert.ok(Math.abs(parted.from - 4) < .2 && Math.abs(parted.seconds - 3.7) < .4, JSON.stringify(parted));
  // Down to 55 only, the angle is still held: one drift of nearly seven seconds.
  const whole = hold(t => t < 1 ? 0 : t < 2 ? between(t, 1, 2, 0, 80) : t < 4 ? between(t, 2, 4, 80, 55)
    : t < 6 ? between(t, 4, 6, 55, 80) : t < 8 ? between(t, 6, 8, 80, 0) : 0);
  assert.ok(whole.from < 1.5 && whole.seconds > 6, JSON.stringify(whole));
});

test('the analysis tells the angle with its side, the changes from side to side and the longest hold', () => {
  const { analyzeDrive, analysisIndexAt, analysisAngleColor } = runInNewContext(source + '\n({ analyzeDrive, analysisIndexAt, analysisAngleColor })');
  // Along +x at two car lengths a second: grip for a second, the nose 30 degrees to the right for three,
  // through straight to 40 degrees to the left for two, and a second that was not followed.
  const slip = t => t < 1 ? 0 : t < 4 ? 30 : t < 4.5 ? 0 : t < 6.5 ? -40 : 0, points = [];
  for (let i = 0; i <= 225; i++) {
    const t = i / 30;
    if (t > 6.9 && t < 7.4) continue;
    points.push({ t, x: t * 2, z: 0, travel: 0, heading: slip(t) * Math.PI / 180, distance: t * 2, roll: 0, pitch: 0 });
  }
  const data = analyzeDrive({ points, duration: 7.5, carScale: 1, lengthMm: 155 });
  assert.equal(data.times.length, 226);
  const at = t => data.angle[analysisIndexAt(data, t)];
  assert.ok(Math.abs(at(2.5) - 30) < .01 && Math.abs(at(5.5) + 40) < .01, `${at(2.5)} ${at(5.5)}`);
  assert.equal(at(.5), 0);
  // Not followed, there is neither an angle nor a speed, and the hold does not run through it.
  assert.equal(at(7.15), null);
  assert.equal(data.speed[analysisIndexAt(data, 7.15)], null);
  assert.ok(Math.abs(data.speed[analysisIndexAt(data, 3)] - 2 * 155 * 28 * .0036) < .01);
  assert.equal(data.switches.length, 1);
  assert.ok(Math.abs(data.switches[0].t - 4.25) < .2 && data.switches[0].to === -1, JSON.stringify(data.switches));
  assert.ok(Math.abs(data.stats.peak - 40) < .01);
  assert.equal(data.stats.hold.side, 1);
  assert.ok(Math.abs(data.stats.hold.seconds - 3) < .3, String(data.stats.hold.seconds));
  // Drifting for five of the seven seconds that were followed, at 30 and 40 degrees.
  assert.ok(Math.abs(data.stats.share - 5 / 7) < .06, String(data.stats.share));
  assert.ok(data.stats.mean > 31 && data.stats.mean < 36, String(data.stats.mean));
  assert.deepEqual([5, 20, 40, -70].map(analysisAngleColor), ['#66727d', '#35d3ae', '#ffb347', '#ff5c4f']);
});

test('the laps of a drive are the times between coming through one place again, and a drive that never returns has none', () => {
  const { analyzeDrive, findDriveLaps, analysisLapAt, analysisLapColor } =
    runInNewContext(source + '\n({ analyzeDrive, findDriveLaps, analysisLapAt, analysisLapColor })');
  // Round a circle of three car lengths, once in four seconds, for thirteen seconds: three whole laps and a bit.
  const round = (seconds, period) => {
    const points = [];
    for (let i = 0; i <= seconds * 30; i++) {
      const t = i / 30, turn = t / period * Math.PI * 2;
      points.push({ t, x: Math.cos(turn) * 3, z: Math.sin(turn) * 3, travel: turn + Math.PI / 2, heading: turn + Math.PI / 2 + .5,
        distance: t, roll: 0, pitch: 0 });
    }
    return { points, duration: seconds, carScale: 1, lengthMm: 155 };
  };
  const laps = findDriveLaps(analyzeDrive(round(13, 4)));
  assert.equal(laps.laps.length, 3);
  for (const lap of laps.laps) assert.ok(Math.abs(lap.seconds - 4) < .05, String(lap.seconds));
  assert.equal(analysisLapAt(laps, laps.passes[0] - .1), -1);
  assert.equal(analysisLapAt(laps, laps.passes[1] + .1), 1);
  assert.equal(analysisLapAt(laps, laps.passes[3] + .1), -1);
  // A few laps each have a color. Before the line is first crossed the car is on no lap.
  assert.notEqual(analysisLapColor(laps, 0, 0), analysisLapColor(laps, 1, 0));
  assert.equal(analysisLapColor(laps, -1, 0), '#66727d');
  // Many laps are told apart by the one that is being driven.
  const many = findDriveLaps(analyzeDrive(round(20, 3)));
  assert.equal(many.laps.length, 6);
  assert.notEqual(analysisLapColor(many, 2, 2), analysisLapColor(many, 3, 2));
  assert.equal(analysisLapColor(many, 3, 2), analysisLapColor(many, 4, 2));
  // Straight ahead, nothing is passed twice.
  const straight = { points: Array.from({ length: 200 }, (_, i) => ({ t: i / 30, x: i / 15, z: 0, travel: 0, heading: 0, distance: i / 15, roll: 0, pitch: 0 })),
    duration: 199 / 30, carScale: 1, lengthMm: 155 };
  assert.equal(findDriveLaps(analyzeDrive(straight)), null);
});

test('a free drive that comes through one place again and again has no laps, and a course with one lap gone wrong has', () => {
  const { analyzeDrive, findDriveLaps } = runInNewContext(source + '\n({ analyzeDrive, findDriveLaps })');
  // Loops through one place, each going the same way through it in about the same time: `loops` gives the size of
  // each, the side it turns to and how far it is turned as a whole.
  const drive = loops => {
    const points = [];
    let t = 0;
    for (const [size, side, turned] of loops) {
      const count = 170, place = i => {
        const a = i / count * Math.PI * 2, x = Math.sin(a) * size, z = side * (1 - Math.cos(a)) * size;
        return [x * Math.cos(turned) - z * Math.sin(turned), x * Math.sin(turned) + z * Math.cos(turned)];
      };
      for (let i = 0; i < count; i++) {
        const [x, z] = place(i), [nextX, nextZ] = place(i + 1), heading = Math.atan2(nextZ - z, nextX - x);
        points.push({ t, x, z, travel: heading, heading, distance: t, roll: 0, pitch: 0 });
        t += 1 / 30;
      }
    }
    return { points, duration: t, carScale: 1, lengthMm: 155 };
  };
  // Wandering: every loop of another size, to another side.
  assert.equal(findDriveLaps(analyzeDrive(drive([[4, 1, 0], [6.5, -1, .4], [3, 1, -.5], [5.5, -1, -.2], [7, 1, .5], [3.5, -1, .1]]))), null);
  // One course, driven five times.
  assert.equal(findDriveLaps(analyzeDrive(drive(Array(6).fill([5, 1, 0])))).laps.length, 5);
  // One of them run wide to the other side is still a drive of laps. With it gone, the line is put where the
  // laps that are left come through.
  const slipped = findDriveLaps(analyzeDrive(drive([[5, 1, 0], [5, 1, 0], [5, 1, 0], [6.5, -1, .4], [5, 1, 0], [5, 1, 0], [5, 1, 0]])));
  assert.ok(slipped && slipped.laps.length >= 4, String(slipped?.laps.length));
});

test('laps over each other give the drive that is the driver\'s own, and where the laps differ from it', () => {
  const { analyzeDrive, findDriveLaps, overlayDriveLaps, analysisPlaceAt, analysisGhostAt } =
    runInNewContext(source + '\n({ analyzeDrive, findDriveLaps, overlayDriveLaps, analysisPlaceAt, analysisGhostAt })');
  // Four seconds round a circle, four times. The nose is 30 degrees in, but for a quarter of the third lap 54.
  const points = [];
  for (let i = 0; i <= 17 * 30; i++) {
    const t = i / 30, turn = t / 4 * Math.PI * 2, lap = Math.floor(t / 4), part = t / 4 - lap;
    const deep = lap === 2 && part > .4 && part < .65 ? 54 : 30;
    points.push({ t, x: Math.cos(turn) * 3, z: Math.sin(turn) * 3, travel: turn + Math.PI / 2, heading: turn + Math.PI / 2 + deep * Math.PI / 180,
      distance: t, roll: 0, pitch: 0 });
  }
  const data = analyzeDrive({ points, duration: 17, carScale: 1, lengthMm: 155 }), laps = findDriveLaps(data);
  const overlay = overlayDriveLaps(data, laps);
  assert.equal(overlay.laps.length, laps.laps.length);
  assert.ok(overlay.laps.length >= 3);
  // Every lap is found all the way round, and each place is passed a lap's time after the lap before passed it.
  for (const lap of overlay.laps) assert.equal(lap.t.filter(time => time === null).length, 0);
  assert.ok(Math.abs(overlay.laps[1].t[100] - overlay.laps[0].t[100] - 4) < .08);
  // The one place where a lap went deeper is the place that is pointed at, in that lap.
  assert.ok(overlay.spots.length >= 1);
  const spot = overlay.spots[0], when = overlay.laps[spot.lap].t[spot.at], part = when / 4 - Math.floor(when / 4);
  assert.equal(Math.floor(when / 4), 2, `lap of ${when}`);
  assert.ok(part > .38 && part < .67, `part ${part}`);
  assert.ok(spot.degrees > 6, String(spot.degrees));
  // Elsewhere the laps agree, and their mean is the 30 degrees they all hold.
  const calm = overlay.spread.angle.filter(value => value < .5).length;
  assert.ok(calm > overlay.count * .6, `${calm} calm places`);
  assert.ok(Math.abs(overlay.mean.angle[10] - 30) < 1);
  // A moment is at its place of the course, and the ghost is the lap before at the same time into the lap.
  const now = laps.laps[1].from + 1;
  assert.ok(Math.abs(analysisPlaceAt(overlay, laps, now) - overlay.count / 4) < 4);
  assert.ok(Math.abs(analysisGhostAt(laps, now) - (laps.laps[0].from + 1)) < 1e-9);
  assert.equal(analysisGhostAt(laps, laps.laps[0].from + 1), null);
  assert.equal(analysisPlaceAt(overlay, laps, laps.passes[0] - .2), -1);
  // One lap alone has nothing to lie over.
  assert.equal(overlayDriveLaps(data, { ...laps, laps: laps.laps.slice(0, 1) }), null);
});

test('the numbers of a drive are told for every moment of it, and grow to those of the whole drive', () => {
  const { analyzeDrive } = runInNewContext(source + '\n({ analyzeDrive })');
  // Four seconds straight, then 30 degrees to the right for three, then 50 to the left for two.
  const points = [];
  for (let i = 0; i <= 9 * 30; i++) {
    const t = i / 30, slide = t < 4 ? 0 : t < 7 ? 30 : -50;
    points.push({ t, x: t * 2, z: 0, travel: 0, heading: slide * Math.PI / 180, distance: t * 2, roll: 0, pitch: 0 });
  }
  const data = analyzeDrive({ points, duration: 9, carScale: 1, lengthMm: 155 }), at = time => data.sofar[Math.round(time * 30)];
  assert.equal(data.sofar.length, data.times.length);
  // Before the first drift there is nothing to tell.
  assert.equal(at(3).peak < 10, true);
  assert.equal(at(3).share, 0);
  assert.equal(at(3).hold, null);
  assert.equal(at(3).switches, 0);
  // In the first drift its angle is the largest, and the hold grows with it.
  assert.ok(Math.abs(at(6).peak - 30) < 1 && Math.abs(at(6).mean - 30) < 1);
  assert.ok(at(6).hold.seconds > 1.5 && at(6).hold.seconds < 2.2);
  assert.ok(at(6).share > .2 && at(6).share < .4);
  assert.equal(at(6).switches, 0);
  // After the change of side the deeper angle leads, and the change is counted.
  assert.ok(Math.abs(at(8.5).peak - 50) < 1);
  assert.equal(at(8.5).switches, 1);
  // The last telling is the whole drive's.
  assert.equal(JSON.stringify(data.sofar.at(-1)), JSON.stringify(data.stats));
  // An angle that only flashes by is not the largest one: the car has to keep it for a moment.
  const flash = points.map(point => point.t >= 5 && point.t < 5.1 ? { ...point, heading: 120 * Math.PI / 180 } : point);
  const flashed = analyzeDrive({ points: flash, duration: 9, carScale: 1, lengthMm: 155 });
  assert.ok(flashed.stats.most > 55);
  assert.ok(Math.abs(flashed.stats.peak - 50) < 1);
  assert.ok(flashed.stats.peakAt > 7);
  assert.ok(flashed.sofar[Math.round(6 * 30)].peak < 40);
  assert.equal(data.stats.switches, data.switches.length);
});

test('the cabin and the lamps on the bonnet stand still in the picture from the driver\'s seat, however the body leans', () => {
  const { replayCameraAt, replayLeaned, replayPoseAt, replaySeatRoll } =
    runInNewContext(source + '\n({ replayCameraAt, replayLeaned, replayPoseAt, replaySeatRoll })');
  // Standing, so that nothing trembles with the road: only the lean of the body changes from moment to moment.
  const course = { duration: 4, carScale: 1, lengthMm: 155, points: Array.from({ length: 41 }, (_, i) => ({ t: i / 10, x: 1, z: 2,
    heading: .7, travel: .7, distance: 0, roll: .2 * Math.sin(i), pitch: .05 * Math.cos(i * 1.7) })) };
  for (const look of [{ yaw: 0, pitch: 0 }, { yaw: 1.2, pitch: .1 }]) {
    const seen = course.points.map(({ t }) => {
      const pose = replayPoseAt(course, t), { camera } = replayCameraAt(course, t, 'cockpit', null, 1, look, 640, 360);
      return [[.45, .20, .12], [.12, .19, 0], [.13, .205, -.16]].map(place => {
        const [along, up, across] = replayLeaned(place, pose.roll * replaySeatRoll, pose.pitch);
        return [...camera(pose.x + Math.cos(.7) * along - Math.sin(.7) * across, up, pose.z + Math.sin(.7) * along + Math.cos(.7) * across)];
      });
    });
    seen.forEach(places => places.forEach((place, i) => place.forEach((value, k) => assert.ok(Math.abs(value - seen[0][i][k]) < 1e-9))));
  }
});

test('the race over the bare road tells the lap, its time and the best one that is done, and only the time without laps', () => {
  const { analyzeDrive, findDriveLaps, replayRaceAt, replayRaceClock, paintReplayRaceView } =
    runInNewContext(source + '\n({ analyzeDrive, findDriveLaps, replayRaceAt, replayRaceClock, paintReplayRaceView })');
  assert.deepEqual([46.012, 0, 61.5, 12.887, 599.999, null].map(replayRaceClock), [`0'46"01`, `0'00"00`, `1'01"50`, `0'12"89`, `10'00"00`, `-'--"--`]);
  const race = { gate: {}, passes: [1, 6, 10, 15], laps: [[1, 6], [6, 10], [10, 15]].map(([from, to]) => ({ from, to, seconds: to - from })), fastest: 1 };
  const at = time => ({ ...replayRaceAt({ duration: 17 }, race, time) });
  // Before the line, in the first lap, just over the line, in the last and after it.
  assert.deepEqual([.5, 3, 6, 12, 16].map(t => [at(t).lap, at(t).seconds, at(t).done.length, at(t).best, at(t).from]),
    [[0, null, 0, -1, 0], [1, 2, 0, -1, 1], [2, 0, 1, 0, 6], [3, 2, 2, 1, 10], [0, null, 3, 1, 15]]);
  assert.equal(at(99).total, 17);
  const round = { points: Array.from({ length: 391 }, (_, i) => { const t = i / 30, turn = t * Math.PI / 2;
    return { t, x: Math.cos(turn) * 3, z: Math.sin(turn) * 3, travel: turn + Math.PI / 2, heading: turn + 2, distance: t, roll: 0, pitch: 0 }; }),
    duration: 13, carScale: 1, lengthMm: 155 };
  const data = analyzeDrive(round), laps = findDriveLaps(data);
  // On a phone upright, on one across and on a desk: every word and dot stays inside the picture.
  for (const [width, height, points] of [[640, 360, 1.86], [1280, 720, 1.5], [960, 540, 1]]) for (const known of [laps, null]) {
    const words = [], dots = [];
    const pen = new Proxy({ canvas: { width, height }, fillText: (text, x, y) => words.push([text, x, y]), arc: (x, y, r) => dots.push([x, y, r]),
      measureText: text => ({ width: 9 * text.length }) },
      { get: (own, key) => own[key] ?? (() => {}), set: () => true });
    paintReplayRaceView(pen, { data, laps: known }, 7, { ride: { x: 3, z: 0 }, other: { x: -40, z: 0 }, points });
    assert.equal(dots.length, 2);
    for (const [x, y] of [...dots, ...words.map(([, x, y]) => [x, y])]) assert.ok(x >= 0 && x <= width && y >= 0 && y <= height * .8, `${x} ${y} in ${width}x${height}`);
    assert.equal(words.some(([text]) => text === 'BEST LAP'), Boolean(known));
    assert.ok(words.map(([text]) => text).join('').includes(`0'07"00`));
  }
  // From one moment to the next no digit moves aside, however narrow the ones in it are.
  const placesAt = time => {
    const places = [];
    const pen = new Proxy({ canvas: { width: 1280, height: 720 }, fillText: (text, x, y) => { if (/^[\d'"-]$/.test(text)) places.push([x, y]); },
      measureText: text => ({ width: Array.from(text, sign => sign === '1' ? 4 : sign === '"' ? 5 : 9).reduce((sum, wide) => sum + wide, 0) }) },
      { get: (own, key) => own[key] ?? (() => {}), set: () => true });
    paintReplayRaceView(pen, { data, laps }, time, { ride: { x: 3, z: 0 } });
    return places;
  };
  assert.deepEqual(placesAt(laps.laps[1].from + 1.11), placesAt(laps.laps[1].from + 2.48));
});

// A viewer that makes movies of a drive, in a circle at three seconds a lap unless told otherwise, and tells what was drawn for each picture:
// as which view, from where, and whether the lens was on its way between two cameras.
function filmingViewer(seconds, shape = circle, tracked = () => true) {
  const drawn = [], pasted = [];
  const createElement = () => {
    const sheet = { getContext: () => sheet.pen };
    sheet.pen = blankSurface({ canvas: sheet });
    return sheet;
  };
  const viewerFactory = runInNewContext(source + `
    createReplayFloor = createReplayCar = () => null;
    paintAnalysisFrame = () => drawn.push({ view: 'analysis' });
    drawDriveReplay = (ctx, course, time, view, { shift, orbit, eye, look, carScale }) => {
      const { width, height } = ctx.canvas;
      const lens = shift ? replayShiftCamera(course, time, width, height, shift, carScale)
        : replayCameraAt(course, time, eye ? 'placed' : view, eye ?? orbit, carScale, look, width, height);
      drawn.push({ view, flying: Boolean(eye), eye: [lens.eyeX, lens.eyeHeight, lens.eyeZ], yaw: lens.yaw, on: ctx.canvas });
    };
    createDriveReplayViewer`, { drawn, performance, document: { createElement }, bindUiText() {}, formatTimelineTime: String,
    requestAnimationFrame() { return 1; }, cancelAnimationFrame() {}, setUiText() {} });
  const control = () => ({ dataset: {}, classList: { toggle() {} }, setPointerCapture() {}, removeAttribute() {}, setAttribute() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 400, width: 400, height: 225 }) });
  const canvas = { ...control(), width: 800, height: 450, getContext: () => blankSurface() };
  const panel = control(), viewer = viewerFactory(replayViewerParts(control, { canvas, panel,
    video: { currentTime: 0, duration: seconds, paused: true, ended: false, pause() {} }, driveStart: () => 0 }));
  const load = () => {
    const drive = sampleDrive(shape, seconds * 30).map(sample => ({ ...sample, trackingValid: tracked(sample.t) }));
    viewer.setCourse(() => createReplayCourse(drive, null, car, 250, 220, seconds));
    panel.open = true;
    panel.ontoggle();
  };
  load();
  const picture = { width: 768, height: 432 };
  const shoot = (time, cameras, more = {}) => {
    drawn.length = pasted.length = 0;
    const { footage = false } = more;
    viewer.drawShiftTo(blankSurface({ canvas: picture, drawImage: sheet => pasted.push(sheet) }), time, footage ? {} : null,
      { cameras, smoke: false, footage, glide: true, ...more });
    return drawn.slice();
  };
  return { shoot, pasted, picture, load };
}

// The furthest that the lens moves and turns between two pictures, 1/120 of a second apart, from `start` to `end`.
// Where the footage has lost the car there is no picture in 3D, and nothing to go on from after it.
function roughestStep(shoot, cameras, start, end, more) {
  let last, moved = 0, turned = 0, flown = 0;
  for (let i = Math.ceil(start * 120); i <= end * 120; i++) {
    const [now] = shoot(i / 120, cameras, more);
    if (last && now?.eye) {
      moved = Math.max(moved, Math.hypot(...now.eye.map((value, k) => value - last.eye[k])));
      turned = Math.max(turned, Math.abs(Math.atan2(Math.sin(now.yaw - last.yaw), Math.cos(now.yaw - last.yaw))));
    }
    if (now?.flying) flown++;
    last = now;
  }
  return { moved, turned, flown };
}

test('a flight between two cameras never jumps, wherever around the car they are as it begins', () => {
  const { shoot } = filmingViewer(20);
  for (const [a, b] of [['orbit', 'sofa'], ['orbit', 'cockpit'], ['tour', 'road'], ['orbit', 'rear'], ['cockpit', 'rear'], ['sofa', 'rear']]) {
    for (const footage of [false, true]) for (const cameras of [[a, b], [b, a], [a, b, a, b, a]]) {
      const count = cameras.length, { from, part } = footage ? { from: 6.6, part: 6.8 } : { from: 0, part: 20 };
      // Only around the cuts: a flight takes .7 seconds on either side, or less than half of a short shot.
      const span = part / count, half = Math.min(.7, span * .225) + .02;
      for (let cut = 1; cut < count; cut++) {
        const { moved, turned, flown } = roughestStep(shoot, cameras, from + cut * span - half, from + cut * span + half, { footage });
        assert.ok(flown > 60, `${cameras} flew for ${flown} pictures`);
        assert.ok(moved < .6 && turned < .25, `${cameras} ${footage} ${cut}: ${moved} car lengths and ${turned} rad at once`);
      }
    }
  }
});

test('a flight to the broadcast keeps on as the camera above passes right over the car', () => {
  // The broadcast looks straight down here, and the car comes nearer than its own length to the place under the lens.
  const { shoot } = filmingViewer(50);
  for (const cameras of [['sofa', 'monitor'], ['monitor', 'sofa'], ['monitor', 'cockpit']]) {
    const { moved, turned, flown } = roughestStep(shoot, cameras, 24, 25.5);
    assert.ok(flown > 140);
    assert.ok(moved < .6 && turned < .25, `${cameras}: ${moved} car lengths and ${turned} rad at once`);
  }
});

test('a flight goes on the way it set out, however far the car spins meanwhile', () => {
  // A turn a second: from the cut to the end of the flight the car comes round by more than half a turn.
  const { shoot } = filmingViewer(12, t => ({ x: 120 + 20 * Math.cos(t * 2 * Math.PI), y: 100 + 20 * Math.sin(t * 2 * Math.PI),
    dx: -Math.sin(t * 2 * Math.PI), dy: Math.cos(t * 2 * Math.PI), drift: 40 }));
  for (const cameras of [['orbit', 'cockpit'], ['cockpit', 'orbit'], ['sofa', 'road']]) {
    const { moved, turned, flown } = roughestStep(shoot, cameras, 5.2, 6.8);
    assert.ok(flown > 150);
    assert.ok(moved < .6 && turned < .25, `${cameras}: ${moved} car lengths and ${turned} rad at once`);
  }
});

test('a flight whose cut falls where the tracking lost the car goes on evenly as the car comes back', () => {
  // Over the footage the lens is cut from the first camera to the second at 8.87 seconds, and the car is found again after
  // that. It has then come round by a good part of a turn, and in the second drive the cameras are nearly opposite by then.
  for (const [speed, lost, found, inside] of [[2, 2.5, 4, 'eyes'], [3, 2.86, 4.16, 'cockpit']]) {
    const { shoot } = filmingViewer(20, t => circle(t * speed / 2), t => !(t % 5 > lost && t % 5 < found));
    const cameras = ['orbit', inside, 'orbit'];
    assert.equal(shoot(8.87, cameras, { footage: true }).length, 0);
    const { moved, turned, flown } = roughestStep(shoot, cameras, 8.3, 9.45, { footage: true });
    assert.ok(flown > 20);
    assert.ok(moved < .6 && turned < .25, `${cameras}: ${moved} car lengths and ${turned} rad at once`);
  }
});

test('a flight to or from the broadcast has no cut of its own in it, and brings the car as the broadcast shows it', () => {
  // The broadcast cuts at 14 seconds, while the lens is on its way to it.
  const { shoot } = filmingViewer(20);
  assert.ok(roughestStep(shoot, ['orbit', 'orbit', 'monitor'], 12.5, 15).moved < 1);
  assert.ok(roughestStep(shoot, ['monitor', 'monitor', 'orbit'], 12.5, 15).moved < 1);
  // Here it is on the road as the lens arrives: the car is gone from the picture by then, and not only after.
  const road = filmingViewer(24), views = Array.from({ length: 40 }, (_, i) => road.shoot(12 + i / 30, ['orbit', 'orbit', 'monitor', 'orbit']));
  const landed = views.findIndex(([first]) => !first.flying);
  assert.ok(landed > 0);
  assert.equal(views[landed][0].view, 'road');
  assert.deepEqual(views[landed - 1].map(({ view }) => view), ['road']);
  assert.ok(views.slice(0, landed).some(drawn => drawn.length === 2 && drawn[0].view === 'placed' && drawn[1].view === 'road'));
});

test('the drone is left from where its take had come, however short the take', () => {
  // Shots of a tenth of a second: the lens leaves the drone, or comes to it, within the last moments of its take.
  const { shoot } = filmingViewer(3), cameras = Array.from({ length: 30 }, (_, i) => i % 2 ? 'orbit' : 'tour');
  let last, checked = 0;
  for (let i = 0; i < 3000; i++) {
    const [now] = shoot(i / 1000, cameras);
    // Setting off or arriving, the lens goes on from where the camera itself had it.
    if (last && now.flying !== last.flying) {
      checked++;
      assert.ok(Math.hypot(...now.eye.map((value, k) => value - last.eye[k])) < .06, `at ${i / 1000}`);
    }
    last = now;
  }
  assert.ok(checked > 40);
});

test('the lens flies only between cameras that have a place, and not where the picture is one take or is compared', () => {
  const { shoot, pasted, picture, load } = filmingViewer(12), flown = ['orbit', 'cockpit', 'sofa'];
  const flies = (time, cameras, more) => shoot(time, cameras, more).some(({ flying }) => flying);
  // With the footage these three share the time from 3.96 to 8.04 seconds, and the first cut is at 5.32.
  assert.equal(flies(5.32, flown, { footage: true }), true);
  assert.equal(flies(5.32, flown, { footage: true, compare: true }), false);
  assert.equal(flies(5.32, flown, { footage: true, tour: true }), false);
  assert.equal(flies(5.32, flown, { footage: true, glide: false }), false);
  // The screen of the analysis is cut to and cut from.
  for (const time of [3.9, 4, 4.1, 7.9, 8, 8.1]) {
    assert.equal(flies(time, flown), true);
    assert.equal(flies(time, ['orbit', 'analysis', 'orbit']), false);
  }
  assert.deepEqual([3.9, 4.1].map(time => shoot(time, ['orbit', 'analysis', 'orbit'])[0].view), ['shift', 'analysis']);
  // Without a word on the cameras there is still a picture.
  assert.equal(shoot(4, undefined).length, 1);

  // As the car changes, the second picture of it is drawn on a sheet of its own and laid over the first, always the same sheet.
  const changing = [];
  let sheet;
  for (let i = 0; i < 360; i++) {
    const drawn = shoot(i / 30, flown);
    if (drawn.length < 2) { assert.equal(pasted.length, 0); continue; }
    changing.push(i);
    assert.deepEqual(drawn.map(({ view }) => view).sort(), ['cockpit', 'placed']);
    assert.deepEqual(drawn[1].eye, drawn[0].eye);
    assert.equal(drawn[0].on, picture);
    sheet ??= drawn[1].on;
    assert.deepEqual([pasted.length, pasted[0] === sheet, drawn[1].on === sheet, sheet === picture], [1, true, true, false]);
  }
  assert.ok(changing.length > 3);
  assert.deepEqual([sheet.width, sheet.height], [768, 432]);
  Object.assign(picture, { width: 432, height: 768 });
  const upright = changing.map(i => shoot(i / 30, flown)[1]?.on).filter(Boolean);
  assert.ok(upright.length > 0 && upright.every(on => on === sheet));
  assert.deepEqual([sheet.width, sheet.height], [432, 768]);
  // Another drive starts without it, and its memory is given back.
  load();
  assert.deepEqual([sheet.width, sheet.height], [0, 0]);
});

test('the lamps of a car that folds them away are lifted from its cabin by the driver, shown as they were left in a movie, and by no other car', () => {
  const drawn = [], told = [], painted = [];
  let clock = 0;
  const viewerFactory = runInNewContext(source + `
    createReplayFloor = () => null;
    createReplayBackdrop = () => ({ strip: null });
    createReplayGarage = () => null;
    createReplayCar = model => ({ model, setLivery() {}, paint: (_ctx, _point, { raised }) => painted.push(raised), dispose() {} });
    drawDriveReplay = (...args) => { drawn.push(args[4]); };
    ownBodies.standsUp = (id, model) => id === 'own-up' && Boolean(model.pods);
    createDriveReplayViewer`, { drawn, painted, atob, btoa, performance: { now: () => clock }, setUiText() {}, bindUiText() {}, formatTimelineTime: String, requestAnimationFrame: () => 1, cancelAnimationFrame() {}, matchMedia: () => ({ matches: false }) });
  const control = () => ({ dataset: {}, classList: { toggle() {} }, setAttribute() {}, removeAttribute() {}, getBoundingClientRect: () => ({ left: 0, top: 0, right: 400, width: 400, height: 225 }) });
  const panel = control(), carPods = control(), carLights = control(), carType = { ...control(), value: 'supra' };
  const viewer = viewerFactory(replayViewerParts(control, { panel, carPods, carLights, carType, carKit: { ...control(), value: 'aero' }, carWing: { ...control(), value: 'own' }, canvas: { ...control(), width: 800, height: 450, getContext: () => blankSurface() },
    video: { currentTime: 1, duration: 3, paused: true, ended: false }, driveStart: () => 0 }));
  viewer.attach({ entering: () => false, choosing: () => false, viewChanged() {}, trackingChanged() {}, liveryChanged() {}, foldingChanged: state => told.push(state && (state.raised ?? { lit: state.lit })) });
  // On the pit mat they are there to choose before there is a drive.
  viewer.setCarType('fd3s');
  for (const up of [true, false]) { viewer.foldLamps(up); assert.equal(carPods.checked, up); }
  viewer.setCarType('supra');
  const course = createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3);
  viewer.setCourse(() => course, { p: new Uint8ClampedArray(4), W: 1, H: 1 });
  panel.open = true;
  panel.ontoggle();
  viewer.act('ride');
  clock += 2000;
  // Another car takes no notice, whatever is asked of it.
  for (const lit of [true, false]) {
    carLights.checked = lit;
    viewer.foldLamps(true, true);
    assert.deepEqual([told.at(-1), drawn.at(-1).raised, drawn.at(-1).lights, drawn.at(-1).switching.press ?? 0], [{ lit }, 0, lit, 0]);
  }
  viewer.foldLamps(false);
  viewer.setCarType('fd3s');
  assert.deepEqual([told.at(-1), drawn.at(-1).raised], [false, 0]);
  viewer.foldLamps(true, true);
  assert.deepEqual([told.at(-1), carPods.checked, drawn.at(-1).raised], [true, true, 0]);
  const at = later => { clock += later; viewer.setDroneReadings(true); return drawn.at(-1); };
  assert.ok(at(250).switching.press > .3);
  assert.equal(drawn.at(-1).raised, 0);
  const rising = at(600);
  assert.ok(rising.raised > .1 && rising.raised < .9);
  // Pressed again on the way, they turn back from where they are.
  viewer.foldLamps(false, true);
  assert.ok(Math.abs(drawn.at(-1).raised - rising.raised) < 1e-9);
  assert.deepEqual([at(3000).raised, drawn.at(-1).switching.press ?? 0], [0, 0]);
  // Pressed again while the hand is still on its way, it turns back from there, and the lamps never move.
  for (const [first, back] of [[true, false], [false, true]]) {
    if (!first) { viewer.foldLamps(true, true); at(3000); }
    viewer.foldLamps(first, true);
    const reaching = at(390).switching;
    assert.ok(reaching.press > .9);
    viewer.foldLamps(back, true);
    assert.ok(Math.abs(drawn.at(-1).switching.press - reaching.press) < .01, 'the hand jumps back to the wheel');
    assert.equal(drawn.at(-1).switching.flip, reaching.flip);
    const still = at(100);
    assert.deepEqual([still.raised, still.switching.press < reaching.press && still.switching.press > .5], [Number(back), true]);
    at(3000);
  }
  viewer.foldLamps(false, true);
  at(3000);
  // From the seats that show nothing of the driver there is no button.
  assert.deepEqual(['next', 'next', 'next', 'next', 'next'].map(name => { viewer.act(name); return told.at(-1); }), [false, null, null, null, false]);
  viewer.act('sofa');
  assert.equal(told.at(-1), null);
  // On the pit mat they move at once, and a movie has them as they were left from its first picture on.
  viewer.foldLamps(true);
  assert.equal(at(400).switching.press, 0);
  const blank = new Proxy({ canvas: { width: 800, height: 450 } }, { get: (target, key) => target[key] ?? (() => {}), set: () => true });
  const movie = more => { viewer.drawShiftTo(blank, viewer.shiftTime(0, 1, false), null, { cameras: ['orbit'], smoke: false, footage: false, ...more }); return drawn.at(-1); };
  assert.deepEqual([movie().raised, movie().switching ?? null], [1, null]);
  viewer.setPods(false);
  assert.equal(movie().raised, 0);
  viewer.setPods(true);
  // The car on the pit mat has them so too, and the one that was just photographed as its outlines have it.
  const surface = { width: 80, height: 40, getContext: () => blankSurface() }, sample = (...more) => { viewer.previewCar(surface, null, 0, 1, false, null, ...more); return painted.at(-1); };
  assert.deepEqual([sample(), sample(null, true), sample({ setLivery() {}, paint: (_ctx, _point, { raised }) => painted.push(raised) })], [1, 0, 0]);
  // Switched on, the lights bring them up, as on the real car. Switched off they leave them, and so does a car without any.
  for (const [type, on, before, after] of [['fd3s', true, false, true], ['sedan', true, false, true], ['sedan', true, true, true], ['sedan', false, false, false], ['sedan', false, true, true], ['supra', true, false, true], ['supra', false, false, false]]) {
    viewer.setCarType(type);
    viewer.setPods(before);
    carLights.checked = on;
    viewer.liftForLights();
    assert.equal(carPods.checked, after, `${type} ${on} ${before}`);
    assert.equal(at(0).raised, type === 'supra' ? 0 : Number(before), 'they are on their way');
    assert.equal(at(3000).raised, type === 'supra' ? 0 : Number(after));
  }
  // What was switched on in a car without them holds for the next one that has them, and folded by hand they stay so in any.
  const after = (type, told, ...then) => { viewer.setCarType(type); carLights.checked = true; viewer.setPods(false, told); return then.map(next => { next === 'lights' ? viewer.liftForLights() : viewer.setCarType(next); return [at(3000).raised, viewer.lampsTold]; }); };
  assert.deepEqual(after('supra', true, 'lights', 'sedan'), [[0, true], [1, true]]);
  assert.deepEqual(after('fd3s', true, 'sedan', 'supra', '180sx'), [[0, true], [0, true], [0, true]]);
  // Folded though nobody chose that, the FD3S stays so, and the next car has them as the lights want them.
  assert.deepEqual(after('fd3s', false, 'fd3s', 'sedan', 'fd3s'), [[0, false], [1, false], [0, false]]);
  assert.deepEqual(after('fd3s', false, 'supra', '180sx', 'lights', 'fd3s'), [[0, false], [1, false], [1, true], [1, true]]);
  assert.deepEqual(after('fd3s', false, 'lights'), [[1, true]]);
  // Switched off in a car without them, on the mat or by its driver, the lights do not open those of the FD3S that nobody touched.
  for (const off of [() => { carLights.checked = false; viewer.liftForLights(); }, () => viewer.switchLights(false)]) for (const told of [false, true]) {
    after('fd3s', told, 'supra');
    if (told) viewer.setPods(true);
    off();
    for (const type of ['fd3s', 'sedan', 'fd3s']) { viewer.setCarType(type); assert.deepEqual([at(3000).raised, viewer.lampsTold], [Number(told), told], type); }
  }
  // A car of photos that have them up has them up when it is chosen, and its driver folds them as those of any other.
  viewer.setCarType('sedan');
  viewer.setPods(false);
  viewer.act('ride');
  assert.equal(told.at(-1), false);
  const own = Object.assign(['#111', '#222', '#333', '#444', '#555'], { racing: 'own-up' }), wear = id => { viewer.wearLamps(id); viewer.setPaint(id === 'own-up' ? own : null); };
  const shown = folded => { viewer.previewCar(surface, own, 0, 1, false, null, null, folded); return painted.at(-1); };
  wear('own-up');
  assert.deepEqual([told.at(-1), at(0).raised, movie().raised, shown()], [true, 1, 1, 1]);
  viewer.foldLamps(false, true);
  const sinking = at(850).raised;
  assert.ok(sinking > 0 && sinking < 1);
  assert.deepEqual([at(3000).raised, movie().raised, shown(), told.at(-1)], [0, 0, 0, false]);
  // While it is photographed, and on its stand, it is as it was taken. Chosen again without another between, it stays as it was left.
  assert.equal(shown(true), 1);
  wear('own-up');
  assert.equal(at(0).raised, 0);
  // Left alone, the next car has its lamps as they were before. Touched, they stay as they were put.
  wear(null);
  wear('own-up');
  assert.equal(at(0).raised, 1);
  wear(null);
  assert.deepEqual([told.at(-1), at(0).raised, movie().raised], [false, 0, 0]);
  wear('own-up');
  viewer.foldLamps(false);
  viewer.foldLamps(true);
  wear(null);
  assert.equal(at(0).raised, 1);
  // A choice that is called off leaves no trace, but for what was done to the lamps by hand.
  viewer.setPods(false);
  let back = viewer.keepLamps();
  wear('own-up');
  back();
  viewer.setPaint(null);
  assert.equal(at(0).raised, 0);
  back = viewer.keepLamps();
  wear('own-up');
  viewer.foldLamps(false);
  viewer.foldLamps(true);
  back();
  assert.equal(at(0).raised, 1);
  // A saved drive has them as they were saved.
  viewer.setPods(false);
  viewer.wearLamps('own-up', false);
  wear('own-up');
  assert.equal(at(0).raised, 0);
  wear(null);
  viewer.setCarType('supra');
  assert.equal(movie().raised, 0);
  // In a car without such lamps the driver switches the light itself, on the same choice as the pit mat has, and it changes as the switch does.
  for (const ride of [['ride'], ['ride', 'next'], ['tandem'], ['tandem', 'next']]) for (const on of [true, false]) {
    viewer.setLights(!on);
    viewer.setPods(false);
    ride.forEach(viewer.act);
    clock += 3000;
    assert.deepEqual(told.at(-1), { lit: !on }, ride.join());
    viewer.switchLights(on);
    assert.deepEqual([told.at(-1), carLights.checked, carPods.checked, drawn.at(-1).lights], [{ lit: on }, on, on, !on], ride.join());
    const reached = at(390);
    assert.ok(reached.switching.press > .9);
    assert.deepEqual([reached.lights, reached.raised], [!on, 0]);
    assert.deepEqual([at(140).lights, drawn.at(-1).raised, drawn.at(-1).switching.press], [on, 0, 1]);
    assert.deepEqual([at(3000).lights, drawn.at(-1).switching.press ?? 0, drawn.at(-1).switching.flip], [on, 0, Number(on)]);
    assert.equal(movie().lights, on);
  }
  // Asked again before the switch is touched, the light never changes. Changed on the pit mat it does at once, and the button tells it.
  viewer.switchLights(true);
  at(200);
  viewer.switchLights(false);
  for (let i = 0; i < 12; i++) assert.equal(at(100).lights, false);
  viewer.switchLights(true);
  at(100);
  carLights.checked = false;
  viewer.liftForLights();
  assert.deepEqual([told.at(-1), drawn.at(-1).lights, drawn.at(-1).switching.press ?? 0], [{ lit: false }, false, 0]);
  viewer.setLights(true);
  assert.deepEqual([told.at(-1), drawn.at(-1).lights], [{ lit: true }, true]);
  viewer.act('sofa');
  assert.equal(told.at(-1), null);
});

test('a place is settled on at once, without a way there, and nothing is offered in a garage that plays by itself', () => {
  const { viewer, room, run, shown, texts, controls } = garageViewer({ monitorAt: [0, -4], facing: [0, 1] });
  viewer.act('walk');
  run(40);
  viewer.act('sofa');
  // In the middle of a way, and from anywhere: the next picture is the place itself.
  run(3);
  let alone = false;
  viewer.attach({ entering: () => false, choosing: () => false, leave() {}, viewChanged() {}, liveryChanged() {}, trackingChanged() {}, unattended: () => alone });
  for (const place of ['sofa', 'walk', 'drone', 'monitor', 'sofa']) {
    viewer.settle(place);
    controls.panel.ontoggle();
    viewer.sync();
    const at = shown();
    if (place === 'sofa') assert.deepEqual(at.eye, room.seat);
    run(3);
    if (at.eye && place !== 'drone') assert.deepEqual(shown().eye, at.eye, place);
    if (place === 'drone') assert.ok(at.eye[1] > 2, `the drone is up at ${at.eye[1]}`);
  }
  viewer.settle('walk');
  viewer.sync();
  run(3);
  assert.ok(texts.length > 0);
  alone = true;
  texts.length = 0;
  viewer.settle('walk');
  viewer.sync();
  run(3);
  assert.deepEqual(texts, []);
});

test('drive after drive, one floor, one place, one mat and one car are there at a time', () => {
  const alive = new Map(), made = [];
  const build = name => () => { const thing = { name, covers: 'mat', image: {}, room: null, setLivery() {}, paint: () => true, dispose() { alive.delete(thing); } }; alive.set(thing, name); made.push(name); return thing; };
  const viewerFactory = runInNewContext(source + `
    createReplayFloor = build('floor'); createReplayGarage = build('place'); createReplayRoad = createReplayDirt = build('place');
    createReplayTrackMat = build('mat'); createReplayCar = build('car'); drawDriveReplay = () => {};
    createDriveReplayViewer`, { build, setUiText() {}, bindUiText() {}, formatTimelineTime: String, cancelAnimationFrame() {} });
  const control = () => ({ dataset: {}, classList: { toggle() {} }, setAttribute() {}, removeAttribute() {}, getBoundingClientRect: () => ({ left: 0, top: 0, right: 400, width: 400, height: 225 }) });
  const panel = control(), backdropChoice = { ...control(), value: 'loft' }, floorChoice = { ...control(), value: 'video' };
  const viewer = viewerFactory(replayViewerParts(control, { panel, backdropChoice, floorChoice,
    canvas: { ...control(), width: 800, height: 450, getContext: () => blankSurface() },
    video: { currentTime: 1, duration: 3, paused: true, ended: false, pause() {} }, driveStart: () => 0 }));
  const course = createReplayCourse(sampleDrive(circle), null, car, 250, 220, 3), places = ['loft', 'road', 'wood', 'dirt'], counts = [];
  for (let lap = 0; lap < 12; lap++) {
    // As the page goes from one kept drive to the next.
    viewer.setCourse(null);
    assert.equal(alive.size, 0);
    const built = made.length;
    viewer.setBackdrop(places[lap % 4]);
    viewer.setFloor(lap % 2 ? 'video' : 'track');
    // Nothing is built for the drive that is gone.
    assert.equal(made.length, built);
    viewer.setCourse(() => course, { p: new Uint8ClampedArray(4), W: 1, H: 1 });
    panel.open = true;
    panel.ontoggle();
    viewer.settle(['walk', 'sofa', 'monitor', 'drone'][lap % 4]);
    counts.push([...alive.values()].sort().join());
  }
  assert.deepEqual(counts.slice(8), counts.slice(0, 4));
  assert.ok(counts.every(names => new Set(names.split(',')).size === names.split(',').length), counts.join(' | '));
  viewer.setCourse(null);
  assert.equal(alive.size, 0);
});

test('going to another place while the drive plays is a clean cut: nothing of the picture before lies under the new one', () => {
  const { viewer, room, video, laid, run, shown } = garageViewer({ monitorAt: [0, -4], facing: [0, 1] });
  viewer.settle('sofa');
  video.paused = false;
  viewer.sync();
  const on = () => run(1, 1000 / 30, () => { video.currentTime += 1 / 30; });
  for (let i = 0; i < 4; i++) on();
  // From one picture to the next a little of the last one stays.
  laid.length = 0;
  on();
  assert.ok(laid.length > 0);
  for (const place of ['walk', 'drone', 'monitor', 'sofa']) {
    laid.length = 0;
    viewer.settle(place);
    assert.equal(laid.length, 0, place);
    const { view, eye } = shown();
    if (place === 'sofa') assert.deepEqual([view, eye], ['placed', room.seat]);
    for (let i = 0; i < 3; i++) on();
    assert.ok(laid.length > 0, `${place} goes on as before`);
  }
});

test('a cut within the film is clean as well, and between its cuts a little of the last picture stays as everywhere', () => {
  const { viewer, video, laid, run, shown } = garageViewer({ monitorAt: [0, -4], facing: [0, 1], seconds: 12 });
  viewer.settle('cinema');
  video.currentTime = 0;
  video.paused = false;
  viewer.sync();
  const told = [...viewer.filmCuts()];
  let cuts = 0, last = null;
  while (video.currentTime < 11) {
    laid.length = 0;
    run(1, 1000 / 30, () => { video.currentTime += 1 / 30; });
    const { eye } = shown();
    const cut = last && Math.hypot(...eye.map((value, k) => value - last.eye[k])) > .5;
    if (cut) { cuts++; assert.equal(laid.length, 0, `at ${video.currentTime}`); assert.ok(told.some(at => Math.abs(at - video.currentTime) < .05), `${video.currentTime} is none of ${told}`); } else if (last) assert.equal(laid.length, 1, `at ${video.currentTime}`);
    last = { eye };
  }
  assert.ok(cuts >= 2, String(cuts));
});

test('the film is watched by the time of the drive alone, a picture at a time, and leaves the other places as they were', () => {
  const { viewer, video, run, shown, drawn, room } = garageViewer({ monitorAt: [0, -4], facing: [0, 1] });
  const look = () => { const { view, eye } = shown(); return JSON.stringify([view, eye]); };
  const at = (place, time) => { video.currentTime = time; viewer.settle(place); viewer.sync(); run(3); return look(); };
  const times = [.4, 1.5, 2.6], others = ['walk', 'sofa', 'monitor', 'drone'];
  const before = others.map(place => at(place, 1.5));
  const film = times.map(time => at('cinema', time));
  // Wound back and forth, and after another place, a moment is the picture it was.
  assert.deepEqual([...times].reverse().map(time => at('cinema', time)).reverse(), film);
  assert.ok(film.every(picture => JSON.parse(picture)[0] === 'placed'));
  for (const other of before) assert.ok(!film.includes(other));
  assert.deepEqual(others.map(place => at(place, 1.5)), before);
  assert.deepEqual(JSON.parse(before[1])[1], [...room.seat]);
  // Each frame of the footage is drawn once.
  at('cinema', .5);
  video.paused = false;
  viewer.sync();
  run(1, 1000 / 30, () => { video.currentTime += 1 / 30; });
  for (let i = 0; i < 5; i++) {
    const count = drawn.length;
    run(1, 1000 / 30, () => { video.currentTime += 1 / 30; });
    assert.equal(drawn.slice(count).filter(({ onPicture }) => onPicture).length, 1);
  }
});

test('the cuts of the film are settled for the smoke that is seen, once for each', () => {
  const { viewer, course, video, controls, planned, run } = garageViewer({ monitorAt: [0, -4], facing: [0, 1] });
  viewer.setCourse(() => course, null, null, null, { amount: 1, startAngle: 14 });
  controls.panel.open = true;
  controls.panel.ontoggle();
  const watch = () => { viewer.settle('cinema'); viewer.sync(); run(3); };
  // They can be had before the film is watched, and are not settled again for it.
  viewer.filmCuts();
  assert.equal(planned.length, 1);
  watch();
  for (const time of [.5, 1.5, 2.5]) { video.currentTime = time; watch(); }
  assert.equal(planned.length, 1);
  controls.rallySmoke.checked = true;
  watch();
  assert.equal(planned.length, 2);
  assert.ok(planned[0]?.length && planned[1]?.length && planned[0] !== planned[1]);
  watch();
  assert.equal(planned.length, 2);
});
