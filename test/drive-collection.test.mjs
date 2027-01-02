import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from '../test-support/page-context.mjs';
import { pageScripts, readPageScripts } from '../test-support/page-scripts.mjs';

const source = readPageScripts('drive-collection.js') +
  '\n({ createDriveCollection, savedDriveText, packSavedText, unpackSavedText, silentDriveSound, savedDriveCourse, savedDriveVersion })';

// A stand-in for the browser's storage: stores that keep copies of what is put in them, and answer a moment later.
function fakeStorage() {
  const kept = new Map();
  const later = (request, result) => {
    request.result = result;
    queueMicrotask(() => request.onsuccess?.());
    return request;
  };
  return {
    kept,
    open(name) {
      const request = {};
      setTimeout(() => {
        const fresh = !kept.has(name);
        if (fresh) kept.set(name, new Map());
        const stores = kept.get(name);
        const db = {
          createObjectStore(store) { stores.set(store, new Map()); },
          transaction() {
            const transaction = {
              objectStore: store => ({
                put: record => later({}, void stores.get(store).set(record.id, structuredClone(record))),
                get: id => later({}, structuredClone(stores.get(store).get(id))),
                getAll: () => later({}, [...stores.get(store).values()].map(record => structuredClone(record))),
                delete: id => later({}, void stores.get(store).delete(id)),
              }),
            };
            setTimeout(() => transaction.oncomplete?.());
            return transaction;
          },
        };
        request.result = db;
        if (fresh) request.onupgradeneeded?.();
        request.onsuccess?.();
      });
      return request;
    },
  };
}

function load(extra = {}) {
  return runInNewContext(source, { Blob, Response, CompressionStream, DecompressionStream, DataView, ArrayBuffer, Uint8Array,
    setTimeout, console, ...extra });
}

test('a reading is kept as text: a value that is missing stays a key, and pictures stay out', async () => {
  const page = load();
  const samples = [{ t: 0, x: 1.5, replayAnalysis: undefined, outline: { length: 3 }, sprite: new Uint8Array(4), list: [1, undefined] },
    { t: .1, x: 2, replayAnalysis: { heading: 90 } }];
  const text = page.savedDriveText(samples);
  assert.deepEqual(JSON.parse(text), [{ t: 0, x: 1.5, replayAnalysis: null, outline: { length: 3 }, sprite: null, list: [1, null] },
    { t: .1, x: 2, replayAnalysis: { heading: 90 } }]);
  // The making of a course asks whether the key is there at all.
  assert.ok('replayAnalysis' in JSON.parse(text)[0]);

  const packed = await page.packSavedText(text);
  assert.ok(packed.gzip.byteLength > 0);
  assert.equal(await page.unpackSavedText(packed), text);
  // A browser that cannot pack keeps the text as it is, and reads it back as it is.
  const plain = await load({ CompressionStream: undefined }).packSavedText(text);
  assert.equal(plain.text, text);
  assert.equal(await page.unpackSavedText(plain), text);
  assert.equal(await page.unpackSavedText(null), null);
});

test('the sound of nothing is a sound file as long as the drive', async () => {
  const sound = load().silentDriveSound(2.5);
  assert.equal(sound.type, 'audio/wav');
  const bytes = new DataView(await sound.arrayBuffer());
  const word = at => String.fromCharCode(...[0, 1, 2, 3].map(i => bytes.getUint8(at + i)));
  assert.deepEqual([word(0), word(8), word(12), word(36)], ['RIFF', 'WAVE', 'fmt ', 'data']);
  assert.equal(bytes.getUint32(24, true), 8000);
  assert.equal(bytes.getUint32(40, true), 20000);
  assert.equal(bytes.byteLength, 44 + 20000);
  assert.equal(bytes.getUint32(4, true), bytes.byteLength - 8);
  // Silence, for samples of eight bits, is the middle of their range.
  assert.equal(bytes.getUint8(44), 128);
  assert.equal(bytes.getUint8(bytes.byteLength - 1), 128);
});

test('a kept drive is made into a course again from what was kept', () => {
  const made = [];
  const page = load({
    createGroundProjection: (corners, ratio, eye) => ratio > 0 ? { corners, ratio, eye } : null,
    createReplayCourse: (...given) => { made.push(given); return given[0].length ? { paint: 'read from the car', points: [] } : null; },
  });
  const car = { box: {}, shape: {}, heading: 0 };
  const data = { projection: { corners: [1, 2, 3, 4], ratio: 2, eye: { height: 1 } }, car, width: 640, height: 360, duration: 12,
    lengthMm: 160, paint: ['#111', '#222'] };
  const course = page.savedDriveCourse(data, [{ t: 0 }]);
  assert.equal(JSON.stringify(made[0][1]), JSON.stringify(data.projection));
  assert.deepEqual(made[0].slice(2), [car, 640, 360, 12]);
  // The colors read from the car's picture are kept, since the picture is not.
  assert.equal(JSON.stringify(course), JSON.stringify({ paint: ['#111', '#222'], points: [], lengthMm: 160 }));
  // A flat floor has no projection, and that is no fault. A projection that cannot be made again is.
  assert.ok(page.savedDriveCourse({ ...data, projection: null }, [{ t: 0 }]));
  assert.equal(made.at(-1)[1], null);
  assert.equal(page.savedDriveCourse({ ...data, projection: { ...data.projection, ratio: 0 } }, [{ t: 0 }]), null);
  assert.equal(page.savedDriveCourse(data, []), null);
});

test('drives are kept, listed the newest first, read back, changed and removed', async () => {
  const indexedDB = fakeStorage(), page = load(), collection = page.createDriveCollection({ indexedDB });
  assert.equal(collection.available, true);
  assert.equal((await collection.list()).length, 0);
  const samples = [{ t: 0, x: 1 }, { t: .1, x: 2 }];
  const first = await collection.save({ photo: 'data:one', duration: 10, saved: 1000 }, { width: 640, effects: { replayCarType: 'sedan' } }, samples);
  const second = await collection.save({ photo: 'data:two', duration: 20, saved: 2000 }, { width: 320, effects: {} }, samples);
  assert.notEqual(first, second);
  const cards = await collection.list();
  assert.deepEqual(cards.map(card => [card.id, card.photo, card.version]), [[second, 'data:two', page.savedDriveVersion], [first, 'data:one', page.savedDriveVersion]]);
  // The wall's records stay small: the reading is kept beside them.
  assert.equal(cards[0].samples, undefined);

  const reading = await collection.read(first);
  assert.equal(JSON.stringify(reading.samples), JSON.stringify(samples));
  assert.equal(reading.width, 640);
  await collection.choose(first, { replayCarType: 'supra', replayPaintId: 'red' });
  assert.equal(JSON.stringify((await collection.read(first)).effects), JSON.stringify({ replayCarType: 'supra', replayPaintId: 'red' }));
  // The reading itself is untouched by a choice.
  assert.equal(JSON.stringify((await collection.read(first)).samples), JSON.stringify(samples));

  // A new photo takes the place of the old one, and nothing else about the drive changes.
  await collection.picture(first, 'data:later');
  assert.deepEqual((await collection.list()).map(card => [card.id, card.photo, card.saved, card.duration]),
    [[second, 'data:two', 2000, 20], [first, 'data:later', 1000, 10]]);

  await collection.remove(first);
  // What is written about a drive that was just taken down does not bring it back.
  await collection.picture(first, 'data:late');
  await collection.choose(first, { replayCarType: 'r34' });
  assert.deepEqual((await collection.list()).map(card => card.id), [second]);
  assert.equal(await collection.read(first), null);
  assert.equal(await collection.read('never kept'), null);
});

test('a drive kept by a later version of the page is left alone, and no storage keeps nothing', async () => {
  const indexedDB = fakeStorage(), page = load(), collection = page.createDriveCollection({ indexedDB });
  const id = await collection.save({ photo: 'data:one', saved: 1 }, {}, [{ t: 0 }]);
  for (const store of indexedDB.kept.get('drift-echo-drives').values()) store.get(id).version = page.savedDriveVersion + 1;
  assert.equal((await collection.list()).length, 0);
  assert.equal(await collection.read(id), null);

  const none = page.createDriveCollection({});
  assert.equal(none.available, false);
  assert.equal((await none.list()).length, 0);
  assert.equal(await none.save({}, {}, []), null);
  assert.equal(await none.read('any'), null);
  // A browser that refuses to hand out its storage at all is the same as one without.
  assert.equal(page.createDriveCollection({ get indexedDB() { throw new Error('denied'); } }).available, false);
});

// A drive in the storage as the page writes it, with something changed in it.
const good = { width: 2, height: 1, duration: 12, background: { p: new Uint8ClampedArray(8), W: 2, H: 1, scale: 1 }, effects: { replayCarType: 'supra' },
  liveries: { cutout: null, supra: { width: 1, height: 1, pixels: new Uint8Array(4), filmed: { light: 1, vivid: 1 } } }, sound: null };
async function readBack(changed, samples = [{ t: 0, x: 1 }, { t: .1, x: null }]) {
  const collection = load().createDriveCollection({ indexedDB: fakeStorage() });
  return collection.read(await collection.save({ photo: 'data:image/jpeg;base64,AA' }, { ...good, ...changed }, samples));
}

test('a reading is handed on as it was written, and one that would take the page down is not opened', async () => {
  const { id, version, samples, ...rest } = await readBack({});
  assert.deepEqual(structuredClone(rest), good);
  assert.deepEqual(Object.keys(rest), Object.keys(good));
  assert.deepEqual(JSON.parse(JSON.stringify(samples)), [{ t: 0, x: 1 }, { t: .1, x: null }]);
  // An hour is long for a drive, and is opened. A tall video is no fault either.
  assert.ok(await readBack({ duration: 3600 }, [{ t: 3600 }]));
  assert.ok(await readBack({ background: { p: new Uint8ClampedArray(640 * 6400 * 4), W: 640, H: 6400, scale: .5 } }));
  for (const duration of [1e6, Infinity, NaN, 0, -1, '12', null, {}]) assert.equal(await readBack({ duration }), null, `${duration}`);
  const { background } = good;
  for (const wrong of [{ W: 1 }, { H: 2 }, { W: 2.5 }, { W: -2, H: -1 }, { W: '2' }, { W: 1e9 }, { p: undefined }, { p: '12345678' }, { p: new Array(8).fill(0) }]) {
    assert.equal(await readBack({ background: { ...background, ...wrong } }), null, JSON.stringify(wrong));
  }
  // More than a canvas can hold on a phone, though all of it is there.
  assert.ok(await readBack({ background: { p: new Uint8ClampedArray(4097 * 4096 * 4), W: 4097, H: 4096, scale: 1 } }) === null);
  assert.equal(await readBack({ background: 'the floor' }), null);
  for (const wrong of [{ 0: 1 }, 'text', 5, [null], [5], [{ t: 1e6 }], [{ t: -1e6 }]]) assert.equal(await readBack({}, wrong), null, JSON.stringify(wrong));
});

test('a broken picture of the car\'s colors is left out, and the drive is opened without it', async () => {
  const { liveries } = good, image = liveries.supra;
  const broken = { huge: { ...image, width: 1e5, height: 1e5 }, short: { ...image, width: 2 }, bare: { width: 1, height: 1 }, word: 'red' };
  assert.deepEqual(structuredClone((await readBack({ liveries: { ...broken, ...liveries } })).liveries), liveries);
  assert.equal((await readBack({ liveries: undefined })).liveries, undefined);
});

test('a little that unpacks to a great deal of text is given up on, packed or not', async () => {
  const page = load(), most = 3600 * 30 * 2048, pack = async parts => new Response(new Blob(parts).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
  const part = ' '.repeat(2 ** 20), long = Array(Math.ceil(most / 2 ** 20) + 1).fill(part);
  const gzip = await pack(long);
  assert.ok(gzip.byteLength < 2 ** 20);
  assert.equal(await page.unpackSavedText({ gzip }), null);
  assert.equal(await page.unpackSavedText({ text: long.join('') }), null);
  // Text of many pieces comes out whole, with the letters that lie across two of them.
  const text = '走る🏁'.repeat(2 ** 17);
  assert.equal(await page.unpackSavedText({ gzip: await pack([text]) }), text);
});

test('one drive with a broken day neither stops the list nor moves the others', async () => {
  const indexedDB = fakeStorage(), collection = load().createDriveCollection({ indexedDB });
  const ids = [];
  for (const saved of [2000, 'today', 1000, 5n, 3000, {}, NaN]) ids.push(await collection.save({ photo: '', saved }, {}, []));
  assert.deepEqual((await collection.list()).map(({ id }) => ids.indexOf(id)), [4, 0, 2, 1, 3, 5, 6]);
  for (const id of ids) await collection.remove(id);
  assert.equal((await collection.list()).length, 0);
});

test('the photo of a drive holds all of it, whichever way the course lies and however close the walls are', () => {
  const { replayWholeAt, aimedReplayCamera, replayRoomAround } = runInNewContext(readPageScripts(...pageScripts.filter(name => !['i18n.js', 'drift-dna.js'].includes(name))) +
    '\n({ replayWholeAt, aimedReplayCamera, replayRoomAround })', { atob, btoa, console, setTimeout });
  for (const [wide, deep] of [[20, 8], [8, 20], [3, 3], [30, 30], [.5, .5]]) {
    const course = { points: Array.from({ length: 60 }, (_, i) => ({ t: i / 30, x: 5 + Math.cos(i / 9) * wide / 2, z: -4 + Math.sin(i / 7) * deep / 2 })) };
    const around = replayRoomAround(course);
    for (const room of [around, { ...around, close: Math.max(...course.points.map(({ z }) => z)) + 4 }]) {
      const { eye, yaw, pitch, lens } = replayWholeAt(course, room, 270 / 480), { camera } = aimedReplayCamera(null, ...eye, yaw, pitch, 0, lens);
      assert.ok(eye[2] < room.close && eye[2] > room.far && eye[1] > 0, `${wide} x ${deep}`);
      for (const { x, z } of course.points) {
        const [across, up, ahead] = camera(x, 0, z);
        assert.ok(ahead > .1 && Math.abs(across / ahead * lens) < .45 && Math.abs(up / ahead * lens) < .41 * 270 / 480, `${wide} x ${deep} at ${x}, ${z}`);
      }
    }
  }
});
