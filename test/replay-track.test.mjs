import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from '../test-support/page-context.mjs';
import { pageScripts, readPageScripts } from '../test-support/page-scripts.mjs';

const source = readPageScripts(...pageScripts.filter(name => !['i18n.js', 'drift-dna.js'].includes(name)));
const names = ['createReplayTrackMat', 'pictureReplayTrackMat', 'layReplayCourse', 'shrinkReplayPicture', 'replayTrackSizes', 'replayTrackOutline', 'replayTrackSheet', 'findReplayTrackIslands', 'findReplayTrackPlace', 'replayTrackWithin', 'replayTrackRoom', 'replayRoadMap', 'replayRoadBends', 'replayUnfilmed', 'replayRoadLine', 'replayRoadShape',
  'replayLaidPlaces', 'softenReplayTrack', 'paintReplayTrackTile', 'replayCabinLogoShapes'];
const pen = new Proxy({ getImageData: (x, y, width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }), createLinearGradient: () => ({ addColorStop() {} }) },
  { get: (own, name) => own[name] ?? (() => {}), set: () => true });
const scenes = [], mats = {};
// What is laid is taken as it is handed to the graphics card.
const app = runInNewContext(`${source}\ncreateReplayScene = given => { scenes.push(given); return { paint: () => true, paintFront() {}, dispose() {} }; };\n({ ${names.join(', ')} })`,
  { document: { createElement: () => ({ width: 0, height: 0, getContext: () => pen }) }, Path2D: class {}, console, performance, atob, scenes });
assert.equal(runInNewContext(`${source}\ncreateReplayTrackMat({ points: [] })`), null);

const drive = (seconds, at) => {
  const spots = Array.from({ length: seconds * 30 + 1 }, (_, i) => ({ t: i / 30, ...at(i / 30) }));
  const points = spots.map((spot, i) => {
    const a = spots[Math.max(0, i - 1)], b = spots[Math.min(spots.length - 1, i + 1)], travel = Math.atan2(b.z - a.z, b.x - a.x);
    return { ...spot, travel, heading: travel + .5, distance: spot.t, roll: 0, pitch: 0 };
  });
  return { points, duration: seconds, carScale: 1, lengthMm: 155 };
};
const courses = {
  round: drive(13, t => ({ x: Math.cos(t * 1.4) * 3, z: Math.sin(t * 1.4) * 3 })),
  // Round a long lap that is pinched in the middle, and lies aslant.
  bean: drive(16, t => { const turn = t * .9, r = 4.4 + 2.2 * Math.cos(turn * 2), x = Math.cos(turn) * r * 1.3, z = Math.sin(turn) * r; return { x: x * .8 - z * .6, z: x * .6 + z * .8 }; }),
  // No more than a spin about one place.
  tight: drive(9, t => ({ x: Math.cos(t * 2.4) * .8, z: Math.sin(t * 2.4) * .8 })),
  // Small and uneven, with room for a badge and for no island. The badge finds its place close by the line at the start.
  small: drive(6.95, t => {
    const turn = t * 2.45, x = Math.cos(turn) + .075 * Math.cos(turn * 2 + 2.5) + .042 * Math.cos(turn * 3 + .93) + .157 * Math.cos(turn * 4 + .82);
    const z = .632 * Math.sin(turn) + .423 * Math.sin(turn * 2 + .27) + .062 * Math.sin(turn * 3 + 3.6) + .121 * Math.sin(turn * 4 + 3.8);
    return { x: -.299 * x + .572 * z, z: -.572 * x - .299 * z };
  }),
  straight: drive(7, t => ({ x: t * 2, z: 0 })),
};
const laid = {}, lay = name => laid[name] ??= (assert.ok(mats[name] = app.createReplayTrackMat(courses[name]), name), scenes.at(-1));
// The corners of what lies at one height, four for each piece.
const pieces = ({ mesh }, height) => {
  const { values } = mesh.groups.get('sheer sheet'), found = [];
  for (let i = 0; i < values.length; i += 48) if (Math.abs(values[i + 1] - height) < 1e-9) found.push([0, 1, 2, 5].map(k => [values[i + k * 8], values[i + k * 8 + 2]]));
  return found;
};

test('what lies on the floor of a garage can be chosen in both languages, and the places are as they were', () => {
  const page = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8'), words = readFileSync(new URL('../src/i18n.js', import.meta.url), 'utf8');
  const options = id => [...page.match(new RegExp(`<select id="${id}">(.*?)</select>`))[1].matchAll(/value="(\w+)"( selected)?/g)].map(([, value, first]) => value + (first ? '*' : ''));
  assert.deepEqual(options('replayBackdrop'), ['loft*', 'wood', 'road', 'dirt', 'video']);
  assert.deepEqual(options('replayFloor'), ['video*', 'track']);
  for (const key of ['replayFloor', 'replayFloorVideo', 'replayFloorTrack', 'garageFloor_video', 'garageFloor_track']) assert.match(words, new RegExp(`  ${key}: \\["[^"]+", "[^"]+"\\]`));
  assert.deepEqual(Object.keys(app.replayLaidPlaces), ['road', 'dirt']);
});

test('the mat is given as the filmed floor is: a picture that can be taken smaller, its corners, and what it covers', () => {
  for (const name of Object.keys(courses)) {
    lay(name);
    const { image: { canvas, w, h, corners }, covers } = mats[name], road = app.replayRoadLine(courses[name], .125);
    assert.deepEqual([canvas.width, canvas.height], [w, h]);
    assert.ok([w, h].every(size => size <= 2048 && !(size & (size - 1))), `${w} ${h}`);
    // The whole of the road lies on it. Its corners are just off it, for the shade it throws is in the picture too.
    for (const [x, z] of road.line) assert.ok(covers(x, z), name);
    const middle = [0, 1].map(k => corners.reduce((sum, corner) => sum + corner[k], 0) / 4);
    for (const [x, z] of corners) {
      assert.ok(!covers(x, z), name);
      assert.ok(covers(...[x, z].map((value, k) => middle[k] + (value - middle[k]) * .9)), name);
    }
    // Left and front come first, and no side is folded over.
    const [a, b, c, d] = corners;
    assert.ok(Math.abs(a[0] + d[0] - b[0] - c[0]) < 1e-9 && (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0, name);
  }
  const { image } = app.createReplayTrackMat(courses.round);
  assert.equal(app.pictureReplayTrackMat({ paint: () => false }, { x: 0, z: 0, wide: 4, deep: 3, turn: 0 }), null);
  mats.round.dispose();
  assert.deepEqual([mats.round.image.canvas.width, image.canvas.width], [0, 1024]);
});

test('each place on the mat falls on the picture where the corners say, also when it is turned', () => {
  for (const turn of [0, .4, -.7]) {
    const sheet = { x: 3, z: -2, wide: 6, deep: 3, turn };
    let seen;
    const { w, h, corners: [a, b, c] } = app.pictureReplayTrackMat({ paint: (_pen, camera, focal) => { seen = (x, z) => { const [right, up, far] = camera(x, 0, z); return [w0 / 2 + right * focal / far, h0 / 2 - up * focal / far]; }; return true; } }, sheet), [w0, h0] = [w, h];
    for (const [u, v] of [[0, 0], [1, 0], [.3, .8]]) {
      const [px, py] = seen(...[0, 1].map(k => a[k] + (b[k] - a[k]) * u + (c[k] - a[k]) * v));
      assert.ok(Math.abs(px - u * w) < 1e-6 && Math.abs(py - v * h) < 1e-6, `${px} ${py}`);
    }
  }
});

test('a course is laid for any drive, with kerbs about its bends and every value a number', () => {
  for (const name of Object.keys(courses)) {
    const { mesh, map, extra } = lay(name);
    for (const { values } of mesh.groups.values()) assert.ok(values.every(Number.isFinite), name);
    assert.deepEqual([...mesh.groups.keys()], ['sheer sheet']);
    assert.equal(extra.repeats, true);
    assert.equal(map.pixels.length, map.width * map.height * 4);
    // Kerbs lie outside the bends alone, and none of them on the road.
    const kerbs = pieces({ mesh }, .003);
    assert.equal(kerbs.length > 20, name !== 'straight', `${kerbs.length} on ${name}`);
    // The small course has bends tighter than the road is wide, where the edge folds back and leaps over the road.
    for (const [x, z] of kerbs.flat()) assert.ok(map.inside(x, z) < (name === 'small' ? .1 : .08), `${name}: ${map.inside(x, z)}`);
    // Nor does a piece go over the road between its corners.
    for (const [[ax, az], [bx, bz]] of kerbs) for (const share of [.25, .5, .75]) assert.ok(map.inside(ax + (bx - ax) * share, az + (bz - az) * share) < .16, name);
  }
});

const islandsOf = name => {
  const road = app.replayRoadLine(courses[name], .125), shape = app.replayRoadShape(road), map = app.replayRoadMap(road, shape, () => {}), outline = app.replayTrackOutline(road, shape);
  return { map, outline, islands: app.findReplayTrackIslands(road, shape, app.replayRoadBends(road), (x, z) => Math.min(-map.inside(x, z), outline(x, z))) };
};

test('two or three slender islands lie beside the road, clear of it and of each other, and none where there is no room', () => {
  for (const [name, least] of [['round', 2], ['bean', 2], ['tight', 0], ['straight', 0]]) {
    const { map, outline, islands } = islandsOf(name);
    assert.ok(islands.length >= least && islands.length <= (least ? 3 : 0), `${islands.length} on ${name}`);
    islands.forEach(({ ring, near, far, long }, n) => {
      for (const [x, z] of ring) assert.ok(map.inside(x, z) < -.05 && outline(x, z) > .05, `${name} ${n}: ${map.inside(x, z)}`);
      // They are bands and no fields: never wider than those of the mats that are sold, and pointed at one end.
      const wides = near.map(([x, z], i) => Math.hypot(far[i][0] - x, far[i][1] - z));
      assert.ok(Math.max(...wides) < .85 && Math.max(...wides) < long / 2.5 && wides.at(-1) < .02, `${name} ${n}: ${Math.max(...wides)} by ${long}`);
      for (const other of islands.slice(n + 1)) for (const [x, z] of ring) assert.ok(other.ring.every(([a, b]) => Math.hypot(a - x, b - z) > 1), name);
    });
  }
});

// How far a place is from a piece, nothing within it, and whether two pieces lie over each other.
const within = ([x, z], piece) => {
  const sides = piece.map(([ax, az], i) => { const [bx, bz] = piece[(i + 1) % 4]; return (bx - ax) * (z - az) - (bz - az) * (x - ax); });
  return sides.every(side => side > -1e-9) || sides.every(side => side < 1e-9);
};
const away = ([x, z], piece) => within([x, z], piece) ? 0 : Math.min(...piece.map(([ax, az], i) => {
  const [bx, bz] = piece[(i + 1) % 4], dx = bx - ax, dz = bz - az, share = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(ax + dx * share - x, az + dz * share - z);
}));
const overlap = (one, other) => [one, other].every(piece => piece.every(([ax, az], i) => {
  const [bx, bz] = piece[(i + 1) % piece.length], nx = az - bz, nz = bx - ax;
  if (Math.hypot(nx, nz) < 1e-9) return true;
  const [near, far] = [one, other].map(corners => corners.map(([x, z]) => x * nx + z * nz));
  return Math.max(...near) > Math.min(...far) && Math.max(...far) > Math.min(...near);
}));

// What a logo reaches out to all round, as its drawing tells, in shares of the picture it is printed from. No line can lie
// in a hollow of it: that is held to be the logo as well.
const rimOf = (name, w, h) => {
  const { wide, tall, shapes } = app.replayCabinLogoShapes[name], spots = [];
  for (const [, way] of shapes) {
    let at = [0, 0], first = at;
    for (const [, letter, given] of way.matchAll(/([a-z])([^a-z]*)/gi)) {
      const kind = letter.toLowerCase(), own = kind === letter, values = (given.match(/-?\d*\.?\d+/g) ?? []).map(Number), size = { m: 2, l: 2, h: 1, v: 1, c: 6, z: 0 }[kind];
      assert.notEqual(size, undefined, `${name} is drawn with ${letter}`);
      if (kind === 'z') at = first;
      for (let i = 0; i < values.length; i += size) {
        const [x, y] = own ? at : [0, 0], part = values.slice(i, i + size);
        const [p, q, to] = kind === 'h' ? [0, 0, [x + part[0], at[1]]] : kind === 'v' ? [0, 0, [at[0], y + part[0]]] : [0, 2, 4].map(k => [x + part[k], y + part[k + 1]]);
        const end = kind === 'm' || kind === 'l' ? [x + part[0], y + part[1]] : to;
        if (kind === 'c') for (let n = 1; n < 8; n++) spots.push([0, 1].map(k => { const t = n / 8, u = 1 - t; return u * u * u * at[k] + 3 * u * u * t * p[k] + 3 * u * t * t * q[k] + t * t * t * end[k]; }));
        spots.push(at = end);
        if (kind === 'm' && !i) first = at;
      }
    }
  }
  // As it is laid into its part of the sheet, of which the outermost row all round is left out.
  const scale = Math.min((w - 8) / wide, (h - 8) / tall), turns = Array.from({ length: 180 }, (_, i) => [Math.cos(i * Math.PI / 90), Math.sin(i * Math.PI / 90)]);
  const shares = spots.map(([x, y]) => [.5 + (x - wide / 2) * scale / (w - 2), .5 + (y - tall / 2) * scale / (h - 2)]);
  return [...new Set(turns.map(([x, y]) => shares.reduce((far, spot) => spot[0] * x + spot[1] * y > far[0] * x + far[1] * y ? spot : far)))];
};
const rims = { labo: rimOf('labo', 432, 368), ballWhite: rimOf('ballWhite', 368, 368) };

test('the shape that a round mark is held clear of lines by holds all of its drawing', () => {
  for (const [name, long, high] of [['labo', 1.17, 1], ['ballWhite', 1.08, 1.08]]) for (const size of [1, .88, .76, .66]) for (const turn of [0, -Math.PI / 2]) {
    // A thin line is laid along the outline at each of its corners, a hair within it: every one of them is seen.
    const rim = rims[name].map(([u, v]) => [(u - .5) * long * size, (v - .5) * high * size]).map(([x, z]) => [x * Math.cos(turn) - z * Math.sin(turn), x * Math.sin(turn) + z * Math.cos(turn)]);
    for (const [x, z] of rim) {
      const far = Math.hypot(x, z), [dx, dz] = [x / far, z / far], line = [[-1e-4, 0], [-1e-4, 1e-4], [0, 1e-4], [0, 0]].map(([out, along]) => [x + dx * out - dz * along, z + dz * out + dx * along]);
      assert.equal(app.findReplayTrackPlace({ long, high, round: true, sizes: [size] }, [[0, 0, turn]], () => 1, [line]), null, `${name} at ${size}: ${x} ${z}`);
    }
  }
});

test('a line is seen by whichever of its corners is far from the first', () => {
  // The third corner is close by the first, and the second and the fourth lie far out, over the place.
  for (const line of [[[3, 0], [-.2, .1], [3.1, .1], [3.1, 0]], [[3, 0], [3.1, 0], [3.1, .1], [-.2, .1]]]) {
    assert.equal(app.findReplayTrackPlace({ long: 1, high: 1 }, [[0, 0, 0]], () => 1, [line]), null);
  }
});

test('the marks lie whole, on an island or on the bare asphalt, and none over another or over a line', () => {
  for (const [name, least] of [['round', 4], ['bean', 4], ['small', 1], ['tight', 0], ['straight', 0]]) {
    const scene = lay(name), { outline, islands } = islandsOf(name), marks = [...pieces(scene, .004), ...pieces(scene, .0035)];
    assert.ok(marks.length >= least, `${marks.length} on ${name}`);
    const inside = ([a, b, c, d], u, v) => [0, 1].map(k => a[k] + (b[k] - a[k]) * u + (d[k] - a[k]) * v), steps = Array.from({ length: 11 }, (_, i) => i / 10);
    const lines = [...pieces(scene, .002), ...pieces(scene, .003)], rings = islands.map(({ ring }) => ring);
    // A badge or a ball is round: the corners of its picture are empty. It is taken by the outline it is drawn with.
    const shapes = marks.map(mark => {
      const [a, b, , d] = mark, wide = Math.hypot(a[0] - b[0], a[1] - b[1]), high = Math.hypot(a[0] - d[0], a[1] - d[1]), round = wide / high < 1.4;
      return { mark, middle: inside(mark, .5, .5), reach: round ? high / 2 : 0, rim: round ? rims[wide / high < 1.1 ? 'ballWhite' : 'labo'].map(([u, v]) => inside(mark, u, v)) : mark };
    });
    const meet = (one, piece) => overlap(one.rim, piece);
    shapes.forEach((shape, i) => {
      const { mark, middle, reach } = shape, seen = steps.flatMap(u => steps.map(v => inside(mark, u, v))).filter(([x, z]) => !reach || Math.hypot(x - middle[0], z - middle[1]) < reach);
      const on = rings.find(ring => app.replayTrackWithin(ring, ...middle) > 0);
      for (const [x, z] of seen) {
        assert.ok(outline(x, z) > 0, `${name} ${i}`);
        if (on) assert.ok(app.replayTrackWithin(on, x, z) > app.replayTrackSizes.line, `${name} ${i}: ${app.replayTrackWithin(on, x, z)}`);
        else for (const ring of rings) assert.ok(app.replayTrackWithin(ring, x, z) < 0, `${name} ${i}`);
      }
      // Each line is taken as the whole of what is painted, between its corners too.
      for (const line of lines) assert.ok(!meet(shape, line), `${name} ${i} lies over a line, ${away(middle, line)} from its middle`);
      for (const other of shapes.slice(i + 1)) assert.ok(!overlap(shape.rim, other.rim), `${name} ${i} lies over another`);
    });
  }
});

test('a garage lays the picture of the mat by its own corners, clear about it, and leaves the graphics card as it was', () => {
  const lay = image => {
    const told = [], gl = new Proxy({ createBuffer: () => 'buffer', createTexture: () => 'texture' }, { get: (own, name) => own[name] ?? (/^[A-Z0-9_]+$/.test(name) ? name : (...given) => told.push([name, ...given])) });
    let corners;
    const part = app.layReplayCourse(gl, image, { pack: (data, lit) => { corners = data; assert.equal(lit, false); return 'packed'; }, upload: (...given) => told.push(['upload', ...given]),
      plainly: () => told.push(['plainly']), smoothly: () => app.shrinkReplayPicture(gl, { TEXTURE_MAX_ANISOTROPY_EXT: 'finest' }) });
    assert.deepEqual({ ...part }, { buffer: 'buffer', texture: 'texture', count: 6, batches: null });
    return { told, corners: Array.from({ length: corners.length / 12 }, (_, i) => corners.slice(i * 12, i * 12 + 12)) };
  };
  // Left and right in front, left and right in back, turned as a mat may be.
  const places = [[0, 0], [4, 3], [-1.5, 2], [2.5, 5]], shown = [[0, 0], [1, 0], [0, 1], [1, 1]], canvas = { width: 4, height: 2 };
  const mat = lay({ canvas, w: 4, h: 2, corners: places });
  assert.deepEqual(mat.corners.map(corner => [corner[0], corner[2], corner[6], corner[7]].join()), [0, 1, 2, 2, 1, 3].map(i => [...places[i], ...shown[i]].join()));
  assert.ok(mat.corners.every(corner => corner[1] === 0 && corner[4] === 1));
  const bound = ['bindTexture', 'TEXTURE_2D', 'texture'], buffered = [['bindBuffer', 'ARRAY_BUFFER', 'buffer'], ['bufferData', 'ARRAY_BUFFER', 'packed', 'STATIC_DRAW']];
  assert.deepEqual(mat.told, [...buffered, bound, ['pixelStorei', 'UNPACK_PREMULTIPLY_ALPHA_WEBGL', false], ['upload', canvas], ['pixelStorei', 'UNPACK_PREMULTIPLY_ALPHA_WEBGL', true],
    ['generateMipmap', 'TEXTURE_2D'], ['texParameteri', 'TEXTURE_2D', 'TEXTURE_MIN_FILTER', 'LINEAR_MIPMAP_LINEAR'], ['texParameterf', 'TEXTURE_2D', 'finest', 8]]);
  // The film is handed over as it always was: its sizes are not such that it could be taken smaller.
  const pixels = new Uint8Array(24), film = lay({ pixels, w: 3, h: 2, corners: [[0, 0], [3, 0], [0, 2], [3, 2]] });
  assert.equal(film.told.length, 5);
  assert.deepEqual([film.told[2], { ...film.told[3][1] }, film.told[3][2], film.told[4]], [bound, { pixels, width: 3, height: 2 }, true, ['plainly']]);
});

test('a mark that has no room is left out, and a smaller place takes a smaller one', () => {
  const spots = Array.from({ length: 41 }, (_, i) => [i / 10 - 2, 0, 0]), disc = r => (x, z) => r - Math.hypot(x, z), badge = { long: 1.1, high: 1, round: true };
  assert.equal(app.findReplayTrackPlace(badge, spots, disc(.3)), null);
  const small = app.findReplayTrackPlace(badge, spots, disc(.5)), large = app.findReplayTrackPlace(badge, spots, disc(1.1));
  assert.ok(small.long < large.long && large.long === 1.1 && Math.abs(large.x) < 1e-9);
});

test('a line is seen however thin it is, and what would lie over it goes elsewhere', () => {
  const spots = [[0, 0, 0], [2, 0, 0]], line = [[-1, .01], [1, .01], [1, .04], [-1, .04]], open = x => 1 - Math.abs(x) * .1;
  for (const what of [{ long: 1, high: 1, round: true }, { long: 1.5, high: .4 }]) {
    assert.equal(app.findReplayTrackPlace(what, spots, open).x, 0);
    assert.equal(app.findReplayTrackPlace(what, spots, open, [line]).x, 2);
    assert.equal(app.findReplayTrackPlace(what, spots.slice(0, 1), open, [line]), null);
  }
});

test('what is laid takes its room, and leaves the rest', () => {
  const room = app.replayTrackRoom(-3, -3, 6, 6);
  assert.equal(room.at(0, 0), 1);
  room.take(1, 0, .5);
  assert.ok(Math.abs(room.at(0, 0) - .5) < .06 && room.at(1, 0) < 0 && room.at(-2, 0) === 1);
});

test('a lap that is one bend has kerbs along two parts of it, each without a gap', () => {
  for (const name of ['round', 'tight']) {
    const turns = pieces(lay(name), .003).map(([a, , c]) => Math.atan2(a[1] + c[1], a[0] + c[0])).sort((a, b) => a - b);
    const gaps = turns.map((turn, i) => (turns[(i + 1) % turns.length] - turn + Math.PI * 2) % (Math.PI * 2)).filter(gap => gap > .3);
    assert.equal(gaps.length, 2, `${name}: ${gaps}`);
  }
});

test('the outline is drawn tight about the road, and the mat holds all of it', () => {
  const road = app.replayRoadLine(courses.round, .125), shape = app.replayRoadShape(road), outline = app.replayTrackOutline(road, shape);
  // The middle of the circle is within, however far from the road. Outside, the outline is the edge of the road.
  assert.ok(outline(0, 0) > 1);
  const rim = 3 + Math.max(...shape.halves.map(side => Math.min(...side)));
  for (let turn = 0; turn < 6; turn++) assert.ok(Math.abs(outline(Math.cos(turn) * (rim + .3), Math.sin(turn) * (rim + .3)) + .3) < .12);
  assert.ok(outline(30, 30) < -1);
  // It goes straight over where the lap is pinched: what lies there is asphalt too.
  const bean = app.replayRoadLine(courses.bean, .125), about = app.replayTrackOutline(bean, app.replayRoadShape(bean)), { map } = islandsOf('bean');
  const waist = bean.line.filter((_, i) => i % 4 === 0).flatMap(([x, z]) => [1.4, 1.45, 1.5, 1.55].map(by => [x * by, z * by])).filter(([x, z]) => map.inside(x, z) < -.1 && about(x, z) > .1);
  assert.ok(waist.length > 2, String(waist.length));
  const places = [[0, 0], [10, 10], [11, 9], [1, -1]], mat = app.replayTrackSheet(places, .5);
  assert.ok(Math.abs(mat.turn) > .6 && mat.wide * mat.deep < 14);
  for (const [x, z] of places) {
    const dx = x - mat.x, dz = z - mat.z, u = dx * Math.cos(mat.turn) + dz * Math.sin(mat.turn), v = dz * Math.cos(mat.turn) - dx * Math.sin(mat.turn);
    assert.ok(Math.abs(u) <= mat.wide - .5 + 1e-9 && Math.abs(v) <= mat.deep - .5 + 1e-9);
  }
  // One that would gain little by it is not turned.
  assert.equal(app.replayTrackSheet([[0, 0], [10, 1], [10, 5], [0, 4]]).turn, 0);
});

test('a print is told by how it looks: the film brings its light back to the same value', () => {
  const film = light => light * (2.51 * light + .03) / (light * (2.43 * light + .59) + .14);
  for (const seen of [.05, .2, .5, .8, .95]) assert.ok(Math.abs(film(app.replayUnfilmed(seen)) - seen) < 1e-6);
});

test('softening a map keeps what is even as it is, and touches one channel alone', () => {
  const [width, height] = [24, 16], pixels = new Uint8Array(width * height * 4).fill(90);
  pixels[(8 * width + 12) * 4 + 1] = 250;
  app.softenReplayTrack(pixels, width, height, 1, 2);
  const at = (x, y, channel) => pixels[(y * width + x) * 4 + channel];
  assert.ok(at(12, 8, 1) > 90 && at(12, 8, 1) < 130);
  assert.equal(at(12, 2, 1), 90);
  assert.ok(pixels.every((value, i) => i % 4 === 1 || value === 90));
});

test('the ground of the mat repeats without a seam', () => {
  const { width, pixels } = app.paintReplayTrackTile(), step = (a, b) => { let sum = 0; for (let i = 0; i < width; i++) sum += Math.abs(pixels[a(i)] - pixels[b(i)]); return sum / width; };
  for (const channel of [0, 1, 3]) {
    const across = x => i => (i * width + x) * 4 + channel, down = y => i => (y * width + i) * 4 + channel;
    const usual = [100, 200, 300].map(n => Math.max(step(across(n), across(n + 1)), step(down(n), down(n + 1)))), most = Math.max(...usual) * 1.6 + 2;
    assert.ok(step(across(width - 1), across(0)) < most && step(down(width - 1), down(0)) < most, String(channel));
  }
});
