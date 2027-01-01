import { runInNewContext } from 'node:vm';
import { pageScripts, readPageScripts } from './page-scripts.mjs';
import { createStrictGl } from './strict-gl.mjs';

// Builds a garage without a graphics card and tells what was sent to be drawn. The light is the same everywhere: it is
// worked out for too long to be done in a test.
export function openGarages() {
  const source = readPageScripts(...pageScripts.filter(name => !['i18n.js', 'drift-dna.js'].includes(name)));
  let sent, places, order;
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
      drawing.drawArrays = (...range) => { order?.push(bound); return drawArrays(...range); };
      drawing.bufferData = (target, data, use) => { if (sent && data instanceof page.DataView) sent.push({ data, part: bound }); return bufferData(target, data, use); };
      return drawing;
    };
    return canvas;
  };
  const page = runInNewContext(source + `
    createReplayRoomLight = () => () => [.5, .6, .7]; replayRoomBlocked = () => false;
    ({ createReplayGarage, DataView })`, { document: { createElement }, console, Path2D: class { addPath() {} }, performance, atob });
  // `steps` is how far the pit mat has to give way to the filmed floor, .05 at a time.
  return { build(course, kind, steps = 0) {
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
  const near = faces.filter(({ corners }) => [0, 1, 2].every(k => corners.some(p => p[k] >= low[k]) && corners.some(p => p[k] <= high[k])))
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
