import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from '../test-support/page-context.mjs';

const files = ['replay-car-model', 'replay-car-types', 'replay-livery', 'replay-car-finish'];
const source = (await Promise.all(files.map(name => readFile(new URL(`../src/${name}.js`, import.meta.url), 'utf8')))).join('\n');
const page = runInNewContext(source + '\n({ roundReplayBody, replayCarTypes, paintReplayCarDetails, agreeLiveryLayers, alignLiveryWindows, finishLivery, readLiveryMesh, wrapLiveryCells, isLiveryShadow })', { atob });
const bytes = text => Uint8Array.from(atob(text), letter => letter.charCodeAt(0));

test('rounding a body opens no gaps in it and drowns nothing that lies on it', () => {
  for (const [name, { body, shaped }] of Object.entries(page.replayCarTypes)) {
    const vertices = bytes(body.vertices), order = new Uint16Array(bytes(body.indices).buffer);
    const round = page.roundReplayBody(vertices, order, shaped);
    assert.ok(round.vertices.length / 10 < 65536, name);
    const read = data => { const view = new DataView(data.buffer, data.byteOffset); return i => [0, 2, 4].map(k => view.getInt16(i * 10 + k, true)); };
    const was = read(vertices), is = read(round.vertices), middles = new Map(), whole = new Set();
    let next = 0;
    for (let i = 0; i < order.length; i += 3) {
      const split = [0, 2].includes(vertices[order[i] * 10 + 9]);
      for (let k = 0; k < 3; k++) {
        const a = was(order[i + k]), b = was(order[i + (k + 1) % 3]), key = [String(a), String(b)].sort().join('|');
        // What is flat keeps its one face.
        if (!split) { assert.deepEqual(is(round.order[next + k]), a, name); whole.add(key); continue; }
        // Faces are split into corner a, middle ab, middle ca and so on, so the middle after corner k has a fixed place.
        const middle = is(round.order[next + [1, 5, 6][k]]), moved = Math.hypot(...middle.map((value, c) => value - (a[c] + b[c]) / 2));
        assert.ok(moved < 50, `${name} moved ${moved}`);
        if (middles.has(key)) assert.ok(middles.get(key).at.every((value, c) => Math.abs(value - middle[c]) === 0), `${name} parts at ${key}`);
        else middles.set(key, { at: middle, moved });
      }
      next += split ? 12 : 3;
    }
    assert.equal(round.order.length, next, name);
    // An edge shared with a face that stays whole stays straight, or a gap would open between the two.
    for (const key of whole) assert.ok((middles.get(key)?.moved ?? 0) < 1, `${name} opens at ${key}`);
  }
});

test('the shaped cars take fewer faces than the ones they replaced, with their wheels in their arches', () => {
  for (const name of Object.keys(page.replayCarTypes)) {
    const model = page.replayCarTypes[name], vertices = bytes(model.body.vertices);
    const faces = page.roundReplayBody(vertices, new Uint16Array(bytes(model.body.indices).buffer), model.shaped).order.length / 3 + 4 * bytes(model.wheel.indices).length / 6;
    // The cars before them took some 13,000.
    assert.ok(faces < 10000, `${name}: ${faces}`);
    const wheel = new DataView(bytes(model.wheel.vertices).buffer), view = new DataView(vertices.buffer);
    let out = 0;
    for (let i = 0; i < wheel.byteLength; i += 10) out = Math.max(out, wheel.getInt16(i + 4, true) / model.positionScale);
    for (const axle of [model.axles.front, model.axles.rear]) {
      let arch = 0;
      for (let i = 0; i < vertices.length; i += 10) {
        const [x, y, z] = [0, 2, 4].map(k => view.getInt16(i + k, true) / model.positionScale);
        // Nothing painted reaches into the wheel, and the arch covers its tread.
        if (vertices[i + 9] === 0 && Math.abs(z) > model.track - .02) assert.ok(Math.hypot(x - axle, y - model.wheelRadius) > model.wheelRadius, `${name} at ${[x, y, z]}`);
        if (Math.abs(x - axle) < .02 && y > model.wheelRadius) arch = Math.max(arch, Math.abs(z));
      }
      assert.ok(arch > model.track + out - .004 && arch < model.track + out + .02, `${name}: ${arch} over ${model.track + out}`);
    }
  }
});

test('the shaped cars have no hole to look into from above, where the faces under the cabin are left out', () => {
  for (const name of Object.keys(page.replayCarTypes)) {
    const faces = page.readLiveryMesh(page.replayCarTypes[name]).map(({ corners }) => corners).filter(corners => corners.some(([, , z]) => z > 0));
    // The last of the nose, over its splitter, falls away. It is not at the same place on every car.
    const tip = Math.max(...faces.flat().filter(([, y]) => y > .10).map(([x]) => x)) - .04;
    // So fine that a crack beside a window is met too.
    for (let x = -.46; x <= Math.min(.46, tip); x += .008) for (let z = .004; z < .15; z += .003) {
      let top = 0;
      for (const [a, b, c] of faces) {
        const area = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
        if (Math.abs(area) < 1e-9) continue;
        const u = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / area, v = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / area;
        if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) top = Math.max(top, a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]));
      }
      // The dark box inside ends at .124. The nose is the lowest part of the skin, and that of a car with its engine behind is lower still.
      // The box is not there ahead of .36, so a hole would show far lower than the skin at the tip.
      // A car that tells where its `hood` ends has a bumper that steps out below the headlamps, and that step, at its very front, is lower.
      // The bonnet of the DDS28 is rounder at its corners, where the step begins farther back.
      const step = name.startsWith('dds28') ? .41 : .44;
      assert.ok(top > (x > .37 ? page.replayCarTypes[name].hood && x > step ? .102 : .120 : x > .30 ? .125 : .155), `${name} is open at ${x.toFixed(2)}, ${z.toFixed(3)}: ${top.toFixed(3)}`);
    }
  }
});

test('every face of a car looks the way its light says', () => {
  for (const [name, { body }] of Object.entries(page.replayCarTypes)) {
    const vertices = bytes(body.vertices), view = new DataView(vertices.buffer), order = new Uint16Array(bytes(body.indices).buffer);
    for (let i = 0; i < order.length; i += 3) {
      const at = [...order.slice(i, i + 3)].map(index => index * 10), [a, b, c] = at.map(from => [0, 2, 4].map(k => view.getInt16(from + k, true)));
      const u = b.map((value, k) => value - a[k]), w = c.map((value, k) => value - a[k]), out = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      for (const from of at) {
        const along = [6, 7, 8].reduce((sum, k, axis) => sum + view.getInt8(from + k) / 127 * out[axis], 0) / Math.hypot(...out);
        assert.ok(along > 0, `${name}: face ${i / 3} at ${a.map(value => (value / 40000).toFixed(3))} is turned over: ${along.toFixed(2)}`);
      }
    }
  }
});

test('fenders bolted over the ends of the bumpers hide the gaps there, and no other car loses them', () => {
  const lines = [], pen = new Proxy({ moveTo: (...at) => lines.push(at), createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }) },
    { get: (own, name) => own[name] ?? (() => {}), set: () => true });
  const { paint, sheet, reach, reachOf } = runInNewContext(source + '\n({ paint: paintReplayCarDetails, sheet: replayDetailSheet, reach: liveryReach, reachOf: liveryReachOf })', { atob, document: { createElement: () => ({ getContext: () => pen }) } });
  // How often a line sets out from where a bumper meets the wing.
  const gaps = model => {
    lines.length = 0;
    assert.ok(paint(model));
    return [model.axles.front + model.wheelRadius * 1.16, model.axles.rear - model.wheelRadius * 1.16].map(along => {
      const x = (along + reach.along / 2) * sheet.scale, y = sheet.side + (reachOf(model).up - .108) * sheet.scale;
      return lines.filter(at => Math.hypot(at[0] - x, at[1] - y) < .01).length;
    });
  };
  const bolted = ['supra', 'silvia', 'yaris', '180sx', 'sileighty', 'fd3s', 'dds28'];
  assert.deepEqual(Object.keys(page.replayCarTypes).filter(name => page.replayCarTypes[name].bolted), bolted);
  for (const [name, model] of Object.entries(page.replayCarTypes)) for (const count of gaps(model)) assert.equal(count > 0, !bolted.includes(name), name);
  assert.ok(gaps({ ...page.replayCarTypes.yaris, bolted: false }).every(count => count > 0));
});

test('the bonnet of a car that folds its lamps away ends between their lids, and both are drawn on no other car', () => {
  const points = [], add = (...at) => points.push(at), pen = new Proxy({ moveTo: add, lineTo: add, arcTo: add, createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }) },
    { get: (own, name) => own[name] ?? (() => {}), set: () => true });
  const { paint, sheet, reach } = runInNewContext(source + '\n({ paint: paintReplayCarDetails, sheet: replayDetailSheet, reach: liveryReach })', { atob, document: { createElement: () => ({ getContext: () => pen }) } });
  // How many of these corners, seen from above, the lines drawn on a car turn at.
  const drawn = (model, corners) => {
    points.length = 0;
    assert.ok(paint(model));
    return corners.filter(([along, across]) => points.some(at => Math.hypot(at[0] - (along + reach.along / 2) * sheet.scale, at[1] - across * sheet.scale) < .01)).length;
  };
  const usual = [[.40, .1368], [.452, .0836]], cars = Object.entries(page.replayCarTypes), folding = cars.filter(([, { pods }]) => pods);
  assert.equal(folding.length, 6);
  for (const [name, model] of cars) {
    if (model.pods) {
      const { bonnet, lids: [lid] } = model;
      assert.ok(bonnet.length >= 5 && lid.length >= 4);
      assert.deepEqual([drawn(model, bonnet), drawn(model, lid), drawn(model, usual)], [bonnet.length, lid.length, 0], name);
      continue;
    }
    // The others keep the line they had.
    const before = model.hood ?? usual;
    assert.equal(drawn(model, before), before.length, name);
    // It may begin or end at the same place as one of those, as on a car of the same body, but never goes their way.
    for (const [other, { bonnet, lids: [lid] }] of folding) assert.ok(drawn(model, bonnet) < 3 && drawn(model, lid) === 0, `${name}: as on the ${other}`);
  }
});

test('without a canvas the panels stay plain', () => {
  assert.equal(page.paintReplayCarDetails(page.replayCarTypes.sedan), null);
});

// A teal car with a white bar over its hood, filmed from `count` sides.
const width = 256, height = 128;
function filmed(count, change = () => {}) {
  return Array.from({ length: count }, (_, k) => {
    const colors = new Float32Array(width * height * 3), weights = new Float32Array(width * height);
    for (let y = 16; y < 112; y++) for (let x = 12; x < 244; x++) {
      weights[y * width + x] = .5;
      colors.set(x >= 190 && x < 204 ? [200, 205, 210] : [30, 110, 130], (y * width + x) * 3);
    }
    const layer = { colors, weights, heading: k * Math.PI * 2 / count, score: 1 };
    change(layer, k);
    return layer;
  });
}
const colorAt = ({ colors }, x, y) => [...colors.slice((y * width + x) * 3, (y * width + x) * 3 + 3)];
const near = (color, wanted, slack = 12) => color.every((value, c) => Math.abs(value - wanted[c]) <= slack);

test('a glare that wanders over the car is gone, and the paint stays', () => {
  const layers = filmed(8, ({ colors }, k) => {
    for (let y = 30; y < 98; y++) for (let x = 20 + k * 26; x < 50 + k * 26 && x < 244; x++) colors.set([250, 250, 250], (y * width + x) * 3);
  });
  const read = page.agreeLiveryLayers(layers);
  for (const x of [40, 90, 140, 180, 225]) for (const y of [40, 64, 88]) assert.ok(near(colorAt(read, x, y), [30, 110, 130]), `${x},${y}: ${colorAt(read, x, y)}`);
  assert.ok(near(colorAt(read, 197, 64), [200, 205, 210]), `${colorAt(read, 197, 64)}`);
});

test('pictures that are off by some cells are brought together, and blurred ones do not blur the lines', () => {
  const layers = filmed(8, (layer, k) => {
    // Lettering: a line three cells wide, which the blurred pictures lose.
    for (let y = 16; y < 112; y++) for (let x = 100; x < 103; x++) layer.colors.set([200, 205, 210], (y * width + x) * 3);
    const from = layer.colors.slice(), seen = layer.weights.slice(), off = [0, 7, -6, 4, -8, 5, 0, -5][k], reach = k % 4 ? 5 : 0;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      layer.weights[y * width + x] = seen[y * width + Math.max(0, Math.min(width - 1, x - off))];
      for (let c = 0; c < 3; c++) {
        let sum = 0, count = 0;
        for (let i = -reach; i <= reach; i++) {
          const at = y * width + Math.max(0, Math.min(width - 1, x - off + i));
          if (seen[at]) { sum += from[at * 3 + c]; count++; }
        }
        layer.colors[(y * width + x) * 3 + c] = count ? sum / count : 0;
      }
    }
  });
  const read = page.agreeLiveryLayers(layers), row = Array.from({ length: 60 }, (_, k) => colorAt(read, 168 + k, 64)[0]);
  const line = Array.from({ length: 24 }, (_, k) => colorAt(read, 90 + k, 64)[0]);
  assert.ok(Math.max(...line) > 170, `${line.map(Math.round)}`);
  // From paint to bar in a few cells, not over the ten that most of the pictures take.
  const from = row.findIndex(value => value > 55), to = row.findIndex(value => value > 170);
  assert.ok(from >= 0 && to >= 0 && to - from <= 3, `${row.map(Math.round)}`);
});

test('a car remembers how it was filmed, so that its paint can be taken back to it', () => {
  const mesh = page.readLiveryMesh(page.replayCarTypes.sedan);
  for (const main of [[30, 110, 130], [30, 45, 100], [150, 148, 146]]) {
    const colors = new Float32Array(width * height * 3), known = new Uint8Array(width * height).fill(1);
    for (let i = 0; i < known.length; i++) colors.set(main, i * 3);
    const { pixels, width: wide, height: tall, filmed } = page.finishLivery(colors, known, mesh);
    const at = (Math.round(tall * .4) * wide + Math.round(wide * .75)) * 4, paint = [...pixels.slice(at, at + 3)];
    assert.ok(paint[1] > main[1] * 1.2, `${paint}`);
    const light = .3 * paint[0] + .59 * paint[1] + .11 * paint[2];
    const back = paint.map(value => (light + (value - light) * filmed.vivid) * filmed.light);
    assert.ok(near(back, main, 9), `${main}: ${paint} back to ${back}`);
    // White beside the paint stays white: nothing is tinted.
    assert.deepEqual(Object.keys(filmed).sort(), ['light', 'vivid']);
  }
});

test('white paint on the roof is not taken for a window', () => {
  const mesh = page.readLiveryMesh(page.replayCarTypes.sedan), colors = new Float32Array(width * height * 3);
  const main = [30, 45, 100];
  // A hatchback: a white plate across the end of the roof, where the model has its window, and glass only in front.
  for (let i = 0; i < width * height; i++) { const x = i % width; colors.set(x >= 34 && x < 66 ? [150, 160, 175] : x >= 140 && x < 178 ? [15, 18, 30] : main, i * 3); }
  const matches = page.alignLiveryWindows(colors, mesh, main);
  assert.equal(matches.length, 3);
  assert.equal(matches[0][1], -.45);
  assert.ok(Math.abs(matches[1][1] - ((140 / width - .5) * 1.04)) < .03, `${matches}`);
});

test('a shadow is told from paint, and the dark windows between the painted panels stay part of the car', () => {
  const floor = [120, 110, 100, 255];
  assert.equal(page.isLiveryShadow([60, 55, 50, 255], 0, floor, 0), true);
  assert.equal(page.isLiveryShadow([20, 50, 90, 255], 0, floor, 0), false);
  assert.equal(page.isLiveryShadow([200, 190, 180, 255], 0, floor, 0), false);
  const size = 64, cells = new Uint8Array(size * size);
  for (let y = 20; y < 40; y++) for (let x = 10; x < 54; x++) if (x < 22 || x > 40) cells[y * size + x] = 1;
  const whole = page.wrapLiveryCells(cells, size);
  assert.equal(whole[30 * size + 31], 1);
  assert.equal(whole[30 * size + 5], 0);
  assert.equal(whole[45 * size + 31], 0);
});

test('the cars on the page are those that their files describe, down to the wheels', async () => {
  const { shapeCoupe, stockCoupe } = await import('../scripts/car-coupes.mjs');
  for (const [name, model] of Object.entries(page.replayCarTypes).filter(([name]) => !name.endsWith('Stock'))) {
    const { default: spec } = await import(`../scripts/cars/${name}.mjs`);
    assert.ok(JSON.stringify(model) === JSON.stringify(shapeCoupe(spec)), `${name}: run node scripts/build-car-types.mjs`);
    const { wheel, ...stock } = shapeCoupe(stockCoupe(spec)), { wheel: shown, ...own } = page.replayCarTypes[`${name}Stock`];
    assert.ok(JSON.stringify(shown) === JSON.stringify(wheel) && JSON.stringify(own) === JSON.stringify(stock), `${name} without its kit: run node scripts/build-car-types.mjs`);
  }
});

test('the filmed colors reach whatever a car is black by its own paint, and its openings stay dark', async () => {
  const { materials } = await import('../scripts/car-mesh.mjs');
  const shader = await readFile(new URL('../src/replay-car.js', import.meta.url), 'utf8');
  // The cars are built with the same materials as they are drawn with.
  assert.deepEqual({ ...runInNewContext(`(${shader.match(/const replayCarStuff = (\{[^}]*\})/)[1]})`) }, { ...materials });
  assert.match(shader, /black = is\(STUFF_DARK\) \|\| is\(STUFF_GEAR\), pictured = liveried > \.5 && \([^;]*black\)/);
  const { trim, dark, gear } = materials;
  for (const [name, model] of Object.entries(page.replayCarTypes)) {
    const faces = page.readLiveryMesh(model), seen = (x, z) => {
      let top = { y: -1 };
      for (const { corners: [a, b, c], kind } of faces) {
        const area = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
        if (Math.abs(area) < 1e-9) continue;
        const u = ((b[0] - x) * (c[2] - z) - (c[0] - x) * (b[2] - z)) / area, v = ((c[0] - x) * (a[2] - z) - (a[0] - x) * (c[2] - z)) / area, y = u * a[1] + v * b[1] + (1 - u - v) * c[1];
        if (Math.min(u, v, 1 - u - v) >= 0 && y > top.y) top = { y, kind };
      }
      return top.kind;
    };
    // The roof, and the wing where there is one.
    for (let x = -.10; x < .03; x += .02) for (const z of [.01, .05, .09]) assert.notEqual(seen(x, z), trim, `${name} at ${[x, z]}`);
    assert.ok(faces.some(({ kind }) => kind === gear), name);
    assert.ok(faces.some(({ kind }) => kind === trim), name);
  }
  const roof = page.readLiveryMesh(page.replayCarTypes.corvette).filter(({ corners, kind }) => kind === dark && corners.every(([x, y]) => y > .24 && x < .06));
  assert.ok(roof.length > 10);
});
