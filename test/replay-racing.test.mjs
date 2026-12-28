import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { readPageScripts } from '../test-support/page-scripts.mjs';

const app = runInNewContext(`${readPageScripts('replay-car-model.js', 'replay-car-types.js', 'replay-livery.js', 'replay-car-finish.js', 'replay-cabin-logos.js',
  'replay-logos.js', 'replay-racing.js', 'replay-cabin.js', 'replay-car.js')}
({ planRacingLogos, replayRacingDesigns, replayRacingSheet, replayCarTypes, replayCarStuff, readLiveryMesh, replayRacingRow, replayCabinLogoShapes, liveryReach })`, { atob });
const { paint, dark, gear, bare } = app.replayCarStuff;

// The stuff that is seen first at a place, looked for apart from the plan: every face under it, one by one.
function firstSeen(faces, on, x, y) {
  const [u, v, deep, sign] = { side: [0, 1, 2, 1], top: [0, 2, 1, 1], over: [0, 2, 1, 1], nose: [2, 1, 0, 1], tail: [2, 1, 0, -1] }[on];
  let near = -Infinity, seen = null;
  for (const { corners: [a, b, c], kind } of faces) {
    const area = (b[u] - a[u]) * (c[v] - a[v]) - (c[u] - a[u]) * (b[v] - a[v]);
    if (Math.abs(area) < 1e-9) continue;
    const s = ((x - a[u]) * (c[v] - a[v]) - (c[u] - a[u]) * (y - a[v])) / area, t = ((b[u] - a[u]) * (y - a[v]) - (x - a[u]) * (b[v] - a[v])) / area;
    if (s < -1e-6 || t < -1e-6 || s + t > 1 + 1e-6) continue;
    const depth = sign * (a[deep] + s * (b[deep] - a[deep]) + t * (c[deep] - a[deep]));
    if (depth > near) { near = depth; seen = kind; }
  }
  return seen;
}
// Only the faces about a logo have to be asked.
const about = (faces, on, [left, right, low, high]) => {
  const [u, v] = { side: [0, 1], top: [0, 2], over: [0, 2], nose: [2, 1], tail: [2, 1] }[on];
  return faces.filter(({ corners }) => {
    const across = corners.map(corner => corner[u]), up = corners.map(corner => corner[v]);
    return Math.min(...across) <= right && Math.max(...across) >= left && Math.min(...up) <= high && Math.max(...up) >= low;
  });
};
const spread = ({ x, y, wide, tall, turn }) => {
  const lying = Math.abs(Math.sin(turn)) > .5, [w, h] = lying ? [tall, wide] : [wide, tall];
  return [x - w / 2, x + w / 2, y - h / 2, y + h / 2];
};

test('every logo of a racing livery is whole on every car: on one panel, with nothing over it and none across another', () => {
  for (const [car, model] of Object.entries(app.replayCarTypes)) for (const [id, design] of Object.entries(app.replayRacingDesigns)) {
    const { logos } = app.planRacingLogos(model, null, design.above), faces = app.readLiveryMesh(model);
    assert.ok(logos.length >= 10, `${car} has ${logos.length} logos`);
    for (const [on, role] of [['side', 'door'], ['top', 'top'], ['top', 'ball']]) assert.ok(logos.some(logo => logo.on === on && logo.role === role), `${car} has no ${role}`);
    for (const logo of logos) {
      const [left, right, low, high] = spread(logo), stuff = logo.role === 'wing' ? [gear, bare] : [paint, dark], near = about(faces, logo.on, [left, right, low, high]);
      for (let i = 0; i <= 24; i++) for (let k = 0; k <= 8; k++) {
        const at = [left + (right - left) * i / 24, low + (high - low) * k / 8];
        assert.ok(stuff.includes(firstSeen(near, logo.on, ...at)), `${id} on ${car}: ${logo.name ?? 'row'} on the ${logo.on} is cut at ${at.map(value => value.toFixed(3))}`);
      }
      if (logo.on === 'side') assert.ok(high < app.liveryReach.up, `${car}: ${logo.name} is above the picture`);
      if (logo.on === 'side' && design.above[logo.role]) assert.ok(low >= design.above[logo.role] - 1e-6);
      for (const other of logos) if (other !== logo && other.on === logo.on) {
        const [l, r, b, t] = spread(other);
        assert.ok(right <= l || r <= left || high <= b || t <= low, `${id} on ${car}: ${logo.name} lies across ${other.name}`);
      }
    }
  }
});

test('the row on a door keeps its logos apart, and the picture has a place for each side', () => {
  const ends = app.replayRacingRow.map(([, at, wide]) => [at - wide / 2, at + wide / 2]);
  for (let i = 1; i < ends.length; i++) assert.ok(ends[i][0] > ends[i - 1][1]);
  assert.ok(ends[0][0] > -.118 && ends.at(-1)[1] < .118);
  const { width, height, ...places } = app.replayRacingSheet, rows = Object.values(places).sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i][0] >= rows[i - 1][0] + rows[i - 1][1]);
  assert.ok(rows.at(-1)[0] + rows.at(-1)[1] <= height);
  // Only a picture with sides that are powers of two can be drawn small without flicker.
  for (const size of [width, height]) assert.equal(Math.log2(size) % 1, 0);
});
