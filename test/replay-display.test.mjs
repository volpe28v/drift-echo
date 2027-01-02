import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from '../test-support/page-context.mjs';
import { pageScripts, readPageScripts } from '../test-support/page-scripts.mjs';
import { createStrictGl } from '../test-support/strict-gl.mjs';

const source = readPageScripts(...pageScripts.filter(name => !['i18n.js', 'drift-dna.js'].includes(name)));
const app = runInNewContext(source + `\n({ createOwnBodies, replayDisplayed, replayDisplayPlaces, carveReplayDisplayCar, replayDisplaySheet, readLiveryMesh, replayCarOf, replayCarTypes,
  replayWingsFor, nextReplaySetting, replayDisplayEye, replayDisplaySpot, liveryReachOf, replayCarStuff })`, { atob, btoa, console, setTimeout });
const plain = value => JSON.parse(JSON.stringify(value));

test('the stand shows the newest of the kept cars from the left, and no more than it has places for', async () => {
  for (const count of [0, 1, 3, 5, 7]) {
    const bodies = app.createOwnBodies({ indexedDB: null });
    for (let i = 0; i < count; i++) {
      await bodies.save({ name: `${i}`, carType: 'supra', carKit: 'aero', views: {} });
      await new Promise(resolve => setTimeout(resolve, 2));
    }
    const newest = Array.from({ length: count }, (_, i) => `${count - 1 - i}`).slice(0, 5);
    assert.deepEqual([...app.replayDisplayed(bodies.cards)].map(({ name }) => name), newest);
  }
});

test('every car is light enough for the stand, whatever it wears, and still fills the room of the car it was made from', () => {
  for (const type of Object.keys(app.replayCarTypes).filter(name => !name.endsWith('Stock'))) for (const [kit, wing] of [['aero', 'own'], ['stock', 'none']]) {
    const model = app.replayCarOf(type, kit, wing), corners = app.carveReplayDisplayCar(model), name = `${type} ${kit}`;
    assert.ok(corners.length % 3 === 0 && corners.length / 3 <= 1000, `${name} has ${corners.length / 3} faces`);
    assert.ok(corners.every(corner => corner.every(Number.isFinite)), name);
    // Each corner reads its color within the part of the sheet that is this car's own.
    const own = app.replayDisplaySheet;
    assert.ok(corners.every(([, , , , , , , u, v]) => u >= 0 && u <= 1 && v >= 0 && v <= 1) && own.wide * app.replayDisplayPlaces <= own.width, name);
    const body = app.readLiveryMesh(model).flatMap(face => face.corners);
    for (const [axis, by] of [[0, .02], [2, .04]]) for (const pick of [Math.min, Math.max]) {
      const reach = list => list.reduce((most, corner) => pick(most, corner[axis]), 0);
      assert.ok(Math.abs(reach(corners) - reach(body)) < by, `${name} ends at ${reach(corners)} for ${reach(body)} along ${axis}`);
    }
  }
});

test('the roof of a tall car wears its own line of the photos, not the edge of a picture that ends below it', () => {
  const model = app.replayCarOf('yaris', 'aero', 'own'), { up } = app.liveryReachOf(model), [, , from, tall] = app.replayDisplaySheet.parts.side;
  assert.ok(up > .35);
  // Where on its picture of the flank a height is, as the car itself is drawn with it.
  const wanted = y => (from + 1.5 + (1 - y / up) * (tall - 3)) / app.replayDisplaySheet.height;
  const flank = app.carveReplayDisplayCar(model).filter(([, y, , , , , kind, , v]) => kind === app.replayCarStuff.paint && y > .1 && v * app.replayDisplaySheet.height > from
    && v * app.replayDisplaySheet.height < from + tall);
  assert.ok(flank.some(([, y]) => y > .33), `${Math.max(...flank.map(([, y]) => y))}`);
  for (const [, y, , , , , , , v] of flank) assert.ok(Math.abs(v - wanted(y)) < 1e-9, `${y} is at ${v} for ${wanted(y)}`);
});

test('touching the wing goes through every wing the car can wear and back, and touching the aero through its two states', () => {
  for (const carType of ['supra', 'silvia', 'yaris', 'corvette']) for (const carKit of ['aero', 'stock']) {
    const start = { carType, carKit, carWing: 'own' }, looks = new Set([app.replayCarOf(carType, carKit, 'own')]);
    let now = start;
    for (let i = 0; i < 12; i++) {
      now = { ...now, ...app.nextReplaySetting(now, 'wing') };
      const model = app.replayCarOf(carType, carKit, now.carWing);
      if (now.carWing === 'own') break;
      // Never one that looks like another: a touch always shows.
      assert.ok(!looks.has(model), `${carType} ${carKit} ${now.carWing}`);
      looks.add(model);
    }
    assert.equal(now.carWing, 'own');
    assert.equal(looks.size, new Set([...app.replayWingsFor(carType)].map(wing => app.replayCarOf(carType, carKit, wing))).size);
    const other = app.nextReplaySetting(start, 'aero');
    assert.deepEqual(plain(app.nextReplaySetting({ ...start, ...other }, 'aero')), { carKit, carWing: 'own' });
  }
});

test('a kept car that is set up another way stays the same car at its place', async () => {
  const bodies = app.createOwnBodies({ indexedDB: null });
  const first = await bodies.save({ name: 'old', carType: 'supra', carKit: 'aero', carWing: 'own', views: {} });
  await new Promise(resolve => setTimeout(resolve, 2));
  await bodies.save({ name: 'new', carType: 'silvia', carKit: 'aero', views: {} });
  let told = 0;
  bodies.watch(() => told++);
  const { saved } = bodies.card(first);
  await bodies.change(first, { carKit: 'stock', carWing: 'duck', saved: 0, id: 'own-x-1' });
  assert.deepEqual([...bodies.cards].map(({ name }) => name), ['new', 'old']);
  assert.deepEqual(plain(bodies.card(first)), { id: first, saved, name: 'old', carType: 'supra', carKit: 'stock', carWing: 'duck', version: 1 });
  assert.ok(bodies.worn(first));
  assert.equal(told, 1);
  assert.equal(await bodies.change('own-gone-1', { carKit: 'stock' }), null);
});

// A place to keep cars in, which every page that opens it shares.
function createStorage() {
  const kept = new Map();
  return { open() {
    const request = {};
    setTimeout(() => {
      const fresh = !kept.size;
      request.result = { createObjectStore: name => kept.set(name, new Map()), transaction() {
        const transaction = { objectStore: name => ({ put: record => void kept.get(name).set(record.id, structuredClone(record)), delete: id => void kept.get(name).delete(id),
          get(id) { const reading = { result: structuredClone(kept.get(name).get(id)) }; setTimeout(() => reading.onsuccess?.()); return reading; }, getAll: () => ({ result: [...kept.get(name).values()].map(record => structuredClone(record)) }) }) };
        setTimeout(() => setTimeout(() => transaction.oncomplete()));
        return transaction;
      } };
      if (fresh) request.onupgradeneeded();
      request.onsuccess();
    });
    return request;
  } };
}

test('the photos of a car that is set up another way keep the height they were taken to', async () => {
  const quiet = () => {}, indexedDB = createStorage();
  const page = runInNewContext(source + '\n({ createOwnBodies })', { atob, btoa, console, setTimeout, Blob, URL: { createObjectURL: () => 'blob:', revokeObjectURL: quiet },
    Image: class { async decode() {} }, document: { createElement: () => ({ getContext: () => ({ drawImage: quiet }) }) } });
  const image = { toBlob: done => done(new Blob(['photo'], { type: 'image/jpeg' })) }, corners = [[0, 0], [1024, 0], [1024, 256], [0, 256]];
  const bodies = page.createOwnBodies({ indexedDB });
  const id = await bodies.save({ name: 'tall', carType: 'yaris', carKit: 'aero', carWing: 'own', views: { side: { image, corners, up: .38 }, top: { image, corners, up: .32 } }, light: 1.2 });
  await bodies.change(id, { carKit: 'stock' });
  await bodies.change(id, { carWing: 'none', photo: 'data:' });
  const later = page.createOwnBodies({ indexedDB });
  await later.load();
  const { views, light } = await later.read(id);
  assert.deepEqual(plain([later.cards.length, later.card(id).carKit, later.card(id).carWing, light]), [1, 'stock', 'none', 1.2]);
  assert.deepEqual([views.side.up, views.top.up], [.38, .32]);
});

// A viewer in a room with a stand, on which the cars of `ownBodies` are set.
// `places` are what else there is in the room. With a `clock` the eye glides, and the frames go by as it is told to `run`.
function enterRoom(places = {}, clock = null) {
  const frames = [], motion = clock && { performance: { now: () => clock.now }, matchMedia: () => ({ matches: false }), requestAnimationFrame: next => frames.push(next) };
  const seen = { gone: 0, shown: [], drawn: [], views: [], refitted: [], made: 0, read: [], written: [], opened: 0 };
  const pen = new Proxy({}, { get: (own, name) => own[name] ?? (name === 'fillText' ? text => void seen.written.push(text) : name === 'measureText' ? text => ({ width: 6 * text.length }) : name.startsWith('create') ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
  const make = runInNewContext(source + `
    createReplayFloor = () => ({ dispose() {} });
    const spots = Array.from({ length: 5 }, (_, i) => ({ at: [i, .2, 9], facing: [0, -1], heading: 1, light: [.58, .58 * 2 ** 2.2, .58 / 2 ** 2.2] }));
    createReplayGarage = () => ({ kind: 'loft', room: { left: -20, right: 20, far: -20, close: 20, seat: [0, 2, 12], display: { x: 2, z: 7, at: [2, .6, 9], spots }, stand: [2, 5], ...places },
      showCars: cars => seen.jammed ? jam() : seen.shown.push(cars.map(({ card }) => card.name)), dispose() {} });
    createReplayCar = model => ({ model, setLivery() {}, paint: () => true, dispose() { seen.gone++; } });
    globalThis.document = { createElement: () => ({ getContext: () => pen, toDataURL: () => 'data:' }) };
    // Without storage the page holds the pictures of the last few cars alone.
    const jam = () => { throw new Error('no room') };
    ownBodies.read = async id => {
      if (ownBodies.worn(id)) return ownBodies.worn(id);
      const design = { views: { side: { image: { width: 1024, height: 256 } } }, light: 1 };
      seen.read.push(design.views.side.image);
      return design;
    };
    paintOwnBody = (design, model) => {
      if (design.drawn?.model === model) { const { picture } = design.drawn; design.drawn = null; return picture; }
      seen.made++;
      return { width: 8, height: 8 };
    };
    shrinkReplayDisplayCar = () => ({});
    carveReplayDisplayCar = () => [];
    drawDriveReplay = (...args) => {
      const [, , , view, { shown }] = args;
      seen.drawn.push(args[4]);
      seen.views.push(view);
      // A car makes its picture when it is first drawn.
      if (shown && !shown.car.worn) shown.car.worn = Boolean(paintOwnBody(shown.design, shown.car.model));
    };
    ({ createDriveReplayViewer, ownBodies, createReplayCourse, replayCameraAt, replayCarOf })`, { seen, pen, places, Path2D: class { addPath() {} }, atob, btoa, console: { ...console, warn() {} }, setTimeout, performance, requestAnimationFrame: () => 1, ...motion, setUiText() {}, bindUiText() {}, formatTimelineTime: String, cancelAnimationFrame() {} });
  const control = () => ({ dataset: {}, classList: { toggle() {} }, setAttribute() {}, removeAttribute() {}, focus() {}, getBoundingClientRect: () => ({ left: 0, top: 0, right: 800, width: 800, height: 450 }) });
  const panel = control();
  const parts = new Proxy({ panel, canvas: { ...control(), setPointerCapture() {}, width: 800, height: 450, getContext: () => pen },
    video: { currentTime: 1, duration: 3, paused: true, ended: false }, driveStart: () => 0 }, { get: (own, name) => own[name] ??= control() });
  const viewer = make.createDriveReplayViewer(parts);
  viewer.attach(new Proxy({ carRefitted: card => seen.refitted.push(card), openBench: () => seen.opened++, viewChanged: (...said) => { seen.told = said; } }, { get: (own, name) => own[name] ?? (() => {}) }));
  const { canvas } = parts, last = () => seen.drawn.at(-1), event = ([x, y], type) => ({ type, button: 0, pointerId: 1, clientX: x, clientY: y, preventDefault() {} });
  const course = make.createReplayCourse(drive, null, { box: { x: 0, y: 0, w: 20, h: 10 }, shape: { length: 20, breadth: 10 }, heading: 0 }, 250, 220, 3);
  return { seen, viewer, panel, parts, ownBodies: make.ownBodies, make, last,
    settle: () => new Promise(resolve => setTimeout(resolve, 20)),
    // Lets frames go by for so long, or until none is asked for. Tells whether one still is.
    run(ms) {
      for (const end = clock.now + ms; frames.length && clock.now < end;) {
        clock.now += 16;
        for (const next of frames.splice(0)) next(clock.now);
      }
      return frames.length > 0;
    },
    // Where on the picture a place in the room is, for the eye that saw it last.
    seenAt(x, y, z) {
      const { camera, focal } = make.replayCameraAt(course, 1, 'placed', last().orbit, 1, null, 800, 450), [across, up, ahead] = camera(x, y, z);
      return [400 + across * focal / ahead, 225 - up * focal / ahead];
    },
    tap(at) { canvas.onpointerdown(event(at, 'pointerdown')); canvas.onpointerup(event(at, 'pointerup')); },
    async park(...cars) {
      for (const [name, carType] of cars) {
        await make.ownBodies.save({ name, carType, carKit: 'aero', carWing: 'own', views: {} });
        await new Promise(resolve => setTimeout(resolve, 2));
      }
      viewer.showDisplay();
      await viewer.displayReady();
    }, open() {
    viewer.setCourse(() => make.createReplayCourse(drive, null, { box: { x: 0, y: 0, w: 20, h: 10 }, shape: { length: 20, breadth: 10 }, heading: 0 }, 250, 220, 3), 'video');
    panel.open = true;
    panel.ontoggle();
  } };
}
const drive = Array.from({ length: 90 }, (_, i) => ({ t: i / 30, x: 120 + 48 * Math.cos(i / 15), y: 100 + 48 * Math.sin(i / 15), replayHeading: i * 180 / 15 / Math.PI + 126, trackingValid: true }));

test('the cars come to the stand as they are kept, and leave it as they are let go of', async () => {
  const { seen, viewer, ownBodies, open } = enterRoom();
  open();
  await viewer.displayReady();
  assert.deepEqual(plain(seen.shown.at(-1) ?? []), []);
  const ids = [];
  for (let i = 0; i < 6; i++) {
    ids.push(await ownBodies.save({ name: `${i}`, carType: 'supra', carKit: 'aero', views: {} }));
    await new Promise(resolve => setTimeout(resolve, 2));
  }
  viewer.showDisplay();
  await viewer.displayReady();
  assert.deepEqual(plain(seen.shown.at(-1)), ['5', '4', '3', '2', '1']);
  await ownBodies.remove(ids[5]);
  viewer.showDisplay();
  await viewer.displayReady();
  assert.deepEqual(plain(seen.shown.at(-1)), ['4', '3', '2', '1', '0']);
});

test('the eye comes before the car it looks at, higher as the finger asks, and keeps its distance', () => {
  const spot = { at: [3, .2, 9], facing: [0, -1] };
  for (const rise of [.03, .3, 1.3]) {
    const { eye } = app.replayDisplayEye(spot, rise);
    assert.ok(eye[2] < 9 && eye[1] > .2);
    assert.ok(Math.abs(Math.hypot(eye[0] - 3, eye[2] - 9, eye[1] - .2) - 2.1) < .3, `${eye}`);
  }
  assert.ok(app.replayDisplayEye(spot, 1.3).eye[1] > app.replayDisplayEye(spot, .3).eye[1]);
});

test('a touch on a car goes up to it, a finger turns it, its wing changes where it is touched, and another touch goes back', async () => {
  const { seen, viewer, ownBodies, make, open, parts: { canvas } } = enterRoom();
  open();
  for (const [name, carType] of [['old', 'supra'], ['new', 'silvia']]) {
    await ownBodies.save({ name, carType, carKit: 'aero', carWing: 'own', views: {} });
    await new Promise(resolve => setTimeout(resolve, 2));
  }
  viewer.showDisplay();
  await viewer.displayReady();
  const last = () => seen.drawn.at(-1), event = ([x, y], type) => ({ type, button: 0, pointerId: 1, clientX: x, clientY: y, preventDefault() {} });
  const course = make.createReplayCourse(drive, null, { box: { x: 0, y: 0, w: 20, h: 10 }, shape: { length: 20, breadth: 10 }, heading: 0 }, 250, 220, 3);
  const seenAt = (x, y, z) => {
    const { camera, focal } = make.replayCameraAt(course, 1, 'placed', last().orbit, 1, null, 800, 450), [across, up, ahead] = camera(x, y, z);
    return [400 + across * focal / ahead, 225 - up * focal / ahead];
  };
  const tap = at => { canvas.onpointerdown(event(at, 'pointerdown')); canvas.onpointerup(event(at, 'pointerup')); };
  const settle = () => new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(last().shown, null);
  const sofa = last().orbit;
  // The second car from the left, which is the older one.
  tap(seenAt(1, .34, 9));
  await settle();
  assert.equal(last().shown?.index, 1);
  assert.equal(last().shown.car.model, make.replayCarOf('supra', 'aero', 'own'));
  assert.equal(last().shown.turn, 0);
  canvas.onpointerdown(event([600, 200], 'pointerdown'));
  canvas.onpointermove(event([650, 200], 'pointermove'));
  canvas.onpointerup(event([650, 200], 'pointerup'));
  assert.ok(Math.abs(last().shown.turn) > .3);
  const { heading } = last().shown;
  tap(seenAt(1 - Math.cos(heading) * .44, .2 + .37, 9 - Math.sin(heading) * .44));
  await settle();
  const [, old] = ownBodies.cards;
  assert.deepEqual([old.name, old.carKit], ['old', 'aero']);
  assert.notEqual(old.carWing, 'own');
  assert.equal(last().shown.car.model, make.replayCarOf('supra', 'aero', old.carWing));
  assert.deepEqual(seen.refitted.map(({ name }) => name), ['old']);
  tap([700, 60]);
  await settle();
  assert.equal(last().shown, null);
  assert.deepEqual(plain(last().orbit.eye), plain(sofa.eye));
});

test('whoever gets into a car from before the stand stays in it when the room is built anew, and leaves the stand for the seat they came from', async () => {
  const { seen, viewer, parts, open, park, last, tap, seenAt, settle } = enterRoom();
  open();
  await park(['old', 'supra'], ['new', 'silvia']);
  tap(seenAt(1, .34, 9));
  await settle();
  assert.equal(last().shown?.index, 1);
  viewer.act('ride');
  assert.equal(seen.views.at(-1), 'cockpit');
  viewer.setBackdrop('wood');
  assert.equal(seen.views.at(-1), 'cockpit');
  viewer.act('orbit');
  viewer.setBackdrop('loft');
  assert.equal(seen.views.at(-1), 'orbit');
  // Watching again is from the sofa, and not on foot at a stand that nothing is looked at.
  parts.watchButton.onclick();
  assert.deepEqual(plain(seen.told.slice(0, 2)), ['watch', 'sofa']);
});

test('a change of a car that cannot be kept is taken back, on the stand and before the eyes of whoever made it', async () => {
  const { seen, viewer, ownBodies, make, open, park, last, tap, seenAt, settle } = enterRoom();
  open();
  await park(['old', 'supra']);
  tap(seenAt(0, .34, 9));
  await settle();
  const own = make.replayCarOf('supra', 'aero', 'own'), { change } = ownBodies, [card] = ownBodies.cards;
  ownBodies.change = async () => { throw new Error('full'); };
  const { heading } = last().shown, wing = () => seenAt(-Math.cos(heading) * .44, .2 + .37, 9 - Math.sin(heading) * .44);
  tap(wing());
  assert.notEqual(last().shown.car.model, own);
  await settle();
  assert.equal(last().shown.car.model, own);
  assert.ok(seen.written.includes('displayUnsaved'));
  assert.deepEqual(plain([ownBodies.cards[0], seen.refitted]), plain([card, []]));
  // The next touch starts from what is kept.
  ownBodies.change = change;
  tap(wing());
  await settle();
  assert.notEqual(ownBodies.cards[0].carWing, 'own');
  assert.equal(last().shown.car.model, make.replayCarOf('supra', 'aero', ownBodies.cards[0].carWing));
});

test('a car keeps the last setting that was written, whichever of the changes on their way fails', async () => {
  for (const [first, second, left] of [[true, true, 'duck'], [true, false, 'flat'], [false, true, 'duck'], [false, false, 'own']]) {
    const ends = [], kept = [];
    const indexedDB = { open() {
      const request = {};
      setTimeout(() => {
        request.result = { transaction() {
          const transaction = { error: new Error('full'), objectStore: () => ({ put: record => kept.push(record), delete() {}, get() { const reading = { result: kept.at(-1) }; setTimeout(() => reading.onsuccess()); return reading; } }) };
          if (ends.waiting) ends.push(good => good ? transaction.oncomplete() : transaction.onabort());
          else setTimeout(() => transaction.oncomplete());
          return transaction;
        } };
        request.onsuccess();
      });
      return request;
    } };
    const bodies = app.createOwnBodies({ indexedDB }), id = await bodies.save({ name: 'one', carType: 'supra', carKit: 'aero', carWing: 'own', views: {} });
    let told = 0;
    bodies.watch(() => told++);
    ends.waiting = true;
    const asked = ['flat', 'duck'].map(carWing => bodies.change(id, { carWing }).then(() => true, () => false));
    assert.equal(bodies.card(id).carWing, 'duck');
    await new Promise(resolve => setTimeout(resolve, 10));
    ends[0](first);
    await new Promise(resolve => setTimeout(resolve));
    ends[1](second);
    assert.deepEqual(await Promise.all(asked), [first, second]);
    assert.equal(bodies.card(id).carWing, left, `${first} ${second}`);
    assert.ok(told > 0);
  }
});

test('whoever goes to the laptop or the pit from before a car comes back to that car, and from there to the sofa', async () => {
  const { seen, viewer, ownBodies, open, park, last, tap, seenAt, settle } = enterRoom({ laptop: { x: 5, z: 5, at: [5, .5, 6] } });
  open();
  await park(['old', 'supra'], ['new', 'silvia']);
  tap(seenAt(1, .34, 9));
  await settle();
  viewer.act('laptop');
  assert.equal(last().shown, null);
  // Meanwhile another car was made, and every one of them moved on by a place.
  await park(['newest', 'yaris']);
  viewer.act('return');
  await settle();
  assert.equal(last().shown?.index, 2);
  viewer.act('back');
  assert.deepEqual(plain(seen.told.slice(0, 2)), ['watch', 'sofa']);
  // A car that is gone by then leaves them on the sofa as well.
  tap(seenAt(2, .34, 9));
  await settle();
  viewer.act('laptop');
  await ownBodies.remove(ownBodies.cards[2].id);
  viewer.showDisplay();
  await viewer.displayReady();
  viewer.act('return');
  assert.deepEqual(plain(seen.told.slice(0, 2)), ['watch', 'sofa']);
  assert.equal(last().shown, null);
});

test('the pit mat is what is touched where it lies, also under the name of the stand and before the cars on it', async () => {
  for (const count of [0, 5]) {
    const { seen, viewer, open, park, tap, seenAt, last, settle } = enterRoom({ stand: [2, -2], bench: { x: 2, z: 7.9, surface: .02, radiusX: 1.6, radiusZ: .8, at: [2, .5, 7.9] } });
    open();
    await park(...Array.from({ length: count }, (_, i) => [`${i}`, 'supra']));
    viewer.act('walk');
    let asked = 0;
    for (let x = .5; x <= 3.5; x += .25) for (let z = 7.2; z <= 8.6; z += .2) {
      tap(seenAt(x, .02, z));
      assert.equal(seen.opened, ++asked, `${count} cars at ${x}, ${z}`);
      assert.equal(last().shown, null);
    }
    // Behind the mat a car is touched as ever.
    if (!count) continue;
    tap(seenAt(1, .45, 9));
    await settle();
    assert.equal(last().shown?.index, 1);
  }
});

test('a car that is taken away or a room that is built anew ends the look at it, and the cars are set in the new room', async () => {
  const { seen, viewer, ownBodies, open, park, last, tap, seenAt, settle } = enterRoom();
  open();
  await park(['old', 'supra'], ['new', 'silvia']);
  tap(seenAt(1, .34, 9));
  await settle();
  await ownBodies.remove(ownBodies.cards[1].id);
  viewer.showDisplay();
  await viewer.displayReady();
  assert.equal(last().shown, null);
  assert.equal(seen.told[1], 'sofa');
  tap(seenAt(0, .34, 9));
  await settle();
  assert.equal(last().shown?.index, 0);
  const before = seen.shown.length;
  viewer.setBackdrop('wood');
  assert.equal(last().shown, null);
  assert.equal(seen.told[1], 'sofa');
  await viewer.displayReady();
  assert.deepEqual(plain(seen.shown.slice(before)), [['new']]);
});

test('one touch makes the picture of a car once, and photos that nobody wears are let go of', async () => {
  const { seen, viewer, ownBodies, open, park, last, tap, seenAt, settle } = enterRoom();
  open();
  // Only the last three are worn, and theirs stay.
  const worn = { image: { width: 1024, height: 256 } };
  await park(['0', 'supra'], ['1', 'supra'], ['2', 'supra'], ['3', 'supra']);
  assert.equal(seen.read.length, 1);
  assert.equal(seen.read[0].width, 0);
  ownBodies.worn(ownBodies.cards[0].id).views.side = worn;
  tap(seenAt(3, .34, 9));
  await settle();
  assert.equal(seen.read[1].width, 1024);
  const { heading } = last().shown, made = seen.made;
  tap(seenAt(3 - Math.cos(heading) * .44, .2 + .37, 9 - Math.sin(heading) * .44));
  viewer.showDisplay();
  await viewer.displayReady();
  assert.notEqual(ownBodies.cards[3].carWing, 'own');
  assert.equal(seen.made - made, 1);
  tap([700, 60]);
  assert.equal(seen.read[1].width, 0);
  tap(seenAt(0, .34, 9));
  await settle();
  tap([700, 60]);
  assert.equal(worn.image.width, 1024);
});

test('a stand that cannot be set holds nothing up', async () => {
  const { seen, viewer, open, park } = enterRoom();
  open();
  await viewer.displayReady();
  seen.jammed = true;
  await park(['old', 'supra']);
  assert.deepEqual(plain(seen.shown), [[]]);
});

test('a car that was taken away in another page does not come back by being set up another way, and what was changed there stays', async () => {
  const indexedDB = createStorage(), [here, there] = [0, 1].map(() => app.createOwnBodies({ indexedDB }));
  const ids = [];
  for (const name of ['gone', 'renamed']) ids.push(await here.save({ name, carType: 'supra', carKit: 'aero', carWing: 'own', views: {} }));
  await there.load();
  await there.remove(ids[0]);
  await there.change(ids[1], { carWing: 'duck', name: 'there' });
  let told = 0;
  here.watch(() => told++);
  assert.equal(await here.change(ids[0], { carKit: 'stock' }), null);
  assert.deepEqual([here.card(ids[0]), here.worn(ids[0]), told], [null, null, 1]);
  await here.change(ids[1], { carKit: 'stock' });
  assert.deepEqual(plain([here.card(ids[1]).name, here.card(ids[1]).carWing, here.card(ids[1]).carKit]), ['there', 'duck', 'stock']);
  await there.load();
  assert.deepEqual(plain(there.cards), plain(here.cards));
  assert.equal(there.cards.length, 1);
});

test('whoever changes a car that is gone by then is led away from it', async () => {
  const { seen, ownBodies, open, park, last, tap, seenAt, settle } = enterRoom();
  open();
  await park(['old', 'supra']);
  tap(seenAt(0, .34, 9));
  await settle();
  ownBodies.change = async () => null;
  const { heading } = last().shown;
  tap(seenAt(-Math.cos(heading) * .44, .2 + .37, 9 - Math.sin(heading) * .44));
  await settle();
  assert.equal(last().shown, null);
  assert.equal(seen.told[1], 'sofa');
  assert.deepEqual(seen.refitted, []);
});

test('nothing is said of a change that could not be kept where the one after it was', async () => {
  const { seen, ownBodies, make, open, park, last, tap, seenAt, settle } = enterRoom();
  open();
  await park(['old', 'supra']);
  tap(seenAt(0, .34, 9));
  await settle();
  const { heading } = last().shown, { change } = ownBodies, wing = seenAt(-Math.cos(heading) * .44, .2 + .37, 9 - Math.sin(heading) * .44);
  let fail;
  ownBodies.change = () => new Promise((_done, reject) => { fail = reject; });
  tap(wing);
  ownBodies.change = change;
  tap(wing);
  const { model } = last().shown.car;
  fail(new Error('full'));
  await settle();
  assert.equal(last().shown.car.model, model);
  assert.equal(model, make.replayCarOf('supra', 'aero', ownBodies.cards[0].carWing));
  assert.ok(!seen.written.includes('displayUnsaved'));
});

test('the car in full comes over the light one and goes again, also where its photos are late and the video is paused', async () => {
  const clock = { now: 1000 }, { seen, viewer, ownBodies, open, park, last, tap, seenAt, settle, run } = enterRoom({}, clock);
  open();
  await park(['old', 'supra'], ['new', 'silvia']);
  run(2000);
  let arrive;
  const late = new Promise(resolve => { arrive = resolve; });
  // The last three cars are worn, and what is worn is there at once.
  const { read } = ownBodies;
  ownBodies.read = async id => { await late; return read(id); };
  tap(seenAt(1, .34, 9));
  assert.equal(run(3000), false);
  assert.equal(last().shown, null);
  arrive();
  await settle();
  const first = last().shown;
  assert.ok(first.fade < .3, `${first.fade}`);
  // What falls on its place of the stand falls on it.
  assert.deepEqual([...first.light].map(level => level.toFixed(3)), ['1.000', '2.000', '0.500']);
  const from = seen.drawn.length;
  assert.equal(run(3000), false);
  assert.equal(last().shown.fade, 1);
  assert.ok(seen.drawn.slice(from).filter(({ shown }) => shown.fade < 1).length > 5);
  // On the way back it turns to its place, fades, and is let go of.
  assert.equal(seen.gone, 0);
  viewer.act('back');
  const back = seen.drawn.length;
  assert.equal(run(3000), false);
  assert.ok(seen.drawn.slice(back).some(({ shown }) => shown && shown.fade > 0 && shown.fade < 1));
  assert.equal(last().shown, null);
  assert.equal(seen.gone, 1);
});

test('the light car stays on the stand under the one that is only coming, which is lit as its place is', () => {
  const surfaces = [], pen = canvas => new Proxy({ canvas, globalAlpha: 1, createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), createPattern: () => ({}),
    measureText: () => ({ width: 10 }), getImageData: (x, y, width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
    createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }) }, { get: (own, name) => own[name] ?? (() => {}) });
  const createElement = () => {
    const canvas = { width: 300, height: 150, style: {}, addEventListener() {}, removeEventListener() {} };
    let drawing;
    canvas.getContext = kind => drawing ??= kind === '2d' ? pen(canvas) : (surfaces.push(createStrictGl()), surfaces.at(-1).gl);
    return canvas;
  };
  // The light in a room is worked out for too long to be done in a test: here it is the same everywhere.
  const page = runInNewContext(source + `
    createReplayRoomLight = () => () => [.5, .6, .7];
    ({ createReplayGarage, createReplayCourse, drawDriveReplay, carveReplayDisplayCar, replayCarOf, replayDisplayEye })`, { document: { createElement }, console, Path2D: class { addPath() {} }, performance, atob });
  const course = page.createReplayCourse(drive, null, { box: { x: 0, y: 0, w: 20, h: 10 }, shape: { length: 20, breadth: 10 }, heading: 0 }, 250, 220, 3);
  const garage = page.createReplayGarage(course, 'loft', true, () => false, 'echo'), { gl } = surfaces.at(-1), corners = page.carveReplayDisplayCar(page.replayCarOf('supra', 'aero', 'own'));
  garage.showCars([0, 1].map(() => ({ corners, picture: { width: 408, height: 1024 } })));
  const [spot] = garage.room.display.spots, target = pen({ width: 960, height: 540 }), { drawArrays } = gl, told = [];
  assert.deepEqual([...spot.light].map(level => level.toFixed(3)), ['0.500', '0.600', '0.700']);
  const own = { paint: (ctx, _point, { light }) => told.push([ctx.globalAlpha, light]) }, car = { paint: () => true };
  const cornersWith = shown => {
    let count = 0;
    gl.drawArrays = (kind, start, many) => { count += many; drawArrays(kind, start, many); };
    page.drawDriveReplay(target, course, 1, 'placed', { car, backdrop: garage, shown: shown && { car: own, index: 0, at: spot.at, heading: 0, turn: 0, light: [.8, .9, 1], ...shown },
      orbit: page.replayDisplayEye(spot, .3) });
    return count;
  };
  const all = cornersWith(null);
  assert.equal(cornersWith({ fade: .4 }), all);
  assert.equal(cornersWith({ fade: 1 }), all - corners.length);
  assert.deepEqual(plain(told), [[.4, [.8, .9, 1]], [1, [.8, .9, 1]]]);
  assert.equal(target.globalAlpha, 1);
});

test('a car that was photographed with its headlamps up stands so, and the one that was not has them folded', async () => {
  for (const type of ['sedan', '180sx', 'fd3s']) {
    const model = app.replayCarOf(type, 'aero', 'own'), high = up => Math.max(...app.carveReplayDisplayCar(model, undefined, up).filter(([x, , z]) => x > .36 && Math.abs(z) > .08 && Math.abs(z) < .16).map(([, y]) => y));
    assert.ok(high(true) > high(false) + .015, `${type}: ${high(false)} ${high(true)}`);
    // Both of them, each looking away from itself.
    const lens = app.carveReplayDisplayCar(model, undefined, true).filter(([x, , , , , , kind]) => kind === app.replayCarStuff.headlight && x > .36);
    for (const side of [1, -1]) assert.ok(lens.some(([, y, z, nx]) => z * side > 0 && nx > .8 && y > .15), `${type} ${side}`);
  }
  // Looked at closely it is as it is on the stand.
  for (const [lamps, raised] of [['up', 1], ['folded', 0], [undefined, 1]]) {
    const { viewer, ownBodies, last, open, settle, seenAt, tap } = enterRoom();
    open();
    await ownBodies.save({ name: 'a', carType: 'sedan', carKit: 'aero', carWing: 'own', views: {}, ...(lamps && { lamps }) });
    viewer.showDisplay();
    await viewer.displayReady();
    viewer.act('sofa');
    await settle();
    tap(seenAt(0, .34, 9));
    await settle();
    assert.equal(last().shown?.car.model.pods !== undefined, true);
    assert.equal(last().shown.raised, raised, String(lamps));
  }
});
