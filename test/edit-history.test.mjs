import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { test } from 'node:test';
import { runInNewContext } from '../test-support/page-context.mjs';
import { readPageScripts } from '../test-support/page-scripts.mjs';

const page = runInNewContext(readPageScripts('edit-history.js', 'drive-collection.js') + '\n({ createEditHistory })', { setTimeout });

// The edit that a storage holding `kept` gives back for a video.
async function find(kept) {
  const answer = result => {
    const request = { result };
    setTimeout(() => request.onsuccess());
    return request;
  };
  const store = { index: () => ({ count: () => answer(1) }), get: () => answer(structuredClone(kept)) };
  const indexedDB = { open: () => answer({ transaction: () => ({ objectStore: () => store }) }) };
  const { record } = await page.createEditHistory({ indexedDB, crypto: webcrypto }).find(new File(['video'], 'drive.mp4'));
  return record;
}

const frame = { W: 2, H: 1, p: new Uint8ClampedArray(8), noise: new Uint8Array(2), scale: .5 };
const edit = {
  id: 'one', size: 5, updated: 1, width: 4, height: 2, tilt: { degrees: 20, estimated: true, confirmed: true }, marker: null, effects: { mode: 'auto' },
  selection: { time: .5, box: { x: 1, y: 1, w: 2, h: 1 }, shape: { length: 2, breadth: 1 }, heading: 0, mask: { w: 2, h: 1, p: new Uint8Array(2) }, cropOrigin: { x: 0, y: 0 }, sprite: { x: 1, y: 1, w: 2, h: 1 } },
  analysis: { version: 5, key: '[]', frames: new Map([[0, { reading: {}, sample: null, correction: undefined }], [1, { reading: {}, sample: { t: 1 / 30, x: 1 } }]]) },
  background: { version: 1, frame },
};

test('an edit is handed on as it was written, with all of its parts or without some', async () => {
  assert.deepEqual(structuredClone(await find(edit)), edit);
  // Where there was little room it was kept without what can be made again, and a car can be chosen without an outline.
  const least = { ...edit, analysis: null, background: null, selection: { ...edit.selection, mask: undefined, sprite: undefined } };
  assert.deepEqual(structuredClone(await find(least)), least);
  const tall = { ...edit, background: { version: 1, frame: { W: 640, H: 6400, p: new Uint8ClampedArray(640 * 6400 * 4), noise: new Uint8Array(640 * 6400), scale: .5 } } };
  assert.ok((await find(tall)).background);
  assert.equal(await find(undefined), undefined);
});

test('a broken part of an edit is left out, and the rest of it stands', async () => {
  const without = async (name, value, told) => assert.deepEqual(structuredClone(await find({ ...edit, [name]: value })), { ...edit, [name]: null }, told);
  for (const wrong of [{ W: 1 }, { H: 1e9 }, { W: 0, H: 0 }, { p: undefined }, { p: 'pixels' }, { noise: undefined }, { noise: new Uint8Array(1) }, { noise: 'xx' }, { scale: NaN }, { scale: 0 }]) {
    await without('background', { version: 1, frame: { ...frame, ...wrong } }, JSON.stringify(wrong));
  }
  await without('background', { version: 1 });
  for (const frames of [undefined, { size: 2 }, new Set([1]), new Map([[0, null]]), new Map([[0, 5]])]) await without('analysis', { ...edit.analysis, frames });
  for (const mask of [{ w: 1e5, h: 1e5 }, { w: 0, h: 1 }, { w: 1.5, h: 2 }, { w: '2', h: 1 }, {}]) await without('selection', { ...edit.selection, mask });
});
