import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from '../test-support/page-context.mjs';

const read = name => readFileSync(new URL('../src/' + name, import.meta.url), 'utf8');
const { matchCarRotation, refineFrontWithImageRotation, captureRotationPatch, driftAngleDelta } = runInNewContext(
  read('car-tracking.js') + read('car-rotation.js') + '\n({ matchCarRotation, refineFrontWithImageRotation, captureRotationPatch, driftAngleDelta });',
);

function roofTexture(x, y) {
  if (x ** 2 / 81 + y ** 2 / 29 > 1) return 0;
  return Math.round(128 + 31 * Math.sin(x * .8 + y * .6) + 31 * Math.sin(x * .3 - y * 1.2) +
    29 * Math.sin(x * 1.45 - y * .4) + 22 * Math.cos(x * .7 + y * 1.1));
}

function texture(degrees) {
  const theta = degrees * Math.PI / 180;
  const pixels = new Uint8Array(23 ** 2);
  for (let i = 0; i < pixels.length; i++) {
    const x = i % 23 - 11, y = Math.floor(i / 23) - 11;
    pixels[i] = roofTexture(x * Math.cos(theta) + y * Math.sin(theta), -x * Math.sin(theta) + y * Math.cos(theta));
  }
  return { pixels, count: pixels.filter(Boolean).length };
}

function compare(actual, baseline, patches = actual.map(texture)) {
  const observations = actual.map((_, index) => ({ t: index / 15, observation: {} }));
  const corrections = baseline.map(heading => ({ heading, travel: 0, angle: heading, inferred: false }));
  return refineFrontWithImageRotation(observations, corrections, patches);
}

test('rotation patches sample masked car texture in ground coordinates without copying the background', () => {
  const W = 40, H = 40, origin = 20;
  const frame = { W, H, scale: 1, p: new Uint8Array(W * H * 4) };
  const mask = { w: W, h: H, x: origin, y: origin, p: new Uint8Array(W * H), count: 0 };
  for (let i = 0; i < mask.p.length; i++) {
    const value = roofTexture(i % W - origin, Math.floor(i / W) - origin);
    mask.p[i] = Number(value > 0);
    mask.count += mask.p[i];
    frame.p.fill(value || 251, i * 4, i * 4 + 3);
  }
  const projection = { toImage: (x, y) => ({ x: x + origin, y: y + origin }) };
  const patch = captureRotationPatch(frame, mask, { x: 0, y: 0, length: 17 }, projection, 17);
  assert.ok(patch.count >= 32 && patch.count < mask.count);
  assert.ok(patch.pixels.every(value => value < 251));
});

test('image matching measures car rotation and rejects a texture with no directional features', () => {
  assert.ok(Math.abs(matchCarRotation(texture(-18), texture(6)) - 24) <= 6);
  const flat = { pixels: new Uint8Array(23 ** 2).fill(80), count: 23 ** 2 };
  assert.equal(matchCarRotation(flat, flat), null);
});

test('image rotation repairs a short reversed run only when both ends agree', () => {
  const actual = [0, 3, 9, 15, 21, 27, 33, 39];
  const baseline = actual.map((heading, i) => i >= 2 && i <= 4 ? heading - 180 : heading);
  const corrections = compare(actual, baseline);
  for (let i = 2; i <= 4; i++) {
    assert.equal(corrections[i].headingBeforeImageRotation, baseline[i]);
    assert.ok(Math.abs(driftAngleDelta(corrections[i].heading, actual[i])) <= 10);
  }
  const withoutEvidence = compare(actual, baseline, actual.map(() => null));
  assert.deepEqual(Array.from(withoutEvidence, entry => entry.heading), baseline);
  const noReturn = actual.map((heading, i) => i >= 2 ? heading - 180 : heading);
  assert.deepEqual(Array.from(compare(actual, noReturn), entry => entry.heading), noReturn);
});

test('image rotation leaves a fast, image-supported cutback intact', () => {
  const actual = [0, 3, 72, 88, 72, 52, 42, 24];
  const measured = matchCarRotation(texture(3), texture(72));
  assert.ok(measured !== null && Math.abs(measured - 69) <= 6);
  assert.deepEqual(Array.from(compare(actual, actual), entry => entry.heading), actual);
});
