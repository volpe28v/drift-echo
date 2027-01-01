import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { readPageScripts } from '../test-support/page-scripts.mjs';

const source = readPageScripts('replay-car-model.js', 'replay-car-types.js', 'replay-livery.js', 'replay-car-finish.js', 'replay-cabin-logos.js',
  'replay-logos.js', 'replay-racing.js', 'replay-cabin.js', 'replay-car.js', 'car-capture.js', 'capture-screen.js')
  + '\n({ carCaptureViews, carCaptureNames, carCaptureReach, carCapturePlace, readCarCaptureSide, moveCarCapturePhoto, insideCarCapture, shrinkCarCapture, fillCarCapture, matchCarCaptures, layCarCapture, cutCarCapture, createOwnBodies, isOwnBody, readLiveryMesh, replayCarOf, replayCarStuff, liveryReach, liveryReachOf, drawCarCaptureGuide, fitCarCapture, squareCarCapture, replayCarTypes, replayWingsFor, replayDetailSheet, replayDetailSheetOf, paintOwnBody, createCaptureScreen, paintRacingLivery, createReplayCar, replayRacingSheet, replayCarFragmentShader })';
const load = (extra = {}, more = '') => runInNewContext(more + source, { atob, btoa, setTimeout, console, ...extra });
const app = load();
const near = (value, wanted, by = 1e-9) => assert.ok(Math.abs(value - wanted) <= by, `${value} is not ${wanted}`);

test('each side is seen the right way round: what is written on the car is not mirrored', () => {
  // The nose runs to the right from the right flank and from above, and to the left from the left flank.
  const x = (name, point) => app.carCapturePlace(name)(point)[0], y = (name, point) => app.carCapturePlace(name)(point)[1];
  assert.ok(x('side', [.4, .1, 0]) > x('side', [-.4, .1, 0]));
  assert.ok(x('other', [.4, .1, 0]) < x('other', [-.4, .1, 0]));
  assert.ok(x('top', [.4, .1, 0]) > x('top', [-.4, .1, 0]));
  // Seen from ahead the right flank is on the left, and from behind on the right.
  assert.ok(x('nose', [0, .1, .2]) < x('nose', [0, .1, -.2]));
  assert.ok(x('tail', [0, .1, .2]) > x('tail', [0, .1, -.2]));
  for (const name of ['side', 'other', 'nose', 'tail']) {
    near(y(name, [0, 0, 0]), app.carCaptureViews[name].height);
    near(y(name, [0, app.liveryReach.up, 0]), 0);
  }
  assert.ok(y('top', [0, 0, .2]) > y('top', [0, 0, -.2]));
});

test('from its side a car shows its nearer flank with both wheels, and the wing is told apart', () => {
  const model = app.replayCarOf('supra', 'aero'), faces = app.readLiveryMesh(model), stuff = app.replayCarStuff;
  const { width, kinds } = app.readCarCaptureSide(faces, 'side'), place = app.carCapturePlace('side');
  const kindAt = point => { const [x, y] = place(point); return kinds[Math.floor(y) * width + Math.floor(x)]; };
  for (const along of [model.axles.front, model.axles.rear]) assert.equal(kindAt([along, model.wheelRadius, 0]), stuff.tire);
  assert.equal(kindAt([0, .13, 0]), stuff.paint);
  assert.equal(kindAt([.5, .31, 0]), 255);
});

test('what lies under the fingers stays under them, whether they move, spread or turn', () => {
  const laid = { x: .1, y: -.05, size: 1.4, turn: .2, stretch: 1 }, wide = 300;
  // Where a place of the photo, in its own widths from its middle, is on the screen.
  const seen = ({ x, y, size, turn }, [u, v]) => [(x + size * (u * Math.cos(turn) - v * Math.sin(turn))) * wide, (y + size * (u * Math.sin(turn) + v * Math.cos(turn))) * wide];
  const under = [[.1, .1], [-.2, .05]], from = under.map(place => seen(laid, place));
  const moved = app.moveCarCapturePhoto(laid, [from[0]], [[from[0][0] + 12, from[0][1] - 7]], wide);
  near(seen(moved, under[0])[0], from[0][0] + 12, 1e-6);
  assert.equal(moved.size, laid.size);
  const to = [[40, 90], [-70, -20]], spread = app.moveCarCapturePhoto(laid, from, to, wide);
  const middle = seen(spread, [-.05, .075]);
  near(middle[0], -15, 1e-6);
  near(middle[1], 35, 1e-6);
  near(Math.hypot(seen(spread, under[0])[0] - seen(spread, under[1])[0], seen(spread, under[0])[1] - seen(spread, under[1])[1]), Math.hypot(110, 110), 1e-6);
});

test('taking the photo moves nothing: what was seen live lies in the same place', () => {
  const video = { videoWidth: 2160, videoHeight: 3840 }, screen = { width: 375, height: 420, wide: 337 };
  for (const zoom of [1, 2, 5]) {
    const live = app.layCarCapture(video, screen, zoom), cut = app.cutCarCapture(video, screen, live);
    near(cut.laid.size * screen.wide / cut.from[2], live.size * screen.wide / video.videoWidth, 1e-9);
    near(cut.from[0] + cut.from[2] / 2, video.videoWidth / 2);
    // It has all that was on the screen, and no more than a phone can hold.
    assert.ok(cut.laid.size * screen.wide >= screen.width - 1e-6 && Math.max(cut.width, cut.height) <= 2048);
  }
});

test('nothing outside of what is kept shows in the filled picture', () => {
  const width = 40, height = 24, pixels = new Uint8ClampedArray(width * height * 4), kept = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x, car = x >= 8 && x < 32 && y >= 6 && y < 18;
    kept[i] = car ? 1 : 0;
    pixels.set(car && x > 9 && x < 30 && y > 7 && y < 16 ? [200, 20, 30, 255] : [0, 255, 0, 255], i * 4);
  }
  // The outline is two pixels too wide for the car, so the green floor is within it.
  const keep = app.shrinkCarCapture(kept, width, height, 2);
  assert.equal(keep[6 * width + 8], 0);
  assert.equal(keep[12 * width + 20], 1);
  app.fillCarCapture(pixels, keep, width, height);
  for (let i = 0; i < kept.length; i++) assert.deepEqual([...pixels.slice(i * 4, i * 4 + 4)], [200, 20, 30, 255]);
  // With nothing kept there is the spare color.
  app.fillCarCapture(pixels, new Uint8Array(kept.length), width, height, [9, 8, 7]);
  assert.deepEqual([...pixels.slice(0, 3)], [9, 8, 7]);
});

test('a flank photographed in the shade is brought up to the others, and different paint is left alone', () => {
  const faces = app.readLiveryMesh(app.replayCarOf('silvia', 'stock'));
  const flat = (name, color) => {
    const { width, height } = app.carCaptureViews[name], pixels = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) pixels.set([...color, 255], i * 4);
    return { width, height, pixels, keep: new Uint8Array(width * height).fill(1) };
  };
  const dim = app.matchCarCaptures(faces, { side: flat('side', [180, 30, 40]), other: flat('other', [120, 20, 27]), top: flat('top', [180, 30, 40]) });
  near(dim.top, 0, .06);
  near(dim.other, Math.log(1.5), .1);
  const two = app.matchCarCaptures(faces, { side: flat('side', [180, 30, 40]), top: flat('top', [30, 40, 180]) });
  near(two.side, 0);
  near(two.top, 0);
});

// Every car in both its states, with each wing that fits it.
const everyCar = page => Object.keys(page.replayCarTypes).filter(name => !name.endsWith('Stock')).flatMap(type => ['aero', 'stock'].flatMap(kit =>
  page.replayWingsFor(type).map(wing => [`${type} ${kit} ${wing}`, page.replayCarOf(type, kit, wing)])));

test('the outline of every car with every wing is whole from all five sides', () => {
  const drawn = [], pen = { fillRect(x, y) { drawn.push([x + .5, y + .5, this.globalAlpha === 1]); } };
  const page = load({ document: { createElement: () => ({ getContext: () => pen }) } });
  for (const [car, model] of everyCar(page)) for (const name of page.carCaptureNames) {
    drawn.length = 0;
    page.drawCarCaptureGuide(model, name);
    // Whatever line of the outline is met first from any edge of the picture is where the car ends, and not one within it.
    for (const [across, down, edge] of [[0, 1, 'upper or lower'], [1, 0, 'left or right']]) {
      const ends = new Map();
      for (const line of drawn) {
        const [first, last] = ends.get(line[across]) ?? [line, line];
        ends.set(line[across], [line[down] < first[down] ? line : first, line[down] > last[down] ? line : last]);
      }
      const cut = [...ends.values()].flat().filter(line => !line[2]);
      assert.equal(cut.length, 0, `${car}: the ${edge} edge is cut from the ${name} at ${cut.length} places, such as ${cut[0]}`);
    }
    // It goes up to the highest of the car: the roof, or the wing.
    const place = page.carCapturePlace(name, page.liveryReachOf(model).up), points = page.readLiveryMesh(model).flatMap(({ corners }) => corners.map(place));
    near(drawn.reduce((least, line) => Math.min(least, line[1]), Infinity), points.reduce((least, point) => Math.min(least, point[1]), Infinity), 2);
  }
});

test('only a car that is too tall for the usual pictures has taller ones, and its drawing has room on the sheet', () => {
  const { size, scale, side, ends } = app.replayDetailSheet, tall = new Set();
  for (const [car, model] of everyCar(app)) {
    const reach = app.liveryReachOf(model), sheet = app.replayDetailSheetOf(model);
    if (reach.up === app.liveryReach.up) assert.equal(sheet.ends, ends, car);
    else tall.add(car.split(' ')[0]);
    assert.ok(side + reach.up * scale < sheet.ends && sheet.ends + reach.up * scale < size - 4, `${car}: ${sheet.ends}`);
  }
  assert.deepEqual([...tall], ['yaris']);
});

test('a photo from before the taller pictures lies where it did on the car, and tells nothing of the roof above it', () => {
  const drawn = [], page = load({ document: { createElement: () => ({ getContext: () => ({ drawImage: (...from) => drawn.push(from) }) }) } });
  const { up } = page.liveryReachOf(page.replayCarOf('yaris', 'aero')), before = page.carCapturePlace('side'), after = page.carCapturePlace('side', up);
  const image = {}, corners = [[-10, -90], [1034, -90], [1034, 300], [-10, 300]], fitted = page.fitCarCapture('side', { image, corners }, up);
  const [from, x, y, wide, tall] = drawn[0];
  assert.equal(from, image);
  assert.deepEqual([x, wide], [0, 1024]);
  for (const point of [[.3, .1, 0], [-.4, .3, 0]]) {
    near(after(point)[0], before(point)[0]);
    near(after(point)[1], y + before(point)[1] * tall / 256, 1e-6);
    assert.ok(page.insideCarCapture(fitted.corners, ...after(point)));
  }
  assert.ok(page.insideCarCapture(fitted.corners, ...after([0, .319, 0])));
  assert.ok(!page.insideCarCapture(fitted.corners, ...after([0, .325, 0])));
  // One that fits is left as it is, and so is the view from above, which has no height.
  assert.equal(page.fitCarCapture('side', fitted, up), fitted);
  for (const [name, reach] of [['side', page.liveryReach.up], ['top', up]]) {
    const kept = { image, corners };
    assert.equal(page.fitCarCapture(name, kept, reach), kept);
  }
});

test('nothing is within a photo that lies outside of its picture', () => {
  for (const corners of [[], [[0, 0]], [[0, 0], [9, 9]]]) assert.equal(app.insideCarCapture(corners, 1, 1), false);
  // A photo of a time before, laid wholly over the top of its picture.
  const page = load({ document: { createElement: () => ({ getContext: () => ({ drawImage() {} }) }) } });
  const { corners } = page.fitCarCapture('side', { image: {}, corners: [[0, -90], [1024, -90], [1024, -20], [0, -20]] }, .38);
  assert.equal(page.insideCarCapture(corners, 500, 100), false);
});

// A canvas with real pixels, for pictures that are only laid straight, moved, scaled and mirrored.
function pixelCanvas(made = []) {
  const canvas = { width: 300, height: 150 }, state = { scale: [1, 1], move: [0, 0], box: null }, kept = [];
  let data = null, color = [0, 0, 0], area = null;
  const pixels = () => data?.length === canvas.width * canvas.height * 4 ? data : data = new Uint8ClampedArray(canvas.width * canvas.height * 4);
  // Every pixel whose middle lies in the box is asked for its color, by its share of the way through it.
  const lay = ([x, y, wide, tall], colorAt) => {
    const to = pixels(), ends = [[x, wide], [y, tall]].map(([from, size], k) => [from, from + size].map(value => value * state.scale[k] + state.move[k]));
    const spans = ends.map(([a, b], k) => [Math.max(0, state.box?.[k] ?? 0, Math.min(a, b)), Math.min(k ? canvas.height : canvas.width, state.box ? state.box[k] + state.box[k + 2] : Infinity, Math.max(a, b))]);
    for (let v = Math.ceil(spans[1][0] - .5); v + .5 < spans[1][1]; v++) for (let u = Math.ceil(spans[0][0] - .5); u + .5 < spans[0][1]; u++) {
      const own = colorAt((u + .5 - ends[0][0]) / (ends[0][1] - ends[0][0]), (v + .5 - ends[1][0]) / (ends[1][1] - ends[1][0]));
      if (own) to.set(own, (v * canvas.width + u) * 4);
    }
  };
  const c = {
    save() { kept.push(structuredClone(state)); }, restore() { Object.assign(state, kept.pop()); },
    scale(x, y) { state.scale = [state.scale[0] * x, state.scale[1] * y]; },
    translate(x, y) { state.move = state.move.map((value, k) => value + [x, y][k] * state.scale[k]); },
    beginPath() {}, rect(...box) { area = box; }, clip() { state.box = area; },
    set fillStyle(value) { color = value.match(/\d+/g).map(Number); },
    fillRect(...box) { lay(box, () => [...color, 255]); },
    clearRect(...box) { lay(box, () => [0, 0, 0, 0]); },
    getImageData: () => ({ data: pixels().slice() }),
    putImageData(image) { for (let y = 0; y < image.height; y++) pixels().set(image.data.subarray(y * image.width * 4, (y + 1) * image.width * 4), y * canvas.width * 4); },
    drawImage(image, ...at) {
      const [x, y, wide, tall] = at.length > 4 ? at : [0, 0, image.width, image.height], from = image.pixels();
      lay(at.slice(-4), (u, v) => { const i = (Math.floor(y + v * tall) * image.width + Math.floor(x + u * wide)) * 4; return from.slice(i, i + 4); });
    },
  };
  made.push(canvas);
  return Object.assign(canvas, { pixels, getContext: () => c });
}

test('a tall car wears its photos at the height they were taken, those from before as well as new ones', () => {
  const made = [], page = load({ document: { createElement: () => pixelCanvas(made) }, Uint8ClampedArray,
    ImageData: class { constructor(width, height) { Object.assign(this, { width, height, data: new Uint8ClampedArray(width * height * 4) }); } } });
  const model = page.replayCarOf('yaris', 'aero'), faces = page.readLiveryMesh(model), { up } = page.liveryReachOf(model), { width, height } = page.carCaptureViews.side;
  // Red tells the height, and blue is on whatever is not paint: glass, tires and the wall behind the car.
  const seen = high => page.readCarCaptureSide(faces, 'side', undefined, high).kinds, painted = kind => kind === app.replayCarStuff.paint || kind === app.replayCarStuff.dark;
  const red = high => Math.round(high * 600), photo = high => {
    const image = pixelCanvas(), kinds = seen(high);
    Object.assign(image, { width, height });
    const pixels = image.pixels();
    for (let i = 0; i < kinds.length; i++) pixels.set([red((1 - (Math.floor(i / width) + .5) / height) * high), 40, painted(kinds[i]) ? 0 : 255, 255], i * 4);
    return { image, corners: [[0, 0], [width, 0], [width, height], [0, height]] };
  };
  const [from] = page.replayRacingSheet.side, kinds = seen(up), around = Array.from({ length: 17 }, (_, i) => i - 8);
  const before = photo(page.liveryReach.up), now = { ...photo(up), up };
  for (const [name, view, least] of [['new', now, 60], ['before', before, 0]]) {
    made.length = 0;
    const sheet = page.paintOwnBody({ views: { side: view } }, model), pixels = sheet.pixels(), rows = new Set();
    // Well within the paint, off the corner that has the color of the wing and off the skirts.
    for (let y = 8; y < height - 40; y += 3) for (let x = 90; x < width - 20; x += 5) {
      const high = (1 - (y + .5) / height) * up, all = around.flatMap(dy => around.map(dx => kinds[(y + dy) * width + x + dx]));
      if (!all.every(painted) || name === 'before' && high > page.liveryReach.up - .012) continue;
      const i = ((from + y) * sheet.width + x) * 4;
      near(pixels[i], red(high), 3);
      assert.ok(pixels[i + 2] < 8, `${name}: the paint at ${[x, high.toFixed(3)]} shows what is beside it`);
      if (high > page.liveryReach.up) rows.add(x);
    }
    assert.ok(rows.size >= least / 10, `${name}: ${rows.size} places over the usual height`);
    // The picture that was made to fit is let go of.
    assert.equal(made.filter(canvas => canvas.width === 0).length, name === 'before' ? 1 : 0);
    // The photo itself is not, and the car can be painted from it again.
    assert.deepEqual([view.image.width, view.image.height], [width, height]);
    assert.ok(Buffer.from(page.paintOwnBody({ views: { side: view } }, model).pixels()).equals(Buffer.from(pixels)), `${name}: painted again it is another`);
  }
});

// A page that can put a car together, and a photo of a tall car whose every pixel is as bright as `light` tells for its height.
const drawingPage = () => load({ document: { createElement: () => pixelCanvas() }, Uint8ClampedArray,
  ImageData: class { constructor(width, height) { Object.assign(this, { width, height, data: new Uint8ClampedArray(width * height * 4) }); } } });
function photoByHeight(page, name, heightAt, up, light) {
  const { width, height } = page.carCaptureViews[name], image = Object.assign(pixelCanvas(), { width, height }), pixels = image.pixels();
  for (let i = 0; i < width * height; i++) { const value = light(heightAt(i, width, height)); pixels.set([value, value, value, 255], i * 4); }
  return { image, corners: [[0, 0], [width, 0], [width, height], [0, height]], up };
}
const besideHeight = up => (i, width, height) => (1 - (Math.floor(i / width) + .5) / height) * up;

test('the wheels of a tall car take the color of the wheels in its photo, and not of what is beside them', () => {
  const page = drawingPage(), model = page.replayCarOf('yaris', 'aero'), { up } = page.liveryReachOf(model), light = high => high * 1700;
  const { rim } = page.paintOwnBody({ views: { side: photoByHeight(page, 'side', besideHeight(up), up, light) } }, model);
  // The rim is looked at in rings about the middle of the wheel, and is as bright as the brighter part of that.
  const heights = [.22, .34, .46].flatMap(share => Array.from({ length: 48 }, (_, step) => model.wheelRadius * (1 + share * Math.sin(step * Math.PI / 24)))).sort((a, b) => a - b);
  const wanted = Math.pow(light(heights[Math.floor(heights.length * .7)]) / 255, 2.2) / .42;
  assert.ok(wanted > .15 && wanted < 1.6, `${wanted} is told apart`);
  for (const value of rim) near(value, wanted, wanted * .06);
});

test('photos of a tall car that agree on its light are left as they are, from the side and from above', () => {
  const page = drawingPage(), model = page.replayCarOf('yaris', 'aero'), { up } = page.liveryReachOf(model), light = high => Math.round(20 + high * 500);
  // How high what is seen from above lies, face by face.
  const { width: wide, height: deep } = page.carCaptureViews.top, place = page.carCapturePlace('top', up), high = new Float32Array(wide * deep);
  for (const { corners } of page.readLiveryMesh(model)) {
    const [a, b, c] = corners.map(place), area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(area) < 1e-6) continue;
    for (let y = Math.floor(Math.min(a[1], b[1], c[1])); y <= Math.max(a[1], b[1], c[1]); y++) for (let x = Math.floor(Math.min(a[0], b[0], c[0])); x <= Math.max(a[0], b[0], c[0]); x++) {
      const px = x + .5 - a[0], py = y + .5 - a[1], s = (px * (c[1] - a[1]) - (c[0] - a[0]) * py) / area, t = ((b[0] - a[0]) * py - px * (b[1] - a[1])) / area;
      if (s >= -.001 && t >= -.001 && s + t <= 1.001) high[y * wide + x] = Math.max(high[y * wide + x], a[2] + s * (b[2] - a[2]) + t * (c[2] - a[2]));
    }
  }
  const views = { side: photoByHeight(page, 'side', besideHeight(up), up, light), top: photoByHeight(page, 'top', i => high[i], up, light) };
  const sheet = page.paintOwnBody({ views }, model), pixels = sheet.pixels(), at = (row, x) => pixels[(row * sheet.width + x) * 4];
  // On the door, and in the middle of the roof.
  const row = 150, x = 560, roof = Math.floor(deep / 2) * wide + 420;
  near(at(page.replayRacingSheet.side[0] + row, x), light(besideHeight(up)(row * 1024, 1024, 256)), 4);
  near(at(page.replayRacingSheet.top[0] + Math.floor(deep / 2), 420), light(high[roof]), 4);
});

// A canvas and a page that take everything, and write down what was asked of them.
function notedCanvas(notes) {
  const canvas = { width: 300, height: 150 };
  const context = new Proxy({ getImageData: (_x, _y, wide, tall) => ({ data: new Uint8ClampedArray(wide * tall * 4) }), createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }) },
    { get: (own, name) => own[name] ?? ((...args) => { notes.push([name, ...args]); }), set: () => true });
  return Object.assign(canvas, { getContext: () => context });
}

test('the racing livery of a car is drawn as high as its pictures go', () => {
  const notes = [], page = load({ document: { createElement: () => notedCanvas(notes) }, Path2D: class {} });
  for (const type of ['yaris', 'supra']) {
    notes.length = 0;
    const model = page.replayCarOf(type, 'aero'), { up } = page.liveryReachOf(model);
    assert.ok(page.paintRacingLivery('mrdBlade', model));
    const upright = notes.filter(([name, , down]) => name === 'scale' && down < -100).map(([, , down]) => down);
    // The sides twice, before and after their logos, and the two ends.
    assert.equal(upright.length, 6);
    for (const down of upright) near(down, -256 / up);
  }
});

test('the car is drawn with its pictures as high as they were made', () => {
  assert.match(app.replayCarFragmentShader, /\(liveryReach\.z - panel\.y\) \* scale/);
  assert.match(app.replayCarFragmentShader, /detailEnds \+ down/);
  for (const [type, ends] of [['yaris', 635], ['supra', 576]]) {
    const notes = [], values = {};
    const gl = new Proxy({ isContextLost: () => false, getProgramParameter: () => true, getUniformLocation: (_program, name) => name, getAttribLocation: () => 0, createProgram: () => ({}), createTexture: () => ({}), createBuffer: () => ({}), getExtension: () => null },
      { get: (own, name) => own[name] ?? (/^uniform/.test(name) ? (at, ...rest) => { values[at] = rest; } : () => {}) });
    const page = load({ document: { createElement: () => { const canvas = notedCanvas(notes), { getContext } = canvas; return Object.assign(canvas, { getContext: kind => kind === 'webgl' ? gl : getContext() }); } } });
    const model = page.replayCarOf(type, 'aero'), { up } = page.liveryReachOf(model), car = page.createReplayCar(model);
    car.paint({ canvas: { width: 100, height: 60 }, drawImage() {} }, ([x, y, z]) => [x, y, z + 3], { focal: 100, near: .1, reach: 10, heading: 0, paint: 'rgb(9,9,9)', steer: 0, distance: 0, roll: 0, pitch: 0, smoke: [], light: [1, 1, 1] });
    assert.deepEqual(values.liveryReach.map(Number), [page.liveryReach.along, page.liveryReach.across, up]);
    // The ends are looked for where the sheet has them.
    near(values.detailEnds[0] * 1024, ends);
    assert.ok(notes.some(([name, x, y, , tall]) => name === 'rect' && x === 0 && y === ends && Math.abs(tall - up * page.replayDetailSheet.scale) < 1e-9));
  }
});

test('the screen for the photos shows the whole height of a tall car, and keeps it with each photo', async () => {
  const drawn = [], designs = [], nodes = [], steps = [], quiet = () => {};
  const createElement = tag => {
    const node = { ...notedCanvas([]), tag, children: [], dataset: {}, style: {}, clientWidth: 390, clientHeight: 500, setAttribute: quiet, addEventListener: quiet, append: quiet, replaceChildren: quiet, showModal() { node.open = true; }, close: quiet };
    if (tag === 'canvas') { const plain = node.getContext(); node.getContext = () => new Proxy(plain, { get: (own, name) => name === 'drawImage' ? (...args) => drawn.push([node, ...args]) : own[name], set: () => true }); }
    nodes.push(node);
    return node;
  };
  const page = load({ document: { createElement, addEventListener: quiet, body: createElement('body') }, setUiText: quiet, bindUiText: quiet, uiText: key => key, garageShades: () => ({}), requestAnimationFrame: step => steps.push(step), cancelAnimationFrame: quiet,
    URL: { createObjectURL: () => 'blob:', revokeObjectURL: quiet }, Image: class { naturalWidth = 800; naturalHeight = 600; async decode() {} }, designs },
    // The picture itself is told of above.
    'paintOwnBody = design => (designs.push(design), { color: [1, 2, 3] });\n');
  const screen = page.createCaptureScreen({ viewer: { previewCar: (...given) => { folded.push(given[7]); } } }), folded = [];
  const { up } = page.liveryReachOf(page.replayCarOf('yaris', 'aero'));
  screen.start({ carType: 'yaris', carKit: 'aero', carWing: 'own' });
  const file = nodes.find(node => node.type === 'file'), go = nodes.find(node => node.className === 'captureGo'), shown = nodes.find(node => node.className === 'captureCanvas');
  for (const name of page.carCaptureNames) {
    const { wide, tall } = page.carCaptureReach(name, up), [, , , , width, height] = drawn.filter(([on]) => on === shown).at(-1);
    near(height / width, tall / wide, 1e-9);
    file.files = [{}];
    file.onchange();
    await new Promise(resolve => setTimeout(resolve));
    go.onclick();
  }
  assert.deepEqual(designs.map(({ views }) => page.carCaptureNames.map(name => views[name].up)).at(-1), page.carCaptureNames.map(() => up));
  // Headlamps that fold away are seen as the outlines had them.
  for (const step of steps.splice(0)) step(0);
  assert.ok(folded.length && folded.every(Boolean));
});

// A stand-in for the browser's storage, as in the test of the kept drives.
function fakeStorage(kept = new Map()) {
  return { kept, open() {
    const request = {};
    setTimeout(() => {
      const fresh = !kept.size;
      request.result = {
        createObjectStore: name => kept.set(name, new Map()),
        transaction() {
          const transaction = { objectStore: name => ({
            put: record => void kept.get(name).set(record.id, structuredClone(record)), delete: id => void kept.get(name).delete(id),
            get(id) { const reading = { result: structuredClone(kept.get(name).get(id)) }; setTimeout(() => reading.onsuccess?.()); return reading; }, getAll: () => ({ result: [...kept.get(name).values()].map(record => structuredClone(record)) }),
          }) };
          setTimeout(() => setTimeout(() => transaction.oncomplete()));
          return transaction;
        },
      };
      if (fresh) request.onupgradeneeded();
      request.onsuccess();
    });
    return request;
  } };
}

test('a car is kept with its photos, replaced when it is changed, and gone when it is taken down', async () => {
  const indexedDB = fakeStorage(), bodies = load().createOwnBodies({ indexedDB });
  const image = { toBlob: done => done(new Blob(['photo'], { type: 'image/jpeg' })) }, views = { side: { image, corners: [[0, 0]] } };
  const card = { name: 'ミツバ号', carType: 'supra', carKit: 'aero', color: [1, 2, 3], photo: 'data:' };
  let told = 0;
  bodies.watch(() => told++);
  const first = await bodies.save({ ...card, views, light: 1.2 });
  assert.ok(app.isOwnBody(first));
  assert.ok(bodies.worn(first));
  const second = await bodies.save({ ...card, name: '二号', views }, first);
  assert.equal(bodies.card(first), null);
  assert.equal(bodies.worn(first), null);
  assert.deepEqual([...indexedDB.kept.get('pictures').keys()], [second]);
  assert.deepEqual(Object.keys(indexedDB.kept.get('pictures').get(second).views), ['side']);
  // Another visit finds it, by its card alone until it is worn.
  const later = load().createOwnBodies({ indexedDB });
  assert.equal(later.loaded, false);
  await later.load();
  assert.deepEqual([later.loaded, later.cards.length, later.card(second).name, later.worn(second)], [true, 1, '二号', null]);
  await later.remove(second);
  assert.deepEqual([later.cards.length, indexedDB.kept.get('bodies').size, indexedDB.kept.get('pictures').size], [0, 0, 0]);
  assert.equal(told, 2);
});

test('a car kept before the taller pictures is still there, and its photos keep their height when it is kept again', async () => {
  const corners = [[0, 0], [1024, 0], [1024, 256], [0, 256]], bytes = new ArrayBuffer(4), id = 'own-old-1';
  const kept = new Map([['bodies', new Map([[id, { id, version: 1, saved: 1, name: '一号', carType: 'yaris', carKit: 'aero', color: [1, 2, 3], photo: 'data:' }]])],
    ['pictures', new Map([[id, { id, version: 1, light: 1.1, views: { side: { bytes, type: 'image/jpeg', corners } } }]])]]);
  const indexedDB = fakeStorage(kept), page = load({ Blob, URL: { createObjectURL: () => 'blob:', revokeObjectURL() {} }, Image: class { async decode() {} },
    document: { createElement: () => ({ getContext: () => ({ drawImage() {} }), toBlob: done => done(new Blob(['photo'], { type: 'image/jpeg' })) }) } });
  const bodies = page.createOwnBodies({ indexedDB });
  await bodies.load();
  assert.equal(bodies.cards.length, 1);
  assert.equal(await bodies.ready(id), true);
  const { views, light } = bodies.worn(id);
  assert.deepEqual([views.side.up, light, JSON.stringify(views.side.corners)], [page.liveryReach.up, 1.1, JSON.stringify(corners)]);
  assert.equal(kept.get('pictures').get(id).views.side.up, undefined);
  // One photo is taken anew: each of the two goes on telling its own height, also on another visit.
  const next = await bodies.save({ ...bodies.card(id), views: { ...views, other: { ...views.side, up: .38 } }, light }, id);
  const later = page.createOwnBodies({ indexedDB });
  await later.load();
  assert.equal(await later.ready(next), true);
  assert.deepEqual([later.worn(next).views.side.up, later.worn(next).views.other.up], [page.liveryReach.up, .38]);
});

// A page with a car kept in its storage, as `card` and `pictures` tell it.
async function openKept(cards, pictures = []) {
  const byId = list => new Map(list.map(record => [record.id, record])), kept = new Map([['bodies', byId(cards)], ['pictures', byId(pictures)]]);
  const page = load({ Blob, URL: { createObjectURL: () => 'blob:', revokeObjectURL() {} }, Image: class { async decode() {} },
    document: { createElement: () => ({ getContext: () => ({ drawImage() {} }) }) } });
  const bodies = page.createOwnBodies({ indexedDB: fakeStorage(kept) });
  await bodies.load();
  return { bodies, kept, page };
}
const plain = value => JSON.parse(JSON.stringify(value));

test('a kept card is handed on as it was written, and what is broken of one is left out', async () => {
  const good = { id: 'own-a-1', version: 1, saved: 9, name: '', carType: 'supra', carKit: 'aero', carWing: 'duck', color: [1.5, 2, 3], photo: 'data:image/png;base64,AA' };
  // From before there was a wing to choose.
  const { carWing, ...old } = { ...good, id: 'own-b-1', saved: 8 };
  const broken = { ...good, id: 'own-c-1', saved: 10n, name: { toString: 1 }, carType: 5, carKit: [], carWing: {}, photo: new Uint8Array(4) };
  const colors = ['red', [1, 2], [1, 2, '3'], [1, 2, NaN], [1n, 2n, 3n]].map((color, i) => ({ ...good, id: `own-d-${i}`, saved: 7 - i, color }));
  const { bodies, kept } = await openKept([broken, ...colors, old, good]);
  assert.deepEqual(plain(bodies.cards.slice(0, 2)), [good, old]);
  assert.deepEqual(Object.keys(bodies.card(good.id)), Object.keys(good));
  assert.equal(bodies.cards.length, 8);
  assert.deepEqual(plain(colors.map(({ id }) => bodies.card(id).color ?? null)), [null, null, null, null, null]);
  const { name, carType, carKit, carWing: wing, photo, color } = bodies.card(broken.id);
  assert.deepEqual([name, carType, carKit, wing, photo], [undefined, undefined, undefined, undefined, undefined]);
  assert.deepEqual(plain(color), good.color);
  // It is only read that way: what is kept is left as it is until the car is taken down.
  assert.equal(kept.get('bodies').get(broken.id).carType, 5);
  await bodies.remove(broken.id);
  assert.equal(kept.get('bodies').has(broken.id), false);
});

test('a side whose photo is broken is one that was not taken, and the others are worn', async () => {
  const id = 'own-a-1', card = { id, version: 1, saved: 1, name: '', carType: 'supra', carKit: 'aero', color: [1, 2, 3], photo: '' };
  const corners = [[-20.5, 0], [1024, 0], [1024, 256], [0, 256]], bytes = new ArrayBuffer(4), type = 'image/jpeg', good = { bytes, type, corners, up: .34 };
  const read = async (views, light = 1.1) => {
    const { bodies } = await openKept([card], [{ id, version: 1, light, views }]);
    assert.equal(await bodies.ready(id), true);
    return bodies.worn(id);
  };
  const whole = await read({ side: good, other: { bytes, type, corners }, top: { ...good, up: undefined } });
  assert.deepEqual([Object.keys(whole.views), plain(whole.views.side.corners), whole.views.side.up, whole.light], [['side', 'other', 'top'], corners, .34, 1.1]);
  const broken = [{ corners: undefined }, { corners: 'all' }, { corners: [[0, 0], null] }, { corners: [[0, NaN]] }, { corners: Array(65).fill([0, 0]) },
    { up: 'high' }, { up: NaN }, { up: 0 }, { bytes: undefined }, { bytes: new ArrayBuffer(0) }];
  for (const wrong of broken) assert.deepEqual(Object.keys((await read({ side: { ...good, ...wrong }, other: good })).views), ['other'], JSON.stringify(wrong));
  assert.deepEqual([Object.keys((await read(undefined)).views), (await read({ side: good }, 'bright')).light], [[], 1]);
});

test('a card that another page broke meanwhile is looked at when the car is changed', async () => {
  const id = 'own-a-1', card = { id, version: 1, saved: 1, name: 'one', carType: 'supra', carKit: 'aero', color: [1, 2, 3], photo: '' };
  const { bodies, kept } = await openKept([card]);
  kept.get('bodies').set(id, { ...card, color: 'red' });
  await bodies.change(id, { carKit: 'stock' });
  assert.deepEqual([bodies.card(id).carKit, bodies.card(id).name, bodies.card(id).color], ['stock', 'one', undefined]);
});

test('only a car of one\'s own has its kind of name', () => {
  for (const id of ['own-abc-1', 'own-draft']) assert.equal(app.isOwnBody(id), true);
  for (const id of [null, undefined, 'mrdBlade', 'original', 'own-', 'own-<b>', {}]) assert.equal(app.isOwnBody(id), false);
});
