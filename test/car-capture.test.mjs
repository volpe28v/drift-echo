import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from '../test-support/page-context.mjs';
import { readPageScripts } from '../test-support/page-scripts.mjs';

const source = readPageScripts('replay-car-model.js', 'replay-car-types.js', 'replay-livery.js', 'replay-car-finish.js', 'replay-cabin-logos.js',
  'replay-logos.js', 'replay-racing.js', 'replay-cabin.js', 'replay-glow.js', 'replay-car.js', 'car-capture.js', 'capture-screen.js')
  + '\n({ carCaptureViews, carCaptureNames, carCaptureReach, carCapturePlace, readCarCaptureSide, moveCarCapturePhoto, insideCarCapture, shrinkCarCapture, fillCarCapture, matchCarCaptures, layCarCapture, cutCarCapture, createOwnBodies, isOwnBody, readLiveryMesh, replayCarOf, replayCarStuff, liveryReach, liveryReachOf, drawCarCaptureGuide, fitCarCapture, squareCarCapture, replayCarTypes, replayWingsFor, replayDetailSheet, replayDetailSheetOf, paintOwnBody, createCaptureScreen, paintRacingLivery, createReplayCar, replayRacingSheet, replayCarFragmentShader, replayCarVertexShader, ownLampsOf, readOwnMesh, readRaisedLamps, foldCarCaptureLids, ownBodies })';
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
  assert.deepEqual([...tall], ['yaris', 'evo6']);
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
const drawingPage = (more = {}, script = '') => load({ ...more, document: { createElement: () => pixelCanvas() }, Uint8ClampedArray,
  ImageData: class { constructor(width, height) { Object.assign(this, { width, height, data: new Uint8ClampedArray(width * height * 4) }); } } }, script);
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

test('a car whose headlamps fold away is photographed with them folded or up, and is remembered so', async () => {
  // Cars from before there was a choice were laid to the outline of their day.
  const at = record => app.ownLampsOf(record);
  assert.deepEqual(['sedan', '180sx', 'fd3s', 'supra'].map(carType => at({ carType })), ['up', 'up', 'folded', 'folded']);
  assert.deepEqual([at({ carType: 'sedan', lamps: 'folded' }), at({ carType: 'fd3s', lamps: 'up' }), at({ carType: 'sedan', lamps: 'ajar' })], ['folded', 'up', 'up']);
  const card = (id, carType, lamps) => ({ id, version: 1, saved: 1, name: id, carType, carKit: 'aero', color: [1, 2, 3], photo: 'data:', ...(lamps && { lamps }) });
  const cards = [card('own-a', 'sedan'), card('own-b', 'sedan', 'folded'), card('own-c', 'fd3s'), card('own-d', 'fd3s', 'up'), card('own-e', '180sx', 7), card('own-f', 'supra', 'up')];
  const { bodies, kept, page } = await openKept(cards, cards.map(({ id }) => ({ id, version: 1, light: 1, views: {} })));
  const up = { 'own-a': 'sedan', 'own-b': null, 'own-c': null, 'own-d': 'fd3s', 'own-e': '180sx', 'own-f': 'supra' };
  // Told by the card before the photos are read, and by those after that. Another type that wears the car is left as it is.
  for (const read of [false, true]) for (const { id, carType } of cards) {
    if (read) { assert.equal(await bodies.ready(id), true); assert.equal(bodies.worn(id).up, up[id]); }
    for (const kit of ['aero', 'stock']) assert.equal(bodies.standsUp(id, page.replayCarOf(carType, kit, 'duck')), Boolean(up[id]) && carType !== 'supra', `${id} ${read}`);
    assert.equal(bodies.standsUp(id, page.replayCarOf(carType === 'sedan' ? '180sx' : 'sedan', 'aero')), false);
  }
  assert.equal(bodies.standsUp('mrdBlade', page.replayCarOf('sedan', 'aero')), false);
  // Photos may be asked for before the cards are known, and a new setting changes nothing of this.
  const early = page.createOwnBodies({ indexedDB: fakeStorage(kept) });
  assert.equal((await early.read('own-a')).up, 'sedan');
  await bodies.change('own-d', { carKit: 'stock' });
  assert.deepEqual([kept.get('bodies').get('own-d').lamps, bodies.standsUp('own-d', page.replayCarOf('fd3s', 'stock'))], ['up', true]);
});

test('with the headlamps up the outline has them, and so has the picture that the car wears', () => {
  for (const type of ['sedan', '180sx', 'fd3s']) {
    const model = app.replayCarOf(type, 'aero'), { headlight } = app.replayCarStuff, { up } = app.liveryReachOf(model);
    const lamps = raised => { const { kinds } = app.readCarCaptureSide(app.readOwnMesh(model, raised), 'nose', undefined, up); return kinds.reduce((sum, kind) => sum + (kind === headlight ? 1 : 0), 0); };
    assert.ok(lamps(true) > lamps(false) + 400, `${type}: ${lamps(false)} ${lamps(true)}`);
  }
  // What is taken from the photo follows it, for the type of the photo alone.
  const page = drawingPage(), model = page.replayCarOf('sedan', 'stock'), { up } = page.liveryReachOf(model);
  const painted = raised => Buffer.from(page.paintOwnBody({ views: { nose: photoByHeight(page, 'nose', besideHeight(up), up, high => high * 700) }, up: raised }, model).pixels());
  assert.ok(!painted('sedan').equals(painted(null)));
  assert.ok(painted('fd3s').equals(painted(null)));
});

test('the screen for the photos asks a car that folds its headlamps away which way they are, and keeps the answer', async () => {
  const nodes = [], guides = [], tried = [], saved = [], folded = [], quiet = () => {};
  const createElement = tag => {
    const node = { ...notedCanvas([]), tag, children: [], dataset: {}, style: {}, told: {}, clientWidth: 375, clientHeight: 400, setAttribute(name, value) { node.told[name] = value; }, addEventListener: quiet, append: quiet, replaceChildren: quiet, showModal() { node.open = true; },
      close: quiet, toDataURL: () => 'data:', toBlob: done => done(new Blob(['photo'], { type: 'image/jpeg' })) };
    nodes.push(node);
    return node;
  };
  const page = load({ document: { createElement, addEventListener: quiet, body: createElement('body') }, setUiText: (node, key) => { node.key = key; }, bindUiText: quiet, uiText: key => key, garageShades: () => ({}), requestAnimationFrame: quiet, cancelAnimationFrame: quiet,
    Blob, URL: { createObjectURL: () => 'blob:', revokeObjectURL: quiet }, Image: class { naturalWidth = 800; naturalHeight = 600; async decode() {} }, guides, tried, saved }, `
    drawCarCaptureGuide = (model, name, color, up) => { guides.push([name, up]); return {}; };
    paintOwnBody = design => (tried.push(design.up), { color: [1, 2, 3] });\n`);
  Object.assign(page.ownBodies, { tryOn: design => tried.push(design.up), save: async card => { saved.push(card); return 'own-x'; } });
  const screen = page.createCaptureScreen({ viewer: { previewCar: (...given) => { folded.push(given[7]); return true; } } });
  screen.start({ carType: 'sedan', carKit: 'aero', carWing: 'own' });
  const choice = nodes.find(({ className }) => className === 'captureLamps'), on = key => nodes.find(node => node.key === key), pressed = () => ['captureLampsFolded', 'captureLampsUp'].map(key => on(key).told['aria-pressed']);
  assert.deepEqual([choice.hidden, ...pressed()], [false, 'true', 'false']);
  on('captureLampsUp').onclick();
  assert.deepEqual([...pressed(), on('captureLampsUp').disabled, on('captureLampsFixed').hidden], ['false', 'true', false, true]);
  const file = nodes.find(node => node.type === 'file'), go = nodes.find(node => node.className === 'captureGo');
  for (const name of page.carCaptureNames) {
    file.files = [{}];
    file.onchange();
    await new Promise(resolve => setTimeout(resolve));
    assert.deepEqual([...guides.at(-1)], [name, true]);
    go.onclick();
  }
  // To take one again changes nothing of that: the others show them as they were.
  nodes.findLast(node => node.tag === 'button' && node.onclick && node.className === '').onclick();
  assert.deepEqual(['captureLampsFolded', 'captureLampsUp'].map(key => [on(key).disabled, on(key).hidden]), [[true, true], [true, false]]);
  assert.equal(on('captureLampsFixed').hidden, false);
  file.files = [{}];
  file.onchange();
  await new Promise(resolve => setTimeout(resolve));
  go.onclick();
  assert.deepEqual(tried.slice(-2), ['sedan', 'sedan']);
  await on('captureSave').onclick();
  assert.deepEqual([saved.at(-1).lamps, saved.at(-1).carType], ['up', 'sedan']);
  // A kept car opens as it was taken, one from before the choice as its outline was, and a car without such lamps is not asked.
  for (const [carType, lamps, hidden, wanted] of [['sedan', undefined, false, 'up'], ['sedan', 'folded', false, 'folded'], ['fd3s', undefined, false, 'folded'], ['fd3s', 'up', false, 'up'], ['supra', undefined, true, undefined]]) {
    screen.start({ carType, carKit: 'aero', carWing: 'own', card: { id: 'own-x', carType, lamps }, views: { side: { image: {}, corners: [], up: .36 } } });
    assert.equal(choice.hidden, hidden, carType);
    await on('captureSave').onclick();
    assert.equal(saved.at(-1).lamps, wanted, `${carType} ${lamps}`);
  }
  // Begun anew there is a choice again.
  screen.start({ carType: 'sedan', carKit: 'aero', carWing: 'own' });
  assert.deepEqual([...pressed(), on('captureLampsUp').disabled, on('captureLampsUp').hidden, on('captureLampsFixed').hidden], ['true', 'false', false, false, true]);
});

test('folded away, lamps that were up in the photos leave nothing of themselves on the bonnet but their lids', () => {
  const page = drawingPage();
  for (const type of ['sedan', '180sx', 'fd3s']) {
    const model = page.replayCarOf(type, 'aero'), { up } = page.liveryReachOf(model), { headlight } = page.replayCarStuff;
    const { width, height, kinds } = page.readCarCaptureSide(page.readOwnMesh(model, true), 'top', undefined, up), count = width * height;
    // A grey car on green, whose lamps are blue from above wherever they are not painted, and whose lids are darker than its bonnet.
    const folded = page.readCarCaptureSide(page.readOwnMesh(model, false), 'top', undefined, up).kinds;
    const pixels = new Uint8ClampedArray(count * 4), keep = new Uint8Array(count);
    for (let i = 0; i < count; i++) {
      keep[i] = kinds[i] >= 0 ? 1 : 0;
      pixels.set(!keep[i] ? [0, 255, 0, 255] : kinds[i] === headlight && folded[i] !== headlight ? [0, 0, 255, 255] : [200, 200, 200, 255], i * 4);
    }
    const place = page.carCapturePlace('top', up), over = (faces, mark) => {
      for (const { corners } of faces) {
        const [a, b, c] = corners.map(place), turn = ([ax, ay], [bx, by], x, y) => (bx - ax) * (y - ay) - (by - ay) * (x - ax), [xs, ys] = [0, 1].map(k => [a[k], b[k], c[k]]);
        for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= Math.min(height - 1, Math.max(...ys)); y++) for (let x = Math.max(0, Math.floor(Math.min(...xs))); x <= Math.min(width - 1, Math.max(...xs)); x++) {
          const sides = [[a, b], [b, c], [c, a]].map(([from, to]) => turn(from, to, x + .5, y + .5));
          if (sides.every(value => value >= 0) || sides.every(value => value <= 0)) mark(y * width + x);
        }
      }
    };
    over(page.readRaisedLamps(model).filter(({ kind }) => kind !== headlight), i => { if (pixels[i * 4] === 200) pixels.fill(140, i * 4, i * 4 + 3); });
    const lids = new Uint8Array(count);
    over(page.readRaisedLamps(model, 0), i => { lids[i] = 1; });
    // Laid by hand a photo is some pixels off: half a hundredth of its width leaves no more of them there than
    // none, and twice that none around the lids.
    const taken = page.shrinkCarCapture(keep, width, height, 5);
    for (const [right, down] of [[0, 0], [5, 5], [-5, 5], [5, -5], [-5, -5], [10, 10], [-10, 10], [10, -10], [-10, -10]]) {
      const photo = new Uint8ClampedArray(count * 4), kept = taken.slice();
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const from = (Math.min(height - 1, Math.max(0, y - down)) * width + Math.min(width - 1, Math.max(0, x - right))) * 4;
        photo.set(pixels.subarray(from, from + 4), (y * width + x) * 4);
      }
      // What is off at the edges of the car is another matter.
      for (let i = 0; i < count; i++) if (photo[i * 4 + 1] === 255) kept[i] = 0;
      const before = photo.slice();
      page.foldCarCaptureLids(model, { width, height, pixels: photo, keep: kept }, up);
      let gone = 0, left = [];
      for (let i = 0; i < count; i++) {
        if (taken[i] && before[i * 4] !== 200) gone++;
        if (!kept[i]) continue;
        if (!(lids[i] && Math.abs(right) > 5) && ![0, 1, 2].every(k => photo[i * 4 + k] > 190 && photo[i * 4 + k] < 210)) left.push([i % width, Math.floor(i / width), ...photo.slice(i * 4, i * 4 + 3)].join());
      }
      assert.ok(!left.length && gone > 50, `${type} ${right} ${down}: ${left.join(' ')} ${gone}`);
    }
  }
});

test('a wing of another color than the bonnet does not run into it or the lids, wherever the lamps were laid by hand', () => {
  const page = drawingPage(), model = page.replayCarOf('sedan', 'aero'), { up } = page.liveryReachOf(model), { paint, dark } = page.replayCarStuff;
  const [stood, folded] = [true, false].map(raised => page.readCarCaptureSide(page.readOwnMesh(model, raised), 'top', undefined, up)), { width, height, kinds } = stood, count = width * height;
  for (const wing of [[235, 235, 235], [200, 40, 40]]) for (const [right, down] of [[0, 0], [5, 5], [-5, 5], [5, -5], [-5, -5]]) {
    // Wings of their own color beside a bonnet and lids that are black.
    const photo = new Uint8ClampedArray(count * 4).fill(255), keep = new Uint8Array(count);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = y * width + x, from = Math.min(height - 1, Math.max(0, y - down)) * width + Math.min(width - 1, Math.max(0, x - right));
      keep[i] = kinds[i] >= 0 && kinds[from] >= 0 ? 1 : 0;
      photo.set(kinds[from] === paint ? wing : [40, 40, 40], i * 4);
    }
    const kept = page.shrinkCarCapture(keep, width, height, 5);
    page.foldCarCaptureLids(model, { width, height, pixels: photo, keep: kept }, up);
    page.fillCarCapture(photo, kept, width, height);
    // Well inside what is dark with the lamps folded, and about them.
    const place = page.carCapturePlace('top', up), ys = page.readRaisedLamps(model, 0).flatMap(({ corners }) => corners.map(corner => place(corner)[1])), xs = page.readRaisedLamps(model, 0).flatMap(({ corners }) => corners.map(corner => place(corner)[0]));
    const black = page.shrinkCarCapture(folded.kinds.map(kind => kind === dark ? 1 : 0), width, height, 8);
    // The wing is still one, up to the lamps.
    const plain = page.shrinkCarCapture(folded.kinds.map((kind, i) => kind === paint ? 1 : 0), width, height, 8);
    let seen = 0, wrong = 0, wings = 0, faded = 0;
    for (let y = Math.floor(Math.min(...ys)) - 20; y < Math.max(...ys) + 20; y++) for (let x = Math.floor(Math.min(...xs)) - 30; x < Math.max(...xs); x++) {
      const i = y * width + x;
      if (plain[i]) {
        wings++;
        if (wing.some((value, k) => Math.abs(photo[i * 4 + k] - value) > 30)) faded++;
      }
      if (!black[i]) continue;
      seen++;
      if (photo[i * 4] > 60) wrong++;
    }
    assert.ok(seen > 5000 && wrong < seen * .005, `${wing} ${right} ${down}: ${wrong} of ${seen}`);
    assert.ok(wings > 500 && faded < wings * .02, `${wing} ${right} ${down}: ${faded} of ${wings} of the wings`);
  }
});

test('a lid of another color than the bonnet has that up to its edge, also from a photo that was laid far off', () => {
  const page = drawingPage(), model = page.replayCarOf('sedan', 'aero'), { up } = page.liveryReachOf(model), { width, height } = page.carCaptureViews.top, count = width * height, place = page.carCapturePlace('top', up);
  const boundsOf = raised => [1, -1].map(side => {
    const points = page.readRaisedLamps(model, raised).filter(({ kind, corners }) => kind === page.replayCarStuff.dark && corners[0][2] * side > 0).flatMap(({ corners }) => corners.map(place));
    return [0, 1].flatMap(k => [Math.min(...points.map(point => point[k])), Math.max(...points.map(point => point[k]))]);
  });
  for (const [right, down] of [[0, 0], [10, 10], [-10, 10], [10, -10], [-10, -10]]) {
    const pixels = new Uint8ClampedArray(count * 4).fill(40), keep = new Uint8Array(count).fill(1);
    // Soft at the edge, as a photo is.
    for (const [value, by] of [[140, 0], [235, 2]]) for (const [x0, x1, y0, y1] of boundsOf(1)) for (let y = Math.ceil(y0) + down + by; y < y1 + down - by; y++) {
      pixels.fill(value, (y * width + Math.ceil(x0) + right + by) * 4, (y * width + Math.floor(x1) + right - by) * 4);
    }
    page.foldCarCaptureLids(model, { width, height, pixels, keep }, up);
    // Its corners are cut off.
    for (const [x0, x1, y0, y1] of boundsOf(0)) for (let y = Math.ceil(y0) + 10; y < y1 - 10; y++) for (let x = Math.ceil(x0) + 4; x < x1 - 10; x++) {
      const i = y * width + x;
      assert.ok(keep[i] && pixels[i * 4] > 200, `${right} ${down}: ${pixels[i * 4]} at ${x} ${y}`);
    }
    // What was a wall of the lamp lies under the bonnet, and nothing of its lid is seen there.
    for (const [x0, , y0, y1] of boundsOf(0)) for (let y = Math.ceil(y0) + 10; y < y1 - 10; y++) for (let x = Math.floor(x0) - 8; x < x0 - 1; x++) {
      const i = y * width + x;
      assert.ok(pixels[i * 4] < 60, `${right} ${down}: ${pixels[i * 4]} behind the lid at ${x} ${y}`);
    }
  }
});

test('stripes that run past the lamps and over their lids are whole again when they are folded', () => {
  const page = drawingPage(), { headlight } = page.replayCarStuff;
  for (const type of ['sedan', '180sx', 'fd3s']) {
    const model = page.replayCarOf(type, 'aero'), { up } = page.liveryReachOf(model), { width, height, kinds } = page.readCarCaptureSide(page.readOwnMesh(model, true), 'top', undefined, up), count = width * height;
    const corners = page.readRaisedLamps(model, 0).flatMap(face => face.corners.map(page.carCapturePlace('top', up))), [xs, ys] = [0, 1].map(k => corners.map(corner => corner[k]));
    const inner = Math.min(...ys.map(y => Math.abs(y - height / 2)));
    // Along the car from its nose to its tail, on both sides: a lid that folds stays as far from the middle of the car as it was.
    const paintAt = y => {
      const out = Math.abs(y + .5 - height / 2) - inner;
      return out > -8 && out < 22 ? [40, 42, 46] : out > -14 && out < -8 ? [240, 200, 60] : [220, 42, 56];
    };
    const pixels = new Uint8ClampedArray(count * 4).fill(255), keep = new Uint8Array(count);
    for (let i = 0; i < count; i++) {
      keep[i] = kinds[i] >= 0 ? 1 : 0;
      pixels.set(kinds[i] === headlight ? [150, 150, 150] : paintAt(Math.floor(i / width)), i * 4);
    }
    const kept = page.shrinkCarCapture(keep, width, height, 5), known = kept.slice();
    page.foldCarCaptureLids(model, { width, height, pixels, keep: kept }, up);
    page.fillCarCapture(pixels, kept, width, height);
    let seen = 0, wrong = 0;
    for (let y = Math.floor(Math.min(...ys)); y < Math.max(...ys); y++) for (let x = Math.floor(Math.min(...xs)) - 24; x < Math.max(...xs) - 10; x++) {
      const i = y * width + x, wanted = paintAt(y);
      if (!known[i] || [-3, 3].some(step => paintAt(y + step).join() !== wanted.join())) continue;
      seen++;
      if (wanted.some((value, k) => Math.abs(pixels[i * 4 + k] - value) > 60)) wrong++;
    }
    assert.ok(seen > 3000 && wrong < seen * .03, `${type}: ${wrong} of ${seen}`);
  }
});

test('a wing that begins close beside the lamps keeps its color there, and the bonnet does not go on over it', () => {
  const page = drawingPage(), model = page.replayCarOf('sedan', 'aero'), { up } = page.liveryReachOf(model), { width, height } = page.carCaptureViews.top, count = width * height, place = page.carCapturePlace('top', up);
  const corners = [0, 1].flatMap(raised => page.readRaisedLamps(model, raised)).flatMap(face => face.corners.map(place)), out = Math.max(...corners.map(([, y]) => Math.abs(y - height / 2)));
  const xs = page.readRaisedLamps(model, 0).flatMap(face => face.corners.map(corner => place(corner)[0]));
  const pixels = new Uint8ClampedArray(count * 4), keep = new Uint8Array(count).fill(1), besideOf = i => Math.abs(Math.floor(i / width) + .5 - height / 2) - out;
  for (let i = 0; i < count; i++) pixels.fill(besideOf(i) > 2 ? 235 : 40, i * 4, i * 4 + 3);
  page.foldCarCaptureLids(model, { width, height, pixels, keep }, up);
  page.fillCarCapture(pixels, keep, width, height);
  for (let i = 0; i < count; i++) {
    const x = i % width;
    if (x > Math.min(...xs) + 10 && x < Math.max(...xs) - 10 && besideOf(i) > 4) assert.ok(pixels[i * 4] > 140, `${pixels[i * 4]} at ${x} ${Math.floor(i / width)}`);
  }
});

test('the shine of the bonnet runs on over a lid that is folded away, but for a lid of another color', () => {
  const page = drawingPage(), { width, height } = page.carCaptureViews.top, count = width * height;
  for (const type of ['sedan', '180sx', 'fd3s']) {
    const model = page.replayCarOf(type, 'aero'), { up } = page.liveryReachOf(model), place = page.carCapturePlace('top', up);
    // The walls of a lamp lie under the bonnet when it is folded: its lid is what faces up in both.
    const span = ({ corners }) => { const [a, b, c] = corners.map(place); return Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])); }, raised = page.readRaisedLamps(model);
    const middles = page.readRaisedLamps(model, 0).filter((face, i) => span(raised[i]) > span(face) / 2).map(({ corners }) => corners.map(place).reduce(([x, y], [u, v]) => [x + u / 3, y + v / 3], [0, 0]).map(Math.floor));
    for (const [lid, runsOn] of [[120, true], [20, false]]) {
      // Brighter and brighter to the front, with lids of a single color.
      const bonnet = i => 110 + (i % width - width * .8) * .4, pixels = new Uint8ClampedArray(count * 4), keep = new Uint8Array(count).fill(1);
      for (let i = 0; i < count; i++) pixels.fill(bonnet(i), i * 4, i * 4 + 3);
      for (const { corners } of page.readRaisedLamps(model)) {
        const [xs, ys] = [0, 1].map(k => corners.map(corner => place(corner)[k]));
        for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++) pixels.fill(lid, (y * width + Math.floor(Math.min(...xs))) * 4, (y * width + Math.ceil(Math.max(...xs))) * 4);
      }
      page.foldCarCaptureLids(model, { width, height, pixels, keep }, up);
      const shown = middles.map(([x, y]) => y * width + x).filter(i => keep[i]);
      assert.ok(shown.length, type);
      for (const i of shown) assert.ok(Math.abs(pixels[i * 4] - (runsOn ? bonnet(i) : lid)) < 12, `${type} ${lid}: ${pixels[i * 4]} ${bonnet(i)}`);
    }
  }
});

test('the picture of a car has the lids laid back where its photos had the lamps up, and only there', () => {
  const folded = [], page = drawingPage({ folded }, 'foldCarCaptureLids = (model, picture) => folded.push(picture.width);\n');
  for (const [type, up, wanted] of [['sedan', 'sedan', [1024]], ['sedan', null, []], ['sedan', 'fd3s', []], ['supra', 'supra', []]]) {
    const model = page.replayCarOf(type, 'aero'), { up: reachUp } = page.liveryReachOf(model);
    folded.length = 0;
    page.paintOwnBody({ views: { top: photoByHeight(page, 'top', besideHeight(reachUp), reachUp, () => 128) }, up }, model);
    assert.deepEqual([...folded], wanted, `${type} ${up}`);
  }
});

test('the left lamp has the colors of the left side, and the walls of one that was up those of where it stood', () => {
  const shader = app.replayCarFragmentShader + app.replayCarVertexShader;
  assert.match(shader, /vec3 side = vec3\(1\., 1\., podded > \.5 \? mirror : 1\.\);\s*panel = position \/ positionScale \* side;\s*outward = normal \* side;/);
  assert.match(shader, /if \(raised > 2\.5\) top = mix\(stoodColor\(n\), top, smoothstep\(\.38, \.86, n\.y\)\);\s*if \(raised > 1\.5\) return/);
});

test('lamps that were up in the photos take their walls from where they stood, and other ones all from where they fold to', () => {
  const values = {}, sent = [];
  const gl = new Proxy({ isContextLost: () => false, getProgramParameter: () => true, getUniformLocation: (_program, name) => name, getAttribLocation: () => 0, createProgram: () => ({}), createTexture: () => ({}), createBuffer: () => ({}), getExtension: () => null,
    drawElements: () => { sent.push([values.podded ?? 0, values.raised ?? 0]); } }, { get: (own, name) => own[name] ?? (/^uniform/.test(name) ? (at, value) => { values[at] = value; } : () => {}) });
  const page = load({ document: { createElement: () => { const canvas = notedCanvas([]), { getContext } = canvas; return Object.assign(canvas, { getContext: kind => kind === 'webgl' ? gl : getContext() }); } } }, 'paintOwnBody = () => ({ plates: [0, 0, 2] });\n');
  const car = page.createReplayCar(page.replayCarOf('sedan', 'aero'));
  const lamps = up => {
    sent.length = 0;
    car.paint({ canvas: { width: 100, height: 60 }, drawImage() {} }, ([x, y, z]) => [x, y, z + 3], { focal: 100, near: .1, reach: 10, heading: 0, paint: 'rgb(9,9,9)', steer: 0, distance: 0, roll: 0, pitch: 0, smoke: [], light: [1, 1, 1], raised: 1, racing: { views: {}, up, mark: `m${up}` } });
    return JSON.stringify(sent.filter(([podded, raised]) => podded || raised > 1));
  };
  assert.equal(lamps('sedan'), '[[1,3],[1,3]]');
  for (const up of [null, 'fd3s']) assert.equal(lamps(up), '[[1,2],[1,2]]');
  // The body and the wheels never do.
  assert.equal(sent.at(-1)[0], 0);
});

test('every car has a switch for its headlamps in the cabin', () => {
  const gl = new Proxy({ isContextLost: () => false, getProgramParameter: () => true, createProgram: () => ({}), createTexture: () => ({}), createBuffer: () => ({}), getExtension: () => null }, { get: (own, name) => own[name] ?? (() => {}) });
  const switches = [], page = load({ switches, document: { createElement: () => { const canvas = notedCanvas([]), { getContext } = canvas; return Object.assign(canvas, { getContext: kind => kind === 'webgl' ? gl : getContext() }); } } }, 'createReplayCabin = () => ({ mirror: null, draw: ({ folds }) => switches.push(folds) });\n');
  for (const [type, at] of [['fd3s', 'lever'], ['sedan', 'dial'], ['180sx', 'button'], ['supra', 'lever'], ['f430', 'lever']]) {
    page.createReplayCar(page.replayCarOf(type, 'aero')).paintCabin(new Proxy({ canvas: { width: 100, height: 60 } }, { get: (own, name) => own[name] ?? (() => {}), set: () => true }), ([x, y, z]) => [x, y, z + 3], { focal: 100, scale: 1, driver: {}, dial: {}, paint: 'rgb(9,9,9)', light: [1, 1, 1], place: [0, 0], heading: 0 });
    assert.equal(switches.at(-1), at, type);
  }
});
