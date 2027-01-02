import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from '../test-support/page-context.mjs';
import { pageScripts, readPageScripts } from '../test-support/page-scripts.mjs';

const source = readPageScripts(...pageScripts.filter(name => !['i18n.js', 'drift-dna.js'].includes(name)));
const { layStillRubber, stillRubberUntil } = runInNewContext(source + '\n({ layStillRubber, stillRubberUntil })');
const rate = 30, origin = { x: 100, y: 200 }, carLength = 50;

// A drive along a straight line at two car lengths a second, with the nose `slideAt(t)` degrees off its way. The
// picture is the floor itself, seen from right above, fifty pixels to a car.
function slidingCourse(seconds, slideAt, more = {}) {
  const points = Array.from({ length: Math.round(seconds * rate) + 1 }, (_, i) => {
    const t = i / rate;
    return { t, x: 2 * t, z: 0, travel: 0, heading: slideAt(t) * Math.PI / 180, stopped: false };
  });
  return { points, origin, carLength, carScale: 1, projection: null, ...more };
}
const middle = ({ wide }) => [(wide[0] + wide[2]) / 2, (wide[1] + wide[3]) / 2];

test('rubber is laid by the two rear wheels where the car slides, and none where it runs straight', () => {
  const course = slidingCourse(4, t => t >= 1 && t < 3 ? 40 : 0), tracks = layStillRubber(course);
  assert.equal(tracks.length, 2);
  for (const track of tracks) {
    const straight = track.filter(at => at && at.t < .9), slid = track.filter(at => at && at.t > 1.6 && at.t < 2.9);
    assert.ok(straight.length > 20 && slid.length > 30, `${straight.length} ${slid.length}`);
    // As faint as under a camera that moves.
    for (const at of straight) assert.equal(at.dark, 0);
    for (const at of slid) assert.ok(at.dark > .25 && at.dark <= .34, String(at.dark));
    for (const at of slid) {
      // Behind the middle of the car, which is where the course is, along the way its nose points.
      const car = course.points[Math.round(at.t * rate)], [x, y] = middle(at);
      const back = -((x - origin.x - car.x * carLength) * Math.cos(car.heading) + (y - origin.y - car.z * carLength) * Math.sin(car.heading)) / carLength;
      assert.ok(Math.abs(back - .31) < .01, String(back));
      // The mark is narrower than its soft edge, and both lie across the way the wheel goes.
      const broad = Math.hypot(at.wide[2] - at.wide[0], at.wide[3] - at.wide[1]), thin = Math.hypot(at.narrow[2] - at.narrow[0], at.narrow[3] - at.narrow[1]);
      assert.ok(Math.abs(broad - .1 * carLength) < .01 && Math.abs(thin - .056 * carLength) < .01, `${broad} ${thin}`);
      assert.ok(Math.abs(at.wide[2] - at.wide[0]) < .01, String(at.wide));
    }
  }
  // The two wheels are as far apart as those of the car in the garage.
  const [left, right] = tracks.map(track => middle(track.find(at => at?.t > 2)));
  assert.ok(Math.abs(Math.hypot(left[0] - right[0], left[1] - right[1]) - .36 * carLength) < .5);
  // A car that is drawn larger has its wheels further out.
  const large = layStillRubber(slidingCourse(4, () => 40, { carScale: 1.5 })).map(track => middle(track.find(at => at?.t > 2)));
  assert.ok(Math.abs(Math.hypot(large[0][0] - large[1][0], large[0][1] - large[1][1]) - .54 * carLength) < .5);
});

test('rubber lies in the picture where the floor is seen there, and is parted where the car was lost', () => {
  const flat = layStillRubber(slidingCourse(3, () => 40));
  // A floor that is seen askew: its places are taken into the picture as the floor of the video tells.
  const projection = { toImage: (x, y) => y > 1000 ? null : { x: x * .5 + y * .1 + 7, y: y * .25 - 3 } };
  const askew = layStillRubber(slidingCourse(3, () => 40, { projection }));
  flat[0].forEach((at, i) => {
    if (!at) return;
    const seen = projection.toImage(at.wide[0], at.wide[1]);
    assert.ok(Math.hypot(askew[0][i].wide[0] - seen.x, askew[0][i].wide[1] - seen.y) < 1e-6);
  });
  // A place of the floor that is not in the picture at all parts the mark.
  const beyond = layStillRubber(slidingCourse(3, () => 40, { projection: { toImage: (x, y) => x > 300 && x < 320 ? null : { x, y } } }));
  assert.ok(beyond[0].some((at, i) => !at && beyond[0][i - 1] && beyond[0].slice(i).some(Boolean)));
  // So does a time in which the car was not read, and a leap. Nothing is drawn across either.
  const course = slidingCourse(4, () => 40);
  course.points = course.points.filter(({ t }) => t < 1 || t > 1.5).map(point => point.t > 3 ? { ...point, z: 5 } : point);
  for (const track of layStillRubber(course)) {
    const parts = track.reduce((parts, at) => { if (at) parts.at(-1).push(at); else parts.push([]); return parts; }, [[]]).filter(part => part.length);
    assert.equal(parts.length, 3);
    assert.ok(parts[0].at(-1).t < 1 && parts[1][0].t > 1.5 && parts[1].at(-1).t <= 3 && parts[2][0].t > 3);
    // A mark begins anew after it, and is not dark at once from the slide before.
    assert.equal(parts[1][0].dark, 0);
  }
  // A car that stands, or one that turns on the spot, lays none.
  const still = slidingCourse(2, () => 40);
  still.points = still.points.map(point => ({ ...point, x: 0 }));
  assert.ok(layStillRubber(still).every(track => track.every(at => !at || at.dark === 0)));
});

test('every piece of a mark is laid once, when the wheel has come to it, however long the car slides', () => {
  const seconds = 120, tracks = layStillRubber(slidingCourse(seconds, () => 40)), next = [0, 0], width = 40000, height = 400;
  assert.equal(stillRubberUntil(tracks, next, -.1, width, height).length, 0);
  const all = stillRubberUntil(layStillRubber(slidingCourse(seconds, () => 40)), [0, 0], seconds, width, height);
  let laid = 0, most = { early: 0, late: 0 }, reached = 0;
  for (let i = 0; i <= seconds * rate; i++) {
    const pieces = stillRubberUntil(tracks, next, i / rate, width, height);
    laid += pieces.length;
    most[i < 60 * rate ? 'early' : 'late'] = Math.max(most[i < 60 * rate ? 'early' : 'late'], pieces.length);
    // Nothing lies ahead of the rear wheels of the moment.
    for (const { right } of pieces) reached = Math.max(reached, right - (origin.x + (2 * i / rate - .31 * Math.cos(40 * Math.PI / 180)) * carLength));
  }
  // One piece for each wheel in a picture, in the second minute as in the first.
  assert.ok(most.early >= 2 && most.early <= 4, String(most.early));
  assert.equal(most.late, most.early);
  assert.equal(laid, all.length);
  assert.ok(laid > seconds * rate, String(laid));
  assert.ok(reached < .2 * carLength, String(reached));
  // Asked again, there is nothing more to lay.
  assert.equal(stillRubberUntil(tracks, next, seconds + 9, width, height).length, 0);
  // A piece lies over the one before it, so that no gap shows between them, and is as wide as the mark.
  const [first, second] = all.filter(({ wide }) => wide.length === 6);
  assert.ok(first && second && second.left < first.right && second.right > first.right);
  assert.ok(Math.abs(first.bottom - first.top - .1 * carLength) < 2);
  // What lies outside the picture is not laid, nor what is too faint to be seen.
  const shown = stillRubberUntil(layStillRubber(slidingCourse(seconds, () => 40)), [0, 0], seconds, 600, height);
  assert.ok(shown.length > 20 && shown.length < all.length / 10 && shown.every(({ left }) => left <= 600));
  assert.equal(stillRubberUntil(layStillRubber(slidingCourse(4, () => 3)), [0, 0], 4, width, height).length, 0);
});

test('the marks of the tires are asked for with a box that is seen under either camera, and is empty at first', () => {
  const page = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8'), style = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  const box = page.match(/<label class="([^"]+)"><input id="tireMarks" type="checkbox"( checked)?>/);
  assert.ok(box);
  assert.equal(box[2], undefined);
  // Its own kind of box: the one of the sounds is hidden under a still camera, and those of the zoom under one that moves.
  assert.equal(box[1], 'rubberOption');
  for (const id of ['movingTires', 'movingEngine']) assert.match(page, new RegExp(`<label class="tireMarksOption">(?:<span[^>]*>[^<]*</span>)?<(?:input|select) id="${id}"`));
  assert.match(style, /^\.tireMarksOption \{ display: none; \}$/m);
  assert.match(style, /^\.rubberOption, \.cameraMoves \.tireMarksOption \{ display: flex;/m);
  assert.equal(/\.cameraMoves[^{]*\.rubberOption[^{]*\{[^}]*display:\s*none/.test(style), false);
  // It is not offered with the 3D effect, whose road has the marks of its own.
  assert.match(style, /#shiftSettings:not\(\.hidden\) ~ :is\(\.zoomOption, \.rubberOption\) \{display:none\}/);
});
