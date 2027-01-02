import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from '../test-support/page-context.mjs';
import { readPageScripts } from '../test-support/page-scripts.mjs';

const page = () => runInNewContext(readPageScripts('medley.js') + '\n({ createMedley, drawMedleyPlace, medleyTimes })', { console: { warn() {} } });
// What was asked for and is settled by now has gone on. Nothing here waits for a time.
const settled = async () => { for (let i = 0; i < 12; i++) await null; };

// A medley on a stage that only notes what it is asked for, and on a clock that the test turns.
// `broken` are the drives that cannot be read, and `slow` keeps a drive from being ready until the test says so.
function setUp({ places = ['walk', 'sofa', 'monitor', 'drone'], random = () => 0, broken = new Set(), slow = false, play = async () => {}, cuts } = {}) {
  const { createMedley, medleyTimes } = page();
  const log = [], shown = [], looked = [], timers = new Set(), clock = { time: 0, duration: 10 }, waiting = [];
  let now = 0, closed = 0, title = null, controls = null, curtain = null, running = false;
  const medley = createMedley({ places, random, later(run, ms) {
    const timer = { at: now + ms, run };
    timers.add(timer);
    return () => timers.delete(timer);
  }, stage: {
    async show(ride, place, still) {
      log.push(`read ${ride.id}`);
      if (slow) await new Promise(go => waiting.push(go));
      if (broken.has(ride.id)) { if (ride.id.startsWith('throws')) throw new Error('broken'); return false; }
      if (!still()) return false;
      clock.time = 0;
      shown.push([ride.id, place]);
      return true;
    },
    look(place) { looked.push(place); },
    ...cuts && { cuts },
    play() { running = true; log.push('play'); return play(); },
    pause() { running = false; },
    clock: () => clock,
    curtain(down) { curtain = down; },
    title(ride) { title = ride?.id ?? null; },
    controls(on, held) { controls = [on, held]; },
    close() { closed++; },
  } });
  async function pass(ms) {
    for (const end = now + ms; ;) {
      const next = [...timers].filter(({ at }) => at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) { now = end; break; }
      now = next.at;
      timers.delete(next);
      next.run();
      await settled();
    }
  }
  // The drive comes to its end by itself, and the next one is shown.
  async function playOut() {
    clock.time = clock.duration - .3;
    medley.tick();
    await pass(medleyTimes.fade);
    await pass(medleyTimes.fade);
  }
  const start = async (...ids) => { const began = medley.start(ids.map(id => ({ id }))); await settled(); return began; };
  return { medley, medleyTimes, start, pass, playOut, clock, shown, looked, log, timers, waiting, broken, ids: () => shown.map(([id]) => id),
    get closed() { return closed; }, get title() { return title; }, get controls() { return controls; }, get curtain() { return curtain; }, get running() { return running; } };
}

test('a medley goes from the newest drive to the oldest and starts over, and one drive alone is repeated', async () => {
  const many = setUp();
  assert.equal(await many.start('new', 'middle', 'old'), true);
  for (let i = 0; i < 4; i++) await many.playOut();
  assert.deepEqual(many.ids(), ['new', 'middle', 'old', 'new', 'middle']);
  const one = setUp();
  await one.start('only');
  for (let i = 0; i < 3; i++) await one.playOut();
  assert.deepEqual(one.shown, [['only', 'walk'], ['only', 'sofa'], ['only', 'walk'], ['only', 'sofa']]);
  assert.equal(await setUp().start(), false);
});

test('a place is drawn from all there are but the last one of that drive, and the last is taken where it is the only one', () => {
  const { drawMedleyPlace } = page();
  const drawn = (places, last) => [0, .3, .6, .999, 1].map(share => drawMedleyPlace(places, last, () => share));
  assert.deepEqual(drawn(['sofa'], undefined), Array(5).fill('sofa'));
  assert.deepEqual(drawn(['sofa'], 'sofa'), Array(5).fill('sofa'));
  assert.deepEqual(drawn(['sofa', 'drone'], undefined), ['sofa', 'sofa', 'drone', 'drone', 'drone']);
  assert.deepEqual(drawn(['sofa', 'drone'], 'sofa'), Array(5).fill('drone'));
  assert.deepEqual(new Set(drawn(['walk', 'sofa', 'monitor', 'drone'], undefined)), new Set(['walk', 'sofa', 'monitor', 'drone']));
  assert.deepEqual(new Set(drawn(['walk', 'sofa', 'monitor', 'drone'], 'monitor')), new Set(['walk', 'sofa', 'drone']));
});

test('each drive remembers where it last began, also when the medley is started again', async () => {
  // A throw of zero takes the first place that is allowed.
  const { medley, start, playOut, shown } = setUp();
  await start('a', 'b');
  for (let i = 0; i < 3; i++) await playOut();
  assert.deepEqual(shown, [['a', 'walk'], ['b', 'walk'], ['a', 'sofa'], ['b', 'sofa']]);
  medley.end();
  await start('b');
  assert.deepEqual(shown.at(-1), ['b', 'walk']);
});

// Lets the drive run from where it is to `to`, telling its time four times a second, and notes when it was watched from elsewhere.
function runTo(it, to) {
  const from = it.looked.length, cuts = [];
  for (; it.clock.time < to; it.clock.time += .25) {
    const before = it.looked.length;
    it.medley.tick();
    if (it.looked.length > before) cuts.push(it.clock.time);
  }
  return { cuts, places: it.looked.slice(from) };
}

test('while a drive runs it is watched from one place after another, each for seven to eleven seconds', async () => {
  for (const [share, stay] of [[0, 7], [.5, 9], [1, 11]]) {
    const it = setUp({ random: () => share });
    it.clock.duration = 60;
    await it.start('a');
    await it.pass(it.medleyTimes.fade);
    const { cuts, places } = runTo(it, 50);
    assert.deepEqual(cuts, [1, 2, 3, 4, 5, 6, 7].map(n => n * stay).filter(time => time < 50));
    // Never the same place twice running. The drive is not read or begun again for it.
    [it.shown[0][1], ...places].reduce((last, next) => { assert.notEqual(next, last); return next; });
    assert.deepEqual([it.ids(), it.log.filter(word => word === 'play').length], [['a'], 1]);
  }
  // Over a long drive with throws of all kinds every place has its turn.
  let seed = 1;
  const long = setUp({ random: () => (seed = seed * 16807 % 2147483647) / 2147483647 });
  long.clock.duration = 400;
  await long.start('a');
  await long.pass(long.medleyTimes.fade);
  const { cuts, places } = runTo(long, 390), stays = cuts.map((time, i) => time - (cuts[i - 1] ?? 0));
  assert.ok(stays.every(stay => stay >= 6.75 && stay <= 11.25), stays.join());
  assert.ok(new Set(stays).size > 3);
  assert.deepEqual(new Set(places), new Set(['walk', 'sofa', 'monitor', 'drone']));
});

test('the film is drawn four times in ten where it can be, and the other places share the rest', () => {
  const { drawMedleyPlace } = page(), places = ['walk', 'sofa', 'monitor', 'drone', 'cinema'], drawn = (last, of = places) => {
    const count = {};
    for (let i = 0; i < 1000; i++) { const place = drawMedleyPlace(of, last, () => i / 1000); count[place] = (count[place] ?? 0) + 1; }
    return count;
  };
  const first = drawn(undefined), after = drawn('walk');
  for (const { cinema, ...others } of [first, after]) {
    assert.ok(Math.abs(cinema - 400) < 3, String(cinema));
    const shares = Object.values(others);
    assert.ok(Math.max(...shares) - Math.min(...shares) < 4, shares.join());
  }
  assert.deepEqual([Object.keys(first).length, after.walk], [5, undefined]);
  // Never twice running, and where there is none the draw is the one it was.
  assert.deepEqual(drawn('cinema'), { walk: 250, sofa: 250, monitor: 250, drone: 250 });
  assert.deepEqual(drawn('walk', ['walk', 'cinema']), { cinema: 1000 });
});

test('the film is left at a cut of its own, and come to where the next of them is not near', async () => {
  const film = [2.4, 6.2, 8.9, 12.4, 15.1, 20, 21.8, 24.6, 33, 37.5, 41], cuts = place => place === 'cinema' ? film : [];
  let seed = 7, left = 0;
  for (let round = 0; round < 60; round++) {
    const it = setUp({ places: ['walk', 'sofa', 'monitor', 'drone', 'cinema'], cuts, random: () => (seed = seed * 16807 % 2147483647) / 2147483647 });
    it.clock.duration = 50;
    it.clock.time = 0;
    await it.start('a');
    await it.pass(it.medleyTimes.fade);
    it.clock.time = round % 5 * .05;
    const from = it.shown[0][1], { cuts: times, places } = runTo(it, 47);
    [from, ...places].forEach((place, i) => {
      const began = times[i - 1] ?? 0, until = times[i];
      if (until === undefined) return;
      assert.ok(until - began > 6.7 && until - began < 11.3, `${place} from ${began} to ${until}`);
      if (i && place === 'cinema') assert.ok(!film.some(at => at > began + .25 && at - began < 1.25), `come to at ${began}`);
      if (place !== 'cinema') return;
      left++;
      // Before its cut, and not after it. Where it has none in that time, it is left well within a long picture.
      const next = film.find(at => at >= until), last = film.findLast(at => at < until) ?? 0;
      assert.ok(next - until <= .3 + 1e-9 || until - last > 3 || until - began > 10.9, `left at ${until}, its cuts are at ${last} and ${next}`);
      if (film.some(at => at - .3 >= began + 7 && at - .3 <= began + 11)) assert.ok(next - until <= .3 + 1e-9, `left at ${until}`);
    });
  }
  assert.ok(left > 30, String(left));
});

test('the place stays while a drive gets light and over its last three seconds, and where there is no other', async () => {
  const fading = setUp();
  fading.clock.duration = 60;
  await fading.start('a');
  fading.clock.time = 20;
  fading.medley.tick();
  assert.deepEqual([fading.medley.phase, fading.looked], ['coming', []]);
  await fading.pass(fading.medleyTimes.fade);
  fading.medley.tick();
  assert.equal(fading.looked.length, 1);
  // A stay of seven seconds ends just inside the last three of a drive of ten, and just before those of a longer one.
  for (const [duration, cuts] of [[6, []], [10, []], [10.5, [7]], [17, [7]], [17.5, [7, 14]]]) {
    const it = setUp();
    it.clock.duration = duration;
    await it.start('a');
    await it.pass(it.medleyTimes.fade);
    assert.deepEqual(runTo(it, duration - .8).cuts, cuts, `a drive of ${duration} seconds`);
  }
  const only = setUp({ places: ['sofa'] });
  only.clock.duration = 60;
  await only.start('a');
  await only.pass(only.medleyTimes.fade);
  assert.deepEqual(runTo(only, 50).places, []);
});

test('the stay is counted by the drive: not while it is held or the page is hidden, and anew for the next drive', async () => {
  const it = setUp();
  it.clock.duration = 60;
  await it.start('a', 'b');
  await it.pass(it.medleyTimes.fade);
  runTo(it, 6);
  for (const [stop, go] of [['hold', 'resume'], ['hide', 'back']]) {
    it.medley[stop]();
    await it.pass(600000);
    it.medley.tick();
    it.medley[go]();
    it.medley.tick();
    assert.deepEqual(it.looked, []);
  }
  // Even if the time is told late, past the end of the stay, nothing changes for someone who stopped it.
  it.clock.time = 8;
  it.medley.hold(); it.medley.tick();
  assert.deepEqual(it.looked, []);
  it.clock.time = 6;
  it.medley.resume();
  assert.deepEqual(runTo(it, 8).cuts, [7]);
  // The second stay would end at fourteen seconds. The next drive has a first one of its own, whole.
  runTo(it, 13);
  it.medley.next();
  await it.pass(it.medleyTimes.fade);
  await it.pass(it.medleyTimes.fade);
  assert.deepEqual([it.ids(), it.clock.time], [['a', 'b'], 0]);
  assert.deepEqual(runTo(it, 15).cuts, [7, 14]);
});

test('a drive that comes round begins at another place than it began at, wherever it was watched from in between', async () => {
  const it = setUp({ places: ['sofa', 'drone'] });
  it.clock.duration = 20;
  await it.start('a');
  for (let lap = 0; lap < 3; lap++) {
    await it.pass(it.medleyTimes.fade);
    assert.equal(runTo(it, 13).places.length, 1);
    await it.playOut();
  }
  // Each lap ended at the other place, which is the one that the next begins at.
  assert.deepEqual(it.shown.map(([, place]) => place), ['sofa', 'drone', 'sofa', 'drone']);
});

test('a drive that cannot be read is passed over and not tried again, and with none left the medley is over', async () => {
  const some = setUp({ broken: new Set(['gone', 'throws']) });
  await some.start('gone', 'a', 'throws', 'b');
  for (let i = 0; i < 3; i++) await some.playOut();
  assert.deepEqual(some.ids(), ['a', 'b', 'a', 'b']);
  assert.deepEqual([some.log.filter(word => word === 'read gone').length, some.log.filter(word => word === 'read throws').length], [1, 1]);
  const none = setUp({ broken: new Set(['gone', 'throws']) });
  await none.start('gone', 'throws');
  assert.deepEqual([none.closed, none.medley.on, none.timers.size, none.shown.length], [1, false, 0, 0]);
  // They can also be lost on the way, by the reading or by a sound that cannot be played.
  const late = setUp();
  await late.start('a', 'b', 'c');
  late.broken.add('b').add('a');
  await late.playOut();
  assert.deepEqual(late.ids(), ['a', 'c']);
  late.medley.broken();
  await settled();
  assert.deepEqual([late.closed, late.medley.on], [1, false]);
});

test('between two drives it is dark, and a drive is named only as it begins', async () => {
  const it = setUp(), { fade, title } = it.medleyTimes;
  await it.start('a', 'b');
  assert.deepEqual([it.curtain, it.title, it.running], [false, 'a', true]);
  await it.pass(title - 1);
  assert.equal(it.title, 'a');
  await it.pass(1);
  assert.equal(it.title, null);
  it.clock.time = 9;
  it.medley.tick();
  assert.equal(it.medley.phase, 'running');
  it.clock.time = 9.4;
  it.medley.tick();
  // It goes dark over its last moments, and stays so until the next is ready.
  assert.deepEqual([it.curtain, it.running, it.medley.phase, it.ids().length], [true, true, 'going', 1]);
  // The very end tells of itself as well, and is no second step.
  it.medley.over();
  await it.pass(fade);
  assert.deepEqual([it.curtain, it.title, it.ids()], [false, 'b', ['a', 'b']]);
});

test('nothing goes on while it is held, and it goes on from there', async () => {
  const it = setUp();
  await it.start('a', 'b');
  await it.pass(1000);
  it.medley.hold();
  assert.equal(it.running, false);
  it.clock.time = 9.9;
  it.medley.tick(); it.medley.over();
  await it.pass(600000);
  assert.deepEqual([it.ids(), it.controls], [['a'], [true, true]]);
  it.clock.time = 4;
  it.medley.resume();
  assert.deepEqual([it.running, it.controls], [true, [true, false]]);
  // Held as it was going dark by itself, the drive comes back. Held on the way to one that was asked for, that one stands still.
  it.clock.time = 9.6;
  it.medley.tick();
  it.medley.hold();
  await it.pass(600000);
  assert.deepEqual([it.ids(), it.curtain, it.running], [['a'], false, false]);
  // So near its end it is not played again, which would start it over.
  it.medley.resume();
  assert.equal(it.medley.phase, 'going');
  await it.pass(1000);
  assert.deepEqual(it.ids(), ['a', 'b']);
  it.medley.next();
  it.medley.hold();
  await it.pass(600000);
  assert.deepEqual([it.ids(), it.running, it.medley.held, it.curtain], [['a', 'b', 'a'], false, true, false]);
});

test('a page that is hidden holds the drive, and it goes on by itself unless it was held by hand', async () => {
  const it = setUp();
  await it.start('a', 'b', 'c');
  it.medley.hide();
  it.clock.time = 9.9;
  it.medley.tick(); it.medley.over(); it.medley.halted();
  await it.pass(600000);
  assert.deepEqual([it.ids(), it.running, it.medley.held], [['a'], false, false]);
  it.clock.time = 3;
  it.medley.back();
  assert.equal(it.running, true);
  it.medley.hold(); it.medley.hide(); it.medley.back();
  assert.equal(it.running, false);
  // Hidden on the way to the next, it waits at the start of that one.
  it.medley.next(); it.medley.hide();
  await it.pass(600000);
  assert.deepEqual([it.ids(), it.running], [['a', 'b'], false]);
  it.medley.back();
  assert.equal(it.running, true);
});

test('the next drive comes at once when asked for, and of two that are being read only the last is shown', async () => {
  const it = setUp();
  await it.start('a', 'b', 'c');
  it.medley.hold();
  it.medley.next();
  await it.pass(1000);
  assert.deepEqual([it.ids(), it.running, it.medley.held], [['a', 'b'], true, false]);
  // Asked for twice while it goes dark it is one step.
  it.medley.next(); it.medley.next();
  await it.pass(1000);
  assert.deepEqual(it.ids(), ['a', 'b', 'c']);
  const slow = setUp({ slow: true });
  await slow.start('a', 'b');
  slow.medley.next();
  await settled();
  for (const go of slow.waiting.splice(0)) go();
  await settled();
  // The one that came too late is not taken for one that cannot be read.
  assert.deepEqual([slow.ids(), slow.log.filter(word => word.startsWith('read'))], [['b'], ['read a', 'read b']]);
  await slow.playOut();
  for (const go of slow.waiting.splice(0)) go();
  await settled();
  assert.deepEqual(slow.ids(), ['b', 'a']);
});

test('the medley ends at any moment, once, and leaves nothing running', async () => {
  for (const reach of [async () => {}, async it => it.medley.hold(), async it => it.medley.next(), async it => it.pass(2000)]) {
    const it = setUp();
    await it.start('a', 'b');
    await reach(it);
    it.medley.end(); it.medley.end();
    await it.pass(600000);
    assert.deepEqual([it.closed, it.medley.on, it.running, it.timers.size, it.ids()], [1, false, false, 0, ['a']]);
  }
  // Ended while a drive is being read, that drive does not come after all.
  const slow = setUp({ slow: true });
  await slow.start('a');
  slow.medley.end();
  slow.waiting[0]();
  await settled();
  assert.deepEqual([slow.shown, slow.closed, slow.running], [[], 1, false]);
});

test('the buttons go away while it runs and stay while it is held', async () => {
  const it = setUp(), { controls } = it.medleyTimes;
  await it.start('a', 'b');
  assert.deepEqual(it.controls, [true, false]);
  await it.pass(controls - 1);
  it.medley.stir();
  await it.pass(controls - 1);
  assert.deepEqual(it.controls, [true, false]);
  await it.pass(1);
  assert.deepEqual(it.controls, [false, false]);
  it.medley.hold();
  await it.pass(controls * 10);
  assert.deepEqual(it.controls, [true, true]);
});

test('a browser that wants a tap first holds the medley, and a start cut off by another does not', async () => {
  const refused = name => setUp({ play: async () => { throw Object.assign(new Error(name), { name }); } });
  const asks = refused('NotAllowedError');
  await asks.start('a', 'b');
  assert.deepEqual([asks.medley.held, asks.controls], [true, [true, true]]);
  const cut = refused('AbortError');
  await cut.start('a', 'b');
  assert.deepEqual([cut.medley.held, cut.medley.on], [false, true]);
  // A sound that is none leaves its drive out, until there is none left.
  const none = refused('NotSupportedError');
  await none.start('a', 'b');
  assert.deepEqual([none.ids(), none.closed], [['a', 'b'], 1]);
  // Stopped and started by the keys of a headset, the button tells the truth.
  const headset = setUp();
  await headset.start('a');
  headset.medley.halted();
  assert.equal(headset.medley.held, true);
  headset.medley.started();
  assert.equal(headset.medley.held, false);
});
