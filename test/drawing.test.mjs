import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from '../test-support/page-context.mjs';
import { pageScripts, readPageScripts } from '../test-support/page-scripts.mjs';
import { createStrictGl } from '../test-support/strict-gl.mjs';

// The garages are left out: the light in them is worked out for too long to be done in a test.
const surfaces = [];
const pen = canvas => new Proxy({ canvas, createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), createPattern: () => ({}),
  measureText: () => ({ width: 10 }), getImageData: (x, y, width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
  createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }) }, { get: (own, name) => own[name] ?? (() => {}), set: () => true });
const createElement = () => {
  const canvas = { width: 300, height: 150, style: {}, addEventListener() {}, removeEventListener() {} };
  let drawing;
  canvas.getContext = kind => drawing ??= kind === '2d' ? pen(canvas) : (surfaces.push(watched(createStrictGl())), surfaces.at(-1).gl);
  return canvas;
};
// What is written in each of its shaders is kept as well, the one of the corners and the one of the points together.
const watched = surface => {
  const { gl } = surface, { linkProgram } = gl, written = [];
  gl.linkProgram = program => { written.push(program.source); linkProgram(program); };
  return Object.assign(surface, { written });
};
const app = runInNewContext(readPageScripts(...pageScripts.filter(name => !['i18n.js', 'drift-dna.js'].includes(name))) +
  `\n  createReplayRoomLight = () => () => [.5, .6, .7]; replayRoomBlocked = () => false;\n  const exported = ({ createReplayGarage, replayCarOf, createReplayCar, createReplayRoad, createReplayDirt, createReplayTrackMat, createReplaySmoke, drawDriveReplay, replayCarModel, replayCarTypes, replayRacingDesigns, replayCourseDriverAt, replayShiftAt, replayShiftCamera, planReplayShots, replayBroadcastAt, replayRoomAround,
    watchMeshes: (mesh, sheet, scene) => { meshSeen = mesh; sheetSeen = sheet; sceneSeen = scene; } });
  // What a place is made of is told to whoever asks for it.
  let meshSeen, sheetSeen, sceneSeen;
  { const mesh = createReplayMesh, sheet = paintReplayNightSheet, earthly = paintReplayDirtSheet, scene = createReplayScene;
    createReplayScene = options => { const made = scene(options); sceneSeen?.(made); return made; };
    createReplayMesh = () => { const made = mesh(); meshSeen?.(made); return made; };
    paintReplayNightSheet = () => { const made = sheet(); sheetSeen?.(made); return made; };
    paintReplayDirtSheet = () => { const made = earthly(); sheetSeen?.(made); return made; }; }
  exported;`,
{ document: { createElement }, console, Path2D: class { addPath() {} }, performance, atob });

// Round a circle, sliding, once in five seconds.
const points = Array.from({ length: 391 }, (_, i) => {
  const t = i / 30, turn = t / 5 * Math.PI * 2;
  return { t, x: Math.cos(turn) * 3, z: Math.sin(turn) * 3, travel: turn + Math.PI / 2, heading: turn + Math.PI / 2 + .5, distance: t * 3.8, roll: 0, pitch: 0 };
});
const circle = { points, duration: 13, carScale: 1, breadth: .43, lengthMm: 155, paint: ['#a03020', '#a03020', '#802010', '#c04030', '#a03020'] }, course = circle;
// Two loops that cross, sliding deep in each, once in eight seconds.
const eight = { ...circle, duration: 16, points: Array.from({ length: 481 }, (_, i) => {
  const t = i / 30, turn = t * Math.PI / 4, travel = Math.atan2(2.4 * 2 * Math.cos(turn * 2), 4 * Math.cos(turn));
  return { t, x: 4 * Math.sin(turn), z: 2.4 * Math.sin(turn * 2), travel, heading: travel - .6 * Math.sin(turn), distance: t * 3.4, roll: 0, pitch: 0 };
}) };

test('the printed mat is drawn once, from above, and every value reaches a shader', () => {
  const before = surfaces.length, mat = app.createReplayTrackMat(course);
  assert.ok(mat.image.w && mat.covers(3, 0));
  assert.equal(surfaces.length, before + 1);
  const { faults, shaders } = surfaces.pop();
  assert.ok(shaders() > 5);
  assert.deepEqual(faults(), []);
});

test('all of the car, its cabin, the road and the track of earth is drawn, and every value reaches a shader', () => {
  const car = app.createReplayCar(app.replayCarModel), target = pen({ width: 960, height: 540 });
  const smoke = app.createReplaySmoke(course, { amount: 1, startAngle: 14 }), places = [app.createReplayRoad(course), app.createReplayDirt(course)];
  assert.ok(places.every(Boolean));
  // A garage alone is a room: that tells whether a mat can lie there.
  assert.ok(places.every(place => !place.room));
  // On the plain floor the lamps of the car light the ground themselves.
  for (const backdrop of [null, ...places]) {
    for (const view of ['cockpit', 'eyes', 'onboard', 'orbit', 'rear', 'tandemCockpit', 'tandemEyes']) for (const time of [2, 6]) {
      app.drawDriveReplay(target, course, time, view, { car, backdrop, smoke, lights: true, meter: true, chased: true, look: { yaw: 0, pitch: 0 }, orbit: { yaw: .5, pitch: .3, distance: 3 } });
    }
  }
  // The lamps of its bonnet come up, from outside and by the hand of the driver.
  for (const view of ['orbit', 'cockpit']) app.drawDriveReplay(target, course, 2, view, { car, lights: true, raised: .5, switching: { raised: .5, press: .9, flip: .5, rising: 1 }, look: { yaw: 0, pitch: 0 }, orbit: { yaw: .5, pitch: .3, distance: 3 } });
  // The racing liveries bring a picture of their own to the same shader.
  for (const racing of ['mrdBlade', 'mrdStripe']) {
    app.drawDriveReplay(target, { ...course, paint: Object.assign([...course.paint], { racing }) }, 2, 'orbit', { car, orbit: { yaw: .5, pitch: .3, distance: 3 } });
  }
  assert.equal(surfaces.length, 3);
  for (const { faults, shaders } of surfaces) {
    assert.ok(shaders() > 5);
    assert.deepEqual(faults(), []);
  }
});

test('headlamps that are folded away throw no light: none at the lamps, none on the ground and none on the floor of a garage', () => {
  // All that a picture has of them: the glow that is drawn at each, and how bright they are where they shine on something.
  const seen = { heads: 0, tails: 0, bright: [] }, watch = gl => {
    const { uniform1f, uniform4f } = gl;
    gl.uniform1f = (at, value) => { if (at?.name === 'bright') seen.bright.push(value); uniform1f(at, value); };
    gl.uniform4f = (at, ...value) => { if (at?.name === 'glow') seen[value[1] > .5 ? 'heads' : 'tails']++; uniform4f(at, ...value); };
  };
  const before = surfaces.length, garage = app.createReplayGarage(course, 'loft', true, () => false), target = pen({ width: 960, height: 540 });
  assert.ok(garage.room);
  // The course lies on the floor of the garage there, and the room lights the two together.
  const floor = { paint: () => false, image: { pixels: new Uint8Array(4), w: 1, h: 1, corners: [[-1, -1], [1, -1], [-1, 1], [1, 1]] } };
  const look = (car, backdrop, raised, pitch, yaw) => {
    Object.assign(seen, { heads: 0, tails: 0, bright: [] });
    app.drawDriveReplay(target, course, 2, 'orbit', { car, backdrop, floor, lights: true, raised, orbit: { yaw, pitch, distance: 3 } });
    return { ...seen };
  };
  for (const [type, small] of [['sedan', false], ['180sx', false], ['fd3s', true], ['supra', true]]) {
    const car = app.createReplayCar(app.replayCarOf(type, 'aero'));
    for (const { gl } of surfaces.splice(before)) watch(gl);
    for (const [name, backdrop] of [['plain', null], ['garage', garage]]) for (const raised of [0, .5, 1]) {
      const all = [0, 1, 2, 3].map(quarter => look(car, backdrop, raised, .3, quarter * Math.PI / 2)), wanted = small ? 1 : raised;
      assert.ok(all.every(({ bright }) => bright.length && bright.every(value => value === wanted)), `${type} ${name} ${raised}: ${all.map(({ bright }) => bright)}`);
      assert.equal(all.some(({ heads }) => heads > 0), wanted > 0, `${type} ${name} ${raised}`);
      assert.ok(all.some(({ tails }) => tails > 0), `${type} ${name}: the tail lamps`);
    }
  }
});

test('the sky stands where the ground puts it, also for a lens that is between two cameras', () => {
  const place = app.createReplayDirt(course), { gl } = surfaces.pop(), set = gl.uniformMatrix3fv, target = pen({ width: 1280, height: 720 });
  let look;
  gl.uniformMatrix3fv = (at, flipped, value) => { if (at?.name === 'look') look = [...value]; set(at, flipped, value); };
  const filmed = { ...course, origin: { x: 640, y: 360 }, carLength: 90, projection: null };
  for (const lift of [.2, .5, .8, 1]) {
    const { camera, seen, eyeX, eyeHeight, eyeZ } = app.replayShiftCamera(filmed, 2, 1280, 720, { mix: 1, lift, orbit: .1 }, 1), eye = seen ?? [eyeX, eyeHeight, eyeZ];
    place.paintGround(target, camera, 1152, .05, eye, {});
    for (const spot of [[0, 0, 0], [4, 1, -3], [-2, 6, 1]]) {
      const [x, y, z] = camera(...spot), at = [x / z * 1.8, y / z * 3.2, 1], way = [0, 1, 2].map(row => at.reduce((sum, value, k) => sum + value * look[k * 3 + row], 0)), to = spot.map((value, i) => value - eye[i]);
      const along = way.reduce((sum, value, i) => sum + value * to[i], 0) / Math.hypot(...way) / Math.hypot(...to);
      assert.ok(Math.sign(z) * along > 1 - 1e-6, `${lift} ${spot}: ${along}`);
    }
  }
});

test('the rims take the color of the design, or else the one of the car, or else none of their own', () => {
  const { yaris, yarisStock, fd3s, fd3sStock, evo6, evo6Stock } = app.replayCarTypes, target = pen({ width: 960, height: 540 });
  // White wheels are of the wide bodies alone, and of the DDS28, whose narrow body stands on the same ones.
  assert.deepEqual(Object.keys(app.replayCarTypes).filter(name => app.replayCarTypes[name].rimColor), ['yaris', 'fd3s', 'evo6', 'dds28', 'dds28Stock']);
  assert.ok(Math.min(...yaris.rimColor) > 1.3 && Math.max(...yaris.rimColor) - Math.min(...yaris.rimColor) < .05);
  const rims = (model, racing) => {
    const car = app.createReplayCar(model), { gl } = surfaces.at(-1), set = gl.uniform3fv, seen = [];
    gl.uniform3fv = (at, value) => { if (at?.name === 'wheels') seen.push([...value]); set(at, value); };
    app.drawDriveReplay(target, { ...course, paint: Object.assign([...course.paint], { racing }) }, 2, 'orbit', { car, orbit: { yaw: .5, pitch: .3, distance: 3 } });
    assert.ok(seen.length);
    return seen.at(-1);
  };
  assert.deepEqual(rims(yaris), [...yaris.rimColor]);
  for (const model of [fd3s, evo6]) assert.deepEqual(rims(model), [...model.rimColor]);
  for (const model of [yarisStock, fd3sStock, evo6Stock]) assert.deepEqual(rims(model), [1, 1, 1]);
  for (const racing of ['mrdBlade', 'mrdStripe']) assert.deepEqual(rims(yaris, racing), [...app.replayRacingDesigns[racing].rim]);
});

test('a course in another paint keeps the driver it has, and does not have the whole drive worked out again', () => {
  const { points: own, ...rest } = course;
  let read = 0;
  const watched = { ...rest, points: new Proxy(own, { get(all, name) { read++; return all[name]; } }) };
  const first = app.replayCourseDriverAt(watched, 4);
  assert.ok(read > own.length);
  read = 0;
  assert.deepEqual(app.replayCourseDriverAt({ ...watched, paint: [] }, 4), first);
  assert.ok(read < own.length / 4, `${read} looks at the points`);
});

// Every stand of the circuit at night, told in its own way: along it, away from the road, and up. What stands close to it is
// gathered as triangles, and its boards apart from them.
function standsOfNight(course = circle) {
  const made = [], held = [], scenes = [];
  app.watchMeshes(mesh => made.push(mesh), sheet => held.push(sheet), scene => scenes.push(scene));
  const road = app.createReplayRoad(course);
  app.watchMeshes(null, null, null);
  surfaces.pop();
  assert.ok(road);
  const { parts } = held[0], { values } = made[0].groups.get('solid sheet'), { values: shining } = made[0].groups.get('glow '), triangles = [];
  for (let i = 0; i < values.length; i += 24) triangles.push([0, 8, 16].map(k => values.slice(i + k, i + k + 8)));
  const shows = (corner, name) => { const [u0, v0, u1, v1] = parts[name]; return corner[3] >= u0 && corner[3] <= u1 && corner[4] >= v0 && corner[4] <= v1; };
  // The sign on the roof tells where a stand is. Another of the same picture is on the gate, and lower.
  const signs = triangles.filter(corners => corners.every(corner => shows(corner, 'gantry')) && Math.min(...corners.map(corner => corner[1])) > 1.9);
  const stands = [], crowd = Object.keys(parts).filter(name => name.startsWith('people'));
  for (let i = 0; i < signs.length; i += 2) {
    const [a, b] = signs[i], long = Math.hypot(b[0] - a[0], b[2] - a[2]), along = [(b[0] - a[0]) / long, (b[2] - a[2]) / long], away = [along[1], -along[0]];
    const middle = [(a[0] + b[0]) / 2 - away[0] * -.76, (a[2] + b[2]) / 2 - away[1] * -.76];
    const local = ([x, y, z, ...more]) => [(x - middle[0]) * along[0] + (z - middle[1]) * along[1], (x - middle[0]) * away[0] + (z - middle[1]) * away[1], y, ...more];
    const world = ([a, out, y]) => [middle[0] + along[0] * a + away[0] * out, y, middle[1] + along[1] * a + away[1] * out];
    const own = triangles.map(corners => corners.map(local))
      .filter(corners => corners.every(([x, out, y]) => Math.abs(x) < 2.6 && out > -1.4 && out < 1.3 && y < 2.9));
    const board = corners => corners.every(corner => ['gantry', 'logos0', 'logos2', 'logos4'].some(name => shows(corner, name)));
    stands.push({ boards: own.filter(board), rest: own.filter(corners => !board(corners)), people: own.filter(corners => crowd.some(name => corners.every(corner => shows(corner, name)))), local, world, middle,
      glows: Array.from({ length: shining.length / 8 }, (_, k) => local(shining.slice(k * 8, k * 8 + 8))) });
  }
  return Object.assign(stands, { road, scene: scenes[0] });
}
// What a stand was made of before it was built out, as triangles told in its own way: six rows, three posts and a roof. People
// are left out, for there is more air than people in their pictures. Nothing that came after may hide more of a board than this did.
const plainStand = (() => {
  const made = [], quad = (a, b, c, d) => made.push([a, b, c], [a, c, d]);
  const block = (left, right, front, back, high) => {
    for (const out of [front, back]) quad([left, out, 0], [right, out, 0], [right, out, high], [left, out, high]);
    for (const a of [left, right]) quad([a, front, 0], [a, back, 0], [a, back, high], [a, front, high]);
    quad([left, front, high], [right, front, high], [right, back, high], [left, back, high]);
  };
  for (let row = 0; row < 6; row++) {
    const out = -.72 + row * .24, high = .2 + row * .17;
    block(-1.9, 1.9, out, out + .24, high);
  }
  // The posts stood square to the world, and not to the stand: here they are as wide as they were across.
  for (const a of [-1.9, 0, 1.9]) block(a - .0354, a + .0354, .8 - .0354, .8 + .0354, 1.95);
  quad([-2.05, -.75, 2.05], [2.05, -.75, 2.05], [2.05, .9, 1.82], [-2.05, .9, 1.82]);
  // The fence has always been there.
  for (let k = 0; k < 8; k++) block(-1.9 + 3.8 * k / 8 - .018, -1.9 + 3.8 * k / 8 + .018, -1.04, -1, .64);
  return made;
})();
// How far along the way from `from` to `to` a triangle is met, or nothing.
function metAt(from, to, [a, b, c]) {
  const less = (p, q) => [0, 1, 2].map(k => p[k] - q[k]), cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const way = less(to, from), one = less(b, a), two = less(c, a), side = cross(way, two), size = dot(one, side);
  if (Math.abs(size) < 1e-9) return null;
  const off = less(from, a), u = dot(off, side) / size, turned = cross(off, one), v = dot(way, turned) / size, at = dot(two, turned) / size;
  return u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6 && at > 1e-6 ? at : null;
}

test('a stand is closed at its ends and behind: nobody sees under its rows from there', () => {
  const stands = standsOfNight();
  assert.ok(stands.length > 0);
  for (const { boards, rest } of stands) {
    const first = (from, to) => Math.min(...[...boards, ...rest].map(corners => metAt(from, to, corners) ?? Infinity));
    for (const side of [-1, 1]) for (let out = -.7; out <= .72; out += .1) for (let up = .03; up < .19 + Math.floor((out + .72) / .24) * .17; up += .08) {
      const met = 4 - first([4 * side, out, up], [3 * side, out, up]);
      assert.ok(met >= 1.89 && met < 2, `from the end at ${[side, out, up]}: ${met}`);
    }
    for (let x = -1.9; x <= 1.9; x += .19) for (let up = .03; up < 1.03; up += .15) {
      const met = 4 - first([x, 4, up], [x, 3, up]);
      assert.ok(met >= .71, `from behind at ${[x, up]}: ${met}`);
    }
    // Over the wall and the heads of the last row it is open: the road is seen from behind, but for the posts.
    for (const x of [-1.6, -1.2, -.8, -.4, .4, .8, 1.2, 1.6]) for (const up of [1.55, 1.65, 1.75]) assert.equal(first([x, 4, up], [x, 3, up]), Infinity, `shut from behind at ${[x, up]}`);
    // Who is seen there is a dark shape, and not as bright as from the road.
    for (let x = -1.8; x <= 1.8; x += .2) {
      const from = [x, 4, 1.2], seen = rest.map(corners => [metAt(from, [x, 3, 1.2], corners) ?? Infinity, corners]).sort((a, b) => a[0] - b[0])[0];
      if (seen[0] < Infinity) assert.ok(Math.max(...seen[1].flatMap(corner => corner.slice(5))) < .7, `bright from behind at ${x}`);
    }
  }
});

test('nothing of a stand stands before its sign or its boards of logos', () => {
  for (const { boards, rest } of standsOfNight()) {
    assert.ok(boards.length >= 6);
    for (const corners of boards) {
      const out = corners[0][1], fence = corners[0][2] < 1;
      // The back of a board on the fence hangs among the posts, for the people of the stand alone.
      if (fence && out > -1.03) continue;
      // The boards on the fence are read from the road, and the long one over the roof from behind as well.
      const behind = !fence && Math.min(...corners.map(corner => corner[2])) > 2.38;
      for (const x of [-7, -3, 0, 3, 7]) for (const away of [-1.5, -4, -9, ...(behind ? [4, 9] : [])]) for (const up of [.3, .9, 2, 4, 7]) {
        // From low behind it the roof itself is before the board, as it always was.
        if (away > 0 && up < 2) continue;
        const from = [x, away, up];
        for (const [s, t] of [[.1, .1], [.8, .1], [.1, .8], [.34, .33]]) {
          const spot = [0, 1, 2].map(k => corners[0][k] + (corners[1][k] - corners[0][k]) * s + (corners[2][k] - corners[0][k]) * t);
          const crossed = rest.find(other => { const at = metAt(from, spot, other); return at !== null && at < .999; });
          assert.ok(!crossed, `seen from ${from}, ${JSON.stringify(crossed)} is before a board at ${[out, spot]}`);
        }
      }
    }
  }
});

test('from behind and under the roof the sign shows as much as it ever did', () => {
  for (const { boards, rest } of standsOfNight()) {
    const sign = boards.flat().filter(([, out, up]) => out === boards[0][0][1] || up > 1.9).map(corner => corner[2]);
    assert.ok(Math.abs(Math.min(...sign) - 1.98) < 1e-6);
    let seen = 0;
    for (const x of [-3, -1, .5, 2]) for (const up of [1.2, 1.5, 1.7, 2.3, 3]) for (const a of [-1.2, -.7, -.2, .3, .8, 1.2]) for (let y = 1.985; y < 2.35; y += y < 2.06 ? .012 : .07) {
      const from = [x, 4, up], spot = [a, -.76, y], hides = other => { const at = metAt(from, spot, other); return at !== null && at < .9999; };
      if (plainStand.some(hides)) continue;
      seen++;
      assert.ok(!rest.some(hides), `${JSON.stringify(rest.find(hides))} hides ${spot} from ${from}`);
    }
    assert.ok(seen > 100, `${seen}`);
  }
});

test('from the crane of the broadcast no more of a board is hidden than there ever was', () => {
  let near = 0, seen = 0;
  for (const course of [circle, eight]) {
    const stands = standsOfNight(course), shots = app.planReplayShots(course), room = app.replayRoomAround(course), [{ kind, start, length }] = shots;
    assert.equal(kind, 'crane');
    const spots = stands.flatMap(({ boards, world }) => boards.flatMap(([a, b, c]) => [[.05, .05], [.9, .05], [.05, .9], [.34, .33], [.5, .25], [.25, .6]]
      .map(([s, t]) => world([0, 1, 2].map(k => a[k] + (b[k] - a[k]) * s + (c[k] - a[k]) * t)))));
    for (let time = start; time < start + length; time += 1 / 30) {
      const { eye } = app.replayBroadcastAt(course, shots, time, room);
      for (const { rest, people, local } of stands) {
        const from = local(eye), solid = rest.filter(corners => !people.includes(corners));
        if (Math.abs(from[0]) < 2.2 && Math.abs(from[1]) < 2) near++;
        for (const spot of spots) {
          const to = local(spot), way = [to[0] - from[0], to[1] - from[1]];
          // The stand is not on every way from the camera to a board.
          const nearest = Math.max(0, Math.min(1, -(from[0] * way[0] + from[1] * way[1]) / (way[0] ** 2 + way[1] ** 2)));
          if (Math.hypot(from[0] + way[0] * nearest, from[1] + way[1] * nearest) > 2.6) continue;
          const hides = other => { const at = metAt(from, to, other); return at !== null && at < .999; }, hiding = solid.find(hides);
          if (!hiding) seen++;
          else assert.ok(plainStand.some(hides), `${JSON.stringify(hiding)} hides ${to} from ${from} at ${time}`);
        }
      }
    }
  }
  assert.ok(near > 20 && seen > 1000, `${[near, seen]}`);
});

test('the roof is one sheet, no larger than it ever was, with nothing under it and no light about it', () => {
  for (const { rest, glows } of standsOfNight()) {
    const roof = rest.filter(corners => corners.every(corner => corner[2] > 1.5));
    assert.ok(roof.length > 20);
    for (const corners of roof) for (const [a, out, up] of corners) {
      assert.ok(Math.abs(a) < 2.0501 && out > -.7501 && out < .9001, `${[a, out]} is past its edge`);
      assert.ok(Math.abs(up - 2.05 + (out + .75) / 1.65 * .23) < 1e-6, `${[a, out, up]} is off the sheet`);
    }
    // A light there would lie over the sign and the boards for who looks from behind.
    const inside = glows.find(([a, out, up]) => Math.abs(a) < 2.1 && out > -.7 && out < 1 && up < 2.3);
    assert.ok(!inside, `a light at ${inside}`);
  }
});

test('people sit low before the boards on the fence, and stand in the last row alone', () => {
  for (const { people } of standsOfNight()) {
    assert.ok(people.length >= 36);
    for (const corners of people) {
      const row = Math.round((corners[0][1] + .59) / .24), up = corners.map(corner => corner[2]), tall = Math.max(...up) - Math.min(...up);
      assert.ok(tall <= (row < 3 ? .24 : row < 5 ? .27 : .405) + 1e-6, `${tall} in row ${row}`);
    }
  }
});

test('no picture is taken from a stair of the stand, and every one from over a row', () => {
  const stands = standsOfNight(), taken = [], { paint } = stands.scene;
  stands.scene.paint = (ctx, camera, focal, eye, moment, flashes) => taken.push(...flashes);
  for (const { middle: [x, z] } of stands) for (let time = 0; time < 60; time += 1 / 12) stands.road.paintGround(null, null, 1, .05, [0, 1, 0], { time, cars: [{ x, z }] });
  stands.scene.paint = paint;
  assert.ok(taken.length > 300);
  for (const spot of taken) {
    const [a, out, up] = stands.map(({ local }) => local(spot)).find(([a, out]) => Math.abs(a) < 1.9 && Math.abs(out) < .8);
    assert.ok([-.66, .66].every(stair => Math.abs(a - stair) > .13), `on a stair: ${a}`);
    const row = Math.round((out + .62) / .24);
    assert.ok(row >= 0 && row < 6 && Math.abs(up - .44 - row * .17) < 1e-6, `${[out, up]}`);
  }
});

test('a stand keeps to what a phone can draw', () => {
  for (const { boards, rest } of standsOfNight()) assert.ok(boards.length + rest.length < 340, `${boards.length + rest.length}`);
});

test('the circuit at night is calm, and its boards and kerbs are lit as well as ever', () => {
  const oval = { ...circle, points: circle.points.map(point => {
    const turn = point.t / 6 * Math.PI * 2, travel = Math.atan2(3 * Math.cos(turn), -7 * Math.sin(turn));
    return { ...point, x: 7 * Math.cos(turn), z: 3 * Math.sin(turn), travel, heading: travel + .5 };
  }) };
  let mesh, sheet;
  app.watchMeshes(made => { mesh = made; }, made => { sheet = made; }, null);
  const road = app.createReplayRoad(oval);
  app.watchMeshes(null, null, null);
  surfaces.pop();
  assert.ok(road);
  const split = name => { const { values } = mesh.groups.get(name); return Array.from({ length: values.length / 8 }, (_, i) => values.slice(i * 8, i * 8 + 8)); };
  const solid = split('solid sheet'), glows = split('glow ');
  const of = (...names) => solid.filter(([, , , u, v]) => names.some(name => { const [u0, v0, u1, v1] = sheet.parts[name]; return u >= u0 && u <= u1 && v >= v0 && v <= v1; }));
  const reddest = corners => Math.max(...corners.map(corner => corner[5])), low = corner => corner[1] < .21;
  // The lamps of the street are dim now, and the boards and the kerbs are lit by them at their old strength.
  const bare = reddest(of('concrete').filter(low));
  assert.ok(reddest(of('logos0', 'logos1', 'logos2', 'logos4').filter(low)) > bare * 1.4);
  assert.ok(reddest(of('kerb')) > bare * 1.4);
  // No bulbs hang on the gate, and its posts are not striped.
  assert.ok(!glows.some(([x, y, z]) => Math.hypot(x, z) < 15 && y > 1 && y < 1.3));
  assert.ok(!of('marker').some(([, y]) => y > 1));
  // The heads of the street lamps are dimmer than the floodlights of the stands.
  assert.ok(Math.max(...glows.filter(([, y]) => Math.abs(y - 2.09) < 1e-6).map(glow => glow[5])) < 2.6);
  // A car is never left in the dark between two lamps.
  for (const { x, z } of oval.points) assert.ok(road.lightAt(x, z).every(part => part >= .6), `${road.lightAt(x, z)}`);
});

// Two straights with a bend at each end, sliding in the bends, once in eight seconds.
const oval = { ...circle, duration: 16, points: Array.from({ length: 481 }, (_, i) => {
  const t = i / 30, bend = Math.PI * 2.5, lap = 2 * (9 + bend), at = t / 8 * lap % lap, half = at % (lap / 2), turned = at < lap / 2 ? 0 : Math.PI, turn = Math.max(0, half - 9) / 2.5;
  const x = Math.min(half, 9) - 4.5 + Math.sin(turn) * 2.5, z = -2.5 * Math.cos(turn), travel = turn + turned, sign = turned ? -1 : 1;
  return { t, x: x * sign, z: z * sign, travel, heading: travel + .6 * Math.sin(turn), distance: t / 8 * lap, roll: 0, pitch: 0 };
}) };

// All that stands about the stage of earth, as triangles that are told by the picture they show.
const stagesOfEarth = new Map();
function stageOfEarth(course) {
  if (stagesOfEarth.has(course)) return stagesOfEarth.get(course);
  const made = [], held = [];
  app.watchMeshes(mesh => made.push(mesh), sheet => held.push(sheet), null);
  const stage = app.createReplayDirt(course);
  app.watchMeshes(null, null, null);
  const { written } = surfaces.pop();
  assert.ok(stage);
  const { parts } = held[0], all = [], { values } = made[0].groups.get('solid sheet');
  for (let i = 0; i < values.length; i += 24) {
    const corners = [0, 8, 16].map(k => values.slice(i + k, i + k + 8)), across = corners.map(corner => corner[3]), marked = across.filter(u => u < -.5).length;
    for (const corner of corners) if (corner[3] < -.5) corner[3] += 2;
    const name = Object.keys(parts).find(name => { const [u0, v0, u1, v1] = parts[name]; return corners.every(([, , , u, v]) => u > u0 - 1e-4 && u < u1 + 1e-4 && v > v0 - 1e-4 && v < v1 + 1e-4); });
    all.push({ corners, name, marked, across });
  }
  // The cloths before the people hang lowest. Each is told from the side it is read from: along it, and how far behind it.
  const cloths = all.filter(({ corners, name }) => /^(logos|banner)/.test(name) && Math.abs(Math.min(...corners.map(corner => corner[1])) - .03) < 1e-4).map(({ corners: [a, b] }) => [a, b])
    .filter(([a, b]) => Math.abs(a[1] - b[1]) < 1e-6).map(([a, b]) => {
      const long = Math.hypot(b[0] - a[0], b[2] - a[2]), along = [(b[0] - a[0]) / long, (b[2] - a[2]) / long];
      return { long, along, local: ([x, y, z]) => [(x - a[0]) * along[0] + (z - a[2]) * along[1], (x - a[0]) * along[1] - (z - a[2]) * along[0], y] };
    });
  // Each is hung twice, back to back: the one that is read from the road has the people behind it.
  const people = all.filter(({ name }) => /^(coat|head|sleeve|trousers)/.test(name));
  const fronts = cloths.filter(({ long, local }) => people.some(({ corners: [corner] }) => { const [a, out] = local(corner); return a > 0 && a < long && out > .1 && out < 1; }));
  const told = { all, people, fronts, written, sights: stage.sights, groups: made[0].groups, triangles: [...made[0].groups.values()].reduce((sum, group) => sum + group.values.length / 24, 0) };
  stagesOfEarth.set(course, told);
  return told;
}

test('the people of the stage are bodies, as real from beside as from before, and stay below the names over them and behind those before them', () => {
  for (const one of [circle, eight]) {
    const { all, people, fronts } = stageOfEarth(one), coats = people.filter(({ name }) => name.startsWith('coat'));
    // A coat is three bands of five sides.
    assert.equal(coats.length % 30, 0);
    assert.ok(coats.length / 30 >= 17, `${coats.length / 30} people`);
    assert.ok(new Set(coats.map(({ name }) => name)).size > 2);
    for (let i = 0; i < coats.length; i += 30) {
      const corners = coats.slice(i, i + 30).flatMap(triangle => triangle.corners);
      const spans = Array.from({ length: 12 }, (_, k) => { const turn = k / 12 * Math.PI, at = corners.map(([x, , z]) => x * Math.cos(turn) + z * Math.sin(turn)); return Math.max(...at) - Math.min(...at); });
      assert.ok(Math.min(...spans) > .4 * Math.max(...spans) && Math.min(...spans) > .025, `${Math.min(...spans)} of ${Math.max(...spans)}`);
    }
    // The cloths behind them hang at .50, and are looked at from lower than that.
    const hands = all.filter(({ corners, name }) => name === 'plain' && corners.every(([x, y, z]) => y > .36 && y < .6 && Math.hypot(x - corners[0][0], y - corners[0][1], z - corners[0][2]) < .04));
    assert.ok(hands.length > 20);
    assert.ok(Math.max(...[...people, ...hands].flatMap(({ corners }) => corners.map(corner => corner[1]))) < .442);
    assert.ok(fronts.length >= 2);
    for (const { long, local } of fronts) {
      const before = people.flatMap(({ corners }) => corners.map(local)).filter(([a, out]) => a > 0 && a < long && out > -1.2 && out < .02);
      assert.deepEqual(before, []);
    }
  }
});

test('no grass, bush or rock grows up before the cloths with names', () => {
  for (const one of [circle, eight, oval]) {
    const { all, fronts } = stageOfEarth(one), growing = all.filter(({ name }) => /^(grass|bush|rock)/.test(name));
    assert.ok(growing.length > 1000);
    for (const { long, local } of fronts) {
      const before = growing.filter(({ corners, name }) => corners.map(local).some(([a, out]) => a > 0 && a < long && out < 0 && out > (name === 'bush' ? -5.5 : -.9)));
      assert.deepEqual(before.map(({ name }) => name), []);
    }
    // Nor before those that hang along the straights.
    const hung = all.filter(({ corners, name }) => /^logos/.test(name) && Math.max(...corners.map(corner => corner[1])) < .236 && Math.min(...corners.map(corner => corner[1])) > .031);
    if (one === oval) assert.ok(hung.length > 3);
    for (const { corners: [a, b, c] } of hung) {
      const [x, z] = [0, 2].map(k => (Math.min(a[k], b[k], c[k]) + Math.max(a[k], b[k], c[k])) / 2);
      assert.deepEqual(growing.filter(({ corners: [root] }) => Math.hypot(root[0] - x, root[2] - z) < 1.2).map(({ name }) => name), []);
    }
  }
});

test('the grass of the stage is of three kinds and many sizes, dark at its root, and all that stands there is light enough for a phone', () => {
  for (const one of [circle, eight]) {
    const { all, triangles } = stageOfEarth(one), grass = all.filter(({ name }) => /^grass/.test(name));
    for (const kind of ['grass0', 'grass1', 'grass2']) assert.ok(grass.filter(({ name }) => name === kind).length > 60, kind);
    const highs = grass.map(({ corners }) => Math.max(...corners.map(corner => corner[1])));
    // The fringe of the road is low, so that the edge of the road is seen over it.
    grass.forEach(({ name }, i) => { if (name === 'grass2') assert.ok(highs[i] < .1); });
    assert.ok(Math.max(...highs) > 4 * Math.min(...highs) && Math.max(...highs) < .25);
    for (const { corners } of grass) {
      const [low, high] = [corners.filter(corner => corner[1] < 0), corners.filter(corner => corner[1] > 0)];
      assert.ok(Math.max(...low.map(corner => corner[5])) < .6 * Math.min(...high.map(corner => corner[5])));
    }
    // The wind takes the grass and nothing else.
    for (const { name, marked } of all) assert.equal(marked, /^grass/.test(name) ? 3 : 0);
    assert.ok(triangles < 18500, `${triangles} triangles`);
  }
});

test('four crowds look on, and each is worth one picture of its own, as the gate is from both of its sides', () => {
  for (const one of [circle, eight, oval]) {
    const { people, sights } = stageOfEarth(one), coats = people.filter(({ name }) => name.startsWith('coat')), crowds = [];
    // Who stands within reach of another is of the same crowd.
    for (let i = 0; i < coats.length; i += 30) {
      const corners = coats.slice(i, i + 30).flatMap(triangle => triangle.corners), at = [0, 2].map(k => corners.reduce((sum, corner) => sum + corner[k], 0) / corners.length);
      const near = crowds.filter(crowd => crowd.some(([x, z]) => Math.hypot(x - at[0], z - at[1]) < 1));
      for (const crowd of near) crowds.splice(crowds.indexOf(crowd), 1);
      crowds.push([at, ...near.flat()]);
    }
    // There are never more than four, and each of these courses has room for all of them.
    assert.equal(crowds.length, 4);
    for (const crowd of crowds) assert.ok(crowd.length >= 12, `${crowd.length} in a crowd`);
    const held = ({ facing, corners: [a, b] }, [x, z]) => {
      const from = [x - (a[0] + b[0]) / 2, z - (a[2] + b[2]) / 2];
      return Math.abs(from[0] * facing[1] - from[1] * facing[0]) < Math.hypot(a[0] - b[0], a[2] - b[2]) / 2 && Math.abs(from[0] * facing[0] + from[1] * facing[1]) < .6;
    };
    for (const crowd of crowds) assert.equal(sights.filter(sight => crowd.every(at => held(sight, at))).length, 1);
    // A crowd is looked at from the road.
    const away = (x, z) => Math.min(...one.points.map(point => Math.hypot(point.x - x, point.z - z)));
    const full = sights.filter(sight => crowds.flat().some(at => held(sight, at)));
    assert.equal(full.length, crowds.length);
    for (const { facing, corners: [a, b] } of full) {
      const [x, z] = [(a[0] + b[0]) / 2, (a[2] + b[2]) / 2];
      assert.ok(away(x + facing[0], z + facing[1]) < away(x, z));
    }
    const gate = sights.filter(sight => !full.includes(sight));
    assert.equal(gate.length, 2);
    assert.ok(Math.abs(gate[0].facing[0] * gate[1].facing[0] + gate[0].facing[1] * gate[1].facing[1] + 1) < 1e-6);
  }
});

test('the shaders of what stands on the stage let the wind take the corners that are marked for it, and those alone, and find their picture again', () => {
  for (const one of [circle, eight, oval]) {
    const { all, groups, written } = stageOfEarth(one), standing = written.filter(source => /uniform sampler2D sheet;/.test(source));
    // One draws all of it, and one what stands before a car.
    assert.equal(standing.length, 2);
    for (const source of standing) {
      const plain = source.replace(/\/\/.*$/gm, ''), read = plain.replace(/#ifdef (\w+)([^]*?)#endif/g, (_, name, lines) => new RegExp(`#define ${name}\\b`).test(plain) ? lines : '');
      const [rule, edge, moved] = read.match(/if \(uv\.x < (-?[\d.]+)\) \{([^}]*)\}/) ?? [];
      assert.ok(rule, 'no corner is asked whether it sways');
      assert.match(moved, /\bat = blown\(place\);/);
      assert.doesNotMatch(read.replace(rule, '').replace(/vec3 blown\(vec3 \w+\)/, ''), /\bblown\(/);
      const back = Number(moved.match(/\bst\.x \+= ([\d.]+);/)?.[1] ?? 0);
      for (const { name, corners, across } of all) {
        assert.equal(across.filter(u => u < Number(edge)).length, /^grass/.test(name) ? 3 : 0, name);
        if (/^grass/.test(name)) across.forEach((u, k) => assert.ok(Math.abs(u + back - corners[k][3]) < 1e-6, `the picture of ${name} is read at ${u + back}`));
      }
      // The banks and the field are drawn by the same shaders.
      for (const [name, { values }] of groups) if (name !== 'solid sheet') for (let i = 3; i < values.length; i += 8) assert.ok(!(values[i] < Number(edge)), name);
    }
  }
});
