import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from '../test-support/page-context.mjs';
import { readPageScripts } from '../test-support/page-scripts.mjs';

const app = runInNewContext(`${readPageScripts('replay-car-model.js', 'replay-car-types.js', 'replay-livery.js', 'replay-car-finish.js', 'replay-cabin-logos.js', 'replay-logos.js', 'replay-racing.js', 'replay-cabin.js', 'replay-car.js')}
({ fragment: replayCarFragmentShader, planRacingLogos, replayCarTypes, replayCarOf, replayCarWings, stuff: replayCarStuff, roundReplayBody, replayLamps, replayRaisedLamps, replayLidEdges, replayFolding, replayFoldingAt, replayCabinWheel,
  replayHandFree, planReplayHands, replayDriverPlans, replayDriverAt, replayCabinHandPart, replayCabinSwitchTip, replayCabinMoved, replayCabinFinger, replayCabinArm, replayCabinWrist, replayCabinBody, replaySwitching, buildReplayCabinHand, buildReplayCabinBrake, buildReplayCabinShift, buildReplayCabinWheel, replayCabinBrakePart, replayCabinShiftPart , replayCabinSwitches, buildReplayCabin, buildReplayCabinSwitchPlate, buildReplayCabinSwitchLever })`, { atob, btoa });
// The cars that fold their headlamps away, as they leave the works and with their kits, and the switch each has for them.
const folding = { fd3s: 'lever', sedan: 'dial', '180sx': 'button' }, models = Object.keys(folding).flatMap(name => [name, name + 'Stock']);
const bytes = text => Uint8Array.from(atob(text), letter => letter.charCodeAt(0)), { fd3s, fd3sStock } = app.replayCarTypes, near = (a, b, far) => Math.hypot(...a.map((value, i) => value - b[i])) < far;
const triangles = ({ indices }) => bytes(indices).length / 6;
const facesOf = ({ vertices, indices }) => {
  const data = bytes(vertices), view = new DataView(data.buffer), order = new Uint16Array(bytes(indices).buffer);
  return Array.from({ length: order.length / 3 }, (_, i) => [...order.slice(i * 3, i * 3 + 3)].map(index => ({
    at: [0, 2, 4].map(k => view.getInt16(index * 10 + k, true) / 40000), looks: [6, 7, 8].map(k => view.getInt8(index * 10 + k) / 127), kind: data[index * 10 + 9] })));
};
// Where a point of the lamps is while they are up by that share, as the page turns them.
const turned = ({ hinge: [along, up], up: most }, raised, [x, y, z]) => {
  const c = Math.cos(most * raised), s = Math.sin(most * raised);
  return [along + c * (x - along) - s * (y - up), up + s * (x - along) + c * (y - up), z];
};

test('only the FD3S, the AE86 and the 180SX have headlamps to fold away, with either kit and any wing, and with them up it is no heavier than any car may be', () => {
  for (const [name, model] of Object.entries(app.replayCarTypes)) assert.equal(Boolean(model.pods), models.includes(name), name);
  for (const name in folding) for (const kit of ['aero', 'stock']) for (const wing of app.replayCarWings) {
    const model = app.replayCarOf(name, kit, wing), { body, wheel, shaped, pods } = model;
    assert.equal(pods?.by ?? 'lever', folding[name], `${name} ${kit} ${wing}`);
    // The body itself has neither the lamps nor the dark well that they would leave.
    if (name !== 'fd3s') assert.ok(!facesOf(body).flat().some(({ kind, at }) => kind === app.stuff.headlight && at[0] > 0), `${name} ${kit} ${wing}`);
    const faces = app.roundReplayBody(bytes(body.vertices), new Uint16Array(bytes(body.indices).buffer), shaped).order.length / 3 + 4 * triangles(wheel) + 2 * triangles(pods);
    assert.ok(faces < 10000, `${name} ${kit} ${wing}: ${faces}`);
  }
});

test('folded away the lids of the FD3S lie in the bonnet, and up they stand over it with a lens that looks ahead', () => {
  for (const model of [fd3s, fd3sStock]) {
    const faces = facesOf(model.pods), { paint, bare, headlight } = app.stuff, skin = facesOf(model.body).flat().filter(({ kind, looks }) => kind === paint && looks[1] > .5).map(({ at }) => at);
    for (const corners of faces) {
      const [a, b, c] = corners.map(({ at }) => at), u = b.map((value, i) => value - a[i]), w = c.map((value, i) => value - a[i]), out = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      for (const { at, looks } of corners) {
        assert.ok(looks.reduce((sum, value, i) => sum + value * out[i], 0) > 0, `turned over at ${at}`);
        assert.ok(at[2] > .08 && at[2] < .17, 'it is the right one alone');
      }
    }
    const lid = faces.flat().filter(({ kind, looks }) => kind === bare && looks[1] > .6).map(({ at }) => at), lens = faces.flat().filter(({ kind }) => kind === headlight);
    assert.ok(lid.length > 8 && lens.length > 8);
    for (const at of lid) assert.ok(skin.some(point => near(point, at, .035)), `the lid lies off the car at ${at}`);
    // The lens is under the skin until it comes up, and then wholly over the edge of the hole it came out of.
    const edge = Math.min(...lid.map(([, y]) => y)), up = lens.map(({ at }) => turned(model.pods, 1, at));
    assert.ok(lens.every(({ at }) => at[1] < edge));
    assert.ok(up.every(([, y]) => y > .128), String(Math.min(...up.map(([, y]) => y))));
    const c = Math.cos(model.pods.up), s = Math.sin(model.pods.up);
    for (const { looks: [x, y] } of lens) assert.ok(c * x - s * y > .85, 'it looks ahead');
    // They turn on their rear edge, which stays where it lies.
    const rear = Math.min(...lid.map(([x]) => x));
    for (const at of lid.filter(([x]) => x < rear + .006)) assert.ok(near(turned(model.pods, 1, at), at, .009), `the rear edge leaves the bonnet at ${at}`);
    // It comes up about as far as on the real car: a hand's breadth.
    const top = Math.max(...lid.map(at => turned(model.pods, 1, at)[1]));
    assert.ok(top > .165 && top < .19, String(top));
  }
});

// How high the bonnet is at a place, from the faces of the body as they are seen from above.
const heightOn = (faces, x, z) => Math.max(-1, ...faces.map(corners => {
  const [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] = corners.map(({ at }) => at), area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
  const s = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / area, t = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / area;
  return s < 0 || t < 0 || s + t > 1 || !Number.isFinite(s + t) ? -1 : ay + s * (by - ay) + t * (cy - ay);
}));
test('folded away the lids of the AE86 and the 180SX lie in the bonnet, and up they stand as they always did', () => {
  for (const name of ['sedan', 'sedanStock', '180sx', '180sxStock']) {
    const model = app.replayCarTypes[name], faces = facesOf(model.pods), { bare, headlight } = app.stuff, skin = facesOf(model.body).filter(corners => corners[0].looks[1] > .5 && corners[0].at[0] > .3);
    const lid = faces.filter(corners => corners[0].kind === bare && corners[0].looks[1] > .9).flat().map(({ at }) => at), lens = faces.flat().filter(({ kind }) => kind === headlight);
    for (const { at } of faces.flat()) assert.ok(at[2] > .07 && at[2] < .17, `${name}: the right one alone`);
    // Nowhere under the skin, where it would be lost as it starts to move, and nowhere far over it.
    for (const [x, y, z] of lid) {
      const over = y - heightOn(skin, x, z);
      assert.ok(over > -.0005 && over < .014, `${name}: ${over.toFixed(4)} over the bonnet at ${x} ${z}`);
    }
    // The whole of it is over the hole that it leaves.
    const edges = app.replayLidEdges(model.lids[0]);
    for (const [x, , z] of lid) assert.ok([0, 1, 2, 3, 4].every(i => edges[i * 3] * x + edges[i * 3 + 1] * z + edges[i * 3 + 2] > -.003), `${name}: outside of its hole at ${x} ${z}`);
    assert.ok(lens.length && lens.every(({ at }) => at[1] < heightOn(skin, at[0], at[2])), `${name}: the lens is hidden`);
    // Where the lamps stood when they could not be folded away.
    const up = lens.map(({ at }) => turned(model.pods, 1, at)), [low, high] = name.startsWith('sedan') ? [.1655, .2005] : [.1570, .1820];
    assert.ok(Math.abs(Math.min(...up.map(([, y]) => y)) - low) < .0003 && Math.abs(Math.max(...up.map(([, y]) => y)) - high) < .0003, `${name}: the lens`);
    const c = Math.cos(model.pods.up), s = Math.sin(model.pods.up);
    for (const { looks: [x, y] } of lens) assert.ok(c * x - s * y > .98, `${name}: it looks ahead`);
  }
});

test('the lids are of what the bonnet round them is of: black in the black one of the AE86 with its kit, folded and up', () => {
  const { paint, bare, dark, trim } = app.stuff;
  for (const name of models) {
    const { body, pods, lids } = app.replayCarTypes[name], edges = app.replayLidEdges(lids[0]), wanted = name === 'sedan' ? dark : paint;
    const inside = (x, z) => [0, 1, 2, 3, 4].every(i => edges[i * 3] * x + edges[i * 3 + 1] * Math.abs(z) + edges[i * 3 + 2] >= 0);
    // The skin that lies there while they are folded away. What is laid over it is no more than the line round a lid.
    const over = facesOf(body).filter(corners => corners[0].kind !== trim && corners.every(({ at: [, y] }) => y > .1) && corners[0].looks[1] > .5 && inside(...[0, 2].map(k => corners.reduce((sum, { at }) => sum + at[k], 0) / 3)));
    assert.ok(over.length && over.every(corners => corners[0].kind === wanted), `${name}: ${over.map(corners => corners[0].kind)}`);
    const tops = facesOf(pods).filter(corners => corners[0].looks[1] > .6);
    assert.ok(tops.length && tops.every(corners => corners[0].kind === (wanted === dark ? dark : bare)), `${name}: ${tops.map(corners => corners[0].kind)}`);
  }
  // In a picture that covers the car all of a raised lamp goes on with the bonnet, its housing too: it has no side of its own there.
  assert.match(app.fragment, /mix\(added && raised < 1\.5 \? side : top, over\.rgb/);
  assert.match(app.fragment, /if \(raised > 1\.5\) return pow\(top, vec3\(2\.2\)\);/);
  // The hole that they leave is one in either of them.
  assert.match(app.fragment, /raised > 1\.5 \|\| !\(is\(STUFF_PAINT\) \|\| is\(STUFF_DARK\)\)/);
});

test('the hole under a lid is as large as the lid, on both sides of the car', () => {
  for (const name of models) assert.equal(app.replayLidEdges(app.replayCarTypes[name].lids[0]).length, 15, name);
  const edges = app.replayLidEdges(fd3s.lids[0]), inside = (x, z) => [0, 1, 2, 3, 4].every(i => edges[i * 3] * x + edges[i * 3 + 1] * Math.abs(z) + edges[i * 3 + 2] >= 0);
  assert.equal(edges.length, 15);
  for (const [x, z] of [[.41, .127], [.366, .13], [.445, .115], [.41, -.127]]) assert.ok(inside(x, z), `${x} ${z}`);
  for (const [x, z] of [[.41, .092], [.41, .165], [.355, .13], [.46, .115], [.41, 0], [0, 0]]) assert.ok(!inside(x, z), `${x} ${z}`);
});

test('the light comes from the small lamps until the large ones are up, and then from those', () => {
  const folded = app.replayLamps(bytes(fd3s.body.vertices), fd3s.positionScale), at = raised => app.replayRaisedLamps(folded, fd3s, raised);
  assert.equal(at(0), folded);
  assert.equal(app.replayRaisedLamps(folded, app.replayCarTypes.supra, 1), folded);
  const lens = facesOf(fd3s.pods).flat().filter(({ kind }) => kind === app.stuff.headlight).map(({ at }) => turned(fd3s.pods, 1, at));
  const middle = [0, 1, 2].map(i => (Math.min(...lens.map(point => point[i])) + Math.max(...lens.map(point => point[i]))) / 2);
  assert.ok(near(at(1).head, middle, .008), `${at(1).head} ${middle}`);
  assert.ok(at(1).head[1] > folded.head[1] + .03);
  assert.equal(at(1).tail, folded.tail);
  let before = folded.head[1];
  for (let raised = .1; raised < 1.01; raised += .1) { const [, y] = at(raised).head; assert.ok(y > before - .004); before = y; }
});

test('a car without other lamps ahead is dark there while they are folded away, and its tail lamps shine as ever', () => {
  for (const name of ['sedan', 'sedanStock', '180sx', '180sxStock']) {
    const model = app.replayCarTypes[name], own = app.replayLamps(bytes(model.body.vertices), model.positionScale), at = raised => app.replayRaisedLamps(own, model, raised);
    assert.equal(own.lit, false, name);
    assert.deepEqual([0, .25, 1].map(raised => at(raised).bright), [0, .25, 1], name);
    assert.equal(at(0).tail, own.tail);
    const lens = facesOf(model.pods).flat().filter(({ kind }) => kind === app.stuff.headlight).map(({ at }) => turned(model.pods, 1, at)), middle = [0, 1, 2].map(i => (Math.min(...lens.map(point => point[i])) + Math.max(...lens.map(point => point[i]))) / 2);
    assert.ok(near(at(1).head, middle, .004), `${name}: ${at(1).head} ${middle}`);
  }
  // The small lamps of the FD3S are there all the time.
  const own = app.replayLamps(bytes(fd3s.body.vertices), fd3s.positionScale);
  for (const raised of [0, .5, 1]) assert.equal(app.replayRaisedLamps(own, fd3s, raised).bright, undefined);
});

test('no logo of the racing liveries stands behind the lamps of the AE86 and the 180SX when they come up', () => {
  for (const name of ['sedan', '180sx']) for (const kit of ['aero', 'stock']) {
    const model = app.replayCarOf(name, kit, 'own'), on = model => app.planRacingLogos(model).logos.filter(({ on, x, y }) => on === 'top' && x > .33 && Math.abs(y) > .06);
    assert.equal(on(model).length, 0, `${name} ${kit}`);
    // Without regard to the lamps there would be two.
    assert.equal(on({ ...model, pods: { ...model.pods, hides: false } }).length, 2, `${name} ${kit}`);
  }
});

test('the driver reaches for the switch first, the lamps move after that, and the hand comes back', () => {
  const { reach, flip } = app.replayFolding;
  for (const [from, to] of [[0, 1], [1, 0]]) {
    const at = since => app.replayFoldingAt(since, from, to, true);
    assert.deepEqual([at(0).raised, at(0).press, at(0).flip, at(0).over], [from, 0, from, false]);
    assert.equal(at(reach).raised, from);
    assert.equal(at(reach).press, 1);
    assert.deepEqual([at(reach + flip).flip, at(reach + flip).press], [to, 1]);
    assert.deepEqual([at(3).raised, at(3).press, at(3).over], [to, 0, true]);
    let before = at(0);
    for (let since = 0; since < 2; since += 1 / 60) {
      const now = at(since);
      assert.ok(Math.abs(now.raised - before.raised) < .05 && Math.abs(now.press - before.press) < .08, `a jump at ${since}`);
      assert.ok((now.raised - before.raised) * (to - from) >= 0);
      before = now;
    }
    // Set on the pit mat nobody reaches for anything.
    assert.equal(app.replayFoldingAt(.3, from, to, false).press, 0);
    assert.notEqual(app.replayFoldingAt(.3, from, to, false).raised, from);
  }
});

test('the finger meets the switch, from under it to push it up and from over it to push it down, within reach of the arm', () => {
  const { from, way, long } = app.replayCabinFinger, end = from.map((value, i) => value + way[i] * long), rest = { angle: -94 * Math.PI / 180, off: 0 };
  for (const flip of [0, .5, 1]) for (const rising of [true, false]) {
    const part = app.replayCabinHandPart(-1, { ...rest, press: 1, flip, rising: Number(rising) }), tip = app.replayCabinMoved(part, end), lever = app.replayCabinSwitchTip(flip);
    assert.ok(near(tip, lever, .006), `${tip} ${lever}`);
    assert.ok((lever[1] - tip[1]) * (rising ? 1 : -1) > .002);
  }
  assert.ok(app.replayCabinSwitchTip(1)[1] > app.replayCabinSwitchTip(0)[1] + .005);
  let before;
  for (let press = 0; press <= 1.001; press += .05) {
    const part = app.replayCabinHandPart(-1, { ...rest, press, flip: 0 }), [, wrist] = app.replayCabinWrist(-1, part), body = app.replayCabinBody([[-1, wrist]]), { shoulder } = app.replayCabinArm(-1, wrist, body);
    assert.ok(Math.hypot(...wrist.map((value, i) => value - shoulder[i])) < .1295, `the arm is too short at ${press}`);
    if (before) assert.ok(near(wrist, before, .012), `the hand jumps at ${press}`);
    before = wrist;
    // It goes by the wheel outside its rim.
    const palm = part.slice(12, 15), { at, radius } = app.replayCabinWheel;
    assert.ok(press < .5 || Math.hypot(palm[1] - at[1], palm[2] - at[2]) > radius + .008, `through the wheel at ${press}`);
  }
  // The hand that points has the corners of the one that holds, so that one goes over into the other.
  const [holds, points] = [false, true].map(pointing => app.buildReplayCabinHand(pointing));
  assert.deepEqual([points.values.length, points.order.length], [holds.values.length, holds.order.length]);
  // Who does not press sits as ever, and the other hand stays on the wheel.
  const driver = { hands: { left: rest, right: { angle: 1, off: 0 } } };
  assert.equal(app.replaySwitching(driver, { flip: 1 }).hands.left, rest);
  assert.equal(app.replaySwitching(driver, { press: .5 }).hands.right, driver.hands.right);
  assert.equal(app.replaySwitching(driver, { press: .5 }).hands.left.press, .5);
  for (const name of ['dial', 'button']) {
    assert.equal(app.replaySwitching(driver, { press: .5 }, name).hands.left, rest);
    assert.deepEqual([app.replaySwitching(driver, { press: .5 }, name).hands.right.press, app.replaySwitching(driver, { press: .5 }, name).hands.right.at], [.5, name]);
  }
});

test('the driver waits for the switch until the left hand is off the levers, and never for long', () => {
  const points = [], plan = app.planReplayHands(() => 0, 0, 8, [{ from: 2, to: 2.5 }]);
  app.replayDriverPlans.set(points, plan);
  const wait = time => app.replayHandFree({ points }, time, 1.07);
  assert.equal(wait(4), 0);
  for (const time of [1.9, 2.1, 2.4]) {
    const free = wait(time);
    assert.ok(free > 0 && free <= 1.21, `${time}: ${free}`);
    for (let i = 0; i <= 8; i++) assert.ok(app.replayDriverAt(plan, time + free + 1.07 * i / 8).hands.left.lever < .03, `at a lever ${free} after ${time}`);
  }
});

// The faces of a mesh of the cabin where a part puts them, and how many of two such meshes go through each other.
const placed = ({ values, order, stride }, part) => Array.from({ length: order.length / 3 }, (_, i) => {
  const corners = [0, 1, 2].map(k => app.replayCabinMoved(part, values.slice(order[i * 3 + k] * stride, order[i * 3 + k] * stride + 3)));
  return { corners, low: [0, 1, 2].map(k => Math.min(...corners.map(at => at[k]))), high: [0, 1, 2].map(k => Math.max(...corners.map(at => at[k]))) };
});
const minus = (a, b) => a.map((value, i) => value - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const pierces = (from, to, [a, b, c]) => {
  const way = minus(to, from), u = minus(b, a), v = minus(c, a), h = cross(way, v), size = dot(u, h);
  if (Math.abs(size) < 1e-15) return false;
  const off = minus(from, a), p = dot(off, h) / size, q = cross(off, u), r = dot(way, q) / size, t = dot(v, q) / size;
  return p >= 0 && r >= 0 && p + r <= 1 && t >= 0 && t <= 1;
};
const crossings = (one, other) => one.reduce((sum, a) => sum + other.filter(b => [0, 1, 2].every(k => a.low[k] <= b.high[k] && b.low[k] <= a.high[k])
  && [0, 1, 2].some(i => pierces(a.corners[i], a.corners[(i + 1) % 3], b.corners) || pierces(b.corners[i], b.corners[(i + 1) % 3], a.corners))).length, 0);

test('the hand goes to the switch and back past the handbrake, the shift lever and the wheel, and through none of them', () => {
  const points = app.buildReplayCabinHand(true), { side, up, out, at } = app.replayCabinWheel, wheel = placed(app.buildReplayCabinWheel(), [...side, 0, ...up, 0, ...out, 0, ...at, 1]);
  const levers = { ...Object.fromEntries([0, .5, 1].map(pull => [`the handbrake pulled ${pull}`, placed(app.buildReplayCabinBrake(), app.replayCabinBrakePart(pull))])),
    ...Object.fromEntries([-1, 0, 1].map(gear => [`the shift lever at ${gear}`, placed(app.buildReplayCabinShift(), app.replayCabinShiftPart(gear))])) };
  // The two cross where the hand is on the bar, so that this would tell.
  assert.ok(crossings(placed(points, app.replayCabinHandPart(-1, { angle: -1.64, off: 0, lever: 1 })), levers['the handbrake pulled 0']) > 0);
  for (const flip of [0, .5, 1]) for (const rising of [0, .5, 1]) for (let press = 0; press < 1.01; press += .1) {
    const hand = placed(points, app.replayCabinHandPart(-1, { angle: -1.64, off: 0, press, flip, rising })), when = `press ${press.toFixed(1)}, flip ${flip}, rising ${rising}`;
    for (const [name, lever] of Object.entries(levers)) assert.equal(crossings(hand, lever), 0, `${name}: ${when}`);
    // At first it still holds the rim.
    if (press > .25) assert.equal(crossings(hand, wheel), 0, `the wheel: ${when}`);
  }
});

test('the right hand turns the dial of the AE86 and presses the button of the 180SX, past the wheel and within reach', () => {
  const points = app.buildReplayCabinHand(true), { side, up, out, at: middle } = app.replayCabinWheel, wheel = placed(app.buildReplayCabinWheel(), [...side, 0, ...up, 0, ...out, 0, ...middle, 1]), cabin = placed(app.buildReplayCabin(), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]).filter(({ low, high }) => high[0] > .02 && high[1] > .11 && high[2] > .09 && low[1] < .26);
  const { from, way, long } = app.replayCabinFinger, end = from.map((value, i) => value + way[i] * long);
  for (const name of ['dial', 'button']) {
    const { at: place } = app.replayCabinSwitches[name], tip = flip => app.replayCabinSwitchTip(flip, name);
    assert.ok(place[2] > middle[2] + app.replayCabinWheel.radius, `${name}: right of the wheel`);
    // A dial goes round to the right, and a button in.
    if (name === 'dial') assert.ok(tip(1)[2] > tip(0)[2] + .003 && tip(1)[1] < tip(0)[1]); else assert.ok(tip(1)[0] > tip(0)[0] + .001 && tip(.5)[0] > tip(0)[0] + .001);
    for (const angle of [1.1, 1.64]) for (const flip of [0, .5, 1]) for (const rising of [0, .5, 1]) {
      let before;
      for (let press = 0; press < 1.01; press += .1) {
        const part = app.replayCabinHandPart(1, { angle, off: 0, press, flip, rising, at: name }), hand = placed(points, part), when = `${name}: press ${press.toFixed(2)}, flip ${flip}, rising ${rising}, from ${angle}`;
        // At first it still holds the rim.
        if (press > .25) assert.equal(crossings(hand, wheel), 0, `the wheel: ${when}`);
        assert.equal(crossings(hand, cabin), 0, `the cabin: ${when}`);
        const [, wrist] = app.replayCabinWrist(1, part), { shoulder } = app.replayCabinArm(1, wrist, app.replayCabinBody([[1, wrist]]));
        assert.ok(Math.hypot(...minus(wrist, shoulder)) < .1295, `the arm is too short: ${when}`);
        if (before) assert.ok(near(wrist, before, .024), `the hand jumps: ${when}`);
        before = wrist;
        if (press > .99 && rising !== .5) {
          const gap = minus(app.replayCabinMoved(part, end), tip(flip)), pushes = name === 'dial' ? gap[2] * (rising ? -1 : 1) : 1;
          assert.ok(Math.hypot(...gap) < .006 && pushes > .002, `${when}: ${gap}`);
        }
      }
    }
  }
  // From the top of the rim, or from across it, the hand comes round before the wheel and not through it.
  for (const angle of [-.5, 0, .35]) for (let press = .2; press < 1.01; press += .1) {
    assert.equal(crossings(placed(points, app.replayCabinHandPart(1, { angle, off: 0, press, flip: 0, rising: 1, at: 'button' })), wheel), 0, `from ${angle}: press ${press.toFixed(1)}`);
  }
  // Every car that has such lamps has a switch of that name.
  for (const name of Object.values(folding)) assert.ok(app.replayCabinSwitches[name], name);
});

test('asked again at any moment, the hand, the switch and the lamps go on from where they are', () => {
  for (const at of Object.values(folding)) {
    const { side } = app.replayCabinSwitches[at], rest = { angle: 1.64 * side, off: 0, at }, step = 1 / 60, handAt = moment => app.replayCabinHandPart(side, { ...rest, ...moment });
    const apart = (a, b) => Math.max(...[[0, 0, 0], [.02, 0, 0], [0, 0, .02]].map(place => Math.hypot(...minus(app.replayCabinMoved(handAt(a), place), app.replayCabinMoved(handAt(b), place)))));
    const smooth = (a, b, when) => {
      assert.ok(apart(a, b) < (at === 'lever' ? .0072 : .0105), `${at}: the hand jumps ${apart(a, b).toFixed(4)} ${when}`);
      assert.ok(Math.abs(a.flip - b.flip) < .25, `the switch jumps ${when}`);
      assert.ok(Math.abs(a.raised - b.raised) < .05, `the lamps jump ${when}`);
    };
    for (const to of [1, 0]) for (const again of [.1, .2, .3, .39, .45, .5, .55, .62, .7, .85, 1]) for (const third of [.05, .3, .5, 2]) {
      const asked = [[0, 1 - to, to, {}]];
      let now = app.replayFoldingAt(0, 1 - to, to, true), aim = to;
      for (const long of [again, third, 3]) {
        const [, from, goal, then] = asked.at(-1);
        let since = 0;
        for (; since < long; since += step) { const next = app.replayFoldingAt(since, from, goal, true, then); smooth(now, next, `${since.toFixed(2)} after ask ${asked.length} (${again}, ${third}) to ${to}`); now = next; }
        if (long === 3) assert.deepEqual([now.raised, now.flip, now.press, now.over], [goal, goal, 0, true]);
        aim = 1 - aim;
        asked.push([since, now.raised, aim, now.press ? now : {}]);
      }
    }
  }
  // Before the switch is touched there is nothing to undo: the hand turns back.
  const turned = app.replayFoldingAt(.3, 0, 0, true, app.replayFoldingAt(.2, 0, 1, true));
  assert.ok(turned.press < .3 && turned.raised === 0 && turned.flip === 0);
});
