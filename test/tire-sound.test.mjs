import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from '../test-support/page-context.mjs';
import { readPageScripts } from '../test-support/page-scripts.mjs';

const source = readPageScripts('engine-sound.js', 'tire-sound.js'), rate = 48000;
const page = (more = {}) => runInNewContext(source + '\n({ engineSoundWorks, tireSoundWorks, tireGrounds, readTireSlide, readMovingSlide })', more);
const power = (x, from, to) => Math.sqrt(x.slice(from * rate, to * rate).reduce((sum, v) => sum + v * v, 0) / ((to - from) * rate));
// Straight on at 60 km/h, with a slide of 45 degrees from the second second to the fourth.
const seconds = 5, slide = Float32Array.from({ length: seconds * 200 }, (_, i) => i % 2 ? 60 : i > 400 && i < 800 ? 45 : 2);
const silence = () => new Float32Array(rate * seconds);

test('tires are heard where the car slides, on every ground they can be chosen for', () => {
  const { engineSoundWorks, tireSoundWorks, tireGrounds } = page();
  const tires = tireSoundWorks(engineSoundWorks());
  assert.deepEqual([...tires.grounds], [...tireGrounds]);
  for (const ground of tireGrounds) {
    const ears = tires.make(silence(), rate, 'off', { ground, slide });
    assert.equal(ears.length, 2);
    for (const ear of ears) {
      assert.equal(ear.length, rate * seconds);
      assert.ok(ear.every(value => Number.isFinite(value) && Math.abs(value) < .99));
      const slid = power(ear, 2.3, 3.8), rolled = power(ear, .5, 1.8);
      // Asphalt is silent under tires that grip. Loose earth is heard a little.
      if (ground === 'asphalt') assert.ok(rolled < .001 * slid, `${rolled} ${slid}`);
      else assert.ok(rolled < .75 * slid && rolled > .02 * slid, `${rolled} ${slid}`);
    }
  }
});

test('the scream does not rustle: next to nothing of it lies above 5 kHz', () => {
  const { engineSoundWorks, tireSoundWorks } = page(), works = engineSoundWorks();
  const [ear] = tireSoundWorks(works).make(silence(), rate, 'off', { ground: 'asphalt', slide });
  const high = [works.biquad('high', rate, 5000), works.biquad('high', rate, 5000)];
  assert.ok(power(ear.map(v => high[1](high[0](v))), 2.3, 3.8) < .05 * power(ear, 2.3, 3.8));
});

test('a drive that hardly moves, and a very short one, hurt no ear', () => {
  const { engineSoundWorks, tireSoundWorks, tireGrounds } = page(), tires = tireSoundWorks(engineSoundWorks());
  for (const ground of tireGrounds) for (const kind of ['off', 'six']) for (const length of [.2, 2]) {
    for (const ear of tires.make(new Float32Array(rate * length), rate, kind, { ground, slide: new Float32Array(length * 200) })) {
      assert.ok(ear.every(value => Number.isFinite(value) && Math.abs(value) < .99));
    }
  }
});

// A motor that is worked hard all the way through.
function motor(length) {
  let seed = 7;
  return Float32Array.from({ length: rate * length }, (_, i) => { seed = seed * 16807 % 2147483647; return .15 * Math.sin(2 * Math.PI * 3300 * i / rate) + .1 * (seed / 2147483647 - .5); });
}

test('the six steps back while its tires scream on asphalt, and nothing clips', () => {
  const { engineSoundWorks, tireSoundWorks } = page(), works = engineSoundWorks(), tires = tireSoundWorks(works);
  // Below 160 Hz there is the engine alone: how loud it is while the car slides, against while it does not.
  const stepped = () => {
    const ears = tires.make(motor(seconds), rate, 'six', { ground: 'asphalt', slide }), low = [works.biquad('low', rate, 160), works.biquad('low', rate, 160)];
    for (const ear of ears) assert.ok(ear.every(value => Number.isFinite(value) && Math.abs(value) < .99));
    const deep = ears[0].map(v => low[1](low[0](v)));
    return power(deep, 2.4, 3.8) / power(deep, .6, 1.8);
  };
  const back = stepped();
  works.kinds.six.asphalt = { ...works.kinds.six.asphalt, duck: 0 };
  const stays = stepped();
  assert.ok(back < .93 * stays && back > .8 * stays, `${back} ${stays}`);
});

test('how the six sits with tires on asphalt is nothing to loose earth, nor to a rally car', () => {
  const { engineSoundWorks, tireSoundWorks } = page(), short = 1.5, sliding = slide.slice(600, 900);
  const walls = [];
  const made = change => {
    const works = engineSoundWorks(), { echoes } = works;
    // How many far walls each ear of the tires is given.
    works.echoes = (x, rate, side, far) => { walls.push(far?.length ?? 0); return echoes(x, rate, side, far); };
    const tires = tireSoundWorks(works);
    change(works.kinds);
    return [['six', 'gravel'], ['rally', 'asphalt'], ['six', 'asphalt']].map(([kind, ground]) => tires.make(motor(short), rate, kind, { ground, slide: sliding })[1]);
  };
  const [gravel, rally, asphalt] = made(() => {}), [gravelWithout, rallyWithout, asphaltWithout] = made(kinds => { delete kinds.six.asphalt; });
  // Only over asphalt are the tires in the wide yard of the six.
  assert.deepEqual(walls, [0, 0, 0, 0, 3, 3, 0, 0, 0, 0, 0, 0]);
  const same = (a, b) => a.every((v, i) => v === b[i]);
  assert.deepEqual([same(gravelWithout, gravel), same(rallyWithout, rally), same(asphaltWithout, asphalt)], [true, true, false]);
});

// The file a sound is written to, as one number.
const print = file => new Uint8Array(file).reduce((sum, byte) => Math.imul(sum ^ byte, 16777619) >>> 0, 2166136261);

// The car slides for a second and is caught.
test('loose earth sounds as it did before the scream on asphalt was made anew, under a rally car and alone', () => {
  const { engineSoundWorks, tireSoundWorks } = page(), works = engineSoundWorks(), tires = tireSoundWorks(works), short = 1.5, sliding = slide.slice(600, 900);
  assert.equal(print(works.wav(tires.make(motor(short), rate, 'rally', { ground: 'gravel', slide: sliding }), rate)), 316102675);
  assert.equal(print(works.wav(tires.make(new Float32Array(rate * short), rate, 'off', { ground: 'gravel', slide: sliding }), rate)), 3232275772);
});

test('a movie that only goes to loose earth for a while is heard on asphalt before it', () => {
  const { engineSoundWorks, tireSoundWorks } = page(), tires = tireSoundWorks(engineSoundWorks());
  const all = new Float32Array(seconds * 100), none = all.slice(), turn = Float32Array.from(all, (_, i) => i < 250 ? 0 : i < 300 ? (i - 250) / 50 : 1);
  all.fill(1);
  for (const kind of ['off', 'six']) {
    const make = more => tires.make(motor(seconds), rate, kind, { slide, ...more }).map(ear => ear.slice());
    const gravel = make({ ground: 'gravel' }), asphalt = make({ ground: 'asphalt' });
    const near = (a, b, from, to) => { let most = 0; for (let i = from * rate; i < to * rate; i++) most = Math.max(most, Math.abs(a[0][i] - b[0][i])); return most; };
    assert.ok(near(make({ ground: 'gravel', before: 'asphalt', come: all }), gravel, 0, seconds) < 1e-6);
    assert.ok(near(make({ ground: 'gravel', before: 'asphalt', come: none }), asphalt, 0, seconds) < 1e-6);
    // The whole is brought to one loudness at the end, so the parts are told by what they sound like: each has the shape of its own ground.
    const turned = make({ ground: 'gravel', before: 'asphalt', come: turn });
    const like = (a, b, from, to) => { let ab = 0, aa = 0, bb = 0; for (let i = from * rate; i < to * rate; i++) { ab += a[0][i] * b[0][i]; aa += a[0][i] ** 2; bb += b[0][i] ** 2; } return ab / Math.sqrt(aa * bb); };
    assert.ok(like(turned, asphalt, 2.1, 2.5) > .97 && like(turned, asphalt, 2.1, 2.5) > like(turned, gravel, 2.1, 2.5), kind);
    assert.ok(like(turned, gravel, 3, 4) > .97 && like(turned, gravel, 3, 4) > like(turned, asphalt, 3, 4), kind);
  }
});

test('the tires need nothing from the page, so that a worker can have them as text', () => {
  const { engineSoundWorks, tireSoundWorks } = page();
  const alone = runInNewContext(`(${tireSoundWorks})((${engineSoundWorks})())`, {});
  assert.equal(alone.make(silence(), rate, 'rally', { ground: 'gravel', slide }).length, 2);
});

test('the slide is told in the time of the video, and is none outside of the drive', () => {
  const asked = [];
  const { readTireSlide } = page({ replayDialAt: (_course, time, scale) => { asked.push([time, scale]); return { slip: 30, kmh: 50 }; } });
  const told = readTireSlide({ duration: 1, carScale: 2 }, 3, 1.5);
  assert.equal(told.length, 600);
  assert.deepEqual([...told.slice(298, 302)], [0, 0, 30, 50]);
  assert.deepEqual([...told.slice(500, 504)], [30, 50, 0, 0]);
  assert.deepEqual(asked[0], [0, 2]);
});

test('the slide under a moving camera is told between its pictures, and is none where the car was lost', () => {
  const { readMovingSlide } = page({ replayScaleKmh: (speed, mm) => speed * mm });
  const drive = [{ slip: 0, speed: 0 }, { slip: 20, speed: 40 }, null, { slip: 50, speed: 20 }];
  const told = readMovingSlide(drive, 10, 20, 2, .5, .05), at = f => [...told.slice(f * 2, f * 2 + 2)].map(v => Math.round(v * 100) / 100);
  assert.equal(told.length, 100);
  // Before the first picture, on it, halfway to the next, where nothing was found, on the last, and after it.
  assert.deepEqual([4, 5, 10, 25, 35, 46].map(at), [[0, 0], [0, 0], [10, 2], [0, 0], [50, 2], [0, 0]]);
});
