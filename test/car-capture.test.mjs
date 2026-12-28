import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { readPageScripts } from '../test-support/page-scripts.mjs';

const source = readPageScripts('replay-car-model.js', 'replay-car-types.js', 'replay-livery.js', 'replay-car-finish.js', 'replay-cabin-logos.js',
  'replay-logos.js', 'replay-racing.js', 'replay-cabin.js', 'replay-car.js', 'car-capture.js', 'capture-screen.js')
  + '\n({ carCaptureViews, carCaptureNames, carCaptureReach, carCapturePlace, readCarCaptureSide, moveCarCapturePhoto, insideCarCapture, shrinkCarCapture, fillCarCapture, matchCarCaptures, layCarCapture, cutCarCapture, createOwnBodies, isOwnBody, readLiveryMesh, replayCarOf, replayCarStuff, liveryReach })';
const load = (extra = {}) => runInNewContext(source, { atob, setTimeout, console, ...extra });
const app = load();
const near = (value, wanted, by = 1e-9) => assert.ok(Math.abs(value - wanted) <= by, `${value} is not ${wanted}`);

test('each side is seen the right way round: what is written on the car is not mirrored', () => {
  // The nose runs to the right from the right flank and from above, and to the left from the left flank.
  const x = (name, point) => app.carCapturePlace(name)(point)[0], y = (name, point) => app.carCapturePlace(name)(point)[1];
  assert.ok(x('side', [.4, .1, 0]) > x('side', [-.4, .1, 0]));
  assert.ok(x('other', [.4, .1, 0]) < x('other', [-.4, .1, 0]));
  assert.ok(x('top', [.4, .1, 0]) > x('top', [-.4, .1, 0]));
  // Seen from ahead the right flank is on the left, and from behind on the right.
  assert.ok(x('nose', [0, .1, .2]) < x('nose', [0, .1, -.2]));
  assert.ok(x('tail', [0, .1, .2]) > x('tail', [0, .1, -.2]));
  for (const name of ['side', 'other', 'nose', 'tail']) {
    near(y(name, [0, 0, 0]), app.carCaptureViews[name].height);
    near(y(name, [0, app.liveryReach.up, 0]), 0);
  }
  assert.ok(y('top', [0, 0, .2]) > y('top', [0, 0, -.2]));
});

test('from its side a car shows its nearer flank with both wheels, and the wing is told apart', () => {
  const model = app.replayCarOf('supra', 'aero'), faces = app.readLiveryMesh(model), stuff = app.replayCarStuff;
  const { width, kinds } = app.readCarCaptureSide(faces, 'side'), place = app.carCapturePlace('side');
  const kindAt = point => { const [x, y] = place(point); return kinds[Math.floor(y) * width + Math.floor(x)]; };
  for (const along of [model.axles.front, model.axles.rear]) assert.equal(kindAt([along, model.wheelRadius, 0]), stuff.tire);
  assert.equal(kindAt([0, .13, 0]), stuff.paint);
  assert.equal(kindAt([.5, .31, 0]), 255);
});

test('what lies under the fingers stays under them, whether they move, spread or turn', () => {
  const laid = { x: .1, y: -.05, size: 1.4, turn: .2, stretch: 1 }, wide = 300;
  // Where a place of the photo, in its own widths from its middle, is on the screen.
  const seen = ({ x, y, size, turn }, [u, v]) => [(x + size * (u * Math.cos(turn) - v * Math.sin(turn))) * wide, (y + size * (u * Math.sin(turn) + v * Math.cos(turn))) * wide];
  const under = [[.1, .1], [-.2, .05]], from = under.map(place => seen(laid, place));
  const moved = app.moveCarCapturePhoto(laid, [from[0]], [[from[0][0] + 12, from[0][1] - 7]], wide);
  near(seen(moved, under[0])[0], from[0][0] + 12, 1e-6);
  assert.equal(moved.size, laid.size);
  const to = [[40, 90], [-70, -20]], spread = app.moveCarCapturePhoto(laid, from, to, wide);
  const middle = seen(spread, [-.05, .075]);
  near(middle[0], -15, 1e-6);
  near(middle[1], 35, 1e-6);
  near(Math.hypot(seen(spread, under[0])[0] - seen(spread, under[1])[0], seen(spread, under[0])[1] - seen(spread, under[1])[1]), Math.hypot(110, 110), 1e-6);
});

test('taking the photo moves nothing: what was seen live lies in the same place', () => {
  const video = { videoWidth: 2160, videoHeight: 3840 }, screen = { width: 375, height: 420, wide: 337 };
  for (const zoom of [1, 2, 5]) {
    const live = app.layCarCapture(video, screen, zoom), cut = app.cutCarCapture(video, screen, live);
    near(cut.laid.size * screen.wide / cut.from[2], live.size * screen.wide / video.videoWidth, 1e-9);
    near(cut.from[0] + cut.from[2] / 2, video.videoWidth / 2);
    // It has all that was on the screen, and no more than a phone can hold.
    assert.ok(cut.laid.size * screen.wide >= screen.width - 1e-6 && Math.max(cut.width, cut.height) <= 2048);
  }
});

test('nothing outside of what is kept shows in the filled picture', () => {
  const width = 40, height = 24, pixels = new Uint8ClampedArray(width * height * 4), kept = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x, car = x >= 8 && x < 32 && y >= 6 && y < 18;
    kept[i] = car ? 1 : 0;
    pixels.set(car && x > 9 && x < 30 && y > 7 && y < 16 ? [200, 20, 30, 255] : [0, 255, 0, 255], i * 4);
  }
  // The outline is two pixels too wide for the car, so the green floor is within it.
  const keep = app.shrinkCarCapture(kept, width, height, 2);
  assert.equal(keep[6 * width + 8], 0);
  assert.equal(keep[12 * width + 20], 1);
  app.fillCarCapture(pixels, keep, width, height);
  for (let i = 0; i < kept.length; i++) assert.deepEqual([...pixels.slice(i * 4, i * 4 + 4)], [200, 20, 30, 255]);
  // With nothing kept there is the spare color.
  app.fillCarCapture(pixels, new Uint8Array(kept.length), width, height, [9, 8, 7]);
  assert.deepEqual([...pixels.slice(0, 3)], [9, 8, 7]);
});

test('a flank photographed in the shade is brought up to the others, and different paint is left alone', () => {
  const faces = app.readLiveryMesh(app.replayCarOf('silvia', 'stock'));
  const flat = (name, color) => {
    const { width, height } = app.carCaptureViews[name], pixels = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) pixels.set([...color, 255], i * 4);
    return { width, height, pixels, keep: new Uint8Array(width * height).fill(1) };
  };
  const dim = app.matchCarCaptures(faces, { side: flat('side', [180, 30, 40]), other: flat('other', [120, 20, 27]), top: flat('top', [180, 30, 40]) });
  near(dim.top, 0, .06);
  near(dim.other, Math.log(1.5), .1);
  const two = app.matchCarCaptures(faces, { side: flat('side', [180, 30, 40]), top: flat('top', [30, 40, 180]) });
  near(two.side, 0);
  near(two.top, 0);
});

// A stand-in for the browser's storage, as in the test of the kept drives.
function fakeStorage(kept = new Map()) {
  return { kept, open() {
    const request = {};
    setTimeout(() => {
      const fresh = !kept.size;
      request.result = {
        createObjectStore: name => kept.set(name, new Map()),
        transaction() {
          const transaction = { objectStore: name => ({
            put: record => void kept.get(name).set(record.id, structuredClone(record)), delete: id => void kept.get(name).delete(id),
            get: id => ({ result: structuredClone(kept.get(name).get(id)) }), getAll: () => ({ result: [...kept.get(name).values()].map(record => structuredClone(record)) }),
          }) };
          setTimeout(() => transaction.oncomplete());
          return transaction;
        },
      };
      if (fresh) request.onupgradeneeded();
      request.onsuccess();
    });
    return request;
  } };
}

test('a car is kept with its photos, replaced when it is changed, and gone when it is taken down', async () => {
  const indexedDB = fakeStorage(), bodies = load().createOwnBodies({ indexedDB });
  const image = { toBlob: done => done(new Blob(['photo'], { type: 'image/jpeg' })) }, views = { side: { image, corners: [[0, 0]] } };
  const card = { name: 'ミツバ号', carType: 'supra', carKit: 'aero', color: [1, 2, 3], photo: 'data:' };
  let told = 0;
  bodies.watch(() => told++);
  const first = await bodies.save({ ...card, views, light: 1.2 });
  assert.ok(app.isOwnBody(first));
  assert.ok(bodies.worn(first));
  const second = await bodies.save({ ...card, name: '二号', views }, first);
  assert.equal(bodies.card(first), null);
  assert.equal(bodies.worn(first), null);
  assert.deepEqual([...indexedDB.kept.get('pictures').keys()], [second]);
  assert.deepEqual(Object.keys(indexedDB.kept.get('pictures').get(second).views), ['side']);
  // Another visit finds it, by its card alone until it is worn.
  const later = load().createOwnBodies({ indexedDB });
  assert.equal(later.loaded, false);
  await later.load();
  assert.deepEqual([later.loaded, later.cards.length, later.card(second).name, later.worn(second)], [true, 1, '二号', null]);
  await later.remove(second);
  assert.deepEqual([later.cards.length, indexedDB.kept.get('bodies').size, indexedDB.kept.get('pictures').size], [0, 0, 0]);
  assert.equal(told, 2);
});

test('only a car of one\'s own has its kind of name', () => {
  for (const id of ['own-abc-1', 'own-draft']) assert.equal(app.isOwnBody(id), true);
  for (const id of [null, undefined, 'mrdBlade', 'original', 'own-', 'own-<b>', {}]) assert.equal(app.isOwnBody(id), false);
});
