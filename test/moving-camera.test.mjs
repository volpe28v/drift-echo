import assert from 'node:assert/strict';
import test from 'node:test';
import { readPageScripts } from '../test-support/page-scripts.mjs';

// Read as the page reads it: inside a vm the same sums take eight times as long.
const movingCamera = (0, eval)(`(() => { ${readPageScripts('auto-director.js', 'moving-camera.js')}\n; return movingCamera; })()`);
const W = 216, H = 384, rate = 30;

// A speckled floor, the same wherever it is looked at from.
const cells = Float32Array.from({ length: 256 * 256 }, (_, i) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); });
function speckle(x, y) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, at = (a, b) => cells[((b & 255) << 8) | (a & 255)];
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
}
// The floor is measured in distances from the camera to it. The car circles on it, turned across its way.
const carLength = .12, tilt = 50;
const carAt = i => ({ x: Math.cos(i / 14) * .15, y: Math.sin(i / 14) * .2, turn: i / 14 + Math.PI / 2 + .8 });
const floorAt = (i, moves) => {
  const a = moves ? Math.sin(i / 25) * .2 : 0, x = moves ? Math.sin(i / 18) * .08 : 0, y = moves ? Math.cos(i / 22) * .08 - .04 : 0;
  return movingCamera.multiply(movingCamera.floorSeen(W, H, tilt, 0), [Math.cos(a), -Math.sin(a), x, Math.sin(a), Math.cos(a), y, 0, 0, 1]);
};
function film(i, moves) {
  const p = new Uint8ClampedArray(W * H * 4), back = movingCamera.invert(floorAt(i, moves)), car = carAt(i), on = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    movingCamera.apply(back, x + .5, y + .5, on);
    const dx = on[0] - car.x, dy = on[1] - car.y;
    const u = dx * Math.cos(car.turn) + dy * Math.sin(car.turn), v = dy * Math.cos(car.turn) - dx * Math.sin(car.turn), along = Math.abs(u), across = Math.abs(v);
    const o = (y * W + x) * 4, inside = along < carLength / 2 && across < carLength / 4;
    const light = 60 + 70 * speckle(on[0] * 14, on[1] * 14) + 50 * speckle(on[0] * 37 + 9, on[1] * 37);
    const body = inside && speckle(u * 60 + 90, v * 60 + 90) > .5;
    p[o] = inside ? 225 : light; p[o + 1] = inside ? body ? 220 : 30 : light; p[o + 2] = inside ? body ? 60 : 30 : light; p[o + 3] = 255;
  }
  return { W, H, p };
}
const count = 90, moving = Array.from({ length: count }, (_, i) => film(i, true));
const inPicture = (i, moves = true) => { const { x, y } = carAt(i); return movingCamera.apply(floorAt(i, moves), x, y); };
const reader = movingCamera.createReader(rate);
for (const picture of moving) reader.add(picture);
const read = reader.finish();

test('the floor is followed from picture to picture while the camera turns and a car drives over it', () => {
  assert.equal(read.steps.length, count);
  assert.equal(read.lost, 0);
  let way = movingCamera.identity;
  for (let i = 1; i < count; i++) way = movingCamera.multiply(read.steps[i], way);
  // A speck of the floor is where the whole way says it went.
  for (const [x, y] of [[0, 0], [.2, .15], [-.2, .1]]) {
    const from = movingCamera.apply(floorAt(0, true), x, y), to = movingCamera.apply(floorAt(count - 1, true), x, y);
    const said = movingCamera.apply(way, from[0], from[1]);
    assert.ok(Math.hypot(said[0] - to[0], said[1] - to[1]) < 5, `${said} ${to}`);
  }
});

test('the car is followed from any moment of the video, and its smoke stays where it was raised', () => {
  for (const index of [12, 45, 75]) {
    const [x, y] = inPicture(index), start = movingCamera.findNear(read.maps[index], x, y, 40);
    assert.ok(start && Math.hypot(start.x - x, start.y - y) < 8);
    const level = movingCamera.levelFloor(read, index, start, W, H);
    assert.ok(level.count > count * .85, `${index}: ${level.count}`);
    level.found.forEach((at, i) => {
      const [cx, cy] = inPicture(i);
      assert.ok(Math.hypot(at.picture.x - cx, at.picture.y - cy) < 16, `${index} ${i}`);
    });
    const drive = movingCamera.smoothDrive(level.found, count, rate, level.length);
    const puffs = movingCamera.raiseSmoke(drive, level.length, { amount: 1, startAngle: 14, dust: false, variants: 8 });
    assert.ok(puffs.length > 20);
    // Between two moments the smoke goes with the floor in the picture, not with the car.
    const puff = puffs.find(({ t }) => t > 1 && t < 1.5), toPicture = i => movingCamera.invert(level.floors[i]);
    const a = Math.ceil(puff.t * rate) + 2, seen = i => movingCamera.smokeInPicture([puff], i / rate, toPicture(i), level.length)[0];
    const back = i => { const s = seen(i); return movingCamera.apply(movingCamera.invert(floorAt(i, true)), s.x, s.y); };
    const p = back(a), q = back(a + 12);
    const drove = Math.hypot(carAt(a + 12).x - carAt(a).x, carAt(a + 12).y - carAt(a).y);
    assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) < drove * .5, `${p} ${q} ${drove}`);
  }
});

test('a tap tells a camera that moves from one that stands still, and finds the car', () => {
  const look = moves => movingCamera.lookAround([38, 40, 42, 44, 46, 48, 50].map(i => moves ? moving[i] : film(i, false)), 3);
  const still = look(false), went = look(true), [x, y] = inPicture(44);
  assert.ok(still.went < .01, String(still.went));
  assert.ok(went.went > .025, String(went.went));
  const early = movingCamera.lookAround([0, 2, 4, 6, 8, 10, 12].map(i => moving[i]), 0), at = inPicture(0);
  const first = movingCamera.findTapped(early.map, at[0], at[1]);
  assert.ok(first && Math.hypot(first.x - at[0], first.y - at[1]) < 8);
  const car = movingCamera.findTapped(went.map, x + 5, y - 4);
  assert.ok(car && Math.hypot(car.x - x, car.y - y) < 8);
  assert.equal(movingCamera.findTapped(went.map, W * .1, H * .95), null);
});

test('pictures that cannot be read do not lose the car', () => {
  const gaps = movingCamera.createReader(rate);
  moving.forEach((picture, i) => gaps.add(i % 10 === 3 ? null : picture));
  const film = gaps.finish(), [x, y] = inPicture(45);
  assert.equal(film.steps.length, count);
  const level = movingCamera.levelFloor(film, 45, movingCamera.findNear(film.maps[45], x, y, 40), W, H);
  assert.ok(level.count > count * .7, String(level.count));
});
