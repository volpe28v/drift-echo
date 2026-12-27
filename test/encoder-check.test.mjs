import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canEncodeVideo } from 'mediabunny';
import { canEncodeSoon } from '../src/encoder-check.mjs';

const options = { width: 1280, height: 720, bitrate: 8000000, frameRate: 30, latencyMode: 'quality' };

// A phone whose answers are given here, asked through Mediabunny itself, which remembers them.
async function onPhone(answers, run) {
  const asked = [], waited = [], before = globalThis.VideoEncoder;
  globalThis.VideoEncoder = class { static async isConfigSupported(config) { asked.push(config); return { supported: answers.length > 1 ? answers.shift() : answers[0] }; } };
  try {
    return { result: await run(async time => { waited.push(time); }), asked, waited };
  } finally {
    if (before) globalThis.VideoEncoder = before;
    else delete globalThis.VideoEncoder;
  }
}

test('a phone that has no encoder for a moment is asked again, and the movie is made', async () => {
  const { result, asked, waited } = await onPhone([false, false, true], wait => canEncodeSoon(canEncodeVideo, options, wait));
  assert.equal(result, true);
  assert.equal(asked.length, 3);
  assert.equal(waited.length, 2);
  assert.ok(asked.every(({ width, height, bitrate, codec }) => width === 1280 && height === 720 && options.bitrate - bitrate < 1000 && codec === asked[0].codec));
});

test('a no from an earlier try is not held against the next one', async () => {
  const { result, asked } = await onPhone([false], wait => canEncodeSoon(canEncodeVideo, options, wait));
  assert.equal(result, false);
  assert.equal(asked.length, 5);
  assert.equal((await onPhone([true], wait => canEncodeSoon(canEncodeVideo, options, wait))).result, true);
});

test('a browser without any encoder is told so at once', async () => {
  const waited = [];
  assert.equal(await canEncodeSoon(canEncodeVideo, options, async time => { waited.push(time); }), false);
  assert.deepEqual(waited, []);
});
