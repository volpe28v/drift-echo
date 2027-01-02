import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from '../test-support/page-context.mjs';
import { pageScripts, readPageScripts } from '../test-support/page-scripts.mjs';

// The cabin of the GR Yaris stands higher than that of the other cars, and the picture is drawn from there. Whatever else asks
// where the eye is has to be told the same: a flight of a movie, a move from place to place in the garage, and what decides
// whether the monitor in the room is seen.
const source = readPageScripts(...pageScripts.filter(name => !['i18n.js', 'drift-dna.js'].includes(name)));

// A drawing surface that takes every call.
const surface = (own = {}) => new Proxy(own, { get: (all, name) => all[name] ?? (name === 'measureText' ? () => ({ width: 10 })
  : /Gradient$/.test(String(name)) ? () => ({ addColorStop() {} }) : () => {}), set: () => true });

// A viewer in the garage with a car of `type`, on a round drive of twelve seconds. It tells from where each picture was drawn.
// Without `told` the car keeps to itself that its cabin stands higher, as every car did before one was raised.
function garageWith(type, { told = true } = {}) {
  let pendingFrame, clock = 1000;
  const drawn = [], fed = [];
  const element = () => ({ dataset: {}, classList: { toggle() {} }, setPointerCapture() {}, removeAttribute() {}, setAttribute() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 400, width: 400, height: 225 }) });
  const createElement = () => {
    const sheet = { getContext: () => sheet.pen };
    sheet.pen = surface({ canvas: sheet });
    return sheet;
  };
  const context = surface(), room = {};
  const app = runInNewContext(source + `
    createReplayFloor = () => ({ dispose() {}, covers: () => false });
    createReplayGarage = () => ({ room, showOnScreen: (picture, name = 'screen') => { if (name === 'screen') fed.push(picture); }, dispose() {} });
    createReplayCar = model => ({ cabinRise: told ? model.cabinRise ?? 0 : undefined, setLivery() {}, dispose() {} });
    // As the real one takes its lens: an eye that is told as it is stands where it is told, and a seat stands in its car.
    drawDriveReplay = (target, course, time, view, { shift, orbit, eye, look, carScale, car }) => {
      const { width, height } = target.canvas ?? { width: 800, height: 450 };
      const lens = shift ? replayShiftCamera(course, time, width, height, shift, carScale)
        : replayCameraAt(course, time, eye ? 'placed' : view, eye ?? orbit, carScale, look, width, height, car?.cabinRise);
      drawn.push({ onPicture: target === context, view, flying: Boolean(eye), eye: [lens.eyeX, lens.eyeHeight, lens.eyeZ] });
    };
    ({ createDriveReplayViewer, createReplayCourse, replayRoomAround, replayCameraAt, replayCarTypes })`,
  { told, drawn, fed, room, context, console, performance: { now: () => clock }, matchMedia: () => ({ matches: false }), document: { createElement },
    bindUiText() {}, setUiText() {}, formatTimelineTime: String,
    requestAnimationFrame(callback) { pendingFrame = callback; return 1; }, cancelAnimationFrame() { pendingFrame = undefined; } });

  const drive = Array.from({ length: 360 }, (_, i) => {
    const t = i / 30, turn = t * 2, heading = (turn + Math.PI / 2) * 180 / Math.PI + 36;
    return { t, x: 120 + 48 * Math.cos(turn), y: 100 + 48 * Math.sin(turn), replayHeading: heading,
      angleObservation: { axis: (heading + 630) % 180 - 90, aspectRatio: 1.6 }, trackingValid: true };
  });
  const course = app.createReplayCourse(drive, null, { box: { x: 0, y: 0, w: 20, h: 10 }, shape: { length: 20, breadth: 10 }, heading: 0 }, 250, 220, 12);
  Object.assign(room, app.replayRoomAround(course));
  const canvas = { ...element(), width: 800, height: 450, getContext: () => context };
  const video = { currentTime: 1, duration: 12, paused: true, ended: false, pause() {} };
  const given = { canvas, video, driveStart: () => 0, carType: { ...element(), value: type }, carKit: { ...element(), value: 'aero' }, carWing: { ...element(), value: 'own' } };
  const parts = new Proxy(given, { get: (all, name) => all[name] ??= element() });
  const viewer = app.createDriveReplayViewer(parts);
  viewer.attach({ entering: () => false, choosing: () => false, leave() {}, viewChanged() {}, liveryChanged() {}, trackingChanged() {}, openBench() {} });
  viewer.setCourse(() => course);
  viewer.setCarSize(100);
  parts.panel.open = true;
  parts.panel.ontoggle();
  return { app, viewer, course, room, fed, rise: app.replayCarTypes[type].cabinRise ?? 0,
    // Where the eye of a seat is at `time`, in a car whose cabin stands higher by `rise`.
    seatAt: (view, time, rise) => app.replayCameraAt(course, time, view, null, 1, { yaw: 0, pitch: 0 }, 800, 450, rise),
    // What is drawn of a movie in 3D alone, at `time`.
    film(time, cameras) {
      drawn.length = 0;
      viewer.drawShiftTo(surface({ canvas: { width: 800, height: 450 } }), time, null, { cameras, smoke: false, footage: false, glide: true, scale: 1 });
      return drawn[0];
    },
    // The pictures of the garage from now until it comes to rest, five milliseconds apart.
    rest() {
      const from = drawn.length;
      for (let i = 0; pendingFrame && i < 2000; i++) {
        const next = pendingFrame;
        pendingFrame = undefined;
        next(clock += 5);
      }
      return drawn.slice(from).filter(({ onPicture }) => onPicture);
    },
    // The garage's picture of another moment, for which the screens in the room are due again.
    showAt(time) {
      clock += 1000;
      fed.length = 0;
      parts.seek.value = String(time);
      parts.seek.oninput();
      this.rest();
    } };
}
const near = (a, b, within, what) => assert.ok(Math.abs(a - b) < within, `${what}: ${a} and ${b}`);

test('a flight of a movie ends and begins in the raised cabin of the Yaris, and is as it was in the other cars', () => {
  // Three shots of four seconds: the lens comes to the seat around the fourth second and leaves it around the eighth.
  for (const seat of ['cockpit', 'eyes']) {
    const cameras = ['orbit', seat, 'orbit'], moments = Array.from({ length: 6000 }, (_, i) => 3 + i / 1000);
    const flight = (garage, times = moments) => times.map(time => garage.film(time, cameras));
    const yaris = garageWith('yaris'), shots = flight(yaris);
    assert.ok(yaris.rise > .03);
    const landed = shots.findIndex(({ view, flying }, i) => i && !flying && view === seat && shots[i - 1].flying);
    const left = shots.findIndex(({ flying }, i) => i > landed && flying);
    assert.ok(landed > 0 && left > landed);
    for (const [flying, seated] of [[landed - 1, landed], [left, left - 1]]) {
      const at = yaris.seatAt(seat, moments[seated], yaris.rise).eyeHeight;
      near(shots[seated].eye[1], at, 1e-9, `${seat} once there`);
      // A thousandth of a second away from it the lens is as good as there.
      near(shots[flying].eye[1], at, .003, `${seat} on the way`);
    }
    // In a car whose cabin is where it was, every picture is seen from where it was.
    const supra = garageWith('supra');
    assert.equal(supra.rise, 0);
    const [now, before] = [supra, garageWith('supra', { told: false })].map(garage => flight(garage, moments.filter((_, i) => i % 20 === 0)).map(({ eye }) => [...eye]));
    assert.deepEqual(now, before);
  }
});

test('in the garage the eye moves into the raised cabin of the Yaris and out of it without a jump', () => {
  for (const [place, seat, view] of [['walk', 'onboard', 'cockpit'], ['sofa', 'onboard', 'cockpit'], ['sofa', 'eyes', 'eyes']]) {
    const way = (type, told) => {
      const garage = garageWith(type, { told }), { viewer, rise } = garage;
      if (place === 'walk') viewer.act('walk');
      garage.rest();
      viewer.act('ride');
      if (seat === 'eyes') viewer.act('next');
      const into = garage.rest(), at = garage.seatAt(view, 1, told === false ? 0 : rise).eyeHeight;
      viewer.act('sofa');
      return { into, at, out: garage.rest() };
    };
    const { into, at, out } = way('yaris'), last = into.findLastIndex(({ view }) => view === 'placed');
    assert.ok(last > 50, `${last} pictures on the way`);
    assert.equal(into.at(-1).view, view);
    near(into.at(-1).eye[1], at, 1e-9, `${place} to ${seat}, once there`);
    near(into[last].eye[1], at, .003, `${place} to ${seat}, on the way`);
    near(out[0].eye[1], at, .003, `out of ${seat}`);
    const eyes = ({ into, out }) => [...into, ...out].map(({ eye }) => [...eye]);
    assert.deepEqual(eyes(way('supra')), eyes(way('supra', false)));
  }
});

test('whether the monitor in the room is seen from the Yaris is told from its raised seat', () => {
  // A small piece of glass a car length ahead of the seat, right at the upper or the lower edge of the picture: between where
  // that edge is for the raised eye and where it is for one that is not.
  const seen = (type, told, edge) => {
    const garage = garageWith(type, { told }), { viewer, room, fed } = garage, time = 2;
    viewer.act('ride');
    garage.rest();
    const lenses = [0, .036].map(rise => garage.seatAt('cockpit', time, rise)), [{ eyeX, eyeZ, yaw }] = lenses;
    const x = eyeX + Math.cos(yaw), z = eyeZ + Math.sin(yaw);
    // The height at which the edge of the picture passes there.
    const heights = lenses.map(({ camera, focal }) => {
      let [low, high] = [-2, 3];
      for (let i = 0; i < 50; i++) {
        const middle = (low + high) / 2, [, up, ahead] = camera(x, middle, z);
        if (up * focal / ahead < edge * 225) low = middle; else high = middle;
      }
      return low;
    });
    const middle = (heights[0] + heights[1]) / 2;
    const glass = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([a, b]) => [x - Math.sin(yaw) * a * .01, middle + b * .005, z + Math.cos(yaw) * a * .01]);
    room.monitor = { ...room.monitor, x, z, at: [x, middle, z], facing: [-Math.cos(yaw), -Math.sin(yaw)], glass };
    garage.showAt(time);
    return fed.length > 0;
  };
  // Over the upper edge the raised eye sees more, and under the lower one less.
  assert.deepEqual([1, -1].map(edge => seen('yaris', true, edge)), [true, false]);
  assert.deepEqual([1, -1].map(edge => seen('supra', true, edge)), [false, true]);
});
