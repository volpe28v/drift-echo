import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { readPageScripts } from '../test-support/page-scripts.mjs';

const source = readPageScripts('engine-sound.js');
const page = (more = {}) => runInNewContext(source + '\n({ engineSoundWorks, engineSounds, createEngineVoice })', { URL: { createObjectURL: blob => `blob:${blob.made ??= ++count}`, revokeObjectURL: url => gone.push(url) }, Blob: class { constructor(parts) { this.parts = parts; } }, console: { warn() {} }, ...more });
let count = 0, gone = [];

// A motor that is worked hard from the first second to the third, and rests before and after.
const rate = 48000, seconds = 5;
function motor() {
  let seed = 7;
  return Float32Array.from({ length: rate * seconds }, (_, i) => {
    const t = i / rate, load = t > 1 && t < 3 ? 1 : .08;
    seed = seed * 16807 % 2147483647;
    return load * (.15 * Math.sin(2 * Math.PI * 3300 * t) + .1 * (seed / 2147483647 - .5));
  });
}
const power = (x, from, to) => Math.sqrt(x.slice(from * rate, to * rate).reduce((sum, v) => sum + v * v, 0) / ((to - from) * rate));

test('the engine is heard where the motor works, and fits in a file', () => {
  for (const kind of page().engineSounds) heard(kind);
});
function heard(kind) {
  const works = page().engineSoundWorks(), filmed = motor(), ears = works.make(filmed.slice(), rate, kind);
  assert.equal(ears.length, 2);
  for (const ear of ears) {
    assert.equal(ear.length, filmed.length);
    assert.ok(ear.every(value => Number.isFinite(value) && Math.abs(value) < .99));
    assert.ok(power(ear, 1.5, 2.8) > 1.8 * power(ear, 4, 4.9), `${power(ear, 1.5, 2.8)} ${power(ear, 4, 4.9)}`);
  }
  const file = new DataView(works.wav(ears, rate));
  assert.equal(file.byteLength, 44 + filmed.length * 4);
  assert.equal(file.getUint32(24, true), rate);
  assert.equal(file.getInt16(44 + rate * 2 * 4, true), Math.trunc(ears[0][rate * 2] * 32767));
}

test('a rally car fires shots into its exhaust when the driver lifts, and not while it is driven', () => {
  const works = page().engineSoundWorks();
  works.kinds.quiet = { ...works.kinds.rally, shots: null };
  // Worked from .3 to 1.2 seconds, and lifted.
  const filmed = Float32Array.from({ length: rate * 2.2 }, (_, i) => { const t = i / rate; return (t > .3 && t < 1.2 ? 1 : .08) * (.15 * Math.sin(2 * Math.PI * 3300 * t) + .1 * Math.sin(i * i % 977)); });
  const [rally, quiet] = ['rally', 'quiet'].map(kind => works.make(filmed.slice(), rate, kind)[0]);
  // Set against how loud each is under power, as both are brought to the same loudness.
  const lifted = ear => power(ear, 1.25, 1.6) / power(ear, .5, .75);
  assert.ok(lifted(rally) > 1.4 * lifted(quiet), `${lifted(rally)} with shots, ${lifted(quiet)} without`);
});

test('silence and a very short sound make no noise that hurts', () => {
  const works = page().engineSoundWorks();
  for (const kind of page().engineSounds) for (const length of [rate / 5, rate * 2]) for (const ear of works.make(new Float32Array(length), rate, kind)) {
    assert.ok(ear.every(value => Number.isFinite(value) && Math.abs(value) < .99));
  }
});

test('the works need nothing from the page, so that a worker can have them as text', () => {
  const { engineSoundWorks, engineSounds } = page();
  const alone = runInNewContext(`(${engineSoundWorks})()`, {});
  assert.deepEqual(Object.keys(alone.kinds), [...engineSounds]);
  for (const kind of engineSounds) assert.equal(alone.make(motor(), rate, kind).length, 2);
});

function garage({ read = async () => new Float32Array(9), work } = {}) {
  const told = [], works = [], listeners = [];
  const clock = {
    duration: 20, paused: true, playbackRate: 1, currentTime: 0, plays: 0, source: 'blob:filmed',
    set src(url) { this.source = url; this.currentTime = 0; this.playbackRate = 1; this.paused = true; },
    addEventListener: (_name, done) => listeners.push(done),
    play() { this.plays++; this.paused = false; return Promise.resolve(); },
  };
  const voice = page().createEngineVoice({ clock, tell: word => told.push(word), read,
    work: work ?? ((_filmed, kind, tires) => new Promise((resolve, reject) => works.push({ kind, tires, resolve: () => resolve(new ArrayBuffer(4)), reject }))) });
  return { clock, voice, told, works, loaded: () => listeners.splice(0).forEach(done => done()) };
}
const settle = () => new Promise(resolve => setTimeout(resolve, 0));

test('the engine takes the place of the filmed sound at the same moment and pace, and gives it back', async () => {
  const { clock, voice, told, works, loaded } = garage();
  voice.show({}, 'blob:filmed');
  Object.assign(clock, { currentTime: 7.5, playbackRate: .5, paused: false });
  const choosing = voice.choose('six');
  await settle();
  // Until it is made the drive goes on as it was.
  assert.deepEqual([clock.source, clock.paused, voice.url, told.at(-1)], ['blob:filmed', false, null, 'replayEngineMaking']);
  works[0].resolve();
  await choosing;
  loaded();
  assert.equal(clock.source, voice.url);
  assert.deepEqual([clock.currentTime, clock.playbackRate, clock.paused, told.at(-1)], [7.5, .5, false, null]);
  clock.currentTime = 9;
  await voice.choose('off');
  assert.deepEqual([clock.source, clock.currentTime, clock.playbackRate, voice.url], ['blob:filmed', 9, .5, null]);
  // Turned on again it is the same sound, and no work.
  await voice.choose('six');
  assert.equal(works.length, 1);
  assert.equal(clock.source, voice.url);
});

test('an engine made for a drive that is gone, or turned off meanwhile, is never heard', async () => {
  const { clock, voice, works } = garage();
  voice.show({}, 'blob:filmed');
  const first = voice.choose('six');
  await settle();
  clock.src = 'blob:other';
  const second = voice.show({}, 'blob:other');
  await settle();
  works[0].resolve();
  await first;
  assert.equal(clock.source, 'blob:other');
  await voice.choose('off');
  works[1].resolve();
  await second;
  assert.deepEqual([clock.source, voice.url], ['blob:other', null]);
});

test('a drive without sound, or an engine that fails, is told and leaves the filmed sound', async () => {
  const mute = garage({ read: async () => null });
  mute.voice.show({}, 'blob:filmed');
  await mute.voice.choose('six');
  assert.deepEqual([mute.told.at(-1), mute.clock.source], ['replayEngineNone', 'blob:filmed']);
  let tries = 0;
  const broken = garage({ work: async () => { if (++tries === 1) throw new Error('no'); return new ArrayBuffer(4); } });
  broken.voice.show({}, 'blob:filmed');
  await broken.voice.choose('six');
  assert.deepEqual([broken.told.at(-1), broken.clock.source], ['replayEngineFailed', 'blob:filmed']);
  // Another try is another chance.
  await broken.voice.choose('off');
  await broken.voice.choose('six');
  assert.equal(broken.clock.source, broken.voice.url);
  await broken.voice.choose('an engine of a later version');
  assert.equal(broken.voice.kind, 'off');
});

test('tires are chosen apart from the engine, and both are made as one sound', async () => {
  const { clock, voice, works } = garage(), slide = new Float32Array(4);
  voice.show({}, 'blob:filmed', () => slide);
  // Both at once, as an edit brings them: only the sound that is wanted in the end is worked on.
  const engine = voice.choose('six'), tires = voice.chooseTires('asphalt');
  await settle();
  assert.deepEqual(works.map(({ kind, tires: { ground } }) => [kind, ground]), [['six', 'asphalt']]);
  assert.equal(works[0].tires.slide, slide);
  works[0].resolve();
  await Promise.all([engine, tires]);
  assert.deepEqual([voice.on, clock.source], [true, voice.url]);
  // On another ground it is another sound, and until then the filmed one.
  const gravel = voice.chooseTires('gravel');
  assert.equal(voice.url, null);
  await settle();
  works[1].resolve();
  await gravel;
  assert.equal(clock.source, voice.url);
  await Promise.all([voice.choose('off'), voice.chooseTires('a ground of a later version')]);
  assert.deepEqual([voice.ground, voice.on, clock.source], ['off', false, 'blob:filmed']);
});

test('a drive without sound has tires but no engine', async () => {
  const { clock, voice, told, works } = garage({ read: async () => null });
  voice.show(null, 'blob:silent', () => new Float32Array(4));
  const alone = voice.chooseTires('asphalt');
  await settle();
  works[0].resolve();
  await alone;
  assert.deepEqual([works[0].kind, told.at(-1), clock.source], ['off', null, voice.url]);
  const both = voice.choose('six');
  await settle();
  works[1].resolve();
  await both;
  assert.deepEqual([works[1].kind, told.at(-1), clock.source], ['off', 'replayEngineNone', voice.url]);
});
