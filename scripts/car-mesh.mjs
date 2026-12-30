// Shared by the scripts that make the car models of the 3D replay.
export const materials = { paint: 0, trim: 1, glass: 2, plate: 3, headlight: 4, taillight: 5, tire: 6, rim: 7, amber: 8, reflector: 9, bare: 10,
  // Black by its own paint, not by shade: panels of the body, and what is bolted on to them.
  dark: 11, gear: 12 };
const crease = Math.cos(38 * Math.PI / 180);
export const positionScale = 40000;
// Faces of two groups do not share their light, so that a crease shows between them however gentle the bend.
export function pack(faces) {
  const around = new Map();
  const key = point => point.map(value => Math.round(value * positionScale)).join();
  const solid = faces.filter(face => {
    const [a, b, c] = face.corners;
    const u = b.map((value, i) => value - a[i]), v = c.map((value, i) => value - a[i]);
    face.area = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const size = Math.hypot(...face.area);
    if (size < 1e-9) return false;
    face.normal = face.area.map(value => value / size);
    for (const point of face.corners) around.set(key(point), [...(around.get(key(point)) ?? []), face]);
    return true;
  });
  const vertices = [], indices = [], known = new Map();
  for (const face of solid) {
    for (const [corner, point] of face.corners.entries()) {
      // Where a face tells itself which way its corners look, that holds.
      const own = face.normals?.[corner], normal = own ? [...own] : [0, 0, 0];
      if (!own) for (const other of around.get(key(point))) {
        if ((other.group ?? 0) !== (face.group ?? 0)) continue;
        // Round gentle bends, but keep the panel edges and the glass outline crisp.
        // A `soft` face is part of a round, however far apart its neighbours look.
        if (!face.soft && other.normal.reduce((sum, value, i) => sum + value * face.normal[i], 0) < crease) continue;
        for (let i = 0; i < 3; i++) normal[i] += other.area[i];
      }
      const size = Math.hypot(...normal);
      const vertex = [...point.map(value => Math.round(value * positionScale)),
        ...normal.map(value => Math.round(value / size * 127)), face.id];
      const name = vertex.join();
      if (!known.has(name)) {
        known.set(name, vertices.length);
        vertices.push(vertex);
      }
      indices.push(known.get(name));
    }
  }
  const buffer = Buffer.alloc(vertices.length * 10);
  for (const [i, vertex] of vertices.entries()) {
    for (let j = 0; j < 3; j++) {
      buffer.writeInt16LE(vertex[j], i * 10 + j * 2);
      buffer.writeInt8(vertex[j + 3], i * 10 + 6 + j);
    }
    buffer.writeUInt8(vertex[6], i * 10 + 9);
  }
  return { vertices: buffer.toString('base64'), indices: Buffer.from(new Uint16Array(indices).buffer).toString('base64') };
}

// One mesh out of two, the faces of the second after those of the first.
export function joinMeshes(first, second) {
  const [a, b] = [first, second].map(({ vertices, indices }) => ({ vertices: Buffer.from(vertices, 'base64'), indices: Buffer.from(indices, 'base64') }));
  const from = a.vertices.length / 10, more = Buffer.alloc(b.indices.length);
  for (let i = 0; i < more.length; i += 2) more.writeUInt16LE(b.indices.readUInt16LE(i) + from, i);
  return { vertices: Buffer.concat([a.vertices, b.vertices]).toString('base64'), indices: Buffer.concat([a.indices, more]).toString('base64') };
}
// The faces of the body of a model, each with its corners in car lengths and the stuff it is of.
export function readFaces({ body }) {
  const vertices = Buffer.from(body.vertices, 'base64'), indices = Buffer.from(body.indices, 'base64');
  const point = at => [0, 2, 4].map(offset => vertices.readInt16LE(at * 10 + offset) / positionScale);
  return Array.from({ length: indices.length / 6 }, (_, i) => {
    const order = [0, 2, 4].map(offset => indices.readUInt16LE(i * 6 + offset));
    return { corners: order.map(point), id: vertices[order[0] * 10 + 9] };
  });
}

export function curve(...points) {
  points.sort((a, b) => a[0] - b[0]);
  const slope = points.map((p, i) => {
    const a = points[i - 1], b = points[i + 1];
    if (!a || !b) return 0;
    const l = (p[1] - a[1]) / (p[0] - a[0]), r = (b[1] - p[1]) / (b[0] - p[0]);
    return l * r <= 0 ? 0 : 2 * l * r / (l + r);
  });
  return x => {
    if (x <= points[0][0]) return points[0][1];
    const i = points.findIndex(p => p[0] >= x);
    if (i < 0) return points.at(-1)[1];
    const a = points[i - 1], b = points[i], h = b[0] - a[0], t = (x - a[0]) / h;
    return a[1] * (1 + 2 * t) * (1 - t) ** 2 + slope[i - 1] * h * t * (1 - t) ** 2 + b[1] * t * t * (3 - 2 * t) + slope[i] * h * t * t * (t - 1);
  };
}

export function createCarBody(body = []) {
  function addBox(id, center, size, { pitch = 0, taper = 1 } = {}) {
    const corner = (a, u, c) => {
      const along = a * size[0] / 2, up = u * size[1] / 2 * (a < 0 ? taper : 1);
      return [center[0] + along * Math.cos(pitch) - up * Math.sin(pitch),
        center[1] + along * Math.sin(pitch) + up * Math.cos(pitch), center[2] + c * size[2] / 2];
    };
    for (let axis = 0; axis < 3; axis++) {
      for (const side of [-1, 1]) {
        const quad = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([m, n]) => {
          const at = [];
          at[axis] = side;
          at[(axis + 1) % 3] = m * side;
          at[(axis + 2) % 3] = n;
          return corner(...at);
        });
        body.push({ corners: [quad[0], quad[1], quad[2]], id }, { corners: [quad[0], quad[2], quad[3]], id });
      }
    }
  }
  // An `open` one has no underside.
  function addSlab(id, outline, bottom, top, { open = false } = {}) {
    const at = ([along, across], up) => [along, up, across];
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i], b = outline[(i + 1) % outline.length];
      body.push({ corners: [at(a, bottom), at(b, bottom), at(b, top)], id }, { corners: [at(a, bottom), at(b, top), at(a, top)], id });
      if (i === 0 || i === outline.length - 1) continue;
      body.push({ corners: [at(outline[0], top), at(a, top), at(b, top)], id });
      if (!open) body.push({ corners: [at(outline[0], bottom), at(b, bottom), at(a, bottom)], id });
    }
  }

  function face(id, points, inside) {
    for (let i = 1; i < points.length - 1; i++) {
      let corners = [points[0], points[i], points[i + 1]];
      const [a, b, c] = corners, u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      if (n.reduce((s, v, k) => s + v * (a[k] + b[k] + c[k] - 3 * inside[k]), 0) < 0) corners = [a, c, b];
      body.push({ corners, id });
    }
  }
  // Skin a list of half sections, mirrored across the middle.
  function loft(stations, section, material, center) {
    const rows = stations.map(section);
    for (let i = 1; i < rows.length; i++) {
      const x = (stations[i - 1] + stations[i]) / 2;
      for (let j = 1; j < rows[i].length; j++) {
        const id = material(x, j - 1);
        if (id === null) continue;
        for (const s of [1, -1]) {
          const m = p => [p[0], p[1], p[2] * s];
          face(id, [rows[i - 1][j - 1], rows[i][j - 1], rows[i][j], rows[i - 1][j]].map(m), [x, center(x), 0]);
        }
      }
    }
    return rows;
  }
  const capEnd = (row, material, inside) => {
    for (let j = 1; j < row.length; j++) {
      const [a, b] = [row[j - 1], row[j]];
      face(material(j - 1), [a, [a[0], a[1], -a[2]], [b[0], b[1], -b[2]], b], inside);
    }
  };
  return { body, addBox, addSlab, face, loft, capEnd };
}
