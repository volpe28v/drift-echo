import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { pageScripts, readPageScripts } from '../test-support/page-scripts.mjs';

const source = readPageScripts(...pageScripts.filter(name => !['i18n.js', 'drift-dna.js'].includes(name)));
const { replayRoadLine, replayRoadShape, createReplayRoad, createReplayDirt } =
  runInNewContext(source + '\n({ replayRoadLine, replayRoadShape, createReplayRoad, createReplayDirt })');

// Round a circle of three car lengths, once in `period` seconds.
function round(seconds, period) {
  const points = [];
  for (let i = 0; i <= seconds * 30; i++) {
    const t = i / 30, turn = t / period * Math.PI * 2;
    points.push({ t, x: Math.cos(turn) * 3, z: Math.sin(turn) * 3, travel: turn + Math.PI / 2, heading: turn + Math.PI / 2 + .5,
      distance: t, roll: 0, pitch: 0 });
  }
  return { points, duration: seconds, carScale: 1, lengthMm: 155 };
}
const straight = { points: Array.from({ length: 200 }, (_, i) => ({ t: i / 30, x: i / 15, z: 0, travel: 0, heading: 0, distance: i / 15, roll: 0, pitch: 0 })),
  duration: 199 / 30, carScale: 1, lengthMm: 155 };

test('the road is the lap where the drive goes round and the way it went where it does not, in even steps', () => {
  const lapped = replayRoadLine(round(13, 4));
  assert.equal(lapped.closed, true);
  // Once round a circle of three car lengths, and no more than once however many laps were driven.
  const along = lapped.line.length * lapped.step;
  assert.ok(Math.abs(along - 2 * Math.PI * 3) < 1, `a lap of ${along}`);
  for (const [x, z] of lapped.line) assert.ok(Math.abs(Math.hypot(x, z) - 3) < .15, `${x} ${z}`);
  const gone = replayRoadLine(straight);
  assert.equal(gone.closed, false);
  for (let i = 1; i < gone.line.length; i++) {
    const [ax, az] = gone.line[i - 1], [bx, bz] = gone.line[i];
    assert.ok(Math.abs(Math.hypot(bx - ax, bz - az) - gone.step) < 1e-6);
  }
  assert.ok(gone.line.at(-1)[0] - gone.line[0][0] > 12);
  // Too little of a drive makes no road.
  assert.equal(replayRoadLine({ ...straight, points: straight.points.slice(0, 5), duration: 4 / 30 }), null);
});

test('the road is as wide to each side as the car strayed there, and no narrower than the car needs', () => {
  const line = Array.from({ length: 81 }, (_, i) => [i * .25, 0]);
  // The car ran a length to one side in the middle of the road, and once far off it altogether.
  const driven = [[10, 1], [10.1, 1], [5, 3]];
  const { sides, edge, halves } = replayRoadShape({ line, closed: false, driven, step: .25 });
  for (const [x, z] of sides) assert.ok(Math.abs(x) < 1e-9 && Math.abs(Math.abs(z) - 1) < 1e-9);
  const toward = sides[40][1] > 0 ? 1 : 0, away = 1 - toward;
  assert.ok(halves[toward][40] > 1.5 && halves[toward][40] <= 1.6 + 1e-9, String(halves[toward][40]));
  assert.equal(halves[away][40], .75);
  // Far from where it strayed, and where it was off the road, the road keeps the least width.
  assert.equal(halves[toward][0], .75);
  assert.equal(halves[toward][20], .75);
  assert.equal(halves[away][20], .75);
  // The width comes on gradually along the road.
  assert.ok(halves[toward][33] > .75 && halves[toward][33] < halves[toward][40]);
  assert.deepEqual([...edge(40, 1, 2)], [10 + sides[40][0] * 2, sides[40][1] * 2]);
});

test('a road that closes takes its width round the join', () => {
  const count = 48, line = Array.from({ length: count }, (_, i) => [Math.cos(i / count * Math.PI * 2) * 2, Math.sin(i / count * Math.PI * 2) * 2]);
  const { halves } = replayRoadShape({ line, closed: true, driven: [[3, 0]], step: .25 });
  const wide = halves.find(side => side[0] > .75);
  assert.ok(wide, 'neither side widened');
  assert.ok(wide[count - 2] > .75 && wide[2] > .75);
});

test('without a page to draw on there is no road and no track of earth, and the garage is kept', () => {
  assert.equal(createReplayDirt(round(13, 4)), null);
  assert.equal(typeof createReplayRoad, 'function');
});
