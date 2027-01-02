import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from '../test-support/page-context.mjs';
import { pageScripts, readPageScripts } from '../test-support/page-scripts.mjs';

const source = readPageScripts(...pageScripts.filter(name => !['i18n.js', 'drift-dna.js'].includes(name)));
const { replayDroneReadings, paintReplayDroneView, replayCameraAt, aimReplayCamera, replayScaleKmh } =
  runInNewContext(`${source}\n({ replayDroneReadings, paintReplayDroneView, replayCameraAt, aimReplayCamera, replayScaleKmh })`, { Math });

// Two lengths a second to the right along the middle of the mat.
const course = { duration: 4, lengthMm: 155, carScale: 1, paint: [],
  points: Array.from({ length: 41 }, (_, i) => ({ t: i / 10, x: i / 5 - 4, z: 0, heading: 0 })) };
const seen = (eye, target) => replayCameraAt(course, 2, 'placed', aimReplayCamera(eye, target, .8), 1, null, 640, 360);

test('the drone reads its height and distance as beside a real car, and where its lens looks', () => {
  const metres = 155 * .028, up = 2;
  const north = replayDroneReadings(course, 2, seen([0, up, 5], [0, 0, 0]), 1);
  assert.ok(Math.abs(north.height - up * metres) < 1e-6);
  assert.ok(Math.abs(north.distance - Math.hypot(5, up - .15) * metres) < 1e-6);
  assert.equal(north.toward, 'N');
  assert.ok(north.pitch < 0);
  assert.ok(Math.abs(north.kmh - replayScaleKmh(2, 155)) < .1);
  for (const [eye, toward] of [[[-5, up, 0], 'E'], [[0, up, -5], 'S'], [[5, up, 0], 'W'], [[5, up, 5], 'NW']]) {
    assert.equal(replayDroneReadings(course, 2, seen(eye, [0, 0, 0]), 1).toward, toward);
  }
});

test('the drone shows its numbers on the picture, and nothing of them before the lens has left the footage', () => {
  const texts = [], pen = new Proxy({ canvas: { width: 640, height: 360 }, fillText: text => texts.push(text) }, {
    get: (own, key) => own[key] ?? (() => {}), set: () => true });
  const view = seen([0, 2, 5], [0, 0, 0]);
  paintReplayDroneView(pen, course, 2, view, 1, 0);
  assert.equal(texts.length, 0);
  paintReplayDroneView(pen, course, 2, view, 1);
  for (const wanted of ['000° N', 'ALT', '8.7m', 'DIST', 'CAM']) assert.ok(texts.includes(wanted), `${wanted} in ${texts}`);
  assert.ok(texts.some(text => /^\d+ km\/h$/.test(text)));
});
