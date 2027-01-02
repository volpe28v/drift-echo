import { runInNewContext } from './page-context.mjs';
import { pageScripts, readPageScripts } from './page-scripts.mjs';
import { createStrictGl } from './strict-gl.mjs';

// Builds a garage without a graphics card and tells what was sent to be drawn. The light is the same everywhere: it is
// worked out for too long to be done in a test.
export function openGarages() {
  const source = readPageScripts(...pageScripts.filter(name => !['i18n.js', 'drift-dna.js'].includes(name)));
  let sent, places, order, ranges;
  const held = new Map();
  const pixels = (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) });
  const pen = canvas => {
    let depth = 0, last;
    // Each picture on the large sheet is painted inside a place that is cut out for it first.
    const own = { canvas, save() { depth++; }, restore() { depth--; }, rect(...place) { last = depth === 1 ? place : null; }, clip() { if (canvas.width === 2048 && last && places) places.push(last); last = null; },
      createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), createPattern: () => ({}), measureText: () => ({ width: 10 }),
      getImageData: (x, y, width, height) => pixels(width, height), createImageData: pixels };
    return new Proxy(own, { get: (target, name) => target[name] ?? (() => {}) });
  };
  const createElement = () => {
    const canvas = { width: 300, height: 150, style: {}, addEventListener() {}, removeEventListener() {} };
    let drawing;
    canvas.getContext = kind => {
      if (drawing || kind === '2d') return drawing ??= pen(canvas);
      drawing = createStrictGl().gl;
      const { bufferData, bindBuffer, drawArrays } = drawing;
      let bound;
      drawing.bindBuffer = (target, buffer) => { bound = buffer; return bindBuffer(target, buffer); };
      drawing.drawArrays = (...range) => { order?.push(bound); ranges?.push({ part: bound, from: range[1], count: range[2] }); return drawArrays(...range); };
      drawing.bufferData = (target, data, use) => { if (sent && data instanceof page.DataView) sent.push({ data, part: bound }); if (data instanceof page.DataView) held.set(bound, data); return bufferData(target, data, use); };
      return drawing;
    };
    return canvas;
  };
  const page = runInNewContext(source + `
    createReplayRoomLight = () => () => [.5, .6, .7]; replayRoomBlocked = () => false;
    ({ createReplayGarage, DataView })`, { document: { createElement }, console, Path2D: class { addPath() {} }, performance, atob });
  // A garage to look into: the corners of all that stands in it and is drawn for a lens, in the room's own measure, each
  // with a name that stays the same from one look to the next. `steps` is as for `build`.
  return { look(course, kind, steps = 0) {
    const garage = page.createReplayGarage(course, kind, true, () => steps-- > 0), picture = pen({ width: 1280, height: 720 }), names = new Map(), laid = { pixels: new Uint8Array(4), w: 1, h: 1, corners: [[-1, -1], [1, -1], [-1, 1], [1, 1]] };
    // What is sent to be drawn for a lens: the part, the first face of it and how many. `arriving` is the way the lens is on,
    // as replayShiftPassage tells it, or true for one that has come no further than to `eye`.
    const named = list => list.filter(({ part }) => held.has(part)).map(({ part, from, count }) => {
      if (!names.has(part)) names.set(part, names.size);
      return { part, name: names.get(part), from: from / 3, count: count / 3 };
    });
    // The lamps of a car shine on the floor, with a program of their own.
    const beams = { head: [.4, .2, .2], tail: [-.4, .2, .2], point: place => place };
    const paint = (camera, focal, eye, arriving) => {
      const pictures = [];
      let alpha = 1;
      picture.globalAlpha = 1;
      picture.save = () => { alpha = picture.globalAlpha; };
      picture.restore = () => { picture.globalAlpha = alpha; };
      picture.drawImage = () => { pictures.push({ alpha: picture.globalAlpha, drawn: named(ranges) }); ranges = []; };
      ranges = [];
      garage.paintGround(picture, camera, focal, .05, eye, { laid, beams, arriving: arriving === true ? { eyes: [{ in: 0, eye }], at: 0, step: 1, end: 9, fade: 1 } : arriving });
      garage.paintRoom(picture, true);
      ranges = null;
      return pictures;
    };
    const drawn = (...lens) => paint(...lens).flatMap(({ drawn }) => drawn);
    const facesOf = all => all.flatMap(({ part, name, from, count }) => Array.from({ length: count }, (_, i) => ({ name: `${name} ${from + i}`,
      corners: [0, 1, 2].map(k => [0, 4, 8].map(off => held.get(part).getFloat32(((from + i) * 3 + k) * 32 + off, true))) })));
    return { room: garage.room, paint, drawn, facesOf, from: (...lens) => facesOf(drawn(...lens)) };
  },
  // `steps` is how far the pit mat has to give way to the filmed floor, .05 at a time.
  build(course, kind, steps = 0) {
    sent = []; places = [];
    const garage = page.createReplayGarage(course, kind, true, () => steps-- > 0), { room } = garage, K = 6.1 / 4.4;
    // The sofa and the place to stand before it lie on one line out from the wall. They tell where the pit is.
    const out = [(room.stand[0] - room.sofa.x) / 2.45 / K, (room.stand[1] - room.sofa.z) / 2.45 / K], along = [out[1], -out[0]];
    // From the room to the measure of the furniture: along the wall, the sofa at 7.2 less 1.6, up, and out from the wall.
    const local = ([x, y, z]) => { const a = (x - room.sofa.x) / K, b = (z - room.sofa.z) / K; return [a * along[0] + b * along[1] + 7.2, y / K, a * out[0] + b * out[1] + 4.9]; };
    const faces = [];
    for (const { data, part } of sent) for (let i = 0; i + 96 <= data.byteLength; i += 96) {
      const corners = [0, 32, 64].map(k => i + k), float = (at, ...offs) => offs.map(off => data.getFloat32(at + off, true));
      faces.push({ corners: corners.map(at => local(float(at, 0, 4, 8))), uvs: corners.map(at => float(at, 16, 20)), color: [24, 25, 26].map(off => data.getUint8(i + off)), part });
    }
    // The parts of the room in the order they are drawn in, one over the other.
    order = [];
    const picture = pen({ width: 960, height: 540 });
    // From high above, and so wide that all of the room is in the picture.
    garage.paintGround(picture, (x, y, z) => [x, z, 60 - y], 1, .1, [0, 60, 0]);
    garage.paintRoom(picture);
    const result = { room, faces, places, order, local, seat: local(room.seat), mat: local([room.bench.x, 0, room.bench.z]) };
    sent = places = order = null;
    return result;
  } };
}

// How many of the `spots` something stands before, seen from `eye`.
export function hiddenFrom(eye, spots, faces) {
  const less = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  // Only what reaches into the box about the eye and the spots can be in the way.
  const all = [eye, ...spots], low = [0, 1, 2].map(k => Math.min(...all.map(p => p[k]))), high = [0, 1, 2].map(k => Math.max(...all.map(p => p[k])));
  // What lies on the floor hides nothing of it.
  const near = faces.filter(({ corners }) => corners.some(([, y]) => y > .1) && [0, 1, 2].every(k => corners.some(p => p[k] >= low[k]) && corners.some(p => p[k] <= high[k])))
    .map(({ corners: [a, b, c] }) => ({ a, e: less(b, a), f: less(c, a) }));
  return spots.filter(spot => {
    const way = less(spot, eye);
    return near.some(({ a, e, f }) => {
      const p = cross(way, f), det = dot(e, p);
      if (Math.abs(det) < 1e-12) return false;
      const t = less(eye, a), u = dot(t, p) / det, q = cross(t, e), v = dot(way, q) / det, far = dot(f, q) / det;
      return u >= 0 && v >= 0 && u + v <= 1 && far > 1e-6 && far < .9999;
    });
  }).length;
}
