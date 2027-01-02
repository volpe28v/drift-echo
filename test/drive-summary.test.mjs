import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from '../test-support/page-context.mjs';
import { pageScripts, readPageScripts } from '../test-support/page-scripts.mjs';

const source = readPageScripts(...pageScripts.filter(name => !['i18n.js', 'drift-dna.js'].includes(name)));

// A drive along a straight line at two car lengths a second, with the nose `slideAt(t)` degrees off its way.
function slidingDrive(seconds, slideAt, stopped = false) {
  const points = Array.from({ length: Math.round(seconds * 30) + 1 }, (_, i) => {
    const t = i / 30;
    return { t, x: stopped ? 0 : 2 * t, z: 0, travel: 0, heading: slideAt(t) * Math.PI / 180, stopped, roll: 0, pitch: 0 };
  });
  return { points, duration: seconds, carScale: 1, lengthMm: 180, breadth: .43 };
}

test('the cards of a drive show the angle the analysis tells, and a car that never moved has none', () => {
  const { driveOnCards, analyzeDrive } = runInNewContext(source + '\n({ driveOnCards, analyzeDrive })');
  // Thirty degrees for two seconds, and a flick to eighty that is over in a fifth of a second.
  const course = slidingDrive(4, t => t < 1 ? 0 : t < 3 ? 30 : t < 3.2 ? 80 : 0);
  const cards = driveOnCards(course);
  assert.equal(cards.course, course);
  assert.equal(cards.slides.length, course.points.length);
  // The angle that was held, not the flick: the number of the opening card is the number on the laptop.
  assert.equal(cards.peak, analyzeDrive(course).stats.peak);
  assert.ok(cards.peak > 27 && cards.peak < 33, `peak ${cards.peak}`);
  assert.equal(driveOnCards(slidingDrive(2, () => 30, true)), null);
});

test('a time is told to the tenth of a second, and a minute is never sixty seconds long', () => {
  const { formatTimelineTime } = runInNewContext(readFileSync(new URL('../src/i18n.js', import.meta.url), 'utf8') + '\n({ formatTimelineTime })',
    { document: { documentElement: {}, querySelectorAll: () => [] }, navigator: { language: 'ja' }, localStorage: { getItem: () => null, setItem() {} } });
  assert.deepEqual([0, 9.94, 59.94, 59.96, 60, 125.25].map(formatTimelineTime), ['0:00.0', '0:09.9', '0:59.9', '1:00.0', '1:00.0', '2:05.3']);
});

test('the analysis tells its times as the rest of the page does', () => {
  const texts = [];
  const surface = (own = {}) => new Proxy(own, { get: (target, name) => target[name] ?? (name === 'measureText' ? text => ({ width: 6 * String(text).length })
    : /Gradient$/.test(name) ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
  const { analyzeDrive, paintAnalysisGlance, paintAnalysisFrame } = runInNewContext(
    source + '\n({ analyzeDrive, paintAnalysisGlance, paintAnalysisFrame })', { formatTimelineTime: seconds => `clock ${seconds}` });
  const data = analyzeDrive(slidingDrive(4, () => 30));
  const make = (width, height) => ({ width, height, getContext: () => surface() });
  const pen = surface({ canvas: { width: 240, height: 150 }, fillText: text => texts.push(String(text)) });
  paintAnalysisGlance(pen, data, 1.5, {}, make);
  assert.ok(texts.includes('clock 1.5'), texts.join(' | '));
  texts.length = 0;
  paintAnalysisFrame(surface({ canvas: { width: 1280, height: 720 }, fillText: text => texts.push(String(text)) }), 1280, 720,
    { data, laps: null, overlay: null }, 1.5, {}, make, { drone() {}, seat() {} }, key => key);
  assert.ok(texts.includes('clock 1.5 / clock 4'), texts.join(' | '));
});

test('the graph of the analysis is painted again for a picture of another size', () => {
  // The studio shows the screen small, and the movie is then made large with the same kept pictures.
  const surface = (own = {}) => new Proxy(own, { get: (target, name) => target[name] ?? (name === 'measureText' ? text => ({ width: 6 * String(text).length })
    : /Gradient$/.test(name) ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
  const { analyzeDrive, paintAnalysisFrame } = runInNewContext(
    source + '\n({ analyzeDrive, paintAnalysisFrame })', { formatTimelineTime: String });
  const data = analyzeDrive(slidingDrive(4, () => 30)), kept = {};
  const make = (width, height) => {
    const picture = { width, height, strokes: 0 };
    const pen = surface({ canvas: picture, stroke() { picture.strokes++; } });
    return Object.assign(picture, { getContext: () => pen });
  };
  const show = (width, height) => {
    paintAnalysisFrame(surface({ canvas: { width, height } }), width, height, { data, laps: null, overlay: null }, 1.5, kept, make,
      { drone() {}, seat() {} }, key => key);
    return kept.graph;
  };
  const small = show(768, 432), painted = small.strokes;
  assert.ok(painted > 0);
  assert.equal(show(768, 432).strokes, painted, 'the same picture is painted once');
  const large = show(1280, 720);
  assert.notEqual(large, small);
  assert.ok(large.strokes > 0, 'the larger picture has its lines');
});
