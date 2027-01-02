import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from '../test-support/page-context.mjs';
import { pageScripts, readPageScripts } from '../test-support/page-scripts.mjs';
import { createStrictGl } from '../test-support/strict-gl.mjs';

const pen = canvas => new Proxy({ canvas, createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), createPattern: () => ({}),
  measureText: () => ({ width: 10 }), getImageData: (x, y, width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
  createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }) }, { get: (own, name) => own[name] ?? (() => {}), set: () => true });
function createElement() {
  const canvas = { width: 300, height: 150, style: {}, addEventListener() {}, removeEventListener() {} };
  let context;
  canvas.getContext = kind => context ??= kind === '2d' ? pen(canvas) : createStrictGl().gl;
  return canvas;
}
// The faces that stand about the course are noted as they are handed over, to be measured here without the grid they are kept in.
const faces = [];
const app = runInNewContext(readPageScripts(...pageScripts.filter(name => !['i18n.js', 'drift-dna.js'].includes(name))) + `
  createReplayRoomLight = () => () => [.5, .6, .7]; replayRoomBlocked = () => false;
  { const made = createReplayStanding; createReplayStanding = (course, triangles) => { faces.length = 0; triangles((...face) => faces.push(face)); return made(course, triangles); }; }
  ({ createReplayGarage, createReplayRoad, createReplayDirt, planReplayCinema, replayCinemaAt, replayCinemaMounts, replayCinemaPlaces, judgeReplayCinema, replayCinemaLengths, replaySlideStarts, createReplaySmoke, replaySmokeAt, replayRoomAround, replayPoseAt, replayChaserAt, aimedReplayCamera,
    planReplayShots, planRacingLogos, replayRacingDesigns, replayCarTypes, readLiveryMesh, replayCarOf })`,
{ document: { createElement }, Path2D: class { addPath() {} }, performance, atob, btoa, faces });

const course = (duration, at) => ({ duration, carScale: 1, breadth: .43, lengthMm: 155, paint: ['#a03020', '#a03020', '#802010', '#c04030', '#a03020'],
  points: Array.from({ length: duration * 30 + 1 }, (_, i) => ({ t: i / 30, roll: 0, pitch: 0, ...at(i / 30) })) });
const circle = course(13, t => { const turn = t / 5 * Math.PI * 2; return { x: Math.cos(turn) * 3, z: Math.sin(turn) * 3, travel: turn + Math.PI / 2, heading: turn + Math.PI / 2 + .5, distance: t * 3.8 }; });
const eight = course(24, t => {
  const turn = t * Math.PI / 4, travel = Math.atan2(4.8 * Math.cos(turn * 2), 4 * Math.cos(turn));
  return { x: 4 * Math.sin(turn), z: 2.4 * Math.sin(turn * 2), travel, heading: travel - .6 * Math.sin(turn), distance: t * 3.4 };
});
const places = [];
for (const [name, drive] of Object.entries({ circle, eight })) for (const [smoke, dust] of [[false, true].map(dust => app.createReplaySmoke(drive, { amount: 1, startAngle: 14, dust }))]) for (const backdrop of ['road', 'dirt', 'loft', 'wood']) {
  const place = backdrop === 'road' ? app.createReplayRoad(drive) : backdrop === 'dirt' ? app.createReplayDirt(drive) : app.createReplayGarage(drive, backdrop, true, () => false);
  const room = place.room ?? app.replayRoomAround(drive), stood = faces.slice();
  for (const chased of [false, true]) {
    const setting = { scale: chased ? 1.3 : 1, chased, parked: chased ? null : room.park ?? null, puffs: backdrop === 'dirt' ? dust : smoke };
    places.push({ name: `${name} ${backdrop} ${chased ? 'two cars' : 'one car'}`, backdrop, drive, place, room, stood, chased, setting, shots: app.planReplayCinema(drive, room, place, setting) });
  }
}
const every = (drive, step, run) => { for (let t = 0; t < drive.duration; t += step) run(t); };

// The distance from a point to a triangle.
function apart(p, [ax, ay, az, bx, by, bz, cx, cy, cz]) {
  const sub = (u, v) => [u[0] - v[0], u[1] - v[1], u[2] - v[2]], dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2], a = [ax, ay, az], b = [bx, by, bz], c = [cx, cy, cz];
  const ab = sub(b, a), ac = sub(c, a), n = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]], nn = dot(n, n);
  if (nn > 1e-12) {
    const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if ([[a, b], [b, c], [c, a]].every(([u, v]) => dot(cross(sub(v, u), sub(p, u)), n) >= 0)) return Math.abs(dot(sub(p, a), n)) / Math.sqrt(nn);
  }
  return Math.min(...[[a, b], [b, c], [c, a]].map(([u, v]) => {
    const way = sub(v, u), k = Math.max(0, Math.min(1, dot(sub(p, u), way) / (dot(way, way) || 1)));
    return Math.hypot(...sub(p, [u[0] + way[0] * k, u[1] + way[1] * k, u[2] + way[2] * k]));
  }));
}
const fromBody = (pose, scale, [ex, ey, ez]) => {
  const dx = ex - pose.x, dz = ez - pose.z, along = Math.abs(dx * Math.cos(pose.heading) + dz * Math.sin(pose.heading)), across = Math.abs(dz * Math.cos(pose.heading) - dx * Math.sin(pose.heading));
  return Math.hypot(Math.max(0, along - .5 * scale), Math.max(0, across - .25 * scale), Math.max(0, ey - .4 * scale));
};
// Where a place is in a picture of a shape: 1 is its edge.
const inPicture = (view, aspect, at) => {
  const [across, up, ahead] = app.aimedReplayCamera(null, ...view.eye, view.yaw, view.pitch, view.tilt, 1).camera(...at), focus = view.lens * Math.max(aspect, 1.1);
  return ahead > .05 && Math.abs(across / ahead * focus / aspect * 2) < 1 && Math.abs(up / ahead * focus * 2) < 1;
};

test('the film is cut without a gap, near and wide by turns, and its last seconds stay uncut', () => {
  const seen = new Map();
  for (const { name, backdrop, drive, shots } of places) {
    assert.equal(shots[0].start, 0);
    shots.forEach((shot, i) => {
      const end = shots[i + 1]?.start ?? drive.duration;
      assert.ok(Math.abs(shot.start + shot.length - end) < 1e-9, `${name}: gap after ${shot.kind}`);
      const [least, , most] = app.replayCinemaLengths[shot.kind];
      assert.ok(shot.length > (i + 1 < shots.length ? least - .01 : 2.99) && shot.length < (i + 1 < shots.length ? most + .01 : shot.kind === 'high' ? 5.45 : most + 1.01), `${name}: ${shot.kind} of ${shot.length}`);
      assert.notEqual(shot.kind, shots[i + 1]?.kind, name);
      if (!seen.has(backdrop)) seen.set(backdrop, new Set());
      seen.get(backdrop).add(shot.kind);
    });
    assert.ok(drive.duration - shots.at(-1).start >= 3 - 1e-9, name);
  }
  // Close along the body and from high up everywhere, and low or tipped over where there is room beside the road.
  for (const [backdrop, kinds] of seen) {
    for (const kind of ['skim', 'tail']) assert.ok(kinds.has(kind), `${kind} on ${backdrop}: ${[...kinds]}`);
  }
  for (const room of ['loft', 'wood']) assert.ok(seen.get(room).has('low') && seen.get(room).has('crane'), room);
  for (const open of ['road', 'dirt']) assert.ok(seen.get(open).has('curb') || seen.get(open).has('low'), `${open}: ${[...seen.get(open)]}`);
  // Some are short and some stay for a whole bend.
  const all = new Set([...seen.values()].flatMap(kinds => [...kinds]));
  for (const kind of Object.keys(app.replayCinemaLengths)) assert.ok(kind === 'high' || all.has(kind), `never ${kind}`);
  for (const { name, shots } of places) assert.ok(Math.min(...shots.map(({ length }) => length)) < 2.9, name);
  // Between walls there is not always a place that sees all of a bend.
  const long = places.filter(({ shots }) => shots.some(({ length }) => length > 3.7));
  assert.ok(long.length >= places.length * .75, `${long.length} of ${places.length}`);
  const whole = places.filter(({ shots }) => shots.some(({ kind, length }) => ['bend', 'crane'].includes(kind) && length > 4.3));
  assert.ok(whole.length >= 4, `${whole.map(({ name }) => name)}`);
  // Where nothing stands in the way, what is near is followed by what is wide, and the other way round.
  const free = app.planReplayCinema(eight, app.replayRoomAround(eight), {}), near = ['skim', 'low', 'tail', 'curb'];
  free.slice(1).forEach((shot, i) => assert.notEqual(near.includes(shot.kind), near.includes(free[i].kind), free.map(({ kind }) => kind).join()));
});

test('no lens is in a wall, in a thing that stands there, or in a car', () => {
  for (const { name, drive, room, stood, chased, setting, shots } of places) every(drive, .2, t => {
    const { eye } = app.replayCinemaAt(drive, shots, t), { kind } = shots.findLast(({ start }) => start <= t), at = `${name}: ${kind} at ${t.toFixed(1)}`;
    assert.ok(eye[0] > room.left + .3 && eye[0] < room.right - .3 && eye[2] > room.far + .3 && eye[2] < room.close - .3 && eye[1] > .05, at);
    // The near side of all that is drawn lies .12 before the lens of a seat, and the lens of a seat is the only one that near.
    let nearest = Infinity;
    for (const face of stood) {
      if (Math.min(face[0], face[3], face[6]) > eye[0] + 1 || Math.max(face[0], face[3], face[6]) < eye[0] - 1 || Math.min(face[2], face[5], face[8]) > eye[2] + 1 || Math.max(face[2], face[5], face[8]) < eye[2] - 1 || Math.max(face[1], face[4], face[7]) < .05) continue;
      nearest = Math.min(nearest, apart(eye, face));
    }
    assert.ok(nearest > .06, `${at}: ${nearest.toFixed(3)} from what stands there`);
    assert.ok(fromBody(app.replayPoseAt(drive, t), setting.scale, eye) > .07, `${at}: in the car`);
    const other = chased ? app.replayChaserAt(drive, t, setting.scale) : setting.parked;
    if (other && kind !== 'high') assert.ok(fromBody(other, setting.scale, eye) > .15, `${at}: in the second car`);
  });
});

test('the car is in the picture nearly all the time, and where it is still to come it comes soon', () => {
  for (const { name, drive, setting, shots } of places) for (const aspect of [16 / 9, 2.17, 1.5]) {
    let shown = 0, all = 0;
    for (const shot of shots) {
      let gone = 0, longest = 0;
      for (let t = shot.start; t < shot.start + shot.length; t += .05) {
        const pose = app.replayPoseAt(drive, t), view = app.replayCinemaAt(drive, shots, t);
        // Close to the car its nose or its tail is what is seen.
        const there = [-.45, 0, .45].some(along => inPicture(view, aspect, [pose.x + Math.cos(pose.heading) * along * setting.scale, .2 * setting.scale, pose.z + Math.sin(pose.heading) * along * setting.scale]));
        all++;
        if (there) { shown++; gone = 0; } else longest = Math.max(longest, gone += .05);
      }
      assert.ok(longest <= (shot.kind === 'sight' ? 1.5 : .3), `${name} at ${aspect.toFixed(2)}: no car for ${longest.toFixed(2)} in ${shot.kind}`);
      assert.ok(gone <= (shot === shots.at(-1) ? .9 : .65), `${name} at ${aspect.toFixed(2)}: the car left ${shot.kind} ${gone.toFixed(2)} before its end`);
    }
    assert.ok(shown / all > .85, `${name}: ${shown / all}`);
  }
});

test('a place to stand before a sight is taken only where the car comes in soon, and is not long gone at the end', () => {
  let taken = 0;
  for (const { name, drive, room, place, setting } of places.filter(({ chased }) => !chased)) for (const start of [0, 1.5, 3, 4.5, 6, 7.5, 9]) {
    const moments = Array.from({ length: 35 }, (_, i) => ({ time: start + i / 10, pose: app.replayPoseAt(drive, start + i / 10), hung: [], others: [] }));
    const set = { course: drive, room, standing: place.standing, sights: place.sights, boards: place.boards, scale: setting.scale, start, length: 3.4, last: true };
    for (const shot of app.replayCinemaPlaces.sight(moments, set)) {
      if (app.judgeReplayCinema('sight', shot, moments, set) === null) continue;
      const there = moments.map(({ time, pose }) => inPicture(app.replayCinemaAt(drive, [{ kind: 'sight', start, length: 3.4, span: 3.4, ...shot }], time), 2.17, [pose.x, .2 * setting.scale, pose.z]));
      taken++;
      assert.ok(there.includes(true) && there.indexOf(true) <= 15, `${name} from ${start}: comes after ${there.indexOf(true) / 10}`);
      assert.ok(there.length - 1 - there.lastIndexOf(true) <= 9, `${name} from ${start}: gone since ${there.lastIndexOf(true) / 10}`);
    }
  }
  assert.ok(taken > 50, String(taken));
});

test('a camera is tipped over by a few degrees at most, does not spin, and what it stands before is whole', () => {
  let most = 0;
  for (const { name, drive, place, shots } of places) for (const shot of shots) {
    for (let t = shot.start + .1 + 1e-6; t < shot.start + shot.length; t += .1) {
      const view = app.replayCinemaAt(drive, shots, t), before = app.replayCinemaAt(drive, shots, t - .1), at = `${name}: ${shot.kind} at ${t.toFixed(1)}`;
      most = Math.max(most, Math.abs(view.tilt));
      assert.equal(view.tilt, before.tilt);
      if (['sight', 'over'].includes(shot.kind)) assert.ok(Math.hypot(...view.eye.map((value, k) => value - before.eye[k])) < .03 && Math.abs(view.yaw - before.yaw) < .01, at);
      if (['low', 'curb', 'corner', 'bend', 'tele', 'crane'].includes(shot.kind)) assert.ok(Math.abs(Math.atan2(Math.sin(view.yaw - before.yaw), Math.cos(view.yaw - before.yaw))) < .5, at);
    }
    if (shot.kind === 'sight' && shot.whole) for (const aspect of [16 / 9, 2.17, 1.5])
      assert.ok(shot.whole.every(corner => inPicture(app.replayCinemaAt(drive, shots, shot.start), aspect, [...corner])), `${name}: cut at ${aspect}`);
    assert.ok(place.sights.length > 0);
  }
  assert.ok(most > .15 && most < 12 * Math.PI / 180, String(most));
});

test('the same moment is the same picture, whichever way the drive was wound', () => {
  for (const { drive, room, place, setting, shots } of places.filter(({ name }) => name.startsWith('eight'))) {
    const told = t => JSON.stringify(app.replayCinemaAt(drive, shots, t)), times = Array.from({ length: 60 }, (_, i) => i * .39), ahead = times.map(told);
    assert.deepEqual([...times].reverse().map(told).reverse(), ahead);
    assert.equal(JSON.stringify(app.planReplayCinema(drive, room, place, setting)), JSON.stringify(shots));
  }
});

for (const [design, { above }] of Object.entries(app.replayRacingDesigns)) test(`close to the body every logo is whole or out of the picture, on every car and from both sides: ${design}`, () => {
  const on = { side: [0, 1, 2, 1], top: [0, 2, 1, 1], over: [0, 2, 1, 1], nose: [2, 1, 0, 1], tail: [2, 1, 0, -1] };
  const normals = { side: [0, 0, 1], top: [0, 1, 0], over: [0, 1, 0], nose: [1, 0, 0], tail: [-1, 0, 0] };
  let counted = 0, whole = 0;
  const bad = [];
  for (const type of Object.keys(app.replayCarTypes)) for (const kit of ['own', 'aero']) {
    const model = app.replayCarOf(type, kit, 'own'), body = app.readLiveryMesh(model), { logos } = app.planRacingLogos(model, null, above), marks = [];
    // The place on the body that a logo is thrown on from outside.
    const reach = (way, x, y) => {
      const [u, v, d, s] = on[way];
      let best = -Infinity;
      for (const { corners: [a, b, c] } of body) {
        if (x < Math.min(a[u], b[u], c[u]) || x > Math.max(a[u], b[u], c[u])) continue;
        const area = (b[u] - a[u]) * (c[v] - a[v]) - (c[u] - a[u]) * (b[v] - a[v]);
        if (Math.abs(area) < 1e-9) continue;
        const p = ((x - a[u]) * (c[v] - a[v]) - (c[u] - a[u]) * (y - a[v])) / area, q = ((b[u] - a[u]) * (y - a[v]) - (x - a[u]) * (b[v] - a[v])) / area;
        if (p >= -1e-6 && q >= -1e-6 && p + q <= 1 + 1e-6) best = Math.max(best, s * (a[d] + p * (b[d] - a[d]) + q * (c[d] - a[d])));
      }
      if (!Number.isFinite(best)) return null;
      const at = [0, 0, 0];
      at[u] = x; at[v] = y; at[d] = s * best;
      return at;
    };
    for (const logo of logos) {
      const [wide, tall] = Math.abs(Math.sin(logo.turn)) > .5 ? [logo.tall, logo.wide] : [logo.wide, logo.tall];
      const ends = [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]].map(([i, k]) => reach(logo.on, logo.x + i * wide * .48, logo.y + k * tall * .48)).filter(Boolean);
      if (ends.length < 3) continue;
      marks.push({ name: `${logo.on} ${logo.name}`, ends, normal: normals[logo.on] });
      if (logo.on === 'side') marks.push({ name: `far side ${logo.name}`, ends: ends.map(([x, y, z]) => [x, y, -z]), normal: [0, 0, -1] });
    }
    for (const kind of ['skim', 'tail']) for (const side of [1, -1]) for (const roll of [-.125, 0, .125]) for (const aspect of [1.4, 16 / 9, 2.17]) for (const drawn of [0, .5, 1]) {
      const mount = app.replayCinemaMounts[kind], eye = [mount.along, mount.up, mount.across * side], view = { eye, yaw: mount.yaw * side, pitch: mount.pitch, tilt: 0, lens: mount.lens[0] + (mount.lens[1] - mount.lens[0]) * drawn };
      const leaned = ([x, y, z]) => [x, (y - .1) * Math.cos(roll) - z * Math.sin(roll) + .1, z * Math.cos(roll) + (y - .1) * Math.sin(roll)];
      for (const { name, ends, normal } of marks) {
        const from = eye.map((value, k) => value - ends[0][k]);
        if ((from[0] * normal[0] + from[1] * normal[1] + from[2] * normal[2]) / Math.hypot(...from) < .12) continue;
        const inside = ends.filter(end => inPicture(view, aspect, leaned(end))).length;
        counted++;
        if (inside === ends.length) whole++;
        else if (inside) bad.push(`${type} ${kit} ${design}: ${name} from ${kind} ${side} rolled ${roll} at ${aspect.toFixed(2)}`);
      }
    }
  }
  assert.ok(counted > 1000 && whole > 150, `${counted} ${whole}`);
  assert.deepEqual(bad, []);
});

test('each place that a picture may be taken from is in the room and beside the car, and has the whole car in the picture', () => {
  const taken = {};
  for (const { name, drive, place, room, setting } of places.filter(({ chased }) => !chased)) for (const kind of ['tele', 'low', 'curb', 'corner', 'bend', 'crane']) for (const start of [0, 4, 8]) {
    const length = 3, moments = Array.from({ length: length * 10 + 1 }, (_, i) => ({ time: start + i / 10, pose: app.replayPoseAt(drive, start + i / 10), hung: [], others: [] }));
    const set = { course: drive, room, standing: place.standing, sights: place.sights, boards: place.boards, scale: setting.scale, start, length, last: true };
    for (const shot of app.replayCinemaPlaces[kind](moments, set)) {
      const judged = app.judgeReplayCinema(kind, shot, moments, set);
      if (!judged) continue;
      taken[kind] = (taken[kind] ?? 0) + 1;
      for (let t = start; t <= judged.until + 1e-6; t += .3) {
        const view = app.replayCinemaAt(drive, [{ kind, start, length, span: length, ...shot }], t), { eye } = view, pose = app.replayPoseAt(drive, t), at = `${name}: ${kind} at ${t.toFixed(1)}`;
        assert.ok(eye[0] > room.left + .45 && eye[0] < room.right - .45 && eye[2] > room.far + .45 && eye[2] < room.close - .45, at);
        assert.ok(fromBody(pose, setting.scale, eye) > .2, at);
        const later = app.replayCinemaAt(drive, [{ kind, start, length, span: length, ...shot }], t + .1).yaw - view.yaw;
        if (t + .1 <= judged.until) assert.ok(Math.abs(Math.atan2(Math.sin(later), Math.cos(later))) < .46, `${at}: spins`);
        for (const along of [-.45, .45]) for (const across of [-.2, .2])
          assert.ok(inPicture({ ...view, tilt: 0 }, 2.17, [pose.x + (Math.cos(pose.heading) * along - Math.sin(pose.heading) * across) * setting.scale, .2 * setting.scale, pose.z + (Math.sin(pose.heading) * along + Math.cos(pose.heading) * across) * setting.scale]), `${at}: the car is cut`);
      }
    }
  }
  assert.equal(Object.keys(taken).length, 6, JSON.stringify(taken));
});

test('a place outside the room or in the car is none, and smoke that comes before the car ends its picture ahead of it', () => {
  const room = app.replayRoomAround(eight), from = { left: room.left, right: room.right, far: room.far, close: room.close };
  const moments = Array.from({ length: 31 }, (_, i) => ({ time: 2 + i / 10, pose: app.replayPoseAt(eight, 2 + i / 10), hung: [], others: [] }));
  const set = { course: eight, room, standing: null, sights: [], boards: [], scale: 1, start: 2, length: 3, last: false }, judge = (shot, over = {}, seen = moments) => app.judgeReplayCinema('corner', shot, seen, { ...set, ...over });
  const shot = app.replayCinemaPlaces.corner(moments, set).find(place => judge(place)?.until > 4.9), { eye } = shot;
  for (const [side, value] of Object.entries({ left: eye[0] - .4, right: eye[0] + .4, far: eye[2] - .4, close: eye[2] + .4 })) assert.equal(judge(shot, { room: { ...from, [side]: value } }), null, side);
  const { pose } = moments[12];
  assert.equal(judge({ ...shot, eye: [pose.x, .42, pose.z] }), null);
  // Nor is one that goes with the car set into its body.
  const [beside] = app.replayCinemaPlaces.skim(moments, set), ride = mount => app.judgeReplayCinema('skim', { ...beside, mount }, moments, set);
  assert.ok(ride(beside.mount));
  assert.equal(ride({ ...beside.mount, across: .2 }), null);
  // Nothing that hides the car passes before it, neither as the picture begins nor later: it is cut away from before that.
  let now = 0;
  const timed = moments.map(moment => ({ ...moment, get hung() { now = moment.time; return []; } })), passing = (from, to) => ({ at: () => false, between: () => now > from && now < to });
  assert.equal(judge(shot, { standing: { at: () => false, between: () => false } })?.until, judge(shot).until);
  assert.equal(judge(shot, { standing: passing(1.9, 2.1) }, timed), null);
  assert.equal(judge(shot, { standing: passing(3.5, 3.7) }, timed), null);
  // A thin one that hides a little of it is depth.
  let asked = 0;
  assert.equal(judge(shot, { standing: { at: () => false, between: () => asked++ % 6 === 0 && now > 3.5 && now < 4.1 } }, timed).until, judge(shot).until);
  assert.ok(judge(shot, { standing: passing(4.5, 5.1) }, timed).until < 4.61);
  const clouded = moments.map(moment => moment.time < 4.65 ? moment : { ...moment, hung: [.3, .5, .6].map(k => [eye[0] + (moment.pose.x - eye[0]) * k, eye[1] * (1 - k) + .2 * k, eye[2] + (moment.pose.z - eye[2]) * k, .6, .9]) });
  const { until } = judge(shot, {}, clouded);
  assert.ok(until > 4.4 && until < 4.75, String(until));
});

test('a picture that does not turn draws in slowly, and one way', () => {
  let counted = 0;
  for (const { name, drive, shots } of places) for (const shot of shots.filter(({ kind }) => ['skim', 'tail', 'over', 'sight'].includes(kind))) {
    const lenses = Array.from({ length: 21 }, (_, i) => app.replayCinemaAt(drive, shots, shot.start + (shot.length - .01) * i / 20).lens);
    counted++;
    lenses.slice(1).forEach((lens, i) => assert.ok(lens >= lenses[i] - 1e-9, `${name}: ${shot.kind} goes back`));
    const more = lenses.at(-1) / lenses[0];
    assert.ok(more > 1.02 && more < 1.22 && (more - 1) / shot.length < .08, `${name}: ${shot.kind} by ${more}`);
  }
  assert.ok(counted > 20, String(counted));
});

test('from far down the road the car grows as it comes', () => {
  let counted = 0;
  for (const { name, drive, shots } of places) for (const shot of shots.filter(({ kind }) => kind === 'tele')) {
    const size = t => { const view = app.replayCinemaAt(drive, shots, t), pose = app.replayPoseAt(drive, t); return view.lens / Math.hypot(pose.x - view.eye[0], view.eye[1], pose.z - view.eye[2]); };
    const sizes = Array.from({ length: 20 }, (_, i) => size(shot.start + (shot.length - .01) * i / 19));
    counted++;
    assert.ok(Math.max(...sizes) > sizes[0] * 1.3, `${name}: ${sizes[0]} to ${Math.max(...sizes)}`);
    assert.ok(app.replayCinemaAt(drive, shots, shot.start).lens > .95, `${name}: not a long lens`);
  }
  assert.ok(counted > 8, String(counted));
});

// The ends of the car and its edges, as a picture of the widest screen has them: how much of its width they take.
const widthInPicture = (view, pose, scale) => {
  const { camera } = app.aimedReplayCamera(null, ...view.eye, view.yaw, view.pitch, 0, 1), cos = Math.cos(pose.heading), sin = Math.sin(pose.heading);
  const ends = [[-.5, -.22], [-.5, .22], [.5, -.22], [.5, .22]].map(([along, across]) => camera(pose.x + (cos * along - sin * across) * scale, .2 * scale, pose.z + (sin * along + cos * across) * scale)).map(([across, , ahead]) => across / ahead * view.lens);
  return Math.max(...ends) - Math.min(...ends);
};
test('the car is large enough in a picture that turns after it, and from far down the road as soon as that begins', () => {
  let counted = 0;
  for (const { name, drive, shots, setting } of places) for (const shot of shots.filter(({ kind }) => ['tele', 'low', 'curb', 'corner', 'bend', 'crane'].includes(kind))) for (let t = shot.start; t < shot.start + shot.length - .05; t += .1) {
    const wide = widthInPicture(app.replayCinemaAt(drive, shots, t), app.replayPoseAt(drive, t), setting.scale), begins = t < shot.start + .7;
    assert.ok(wide > (begins ? shot.kind === 'tele' ? .16 : .11 : .075), `${name}: ${shot.kind} at ${t.toFixed(1)} has it ${wide.toFixed(3)} wide`);
    counted++;
  }
  assert.ok(counted > 500, String(counted));
});

test('where there is no other place than above the car, that is not cut to again and again', () => {
  const shots = app.planReplayCinema(eight, app.replayRoomAround(eight), { standing: { at: () => true, between: () => false } });
  assert.deepEqual([...shots].map(({ kind }) => kind), ['high', 'high']);
  assert.ok(shots[1].start > 19 && Math.abs(shots[0].length - shots[1].start) < 1e-6, String(shots[1].start));
});

test('no post and no wall hides the car as a picture begins, nor for long after that', () => {
  // Looked for in what stands there itself, and not in the grid that the cuts were settled with.
  const meets = ([ax, ay, az], [bx, by, bz], [px, py, pz, qx, qy, qz, rx, ry, rz]) => {
    const dx = bx - ax, dy = by - ay, dz = bz - az, ex = qx - px, ey = qy - py, ez = qz - pz, fx = rx - px, fy = ry - py, fz = rz - pz;
    const hx = dy * fz - dz * fy, hy = dz * fx - dx * fz, hz = dx * fy - dy * fx, det = ex * hx + ey * hy + ez * hz;
    if (Math.abs(det) < 1e-9) return false;
    const sx = ax - px, sy = ay - py, sz = az - pz, u = (sx * hx + sy * hy + sz * hz) / det;
    if (u < 0 || u > 1) return false;
    const gx = sy * ez - sz * ey, gy = sz * ex - sx * ez, gz = sx * ey - sy * ex, v = (dx * gx + dy * gy + dz * gz) / det, far = (fx * gx + fy * gy + fz * gz) / det;
    return v >= 0 && u + v <= 1 && far > 0 && far < 1;
  };
  let counted = 0;
  for (const { name, drive, shots, setting: { scale }, stood } of places.filter(({ chased, backdrop }) => !chased && ['road', 'dirt'].includes(backdrop))) {
    for (const shot of shots.filter(({ kind }) => ['tele', 'low', 'curb', 'corner', 'bend', 'crane'].includes(kind))) {
      let run = 0;
      for (let t = shot.start; t < shot.start + shot.length - .05; t += .1) {
        const { eye } = app.replayCinemaAt(drive, shots, t), pose = app.replayPoseAt(drive, t), cos = Math.cos(pose.heading), sin = Math.sin(pose.heading);
        const spots = [[-.4, -.17], [-.4, .17], [.4, -.17], [.4, .17]].map(([along, across]) => [pose.x + (cos * along - sin * across) * scale, .3 * scale, pose.z + (sin * along + cos * across) * scale]);
        const near = stood.filter(face => Math.min(face[0], face[3], face[6]) < Math.max(eye[0], pose.x) + .6 && Math.max(face[0], face[3], face[6]) > Math.min(eye[0], pose.x) - .6 && Math.min(face[2], face[5], face[8]) < Math.max(eye[2], pose.z) + .6 && Math.max(face[2], face[5], face[8]) > Math.min(eye[2], pose.z) - .6);
        const hid = spots.filter(spot => near.some(face => meets(eye, spot, face))).length;
        run = hid >= 3 ? run + 1 : 0;
        counted++;
        assert.ok(run < (t < shot.start + .7 ? 2 : 4), `${name}: ${shot.kind} at ${t.toFixed(1)} has ${hid} of 4 hidden`);
      }
    }
  }
  assert.ok(counted > 200, String(counted));
});

test('half a car behind a post is no picture, and smoke over its tail alone ends one', () => {
  const room = app.replayRoomAround(eight), moments = Array.from({ length: 31 }, (_, i) => ({ time: 2 + i / 10, pose: app.replayPoseAt(eight, 2 + i / 10), hung: [], others: [] }));
  const set = { course: eight, room, standing: null, sights: [], boards: [], scale: 1, start: 2, length: 3, last: false }, judge = (shot, over = {}, seen = moments) => app.judgeReplayCinema('corner', shot, seen, { ...set, ...over });
  const shot = app.replayCinemaPlaces.corner(moments, set).find(place => judge(place)?.until > 4.9), { eye } = shot;
  // Everything on the one side of the line to the car is hidden.
  let now;
  const timed = moments.map(moment => ({ ...moment, get hung() { now = moment.pose; return []; } }));
  const half = { at: () => false, between: (_eye, at) => (now.x - eye[0]) * (at[2] - eye[2]) - (now.z - eye[2]) * (at[0] - eye[0]) > 1e-6 };
  assert.equal(judge(shot, { standing: half }, timed), null);
  const tailed = moments.map(({ pose, ...moment }) => {
    const tail = [pose.x - Math.cos(pose.heading) * .45, .18, pose.z - Math.sin(pose.heading) * .45];
    return { ...moment, pose, hung: moment.time < 4.65 ? [] : [.75, .85, .9].map(k => [...eye.map((value, i) => value + (tail[i] - value) * k), .25, .9]) };
  });
  const { until } = judge(shot, {}, tailed);
  assert.ok(until > 4.4 && until < 4.75, String(until));
});

test('a near picture begins as the car lets go of its line', () => {
  // Nothing stands in the way here, so that only the drive settles the cuts.
  const shots = app.planReplayCinema(eight, app.replayRoomAround(eight), {}), slides = app.replaySlideStarts(eight), near = ['skim', 'low', 'tail', 'curb'];
  assert.ok(slides.length >= 3 && slides.length <= 12, slides.join());
  const met = shots.filter(({ kind, start }) => near.includes(kind) && slides.some(time => Math.abs(time - .25 - start) < .11));
  assert.ok(met.length >= 2, `${slides.map(time => time.toFixed(1))} / ${shots.map(({ kind, start }) => kind + start.toFixed(1))}`);
});

test('smoke does not hide the car for long', () => {
  const hidden = (puffs, { drive, shots, setting }) => {
    let longest = 0, all = 0, late = 0;
    for (const shot of shots.filter(({ kind }) => !['skim', 'tail', 'over', 'sight', 'high'].includes(kind))) {
      let run = 0;
      for (let t = shot.start; t < shot.start + shot.length - .01; t += .05) {
        const view = app.replayCinemaAt(drive, shots, t), pose = app.replayPoseAt(drive, t), { camera } = app.aimedReplayCamera(null, ...view.eye, view.yaw, view.pitch, 0, 1), to = camera(pose.x, .2 * setting.scale, pose.z), far = Math.hypot(...to);
        let clear = 1;
        // What is drawn is taken from the smoke itself, with the alpha it is drawn with, and as the lens has it.
        for (const { x, y, z, size, alpha } of app.replaySmokeAt(puffs, t, camera, setting.scale)) {
          const from = [x, y, z], along = from.reduce((sum, value, k) => sum + value * to[k], 0) / far;
          if (along < .3 || along > far - .2) continue;
          const beside = Math.hypot(...from.map((value, k) => value - to[k] / far * along));
          if (beside < size) clear *= 1 - Math.min(1, alpha) * (1 - beside / size);
        }
        run = clear < .5 ? run + .05 : 0;
        if (run) all++;
        longest = Math.max(longest, run);
      }
      if (run > .11) late++;
    }
    return { longest, all, late };
  };
  let planned = 0, blind = 0;
  for (const it of places.filter(({ chased }) => !chased)) {
    const told = hidden(it.setting.puffs, it);
    assert.ok(told.longest < .29, `${it.name}: ${told.longest}`);
    // It is cut away from before the smoke comes, and not in it: a picture or two of its edge are left.
    assert.equal(told.late, 0, it.name);
    planned += told.all;
    blind += hidden(it.setting.puffs, { ...it, shots: app.planReplayCinema(it.drive, it.room, it.place, { ...it.setting, puffs: null }) }).all;
  }
  assert.ok(planned < blind, `${planned} ${blind}`);
});

test('a name is not cut by the edge of a picture that stands still', () => {
  let counted = 0;
  for (const { name, drive, place, room, setting } of places.filter(({ chased }) => !chased)) {
    assert.ok(place.boards.length > 5, name);
    // Each place that such a picture may be taken from, and not only the ones that were chosen.
    for (const kind of ['over', 'sight']) for (const start of [0, 2, 4, 6, 8]) {
      const moments = Array.from({ length: 31 }, (_, i) => ({ time: start + i / 10, pose: app.replayPoseAt(drive, start + i / 10), hung: [], others: [] }));
      const set = { course: drive, room, standing: place.standing, sights: place.sights, boards: place.boards, scale: setting.scale, start, length: 3, last: false };
      for (const shot of app.replayCinemaPlaces[kind](moments, set)) {
        const judged = app.judgeReplayCinema(kind, shot, moments, set);
        if (!judged) continue;
        const view = app.replayCinemaAt(drive, [{ kind, start, length: 3, span: 3, ...shot }], start), { camera } = app.aimedReplayCamera(null, ...view.eye, view.yaw, view.pitch, 0, 1);
        for (const { corners, facing } of place.boards) {
          if ((view.eye[0] - corners[0][0]) * facing[0] + (view.eye[2] - corners[0][2]) * facing[1] < .3 * Math.hypot(...view.eye.map((value, k) => value - corners[0][k]))) continue;
          const at = corners.map(corner => camera(...corner));
          if (at.some(place => !place || place[2] < .05)) continue;
          const ends = [0, 1].map(k => at.map(place => place[k] / place[2] * view.lens * (k ? 2 * 2.17 : 2))), [wide, high] = ends.map(places => Math.max(0, Math.min(1, Math.max(...places)) - Math.max(-1, Math.min(...places))) / 2);
          counted++;
          if (ends.flat().some(value => Math.abs(value) > 1)) assert.ok(wide * high < .035, `${name}: ${kind} from ${start} cuts ${(wide * high).toFixed(3)}`);
        }
      }
    }
  }
  assert.ok(counted > 100, String(counted));
});

test('the cuts of the broadcast are the ones they were', () => {
  const orders = [circle, eight].map(drive => app.planReplayShots(drive).map(({ kind }) => kind).join());
  assert.deepEqual(orders, ['crane,lead,corner', 'crane,lead,corner,road,spin,ground,side']);
});
