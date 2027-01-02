import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from '../test-support/page-context.mjs';
import { readPageScripts } from '../test-support/page-scripts.mjs';

const app = runInNewContext(`${readPageScripts('replay-car-model.js', 'replay-car-types.js', 'replay-livery.js', 'replay-car-finish.js', 'replay-cabin-logos.js',
  'replay-logos.js', 'replay-racing.js', 'replay-cabin.js', 'replay-car.js')}
({ planRacingLogos, replayRacingDesigns, replayRacingSheet, replayCarTypes, replayCarStuff, readLiveryMesh, replayRacingRow, replayCabinLogoShapes, liveryReachOf, roundReplayBody, replayCarFragmentShader,
  replayRacingGrounds, replayCarOf, replayWingsFor })`, { atob, btoa });
const { paint, dark, gear, bare } = app.replayCarStuff;

// Several tests ask for the same plan, which takes long to work out and depends on nothing but the car and how high the
// logos have to be: each is worked out once. No test changes one.
const plans = new Map(), planLogos = app.planRacingLogos;
app.planRacingLogos = (model, drawn, above) => {
  assert.equal(drawn, null);
  const key = JSON.stringify(above), known = plans.get(model) ?? plans.set(model, new Map()).get(model);
  if (!known.has(key)) known.set(key, planLogos(model, drawn, above));
  return known.get(key);
};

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
      if (logo.on === 'side') assert.ok(high < app.liveryReachOf(model).up, `${car}: ${logo.name} is above the picture`);
      if (logo.on === 'side' && design.above[logo.role]) assert.ok(low >= design.above[logo.role] - 1e-6);
      for (const other of logos) if (other !== logo && other.on === logo.on) {
        const [l, r, b, t] = spread(other);
        assert.ok(right <= l || r <= left || high <= b || t <= low, `${id} on ${car}: ${logo.name} lies across ${other.name}`);
      }
    }
  }
});

// The body as it is drawn: its faces rounded, each corner with its place and the way it looks.
function drawnFaces(model) {
  const bytes = text => Uint8Array.from(atob(text), letter => letter.charCodeAt(0));
  const { vertices, order } = app.roundReplayBody(bytes(model.body.vertices), new Uint16Array(bytes(model.body.indices).buffer), model.shaped);
  const view = new DataView(vertices.buffer), corner = index => ({ at: [0, 2, 4].map(k => view.getInt16(index * 10 + k, true) / model.positionScale), look: [6, 7, 8].map(k => view.getInt8(index * 10 + k)) });
  return Array.from({ length: order.length / 3 }, (_, i) => [0, 1, 2].map(k => corner(order[i * 3 + k])));
}

test('the paint shows the nose, the tail and every sticker wherever they are, and not the picture from another side', () => {
  // How the shader mixes its pictures. Where it changes, so does what is worked out below.
  assert.match(app.replayCarFragmentShader, /mix\(mix\(side, end, smoothstep\(\.60, \.72, abs\(n\.x\)\)\), top, smoothstep\(\.38, \.86, n\.y\) \* smoothstep\(\.07, \.10, panel\.y\)\)/);
  const smooth = (from, to, value) => { const t = Math.max(0, Math.min(1, (value - from) / (to - from))); return t * t * (3 - 2 * t); };
  for (const [car, model] of Object.entries(app.replayCarTypes)) {
    const faces = drawnFaces(model);
    for (const [id, design] of Object.entries(app.replayRacingDesigns)) for (const logo of app.planRacingLogos(model, null, design.above).logos.filter(({ on, role }) => on === 'nose' || on === 'tail' || role === 'badge')) {
      const [left, right, low, high] = spread(logo), [u, v, deep, sign] = { side: [0, 1, 2, 1], top: [0, 2, 1, 1], nose: [2, 1, 0, 1], tail: [2, 1, 0, -1] }[logo.on];
      const near = faces.filter(face => { const across = face.map(({ at }) => at[u]), up = face.map(({ at }) => at[v]); return Math.min(...across) <= right && Math.max(...across) >= left && Math.min(...up) <= high && Math.max(...up) >= low; });
      for (let i = 0; i <= 40; i++) for (let k = 0; k <= 20; k++) {
        const x = left + (right - left) * i / 40, y = low + (high - low) * k / 20;
        let first = -Infinity, share = 0;
        for (const [a, b, c] of near) {
          const area = (b.at[u] - a.at[u]) * (c.at[v] - a.at[v]) - (c.at[u] - a.at[u]) * (b.at[v] - a.at[v]);
          if (Math.abs(area) < 1e-10) continue;
          const s = ((x - a.at[u]) * (c.at[v] - a.at[v]) - (c.at[u] - a.at[u]) * (y - a.at[v])) / area, t = ((b.at[u] - a.at[u]) * (y - a.at[v]) - (x - a.at[u]) * (b.at[v] - a.at[v])) / area;
          if (s < -1e-6 || t < -1e-6 || s + t > 1 + 1e-6) continue;
          const mixed = (p, q, r) => p * (1 - s - t) + q * s + r * t, depth = sign * mixed(a.at[deep], b.at[deep], c.at[deep]);
          if (depth <= first) continue;
          first = depth;
          const look = [0, 1, 2].map(axis => mixed(a.look[axis], b.look[axis], c.look[axis])), size = Math.hypot(...look);
          const over = smooth(.38, .86, look[1] / size) * smooth(.07, .10, mixed(a.at[1], b.at[1], c.at[1])), end = smooth(.60, .72, Math.abs(look[0] / size));
          share = logo.on === 'top' ? over : (1 - over) * (logo.on === 'side' ? 1 - end : end);
        }
        // The nose of the Supra rounds off under the corners of its logo, down to .44.
        assert.ok(share > .40, `${id} on ${car}: ${logo.name} on the ${logo.on} fades at ${[x, y].map(value => value.toFixed(4))}: ${share.toFixed(2)}`);
      }
    }
  }
});

test('no gap and no crease that a car tells of its side runs through a logo there', () => {
  const told = Object.entries(app.replayCarTypes).filter(([, model]) => model.seams?.creases.length || model.seams?.gaps?.length);
  assert.ok(told.length);
  for (const [car, model] of told) for (const [id, design] of Object.entries(app.replayRacingDesigns)) {
    const logos = app.planRacingLogos(model, null, design.above).logos.filter(({ on }) => on === 'side');
    // Where the door itself is folded there is no room for a whole row.
    for (const role of model.seams.folds?.length ? ['door'] : ['door', 'row']) assert.ok(logos.some(logo => logo.role === role), `${car} has no ${role}`);
    for (const line of [...model.seams.gaps, ...model.seams.creases]) for (let i = 1; i < line.length; i++) for (let t = 0; t <= 1; t += .02) {
      const [x, y] = [0, 1].map(k => line[i - 1][k] + (line[i][k] - line[i - 1][k]) * t);
      for (const logo of logos) {
        const [left, right, low, high] = spread(logo), off = Math.hypot(Math.max(left - x, 0, x - right), Math.max(low - y, 0, y - high));
        // The dark of a crease is half this wide to either side of its line.
        assert.ok(off > .0026, `${id} on ${car}: a line at ${[x, y].map(value => value.toFixed(3))} runs through ${logo.name ?? 'the row'}`);
      }
    }
  }
});

test('a car in a racing livery is covered in the logos of all its sponsors, whatever wing it has, and evenly on the right and on the left', () => {
  const makers = { mrd: ['mrd', 'mrdOrange'], zero: ['zero'], smile: ['smile', 'smileBand', 'smileWhite', 'smileWord'], ball: ['ball', 'ballWhite'], hrd: ['hrd'], labo: ['labo', 'laboBar', 'laboWord'] };
  const worn = new Set(), counts = [];
  for (const type of Object.keys(app.replayCarTypes).filter(name => !name.endsWith('Stock'))) for (const kit of ['aero', 'stock']) for (const wing of app.replayWingsFor(type)) for (const [id, design] of Object.entries(app.replayRacingDesigns)) {
    // Another wing is tried on one kit under one design, as the search takes its time.
    if (wing !== 'own' && (kit === 'stock' || id !== 'mrdBlade')) continue;
    const { logos } = app.planRacingLogos(app.replayCarOf(type, kit, wing), null, design.above), name = `${id} on ${type} ${kit} ${wing}`;
    const names = logos.map(logo => logo.name), stickers = logos.filter(({ role }) => role === 'badge');
    for (const own of names) worn.add(own);
    assert.ok(logos.length >= 22, `${name} has ${logos.length} logos`);
    if (wing === 'own') counts.push(logos.length);
    // The roof is left calm: what is on it stands in one line, and no more than four.
    const roof = logos.filter(({ on, x, y }) => on === 'top' && x > -.26 && x < .06 && Math.abs(y) < .13);
    assert.ok(roof.length <= 4 && roof.every(({ y }) => Math.abs(y) < .01), `${name} has ${roof.length} logos on its roof`);
    for (const [maker, theirs] of Object.entries(makers)) assert.ok(names.some(own => theirs.includes(own)), `${name} has nothing of ${maker}`);
    // The one on the doors is the largest.
    const door = logos.find(({ role }) => role === 'door');
    for (const logo of logos) if (logo !== door && logo.role !== 'row') assert.ok(logo.wide < door.wide * .75, `${name}: ${logo.name} is as large as the one on the doors`);
    for (const logo of stickers) {
      assert.ok(Object.hasOwn(app.replayRacingGrounds, logo.name), `${logo.name} has no ground`);
      const across = logo.on === 'top' ? 'y' : 'x', along = across === 'x' ? 'y' : 'x';
      if (logo.on === 'side' || Math.abs(logo[across]) < .01) continue;
      assert.ok(stickers.some(other => other.on === logo.on && other.name === logo.name && Math.abs(other[across] + logo[across]) < .01 && Math.abs(other[along] - logo[along]) < .01), `${name}: ${logo.name} is on one half of the ${logo.on} only`);
    }
  }
  // One place that is lost on most cars shows here, where the car with the fewest does not have it.
  const usual = counts.reduce((sum, count) => sum + count, 0) / counts.length;
  assert.ok(usual >= 27, `a car has ${usual} logos on average`);
  for (const name of ['mrdOrange', 'smileBand', 'ball', 'labo', 'laboBar']) assert.ok(worn.has(name), `no car wears ${name}`);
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
