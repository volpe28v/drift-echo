import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from '../test-support/page-context.mjs';
import { pageScripts, readPageScripts } from '../test-support/page-scripts.mjs';

const leans = [];
const source = readPageScripts(...pageScripts.filter(name => !['i18n.js', 'drift-dna.js'].includes(name)));
const { replayLeaned, replayLeanMatrix, replayLeanPivot, replaySeatRoll, replayLoadAt, replayPoseAt, replayCameraAt, createReplayCourse, drawDriveReplay } =
  runInNewContext(source + `
    // Every lean that is asked for while a picture is drawn is noted, to tell what was leaned and by how much.
    const leanedAsBuilt = replayLeaned;
    replayLeaned = (at, roll, pitch) => { leans.push(roll); return leanedAsBuilt(at, roll, pitch); };
    ({ replayLeaned, replayLeanMatrix, replayLeanPivot, replaySeatRoll, replayLoadAt, replayPoseAt, replayCameraAt, createReplayCourse, drawDriveReplay })`, { leans });

const car = { box: { x: 0, y: 0, w: 20, h: 10 }, shape: { length: 20, breadth: 10 }, heading: 0 };
function circleDrive(side = 1) {
  return Array.from({ length: 90 }, (_, index) => {
    const t = index / 30, x = 120 + 48 * Math.cos(t * 2), y = 100 + side * 48 * Math.sin(t * 2);
    const replayHeading = Math.atan2(side * 96 * Math.cos(t * 2), -96 * Math.sin(t * 2)) * 180 / Math.PI;
    return { t, x: x + Math.sin(index * 1.8) * .4, y: y + Math.cos(index * 2.1) * .4, replayHeading,
      angleObservation: { axis: (replayHeading + 630) % 180 - 90, aspectRatio: 1.6 }, trackingValid: true };
  });
}
function blankSurface(own = {}) {
  return new Proxy(own, { get: (surface, name) => surface[name] ?? (name === 'measureText' ? text => ({ width: 6 * text.length })
    : /Gradient$/.test(name) ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
}

test('a place in a car is carried with the body as it leans, about the point the body turns on', () => {
  const near = (a, b) => assert.ok(a.every((value, i) => Math.abs(value - b[i]) < 1e-12), `${a} is not ${b}`);
  near(replayLeaned([.3, .2, -.1]), [.3, .2, -.1]);
  near(replayLeaned([0, replayLeanPivot, 0], .3, -.2), [0, replayLeanPivot, 0]);
  // Nothing is stretched: every place stays as far from that point as it was.
  const place = [.3, .2, -.1], leaned = replayLeaned(place, .15, .06);
  const from = ([along, up, across]) => Math.hypot(along, up - replayLeanPivot, across);
  assert.ok(Math.abs(from(leaned) - from(place)) < 1e-12);
  // Rolling lifts one side and drops the other, and pitching does the same to nose and tail.
  assert.ok(replayLeaned([0, .2, .1], .1)[1] > .2 && replayLeaned([0, .2, -.1], .1)[1] < .2);
  assert.ok(Math.sign(replayLeaned([.4, .2, 0], 0, .1)[1] - .2) === -Math.sign(replayLeaned([-.4, .2, 0], 0, .1)[1] - .2));
  // The body is drawn with these very numbers.
  const m = replayLeanMatrix(.15, .06), high = place[1] - replayLeanPivot;
  near(leaned, [m[0] * place[0] + m[3] * high + m[6] * place[2], m[1] * place[0] + m[4] * high + m[7] * place[2] + replayLeanPivot,
    m[2] * place[0] + m[5] * high + m[8] * place[2]]);
});

test('from the seat the body, the cabin and the eyes roll together, and by less than is seen from outside', () => {
  const course = createReplayCourse(circleDrive(), null, car, 250, 220, 3), pose = replayPoseAt(course, 1.5);
  assert.ok(Math.abs(pose.roll) > .02, `roll ${pose.roll}`);
  const seen = view => {
    let tilt, roll;
    drawDriveReplay(blankSurface({ canvas: { width: 800, height: 450 } }), course, 1.5, view, { orbit: { yaw: 0, pitch: .4 },
      floor: { paint(_ctx, [camera]) {
        const low = camera(0, 0, 0), high = camera(0, 1, 0);
        tilt = Math.atan2(high[0] - low[0], high[1] - low[1]);
      } }, carScale: 1, car: { paint(_ctx, _carPoint, options) { roll = options.roll; return true; } } });
    return { tilt, roll };
  };
  const outside = seen('orbit');
  leans.length = 0;
  const seat = seen('cockpit');
  assert.equal(outside.roll, pose.roll);
  // Half of what is seen from outside: the body, and with it the eyes and every part of the cabin that is drawn.
  assert.equal(replaySeatRoll, .5);
  assert.equal(seat.roll, pose.roll * .5);
  assert.ok(Math.abs(seat.roll) < Math.abs(outside.roll));
  assert.ok(leans.length > 20, `${leans.length} places leaned`);
  assert.ok(leans.every(roll => roll === seat.roll));
  // The eyes go with the cabin: what stands upright beside the road tips in the picture as it does through a lens that is
  // fixed in the body and looks down on the dash, which is a little more than the body rolls. The road shakes it besides.
  const { pitch } = replayCameraAt(course, 1.5, 'cockpit', null, 1, null, 800, 450), fixed = Math.atan(Math.tan(Math.abs(seat.roll)) / Math.cos(pitch));
  assert.ok(Math.abs(Math.abs(seat.tilt) - fixed) < .004, `tilt ${seat.tilt} of ${fixed}`);
});

test('how hard the car is pushed is told in g at the size of the model, and is nothing where it was not followed', () => {
  const course = createReplayCourse(circleDrive(), null, car, 250, 220, 3);
  const load = replayLoadAt(course, 1.5);
  assert.ok(Math.abs(load.aside) > 0, 'no push to the side in a bend');
  // Twice the model, twice the push; at twice the scale in the picture, half.
  const longer = replayLoadAt({ ...course, lengthMm: (course.lengthMm ?? 155) * 2 }, 1.5);
  assert.ok(Math.abs(longer.aside / load.aside - 2) < 1e-9);
  const larger = replayLoadAt({ ...course, carScale: (course.carScale || 1) * 2 }, 1.5);
  assert.ok(Math.abs(larger.aside / load.aside - .5) < 1e-9);
  // The other way round the bend, the push is to the other side.
  const mirrored = replayLoadAt(createReplayCourse(circleDrive(-1), null, car, 250, 220, 3), 1.5);
  assert.ok(Math.sign(mirrored.aside) === -Math.sign(load.aside));
  // Past the end of what was followed there is no push to tell.
  assert.deepEqual({ ...replayLoadAt(course, 99) }, { aside: 0, ahead: 0 });
});

test('from the seat the body is cut along a line on itself, and the lamps that stand up on the bonnet are left whole', () => {
  const { replayCarFragmentShader, models } = runInNewContext(source + `
    ({ replayCarFragmentShader, models: { sedan: replayCarModel, ...replayCarTypes } })`);
  const cut = replayCarFragmentShader.match(/if \(([^)]*ceiling[^)]*)\) discard;/)?.[1];
  // Not by where the leaning body has carried a place: the cut would run up and down the lamps with every roll.
  assert.match(cut, /^panel\.y > ceiling && panel\.x < (\.\d+)$/);
  const from = Number(cut.match(/x < (\.\d+)/)[1]);
  for (const [name, model] of Object.entries(models)) {
    // The windscreen and the roof lie behind it, and the front wheels' arches are lower than the belt.
    assert.ok(from > model.axles.front && from < .39, name);
  }
});
