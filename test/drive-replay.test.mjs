import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = ['car-tracking.js', 'drift-analysis.js', 'drive-replay.js']
  .map(name => readFileSync(new URL('../src/' + name, import.meta.url), 'utf8')).join('\n');
const { createReplayCourse, replayPoseAt, drawDriveReplay, replayFrontArrow } = runInNewContext(
  source + '\n({ createReplayCourse, replayPoseAt, drawDriveReplay, replayFrontArrow });',
);
const car = { box: { x: 0, y: 0, w: 20, h: 10 }, shape: { length: 20, breadth: 10 }, heading: 0 };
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

test('the replay uses the fitted path and resolves a reversed front from the same measured axis', () => {
  const drive = sampleDrive(circle);
  const distorted = drive.map((sample, i) => i >= 29 && i <= 47 ? {
    ...sample, replayHeading: sample.replayHeading + 180,
    angleObservation: { ...sample.angleObservation, axis: sample.angleObservation.axis + 180 },
  } : sample);
  const course = createReplayCourse(distorted, null, car, 250, 220, 3);
  for (const [i, point] of course.points.entries()) {
    assert.ok(headingAgreement(point.heading, drive[i].replayHeading * Math.PI / 180) > .999);
    assert.equal(point.x, course.ideal[i].x);
    assert.equal(point.z, course.ideal[i].z);
    assert.equal(point.t, drive[i].t);
  }
  assert.equal(course.firstCorrection, drive[29].t);
  assert.ok(headingAgreement(course.points[35].heading, course.beforeReference[35].heading) < -.999);
  const arrow = replayFrontArrow(course, drive[35].t);
  assert.ok(headingAgreement(arrow.front, course.points[35].heading) > .999);
  assert.ok(headingAgreement(arrow.travel, Math.atan2(circle(drive[35].t).dy, circle(drive[35].t).dx)) > .999);
  assert.ok(Math.abs(arrow.x - drive[35].x) < 1e-8);
  assert.ok(Math.abs(arrow.y - drive[35].y) < 1e-8);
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

test('the replay calculates drift on the floor plane and projects both directions back to the video', () => {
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
  const arrow = replayFrontArrow(course, t);
  const pose = replayPoseAt(course, t);
  const expectedTravel = Math.atan2(Math.sin(pose.travel) / 2, Math.cos(pose.travel) / 3);
  assert.ok(headingAgreement(arrow.travel, expectedTravel) > .999);
  assert.ok(Math.abs(arrow.x - drive[35].x) < 1e-8);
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
  assert.ok(headingAgreement(course.points[42].heading, course.ideal[42].heading) > .999);
});

test('the reference resolves the other short edge without mirroring a measured axis', () => {
  const drive = sampleDrive(t => ({ ...circle(t), drift: -106 }));
  const course = createReplayCourse(drive, null, car, 250, 220, 3);
  const i = 36;
  assert.ok(headingAgreement(course.points[i].heading, course.beforeReference[i].heading) < -.999);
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
  for (const [i, point] of course.points.entries()) {
    assert.ok(headingAgreement(point.heading, course.beforeReference[i].heading) > Math.cos(12 * Math.PI / 180),
      `front at frame ${i}`);
  }
  assert.ok(course.referenceReadings.get(eight[45].t).reference < -45);
  assert.ok(course.referenceReadings.get(eight[55].t).reference < 0);
  assert.ok(course.referenceReadings.get(eight[57].t).reference > 0);
  assert.ok(course.referenceReadings.get(eight[62].t).reference > 45);
});

test('brief jumps in the measured axis are smoothed in the replay, source arrow and analysis', () => {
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
  const arrow = replayFrontArrow(course, t);
  assert.ok(headingAgreement(pose.heading, arrow.front) > .999999);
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
    const arrow = replayFrontArrow(course, t);
    assert.ok(headingAgreement(pose.heading, arrow.front) > .999999);
    assert.ok(headingAgreement(pose.travel, arrow.travel) > .999999);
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
  const arrow = replayFrontArrow(course, .1);
  assert.equal(arrow.x, 15);
  assert.equal(arrow.y, 5);
  assert.ok(Math.cos(arrow.front) < -.999);
});

test('3D replay holds position and avoids drawing a line across a tracking gap', () => {
  const course = createReplayCourse(samples, null, car, 100, 80, 1.5);
  const pose = replayPoseAt(course, .7);
  assert.equal(pose.gap, true);
  assert.equal(pose.x, .5);
  assert.ok(course.path.every(([from, to]) => to.t - from.t < .45));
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
    const arrow = replayFrontArrow(course, t);
    assert.ok(Math.hypot(arrow.x - x, arrow.y - y) < 3, `arrow at frame ${i}`);
  }
  assert.ok(Math.abs(course.beforeReference[36].x * 20 + 10 - drive[36].x) < 1e-8);
});

test('a prolonged tracking jump leaves a break in the path and no computed drift in the gap', () => {
  const drive = sampleDrive(circle).map((sample, i) => i >= 28 && i <= 45 ? { ...sample, x: sample.x + 60 } : sample);
  const course = createReplayCourse(drive, null, car, 250, 220, 3);
  const t = drive[35].t;
  assert.equal(course.referenceReadings.has(t), false);
  assert.equal(replayPoseAt(course, t).gap, true);
  assert.equal(replayFrontArrow(course, t), null);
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
    drawDriveReplay(ctx, course, .1, view, { yaw: 2, pitch: .8 });
    assert.ok(points.length > 30 && points.every(Number.isFinite));
    return points;
  }
  assert.notDeepEqual(render('onboard'), render('chase'));
  assert.notDeepEqual(render('orbit'), render('chase'));
});

test('the viewer uses the completed video clock and keeps playback when switching or closing views', async () => {
  const adjusted = sampleDrive(circle).map((sample, i) => {
    if (i < 29 || i > 47) return sample;
    return { ...sample, replayHeading: sample.replayHeading + 180, replayHeadingBefore: sample.replayHeading + 130 };
  });
  const course = createReplayCourse(adjusted, null, car, 250, 220, 3);
  let pendingFrame;
  const { createDriveReplayViewer, createReplayFootage } = runInNewContext(source + '\n({ createDriveReplayViewer, createReplayFootage });', {
    requestAnimationFrame(callback) { pendingFrame = callback; return 1; },
    cancelAnimationFrame() { pendingFrame = undefined; },
    setUiText(element, key) { element.textContent = key; },
    formatTimelineTime: String,
  });
  const control = () => ({
    dataset: {}, classList: { toggle() {} }, setPointerCapture() {},
    setAttribute(name, value) { this[name] = value; }, removeAttribute(name) { delete this[name]; },
  });
  const panel = control(), onboard = control(), chase = control(), play = control(), seek = control();
  const orbitButton = control(), orbitHelp = { id: 'replayOrbitHelp' };
  const original = control(), referenceOriginal = control(), corrected = control(), rotationComparison = control();
  const ideal = control();
  const jumpToCorrection = control();
  const canvas = { ...control(), width: 800, height: 450 };
  let marks = [];
  canvas.getContext = () => ({ canvas, beginPath() {}, closePath() {}, fill() {}, stroke() {},
    fillRect(x, y) { if (x === 0 && y === 0) marks = []; },
    moveTo(x, y) { marks.push(x, y); }, lineTo(x, y) { marks.push(x, y); } });
  const video = { currentTime: .2, duration: 4.1, paused: true, ended: false,
    playbackRate: 1, async play() { this.paused = false; }, pause() { this.paused = true; } };
  const sourceVideo = { ...video, duration: 3, readyState: 2 };
  const sourcePanel = { open: true };
  let sourceArrow;
  const footage = createReplayFootage({ panel: sourcePanel, video: sourceVideo, paint: arrow => { sourceArrow = arrow; } });

  const viewer = createDriveReplayViewer({ panel, canvas, onboard, chase, orbitButton, orbitHelp, original, referenceOriginal, corrected, ideal,
    rotationComparison, unchangedHeading: control(), jumpToCorrection, play, seek, timeLabel: control(),
    status: control(), video, driveStart: () => .9, footage });
  viewer.setCourse(() => course, 'blob:source');
  panel.open = true;
  panel.ontoggle();
  const openingView = [...marks];
  video.currentTime = .8;
  viewer.sync();
  assert.deepEqual(marks, openingView);
  assert.equal(Number(seek.max), 4.1);
  assert.equal(jumpToCorrection.hidden, false);
  jumpToCorrection.onclick();
  assert.equal(video.currentTime, .9 + adjusted[29].t);
  assert.equal(video.paused, true);

  await play.onclick();
  assert.equal(video.paused, false);
  video.currentTime = 2;
  pendingFrame();
  assert.equal(Number(seek.value), 2);
  assert.notDeepEqual(marks, openingView);
  onboard.onclick();
  assert.equal(onboard['aria-pressed'], 'true');
  assert.equal(chase['aria-pressed'], 'false');
  assert.equal(rotationComparison.hidden, false);
  assert.equal(referenceOriginal.hidden, false);
  assert.equal(ideal.hidden, false);
  assert.equal(corrected.textContent, 'replayAfterReference');
  const afterView = [...marks];
  const afterArrow = sourceArrow;
  assert.equal(sourceVideo.currentTime, 1.1);
  referenceOriginal.onclick();
  assert.equal(referenceOriginal['aria-pressed'], 'true');
  assert.equal(onboard['aria-pressed'], 'true');
  assert.notDeepEqual(marks, afterView);
  assert.equal(sourceArrow.x, afterArrow.x);
  assert.equal(sourceArrow.y, afterArrow.y);
  assert.ok(Math.cos(sourceArrow.front - afterArrow.front) < -.999);
  ideal.onclick();
  assert.equal(ideal['aria-pressed'], 'true');
  assert.equal(video.currentTime, 2);
  const beforeReferenceView = [...marks];
  original.onclick();
  assert.equal(original['aria-pressed'], 'true');
  assert.deepEqual(course.beforeReference.map(({ x, z, t }) => [x, z, t]), course.before.map(({ x, z, t }) => [x, z, t]));
  assert.notDeepEqual(marks, beforeReferenceView);
  corrected.onclick();
  assert.deepEqual(marks, afterView);
  assert.equal(video.currentTime, 2);
  orbitButton.onclick();
  assert.equal(orbitButton['aria-pressed'], 'true');
  assert.equal(orbitHelp.hidden, false);
  const orbitBefore = [...marks];
  canvas.onpointerdown({ pointerId: 3, button: 0, clientX: 100, clientY: 80 });
  canvas.onpointermove({ pointerId: 3, clientX: 140, clientY: 98 });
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
  assert.equal(pendingFrame, undefined);
  assert.equal(video.paused, false);
  assert.equal(sourceVideo.paused, true);
});
