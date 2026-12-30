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

test('the car is followed from any moment of the video, and its smoke stays where it was raised', async () => {
  for (const index of [12, 45, 75]) {
    const [x, y] = inPicture(index), start = movingCamera.findNear(read.maps[index], x, y, 40);
    assert.ok(start && Math.hypot(start.x - x, start.y - y) < 8);
    const level = await movingCamera.levelFloor(read, index, start, W, H);
    assert.ok(level.count > count * .85, `${index}: ${level.count}`);
    level.found.forEach((at, i) => {
      const [cx, cy] = inPicture(i);
      assert.ok(Math.hypot(at.picture.x - cx, at.picture.y - cy) < 16, `${index} ${i}`);
    });
    const drive = movingCamera.smoothDrive(level.found, count, rate, level.length);
    // It is turned 46 degrees off its way all along.
    const slips = drive.filter(Boolean).map(at => at.slip).sort((a, b) => a - b);
    assert.ok(Math.abs(slips[slips.length >> 1] - 46) < 14, String(slips[slips.length >> 1]));
    const puffs = movingCamera.raiseSmoke(drive, level.length, { amount: 1, startAngle: 14, dust: false, variants: 8 });
    assert.ok(puffs.length > 20);
    // Between two moments the smoke goes with the floor in the picture, not with the car.
    const puff = puffs.find(({ t }) => t > 1 && t < 1.5);
    const a = Math.ceil(puff.t * rate) + 2, seen = i => movingCamera.smokeInPicture([puff], i / rate, level.floors[i], level.length)[0];
    assert.ok(seen(a).alpha > .05);
    const back = i => { const s = seen(i); return movingCamera.apply(movingCamera.invert(floorAt(i, true)), s.x, s.y); };
    const p = back(a), q = back(a + 12);
    const drove = Math.hypot(carAt(a + 12).x - carAt(a).x, carAt(a + 12).y - carAt(a).y);
    assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) < drove * .5, `${p} ${q} ${drove}`);
  }
});

// Cars of a known size on a floor of a known tilt, as the maps of a video would show them, without making its pictures.
// `way` leads the camera over the floor, which is what the car does on it as well where it follows it.
function drawn(tilt, count, carAt, eyeAt, others = () => []) {
  const w = W / 2, h = H / 2, floorAt = i => {
    const { x, y } = eyeAt(i);
    return movingCamera.multiply(movingCamera.floorSeen(W, H, tilt, 0), [1, 0, -x, 0, 1, -y, 0, 0, 1]);
  };
  const steps = [], maps = [];
  for (let i = 0; i < count; i++) {
    steps.push(i ? movingCamera.multiply(floorAt(i), movingCamera.invert(floorAt(i - 1))) : movingCamera.identity);
    const moving = new Uint8Array(w * h);
    for (const { x, y, turn } of [carAt(i), ...others(i)]) {
      // A car stands on the floor: it looks smaller with its distance, but not flatter as the floor does.
      const [px, py, depth] = movingCamera.apply(movingCamera.floorSeen(W, H, tilt, 0), x - eyeAt(i).x, y - eyeAt(i).y), long = 34 / depth;
      if (!(depth > 0)) continue;
      for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
        const dx = u * 2 + 1 - px, dy = v * 2 + 1 - py, along = dx * Math.cos(turn) + dy * Math.sin(turn), across = dy * Math.cos(turn) - dx * Math.sin(turn);
        if (Math.abs(along) < long / 2 && Math.abs(across) < long / 4) moving[v * w + u] = 60;
      }
    }
    maps.push({ bits: movingCamera.pack(moving), w, h });
  }
  const at = i => movingCamera.apply(floorAt(i), carAt(i).x, carAt(i).y);
  return { steps, maps, at };
}
const follow = async (film, index, size = 34) => {
  const [x, y] = film.at(index);
  return movingCamera.levelFloor(film, index, movingCamera.findNear(film.maps[index], x, y, size), W, H);
};

test('the floor is leveled by the size of the car alone, far from where the looking starts', async () => {
  for (const tilt of [35, 68]) {
    const film = drawn(tilt, 120, i => ({ x: Math.sin(i / 9) * .2, y: Math.cos(i / 13) * .3, turn: i / 7 }), () => ({ x: 0, y: 0 }));
    const level = await follow(film, 40);
    assert.ok(Math.abs(level.tilt - tilt) < 6 && Math.abs(level.direction) < 8, `${tilt}: ${level.tilt} ${level.direction}`);
    // Where the camera looks at, the car is as long as its 34 dots are there.
    const long = 34 / (Math.max(W, H) * .9);
    assert.ok(level.length > long * .8 && level.length < long * 2.4, `${level.length} ${long}`);
  }
});

test('the car is followed on when the place it was chosen at has gone behind the camera', async () => {
  // It comes nearer and goes farther on the way, which tells how the floor lies.
  const drives = i => ({ x: Math.sin(i / 10) * .15, y: i * .035 + Math.sin(i / 8) * .22, turn: Math.PI / 2 + Math.sin(i / 10) * .5 });
  const film = drawn(55, 120, drives, i => ({ x: 0, y: i * .035 }));
  const level = await follow(film, 5);
  assert.ok(level.count > 114, String(level.count));
  const toPicture = movingCamera.fromFloor(level.floors[110]), { x, y } = level.found[110];
  assert.ok(movingCamera.apply(toPicture, x, y)[2] > 0);
  assert.ok(movingCamera.scaleAt(toPicture, x, y, level.length) > 0);
  // The middle of that floor is where the camera looked at first, and lies behind it now.
  assert.ok(toPicture[8] < 0);
  const puff = { ...movingCamera.raiseSmoke(movingCamera.smoothDrive(level.found, 120, 30, level.length).map(at => at && { ...at, slip: 45 }), level.length,
    { amount: 1, startAngle: 14, dust: false, variants: 8 }).find(({ t }) => t > 3.4) };
  assert.ok(movingCamera.smokeInPicture([puff], puff.t + .1, level.floors[Math.round((puff.t + .1) * 30)], level.length)[0]?.alpha > .05);
});

test('something else that moves far from the car is not taken for it, and no smoke fills a leap', async () => {
  // The car is hidden for a moment, and something moves beside it meanwhile, two lengths off.
  const drives = i => i > 50 && i < 53 ? { x: 9, y: 9, turn: 0 } : { x: Math.sin(i / 20) * .1, y: .15, turn: i / 20 };
  const film = drawn(50, 110, drives, () => ({ x: 0, y: 0 }), i => i > 50 && i < 53 ? [{ x: Math.sin(i / 20) * .1 + .24, y: .15, turn: 0 }] : []);
  const level = await follow(film, 20);
  level.found.forEach((at, i) => {
    const [x, y] = film.at(i);
    assert.ok(Math.hypot(at.picture.x - x, at.picture.y - y) < 24, String(i));
  });
  assert.ok(level.count > 95, String(level.count));
  // Nor what moves right beside the place where it was a moment ago.
  const stands = drawn(50, 80, i => i === 51 ? { x: 9, y: 9, turn: 0 } : { x: 0, y: .1, turn: .2 }, () => ({ x: 0, y: 0 }), i => i === 51 ? [{ x: .2, y: .1, turn: .2 }] : []);
  const [sx, sy] = stands.at(20), floors = movingCamera.layFloor(stands.steps, 20, movingCamera.invert(movingCamera.floorSeen(W, H, 50, 0)));
  const waited = movingCamera.followCar(stands.maps, floors, 20, movingCamera.findNear(stands.maps[20], sx, sy, 34), .157);
  assert.equal(waited[51], undefined);
  assert.equal(waited.filter(Boolean).length, 79);
  const leap = Array.from({ length: 60 }, (_, i) => ({ x: i < 30 ? i * .3 : 100 + i * .3, y: 0, t: i / 30, vx: 9, vy: 0, speed: 9, slip: 45 }));
  const puffs = movingCamera.raiseSmoke(leap, 1, { amount: 1, startAngle: 14, dust: false, variants: 8 });
  assert.ok(puffs.length > 20 && puffs.every(({ x }) => x < 10 || x > 107), 'smoke on the way of the leap');
});

test('a car that runs straight raises no smoke, and one that slides does', () => {
  const drive = slip => Array.from({ length: 60 }, (_, i) => ({ x: i * .3, y: 0, t: i / 30, vx: 9, vy: 0, speed: 9, slip }));
  const smoke = slip => movingCamera.raiseSmoke(drive(slip), 1, { amount: 1, startAngle: 14, dust: false, variants: 8 }).length;
  assert.equal(smoke(3), 0);
  assert.ok(smoke(45) > 60);
});

test('a camera is said to move only where every place looks different and the floor is seen to go', () => {
  const still = [5, 25, 45, 65, 85].map(i => film(i, false)), far = [0, 1, 2, 3, 4].map(k => {
    // Other places of the floor, with nothing in common.
    const picture = film(10, false), p = new Uint8ClampedArray(picture.p.length);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const light = 60 + 70 * speckle(x / 7 + k * 53, y / 7 + k * 31) + 50 * speckle(x / 3 + k * 17, y / 3 + k * 71), o = (y * W + x) * 4;
      p[o] = p[o + 1] = p[o + 2] = light; p[o + 3] = 255;
    }
    return { W, H, p };
  });
  assert.equal(movingCamera.placesDiffer(still), false);
  assert.equal(movingCamera.placesDiffer(far), true);
  // Someone who stands before it once does not make it move.
  assert.equal(movingCamera.placesDiffer([...still.slice(0, 4), far[0]]), false);
  assert.equal(movingCamera.isGoing(film(40, false), film(43, false)), false);
  assert.equal(movingCamera.isGoing(moving[40], moving[43]), true);
  // A floor with nothing on it tells nothing, whatever its light.
  const plain = shade => ({ W, H, p: new Uint8ClampedArray(W * H * 4).fill(shade) });
  assert.equal(movingCamera.isGoing(plain(120), plain(150)), false);
});

test('a tap finds the car, also at the start of the video', () => {
  const look = (at, middle) => {
    const glance = movingCamera.createGlance();
    for (const i of at) glance.add(moving[i]);
    return glance.map(middle);
  };
  const near = [38, 40, 42, 44, 46, 48, 50], [x, y] = inPicture(44), at = inPicture(0);
  const first = movingCamera.findTapped(look([0, 2, 4, 6, 8, 10, 12], 0), at[0], at[1]);
  assert.ok(first && Math.hypot(first.x - at[0], first.y - at[1]) < 8);
  const car = movingCamera.findTapped(look(near, 3), x + 5, y - 4);
  assert.ok(car && Math.hypot(car.x - x, car.y - y) < 8);
  assert.equal(movingCamera.findTapped(look(near, 3), W * .1, H * .95), null);
});

test('pictures that cannot be read do not lose the car', async () => {
  const gaps = movingCamera.createReader(rate);
  moving.forEach((picture, i) => gaps.add(i % 10 === 3 ? null : picture));
  const film = gaps.finish(), [x, y] = inPicture(45);
  assert.equal(film.steps.length, count);
  const level = await movingCamera.levelFloor(film, 45, movingCamera.findNear(film.maps[45], x, y, 40), W, H);
  assert.ok(level.count > count * .7, String(level.count));
});

test('rubber is laid by the rear wheels where the car slides, and stays on its place of the floor', async () => {
  const [x, y] = inPicture(45), level = await movingCamera.levelFloor(read, 45, movingCamera.findNear(read.maps[45], x, y, 40), W, H);
  const drive = movingCamera.smoothDrive(level.found, count, rate, level.length), size = level.length;
  const tracks = movingCamera.layRubber(drive, level.found, level.floors, size, rate);
  assert.equal(tracks.length, 2);
  const behind = [];
  for (const track of tracks) {
    const laid = track.filter(at => at?.dark > .3);
    assert.ok(laid.length > 20, String(laid.length));
    for (const at of laid) {
      const car = drive[Math.round(at.t * rate)];
      behind.push(-((at.x - car.x) * car.vx + (at.y - car.y) * car.vy) / car.speed / size);
      assert.ok(Math.hypot(at.x - car.x, at.y - car.y) < size * .6, String(at.t));
    }
  }
  // The nose leads, so the two of them lie behind the middle of the car: one wheel may be beside it, never ahead of its nose.
  assert.ok(behind.reduce((sum, back) => sum + back, 0) / behind.length > .1, String(behind));
  assert.ok(Math.min(...behind) > -.25, String(Math.min(...behind)));
  // Nothing is there before the car was. What is there goes with the floor, seen from wherever the camera has gone.
  const show = (time, index) => movingCamera.rubberInPicture(tracks, time, level.floors[index], size, W, H);
  assert.equal(show(-.1, 0).length, 0);
  const early = show(1, 30), later = show(1, 50);
  assert.ok(early.length > 8 && early.length === later.length, `${early.length} ${later.length}`);
  const place = (piece, i) => movingCamera.apply(movingCamera.invert(floorAt(i, true)), piece.narrow[0], piece.narrow[1]);
  early.forEach((piece, i) => {
    const a = place(piece, 30), b = place(later[i], 50);
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < carLength * .35, `${a} ${b}`);
  });
  const { x: cx, y: cy } = drive[30], clear = movingCamera.rubberInPicture(tracks, 1, level.floors[30], size, W, H, { x: cx, y: cy });
  assert.ok(clear.length && clear.length < early.length);
});

test('no rubber is laid where the car runs straight, is not known, or leaps', () => {
  const floors = Array.from({ length: 60 }, () => movingCamera.invert(movingCamera.floorSeen(W, H, 50, 0)));
  const go = (slip, at = i => i * .004) => {
    const drive = Array.from({ length: 60 }, (_, i) => i > 28 && i < 32 ? null : { x: at(i), y: .05, t: i / 30, vx: .12, vy: 0, speed: .12, slip });
    const found = drive.map(seen => seen && { ...seen, axis: slip * Math.PI / 180, picture: { x: 0, y: 0, length: 30, breadth: 12 } });
    return movingCamera.rubberInPicture(movingCamera.layRubber(drive, found, floors, .1, rate), 2, floors[0], .1, W, H);
  };
  assert.equal(go(4).length, 0);
  const pieces = go(40);
  assert.ok(pieces.length > 20);
  // Every piece is short: none bridges the time it was not known, nor a leap.
  const longest = pieces => Math.max(...pieces.map(({ narrow: [ax, ay, bx, by] }) => Math.hypot(ax - bx, ay - by)));
  assert.ok(longest(go(40, i => i < 20 ? i * .004 : i * .004 + .3)) < longest(pieces) * 1.5);
});

test('the car is cut out whole, with what its body closes in', () => {
  const w = 60, h = 50, moving = new Uint8Array(w * h);
  for (let y = 15; y < 30; y++) for (let x = 20; x < 44; x++) if (!(x > 27 && x < 35 && y > 19 && y < 25)) moving[y * w + x] = 60;
  moving[2 * w + 2] = 60;
  const cut = movingCamera.cutOut({ bits: movingCamera.pack(moving), w, h }, { x: 64, y: 45, length: 50 });
  const on = (x, y) => cut.body[(y - cut.top) * cut.width + x - cut.left];
  assert.equal(on(31, 22), 1);
  assert.equal(on(22, 17), 1);
  assert.equal(on(31, 34), 0);
  assert.equal(on(47, 22), 0);
});

test('rubber beside the camera is left out where a corner of it lies behind, and what is far is drawn small', () => {
  // Lines of the floor that run along just before the place where it goes behind the camera, and slowly away from it.
  // The camera is held low over a car that is large before it.
  const size = 20, floor = movingCamera.invert(movingCamera.floorSeen(W, H, 60, 0)), toPicture = movingCamera.fromFloor(floor);
  const deep = (x, y) => movingCamera.apply(toPicture, x, y)[2], edge = -deep(0, 0) / (deep(0, 1) - deep(0, 0)), before = Math.sign(deep(0, 1) - deep(0, 0));
  let shown = 0, askew = 0;
  for (const away of [.5, .7, .8, .9, .95, 1.1, 1.5, 2, 3]) for (const slope of [0, .05]) {
    const track = Array.from({ length: 80 }, (_, i) => ({ x: (i - 40) * .05, y: edge + before * (away + i * .02 * slope), t: i / 80, dark: 1 }));
    askew += track.filter(({ x, y }) => deep(x, y) > 0 && deep(x, y - before * size * .05) <= 0).length;
    for (const { wide: [ax, ay, bx, by, cx, cy, dx, dy] } of movingCamera.rubberInPicture([track], 2, floor, size, W, H)) {
      shown++;
      // Both edges run the same way: a corner from behind the camera would cross them over.
      assert.ok((bx - ax) * (cx - dx) + (by - ay) * (cy - dy) > 0, `${away} ${slope}`);
    }
  }
  assert.ok(shown > 20 && askew > 40, `${shown} ${askew}`);
});

test('rubber is faint, pales, and stays to the end', () => {
  const floor = movingCamera.invert(movingCamera.floorSeen(W, H, 50, 0));
  const track = Array.from({ length: 20 }, (_, i) => ({ x: i * .01, y: .05, t: i / 30, dark: 1 }));
  const darkest = time => Math.max(0, ...movingCamera.rubberInPicture([track], time, floor, .1, W, H).map(({ dark }) => dark));
  assert.ok(darkest(1) > .2 && darkest(1) < .4, String(darkest(1)));
  assert.ok(darkest(15) > .05 && darkest(15) < darkest(1) * .5, String(darkest(15)));
  // However long the video goes on, it is as it was once it had paled.
  assert.equal(darkest(60), darkest(15));
  assert.equal(darkest(600), darkest(15));
});

test('an old mark is drawn in longer pieces, and a slide of ten minutes in no more pieces than the picture is given time for', () => {
  const floor = movingCamera.invert(movingCamera.floorSeen(W, H, 50, 0)), toPicture = movingCamera.fromFloor(floor), size = .1;
  // A wheel that slides around a ring before the camera, for ten minutes. It is parted once.
  const ring = Array.from({ length: 600 * rate }, (_, i) => i === 301 ? null : { x: Math.cos(i / 50) * .12, y: .05 + Math.sin(i / 50) * .1, t: i / rate, dark: 1 });
  const count = time => movingCamera.rubberInPicture([ring], time, floor, size, W, H).length;
  // The first seconds are drawn place for place.
  assert.equal(count(8), 8 * rate);
  // After a minute there are far fewer pieces than places, and the same ones are not drawn twice over.
  const minute = count(60), three = count(180), ten = count(600);
  assert.ok(minute > 600 && minute < 700, String(minute));
  assert.ok(three > minute && three <= 1200, String(three));
  assert.equal(ten, 1200);
  assert.equal(count(590), 1200);
  // What is left out in the end is the oldest, and it goes out softly.
  const last = movingCamera.rubberInPicture([ring], 600, floor, size, W, H);
  assert.ok(last.at(-1).dark < last.at(-300).dark * .1 && last.at(-300).dark > .1, `${last.at(-1).dark} ${last.at(-300).dark}`);
  // The longer pieces leave no gap: along a straight mark every place lies in a piece, also right at where it is parted.
  const line = Array.from({ length: 50 * rate }, (_, i) => i === 301 || i === 302 ? null : { x: -.15 + i * .0002, y: .08, t: i / rate, dark: 1 });
  const pieces = movingCamera.rubberInPicture([line], 50, floor, size, W, H).map(({ wide }) => {
    const xs = [wide[0], wide[2], wide[4], wide[6]];
    return [Math.min(...xs), Math.max(...xs)];
  });
  assert.ok(pieces.length < 50 * rate / 2, String(pieces.length));
  line.forEach((at, i) => {
    if (!at || !line[i - 1] || !line[i + 1]) return;
    const [x] = movingCamera.apply(toPicture, at.x, at.y);
    assert.ok(pieces.some(([left, right]) => left - .01 <= x && x <= right + .01), String(i));
  });
  // Its pieces begin at the same places a moment later: an old mark does not creep as the video goes on.
  const begun = time => new Set(movingCamera.rubberInPicture([line], time, floor, size, W, H).map(({ wide }) => wide[0].toFixed(3)));
  const then = begun(50), soon = begun(50.1);
  assert.ok([...then].filter(x => soon.has(x)).length > then.size * .95);
});
