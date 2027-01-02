import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from '../test-support/page-context.mjs';

const source = readFileSync(new URL('../src/replay-fullscreen.js', import.meta.url), 'utf8');

function setUp({ phone, native }) {
  const names = () => {
    const held = new Set();
    return { held, toggle: (name, on) => on ? held.add(name) : held.delete(name), remove: name => held.delete(name) };
  };
  const listeners = {}, fits = [], calls = [];
  const listen = (type, listener) => { listeners[type] = listener; };
  const stage = { classList: names(), addEventListener: listen,
    removeEventListener(type, fn) { if (listeners[type] === fn) delete listeners[type]; } }, button = {}, root = { classList: names(), style: { setProperty() {}, removeProperty() {} } };
  const sheet = { documentElement: root, fullscreenElement: null, addEventListener: listen,
    exitFullscreen() { calls.push('exit'); sheet.fullscreenElement = null; return Promise.resolve(); } };
  if (native) stage.requestFullscreen = async () => { calls.push('full'); sheet.fullscreenElement = stage; };
  const page = { scrollX: 0, scrollY: 320, scrollTo(pos) { this.restored = pos.top; }, innerWidth: 375, innerHeight: 812, addEventListener: listen,
    matchMedia: () => ({ matches: phone }),
    screen: native ? { orientation: { lock: async way => { calls.push(way); }, unlock: () => calls.push('unlock') } } : {} };
  const create = runInNewContext(source + '\ncreateReplayFullscreen', { setUiText(element, key) { element.text = key; } });
  const full = create({ stage, button, viewer: { fit: shown => fits.push(shown) }, page, sheet });
  return { full, stage, button, root, sheet, page, listeners, fits, calls };
}

test('an upright phone that cannot go full screen shows the replay on its side until it is turned', async () => {
  const { stage, button, root, page, listeners, fits } = setUp({ phone: true, native: false });
  assert.equal(button.text, 'replayFull');
  await button.onclick();
  assert.deepEqual([...stage.classList.held].sort(), ['replayFull', 'replayTurned']);
  assert.equal(root.classList.held.has('replayFullOpen'), true);
  assert.equal(button.text, 'replayFullExit');
  assert.deepEqual({ ...fits.at(-1) }, { full: true, turned: true });

  Object.assign(page, { innerWidth: 812, innerHeight: 375 });
  listeners.resize();
  assert.equal(stage.classList.held.has('replayTurned'), false);
  assert.deepEqual({ ...fits.at(-1) }, { full: true, turned: false });

  listeners.keydown({ key: 'Escape' });
  assert.equal(stage.classList.held.size, 0);
  assert.equal(root.classList.held.size, 0);
  assert.equal(button.text, 'replayFull');
  assert.deepEqual({ ...fits.at(-1) }, { full: false, turned: false });
  const settled = fits.length;
  listeners.resize();
  assert.equal(fits.length, settled);
});

test('the garage in the page keeps the picture live in the shape the page gives it, before and after filling the window', async () => {
  const { full, stage, button, listeners, fits } = setUp({ phone: false, native: false });
  full.stay(true);
  assert.deepEqual({ ...fits.at(-1) }, { full: true, turned: false });
  assert.equal(stage.classList.held.size, 0);
  // The page was resized: the picture is fitted to its place again.
  const before = fits.length;
  listeners.resize();
  assert.equal(fits.length, before + 1);
  await button.onclick();
  await button.onclick();
  assert.equal(stage.classList.held.size, 0);
  assert.deepEqual({ ...fits.at(-1) }, { full: true, turned: false });
  full.stay(false);
  assert.deepEqual({ ...fits.at(-1) }, { full: false, turned: false });
});

test('a narrow window on a desk is filled as it is', async () => {
  const { stage, button } = setUp({ phone: false, native: false });
  await button.onclick();
  assert.deepEqual([...stage.classList.held], ['replayFull']);
});

test('a browser that can go full screen does, asks for the wide way, and closes with it', async () => {
  const { stage, button, sheet, listeners, calls } = setUp({ phone: true, native: true });
  await button.onclick();
  assert.deepEqual(calls, ['full', 'landscape']);
  assert.equal(stage.classList.held.has('replayFull'), true);
  // Leaving the browser's full screen by its own gesture closes this one too.
  sheet.fullscreenElement = null;
  listeners.fullscreenchange();
  assert.equal(stage.classList.held.size, 0);
  assert.deepEqual(calls, ['full', 'landscape', 'unlock']);

  await button.onclick();
  await button.onclick();
  assert.deepEqual(calls.slice(-2), ['unlock', 'exit']);
  assert.equal(stage.classList.held.size, 0);
});

test('garage locks gestures except tray scrolling and restores the page on exit', async () => {
  const { full, page, listeners } = setUp({ phone: true, native: false });
  await full.enter();
  page.scrollY = 0;
  for (const [tray, fingers, expected] of [[false, 1, true], [true, 1, false], [true, 2, true]]) {
    let blocked = false;
    listeners.touchmove({ touches: Array(fingers), cancelable: true,
      target: { closest: selector => tray && selector.includes('.garageTray') },
      preventDefault() { blocked = true; } });
    assert.equal(blocked, expected);
  }
  // The buttons of a medley are the way out of it on a phone: a finger that slides a little on them still taps. The picture around
  // them is held still, and so is everything under two fingers.
  for (const [within, fingers, expected] of [[['.medleyBar', '.medley'], 1, false], [['.medleyBar', '.medley'], 2, true], [['.medley'], 1, true]]) {
    let blocked = false;
    listeners.touchmove({ touches: Array(fingers), cancelable: true,
      target: { closest: selector => selector.split(', ').some(name => within.includes(name)) }, preventDefault() { blocked = true; } });
    assert.equal(blocked, expected, `${within} ${fingers}`);
  }
  full.leave();
  assert.equal(listeners.touchmove, undefined);
  assert.equal(page.restored, 320);
});
