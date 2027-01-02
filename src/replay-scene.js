// What the places that are laid along a drive are drawn with: a scene that stands still, handed to the graphics card
// once, so that a picture of it costs a phone little more than telling where the eye is. The light of lamps and sun is
// worked out while the place is made and lies in its colors. Only the lamps of the cars are worked out as they move.
// One unit is the length of the car.

// What every shader of a scene shares. Colors are light, and `film` brings them onto the picture as a film would:
// what is bright runs softly into white.
const replaySceneCommon = `
  #ifdef GL_FRAGMENT_PRECISION_HIGH
  precision highp float;
  #else
  precision mediump float;
  #endif
  uniform vec3 eye;
  uniform float pixel, time;
  // Each car: where it is, and which way it points. How strongly its lamps shine.
  uniform vec4 cars[2];
  uniform vec2 shine;
  uniform sampler2D grain;
  vec3 film(vec3 light) {
    light = max(light, 0.);
    return clamp(light * (2.51 * light + .03) / (light * (2.43 * light + .59) + .14), 0., 1.);
  }
  // The light a car throws on a place: two white cones ahead of it, and a red glow behind.
  vec3 lampsOf(vec4 car, float power, vec3 place) {
    if (power <= 0.) return vec3(0.);
    vec2 apart = place.xz - car.xy;
    float ahead = dot(apart, car.zw) - .46, aside = abs(dot(apart, vec2(-car.w, car.z)));
    float reach = max(ahead, .001), spread = (aside - .1) / (reach + .16);
    float cone = smoothstep(.5, .04, spread) * smoothstep(0., .25, ahead) / (1. + reach * reach * .28);
    cone *= smoothstep(1.3, .2, place.y / (.3 + reach * .22));
    float red = exp(-dot(apart + car.zw * .62, apart + car.zw * .62) * 3.6 - place.y * 3.);
    return power * (vec3(1., .94, .82) * cone * 1.25 + vec3(1., .05, .02) * red * .55);
  }
  vec3 carLamps(vec3 place) { return lampsOf(cars[0], shine.x, place) + lampsOf(cars[1], shine.y, place); }
`;

const replaySceneVertex = `
  attribute vec3 place;
  attribute vec2 uv;
  attribute vec3 light;
  uniform mat4 view;
  uniform float mirrored;
  varying vec3 at, lit;
  varying vec2 st;
  #ifdef SWAYS
  uniform float time;
  uniform vec4 cars[2];
  // Grass leans with the wind, which runs over the field in waves, and away from a car that comes by.
  vec3 blown(vec3 root) {
    vec2 lean = vec2(.86, .50) * (.10 * sin(time * 1.6 + dot(root.xz, vec2(1.1, .7))) + .045 * sin(time * 4.3 + dot(root.xz, vec2(3.7, -2.9))) + .05);
    for (int i = 0; i < 2; i++) { vec2 apart = root.xz - cars[i].xy; lean += apart * .55 * exp(-dot(apart, apart) * 1.5) * dot(cars[i].zw, cars[i].zw); }
    return root + vec3(lean.x, 0., lean.y) * max(root.y, 0.);
  }
  #endif
  void main() {
    at = place;
    st = uv;
    #ifdef SWAYS
    // What sways is told by where its picture is said to lie: two sheets to the left.
    if (uv.x < -.5) { at = blown(place); st.x += 2.; }
    #endif
    gl_Position = view * vec4(at.x, at.y * mirrored, at.z, 1.);
    lit = light;
  }
`;

// The glows turn to the eye wherever it is. On wet ground they are drawn out toward it.
const replayGlowVertex = `
  attribute vec3 place;
  attribute vec2 uv;
  attribute vec3 light;
  uniform mat4 view;
  uniform vec2 lens;
  uniform float mirrored, pixel;
  varying vec3 lit;
  varying vec2 st;
  void main() {
    vec4 middle = view * vec4(place.x, place.y * mirrored, place.z, 1.);
    float size = abs(uv.x), least = middle.w * pixel * 1.6;
    lit = light * min(1., size / least);
    size = max(size, least);
    st = sign(uv);
    middle.xy += st * vec2(1., mirrored < 0. ? 2.6 : 1.) * size * lens;
    gl_Position = middle;
  }
`;
const replayGlowFragment = `
  precision mediump float;
  varying vec3 lit;
  varying vec2 st;
  void main() {
    float away = dot(st, st);
    // Light alone: it is added to what is there and hides nothing.
    gl_FragColor = vec4(lit * (exp(-away * 26.) + .22 * exp(-away * 4.5)) * max(0., 1. - away), 0.);
  }
`;

const replaySkyVertex = `
  attribute vec2 corner;
  uniform mat3 look;
  varying vec3 way;
  void main() {
    way = look * vec3(corner, 1.);
    gl_Position = vec4(corner, .9999, 1.);
  }
`;

// What stands: its picture in the light that was worked out for it, and in that of the cars. `ahead` is given where
// only what stands before a car is wanted, to be laid over the car: every point of it is asked for itself whether the
// way from the eye meets it before the car.
const replaySolidFragment = `
  varying vec3 at, lit;
  varying vec2 st;
  uniform sampler2D sheet;
  uniform float cut;
  #ifdef FRONT
  uniform vec4 ahead;
  uniform vec2 sizes;
  float entered(vec4 car, float size) {
    vec3 from = eye - vec3(car.x, .16 * size, car.y), way = at - eye;
    vec3 start = vec3(dot(from.xz, car.zw), from.y, dot(from.xz, vec2(-car.w, car.z)));
    vec3 go = vec3(dot(way.xz, car.zw), way.y, dot(way.xz, vec2(-car.w, car.z))) + vec3(1e-5);
    vec3 half_ = vec3(.55, .2, .27) * size, a = (-half_ - start) / go, b = (half_ - start) / go;
    vec3 low = min(a, b), high = max(a, b);
    float first = max(max(low.x, low.y), low.z), last = min(min(high.x, high.y), high.z);
    return size > 0. && first < last && last > 0. ? max(first, 0.) : -1.;
  }
  #endif
  void main() {
    #ifdef FRONT
    float one = entered(cars[0], sizes.x), two = entered(cars[1], sizes.y);
    if (one < 0. && two < 0.) { if (dot(at.xz - eye.xz, ahead.xy) > ahead.z - .4) discard; }
    else if ((one >= 0. && one < 1.) || (two >= 0. && two < 1.)) discard;
    #endif
    vec4 color = texture2D(sheet, st);
    if (color.a < cut) discard;
    if (cut > .1) color.a = 1.;
    vec3 way = at - eye;
    float far = length(way);
    vec3 light = color.rgb * (lit + carLamps(at));
    gl_FragColor = vec4(film(hazed(light, way / far, far)) * color.a, color.a);
  }
`;

// Rough grain that repeats without a seam: fine, middling and broad, and stones strewn thinly.
function replayGrain(size = 256, seed = 97) {
  const grains = new Uint8Array(size * size * 4), random = garageRandom(seed);
  const layer = cells => {
    const values = Float32Array.from({ length: cells * cells }, () => random()), field = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      const v = y / size * cells, j = Math.floor(v), dv = v - j, fy = dv * dv * (3 - 2 * dv), above = j * cells, below = (j + 1) % cells * cells;
      for (let x = 0; x < size; x++) {
        const u = x / size * cells, i = Math.floor(u), du = u - i, fx = du * du * (3 - 2 * du), k = (i + 1) % cells;
        field[y * size + x] = (values[above + i] * (1 - fx) + values[above + k] * fx) * (1 - fy) +
          (values[below + i] * (1 - fx) + values[below + k] * fx) * fy;
      }
    }
    return field;
  };
  [[128, 64], [32, 16], [8, 4]].forEach(([small, large], channel) => {
    const a = layer(small), b = layer(large);
    for (let i = 0; i < a.length; i++) grains[i * 4 + channel] = 255 * (a[i] * .45 + b[i] * .55);
  });
  for (let i = 3; i < grains.length; i += 4) grains[i] = random() > .93 ? 120 + random() * 135 : 0;
  return { width: size, height: size, pixels: grains };
}

// Gathers the corners of what stands in a scene. A group shares one picture and one way of being drawn: `solid` hides
// what is behind it, `sheer` lets it through, and a `glow` is light alone.
function createReplayMesh() {
  const groups = new Map();
  const into = (sheet, kind) => {
    const name = `${kind} ${sheet}`;
    if (!groups.has(name)) groups.set(name, { sheet, kind, values: [] });
    return groups.get(name).values;
  };
  // `light` is one color for the whole, or tells the color of each corner from where it is.
  const quad = (sheet, corners, [u0, v0, u1, v1], light, kind = 'solid') => {
    const values = into(sheet, kind), shades = typeof light === 'function' ? corners.map(corner => light(...corner)) : null;
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const [x, y, z] = corners[i], [r, g, b] = shades ? shades[i] : light;
      values.push(x, y, z, i === 0 || i === 3 ? u0 : u1, i < 2 ? v1 : v0, r, g, b);
    }
  };
  return {
    groups,
    quad,
    // A block on the ground, turned by `yaw`: four sides and a top. `light` is asked with the way each side faces.
    block(sheet, x, z, yaw, long, deep, low, high, side, top, light) {
      const cos = Math.cos(yaw), sin = Math.sin(yaw);
      const spot = (along, across) => [x + cos * along - sin * across, z + sin * along + cos * across];
      const feet = [spot(-long / 2, -deep / 2), spot(long / 2, -deep / 2), spot(long / 2, deep / 2), spot(-long / 2, deep / 2)];
      const faces = [[sin, -cos], [cos, sin], [-sin, cos], [-cos, -sin]];
      faces.forEach(([nx, nz], i) => {
        const [ax, az] = feet[i], [bx, bz] = feet[(i + 1) % 4];
        const area = typeof side === 'function' ? side(i % 2 ? deep : long, high - low) : side;
        quad(sheet, [[ax, low, az], [bx, low, bz], [bx, high, bz], [ax, high, az]], area, (px, py, pz) => light(px, py, pz, nx, 0, nz));
      });
      if (top) quad(sheet, feet.map(([px, pz]) => [px, high, pz]), top, (px, py, pz) => light(px, py, pz, 0, 1, 0));
    },
    glow(x, y, z, size, [r, g, b]) {
      const values = into('', 'glow');
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) values.push(x, y, z, u * size, v * size, r, g, b);
    },
  };
}

// Where anything stands in a place, for a lens that must not be inside of it: cells on the ground, each with the layers over
// it that something reaches into. `triangles` calls back with three corners for each of its faces. What lies on the ground is none.
// It is told for the course and as far around it as such a lens goes, which is inside of the walls of every room.
function createReplayStanding(course, triangles) {
  const xs = course.points.map(point => point.x), zs = course.points.map(point => point.z), out = 6.5;
  const left = Math.min(...xs) - out, right = Math.max(...xs) + out, far = Math.min(...zs) - out, close = Math.max(...zs) + out;
  const cell = .15, wide = Math.ceil((right - left) / cell), deep = Math.ceil((close - far) / cell), cells = new Uint32Array(wide * deep);
  // The lowest two lengths lie in layers of a tenth, and what is over them in twelve broad ones.
  const layer = y => y < 2 ? Math.max(0, Math.floor(y * 10 - .01)) : Math.min(31, 20 + Math.floor((y - 2) / 1.2));
  const layers = (low, high) => { let set = 0; for (let k = layer(low); k <= layer(high); k++) set |= 1 << k; return set; };
  triangles((ax, ay, az, bx, by, bz, cx, cy, cz) => {
    if (Math.max(ay, by, cy) < .05 || Math.max(ax, bx, cx) < left || Math.min(ax, bx, cx) > right || Math.max(az, bz, cz) < far || Math.min(az, bz, cz) > close) return;
    const steps = Math.max(1, Math.min(600, Math.ceil(Math.max(Math.hypot(bx - ax, by - ay, bz - az), Math.hypot(cx - bx, cy - by, cz - bz), Math.hypot(ax - cx, ay - cy, az - cz)) / cell)));
    for (let i = 0; i <= steps; i++) for (let j = 0; j <= steps - i; j++) {
      const u = i / steps, v = j / steps, w = 1 - u - v, y = ay * w + by * u + cy * v;
      const col = Math.floor((ax * w + bx * u + cx * v - left) / cell), row = Math.floor((az * w + bz * u + cz * v - far) / cell);
      if (y >= .05 && col >= 0 && row >= 0 && col < wide && row < deep) cells[row * wide + col] |= 1 << layer(y);
    }
  });
  return {
    // Whether something is as near to a place as `reach`, and `high` up and down, or the place is outside of all this.
    at(x, y, z, reach, high = reach) {
      const from = Math.floor((x - reach - left) / cell), to = Math.floor((x + reach - left) / cell), first = Math.floor((z - reach - far) / cell), last = Math.floor((z + reach - far) / cell);
      if (from < 0 || first < 0 || to >= wide || last >= deep) return true;
      const asked = layers(y - high, y + high);
      for (let row = first; row <= last; row++) for (let col = from; col <= to; col++) if (cells[row * wide + col] & asked) return true;
      return false;
    },
    // Whether something stands between two places.
    between([ax, ay, az], [bx, by, bz]) {
      const steps = Math.ceil(Math.hypot(bx - ax, by - ay, bz - az) / .1);
      const col0 = (ax - left) / cell, row0 = (az - far) / cell, cols = (bx - ax) / cell / steps, rows = (bz - az) / cell / steps;
      for (let i = 1; i < steps; i++) {
        const col = Math.floor(col0 + cols * i), row = Math.floor(row0 + rows * i);
        if (col < 0 || row < 0 || col >= wide || row >= deep) continue;
        // Most of the course is bare, and there is no height to ask for.
        const stands = cells[row * wide + col];
        if (stands && stands & 1 << layer(ay + (by - ay) * i / steps)) return true;
      }
      return false;
    },
  };
}
// The same for what was built as a mesh. Light that hangs in the air is not in the way.
const standReplayMesh = (mesh, course) => createReplayStanding(course, face => {
  for (const { kind, values: v } of mesh.groups.values()) if (kind !== 'glow')
    for (let i = 0; i < v.length; i += 24) face(v[i], v[i + 1], v[i + 2], v[i + 8], v[i + 9], v[i + 10], v[i + 16], v[i + 17], v[i + 18]);
});

// How the road lies about every place near it, as a picture from above. The first channel tells how far a place is
// inside the edge of the road, from black at .7 of a length outside it to white at .7 inside. The road may cross
// itself or run over the same ground many times: all of it is one surface. `tracks` paints the other channels.
function replayRoadMap(road, shape, tracks, margin = 3) {
  const { line, closed } = road, { sides, halves } = shape;
  const xs = line.map(point => point[0]), zs = line.map(point => point[1]);
  const left = Math.min(...xs) - margin, front = Math.min(...zs) - margin;
  const wide = Math.max(...xs) + margin - left, deep = Math.max(...zs) + margin - front;
  const density = Math.min(40, 1024 / Math.max(wide, deep));
  const width = Math.max(2, Math.ceil(wide * density)), height = Math.max(2, Math.ceil(deep * density));
  const sheet = Object.assign(document.createElement('canvas'), { width, height }), pen = sheet.getContext('2d', { willReadFrequently: true });
  pen.fillStyle = '#000';
  pen.fillRect(0, 0, width, height);
  pen.globalCompositeOperation = 'lighter';
  pen.lineCap = pen.lineJoin = 'round';
  tracks(pen, (x, z) => [(x - left) * density, (z - front) * density], density);
  const pixels = new Uint8Array(pen.getImageData(0, 0, width, height).data.buffer);
  sheet.width = sheet.height = 0;
  const inside = new Float32Array(width * height).fill(-1), count = line.length;
  const stamp = (x, z, half) => {
    const reach = half + 1, px = (x - left) * density, py = (z - front) * density, across = reach * density;
    for (let row = Math.max(0, Math.floor(py - across)); row <= Math.min(height - 1, py + across); row++) {
      for (let col = Math.max(0, Math.floor(px - across)); col <= Math.min(width - 1, px + across); col++) {
        const within = half - Math.sqrt((col + .5 - px) ** 2 + (row + .5 - py) ** 2) / density, i = row * width + col;
        if (within > inside[i]) inside[i] = within;
      }
    }
  };
  for (let i = 0; i < count; i++) {
    const j = closed ? (i + 1) % count : Math.min(count - 1, i + 1);
    for (const share of [0, .5]) {
      const near = halves[0][i] + (halves[0][j] - halves[0][i]) * share, far = halves[1][i] + (halves[1][j] - halves[1][i]) * share;
      const shift = (far - near) / 2, along = [0, 1].map(k => line[i][k] + (line[j][k] - line[i][k]) * share + sides[i][k] * shift);
      stamp(along[0], along[1], (near + far) / 2);
    }
  }
  for (let i = 0; i < inside.length; i++) pixels[i * 4] = Math.max(0, Math.min(255, 127.5 + 127.5 * inside[i] / .7));
  const texel = (x, z) => {
    const col = Math.floor((x - left) * density), row = Math.floor((z - front) * density);
    return col < 0 || row < 0 || col >= width || row >= height ? -1 : row * width + col;
  };
  return { width, height, pixels, bounds: [left, front, 1 / (width / density), 1 / (height / density)], texel,
    // How far inside the edge of the road a place is, in lengths: below nothing outside it, and never below -1.
    inside: (x, z) => { const i = texel(x, z); return i < 0 ? -1 : inside[i]; } };
}

// Which way the road bends at each place and how sharply, in turns of the way for each length along it: above nothing
// to the side that is counted up.
function replayRoadBends({ line, closed, step }, reach = Math.round(.75 / step)) {
  const count = line.length, at = i => line[closed ? (i + count * 4) % count : Math.max(0, Math.min(count - 1, i))];
  return line.map((_, i) => {
    const [ax, az] = at(i - reach), [bx, bz] = at(i), [cx, cz] = at(i + reach);
    const before = Math.atan2(bz - az, bx - ax), after = Math.atan2(cz - bz, cx - bx);
    return Math.atan2(Math.sin(after - before), Math.cos(after - before)) / (reach * step);
  });
}

// Whether something may stand at a place: off the road, out of the way of whoever sits on the sofa or stands before
// it, and low enough there for them to see over it.
function replayRoomFor(course, map) {
  const room = replayRoomAround(course), [seatX, seatY, seatZ] = room.seat;
  const xs = course.points.map(point => point.x), zs = course.points.map(point => point.z);
  const midX = (Math.min(...xs) + Math.max(...xs)) / 2, midZ = (Math.min(...zs) + Math.max(...zs)) / 2;
  const wide = Math.abs(seatX - midX) < Math.abs(seatZ - midZ), rim = wide ? Math.max(...zs) : Math.max(...xs);
  return (x, z, reach, high) => {
    for (let turn = 0; turn < 8; turn++) if (map.inside(x + Math.cos(turn * Math.PI / 4) * reach, z + Math.sin(turn * Math.PI / 4) * reach) > -.12) return false;
    if (map.inside(x, z) > -.12) return false;
    if (Math.hypot(x - seatX, z - seatZ) < reach + 2.2 || Math.hypot(x - room.park.x, z - room.park.z) < reach + 1.2 ||
      Math.hypot(x - room.stand[0], z - room.stand[1]) < reach + 1.2) return false;
    const out = (wide ? z : x) - rim, along = Math.abs((wide ? x - seatX : z - seatZ));
    return !(out > -1 && along < 9 && high > Math.max(.3, seatY * (out + .6) / 7 * .8));
  };
}

// Puts a scene on the graphics card and tells how it is painted. `look` is the shading that is the place's own: the
// `sky` it lies under, how the air veils what is far (`hazed`), and its `ground`. Where it `sways`, grass moves in the
// wind. Null where it cannot be drawn.
function createReplayScene({ look, sheets, mesh, map, extra = null, mirrored = false, out = 700, blockers = [], uniforms = {}, sways = false }) {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true, depth: true });
  if (!gl || gl.isContextLost()) return null;
  const release = () => gl.getExtension('WEBGL_lose_context')?.loseContext();
  const programs = [];
  const build = (vertex, fragment, places) => {
    const program = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    places.forEach((name, i) => gl.bindAttribLocation(program, i, name));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn('A scene could not be drawn:', gl.getAttachedShaders(program).map(shader => gl.getShaderInfoLog(shader)).join(' '));
      return null;
    }
    const known = new Map(), at = name => { if (!known.has(name)) known.set(name, gl.getUniformLocation(program, name)); return known.get(name); };
    programs.push(program);
    return { program, at };
  };
  // The ground is only told of in the shader that draws it: it reads pictures the others are not given.
  const standing = look.slice(0, look.indexOf('//GROUND'));
  const corners = ['place', 'uv', 'light'];
  const sky = build(replaySkyVertex, `${replaySceneCommon}${standing}
    varying vec3 way;
    void main() { gl_FragColor = vec4(film(sky(normalize(way))), 1.); }`, ['corner']);
  const ground = build(replaySceneVertex, `${replaySceneCommon}
    uniform sampler2D map, extra;
    uniform vec4 bounds, extraBounds;
    varying vec3 at;
    ${look}
    void main() { gl_FragColor = ground(at); }`, corners);
  const standingVertex = (sways ? '#define SWAYS\n' : '') + replaySceneVertex;
  const solid = build(standingVertex, replaySceneCommon + standing + replaySolidFragment, corners);
  const front = build(standingVertex, '#define FRONT\n' + replaySceneCommon + standing + replaySolidFragment, corners);
  const glow = build(replayGlowVertex, replayGlowFragment, corners);
  if (!sky || !ground || !solid || !front || !glow) {
    release();
    return null;
  }

  const textures = new Map(), units = { grain: 0, map: 1, extra: 2, sheet: 3 };
  const finest = gl.getExtension('EXT_texture_filter_anisotropic');
  const load = (name, image, repeats, small) => {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + (units[name] ?? units.sheet));
    gl.bindTexture(gl.TEXTURE_2D, texture);
    if (image.pixels) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, image.width, image.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, image.pixels);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    const wrap = repeats ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    // Seen from far off a picture would glitter. It is taken smaller there.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, small ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    if (small) {
      gl.generateMipmap(gl.TEXTURE_2D);
      if (finest) gl.texParameterf(gl.TEXTURE_2D, finest.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    }
    textures.set(name, texture);
  };
  load('grain', replayGrain(), true, true);
  load('map', map, false, false);
  if (extra) load('extra', extra, Boolean(extra.repeats), Boolean(extra.repeats));
  for (const [name, { image, repeats }] of Object.entries(sheets)) {
    load(name, image, repeats, true);
    if (image.getContext) image.width = image.height = 0;
  }

  // Everything that stands, one group after the other, and the ground and the sky after them.
  const order = { solid: 0, sheer: 1, glow: 2 };
  const groups = [...mesh.groups.values()].sort((a, b) => order[a.kind] - order[b.kind]);
  let first = 0;
  const lists = groups.map(({ sheet, kind, values }) => {
    const list = { sheet, kind, first, count: values.length / 8 };
    first += list.count;
    return list;
  });
  const values = new Float32Array((first + 6) * 8);
  for (const [i, { values: own }] of groups.entries()) values.set(own, lists[i].first * 8);
  const { bounds } = map, midX = bounds[0] + .5 / bounds[2], midZ = bounds[1] + .5 / bounds[3];
  [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].forEach(([x, z], i) => values.set([midX + x * out, 0, midZ + z * out], (first + i) * 8));
  const buffer = gl.createBuffer(), corner = gl.createBuffer(), passing = gl.createBuffer(), most = 16;
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, corner);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, passing);
  gl.bufferData(gl.ARRAY_BUFFER, most * 6 * 32, gl.DYNAMIC_DRAW);
  const point = from => {
    gl.bindBuffer(gl.ARRAY_BUFFER, from);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 32, 12);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 32, 20);
    gl.enableVertexAttribArray(1);
    gl.enableVertexAttribArray(2);
  };
  gl.enableVertexAttribArray(0);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const near = .1, distant = 1200;
  let seen = null;
  function use({ program, at }, picture) {
    gl.useProgram(program);
    gl.uniformMatrix4fv(at('view'), false, picture.view);
    gl.uniform3fv(at('eye'), picture.eye);
    gl.uniform1f(at('pixel'), picture.pixel);
    gl.uniform1f(at('time'), picture.time);
    gl.uniform4fv(at('cars[0]'), picture.cars);
    gl.uniform2fv(at('shine'), picture.shine);
    for (const [name, unit] of Object.entries(units)) if (at(name)) gl.uniform1i(at(name), unit);
    for (const [name, value] of Object.entries(uniforms)) if (at(name)) gl[`uniform${value.length}fv`](at(name), value);
    return at;
  }
  function stand(program, picture, flip, kinds) {
    const at = use(program, picture);
    gl.uniform1f(at('mirrored'), flip);
    for (const { sheet, kind, first: from, count } of lists) {
      if (!kinds.includes(kind)) continue;
      gl.activeTexture(gl.TEXTURE0 + units.sheet);
      gl.bindTexture(gl.TEXTURE_2D, textures.get(sheet));
      gl.uniform1f(at('cut'), kind === 'solid' ? .4 : .004);
      gl.depthMask(kind === 'solid');
      gl.drawArrays(gl.TRIANGLES, from, count);
    }
    gl.depthMask(true);
    return at;
  }
  function shineGlows(picture, flip, flashes) {
    const at = use(glow, picture);
    gl.uniform1f(at('mirrored'), flip);
    gl.uniform2fv(at('lens'), picture.lens);
    gl.depthMask(false);
    for (const { kind, first: from, count } of lists) if (kind === 'glow') gl.drawArrays(gl.TRIANGLES, from, count);
    if (flashes) {
      point(passing);
      gl.drawArrays(gl.TRIANGLES, 0, flashes);
      point(buffer);
    }
    gl.depthMask(true);
  }

  return {
    // Paints the whole place, and keeps how it was seen for what is laid over the cars after. `moment` tells the time,
    // the cars and whether their lamps are lit. `flashes` are glows of this one picture.
    paint(ctx, camera, focal, eye, moment = {}, flashes = []) {
      if (gl.isContextLost()) return false;
      const { width, height } = ctx.canvas;
      // The canvas only ever grows: a small picture is drawn in its corner, and no picture costs a new canvas.
      if (canvas.width < width || canvas.height < height) {
        canvas.width = Math.max(canvas.width, width);
        canvas.height = Math.max(canvas.height, height);
      }
      // The camera turns and moves a place, and no more: what it does to three steps is what it does to all.
      const from = camera(0, 0, 0), [x, y, z] = [camera(1, 0, 0), camera(0, 1, 0), camera(0, 0, 1)].map(step => step.map((value, i) => value - from[i]));
      const lens = [2 * focal / width, 2 * focal / height], depth = (distant + near) / (distant - near), shift = -2 * distant * near / (distant - near);
      const column = ([a, b, c], w) => [a * lens[0], b * lens[1], c * depth + w, c];
      const view = new Float32Array([...column(x, 0), ...column(y, 0), ...column(z, 0), ...column(from, shift)]);
      const { time = 0, cars: driven = [], lights = false, scale = 1 } = moment;
      const cars = new Float32Array(8);
      driven.slice(0, 2).forEach((car, i) => cars.set([car.x, car.z, Math.cos(car.heading), Math.sin(car.heading)], i * 4));
      const picture = { view, eye, lens, pixel: 1 / focal, time, cars, shine: driven.slice(0, 2).map(car => lights && !car.still ? 1 : 0).concat([0, 0]).slice(0, 2) };
      gl.viewport(0, canvas.height - height, width, height);
      gl.disable(gl.SCISSOR_TEST);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      const above = use(sky, picture), back = replayLensBack(x, y, z);
      gl.uniformMatrix3fv(above('look'), false, back.map(step => step[0] / lens[0])
        .concat(back.map(step => step[1] / lens[1]), back.map(step => step[2])));
      gl.disableVertexAttribArray(1);
      gl.disableVertexAttribArray(2);
      gl.bindBuffer(gl.ARRAY_BUFFER, corner);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
      gl.disable(gl.DEPTH_TEST);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST);

      let lit = 0;
      if (flashes.length) {
        const bright = createReplayMesh();
        for (const flash of flashes.slice(0, most)) bright.glow(...flash);
        const own = new Float32Array(bright.groups.values().next().value.values);
        gl.bindBuffer(gl.ARRAY_BUFFER, passing);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, own);
        lit = own.length / 8;
      }
      point(buffer);
      // Wet ground shows all that stands on it upside down. That is drawn first, and the ground over it lets through
      // as much of it as it is wet.
      if (mirrored) {
        stand(solid, picture, -1, ['solid']);
        shineGlows(picture, -1, lit);
      }
      const below = use(ground, picture);
      gl.uniform1f(below('mirrored'), 1);
      gl.uniform4fv(below('bounds'), bounds);
      if (extra) gl.uniform4fv(below('extraBounds'), extra.bounds);
      gl.drawArrays(gl.TRIANGLES, first, 6);
      stand(solid, picture, 1, ['solid', 'sheer']);
      shineGlows(picture, 1, lit);
      seen = { picture, camera, focal, width, height, driven, scale };
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.drawImage(canvas, 0, 0, width, height, 0, 0, width, height);
      ctx.restore();
      return true;
    },
    // Once the cars are in the picture: what stands between the eye and a car is laid over it again. Most often
    // nothing does, and nothing is drawn.
    paintFront(ctx, cars) {
      if (!seen || gl.isContextLost()) return false;
      const { picture, camera, focal, width, height, scale } = seen, { eye } = picture;
      let left = width, right = 0, high = height, low = 0;
      for (const car of cars) {
        const dx = car.x - eye[0], dz = car.z - eye[2], long = Math.hypot(dx, dz), [x, y, z] = camera(car.x, .3 * scale, car.z);
        // As far about the car as its smoke may hang.
        const reach = 2.4 * scale;
        if (long < .4 || z < near) continue;
        const hidden = blockers.some(({ x: bx, z: bz, reach: wide }) => {
          const along = ((bx - eye[0]) * dx + (bz - eye[2]) * dz) / long, across = Math.abs((bz - eye[2]) * dx - (bx - eye[0]) * dz) / long;
          return along > -wide && along - wide < long && across < wide + reach * Math.max(.15, Math.min(1, along / long));
        });
        if (!hidden) continue;
        const size = z > reach ? reach * focal / z : width;
        left = Math.min(left, width / 2 + x * focal / z - size);
        right = Math.max(right, width / 2 + x * focal / z + size);
        high = Math.min(high, height / 2 - y * focal / z - size);
        low = Math.max(low, height / 2 - y * focal / z + size);
      }
      left = Math.max(0, Math.floor(left)); right = Math.min(width, Math.ceil(right));
      high = Math.max(0, Math.floor(high)); low = Math.min(height, Math.ceil(low));
      if (right <= left || low <= high) return false;
      gl.enable(gl.SCISSOR_TEST);
      gl.viewport(0, canvas.height - height, width, height);
      gl.scissor(left, canvas.height - low, right - left, low - high);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      point(buffer);
      const [main] = cars, dx = main.x - eye[0], dz = main.z - eye[2], long = Math.hypot(dx, dz) || 1;
      const at = use(front, picture);
      gl.uniform4f(at('ahead'), dx / long, dz / long, long, 0);
      gl.uniform2f(at('sizes'), scale, cars.length > 1 ? scale : 0);
      stand(front, picture, 1, ['solid', 'sheer']);
      gl.disable(gl.SCISSOR_TEST);
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.drawImage(canvas, left, high, right - left, low - high, left, high, right - left, low - high);
      ctx.restore();
      return true;
    },
    dispose() {
      for (const texture of textures.values()) gl.deleteTexture(texture);
      for (const held of [buffer, corner, passing]) gl.deleteBuffer(held);
      for (const program of programs) gl.deleteProgram(program);
      release();
    },
  };
}
