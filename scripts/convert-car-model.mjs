// Converts SportsCar.obj from https://github.com/volpe28v/EndlessCar into src/replay-car-model.js.
// Usage: node scripts/convert-car-model.mjs path/to/SportsCar.obj
import { readFile, writeFile } from 'node:fs/promises';

const materials = { paint: 0, trim: 1, glass: 2, plate: 3, headlight: 4, taillight: 5, tire: 6, rim: 7 };
const bodyMaterials = { Orange: 'paint', DarkOrange: 'trim', Windows: 'glass', Grey: 'plate',
  Headlights: 'headlight', TailLights: 'taillight' };
const wheelMaterials = { Black: 'tire', Grey: 'rim' };
const crease = Math.cos(38 * Math.PI / 180);
const positionScale = 40000;

const positions = [], body = [], wheel = [];
let object = '', material = '';
for (const line of (await readFile(process.argv[2], 'utf8')).split('\n')) {
  const [type, ...values] = line.trim().split(/\s+/);
  if (type === 'v') positions.push(values.map(Number));
  else if (type === 'o') object = values[0];
  else if (type === 'usemtl') material = values[0];
  else if (type === 'f') {
    const corners = values.map(value => parseInt(value, 10) - 1);
    const isWheel = object.includes('FrontLeftWheel');
    if (!isWheel && object.includes('Wheel')) continue;
    const id = materials[(isWheel ? wheelMaterials : bodyMaterials)[material]];
    if (id === undefined) throw new Error(`Unexpected material ${material} in ${object}`);
    for (let i = 1; i < corners.length - 1; i++) {
      (isWheel ? wheel : body).push({ corners: [corners[0], corners[i], corners[i + 1]].map(index => positions[index]), id });
    }
  }
}

// The source faces +z. The replay uses [along, up, across] with a car length of one.
const ends = body.flatMap(face => face.corners.map(point => point[2]));
const front = Math.max(...ends), back = Math.min(...ends);
const scale = 1 / (front - back), middle = (front + back) / 2;
const toCar = ([x, y, z]) => [(z - middle) * scale, y * scale, -x * scale];
const bounds = (faces, axis) => {
  const values = faces.flatMap(face => face.corners.map(point => point[axis]));
  return [Math.min(...values), Math.max(...values)];
};
for (const face of [...body, ...wheel]) face.corners = face.corners.map(toCar);

const hub = [0, 1, 2].map(axis => bounds(wheel, axis).reduce((a, b) => a + b) / 2);
const radius = (bounds(wheel, 1)[1] - bounds(wheel, 1)[0]) / 2;
const wheelSize = 1.06, wheelBreadth = 1.35, drop = .014;
for (const face of wheel) {
  // The outside of the wheel points toward positive across; the renderer mirrors it for the left side.
  face.corners = face.corners.map(([along, up, across]) =>
    [(along - hub[0]) * wheelSize, (up - hub[1]) * wheelSize, (hub[2] - across) * wheelBreadth]);
}
for (const face of body) face.corners = face.corners.map(([along, up, across]) => [along, up - drop, across]);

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
function addSlab(id, outline, bottom, top) {
  const at = ([along, across], up) => [along, up, across];
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length];
    body.push({ corners: [at(a, bottom), at(b, bottom), at(b, top)], id }, { corners: [at(a, bottom), at(b, top), at(a, top)], id });
    if (i === 0 || i === outline.length - 1) continue;
    body.push({ corners: [at(outline[0], top), at(a, top), at(b, top)], id },
      { corners: [at(outline[0], bottom), at(b, bottom), at(a, bottom)], id });
  }
}
const { trim } = materials;
// Drift parts: a GT wing, front splitter, side skirts and a finned rear diffuser.
addBox(trim, [-.445, .272, 0], [.078, .009, .365], { pitch: -.13, taper: .35 });
addBox(trim, [-.481, .281, 0], [.010, .008, .360]);
for (const side of [-1, 1]) {
  addBox(trim, [-.449, .266, side * .184], [.092, .038, .004]);
  addBox(trim, [-.436, .225, side * .095], [.024, .092, .006], { pitch: .12 });
  addBox(trim, [-.008, .036, side * .205], [.44, .013, .030]);
}
// The splitter outline follows the rounded bumper.
const lip = [[.40, .190], [.450, .186], [.478, .160], [.496, .115], [.506, .055]];
addSlab(trim, [...lip, ...lip.map(([along, across]) => [along, -across]).reverse()], .030, .039);
addBox(trim, [-.445, .048, 0], [.070, .009, .250], { pitch: -.25 });
for (const across of [-.10, -.05, 0, .05, .10]) addBox(trim, [-.448, .044, across], [.060, .022, .004]);

function pack(faces) {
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
    for (const point of face.corners) {
      const normal = [0, 0, 0];
      for (const other of around.get(key(point))) {
        // Round gentle bends, but keep the panel edges and the glass outline crisp.
        if (other.normal.reduce((sum, value, i) => sum + value * face.normal[i], 0) < crease) continue;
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

const rearAxle = (-1.255 - middle) * scale, round = value => Number(value.toFixed(5));
const model = {
  positionScale,
  wheelRadius: round(radius * wheelSize),
  axles: { front: round(hub[0]), rear: round(rearAxle) },
  track: round(Math.abs(hub[2]) + .006),
  body: pack(body),
  wheel: pack(wheel),
};
await writeFile(new URL('../src/replay-car-model.js', import.meta.url),
  '// Generated by scripts/convert-car-model.mjs from SportsCar.obj in https://github.com/volpe28v/EndlessCar.\n' +
  `const replayCarModel = ${JSON.stringify(model, null, 2)};\n`);
console.log({ ...model, body: body.length, wheel: wheel.length });
