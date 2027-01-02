import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shapeCoupe, stockCoupe } from '../scripts/car-coupes.mjs';
import { shapeWings } from '../scripts/car-wings.mjs';
import { runInNewContext } from '../test-support/page-context.mjs';
import { readPageScripts } from '../test-support/page-scripts.mjs';

const app = runInNewContext(`${readPageScripts('replay-car-model.js', 'replay-car-types.js', 'replay-livery.js', 'replay-car-finish.js', 'replay-cabin-logos.js',
  'replay-logos.js', 'replay-racing.js', 'replay-cabin.js', 'replay-car.js', 'car-capture.js')}
({ replayCarOf, replayCarWings, replayWingsFor, replayCarNameOf, replayCarTypes, replayCarWingMeshes, replayCarFragmentShader, replayCarStuff, readLiveryMesh, findReplayWing,
  planRacingLogos, replayRacingDesigns, readCarCaptureSide, carCaptureViews, roundReplayBody })`, { atob, btoa });
const types = Object.keys(app.replayCarTypes).filter(name => !name.endsWith('Stock')), kits = ['aero', 'stock'], shaped = ['gt3d', 'flat', 'hoop', 'duck'];
const stuff = app.replayCarStuff, count = model => atob(model.body.indices).length / 6;
// The faces of the body of a car, without its wheels, and those of its wing.
const split = model => {
  const faces = app.readLiveryMesh(model), from = model.wing?.from ?? count(model);
  return { rest: faces.slice(0, from), wing: faces.slice(from, count(model)) };
};
const same = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));
const pointsOf = faces => faces.flatMap(({ corners }) => corners);
const every = check => { for (const type of types) for (const kit of kits) for (const wing of app.replayWingsFor(type)) check(app.replayCarOf(type, kit, wing), `${type} ${kit} ${wing}`, { type, kit, wing }); };
// What lies uppermost at a place: how high, and of what stuff.
const groundOf = faces => (x, z) => {
  let top = -1, kind = null;
  for (const { corners: [a, b, c], kind: own } of faces) {
    const area = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
    if (Math.abs(area) < 1e-9) continue;
    const u = ((b[0] - x) * (c[2] - z) - (c[0] - x) * (b[2] - z)) / area, v = ((c[0] - x) * (a[2] - z) - (a[0] - x) * (c[2] - z)) / area, up = u * a[1] + v * b[1] + (1 - u - v) * c[1];
    if (Math.min(u, v, 1 - u - v) > -.001 && up > top) { top = up; kind = own; }
  }
  return { top, kind };
};

test('a car is one model for each choice, and its own wing stands in for what does not fit', () => {
  same(app.replayCarWings, ['own', 'none', ...shaped]);
  for (const type of types) same(app.replayWingsFor(type), type === 'yaris' ? ['own', 'none'] : app.replayCarWings);
  every((model, name, { type, kit, wing }) => {
    assert.equal(model, app.replayCarOf(type, kit, wing), name);
    assert.equal(app.replayCarNameOf(model), kit === 'stock' ? `${type}Stock` : type, name);
    if (wing !== 'own' && wing !== 'none') assert.notEqual(model, app.replayCarOf(type, kit), name);
  });
  for (const type of types) assert.equal(app.replayCarOf(type, 'stock'), app.replayCarTypes[`${type}Stock`]);
  assert.equal(app.replayCarOf('supra', 'aero'), app.replayCarTypes.supra);
  assert.equal(app.replayCarOf('supra', 'aero', 'toString'), app.replayCarTypes.supra);
  assert.equal(app.replayCarOf('yaris', 'aero', 'gt3d'), app.replayCarTypes.yaris);
  assert.equal(app.replayCarOf('no such car', 'aero', 'own'), app.replayCarTypes.sedan);
  assert.equal(app.replayWingsFor('constructor').length, 6);
});

test('no car takes more faces than the ones they replaced, whatever wing is on it', () => {
  const bytes = text => Uint8Array.from(atob(text), letter => letter.charCodeAt(0));
  every((model, name) => {
    const { body, wheel, shaped } = model, faces = app.roundReplayBody(bytes(body.vertices), new Uint16Array(bytes(body.indices).buffer), shaped).order.length / 3 + 4 * bytes(wheel.indices).length / 6;
    assert.ok(faces < 10000, `${name}: ${faces}`);
  });
});

test('only the wing differs between the choices: every other face of the car stays as it is', () => {
  every((model, name, { type, kit, wing }) => {
    const own = split(app.replayCarOf(type, kit)), other = split(model);
    same(other.rest, own.rest);
    assert.equal(other.wing.length > 0, wing === 'own' ? Boolean(app.replayCarOf(type, kit).wing) : wing !== 'none', name);
    assert.ok(other.wing.length <= 200, `${name}: ${other.wing.length} faces`);
    for (const { corners } of other.wing) for (const [x, y] of corners) assert.ok(x < -.34 && x > -.52 && y > .17, `${name} ${x} ${y}`);
    assert.equal(app.findReplayWing(app.readLiveryMesh(model), model).length, other.wing.length, name);
  });
  // The kits that came with a wing still have one, and what they share with the roof or the glass is none of it.
  for (const type of types) assert.ok(app.replayCarOf(type, 'aero').wing, type);
  assert.ok(split(app.replayCarOf('gr86', 'aero')).wing.every(({ kind }) => kind === stuff.gear || kind === stuff.bare));
});

test('a wing stands no higher than the roof and no wider than the car, but for the tall one that the DDS28 came with', () => {
  every((model, name, { type, wing: kind }) => {
    const { rest, wing } = split(model);
    if (!wing.length) return;
    const roof = Math.max(...pointsOf(rest).filter(([x]) => x > -.25 && x < .1).map(([, up]) => up)), half = Math.max(...pointsOf(rest).map(([, , z]) => Math.abs(z)));
    assert.ok(Math.max(...pointsOf(wing).map(([, up]) => up)) <= roof + (type === 'dds28' && kind === 'own' ? .020 : 0), name);
    assert.ok(Math.max(...pointsOf(wing).map(([, , z]) => Math.abs(z))) < half - .02, name);
  });
});

test('the feet of a wing go into the paint under them, on every car', () => {
  every((model, name, { wing: kind }) => {
    if (!shaped.includes(kind)) return;
    const { rest, wing } = split(model), ground = groundOf(rest), places = [...new Map(pointsOf(wing).map(point => [point.map(value => value.toFixed(4)).join(), point])).values()];
    const feet = places.map(([x, up, z]) => ({ z, x, gap: up - ground(x, z).top })).filter(({ gap }) => gap < .006);
    for (const side of [-1, 1]) {
      const own = feet.filter(({ z }) => z * side > .02), reach = own.map(({ x }) => x);
      assert.ok(own.length >= 4, `${name}: ${own.length} on a side`);
      assert.ok(Math.max(...reach) - Math.min(...reach) > .02, name);
    }
    for (const { x, z, gap } of feet) {
      assert.ok(gap < 0 && gap > -.008, `${name}: ${gap} at ${x}, ${z}`);
      assert.notEqual(ground(x - .001, z).kind, stuff.glass, `${name}: on the glass at ${x}, ${z}`);
    }
  });
});

// How far a place is from a face.
const farFrom = (p, [a, b, c]) => {
  const less = (u, v) => u.map((value, k) => value - v[k]), dot = (u, v) => u.reduce((sum, value, k) => sum + value * v[k], 0);
  const along = (from, to) => { const way = less(to, from), t = Math.max(0, Math.min(1, dot(less(p, from), way) / (dot(way, way) || 1))); return Math.hypot(...p.map((value, k) => value - from[k] - way[k] * t)); };
  const u = less(b, a), v = less(c, a), w = less(p, a), [uu, uv, vv, wu, wv] = [dot(u, u), dot(u, v), dot(v, v), dot(w, u), dot(w, v)], area = uu * vv - uv * uv;
  const s = (vv * wu - uv * wv) / area, t = (uu * wv - uv * wu) / area;
  return area > 1e-16 && Math.min(s, t, 1 - s - t) >= 0 ? Math.hypot(...w.map((value, k) => value - u[k] * s - v[k] * t)) : Math.min(along(a, b), along(b, c), along(c, a));
};

test('the wing that came with a car stands on it, on both sides', () => {
  every((model, name, { wing: kind }) => {
    if (kind !== 'own' || !model.wing) return;
    const { rest, wing } = split(model), body = rest.filter(({ corners }) => corners.some(([x]) => x < -.25));
    const near = body.map(({ corners }) => ({ corners, low: [0, 1, 2].map(k => Math.min(...corners.map(at => at[k])) - .001), high: [0, 1, 2].map(k => Math.max(...corners.map(at => at[k])) + .001) }));
    const touches = at => near.some(({ corners, low, high }) => at.every((value, k) => value >= low[k] && value <= high[k]) && farFrom(at, corners) <= .001);
    for (const side of [-1, 1]) {
      // Along every edge of the wing, for a foot that goes into the body has its corners inside.
      assert.ok(wing.some(({ corners }) => corners.some((a, k) => {
        const b = corners[(k + 1) % 3], steps = Math.ceil(Math.hypot(...a.map((value, n) => value - b[n])) / .001) || 1;
        return Array.from({ length: steps + 1 }, (_, i) => a.map((value, n) => value + (b[n] - value) * i / steps)).some(at => at[2] * side > .02 && touches(at));
      })), `${name} hangs in the air on side ${side}`);
    }
  });
});

test('from behind no wing hides a tail lamp', () => {
  every((model, name, { wing: kind }) => {
    if (!shaped.includes(kind)) return;
    const { rest, wing } = split(model), lamps = pointsOf(rest.filter(face => face.kind === stuff.taillight && face.corners.every(([x]) => x < -.4)));
    assert.ok(lamps.length > 0, name);
    const lowest = Math.min(...pointsOf(wing).map(([, up]) => up));
    // The feet stand on the lid, and the lid is over the lamps.
    const { top } = groundOf(rest)(-.45, .05);
    assert.ok(lowest > top - .035, `${name} ${lowest} ${top}`);
    for (const [x, up, z] of pointsOf(wing)) for (const { corners } of rest.filter(face => face.kind === stuff.taillight)) {
      const [low, high] = [Math.min(...corners.map(corner => corner[1])), Math.max(...corners.map(corner => corner[1]))], across = corners.map(corner => corner[2]);
      assert.ok(!(up < high - .002 && up > low && z > Math.min(...across) && z < Math.max(...across) && x < Math.max(...corners.map(corner => corner[0]))), `${name} ${x} ${up} ${z}`);
    }
  });
});

test('logos go only on level blades and their plates, whole, and what is read from behind does not bend away', () => {
  every((model, name, { kit, wing: kind }) => {
    // Without its kit a car wears the same wings.
    if (kit === 'stock' || kind === 'none') return;
    const { wing } = split(model);
    for (const design of Object.values(app.replayRacingDesigns)) {
      const logos = app.planRacingLogos(model, null, design.above).logos.filter(({ role }) => role === 'wing');
      if (!['gt3d', 'flat'].includes(kind)) { if (kind !== 'own') assert.equal(logos.length, 0, name); continue; }
      const over = logos.filter(({ on }) => on === 'over');
      assert.equal(over.length, 3, name);
      for (const { on, x, y, wide, tall } of logos) {
        const [across, up] = on === 'over' ? [0, 2] : [0, 1], [w, h] = on === 'over' ? [tall, wide] : [wide, tall];
        const slopes = [];
        for (let i = -2; i <= 2; i++) for (let k = -2; k <= 2; k++) {
          // The wing face seen first there, and how squarely it is seen.
          const at = [x + i * w * .24, y + k * h * .24], deep = on === 'over' ? 1 : 2;
          let near = -Infinity, slope = 0;
          for (const { corners: [a, b, c] } of wing) {
            const p = b.map((value, n) => value - a[n]), q = c.map((value, n) => value - a[n]), area = p[across] * q[up] - q[across] * p[up];
            if (Math.abs(area) < 1e-9) continue;
            const s = ((at[0] - a[across]) * q[up] - q[across] * (at[1] - a[up])) / area, t = (p[across] * (at[1] - a[up]) - (at[0] - a[across]) * p[up]) / area, depth = a[deep] + s * p[deep] + t * q[deep];
            if (Math.min(s, t, 1 - s - t) < -1e-6 || depth < near) continue;
            near = depth;
            slope = Math.abs(area) / Math.hypot(p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]);
          }
          slopes.push(slope);
        }
        assert.ok(Math.min(...slopes) > (on === 'over' ? .96 : .75), `${name} ${on}: ${Math.min(...slopes)}`);
      }
    }
  });
});

test('the colors of a wing are told by its faces, not by how high something is', () => {
  assert.match(app.replayCarFragmentShader, /uniform float winged;/);
  assert.doesNotMatch(app.replayCarFragmentShader, /panel\.y > plates/);
  // A photo from above has the upper side of the wing apart from the body, for a wing that was chosen as well.
  for (const wing of ['gt3d', 'hoop', 'none']) {
    const model = app.replayCarOf('supra', 'aero', wing), faces = app.readLiveryMesh(model), { wing: seen } = app.readCarCaptureSide(faces, 'top', new Set(app.findReplayWing(faces, model)));
    assert.equal(seen.some(Boolean), wing !== 'none', wing);
  }
});

test('the wings on the page are those that their files describe, and stay small', async () => {
  for (const type of types) {
    const spec = (await import(`../scripts/cars/${type}.mjs`)).default, made = shapeWings(spec);
    assert.equal(JSON.stringify(app.replayCarWingMeshes[type] ?? null), JSON.stringify(made), type);
  }
  // So much for each car that has them: 115,000 for the first ten, 126,000 with the eleventh.
  for (const [type, made] of Object.entries(app.replayCarWingMeshes)) assert.ok(JSON.stringify(made).length < 11_500, type);
});
