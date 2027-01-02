import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from '../test-support/page-context.mjs';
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

// The pedal held to the floor, as `analyse` would tell it.
const floored = frames => ({ load: new Float32Array(frames).fill(1.1), line: new Float32Array(frames).fill(3000), weight: new Float32Array(frames), parked: new Float32Array(frames) });

test('the six is held at its top, where the spark is cut again and again and the revs bounce', () => {
  const works = page().engineSoundWorks(), { six, rally } = works.kinds, frames = 400, control = works.drive(floored(frames), six);
  const cuts = []; for (let f = 1; f < frames; f++) if (control.cut[f] === 2 && control.cut[f - 1] !== 2) cuts.push(f);
  assert.ok(cuts.length >= 15, `${cuts.length} cuts`);
  // One gear is changed, three seconds in, and the next would be twelve seconds on. Until it the revs stay within a few
  // hundred of the top, and each cut sends them down.
  assert.deepEqual([...control.shifts], [300]);
  const top = [...control.revs.slice(120, 300)];
  assert.ok(Math.max(...top) < six.high + 100 && Math.min(...top) > six.high - 500, `${Math.min(...top)} ${Math.max(...top)}`);
  for (const f of cuts.filter(f => f > 120 && f + 3 < 300)) assert.ok(control.revs[f + 3] < control.revs[f - 1], `cut at ${f}`);
  // A rally car changes up instead.
  const other = works.drive(floored(frames), rally);
  assert.ok(!other.cut.includes(2) && other.shifts.length > 1);
  // What is heard is chopped: a cylinder without its spark is weaker than one that is only left to itself.
  const heard = p => { const dry = works.synthesise(control, p, rate, frames * 480); let sum = 0, count = 0; for (let i = 120 * 480; i < dry.length; i++) if (control.cut[i / 480 | 0] === 2) { sum += dry[i] ** 2; count++; } return Math.sqrt(sum / count); };
  const chopped = heard(six), left = heard({ ...six, limiter: { ...six.limiter, push: .3 } });
  assert.ok(chopped < .9 * left, `${chopped} ${left}`);
});

// The file a sound is written to, as one number.
const print = file => new Uint8Array(file).reduce((sum, byte) => Math.imul(sum ^ byte, 16777619) >>> 0, 2166136261);

test('the rally car sounds as it did before the six was made a drift car', () => {
  const works = page().engineSoundWorks();
  const filmed = Float32Array.from({ length: rate * 2.2 }, (_, i) => { const t = i / rate; return (t > .3 && t < 1.2 ? 1 : .08) * (.15 * Math.sin(2 * Math.PI * 3300 * t) + .1 * Math.sin(i * i % 977)); });
  assert.equal(print(works.wav(works.make(filmed, rate, 'rally'), rate)), 2267298202);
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

test('a movie that comes to another ground has a sound of its own, and the garage keeps its one', async () => {
  const { clock, voice, works } = garage(), come = new Float32Array(3), asked = [];
  voice.show({}, 'blob:filmed', () => new Float32Array(4));
  const worn = voice.chooseTires('gravel');
  await settle();
  works[0].resolve();
  await worn;
  const url = voice.url, turned = voice.turning({ before: 'asphalt', come: length => { asked.push(length); return come; } });
  await settle();
  const { ground, before, come: told } = works[1].tires;
  assert.deepEqual([ground, before, told === come, asked], ['gravel', 'asphalt', true, [20]]);
  works[1].resolve();
  assert.ok((await turned).blob);
  assert.deepEqual([voice.url, clock.source], [url, url]);
  assert.ok(!('before' in works[0].tires));
});

test('a movie that leaves the filmed floor for a track of earth is given the sound that turns with it, and no other movie is', async () => {
  const page = readFileSync(new URL('../src/drift-dna.js', import.meta.url), 'utf8'), from = page.indexOf('async function makeReplayVideo('), make = page.slice(from, page.indexOf('\n}\n', from) + 2);
  const course = {}, heard = [], asked = [];
  const session = { frames: () => ({ next: async () => ({ value: { canvas: {} } }), return: async () => {} }), addFrame: async () => {}, finish: async () => 'movie', close: async () => {}, sourceStart: 0 };
  const canvas = () => ({ getContext: () => ({ drawImage() {}, save() {}, restore() {} }) });
  const engineVoice = { on: true, ground: 'gravel', ready: async () => ({ blob: 'plain' }), turning: async given => { asked.push(given); return { blob: 'turning' }; } };
  const world = { keptDrive: null, activeEdit: { file: 'file' }, replayMaking: false, replayVideoSource: null, replayVideo: null, outputSourceStart: .5, introFade: 1, console, setTimeout, engineVoice, v: { videoWidth: 1280, videoHeight: 720 },
    $: () => ({}), setUiText() {}, forgetReplayVideo() {}, outputVideo: { pause() {} }, replayClock: { pause() {} }, document: { createElement: canvas }, loadCardWordmark: async () => {}, garage: { readyPaints: async () => {} },
    createOutputIntro: () => ({}), appendIntro: async () => {}, appendEndCard: async () => {}, createEndLine() {}, releaseCanvas() {}, movieFailureText: error => { throw error; }, movieFailure() {},
    driveReplayViewer: { duration: .1, course, drawShiftTo: () => ({}) }, readPlaceShare: (...given) => given,
    DriftAudio: { openFrameExport: async () => session, openCanvasExport: async () => session, encodeSound: async blob => { heard.push(blob); return blob; }, addOriginalAudio: async video => video } };
  const movie = runInNewContext(`${make}\nmakeReplayVideo`, world);
  for (const [shift, ground, blob] of [[{ place: true }, 'gravel', 'turning'], [{ place: true }, 'asphalt', 'plain'], [{}, 'gravel', 'plain'], [{ footage: false }, 'gravel', 'plain']]) {
    engineVoice.ground = ground;
    await movie(shift);
    assert.equal(heard.at(-1), blob, `${JSON.stringify(shift)} ${ground}`);
  }
  assert.equal(asked.length, 1);
  assert.equal(asked[0].before, 'asphalt');
  // It turns when the picture does: by the same course, from where the drive starts in the video.
  const told = asked[0].come(20);
  assert.deepEqual([told[0] === course, told[1], told[2]], [true, 20, .5]);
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

test('the page tells the studio the sound of the garage as it is at the time it asks', () => {
  const page = readFileSync(new URL('../src/drift-dna.js', import.meta.url), 'utf8'), [, given] = page.match(/\n  source: (\(\) => \(\{ url: replayClockUrl.*?\}\)), pauseOutput/);
  const engineVoice = { url: 'blob:asphalt' };
  const { engine } = runInNewContext(given, { replayClockUrl: 'blob:drive', outputSourceStart: 0, keptDrive: null, engineVoice })();
  assert.equal(engine(), 'blob:asphalt');
  engineVoice.url = null;
  assert.equal(engine(), null);
});
