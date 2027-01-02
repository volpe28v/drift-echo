import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from '../test-support/page-context.mjs';

const script = readFileSync(new URL('../src/video-source.js', import.meta.url), 'utf8');

function setup(timeout = 100) {
  let added = 0, removed = 0;
  const revoked = [];
  class Video extends EventTarget {
    duration = 4;
    videoWidth = 320;
    readyState = 0;
    seeking = false;
    position = 0;
    completeSeeks = true;
    pause() {}
    removeAttribute() { this.src = ''; }
    load() {
      this.readyState = 0;
      this.error = null;
      if (!this.src || this.src === 'blob:pending') return;
      if (this.src === 'blob:invalid') {
        this.error = { message: 'invalid source' };
        return;
      }
      this.position = 0;
      this.readyState = 2;
      this.dispatchEvent(new Event('loadedmetadata'));
    }
    addEventListener(...args) { added++; super.addEventListener(...args); }
    removeEventListener(...args) { removed++; super.removeEventListener(...args); }
    get currentTime() { return this.position; }
    set currentTime(time) {
      if (!this.completeSeeks) return;
      this.position = time;
      this.dispatchEvent(new Event('seeked'));
    }
  }
  const video = new Video();
  const createVideoSource = runInNewContext(script + '\ncreateVideoSource', {
    setTimeout, clearTimeout, AbortController, DOMException,
    URL: { createObjectURL: file => 'blob:' + file, revokeObjectURL: url => revoked.push(url) },
  });
  return { video, source: createVideoSource(video, timeout), revoked, listeners: () => added - removed };
}

test('replacing a pending video aborts its load and releases only the obsolete URL', async () => {
  const { source, video, revoked, listeners } = setup();
  const first = source.open('pending');
  const firstSignal = source.signal;
  const aborted = assert.rejects(first, { name: 'AbortError' });
  await source.open('valid');
  await aborted;
  assert.ok(firstSignal.aborted);
  assert.deepEqual(revoked, ['blob:pending']);
  assert.equal(video.src, 'blob:valid');
  assert.equal(video.currentTime, .01);
  assert.equal(listeners(), 0);
});

test('a failed load releases its URL and a later selection remains possible', async () => {
  const { source, video, revoked, listeners } = setup();
  await assert.rejects(source.open('invalid'), /invalid source/);
  assert.equal(video.src, '');
  assert.deepEqual(revoked, ['blob:invalid']);
  await source.open('valid');
  await source.reset();
  assert.equal(video.src, 'blob:valid');
  assert.equal(listeners(), 0);
});

test('temporary seeks restore the previous position on both success and failure', async () => {
  const { source, video, listeners } = setup();
  await source.open('valid');
  await source.seek(.75);
  const value = await source.withRestoredPosition(async seek => {
    await seek(2);
    assert.equal(video.currentTime, 2);
    return 42;
  });
  assert.equal(value, 42);
  assert.equal(video.currentTime, .75);
  await assert.rejects(source.withRestoredPosition(async seek => {
    await seek(3);
    throw new Error('frame read failed');
  }), /frame read failed/);
  assert.equal(video.currentTime, .75);
  assert.equal(listeners(), 0);
});

test('a stale seek event cannot finish a seek and timeout cleans up its listeners', async () => {
  const { source, video, listeners } = setup(15);
  await source.open('valid');
  video.completeSeeks = false;
  const pending = source.seek(2);
  video.dispatchEvent(new Event('seeked'));
  await assert.rejects(pending, /timed out/);
  assert.equal(video.currentTime, .01);
  assert.equal(listeners(), 0);
});

test('an interrupted frame search does not seek back on a replacement video', async () => {
  const { source, video, listeners } = setup();
  await source.open('first');
  await source.seek(1);
  await source.withRestoredPosition(async seek => {
    await seek(2);
    await source.open('replacement');
  });
  assert.equal(video.src, 'blob:replacement');
  assert.equal(video.currentTime, .01);
  assert.equal(listeners(), 0);
});
