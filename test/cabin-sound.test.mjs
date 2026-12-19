import assert from 'node:assert/strict';
import test from 'node:test';
import { createCabinSound } from '../src/cabin-sound.mjs';

const rate = 48000;
const cut = { start: 1, end: 3 };
const tone = (frequency, level = .2, seconds = 4) =>
  Float32Array.from({ length: rate * seconds }, (_, i) => level * Math.sin(2 * Math.PI * frequency * i / rate));
const loudness = (sound, from, to) =>
  Math.sqrt(sound.slice(from * rate, to * rate).reduce((sum, value) => sum + value * value, 0) / ((to - from) * rate));

function ride(sounds, blockSize = 1024, cuts = [cut]) {
  const results = sounds.map(sound => sound.slice());
  const cabin = createCabinSound(rate, results.length, cuts);
  for (let i = 0; i < results[0].length; i += blockSize) {
    cabin.process(results.map(result => result.subarray(i, i + blockSize)), i / rate);
  }
  return results;
}

test('the cabin sound brings the motor forward only during the onboard cut', () => {
  const gain = frequency => {
    const before = tone(frequency, .1), [after] = ride([before]);
    assert.deepEqual(after.slice(0, .97 * rate), before.slice(0, .97 * rate));
    assert.deepEqual(after.slice(3.03 * rate), before.slice(3.03 * rate));
    return 20 * Math.log10(loudness(after, 1.2, 2.8) / loudness(before, 1.2, 2.8));
  };
  const hum = gain(120), motor = gain(1400), whine = gain(5000), hiss = gain(14000);
  assert.ok(motor > 7 && motor < 12, `motor ${motor}`);
  assert.ok(hum < -1 && hum > -5, `hum ${hum}`);
  assert.ok(whine > -3 && whine < motor - 5, `whine ${whine}`);
  assert.ok(hiss < -3 && hiss > -8, `hiss ${hiss}`);
});

test('the cabin sound has no clicks or clipping and does not depend on the block size', () => {
  const loud = tone(1400, .95);
  const [limited] = ride([loud]);
  assert.ok(limited.every(value => Math.abs(value) <= 1));
  assert.deepEqual(ride([loud], 777)[0], limited);
  // This tone is at its peak when the cut starts, where a sudden switch would be heard.
  const steady = tone(1000.25, .3), [switched] = ride([steady]);
  const steepest = sound => sound.reduce((most, value, i) => i ? Math.max(most, Math.abs(value - sound[i - 1])) : 0, 0);
  assert.ok(steepest(switched) < steepest(steady) * 3.5);
});

test('the cabin sound keeps the channels apart', () => {
  const [left, right] = ride([tone(200), new Float32Array(rate * 4)]);
  assert.ok(loudness(left, 1.2, 2.8) > .1);
  assert.ok(right.every(value => value === 0));
});
