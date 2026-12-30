// The cars that stand about in a garage. They are never driven, so each is as fine as the eye comes near to it.

// How they look in each of their materials (`replayCarStuff`): the color, null for that of the paint, and how much it shines.
const replayParkedCoats = [null, '#1b1c1e', '#0e1216', '#c9c9c2', '#e9e4d4', '#8e1714', '#1a1a1a', '#a9a9a4', '#b8631a', '#6e1210', null, '#1b1c1e', '#1b1c1e'];
const replayParkedShines = [.55, .1, .9, .2, .7, .6, .03, .6, .6, .6, .55, .1, .1];

// The corners of a packed mesh in the order they are drawn: [x, y, z, nx, ny, nz, kind].
function readReplayMesh(mesh, scale) {
  const bytes = text => Uint8Array.from(atob(text), letter => letter.charCodeAt(0));
  const raw = bytes(mesh.vertices), values = new DataView(raw.buffer), order = new DataView(bytes(mesh.indices).buffer), corners = [];
  for (let i = 0; i < order.byteLength; i += 2) {
    const at = order.getUint16(i, true) * 10;
    corners.push([...[0, 2, 4].map(k => values.getInt16(at + k, true) / scale), ...[6, 7, 8].map(k => values.getInt8(at + k) / 127), raw[at + 9]]);
  }
  return corners;
}

// A small car carved from the shape of a real model: its roof line and flanks are felt out from above, so that a car on
// a shelf keeps the outline of its type with some 150 faces. Returns corners of [x, y, z, nx, ny, nz, kind], a car long.
function carveReplayToy(model) {
  const faces = readLiveryMesh(model).filter(({ kind }) => kind !== 6);
  const across = (x, z) => {
    let top = -1, kind = 0;
    for (const { corners: [a, b, c], kind: own } of faces) {
      const area = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
      if (Math.abs(area) < 1e-9) continue;
      const u = ((b[0] - x) * (c[2] - z) - (c[0] - x) * (b[2] - z)) / area, v = ((c[0] - x) * (a[2] - z) - (a[0] - x) * (c[2] - z)) / area, w = 1 - u - v;
      if (u < -.001 || v < -.001 || w < -.001) continue;
      const y = u * a[1] + v * b[1] + w * c[1];
      // The wing stands clear of the body and is put on after.
      if (own !== 1 && own < 10 && y > top) { top = y; kind = own; }
    }
    return { top, kind };
  };
  const painted = faces.filter(({ kind }) => kind === 0).flatMap(({ corners }) => corners);
  const tail = Math.min(...painted.map(corner => corner[0])) + .012, nose = Math.max(...painted.map(corner => corner[0])) - .012, sill = .045;
  // The arches may stand out far.
  const widest = Math.max(...painted.map(corner => Math.abs(corner[2])));
  const steps = [0, .05, .19, .3, .42, .6, .72, .93, 1].map(share => tail + (nose - tail) * share);
  const stations = steps.map(x => {
    let half = Math.max(.2, widest - .045);
    while (half > .08 && across(x, half).top < sill) half -= .006;
    const heights = [half, half * .76, half * .3].map(z => Math.max(sill + .02, across(x, z).top));
    return { x, half, heights };
  });
  const corners = [];
  const put = (points, kind, out) => {
    const [a, b, c] = points, u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
    let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const size = Math.hypot(...n) || 1, side = n.reduce((sum, v, k) => sum + v * out[k], 0) < 0 ? -1 : 1;
    n = n.map(v => v / size * side);
    for (const i of points.length > 3 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) corners.push([...points[i], ...n, kind]);
  };
  for (let i = 0; i + 1 < stations.length; i++) {
    const p = stations[i], q = stations[i + 1], middle = (p.x + q.x) / 2;
    for (const s of [-1, 1]) {
      const at = (station, k) => [station.x, station.heights[k], s * station.half * [1, .76, .3][k]];
      put([[p.x, sill, s * p.half], [q.x, sill, s * q.half], at(q, 0), at(p, 0)], 0, [0, 0, s]);
      for (const k of [0, 1]) {
        const width = (p.half + q.half) / 2 * [.88, .53][k];
        put([at(p, k), at(q, k), at(q, k + 1), at(p, k + 1)], across(middle, width).kind === 2 ? 2 : 0, [0, 1, s * .4]);
      }
    }
    put([-1, 1].flatMap(s => (s < 0 ? [p, q] : [q, p]).map(station => [station.x, station.heights[2], s * station.half * .3])), across(middle, 0).kind === 2 ? 2 : 0, [0, 1, 0]);
  }
  for (const [end, way] of [[stations[0], -1], [stations.at(-1), 1]]) {
    put([[end.x, sill, -end.half], [end.x, sill, end.half], [end.x, end.heights[0], end.half], [end.x, end.heights[0], -end.half]], way < 0 ? 5 : 1, [way, 0, 0]);
  }
  const { wheelRadius: radius, track, axles } = model;
  for (const x of [axles.front, axles.rear]) for (const s of [-1, 1]) for (const [r, z, kind, points] of [[radius, track + .034, 6, 8], [radius * .64, track + .037, 7, 5]]) {
    const rim = step => [x + r * Math.cos(step * 2 * Math.PI / points), radius + r * Math.sin(step * 2 * Math.PI / points), s * z];
    for (let step = 1; step + 1 < points; step++) put([rim(0), rim(step), rim(step + 1)], kind, [0, 0, s]);
  }
  return corners;
}

// The body of a full-size car in the room, with light that runs smoothly over its panels and with the drawing of its
// doors and gaps. Returns corners of [x, y, z, nx, ny, nz, kind, u, v].
function smoothReplayBody(model) {
  const { size, scale, side, ends, up: high } = replayDetailSheetOf(model), crease = Math.cos(50 * Math.PI / 180), around = new Map();
  const packed = readReplayMesh(model.body, model.positionScale), faces = [];
  for (let i = 0; i < packed.length; i += 3) {
    const own = packed.slice(i, i + 3), corners = own.map(corner => corner.slice(0, 3)), kind = own[0][6];
    const [a, b, c] = corners, u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
    let area = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const long = Math.hypot(...area) || 1;
    // The mesh may be wound either way. Its own normals tell which side is out.
    if (area.reduce((sum, v, k) => sum + v * own[0][3 + k], 0) < 0) area = area.map(v => -v);
    const face = { corners, kind, area, flat: area.map(v => v / long) };
    for (const corner of corners) {
      const key = kind + ':' + corner.map(v => v.toFixed(4));
      if (!around.has(key)) around.set(key, []);
      around.get(key).push(face);
    }
    faces.push(face);
  }
  const out = [], row = value => value / size;
  for (const { corners, kind, flat } of faces) {
    const [along, up] = flat.map(Math.abs);
    for (const corner of corners) {
      const sum = [0, 0, 0];
      for (const other of around.get(kind + ':' + corner.map(v => v.toFixed(4)))) {
        const same = other.flat.reduce((total, v, k) => total + v * flat[k], 0);
        if (same > crease) for (let k = 0; k < 3; k++) sum[k] += other.area[k];
      }
      const long = Math.hypot(...sum), normal = long ? sum.map(v => v / long) : flat, [x, y, z] = corner;
      const beside = (x + liveryReach.along / 2) * row(scale), down = (high - y) * row(scale);
      // Only paint is drawn on. The rest looks at a black corner of the sheet.
      const spot = kind ? [.998, .998] : along > .68 ? [(flat[0] > 0 ? .25 : .75) + z * row(scale) * .96, row(ends) + down]
        : up > .6 ? [beside, Math.min(Math.abs(z) * row(scale), .247)] : [beside, row(side) + down];
      out.push([x, y, z, ...normal, kind, ...spot]);
    }
  }
  return out;
}
