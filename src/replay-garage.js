function garagePicture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  return c;
}

// The sheet of the photos on the wall: four across and two down, each a picture or the bare card of an empty frame.
function paintGaragePhotos(c, pictures) {
  const w = c.canvas.width / 4, h = c.canvas.height / 2;
  for (let n = 0; n < 8; n++) {
    const x = (n % 4) * w, y = (n >> 2) * h, picture = pictures[n];
    c.fillStyle = '#cfc8b8';
    c.fillRect(x, y, w, h);
    if (picture) c.drawImage(picture, x, y, w, h);
    else {
      c.fillStyle = '#bdb5a3';
      c.fillRect(x + w * .08, y + h * .12, w * .84, h * .76);
    }
  }
}

function garageRandom(seed) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

function speckleGarage(ctx, w, h, amount, seed = 7) {
  const r = garageRandom(seed),
    d = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < d.data.length; i += 4) {
    const n = (r() - .5) * amount;
    for (let k = 0; k < 3; k++) d.data[i + k] += n;
  }
  ctx.putImageData(d, 0, 0);
}

function glowGarage(c, x, y, rx, ry, rgb, a) {
  c.save();
  c.translate(x, y);
  c.scale(rx, ry);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, `rgba(${rgb},${a})`);
  g.addColorStop(.35, `rgba(${rgb},${a * .4})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  c.fillStyle = g;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
}

function stainGarage(c, w, h, n, r, dark = .2) {
  for (let i = 0; i < n; i++)
    glowGarage(c, r() * w, r() * h, 30 + r() * 190, 20 + r() * 110, r() < .6 ? '8,10,11' : '190,200,196', r() * dark);
  for (let i = 0; i < n; i++) {
    c.fillStyle = `rgba(8,10,11,${r() * .16})`;
    c.fillRect(r() * w, r() * h * .4, 2 + r() * 7, h * (.2 + r() * .6));
  }
}

// Two home garages built from the same parts. Walls are listed as [far, right, near, left].
const replayGarageStyles = {
  // Night, under tubes of cold light: along the ceiling and all around at the foot of the walls. One warm lamp by the sofa.
  loft: {
    walls: ['front', 'bike', 'car', 'sofa'],
    tint: [.94, 1, 1.1],
    sky: [.034, .042, .06],
    ground: [.024, .03, .042],
    wall: [.62, .64, .68],
    ceil: 'concrete',
    pine: [98, 72, 53],
    oak: [70, 50, 37],
    leather: '#75503a',
    deep: '#644330',
    accent: '#33383c',
    car: ['supra', '#3b464d'],
    box: '#1b1e21',
    drawer: '#2b2f33',
    tank: '#16201c',
    neon: ['255,112,34', '255,170,96', '#fff1de'],
    glow: [1.3, .62, .26],
    lines: [.72, .9, 1.12],
    strip: [.3, .66, 1],
    air: { sky: [.035, .045, .065], horizon: [.15, .19, .25], ground: [.045, .05, .06], lamps: [1.35, 1.55, 1.75], dark: 1 },
  },
  // A joiner's workshop of timber in the last hour of sun, which comes in low through a door that is half up and two
  // windows. A few bare bulbs and a stove are lit already.
  wood: {
    walls: ['front', 'bike', 'car', 'sofa'],
    tint: [1.15, .9, .64],
    sky: [.062, .062, .07],
    ground: [.07, .055, .042],
    wall: [1, 1, 1],
    ceil: 'timber',
    leather: '#664737',
    deep: '#553624',
    car: ['silvia', '#77705f'],
    tank: '#24483d',
    accent: '#7d8a5a',
    // How far its light slips along the wall and falls for each step into the room.
    sun: { slip: .42, rise: .2, color: [5, 3.1, 1.6], floor: [.98, .84, .6], sky: [2.6, 1.9, 1.15], haze: [.8, .55, .3] },
    air: { sky: [.09, .075, .06], horizon: [.42, .3, .18], ground: [.1, .07, .045], lamps: [1.5, 1.15, .7], dark: .5 },
  },
};
// The sofa looks across the long side of the mat, so the garage is turned around the mat until it does:
// to the near wall for a mat that is wide in the video, to a side wall for one that runs away from the camera.
function replayGarageWalls(walls, wide) {
  const from = walls.indexOf('sofa'), to = wide ? 2 : from % 2 ? from : 1;
  return walls.map((_, i) => walls[(i + from - to + 4) % 4]);
}

// How far from the sofa's wall the pit mat lies. It is laid at the side of the course, and moves toward the wall only
// as far as it takes to lie clear of the filmed floor, which reaches a different way in each video.
// `samplesAt` gives the places on the floor that the mat would cover at a depth.
function replayPitDepth(covered, samplesAt, nearest = 6.2, farthest = 5.1, step = .05) {
  if (!covered) return nearest;
  for (let i = 0; nearest - i * step > farthest - 1e-9; i++) {
    const depth = nearest - i * step;
    if (!samplesAt(depth).some(([x, z]) => covered(x, z))) return depth;
  }
  return farthest;
}

// Where along its wall the sofa stands, from the middle of the wall, and what still has room beside it. The owner's car
// reaches along the same wall from the low end to `car`, and the sofa stands clear of it. `side` is how wide the large
// piece beside the sofa is and how far it keeps from the far corner, and `more` what is put to it where there is room.
function replaySofaPlace(long, car, side, more = 0) {
  const half = 5, table = 2.36, x = Math.max(4.4 - long * .16, car + .5 + half), room = long / 2 - x - half;
  const wide = side.wide + more, whole = more && room >= wide + side.off + table;
  const taken = whole ? wide : side.wide, beside = room >= taken + side.off;
  return { x, beside, whole: Boolean(whole), table: room - (beside ? taken + side.off : 0) >= table, middle: long / 2 - side.off - taken / 2 };
}

// The pit mats a car can be set up on. Two are after those that enjoy smile Co. sells, ESGRC-AC021 and ESGRC-AC022, and are
// drawn from the logos it gave. The logo of MZ FORMULA on the first was not among them, and is left out.
const replayPitMats = { echo: paintReplayEchoMat, smile: paintReplaySmileMat, mrd: paintReplayMrdMat };
// Where the mat is on the sheet of the garage's pictures.
const replayPitMatPlace = [1500, 1520, 528, 350];

// A mat is drawn the same on the garage's floor and under the car in the pit.
function paintReplayPitMat(c, w, h, name = 'echo') {
  (Object.hasOwn(replayPitMats, name) ? replayPitMats[name] : paintReplayEchoMat)(c, w, h);
}

// Suede: a nap brushed this way and that, and a hem sewn over the edge.
function paintReplaySuede(c, w, h, fill, hem) {
  c.fillStyle = fill;
  c.fillRect(0, 0, w, h);
  const random = garageRandom(41);
  for (let i = 0; i < 60; i++) {
    const x = random() * w, y = random() * h, r = h * (.06 + random() * .16), cloud = c.createRadialGradient(x, y, 0, x, y, r), tone = i % 2 ? '255,255,255' : '0,0,0';
    cloud.addColorStop(0, `rgba(${tone},.05)`);
    cloud.addColorStop(1, `rgba(${tone},0)`);
    c.fillStyle = cloud;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  c.strokeStyle = hem;
  c.lineWidth = 6;
  c.strokeRect(3, 3, w - 6, h - 6);
  c.strokeStyle = 'rgba(0,0,0,.28)';
  c.lineWidth = 5;
  c.setLineDash([1, 2]);
  c.strokeRect(3, 3, w - 6, h - 6);
  c.setLineDash([]);
}

function paintReplaySmileMat(c, w, h) {
  const fade = c.createLinearGradient(0, 0, 0, h);
  for (const [at, color] of [[0, '#1b78e2'], [.3, '#2b8fd6'], [.58, '#2f9fa6'], [.78, '#43ac54'], [1, '#62bb1f']]) fade.addColorStop(at, color);
  c.save();
  paintReplaySuede(c, w, h, fade, fade);
  paintReplayLogo(c, 'ballWhite', w * .5, h * .375, h * .45);
  paintReplayLogo(c, 'smileWord', w * .5, h * .69, w * .62);
  paintReplayLogo(c, 'mrd', w * .385, h * .87, w * .155, '#ffffff');
  paintReplayLogo(c, 'laboBar', w * .615, h * .87, w * .175, '#ffffff');
  c.restore();
}

function paintReplayMrdMat(c, w, h) {
  c.save();
  paintReplaySuede(c, w, h, '#26282c', '#24333d');
  paintReplayLogo(c, 'mrdOrange', w * .5, h * .87, w * .3);
  for (const [name, x, turn, wide] of [['smileWhite', .085, 1, .36], ['laboWord', .92, -1, .27]]) {
    c.save();
    c.translate(w * x, h * .47);
    c.rotate(turn * Math.PI / 2);
    paintReplayLogo(c, name, 0, 0, h * wide, '#ffffff');
    c.restore();
  }
  c.restore();
}

// A dark work mat with a bay for the car, ruled edges and hazard ends.
function paintReplayEchoMat(c, w, h) {
  const ink = '#ebe7dc', warm = '#ff9d2e';
  c.save();
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = '#0d0f12';
  c.fillRect(0, 0, w, h);
  // A woven surface, lit a little in the middle.
  c.lineWidth = 1;
  for (let i = -h; i < w; i += 9) {
    c.strokeStyle = '#ffffff0b';
    c.beginPath(); c.moveTo(i, 0); c.lineTo(i + h, h); c.stroke();
    c.strokeStyle = '#00000059';
    c.beginPath(); c.moveTo(i + h + 4, 0); c.lineTo(i + 4, h); c.stroke();
  }
  const glow = c.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * .55);
  glow.addColorStop(0, '#ffffff1f');
  glow.addColorStop(1, '#ffffff00');
  c.fillStyle = glow;
  c.fillRect(0, 0, w, h);
  // Hazard stripes close the two short ends.
  const band = 30, edge = 12;
  for (const x of [edge, w - edge - band]) {
    c.save();
    c.beginPath(); c.rect(x, edge, band, h - edge * 2); c.clip();
    c.fillStyle = warm;
    c.fillRect(x, edge, band, h - edge * 2);
    c.strokeStyle = '#111316';
    c.lineWidth = 11;
    for (let y = -band; y < h + band; y += 26) { c.beginPath(); c.moveTo(x - 4, y + band); c.lineTo(x + band + 4, y - 6); c.stroke(); }
    c.restore();
  }
  c.strokeStyle = ink;
  c.lineWidth = 3;
  c.strokeRect(edge, edge, w - edge * 2, h - edge * 2);
  // The bay the car stands in, with its centre lines and a rule along the near edge.
  const bw = w * .7, bh = h * .46, bx = (w - bw) / 2, by = (h - bh) / 2 - 22;
  c.lineWidth = 2;
  c.setLineDash([10, 7]);
  c.strokeStyle = '#ebe7dc9c';
  c.strokeRect(bx, by, bw, bh);
  c.setLineDash([]);
  c.strokeStyle = warm;
  c.lineWidth = 5;
  for (const [x, y, sx, sy] of [[bx, by, 1, 1], [bx + bw, by, -1, 1], [bx, by + bh, 1, -1], [bx + bw, by + bh, -1, -1]]) {
    c.beginPath(); c.moveTo(x + sx * 26, y); c.lineTo(x, y); c.lineTo(x, y + sy * 26); c.stroke();
  }
  c.strokeStyle = '#ebe7dc55';
  c.lineWidth = 1.5;
  c.beginPath(); c.moveTo(w / 2, by - 12); c.lineTo(w / 2, by + bh + 12); c.moveTo(bx - 12, by + bh / 2); c.lineTo(bx + bw + 12, by + bh / 2); c.stroke();
  c.strokeStyle = ink;
  for (let i = 0, x = edge + band + 14; x <= w - edge - band - 14; x += 11, i++) {
    c.lineWidth = i % 5 ? 1 : 2;
    c.beginPath(); c.moveTo(x, h - edge - 3); c.lineTo(x, h - edge - (i % 5 ? 9 : 16)); c.stroke();
  }
  // The name along the near edge, in front of the car, slanted like the wordmark.
  c.save();
  c.translate(w / 2, h - edge - 44);
  c.transform(1, 0, -.22, 1, 0, 0);
  c.fillStyle = ink;
  c.font = '900 40px sans-serif';
  c.fillText('DRIFT', -80, 0);
  c.fillStyle = warm;
  c.fillText('ECHO', 74, 0);
  c.restore();
  c.fillStyle = '#ebe7dcb8';
  c.font = 'bold 13px sans-serif';
  c.textAlign = 'left';
  c.fillText('PIT  /  1:28 SETUP', edge + band + 14, edge + 16);
  c.textAlign = 'right';
  c.fillText('GARAGE', w - edge - band - 14, edge + 16);
  paintReplayLogo(c, 'mrdOrange', edge + band + 56, edge + 40, 84);
  paintReplayLogo(c, 'smileWhite', w / 2, edge + 27, 140);
  paintReplayLogo(c, 'zero', w - edge - band - 44, edge + 40, 58);
  for (const x of [edge + band + 40, w - edge - band - 40]) paintReplayLogo(c, 'ballWhite', x, h - edge - 48, 50);
  c.restore();
}

// Lets the picture that is bound be taken smaller where it is seen from afar. Its sizes have to be powers of two.
function shrinkReplayPicture(gl, aniso) {
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
}

// Hands the course to the graphics card, as a part of the garage that lies on its floor: the course as it was filmed, told
// in `pixels`, or a mat that is laid instead of it, on a `canvas`. The corners are left and right in front, then in back.
function layReplayCourse(gl, { pixels, canvas: printed, w, h, corners }, { pack, upload, plainly, smoothly }) {
  const buffer = gl.createBuffer(), texture = gl.createTexture();
  const [a, b, c, d] = corners.map(([x, z], i) => [x, 0, z, 0, 1, 0, i % 2, i >> 1, 1, 1, 1, 0]);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, pack([...a, ...b, ...c, ...c, ...b, ...d], false), gl.STATIC_DRAW);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  if (printed) {
    // The print of a mat is finer than the film, and would glitter from afar.
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    upload(printed);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    smoothly();
  } else {
    upload({ pixels, width: w, height: h }, true);
    plainly();
  }
  return { buffer, texture, count: 6, batches: null };
}

// A home garage seen from a palm-sized car: the mat lies on its floor and everything around it is life size.
// `covered` tells where the filmed floor lies, so that the pit can be set down beside it.
function createReplayGarage(course, kind, antialias = true, covered = null, mat = 'echo') {
  if (!Object.hasOwn(replayGarageStyles, kind)) return null;
  const canvas = document.createElement('canvas'),
    gl = canvas.getContext('webgl', { alpha: true, antialias });
  if (!gl || gl.isContextLost()) return null;
  const style = replayGarageStyles[kind];
  // Furniture is drawn at 4.4 units per meter, then scaled so that a 1/28 car (about 16 cm) is one unit long.
  const M = 4.4,
    K = 6.1 / M,
    h = 2.55 * M,
    depth = { front: 8.5, sofa: 8, car: 13.5, bike: 8.5 };
  const xs = course.points.map(p => p.x).filter(Number.isFinite),
    zs = course.points.map(p => p.z).filter(Number.isFinite);
  const walls = replayGarageWalls(style.walls, Math.max(...xs) - Math.min(...xs) >= Math.max(...zs) - Math.min(...zs));
  const [far, right, close, left] = walls,
    X0 = Math.min(...xs) - depth[left] * K,
    X1 = Math.max(...xs) + depth[right] * K,
    Z0 = Math.min(...zs) - depth[far] * K,
    Z1 = Math.max(...zs) + depth[close] * K;
  const r = garageRandom(77),
    hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255);
  const groups = {};
  let place = { x: 0, z: 0, c: 1, s: 0, k: 1 };
  const at = (x, z, angle, k = 1) => {
    place = { x, z, c: Math.cos(angle), s: Math.sin(angle), k };
  };
  // The things a lens may have to come in past. Each is whole or not there at all, so what is built from one `begin` to the
  // next goes together: the side of the room it stands along, and for each part the pairs of places its corners are between.
  const things = {}, begun = {};
  let building = null;
  const begin = (name, side = name) => {
    for (const [group, { length }] of Object.entries(groups)) {
      if (building && length > (begun[group] ?? 0)) (building.ranges[group] ??= []).push([begun[group] ?? 0, length]);
      begun[group] = length;
    }
    building = name && (things[name] ??= { side, ranges: {} });
  };
  // While something is built leaning, `lean` turns it about a line along the wall: { angle, y, z }.
  let lean = null;
  const leant = ([x, y, z], from) => { const c = Math.cos(lean.angle), q = Math.sin(lean.angle), b = y - (from ? lean.y : 0), d = z - (from ? lean.z : 0); return [x, b * c + d * q + (from ? lean.y : 0), d * c - b * q + (from ? lean.z : 0)]; };
  const turn = ([x, y, z]) => [x * place.c - z * place.s, y, x * place.s + z * place.c];
  const vertex = (group, p, n, uv, color, gloss) => {
    const q = turn(lean ? leant(p, true) : p),
      m = turn(lean ? leant(n, false) : n);
    (groups[group] ??= []).push(q[0] * place.k + place.x, q[1] * place.k, q[2] * place.k + place.z, ...m, uv[0], uv[1], ...color, gloss);
  };
  const tri = (group, ps, ns, uvs, color, gloss) => ps.forEach((p, i) => vertex(group, p, ns[i] ?? ns[0], uvs[i], color, gloss));
  const quad = (group, a, b, c, d, n, uv, color = [1, 1, 1], gloss = 0) => {
    const [u0, v0, u1, v1] = uv;
    tri(
      group,
      [a, b, c],
      [n],
      [
        [u0, v0],
        [u1, v0],
        [u1, v1],
      ],
      color,
      gloss,
    );
    tri(
      group,
      [a, c, d],
      [n],
      [
        [u0, v0],
        [u1, v1],
        [u0, v1],
      ],
      color,
      gloss,
    );
  };
  // Without `back` it has no far side and no underside, as nobody sees those of what stands on a shelf.
  // `along` runs the grain of its picture along the length and not up. `split` cuts large faces into pieces no longer than it, for the light to change along them.
  const box = (cx, cy, cz, sx, sy, sz, color, { group = 'plain', gloss = 0, k = 4, split = 0, back = true, along = false } = {}) => {
    const col = typeof color === 'string' ? hex(color) : color,
      x = sx / 2,
      y = sy / 2,
      z = sz / 2,
      P = (a, b, c) => [cx + a * x, cy + b * y, cz + c * z];
    const f = (a, b, c, d, n, w, h) => {
      const o = r(), across = split ? Math.ceil(w / split) : 1, up = split ? Math.ceil(h / split) : 1;
      const at = (i, j) => a.map((v, q) => v + (b[q] - v) * i / across + (d[q] - v) * j / up);
      for (let i = 0; i < across; i++) for (let j = 0; j < up; j++)
      {
        const u0 = o + w / k * i / across, v0 = h / k * j / up, u1 = o + w / k * (i + 1) / across, v1 = h / k * (j + 1) / up, spots = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
        if (!along) quad(group, ...spots, n, [u0, v0, u1, v1], col, gloss);
        else for (const part of [[0, 1, 2], [0, 2, 3]]) tri(group, part.map(q => spots[q]), [n], part.map(q => [[v0 + o, u0], [v0 + o, u1], [v1 + o, u1], [v1 + o, u0]][q]), col, gloss);
      }
    };
    f(P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), [0, 0, 1], sx, sy);
    if (back) f(P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1), [0, 0, -1], sx, sy);
    f(P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), [1, 0, 0], sz, sy);
    f(P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1), [-1, 0, 0], sz, sy);
    f(P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1), [0, 1, 0], sx, sz);
    if (back) f(P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1), [0, -1, 0], sx, sz);
  };
  // Cushions and tanks: a box whose edges are rolled over by `round`.
  const soft = (cx, cy, cz, sx, sy, sz, round, color, { group = 'plain', gloss = 0, n = Math.max(sx, sy, sz) < 1 ? 2 : 3 } = {}) => {
    const col = hex(color),
      half = [sx / 2, sy / 2, sz / 2],
      R = Math.min(round, ...half);
    const point = q => {
      const inner = q.map((v, i) => Math.max(-half[i] + R, Math.min(half[i] - R, v * half[i]))),
        d = q.map((v, i) => v * half[i] - inner[i]),
        l = Math.hypot(...d) || 1,
        m = d.map(v => v / l);
      return { p: [cx + inner[0] + m[0] * R, cy + inner[1] + m[1] * R, cz + inner[2] + m[2] * R], m };
    };
    const ease = t => {
      const v = t * 2 - 1;
      return Math.sign(v) * Math.abs(v) ** .45;
    };
    for (let axis = 0; axis < 3; axis++)
      for (const side of [-1, 1])
        for (let i = 0; i < n; i++)
          for (let j = 0; j < n; j++) {
            const make = (a, b) => {
              const q = [0, 0, 0];
              q[axis] = side;
              q[(axis + 1) % 3] = ease(a / n);
              q[(axis + 2) % 3] = ease(b / n);
              return point(q);
            };
            const s = [make(i, j), make(i + 1, j), make(i + 1, j + 1), make(i, j + 1)];
            for (const t of [
              [0, 1, 2],
              [0, 2, 3],
            ])
              tri(
                group,
                t.map(v => s[v].p),
                t.map(v => s[v].m),
                t.map(v => [s[v].p[(axis + 1) % 3] / 2.4, s[v].p[(axis + 2) % 3] / 2.4]),
                col,
                gloss,
              );
          }
  };
  const tube = (a, b, r0, color, { r1 = r0, gloss = 0, seg = r0 < .08 ? 4 : 8, cap = r0 > .07, group = 'plain' } = {}) => {
    const col = typeof color === 'string' ? hex(color) : color,
      d = b.map((v, i) => v - a[i]),
      l = Math.hypot(...d),
      w = d.map(v => v / l),
      t = Math.abs(w[1]) > .9 ? [1, 0, 0] : [0, 1, 0];
    let u = [w[1] * t[2] - w[2] * t[1], w[2] * t[0] - w[0] * t[2], w[0] * t[1] - w[1] * t[0]];
    const ul = Math.hypot(...u);
    u = u.map(v => v / ul);
    const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
    const ring = i => {
      const k = (i / seg) * 2 * Math.PI;
      return u.map((q, j) => q * Math.cos(k) + v[j] * Math.sin(k));
    };
    for (let i = 0; i < seg; i++) {
      const n0 = ring(i),
        n1 = ring(i + 1),
        A = a.map((q, j) => q + n0[j] * r0),
        B = a.map((q, j) => q + n1[j] * r0),
        C = b.map((q, j) => q + n1[j] * r1),
        E = b.map((q, j) => q + n0[j] * r1);
      tri(
        group,
        [A, B, C],
        [n0, n1, n1],
        [
          [i / seg, 0],
          [(i + 1) / seg, 0],
          [(i + 1) / seg, l / 3],
        ],
        col,
        gloss,
      );
      tri(
        group,
        [A, C, E],
        [n0, n1, n0],
        [
          [i / seg, 0],
          [(i + 1) / seg, l / 3],
          [i / seg, l / 3],
        ],
        col,
        gloss,
      );
      if (cap) {
        // What stands on something shows no underside.
        if (w[1] < .9) tri(
          group,
          [a, A, B],
          [w.map(q => -q)],
          [
            [.5, .5],
            [0, 0],
            [1, 0],
          ],
          col,
          gloss,
        );
        tri(
          group,
          [b, E, C],
          [w],
          [
            [.5, .5],
            [0, 0],
            [1, 0],
          ],
          col,
          gloss,
        );
      }
    }
  };
  // A body drawn along x through rings of [x, height, half its height, half its depth]: tanks, saddles and helmets.
  const loft = (z, rings, color, { group = 'plain', gloss = 0, seg = 10 } = {}) => {
    const col = hex(color), at = (i, j) => {
      const [x, y, tall, deep] = rings[i], a = j / seg * 2 * Math.PI, before = rings[Math.max(0, i - 1)], after = rings[Math.min(rings.length - 1, i + 1)];
      const slope = -(after[2] + after[3] - before[2] - before[3]) / 2 / (Math.abs(after[0] - before[0]) || 1) * Math.sign(after[0] - before[0] || 1);
      const n = [slope, Math.sin(a) / tall * Math.min(tall, deep), Math.cos(a) / deep * Math.min(tall, deep)], long = Math.hypot(...n) || 1;
      return { p: [x, y + Math.sin(a) * tall, z + Math.cos(a) * deep], n: n.map(v => v / long), t: [x / 2.4, j / seg * 2] };
    };
    for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < seg; j++) {
      const ring = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      for (const k of [0, 1, 2, 0, 2, 3]) vertex(group, ring[k].p, ring[k].n, ring[k].t, col, gloss);
    }
  };
  const torus = (c, R, t, color, { gloss = 0, seg = t > .25 ? 24 : R > .8 ? 18 : 10, axis = 2, ring = t > .25 ? 6 : 3, group = 'plain' } = {}) => {
    const col = hex(color),
      P = (i, j) => {
        const a = (i / seg) * 2 * Math.PI,
          b = (j / ring) * 2 * Math.PI,
          n = [Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)],
          p = [Math.cos(a) * R + n[0] * t, Math.sin(a) * R + n[1] * t, n[2] * t];
        const sw = q => (axis === 2 ? q : axis === 1 ? [q[0], q[2], q[1]] : [q[2], q[1], q[0]]);
        return { p: sw(p).map((v, k) => v + c[k]), n: sw(n) };
      };
    for (let i = 0; i < seg; i++)
      for (let j = 0; j < ring; j++) {
        const s = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)];
        for (const k of [
          [0, 1, 2],
          [0, 2, 3],
        ])
          tri(
            group,
            k.map(v => s[v].p),
            k.map(v => s[v].n),
            // The picture of a tire runs around it one way and from wall to wall over the tread the other.
            k.map(v => [(i + (v === 1 || v === 2)) / seg * 6, ((j + (v > 1)) / ring + .5) % 1 || (v > 1 ? 1 : 0)]),
            col,
            gloss,
          );
      }
  };
  const decal = (name, cx, cy, z, w, h, gloss = 0, parts = 1) => {
    const [u0, v0, u1, v1] = art[name];
    for (let i = 0; i < parts; i++) for (let j = 0; j < parts; j++) {
      const X = share => cx - w / 2 + w * share / parts, Y = share => cy - h / 2 + h * share / parts;
      const U = share => u0 + (u1 - u0) * share / parts, V = share => v1 + (v0 - v1) * share / parts;
      quad('art', [X(i), Y(j), z], [X(i + 1), Y(j), z], [X(i + 1), Y(j + 1), z], [X(i), Y(j + 1), z], [0, 0, 1], [U(i), V(j), U(i + 1), V(j + 1)], [1, 1, 1], gloss);
    }
  };
  // A logo keeps its own shape: only how wide it is has to be told.
  const stuck = [];
  const sticker = (name, x, y, z, w, gloss = 0, parts = 1) => {
    const from = groups.art?.length ?? 0;
    decal(name, x, y, z, w, w * (art[name][3] - art[name][1]) / (art[name][2] - art[name][0]), gloss, parts);
    stuck.push([from, groups.art.length]);
  };
  // A cloth on a rail, clear of the wall.
  const flag = (x, top, w) => {
    const tall = w * 1.6;
    tube([x - w / 2 - .12, top, .16], [x + w / 2 + .12, top, .16], .05, '#a07a48', { group: 'steel', gloss: .8 });
    box(x, top - tall / 2, .1, w, tall, .04, '#141d4a', { back: false });
    sticker('flag', x, top - tall / 2, .14, w, 0, 3);
  };
  // A picture that lies on the floor, its lower edge toward the room.
  const spread = (name, x0, x1, y, z0, z1, parts = 4) => {
    const [u0, v0, u1, v1] = art[name], mix = (a, b, share) => a + (b - a) * share;
    for (let i = 0; i < parts; i++) for (let j = 0; j < parts; j++) {
      const X = k => mix(x0, x1, (i + k) / parts), Z = k => mix(z1, z0, (j + k) / parts);
      quad('art', [X(0), y, Z(0)], [X(1), y, Z(0)], [X(1), y, Z(1)], [X(0), y, Z(1)], [0, 1, 0],
        [mix(u0, u1, i / parts), mix(v1, v0, j / parts), mix(u0, u1, (i + 1) / parts), mix(v1, v0, (j + 1) / parts)]);
    }
  };
  // What stands in the way of the light, as boxes in the room.
  const blocks = [];
  const solid = (cx, cy, cz, sx, sy, sz) => {
    const a = turn([cx - sx / 2, cy - sy / 2, cz - sz / 2]), b = turn([cx + sx / 2, cy + sy / 2, cz + sz / 2]), move = [place.x, 0, place.z];
    const low = a.map((v, i) => Math.min(v, b[i]) * place.k + move[i]), high = a.map((v, i) => Math.max(v, b[i]) * place.k + move[i]);
    blocks.push([...low, ...high]);
  };
  // Light that hangs in the air about a lamp, turned to the eye.
  const halo = (x, y, z, size, color) => {
    const wide = size * place.k / 8;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      const q = turn([x, y, z]);
      (groups.halo ??= []).push(q[0] * place.k + place.x, q[1] * place.k, q[2] * place.k + place.z, a * wide, b * wide, 0, a * .5 + .5, b * .5 + .5, ...color, 0);
    }
  };
  // The dark right under small things, which the light worked out for the floor is too coarse for. A rug is drawn after the
  // dark on the floor and hides it, so what falls on one, as far out as `rug`, is a part of its own and drawn after that.
  const shadow = (cx, cz, sx, sz, a = .75, rug = -Infinity) => {
    const [z0, z1] = [cz - sz / 2, cz + sz / 2], edge = Math.max(z0, Math.min(z1, rug));
    for (const [group, y, from, to] of [['rugShadow', .024, z0, edge], ['shadow', .012, edge, z1]])
      if (to > from) quad(group, [cx - sx / 2, y, from], [cx + sx / 2, y, from], [cx + sx / 2, y, to], [cx - sx / 2, y, to],
        [0, 1, 0], [0, (from - z0) / sz, 1, to === z1 ? 1 : (to - z0) / sz], [a, a, a], 0);
  };

  // Pictures for the walls, drawn once into one sheet.
  const art = {},
    sheet = garagePicture(2048, 2048, c => {
      const put = (name, x, y, w, h, draw) => {
        art[name] = [x / 2048, y / 2048, (x + w) / 2048, (y + h) / 2048];
        c.save();
        c.beginPath();
        c.rect(x, y, w, h);
        c.clip();
        c.translate(x, y);
        draw(w, h);
        c.restore();
      };
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      // One stroke of a wide brush, as a car leaves it on the floor when it is thrown into a corner.
      if (!style.sun) put('ink', 0, 0, 820, 1160, (w, h) => {
        const q = garageRandom(91);
        c.fillStyle = '#e4ddcf';
        c.fillRect(0, 0, w, h);
        for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(120,104,80,${q() * .05})`; c.fillRect(q() * w, q() * h, 20 + q() * 160, 1); }
        c.lineCap = 'butt';
        for (let i = 0; i < 90; i++) {
          const off = (i / 90 - .5) * 176, dry = q(), from = 2.5 + q() * .1, to = from + 3.5 + q() * .7 - (dry > .7 ? .8 : 0);
          c.strokeStyle = `rgba(20,20,22,${dry > .82 ? .12 : .5 + q() * .4})`;
          c.lineWidth = 1.4 + q() * 2.2;
          c.beginPath();
          c.ellipse(w * .5 + off * .1, h * .46, 236 + off, 262 + off * .92, -.5, from, to);
          c.stroke();
        }
        for (let i = 0; i < 40; i++) { c.fillStyle = 'rgba(20,20,22,.7)'; c.beginPath(); c.arc(w * (.55 + q() * .36), h * (.66 + q() * .14), .8 + q() ** 4 * 7, 0, 7); c.fill(); }
        c.fillStyle = '#a5382a';
        c.fillRect(w * .8, h * .88, 34, 34);
      });
      // The name in one bent tube of light, letter by letter.
      // The underside of a cruiser board: bare wood that darkens toward its edge, with a black band between two silver lines.
      put('board', 840, 0, 250, 1011, (w, h) => {
        const q = garageRandom(16);
        c.fillStyle = '#b98f5f';
        c.fillRect(0, 0, w, h);
        for (let i = 0; i < 500; i++) { c.fillStyle = `rgba(${q() < .6 ? '84,52,24' : '232,200,156'},${.05 + q() * .12})`; c.fillRect(q() * w, q() * h, .8 + q() * 1.2, 60 + q() * 300); }
        const across = c.createLinearGradient(0, 0, w, 0), along = c.createLinearGradient(0, 0, 0, h);
        for (const [at, dark] of [[0, 1], [.07, .9], [.27, 0], [.73, 0], [.93, .9], [1, 1]]) across.addColorStop(at, `rgba(14,12,11,${dark})`);
        for (const [at, dark] of [[0, 1], [.07, .85], [.24, 0], [.82, 0], [.95, .8], [1, 1]]) along.addColorStop(at, `rgba(14,12,11,${dark})`);
        for (const shade of [across, along]) { c.fillStyle = shade; c.fillRect(0, 0, w, h); }
        // Hollows are cut where the wheels would touch.
        for (const y of [.158, .793]) for (const x of [0, w]) {
          c.fillStyle = '#12110f';
          c.beginPath(); c.ellipse(x, h * y, w * .19, h * .05, 0, 0, 7); c.fill();
          c.strokeStyle = 'rgba(150,140,126,.35)';
          c.lineWidth = 2;
          c.stroke();
        }
        c.fillStyle = '#131716';
        c.fillRect(w * .33, 0, w * .34, h);
        c.fillStyle = '#c3c7cc';
        for (const x of [.33, .655]) c.fillRect(w * x, 0, w * .018, h);
      });
      if (style.neon) put('neon', 0, 1240, 1200, 260, (w, h) => {
        c.clearRect(0, 0, w, h);
        const letters = {
          D: 'M0 0L.3 0Q.78 0 .78 .5Q.78 1 .3 1L0 1Z', R: 'M0 1L0 0L.42 0Q.74 0 .74 .27Q.74 .54 .42 .54L0 .54M.4 .54L.76 1', I: 'M0 0L0 1',
          F: 'M.62 0L0 0L0 1M0 .5L.52 .5', T: 'M0 0L.74 0M.37 0L.37 1', E: 'M.62 0L0 0L0 1L.62 1M0 .5L.52 .5',
          C: 'M.78 .2Q.68 0 .42 0Q0 0 0 .5Q0 1 .42 1Q.68 1 .78 .8', H: 'M0 0L0 1M.72 0L.72 1M0 .5L.72 .5', O: 'M.42 0Q.84 0 .84 .5Q.84 1 .42 1Q0 1 0 .5Q0 0 .42 0Z',
        }, wide = { I: 0, F: .62, E: .62, T: .74, R: .76, H: .72, C: .78, D: .78, O: .84 };
        const text = 'DRIFT ECHO', size = 104, gap = 34, step = letter => letter === ' ' ? 46 : wide[letter] * size + gap;
        const long = [...text].reduce((sum, letter) => sum + step(letter), -gap);
        c.lineJoin = c.lineCap = 'round';
        c.shadowColor = `rgb(${style.neon[0]})`;
        for (const [blur, line, color] of [[44, 9, `rgba(${style.neon[0]},.5)`], [18, 7, `rgba(${style.neon[1]},.9)`], [0, 4.5, style.neon[2]]]) {
          c.shadowBlur = blur;
          c.strokeStyle = color;
          let x = (w - long) / 2;
          for (const letter of text) {
            if (letters[letter]) {
              const path = new Path2D();
              path.addPath(new Path2D(letters[letter]), { a: size, b: 0, c: 0, d: size, e: x, f: (h - size) / 2 });
              c.lineWidth = line;
              c.stroke(path);
            }
            x += step(letter);
          }
        }
      });
      put('setupMat', ...replayPitMatPlace, (w, h) => paintReplayPitMat(c, w, h, mat));
      put('steer', ...replayPitPictures.steer, (w, h) => paintReplayPitSteer(c, w, h, replayPitColors[kind]));
      put('tire', ...replayPitPictures.tire, (w, h) => paintReplayPitTire(c, w, h));
      // A plain rug of thick wool, darker toward its edge.
      put('rug', 0, 1520, 900, 500, (w, h) => {
        const q = garageRandom(2);
        if (style.sun) return paintReplayKilim(c, w, h);
        c.fillStyle = '#77716a';
        c.fillRect(0, 0, w, h);
        for (let i = 0; i < 9000; i++) {
          c.strokeStyle = q() < .5 ? 'rgba(40,36,32,.22)' : 'rgba(210,202,190,.2)';
          c.lineWidth = 1 + q();
          const x = q() * w, y = q() * h;
          c.beginPath(); c.moveTo(x, y); c.lineTo(x + (q() - .5) * 9, y + 3 + q() * 7); c.stroke();
        }
        c.strokeStyle = '#35322f';
        c.lineWidth = 12;
        c.strokeRect(6, 6, w - 12, h - 12);
      });
      paintReplayGarageLogos(c, put);
      if (style.sun) {
        put('fire', 1120, 0, 420, 300, paintReplayFire.bind(null, c));
        put('rings', 1560, 0, 256, 256, paintReplayRings.bind(null, c));
      }
    });

  const wood = { group: 'pine', k: 6 },
    dark = { group: 'oak', k: 5 };
  const LX = X1 - X0,
    LZ = Z1 - Z0,
    cx = (X0 + X1) / 2,
    cz = (Z0 + Z1) / 2,
    lx = LX / K,
    lz = LZ / K;
  const lines = [], roomAt = (x, y, z) => { const q = turn([x, y, z]); return [q[0] * place.k + place.x, q[1] * place.k, q[2] * place.k + place.z]; };
  const wallAt = {
    [far]: [cx, Z0, 0, LX],
    [right]: [X1, cz, Math.PI / 2, LZ],
    [close]: [cx, Z1, Math.PI, LX],
    [left]: [X0, cz, -Math.PI / 2, LZ],
  };
  const face = name => {
    const [x, z, a, L] = wallAt[name];
    at(x, z, a, K);
    return L / K;
  };
  // The walls and the ceiling take their light from a picture of it, a row for each. Their corners tell where in the row.
  const rows = [];
  // `part` is the piece of the wall that the corners belong to, where it has openings.
  const shell = (group, corners, normal, [u, v], row, part = [0, 0, 1, 1]) => {
    const ends = [[part[0], part[1]], [part[2], part[1]], [part[2], part[3]], [part[0], part[3]]];
    for (const i of [0, 1, 2, 0, 2, 3]) vertex(group, corners[i], normal, [ends[i][0] * u, ends[i][1] * v], [...ends[i], row / 5], 0);
  };
  walls.forEach((name, row) => {
    begin(name);
    const L = face(name);
    const sheet = (x0, y0, x1, y1) => shell('wall', [[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]], [0, 0, 1], [L / 8, h / 8], row, [x0 / L + .5, y0 / h, x1 / L + .5, y1 / h]);
    let along = -L / 2;
    for (const { gate: [from, low, to, high] } of name === 'bike' && style.sun ? replayWorkshopOpenings(L).sort((a, b) => a.gate[0] - b.gate[0]) : []) {
      sheet(along, 0, from, h);
      if (low) sheet(from, 0, to, low);
      sheet(from, high, to, h);
      along = to;
    }
    sheet(along, 0, L / 2, h);
    const turned = place;
    rows.push({ at: (u, v) => [turned.x + (u - .5) * L * turned.k * turned.c, v * h * K, turned.z + (u - .5) * L * turned.k * turned.s], normal: turn([0, 0, 1]), tone: style.wall });
    if (!style.sun) box(0, .16, .04, L, .32, .08, '#26272a', { split: 3 });
    if (style.strip) {
      box(0, .37, .05, L, .05, .1, style.strip.map(v => v * .55 + .45), { gloss: -1 });
      lines.push({ from: roomAt(-L / 2, .42, .3), to: roomAt(L / 2, .42, .3), power: 2.3, color: style.strip });
    }
  });
  at(cx, cz, 0, K);
  begin('roof', 'above');
  shell('roof', [[-lx / 2, h, -lz / 2], [lx / 2, h, -lz / 2], [lx / 2, h, lz / 2], [-lx / 2, h, lz / 2]], [0, -1, 0], [lx / 7, lz / 7], 4);
  rows.push({ at: (u, v) => [X0 + u * LX, h * K, Z0 + v * LZ], normal: [0, -1, 0], tone: style.sun ? [1, 1, 1] : style.wall.map(v => v * .8) });
  begin('ceiling', 'above');
  for (let i = 1; i < 6; i++) {
    const x = -lx / 2 + (lx * i) / 6;
    if (style.sun) {
      box(x, h - .4, 0, .6, .8, lz, '#ffffff', { ...dark, split: 3 });
      solid(x, h - .4, 0, .5, .8, lz);
    } else {
      box(x, h - .62, 0, .42, .1, lz, '#3a3d42', { split: 4 });
      box(x, h - .3, 0, .1, .6, lz, '#2c2f33', { split: 4 });
      solid(x, h - .62, 0, .42, .1, lz);
    }
  }
  // A single duct runs along under the ceiling.
  if (style.lines) tube([-lx / 2, h - 1.15, -lz * .1], [lx / 2, h - 1.15, -lz * .1], .62, '#54595e', { group: 'steel', gloss: .3, seg: 12, cap: false });
  const lampRows = [-lz / 2 + (far === 'car' ? 11 : 4.2), lz / 2 - (close === 'car' ? 11 : 4.2)];
  lampRows.forEach(z => {
    if (!style.lines) return;
    for (const k of [-.27, .27]) {
      box(lx * k, h - .95, z, lx * .42, .16, .3, '#101113');
      box(lx * k, h - 1.05, z, lx * .41, .05, .2, [.93, .98, 1], { gloss: -1 });
      lines.push({ from: roomAt(lx * (k - .205), h - 1.1, z), to: roomAt(lx * (k + .205), h - 1.1, z), power: 3.9, color: style.lines });
      for (const end of [-1, 1]) for (const wire of [.18]) tube([lx * (k + end * wire), h - .9, z], [lx * (k + end * wire), h, z], .02, '#101113', { cap: false, seg: 3 });
    }
  });

  // What books and boxes are bound in, and what the small cars are painted.
  const cloths = ['#2f3336', '#6f726f', '#b9ae9b', '#7a4f33', '#22303a', '#8d8474'], coats = ['#1f3a2e', '#a9adb0', '#d9d0bb', '#5a1a1c', '#1f2f45', '#17191b', '#8a6a3f'];
  const any = list => list[Math.floor(r() * list.length)];
  const paints = color => replayParkedCoats.map(coat => hex(coat ?? color));
  const shines = replayParkedShines, carved = new Map();
  // `size` is the length of the car, and its nose points along `angle`.
  const standing = (x, y, z, size, angle) => {
    const ca = Math.cos(angle), sa = Math.sin(angle);
    return { spot: ([a, b, c]) => [x + (a * ca - c * sa) * size, y + b * size, z + (a * sa + c * ca) * size], way: ([a, b, c]) => [a * ca - c * sa, b, a * sa + c * ca] };
  };
  // A tire is turned on a lathe: its walls lean in to the rim, and the tread is flat. `spot` puts it where it belongs from
  // its own measure, in which it is one high and reaches one to either side; `thick` tells how wide it is for its height.
  function tire(spot, way, thick, seg) {
    const turns = [[.66, -.7], [.84, -1], [.96, -.88], [1, -.6], [1, .6], [.96, .88], [.84, 1], [.66, .7]];
    for (let i = 0; i < seg; i++) for (let j = 0; j + 1 < turns.length; j++) {
      const make = (step, k) => {
        const turned = step / seg * 2 * Math.PI, [r0, off] = turns[k], a = turns[Math.max(0, k - 1)], b = turns[Math.min(turns.length - 1, k + 1)];
        const out = (b[1] - a[1]) * thick, aside = a[0] - b[0], long = Math.hypot(out, aside) || 1;
        return { p: [Math.cos(turned) * r0, Math.sin(turned) * r0, off], n: [Math.cos(turned) * out / long, Math.sin(turned) * out / long, aside / long], t: [step / seg * 6, k / (turns.length - 1)] };
      };
      const ring = [make(i, j), make(i + 1, j), make(i + 1, j + 1), make(i, j + 1)];
      for (const k of [0, 1, 2, 0, 2, 3]) vertex('rubber', spot(ring[k].p), way(ring[k].n), ring[k].t, [.12, .12, .125], .12);
    }
  }
  // A small one, on a shelf or on the floor.
  function addToy(type, x, y, z, size, color, angle = 0) {
    if (!carved.has(type)) carved.set(type, carveReplayToy(replayCarTypes[type]));
    const { spot, way } = standing(x, y, z, size, angle), colors = paints(color);
    for (const corner of carved.get(type)) vertex('plain', spot(corner), way(corner.slice(3, 6)), [0, 0], colors[corner[6]], shines[corner[6]]);
  }
  // The owner's, at full size.
  function addCar(type, x, y, z, size, color, angle = 0) {
    const model = replayCarTypes[type], { spot, way } = standing(x, y, z, size, angle), colors = paints(color), radius = model.wheelRadius;
    for (const corner of smoothReplayBody(model)) vertex('car', spot(corner), way(corner.slice(3, 6)), corner.slice(7), colors[corner[6]], shines[corner[6]]);
    const wheel = readReplayMesh(model.wheel, model.positionScale), half = .036;
    // The wells the wheels stand in are dark, and close the body off behind them.
    for (const along of [model.axles.front, model.axles.rear]) for (const s of [-1, 1]) for (let i = 0; i < 12; i++) {
      const rim = step => [along + Math.cos(step / 6 * Math.PI) * radius * 1.4, Math.max(radius * .3, radius + Math.sin(step / 6 * Math.PI) * radius * 1.4), s * (model.track - half * 1.15)];
      for (const point of [[along, radius, s * (model.track - half * 1.15)], rim(i), rim(i + 1)]) vertex('plain', spot(point), way([0, 0, s]), [0, 0], [.012, .012, .013], 0);
    }
    for (const along of [model.axles.front, model.axles.rear]) for (const s of [-1, 1]) {
      for (let i = 0; i < wheel.length; i += 3) {
        const face = wheel.slice(i, i + 3);
        if (face[0][6] !== 7) continue;
        for (const [a, b, c, p, q, w] of face) vertex('steel', spot([a + along, b + radius, (c + model.track) * s]), way([p, q, w * s]), [a * 4, b * 4], [.62, .63, .65], .8);
      }
      tire(([a, b, c]) => spot([along + a * radius, radius + b * radius, s * model.track + c * half]), ([a, b, c]) => way([a, b, c]), half / radius, 26);
      // The brake behind the spokes, and the dark beyond it.
      for (const [r0, off, color, gloss] of [[.68, -.1, [.02, .02, .022], 0], [.5, .1, [.3, .3, .31], .5]]) for (let i = 0; i < 14; i++) {
        const rim = step => [along + Math.cos(step / 7 * Math.PI) * r0 * radius, radius + Math.sin(step / 7 * Math.PI) * r0 * radius, s * (model.track + off * half)];
        for (const point of [[along, radius, s * (model.track + off * half)], rim(i), rim(i + 1)]) vertex('plain', spot(point), way([0, 0, s]), [0, 0], color, gloss);
      }
    }
  }
  // Small cars in a row, all turned the same way, as someone sets them out who cares.
  const collection = (x0, x1, y, z, count) => {
    for (let i = 0; i < count; i++) addToy(['silvia', 'supra', 'corvette', 'yaris', 'sedan'][i % 5], x0 + (x1 - x0) * (i + .5) / count, y, z, 1 / K, coats[(i * 3 + Math.floor(r() * 2)) % coats.length], .5);
  };
  const books = (x0, y, z, count, tall, deep = 1.1) => {
    let x = x0;
    for (let i = 0; i < count; i++) {
      const w = .1 + r() * .14, high = tall * (.82 + r() * .18);
      box(x + w / 2, y + high / 2, z, w, high, deep, any(cloths), { back: false });
      x += w + .015;
    }
    return x;
  };
  // A tall plant in a pot of cast stone: broad leaves on a thin stem, each folded along its middle.
  const plant = (x, z, tall) => {
    solid(x, .8, z, 1.5, 1.6, 1.5);
    tube([x, 0, z], [x, 1.7, z], .72, '#77746e', { r1: .98, seg: 14 });
    tube([x, 1.6, z], [x, 1.62, z], .9, '#1c1712', { seg: 14 });
    tube([x, 1.6, z], [x + .15, tall * .55, z + .1], .09, '#4a3a2a', { cap: false });
    tube([x + .15, tall * .55, z + .1], [x - .1, tall * .92, z], .06, '#4a3a2a', { cap: false });
    for (let i = 0; i < 26; i++) {
      const share = i / 25, y = tall * (.34 + share * .62), a = i * 2.4, long = 1.5 - share * .55, wide = long * .32, rise = .25 + share * .7;
      const way = [Math.cos(a), Math.sin(a)], side = [-way[1], way[0]], root = [x + way[0] * .12, y, z + Math.abs(way[1]) * .1];
      const on = (along, across, up) => [root[0] + way[0] * along + side[0] * across, root[1] + up, Math.max(.12, root[2] + way[1] * along + side[1] * across)];
      const a0 = on(0, 0, 0), mid = on(long * .55, 0, long * .5 * rise), tip = on(long, 0, long * .34 * rise), green = [.12 + r() * .06, .2 + r() * .08, .1 + r() * .03];
      for (const s of [-1, 1]) {
        const edge = on(long * .6, wide * s, long * .5 * rise + .16), n = [way[0] * -.3 + side[0] * -s * .35, .85, way[1] * -.3 + side[1] * -s * .35];
        tri('plain', [a0, mid, edge], [n], [[0, 0], [0, 0], [0, 0]], green, .35);
        tri('plain', [mid, tip, edge], [n], [[0, 0], [0, 0], [0, 0]], green, .35);
      }
    }
  };

  // The lamps: position, aim, color, and how wide they open.
  const lamps = [];
  // One where something is being built, in the measure of its wall.
  const lampAt = (spot, dir, power, cone, color = style.tint, size = .5) => {
    const long = Math.hypot(...dir);
    lamps.push({ at: roomAt(...spot), aim: turn(dir).map(v => v / long), power: power * K * K, cone, color, size });
  };
  const lamp = (wall, x, y, z, dir, power, cone, color = style.tint, size = .5) => {
    const L = wall ? face(wall) : (at(cx, (Math.min(...zs) + Math.max(...zs)) / 2, 0, K), lx);
    lampAt([x * L, y, z], dir, power, cone, color, size);
  };
  // A cruiser board that leans on the wall under a small lamp, at true size: 27.5 inches by 6.8, wheels to the room.
  const cruiser = X => {
    const steel = { group: 'steel', gloss: .9 }, inch = M * .0254, long = 27.5 * inch, half = 3.4 * inch, [u0, v0, u1, v1] = art.board;
    // Along the board from its square tail to its pointed nose: how wide it is there, and how far it bends up.
    const outline = [[0, .55, .13], [.012, .7, .125], [.05, .79, .1], [.15, .85, .02], [.3, .94, 0], [.5, 1, 0], [.7, .95, 0], [.82, .81, .01], [.9, .61, .035], [.96, .36, .06], [.99, .15, .075], [1, 0, .08]];
    lean = { angle: -.17, y: 0, z: .72 };
    const face = .72, thick = .055;
    for (let i = 0; i + 1 < outline.length; i++) {
      const [[t0, w0, b0], [t1, w1, b1]] = [outline[i], outline[i + 1]], y0 = t0 * long + .02, y1 = t1 * long + .02;
      const slope = (b1 - b0) / (y1 - y0), n = [0, slope / Math.hypot(1, slope), 1 / Math.hypot(1, slope)], on = (side, w, y, b, back) => [X + side * w * half, y, face - b - (back ? thick : 0)];
      const uv = (side, w, t) => [u0 + (u1 - u0) * (.5 + side * w / 2), v0 + (v1 - v0) * t];
      for (const back of [false, true]) {
        const a = on(-1, w0, y0, b0, back), b = on(1, w0, y0, b0, back), d = on(1, w1, y1, b1, back), e = on(-1, w1, y1, b1, back), ends = [uv(-1, w0, t0), uv(1, w0, t0), uv(1, w1, t1), uv(-1, w1, t1)];
        tri(back ? 'plain' : 'art', [a, b, d], [back ? n.map(v => -v) : n], [ends[0], ends[1], ends[2]], back ? hex('#151617') : [1, 1, 1], back ? 0 : .5);
        tri(back ? 'plain' : 'art', [a, d, e], [back ? n.map(v => -v) : n], [ends[0], ends[2], ends[3]], back ? hex('#151617') : [1, 1, 1], back ? 0 : .5);
      }
      for (const side of [-1, 1]) {
        const a = on(side, w0, y0, b0), b = on(side, w1, y1, b1), d = on(side, w1, y1, b1, true), e = on(side, w0, y0, b0, true), out = [side * (y1 - y0), (w0 - w1) * half, 0], l = Math.hypot(...out);
        for (const corners of [[a, b, d], [a, d, e]]) tri('plain', corners, [out.map(v => v / l)], [[0, 0], [0, 0], [0, 0]], hex('#1b1917'), .4);
      }
    }
    for (const [along, way] of [[5.7, 1], [27.5 - 4.35, -1]]) {
      const y = along * inch + .02, z0 = face + 2.1 * inch;
      box(X, y + way * .05, face + .03, .23, .34, .06, '#141516', { gloss: .4 });
      tube([X, y + way * .1, face + .05], [X, y, z0], .075, '#141516', { gloss: .5, seg: 7 });
      tube([X, y + way * .06, face + .1], [X, y + way * .1, face + .17], .085, '#4f9a35', { gloss: .4, seg: 9 });
      tube([X - .3, y, z0], [X + .3, y, z0], .05, '#17181a', { gloss: .5, seg: 7 });
      for (const side of [-1, 1]) {
        const r0 = 1.18 * inch, near = .22, far = near + 1.85 * inch;
        tube([X + side * near, y, z0], [X + side * (far - .03), y, z0], r0, '#26282a', { gloss: .25, seg: 18 });
        tube([X + side * (far - .03), y, z0], [X + side * far, y, z0], r0, '#26282a', { r1: r0 * .82, gloss: .25, seg: 18, cap: false });
        tube([X + side * (far - .03), y, z0], [X + side * (far + .005), y, z0], r0 * .42, '#b4b5b0', { ...steel, seg: 10 });
      }
    }
    lean = null;
    solid(X, long / 2, .5, half * 1.8, long, .2);
    // It has a small lamp of its own.
    tube([X, 5.3, .05], [X, 5.3, 1.1], .035, '#8d6b43', { ...steel });
    tube([X, 5.42, 1.1], [X, 5.12, 1.1], .1, '#17181a', { r1: .24, gloss: .5, seg: 14, cap: false });
    tube([X, 5.16, 1.1], [X, 5.14, 1.1], .2, [1, .86, .62], { gloss: -1, seg: 14 });
    lines.push({ from: roomAt(X - .2, 4.9, 1.5), to: roomAt(X + .2, 4.9, 1.5), power: 14, color: [1, .76, .5] });
    shadow(X, .7, 1.2, .8, .9);
  };
  // Only the workshop needs these: things that throw a shadow in the sun and none under a lamp, timbers along a wall, and
  // a bulb on its cord, with or without a shade of enamel.
  const shades = [], kit = {
    face, box, soft, tube, torus, loft, tri, quad, solid, shadow, halo, decal, sticker, art, hex, r, h, K, style, lamps, lampAt, addToy, collection, books, cruiser,
    shade(...block) { solid(...block); shades.push(blocks.pop()); },
    leaning(way, build) { lean = way; build(); lean = null; },
    wallBeams(L, posts) {
      const oak = { group: 'oak', k: 5 };
      box(0, h - .98, .2, L, .4, .4, '#ffffff', { ...oak, along: true, split: 2.6 });
      for (const x of posts) {
        box(x, h / 2, .24, .6, h, .48, '#ffffff', { ...oak, split: 2.2 });
        solid(x, h / 2, .24, .6, h, .48);
        const way = -Math.sign(x);
        tube([x, h - 3.1, .24], [x + way * 2, h - 1.1, .24], .26, '#ffffff', { group: 'oak', seg: 4, cap: false });
      }
    },
    bulb(x, z, drop, shaded = false) {
      const y = h - drop;
      tube([x, h, z], [x, y + .3, z], .02, '#15110d', { cap: false, seg: 3 });
      tube([x, y + .16, z], [x, y + .42, z], .085, '#8d6b43', { group: 'steel', gloss: .8, seg: 8 });
      if (shaded) tube([x, y - .1, z], [x, y + .42, z], .85, '#26382f', { r1: .16, gloss: .7, seg: 18, cap: false });
      soft(x, y, z, .28, .36, .28, .14, '#ffd08a', { gloss: -1, n: 3 });
      halo(x, y, z, 2.1, [.55, .32, .12]);
      lampAt([x, y - .1, z], [0, -1, 0], shaded ? 20 : 11, shaded ? .35 : -1);
    },
  };

  // The owner's car along one wall, nose toward the door.
  begin('car');
  let L = face('car');
  const long = Math.min(4.35 * M, L * .72);
  // The side of its body toward the room.
  const flank = 5.9 + long * .19;
  addCar(style.car[0], 0, 0, 5.9, long, style.car[1], Math.PI);
  // Its body and its cabin stand in the light. Under it the floor is dark.
  solid(0, long * .115, 5.9, long * .94, long * .12, long * .38);
  solid(-long * -.04, long * .21, 5.9, long * .42, long * .09, long * .28);
  for (const a of [-.29, .29]) for (const side of [-1, 1]) shadow(a * long, 5.9 + side * long * .17, long * .13, long * .1, 1);
  for (const a of [-.29, .29]) solid(a * long, long * .04, 5.9, long * .1, long * .08, long * .36);
  // Behind it a screen of walnut slats, lit from its edges, so that the car stands out against wood.
  if (style.sun) furnishReplayWorkshopCar(kit);
  else {
    const wide = Math.min(L * .66, long * 1.12), tall = h - 1.9;
    box(0, .6 + tall / 2, .22, wide, tall, .3, '#ffffff', { group: 'slat', k: 4, split: 1.6, back: false });
    for (const side of [-1, 1]) {
      box(side * (wide / 2 + .06), .6 + tall / 2, .14, .06, tall, .06, [1, .82, .58], { gloss: -1 });
      lines.push({ from: roomAt(side * (wide / 2 + .5), .7, .5), to: roomAt(side * (wide / 2 + .5), .5 + tall, .5), power: 1.5, color: [1, .68, .38] });
    }
    // The sign of the shop is fixed to the slats, above the car and toward its bonnet, so that neither its roof nor the beams of the ceiling hide it.
    const sign = Math.min(6.6, wide * .5), signTall = sign * 217 / 940, signX = -Math.max(0, Math.min(2.5, (wide - sign) / 2 - .4));
    box(signX, 7.9, .44, sign + .16, signTall + .16, .14, '#17181a', { gloss: .3 });
    sticker('signBand', signX, 7.9, .52, sign, 0, 3);
    lines.push({ from: roomAt(-wide * .46, h - 1, 1.3), to: roomAt(wide * .46, h - 1, 1.3), power: 2, color: [1, .74, .46] });
    box(0, h - .95, 1.3, wide * .94, .08, .14, [1, .86, .66], { gloss: -1 });
  }

  // Sofa corner: where the driver sits.
  let seat, places, droneRange, photoWall, sofaX;
  L = face('sofa');
  // A rug, a mat and the small things on the floor hide nothing of the course, and stay. So do the logos on them.
  begin(null);
  {
    const stand = replaySofaPlace(L, flank - L / 2, style.sun ? { wide: 5, off: 3.2 } : { wide: 7.15, off: .05 }, style.sun ? 0 : 2.98),
      x = stand.x,
      leather = style.leather,
      deep = style.deep;
    sofaX = x;
    spread('rug', x - 6.5, x + 6.5, .02, 1.2, 5.2, 8);
    begin('sofa');
    if (style.sun) furnishReplayWorkshopSofa(kit, x, stand.table);
    else {
      solid(x, 1.6, 2.5, 8.8, 1.1, 3.8);
      solid(x, 2.4, .95, 8.8, 2.4, 1);
      for (const k of [-1, 1]) solid(x + k * 4.5, 1.95, 2.5, .6, 1.6, 3.8);
      const hide = { gloss: .55, n: 4, group: 'leather' };
      // A low, straight sofa on a thin frame of black steel.
      for (const a of [-4.2, 4.2]) for (const b of [.9, 4.1]) tube([x + a, 0, b], [x + a, 1.1, b], .07, '#17181a', { gloss: .4 });
      for (const b of [.9, 4.1]) box(x, 1.05, b, 8.5, .1, .1, '#17181a', { gloss: .4 });
      soft(x, 1.32, 2.5, 8.9, .5, 3.85, .12, deep, hide);
      soft(x, 2.2, .72, 9, 2.1, .55, .2, deep, hide);
      for (const k of [-1, 1]) soft(x + k * 4.52, 2, 2.5, .72, 1.8, 3.95, .2, leather, hide);
      for (const k of [-1, 0, 1]) {
        soft(x + k * 2.74, 1.95, 2.8, 2.7, .82, 3.3, .2, leather, hide);
        soft(x + k * 2.74, 3.05, 1.42, 2.66, 1.65, .85, .27, leather, hide);
      }
      soft(x - 3.3, 2.95, 2.2, 1.6, 1.5, .55, .25, style.accent, { n: 4 });
      soft(x - 2.3, 2.8, 2.45, 1.3, 1.2, .5, .22, '#b8ad9a', { n: 4 });
    }
    const [seatX, , seatZ] = turn([x + 1.6, 0, 3.4]);
    // Leaning forward, as drivers do, which also brings the far wall into view.
    seat = [seatX * K + place.x, 5.2, seatZ * K + place.z];
    // The transmitter lies where the driver left it.
    addReplaySofaSender(kit, [x - .08, 2.36, 3.3], replayPitColors[kind].rim);
    if (!style.sun) {
      if (stand.table) {
        // A small stone table with a glass and a book, and a lamp with a linen shade.
        const t = x + 6.3;
        solid(t, 2.05, 2.4, 1.7, .1, 1.7);
        shadow(t, 2.4, 1.6, 1.6, .9);
        tube([t, 0, 2.4], [t, .09, 2.4], .7, '#17181a', { gloss: .4, seg: 18 });
        tube([t, .05, 2.4], [t, 2.05, 2.4], .07, '#17181a', { gloss: .4, seg: 6 });
        tube([t, 2.03, 2.4], [t, 2.15, 2.4], 1.05, '#c9c4ba', { gloss: .5, seg: 22 });
        box(t - .3, 2.2, 2.3, .8, .1, 1.05, '#22303a');
        box(t - .28, 2.3, 2.32, .72, .09, .95, '#b9ae9b');
        tube([t + .45, 2.15, 2.7], [t + .45, 2.5, 2.7], .17, '#9a5a22', { gloss: .9, seg: 10 });
      }
      const l = x - 6.6;
      tube([l, 0, 1.2], [l, .1, 1.2], .75, '#17181a', { gloss: .4, seg: 20 });
      tube([l, .1, 1.2], [l, 6.3, 1.2], .05, '#17181a', { gloss: .5 });
      tube([l, 5.5, 1.2], [l, 6.95, 1.2], 1, [1, .8, .54], { r1: .9, gloss: -1, seg: 20, cap: false });
      halo(l, 6.1, 1.2, 4.2, [.5, .3, .13]);
    }
    // Over the sofa hang the photos of the drives that were kept, four across and two down, the newest at the top left.
    // Their pictures share one sheet, which is painted again as drives are kept.
    {
      const w = 2.3, t = w * 9 / 16, gap = .34, middle = x + 1, up = 6.7;
      for (let n = 0; n < 8; n++) {
        const px = middle + (n % 4 - 1.5) * (w + gap), py = up + (.5 - (n >> 2)) * (t + gap);
        box(px, py, .1, w + .16, t + .16, .16, '#17181a', { gloss: .3 });
        quad('photos', [px - w / 2, py - t / 2, .2], [px + w / 2, py - t / 2, .2], [px + w / 2, py + t / 2, .2], [px - w / 2, py + t / 2, .2],
          [0, 0, 1], [(n % 4) / 4, ((n >> 2) + 1) / 2, (n % 4 + 1) / 4, (n >> 2) / 2]);
      }
      // They are looked at from out on the floor, over the back of the sofa.
      const [fromX, , fromZ] = turn([x + 1.6, 0, 8.6]), [atX, , atZ] = turn([middle, 0, .2]);
      photoWall = { x: fromX * K + place.x, z: fromZ * K + place.z, at: [atX * K + place.x, up * K, atZ * K + place.z] };
    }
    // Each side of a box takes a number for the grain of its picture. Three boxes stood here once, and what is built after
    // this still looks as it did only if their numbers are taken.
    for (let i = 0; i < 18; i++) r();
    // Things a visitor the size of the cars can walk up to and use. They stand between the sofa and the mat.
    const floorAt = (a, b) => {
      const [px, , pz] = turn([a, 0, b]);
      return [px * K + place.x, pz * K + place.z];
    };
    const [aheadX, , aheadZ] = turn([0, 0, 1]),
      facing = Math.atan2(aheadZ, aheadX);
    begin(null);
    // The pit mat lies at the side of the course, where a car is set down. It is flat, so the first look at the car is clear.
    // The filmed floor reaches out from the course, so the mat keeps a little short of it.
    const benchX = x - .75, mw = .8, md = .53, matY = .034, spare = .12;
    const benchDepth = replayPitDepth(covered, depth => [-1, -2 / 3, -1 / 3, 0, 1 / 3, 2 / 3, 1].flatMap(a =>
      [-1, -.5, 0, .5, 1].map(b => floorAt(benchX + a * (mw + spare), depth + b * (md + spare)))));
    // The drone waits beside where the mat is first laid, and stays there: it is small enough to stand on the filmed floor,
    // and further back it would be in the way of the sofa.
    const droneAt = [x + .95, 6.2], monitorScale = K * .5;
    const [standX, standZ] = floorAt(x + 1.6, 7.35),
      [rugX, rugZ] = floorAt(x + 1.6, 4.9),
      // The second car waits on the floor beside the pit mat, on the side away from the drone.
      [parkX, parkZ] = floorAt(benchX - mw - .62, benchDepth),
      [droneX, droneZ] = floorAt(...droneAt),
      [screenX, screenZ] = floorAt(x + 4.1, 5.45),
      [viewerX, viewerZ] = floorAt(x + 3.12, 5.73);
    const [bx,bz] = floorAt(benchX, benchDepth);
    // Flush with the floor, just above the rug. The same corners define the touch area.
    const corners=[[benchX-mw,benchDepth+md],[benchX+mw,benchDepth+md],
      [benchX+mw,benchDepth-md],[benchX-mw,benchDepth-md]];
    const uv=art.setupMat;
    quad('art',...corners.map(([a,b])=>[a,matY,b]),[0,1,0],[uv[0],uv[3],uv[2],uv[1]]);
    // What a driver needs lies about it.
    furnishReplayPit(kit, [benchX, benchDepth], kind);
    const world=corners.map(([a,b])=>floorAt(a,b));
    places = {
      bench: { x:bx, z:bz, at:[bx,.42*K,bz], surface:matY*K,
        radiusX:Math.abs(world[0][0]-bx), radiusZ:Math.abs(world[0][1]-bz) },
      stand: [standX, standZ],
      park: { x: parkX, z: parkZ, heading: facing },
      monitor: { x: viewerX, z: viewerZ, at: [screenX, 2.1 * monitorScale, screenZ] },
      drone: { x: droneX, z: droneZ, at: [droneX, .7 * K, droneZ] },
      sofa: { x: rugX, z: rugZ, at: [rugX, 1.6 * K, rugZ] },
    };
    // A small quadcopter, parked beside the pit. Its part of the room is left out while it flies.
    {
      const [d,e] = droneAt;
      shadow(d, e, 1.1, 1.1, .6);
      droneRange = [groups.plain.length];
      soft(d, .3, e, .46, .16, .34, .07, '#d9d4c4', { gloss: .35 });
      box(d, .3, e + .19, .1, .06, .04, [1, .25, .2], { gloss: -1 });
      for (const a of [-1, 1])
        for (const b of [-1, 1]) {
          const rx = d + a * .4,
            rz = e + b * .4;
          tube([d + a * .12, .3, e + b * .1], [rx, .3, rz], .03, '#202325', { gloss: .3 });
          tube([rx, .02, rz], [rx, .36, rz], .035, '#202325', { gloss: .3 });
          tube([rx, .37, rz], [rx, .38, rz], .27, '#34383b', { gloss: .5, seg: 18 });
        }
      droneRange.push(groups.plain.length);
    }
    // A monitor on a low stand, turned toward the aisle beside the sofa.
    {
      const sofa = place,
        tilted = Math.atan2(sofa.s, sofa.c) - 2.18;
      begin('monitor', 'sofa');
      at(screenX, screenZ, tilted, monitorScale);
      // The way its screen faces, for the eye that comes up to it.
      places.monitor.facing = [Math.sin(tilted), -Math.cos(tilted)];
      shadow(0, 0, 3.4, 1.2, .7);
      box(0, .06, 0, 1.7, .12, .8, '#17191b', { gloss: .3 });
      box(0, .55, .08, .2, .9, .12, '#17191b', { gloss: .3 });
      box(0, 2, 0, 3.5, 2.05, .12, '#101214', { gloss: .5 });
      // Its glass shows the broadcast: a picture of its own, which is painted again as the drive goes on.
      quad('screen', [1.65, 2.925, -.085], [-1.65, 2.925, -.085], [-1.65, 1.075, -.085], [1.65, 1.075, -.085], [0, 0, -1],
        [0, 0, 1, 1], [1, 1, 1], -1);
      // A laptop on the floor beside it, open toward the same aisle: the drive's numbers are read from it.
      const lx = -2.9, lz = -.5, world = (a, b) => {
        const [px, , pz] = turn([a, 0, b]);
        return [px * monitorScale + screenX, pz * monitorScale + screenZ];
      };
      // Where the glass of each is, from the upper left as it is read, to tell whether an eye sees anything of it.
      const glass = (a, high, low, half, b) => [[a + half, high], [a - half, high], [a - half, low], [a + half, low]].map(([c, y]) => {
        const [px, pz] = world(c, b);
        return [px, y * monitorScale, pz];
      });
      places.monitor.glass = glass(0, 2.925, 1.075, 1.65, -.085);
      shadow(lx, lz, 1.9, 1.5, .6);
      box(lx, .035, lz, 1.4, .07, .95, '#2a2e33', { gloss: .45 });
      box(lx, .075, lz - .08, 1.2, .012, .5, '#16181b', { gloss: .2 });
      box(lx, .52, lz + .5, 1.4, .92, .06, '#2a2e33', { gloss: .45 });
      // Its screen shows the line of the drive as the car goes along it: a picture of its own, painted again and again.
      quad('laptop', [lx + .63, .92, lz + .466], [lx - .63, .92, lz + .466], [lx - .63, .14, lz + .466], [lx + .63, .14, lz + .466],
        [0, 0, -1], [0, 0, 1, 1], [1, 1, 1], -1);
      const [laptopX, laptopZ] = world(lx, lz), [fromX, fromZ] = world(lx, lz - 2.2);
      places.laptop = { x: fromX, z: fromZ, at: [laptopX, 1.25 * monitorScale, laptopZ], glass: glass(lx, .92, .14, .63, lz + .466) };
      places.photos = photoWall;
      begin('sofa');
      place = sofa;
    }
    const s = stand.middle;
    // Between the photos and what stands along the wall hangs a cloth with the logos, where there is room.
    {
      const from = x + 6.4, to = !stand.beside ? L / 2 - .4 : s - (style.sun ? 2.8 : stand.whole ? 5.2 : 3.7), w = Math.min(2.1, to - from - .4);
      if (w > 1.2) flag((from + to) / 2, 8.6, w);
    }
    if (style.sun) furnishReplayWorkshopStove(kit, s, L, x, stand);
    else if (stand.beside) {
      // A cabinet of thin black steel and walnut: the small cars on show below, music and books above.
      const level = i => .5 + i * 1.95, top = i => level(i) + .05;
      for (let i = 0; i < 5; i++) {
        solid(s, level(i), 1, 7, .1, 1.7);
        box(s, level(i), 1, 7, .1, 1.7, '#ffffff', { ...wood, split: 1.8 });
      }
      for (const k of [-3.52, 3.52]) for (const z of [.2, 1.8]) box(s + k, 4.35, z, .08, 8.7, .08, '#17181a', { gloss: .4, split: 2.2 });
      for (const i of [1, 2]) {
        box(s, level(i) - .08, 1.72, 6.9, .05, .06, [1, .86, .64], { gloss: -1 });
        for (const k of [-1.7, 1.7]) lines.push({ from: roomAt(s + k - 1.6, level(i) - .18, 1.75), to: roomAt(s + k + 1.6, level(i) - .18, 1.75), power: 1.5, color: [1, .76, .5] });
      }
      collection(s - 3.4, s + 3.4, top(0), 1.1, 5);
      collection(s - 3.4, s + 3.4, top(1), 1.1, 5);
      // A record player and its amplifier.
      box(s - 1.9, top(2) + .16, 1, 2, .3, 1.5, '#ffffff', dark);
      tube([s - 2.05, top(2) + .31, 1], [s - 2.05, top(2) + .37, 1], .68, '#101113', { gloss: .7, seg: 22 });
      tube([s - 2.05, top(2) + .37, 1], [s - 2.05, top(2) + .38, 1], .22, '#8f5a34', { seg: 12 });
      tube([s - 1.15, top(2) + .45, .5], [s - 1.6, top(2) + .42, 1.35], .03, '#b8b8b2', { group: 'steel', gloss: .9 });
      box(s + .6, top(2) + .3, 1, 1.9, .55, 1.4, '#a5a6a4', { group: 'steel', gloss: .5 });
      for (const k of [-.55, 0, .55]) tube([s + .6 + k, top(2) + .3, 1.7], [s + .6 + k, top(2) + .3, 1.8], .13, '#17181a', { gloss: .5, seg: 10 });
      books(s + 1.9, top(2), 1, 9, 1.35, 1.3);
      books(s - 3.3, top(3), 1, 15, 1.3);
      for (const [k, w] of [[0, 1.5], [1, 1.35], [2, 1.2]]) box(s + 1.9, top(3) + .1 + k * .19, 1, w, .17, 1.05, cloths[k * 2]);
      tube([s + .4, top(3), 1], [s + .4, top(3) + .75, 1], .24, '#c9c1b2', { r1: .1, gloss: .3, seg: 14 });
      // Tall speakers to either side.
      if (stand.whole) for (const k of [-4.48, 4.48]) {
        solid(s + k, 2.2, 1, 1.1, 4.2, 1.3);
        box(s + k, 2.25, 1, 1.15, 4.3, 1.35, '#ffffff', { ...dark, split: 2.2 });
        box(s + k, 2.25, 1.69, 1.05, 4.2, .04, '#141517', { split: 2.1, back: false });
        for (const [y, r0] of [[3.6, .19], [2.75, .4], [1.7, .4]]) {
          tube([s + k, y, 1.7], [s + k, y, 1.74], r0, '#3b3e41', { gloss: .5, seg: 16 });
          tube([s + k, y, 1.74], [s + k, y, 1.76], r0 * .82, '#1d1e20', { gloss: .2, seg: 16 });
        }
      }
    }
  }

  // A long bench: dark cupboards that hang clear of the floor, a walnut top, and the tools in order over it.
  begin('front');
  L = face('front');
  if (style.sun) furnishReplayWorkshopBench(kit);
  else {
    const wide = Math.min(L * .64, 20), count = Math.round(wide / 2.9), left = -wide / 2, topY = 3.86;
    solid(0, 2.3, 1.3, wide, 2.7, 2.5);
    solid(0, 7.05, .7, wide, .14, 1.3);
    box(0, 2.3, 1.25, wide, 2.7, 2.4, style.box, { split: 2 });
    for (let i = 0; i < count; i++) {
      const w = wide / count, X = left + w * (i + .5);
      box(X, 2.24, 2.49, w - .07, 2.5, .08, style.drawer, { gloss: .3, split: 1.3, back: false });
      box(X, 3.55, 2.47, w - .07, .05, .1, '#8d6b43', { group: 'steel', gloss: .8, back: false });
    }
    // Every door has collected a sticker or two.
    for (let i = 0; i < count; i++) {
      const X = left + wide / count * (i + .5), [name, w] = [['stickMrd', 1.7], ['stickZero', 1.5], ['stickBar', 1.7], ['stickBall', 1], ['stickHrd', 1.5], ['stickMrdOrange', 1.7], ['stickLabo', 1.1]][i % 7];
      sticker(name, X, 2.5, 2.545, w);
      if (i % 2) sticker('doorSmile', X, 1.45, 2.545, 1.8);
    }
    box(0, 3.76, 1.35, wide + .1, .2, 2.7, '#ffffff', { ...wood, split: 1.6 });
    box(0, .92, 2.2, wide * .97, .04, .07, style.strip?.map(v => v * .55 + .45) ?? [1, .84, .6], { gloss: -1 });
    lines.push({ from: roomAt(left * .96, .84, 2.2), to: roomAt(-left * .96, .84, 2.2), power: 1.2, color: style.strip ?? [1, .7, .42] });
    // The wall over the bench is a sheet of dark steel, lit from under a shelf.
    box(0, 5.4, .1, wide, 3.1, .08, '#4a4e53', { group: 'steel', gloss: .25, split: 1.5, back: false });
    box(0, 7.05, .7, wide, .14, 1.3, '#ffffff', { ...wood, split: 1.8 });
    box(0, 6.95, 1.2, wide * .97, .05, .07, [1, .87, .66], { gloss: -1 });
    for (const k of [-.25, .25]) lines.push({ from: roomAt(wide * (k - .23), 6.85, 1.2), to: roomAt(wide * (k + .23), 6.85, 1.2), power: 2, color: [1, .76, .5] });
    // Spanners by size, then the drivers, then two hammers, on one rail.
    const from = left + wide * .08;
    box(from + 4.2, 6.45, .2, 9, .1, .08, '#17181a', { gloss: .4 });
    for (let i = 0; i < 10; i++) {
      const X = from + i * .46, long = 2 - i * .11, w = .13 - i * .005;
      box(X, 6.4 - long / 2, .24, w, long, .05, '#b4b5b0', { group: 'steel', gloss: .8, back: false });
      torus([X, 6.4, .25], w * 1.15, w * .45, '#b4b5b0', { group: 'steel', gloss: .8 });
      for (const side of [-1, 1]) box(X + side * w * .75, 6.34 - long, .24, w * .6, w * 2, .06, '#b4b5b0', { group: 'steel', gloss: .8, back: false });
    }
    for (let i = 0; i < 6; i++) {
      const X = from + 5 + i * .42;
      tube([X, 6.5, .26], [X, 5.72, .26], .1, '#7a4a2c', { gloss: .5, r1: .075 });
      tube([X, 5.72, .26], [X, 5 - (i % 3) * .2, .26], .03, '#b4b5b0', { group: 'steel', gloss: .9 });
    }
    for (const k of [0, .85]) {
      const X = from + 7.7 + k;
      tube([X, 4.5, .27], [X, 6.4, .27], .075, '#8a5c38', { gloss: .3 });
      tube([X - .3, 6.42, .27], [X + .32, 6.42, .27], .13, '#6a6d70', { group: 'steel', gloss: .7 });
    }
    // One small car is being worked on under a lamp.
    const workX = from + 3.4;
    box(workX, topY + .03, 1.5, 2.6, .05, 1.5, '#22262a', { gloss: .1 });
    box(workX, topY + .13, 1.5, .5, .16, .3, '#6a6d70', { group: 'steel', gloss: .6 });
    addToy('silvia', workX, topY + .2, 1.5, 1 / K, '#d9d0bb', .5);
    tube([workX + 1.9, topY, 1], [workX + 1.9, topY + .08, 1], .36, '#17181a', { gloss: .4, seg: 14 });
    tube([workX + 1.9, topY, 1], [workX + 2.2, topY + 1.3, 1], .035, '#8d6b43', { group: 'steel', gloss: .8 });
    tube([workX + 2.2, topY + 1.3, 1], [workX + .9, topY + 1.75, 1.35], .035, '#8d6b43', { group: 'steel', gloss: .8 });
    tube([workX + .95, topY + 1.85, 1.35], [workX + .7, topY + 1.5, 1.42], .1, '#17181a', { r1: .32, gloss: .4, seg: 12, cap: false });
    tube([workX + .72, topY + 1.53, 1.42], [workX + .71, topY + 1.51, 1.42], .28, [1, .88, .66], { gloss: -1, seg: 12 });
    halo(workX + .7, topY + 1.45, 1.42, .9, [.5, .36, .2]);
    // Coffee, at the other end.
    const coffee = -left - 2.4;
    box(coffee, topY + .85, 1.2, 1.9, .5, 1.5, '#b4b5b0', { group: 'steel', gloss: .8 });
    box(coffee, topY + .45, .8, 1.8, .5, .7, '#8f9190', { group: 'steel', gloss: .7 });
    box(coffee, topY + .1, 1.2, 1.9, .18, 1.5, '#b4b5b0', { group: 'steel', gloss: .8 });
    for (const k of [-.45, .45]) {
      tube([coffee + k, topY + .4, 1.6], [coffee + k, topY + .62, 1.6], .17, '#8f9190', { group: 'steel', gloss: .9, seg: 12 });
      tube([coffee + k, topY + .46, 1.7], [coffee + k, topY + .42, 2.3], .05, '#4a2f1e', { gloss: .4 });
    }
    for (let i = 0; i < 4; i++) tube([coffee - .6 + i * .4, topY + 1.1, 1.1], [coffee - .6 + i * .4, topY + 1.35, 1.1], .13, '#d6d0c4', { r1: .16, gloss: .5, seg: 10 });
    tube([coffee - 1.7, topY, 1.2], [coffee - 1.7, topY + 1, 1.2], .3, '#1d1f22', { gloss: .4, seg: 14 });
    tube([coffee - 1.7, topY + 1, 1.2], [coffee - 1.7, topY + 1.45, 1.2], .16, '#4a3626', { r1: .32, gloss: .8, seg: 14 });
    // Helmets on the shelf, and a few books.
    for (const [k, color] of [[-.36, '#d3cbb8'], [-.24, '#17191b'], [-.12, '#1f3a2e']]) {
      const X = wide * k, y = 7.12 + .62;
      loft(.75, [[-.62, 0, .02, .02], [-.55, 0, .3, .28], [-.3, .03, .55, .5], [0, .05, .63, .56], [.3, .02, .56, .5], [.55, -.06, .34, .3], [.62, -.08, .02, .02]].map(([a, b, c, d]) => [X + a, y + b, c, d]), color, { gloss: .75, seg: 14 });
      loft(1.08, [[-.44, 0, .02, .02], [-.36, 0, .15, .2], [0, .02, .19, .27], [.36, 0, .15, .2], [.44, 0, .02, .02]].map(([a, b, c, d]) => [X + a, y + b, c, d]), '#0c0e10', { gloss: 1, seg: 8 });
    }
    books(wide * .08, 7.12, .7, 12, 1.15, 1);
    // One forged wheel hangs on the wall as others hang a picture.
    if (L / 2 > wide / 2 + 3.6) {
      const X = wide / 2 + (L / 2 - wide / 2) / 2, model = replayCarTypes.supra, size = 1.5 / (model.wheelRadius * .68), wheel = readReplayMesh(model.wheel, model.positionScale);
      for (const corner of wheel) if (corner[6] === 7) vertex('steel', [X + corner[0] * size, 5.9 + corner[1] * size, .75 + corner[2] * size * .5], corner.slice(3, 6), [corner[0] * 4, corner[1] * 4], hex('#8d6b43'), .9);
      tube([X, 5.9, .1], [X, 5.9, .8], 1.5, '#7a5c3a', { group: 'steel', gloss: .8, seg: 28, cap: false });
      torus([X, 5.9, .8], 1.5, .06, '#a88455', { group: 'steel', gloss: .9, seg: 28 });
    }
  }

  // The motorcycle by the door: a bare twin, low at the front, with a hump behind its single seat.
  begin('bike');
  L = face('bike');
  if (style.sun) furnishReplayWorkshopDoor(kit);
  else {
    const x = -L * .01, R = 1.42, z = 3.4, steel = { group: 'steel', gloss: .9 }, frame = { gloss: .5, seg: 7 };
    solid(x - .1, 1.7, z, 2.4, 1.8, 1);
    solid(x - .7, 3.4, z, 4.4, .5, .8);
    for (const k of [-3, 3]) {
      shadow(x + k, z, 1.5, 1.1, 1);
      solid(x + k, 1.42, z, 2.5, 1.4, .5);
      solid(x + k, 1.42, z, 1.4, 2.5, .5);
      tire(([a, b, c]) => [x + k + a * R, R + b * R, z + c * .3], v => v, .21, 30);
      torus([x + k, R, z], .95, .07, '#a9aaa6', { ...steel, seg: 26 });
      tube([x + k, R, z - .24], [x + k, R, z + .24], .2, '#8d8e8a', { ...steel, seg: 12 });
      torus([x + k, R, z + .22], .47, .06, '#6d6f6e', { ...steel, seg: 22 });
      for (let i = 0; i < 16; i++) {
        const a = i * Math.PI / 8;
        tube([x + k + Math.cos(a + .5) * .18, R + Math.sin(a + .5) * .18, z + (i % 2 ? .13 : -.13)], [x + k + Math.cos(a) * .93, R + Math.sin(a) * .93, z], .014, '#b8b8b2', { ...steel, seg: 3 });
      }
    }
    const pipe = (points, r0, color, look) => { for (let i = 0; i + 1 < points.length; i++) tube(points[i].map((v, k) => v + (k === 0 ? x : k === 2 ? z : 0)), points[i + 1].map((v, k) => v + (k === 0 ? x : k === 2 ? z : 0)), r0, color, { ...look, cap: false }); };
    for (const s of [-1, 1]) {
      pipe([[3, R, s * .36], [2.42, 2.9, s * .36]], .12, '#8d8e8a', { ...steel, seg: 8 });
      pipe([[2.42, 2.9, s * .36], [2.02, 4, s * .36]], .085, '#c4c4be', { ...steel, seg: 8 });
      pipe([[-3, R, s * .4], [-.9, 1.55, s * .36]], .09, '#1c1d1f', frame);
      pipe([[-2.75, R + .1, s * .44], [-2.05, 3.05, s * .42]], .1, '#8d8e8a', { ...steel, seg: 7 });
      pipe([[2.05, 3.6, s * .1], [1.25, .95, s * .32], [-.9, .9, s * .32], [-1.2, 1.6, s * .34], [-2.1, 3.12, s * .34]], .075, '#1c1d1f', frame);
      pipe([[2, 3.4, s * .1], [-.6, 3.05, s * .3], [-2.9, 3.3, s * .3]], .075, '#1c1d1f', frame);
      // Low bars, clamped to the forks.
      pipe([[2.1, 3.88, s * .36], [1.85, 3.86, s * 1.05]], .055, '#17181a', frame);
      pipe([[1.95, 3.87, s * .75], [1.82, 3.86, s * 1.2]], .09, '#17181a', frame);
      // Each side has a pipe that sweeps under the engine and opens toward the back.
      pipe([[.75, 2.25, s * .35], [1.35, 1.95, s * .5], [1.3, 1.1, s * .6], [.7, .78, s * .66], [-1.1, .85, s * .7]], .11, '#b8b2a4', { ...steel, seg: 9 });
      tube([x - 1.1, .85, z + s * .7], [x - 3.3, 1.12, z + s * .74], .13, '#a9a498', { ...steel, r1: .24, seg: 12 });
      // The covers of the engine.
      for (const [X, r0, out] of [[-.42, .5, .56], [.5, .4, .52]]) {
        tube([x + X, 1.42, z], [x + X, 1.42, z + s * out], r0, '#5b5d5e', { ...steel, gloss: .6, seg: 18, cap: false });
        tube([x + X, 1.42, z + s * out], [x + X, 1.42, z + s * (out + .1)], r0, '#77797a', { ...steel, gloss: .7, r1: r0 * .72, seg: 18, cap: false });
        tube([x + X, 1.42, z + s * (out + .09)], [x + X, 1.42, z + s * (out + .1)], r0 * .72, '#3a3c3e', { gloss: .5, seg: 18 });
      }
    }
    soft(x, 1.45, z, 2.1, 1, 1, .3, '#5a5c5e', { gloss: .4 });
    for (let i = 0; i < 7; i++) box(x + .32 + i * .02, 2.02 + i * .14, z, 1 - Math.abs(i - 3) * .03, .06, 1.02, '#7c7e7d', { group: 'steel', gloss: .5 });
    box(x + .4, 2.45, z, .7, 1, .74, '#4a4c4e');
    box(x - .75, 2.45, z, .7, .6, .6, '#1c1d1f', { gloss: .3 });
    const body = (rings, color, look) => loft(z, rings.map(([a, ...rest]) => [x + a, ...rest]), color, { seg: 14, ...look });
    body([[-.62, 3.36, .03, .05], [-.55, 3.36, .24, .26], [-.1, 3.5, .38, .4], [.6, 3.62, .47, .54], [1.25, 3.7, .45, .52], [1.7, 3.68, .28, .34], [1.82, 3.66, .03, .05]], style.tank, { gloss: 1 });
    body([[-3.15, 3.9, .02, .03], [-3.08, 3.86, .2, .22], [-2.8, 3.78, .33, .34], [-2.4, 3.62, .32, .4], [-2.15, 3.45, .17, .41], [-1.3, 3.34, .15, .4], [-.68, 3.38, .14, .3], [-.6, 3.38, .02, .04]], style.leather, { gloss: .5, group: 'leather' });
    tube([x + 2.2, 3.55, z], [x + 2.62, 3.5, z], .3, '#17181a', { r1: .44, gloss: .7, seg: 18, cap: false });
    tube([x + 2.62, 3.5, z], [x + 2.68, 3.49, z], .43, [.8, .8, .74], { gloss: 1, seg: 18 });
    for (const s of [-.2, .2]) tube([x + 2.05, 4, z + s], [x + 1.98, 4.18, z + s], .15, '#17181a', { gloss: .7, seg: 12 });
    decal('neon', x, 7.2, .14, 7.4, 1.6, -1);
    // To either side of the name hang round and square plates.
    if (L / 2 > x + 7.7) sticker('stickBall', x + 6.3, 8.2, .14, 2.1);
    if (L / 2 > 13.4 - x) sticker('stickZero', x - 11.8, 7.6, .14, 2.8);
    lines.push({ from: roomAt(x - 2.6, 7.2, .8), to: roomAt(x + 2.6, 7.2, .8), power: 1.1, color: style.glow });
    // A large sheet of ink leans against the wall.
    const inkX = x - 7.3, inkW = 4.4, inkH = inkW * 1160 / 820;
    lean = { angle: -.07, y: 0, z: .9 };
    box(inkX, inkH / 2 + .12, .9, inkW + .2, inkH + .2, .14, '#17181a', { gloss: .3 });
    decal('ink', inkX, inkH / 2 + .12, .98, inkW, inkH, 0, 4);
    lean = null;
    solid(inkX, inkH / 2 + .15, .6, inkW, inkH, .3);
    shadow(inkX, .95, inkW + .6, .8, .8);
    cruiser(x + 7.9);
    // The corner behind the nose of the car is free.
    if (L / 2 > x + 11) plant(L / 2 - 1.5, 1.5, 7.4);
    // A lounge chair with its stool in the corner away from the car, turned a little to the room: hide in shells of bent walnut.
    // A short wall has no room for it.
    const chairX = x - 12.2;
    if (L / 2 + chairX > 2.2) {
      const wall = place, [chairAt, , chairOn] = roomAt(chairX, 0, 3);
      solid(chairX, 1.7, 2.9, 2, .8, 2);
      solid(chairX, 3.2, 1.9, 1.9, 2.4, .7);
      at(chairAt, chairOn, Math.atan2(wall.s, wall.c) - .5, K);
      const hide = { gloss: .5, n: 4, group: 'leather' }, shell = { gloss: .5, n: 4, group: 'oak' };
      shadow(0, 0, 3, 3, .8);
      shadow(0, 3.3, 2.3, 2, .7);
      lean = { angle: .22, y: 1.5, z: 0 };
      soft(0, 1.4, .1, 2.5, .22, 2.4, .1, '#ffffff', shell);
      soft(0, 1.72, .15, 2.3, .5, 2.3, .2, style.leather, hide);
      for (const s of [-1, 1]) soft(s * 1.3, 2.45, .1, .34, .24, 1.7, .1, style.leather, hide);
      lean = { angle: .5, y: 1.7, z: -.9 };
      soft(0, 2.95, -1.28, 2.45, 1.9, .2, .1, '#ffffff', shell);
      soft(0, 2.95, -1, 2.25, 1.8, .48, .2, style.leather, hide);
      soft(0, 4.6, -1.28, 2.2, 1.15, .2, .1, '#ffffff', shell);
      soft(0, 4.6, -1, 2.05, 1.05, .46, .2, style.leather, hide);
      lean = null;
      soft(0, 1.15, 3.3, 2.3, .2, 1.8, .1, '#ffffff', shell);
      soft(0, 1.45, 3.3, 2.15, .46, 1.7, .2, style.leather, hide);
      for (const [z0, up] of [[0, 1.35], [3.3, 1.1]]) {
        tube([0, .25, z0], [0, up, z0], .09, '#17181a', { gloss: .5 });
        for (let i = 0; i < 5; i++) tube([0, .32, z0], [Math.sin(i * 1.257) * 1.15, .06, z0 + Math.cos(i * 1.257) * 1.15], .07, '#a9aaa6', { ...steel, r1: .045 });
      }
      place = wall;
    }
  }

  const boards = (base, seed, n) =>
    garagePicture(1024, 1024, (c, w, h) => {
      const q = garageRandom(seed),
        t = w / n;
      for (let i = 0; i < n; i++) {
        const s = (q() - .5) * 34;
        c.fillStyle = `rgb(${base[0] + s},${base[1] + s * .8},${base[2] + s * .6})`;
        c.fillRect(i * t, 0, t, h);
        for (let k = 0; k < 26; k++) {
          const x = i * t + q() * t,
            b = (q() - .5) * 12;
          c.strokeStyle = `rgba(60,28,8,${.05 + q() * .16})`;
          c.lineWidth = .8 + q() * 1.6;
          c.beginPath();
          c.moveTo(x, 0);
          c.bezierCurveTo(x + b, h * .33, x - b, h * .66, x, h);
          c.stroke();
        }
        for (let k = 0; k < 3; k++)
          if (q() < .7) {
            const x = i * t + t * (.2 + q() * .6),
              y = q() * h;
            c.fillStyle = 'rgba(70,32,10,.6)';
            c.beginPath();
            c.ellipse(x, y, 5, 9, 0, 0, 7);
            c.fill();
            c.strokeStyle = 'rgba(70,32,10,.3)';
            c.lineWidth = 2;
            c.beginPath();
            c.ellipse(x, y, 11, 20, 0, 0, 7);
            c.stroke();
          }
        c.fillStyle = 'rgba(25,10,2,.7)';
        c.fillRect(i * t, 0, 3, h);
      }
    });
  const square = (size, paint) => garagePicture(size, size, c => paint(c, size));
  const pictures = {
    plain: square(256, paintReplayWear),
    leather: square(512, paintReplayLeather),
    steel: square(256, paintReplaySteel),
    rubber: square(256, paintReplayTire),
    car: paintReplayCarDetails(replayCarTypes[style.car[0]]) ?? square(4, c => c.fillRect(0, 0, 4, 4)),
    ...(style.sun ? {
      pine: square(1024, (c, size) => paintReplayPlanks(c, size, { seed: 3, count: 5, base: [150, 118, 86] })),
      oak: square(512, (c, size) => paintReplayPlanks(c, size, { seed: 5, count: 2, base: [84, 62, 46] })),
      wall: square(1024, (c, size) => paintReplayPlanks(c, size, { seed: 7, count: 9, base: [124, 98, 76], joints: true })),
      roof: square(512, (c, size) => paintReplayPlanks(c, size, { seed: 9, count: 8, base: [92, 72, 56] })),
      floor: square(1024, (c, size) => paintReplayPlanks(c, size, { seed: 12, count: 10, base: [140, 118, 98], vary: 26, joints: true, worn: .16 })),
      outside: garagePicture(1024, 256, (c, w, h) => paintReplayEvening(c, w, h, [.41, .52])),
    } : {
      pine: boards(style.pine, 3, 8),
      oak: boards(style.oak, 5, 3),
      wall: square(1024, paintReplayFormwork),
      roof: square(512, (c, size) => paintReplayConcrete(c, size, 43)),
      floor: square(1024, paintReplaySlab),
    }),
    slat: square(512, paintReplaySlats),
    art: sheet,
    ...Object.fromEntries(['shadow', 'rugShadow'].map(name => [name, garagePicture(128, 128, c => {
      const d = c.createImageData(128, 128);
      for (let y = 0; y < 128; y++)
        for (let x = 0; x < 128; x++) {
          const a = Math.min(1, Math.min(x, 127 - x) / 34),
            b = Math.min(1, Math.min(y, 127 - y) / 34),
            s = a * a * (3 - 2 * a) * b * b * (3 - 2 * b);
          d.data[(y * 128 + x) * 4 + 3] = 255 * s;
        }
      c.putImageData(d, 0, 0);
    })])),
  };

  {
    const L = face('sofa');
    lamp('sofa', (sofaX - 6.6) / L, 6.1, 1.3, [0, -1, 0], style.lines ? 26 : 17, -1, [1.25, .82, .46], 1);
  }
  if (style.lines) {
    lamp(null, 0, h - 1, 0, [0, -1, 0], 34, .62);
    // A work lamp over the bench, and one on the motorcycle.
    lamp('car', 0, h - 1.2, 7.5, [0, -.94, -.3], 40, .8, [1, .97, .92]);
    lamp('bike', -.01, h - 1.5, 6.5, [0, -.7, -.55], 34, .86, [1, 1, 1]);
  } else {
    // Bulbs over the middle of the room, and what the sky sends in through the openings and the floor throws back.
    at(cx, cz, 0, K);
    begin('ceiling');
    for (const k of [-.17, .17]) kit.bulb(lx * k, 0, 2.6);
    face('bike');
    lampAt([0, 3, .8], [0, -.1, 1], 36, .1, [1, .9, .8], 3);
    for (const { gate: [from, low, to, high] } of replayWorkshopOpenings(lx).slice(1)) lampAt([(from + to) / 2, (low + high) / 2, .6], [0, -.2, 1], 16, .1, [1, .9, .8], 1.5);
    lampAt([3, .5, 8], [0, 1, 0], 26, -1, [1, .72, .46], 2);
  }
  // The stand for the cars that somebody made of their own: a low stage under small lamps, with a round plate for each car.
  // It stands at the feet of the owner's full-size car, at the end by the pit, where the sofa looks over the course to it.
  // They come and go while the room stands, so only their places are settled here. It is built after the other furniture,
  // whose wear is drawn by lot in the order it is made. It is low, and a lens comes in over it.
  begin(null);
  const display = { gap: .85, top: .16, deep: flank + 1.5, angle: Math.PI / 2 - .62 };
  {
    const middle = face('car') / 2 - 9.9, wide = replayDisplayPlaces * display.gap + .15, deep = 1.3, { top, deep: z } = display, back = z - deep / 2, front = z + deep / 2;
    const timber = Boolean(style.sun), metal = timber ? [.72, .55, .3] : [.5, .52, .55], glow = timber ? [1, .74, .42] : style.strip.map(value => .35 + value * .65);
    shadow(middle, z, wide + .5, deep + .5, .9);
    solid(middle, top / 2, z, wide, top, deep);
    // The stage stands back on a dark foot, with a line of light along its edge.
    box(middle, .03, z, wide - .16, .06, deep - .16, '#0c0d0e');
    if (timber) box(middle, (top + .06) / 2, z, wide, top - .06, deep, '#ffffff', { group: 'oak', gloss: .3, k: 3, along: true, split: .9 });
    else box(middle, (top + .06) / 2, z, wide, top - .06, deep, '#23262a', { gloss: .35, k: 2, split: .9 });
    box(middle, top - .035, front + .003, wide - .06, .014, .008, glow, { gloss: -1 });
    lines.push({ from: roomAt(middle - wide / 2 + .1, top - .03, front + .03), to: roomAt(middle + wide / 2 - .1, top - .03, front + .03), power: .22, color: glow });
    display.spots = Array.from({ length: replayDisplayPlaces }, (_, i) => middle + (i - (replayDisplayPlaces - 1) / 2) * display.gap);
    for (const x of display.spots) {
      tube([x, top, z], [x, top + .012, z], .415, metal, { group: 'steel', gloss: .8, seg: 32 });
      tube([x, top + .012, z], [x, top + .02, z], .395, timber ? '#5a4634' : '#34383d', { gloss: .3, seg: 32 });
    }
    // The lamps hang from a thin bar behind the cars, low enough to leave the large car in view.
    const bar = { group: 'steel', gloss: .7 }, high = .98;
    for (const s of [-1, 1]) tube([middle + s * (wide / 2 - .06), top, back + .07], [middle + s * (wide / 2 - .06), high, back + .07], .02, metal, bar);
    tube([middle - wide / 2 + .04, high, back + .07], [middle + wide / 2 - .04, high, back + .07], .018, metal, bar);
    for (const x of display.spots) {
      tube([x, high, back + .07], [x, high + .06, back + .2], .012, metal, bar);
      tube([x, high + .09, back + .15], [x, high + .02, back + .27], .035, timber ? metal : '#17181a', { gloss: .5, r1: .05, seg: 8, cap: false });
      tube([x, high + .026, back + .26], [x, high + .02, back + .27], .044, glow.map(value => Math.min(1, value * 1.15)), { gloss: -1, seg: 8, cap: true });
      halo(x, high + .02, back + .28, .3, glow.map(value => value * .3));
    }
    for (const s of [-1, 0, 1]) lampAt([middle + s * wide * .33, 2.5, front + .55], [0, -1, -.52], timber ? 5 : 7.5, .72, timber ? [1.1, .88, .64] : [1, .99, .96], .2);
    const spot = x => { const [px, , pz] = turn([x, 0, z]); return [px * K + place.x, (top + .02) * K, pz * K + place.z]; };
    const [ax, , az] = turn([0, 0, 1]), [standX, , standZ] = roomAt(middle, 0, front + 1.1), [atX, , atZ] = roomAt(middle, 0, z), way = Math.atan2(place.s, place.c);
    places.display = { x: standX, z: standZ, at: [atX, .62 * K, atZ], spots: display.spots.map(x => ({ at: spot(x), facing: [ax, az], heading: way + display.angle })) };
    display.place = place;
  }
  const lightOf = createReplayRoomLight({ lamps, lines, blocks, sky: style.sky, ground: style.ground, soften: 14 * K * K, bounds: [X0, 0, Z0, X1, h * K, Z1] });
  // The sun comes in along a slope, so a place is told by where on the wall of the door its ray came through: how far
  // along, how high, and how deep in the room it is. Each is a plane, as the shader wants them.
  const sun = style.sun && (() => {
    const wide = face('bike') , along = turn([1, 0, 0]), inward = turn([0, 0, 1]), { slip, rise } = style.sun, { x, z } = place;
    const plane = way => [...way.map(v => v / K), -(way[0] * x + way[2] * z) / K];
    const planes = [plane(along.map((v, i) => v - inward[i] * slip)), plane([0, 1, 0].map((v, i) => v + inward[i] * rise)), plane(inward)];
    const back = [-slip, rise, -1], long = Math.hypot(...back), way = turn(back).map(v => v / long), gates = replayWorkshopOpenings(wide), stands = [...blocks, ...shades], used = new Uint8Array(stands.length);
    const from = p => planes.map(([a, b, c, d]) => a * p[0] + b * p[1] + c * p[2] + d);
    // How much of an opening a place sees the sun through, `margin` past its edges.
    const through = (p, margin = 0) => {
      const [a, y, deep] = from(p);
      if (deep < 0) return 0;
      const soft = .05 + deep * .02 + margin, share = value => Math.max(0, Math.min(1, value / soft * .5 + .5));
      return Math.max(...gates.map(({ gate }) => share(a - gate[0]) * share(y - gate[1]) * share(gate[2] - a) * share(gate[3] - y)));
    };
    // What of the sun gets past the furniture. Places that no opening shows it to count as clear.
    const clear = p => {
      if (!through(p, 1)) return 1;
      const far = from(p)[2] * K * long, near = .1;
      stands.forEach((b, i) => { used[i] = p[0] > b[0] - near && p[1] > b[1] - near && p[2] > b[2] - near && p[0] < b[3] + near && p[1] < b[4] + near && p[2] < b[5] + near ? 0 : 1; });
      let seen = 0;
      for (const [a, b, c] of [[0, 0, 0], [.7, .5, .4], [-.7, .4, -.4], [.4, -.6, -.6], [-.4, -.5, .6]]) {
        const off = far * .011;
        if (!replayRoomBlocked(p[0] + way[0] * .04, p[1] + way[1] * .04, p[2] + way[2] * .04, p[0] + way[0] * far + a * off, p[1] + way[1] * far + b * off, p[2] + way[2] * far + c * off, stands, used)) seen++;
      }
      return seen / 5;
    };
    begin('bike');
    // The land outside stands well behind the wall, so that it shifts in the openings as one walks by.
    const u = a => (a + 75) / 150, deep = -17;
    quad('outside', [-75, -1.2, deep], [75, -1.2, deep], [75, 26, deep], [-75, 26, deep], [0, 0, 1], [u(-75), 1, u(75), 0]);
    quad('outside', [-40, -.02, 0], [40, -.02, 0], [40, -.02, deep], [-40, -.02, deep], [0, 1, 0], [.3, .995, .7, .93]);
    return { planes, way, gates, through, clear };
  })();
  // What falls on a car on the stand as a whole, from above and from the side it is looked at: the lamps over it, the room
  // and the sun. The car that is drawn in full there takes it on, so that it is as bright as the light one it comes for.
  for (const spot of places.display.spots) {
    const [x, y, z] = spot.at, [fx, fz] = spot.facing, from = [x + fx * .1, y + .2, z + fz * .1], sunlit = sun ? sun.through(from) * sun.clear(from) : 0;
    const falls = [[0, 1, 0], [fx, 0, fz], [fx * .7, .7, fz * .7]].map(way => lightOf(from, way).map((level, k) =>
      level + (sunlit && style.sun.color[k] * sunlit * Math.max(0, way.reduce((sum, value, i) => sum + value * sun.way[i], 0)))));
    spot.light = [0, 1, 2].map(k => falls.reduce((sum, fall) => sum + fall[k], 0) / falls.length);
  }
  // The light on the floor, seen from above. It darkens the floor and the mat that was filmed.
  const floorSize = 112, floorLevels = new Float32Array(floorSize * floorSize * 3);
  for (let y = 0; y < floorSize; y++) for (let x = 0; x < floorSize; x++) {
    const light = lightOf([X0 + LX * (x + .5) / floorSize, 0, Z0 + LZ * (y + .5) / floorSize], [0, 1, 0], true);
    for (let k = 0; k < 3; k++) floorLevels[(y * floorSize + x) * 3 + k] = Math.min(1, (1 - Math.exp(-light[k] * 1.5)) ** .7);
  }
  const floorLightAt = (x, z) => {
    const cell = (value, low, long) => Math.max(0, Math.min(floorSize - 1, Math.floor((value - low) / long * floorSize)));
    const i = (cell(z, Z0, LZ) * floorSize + cell(x, X0, LX)) * 3;
    const spot = [x, .02, z], lit = sun ? sun.through(spot) * sun.clear(spot) : 0;
    return [0, 1, 2].map(k => lit ? 1 - (1 - floorLevels[i + k]) * (1 - lit * style.sun.floor[k]) : floorLevels[i + k]);
  };
  const lightPicture = (width, height, colorAt) => {
    const pixels = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) pixels.set(colorAt(x, y), (y * width + x) * 4);
    return { width, height, pixels, exact: true };
  };
  // The fourth part of each light tells what of the sun gets there. On the floor its shadows are drawn finer.
  const floorFine = sun ? 320 : floorSize;
  const floorLight = lightPicture(floorFine, floorFine, (x, y) => {
    const place = (value, long = floorSize) => Math.max(0, Math.min(long - 1, (value + .5) / floorFine * long - .5)), a = place(x), b = place(y), i = Math.floor(a), j = Math.floor(b), p = a - i, q = b - j;
    const level = (m, n, k) => floorLevels[(Math.min(floorSize - 1, n) * floorSize + Math.min(floorSize - 1, m)) * 3 + k];
    const color = [0, 1, 2].map(k => 255 * ((level(i, j, k) * (1 - p) + level(i + 1, j, k) * p) * (1 - q) + (level(i, j + 1, k) * (1 - p) + level(i + 1, j + 1, k) * p) * q));
    return [...color, 255 * (sun?.clear([X0 + LX * (x + .5) / floorFine, .02, Z0 + LZ * (y + .5) / floorFine]) ?? 1)];
  });
  const rowWide = 112, rowTall = 32;
  const wallLight = lightPicture(rowWide, rowTall * 5, (x, y) => {
    const { at: placeOf, normal, tone } = rows[Math.floor(y / rowTall)];
    const spot = placeOf((x + .5) / rowWide, (y % rowTall + .5) / rowTall);
    return [...lightOf(spot, normal, true).map((value, k) => packReplayRoomLight(value * tone[k])), 255 * (sun?.clear(spot) ?? 1)];
  });

  // How fast a surface bends from pixel to pixel keeps what it mirrors from breaking into dots on thin rods.
  const bends = gl.getExtension('OES_standard_derivatives') ? '#extension GL_OES_standard_derivatives : enable\n#define BEND(n) length(fwidth(n))\n' : '#define BEND(n) 0.\n';
  const cornerShader = `
    attribute vec3 position;
    attribute vec4 normal;
    attribute vec2 uv;
    attribute vec4 color;
    attribute vec4 light;
    uniform mat4 view;
    uniform vec4 projection;
    uniform highp float mode;
    varying vec3 at;
    varying vec3 facing;
    varying vec2 place;
    varying vec3 tone;
    varying vec4 fallen;
    varying float gloss;
    void main() {
      vec4 camera = view * vec4(position, 1.);
      // A halo has no side of its own: its normal tells how far its corner lies from its middle.
      if (mode > 3.5 && mode < 4.5) camera.xy += normal.xy * 8.;
      gl_Position = vec4(camera.xy * projection.xy, projection.z * camera.z + projection.w, camera.z);
      at = position;
      facing = normal.xyz;
      gloss = normal.w;
      place = uv;
      tone = color.rgb;
      fallen = light;
    }
  `;
  // Nearly all of the room hides what is behind it. Told so by a program that never leaves a pixel out, the graphics card
  // works out only what is seen, and not each wall behind each thing. The other program is for shadows, glows and cut-outs.
  const [mixing, hiding] = ['', '#define SOLID\n'].map(way => createReplayCarProgram(gl, cornerShader, bends + way + (sun ? '#define SUN\n' : '') + `
    precision highp float;
    uniform sampler2D image;
    uniform sampler2D walls;
    uniform sampler2D grain;
    uniform vec3 eye;
    uniform highp float mode;
    // How much of a metal a stuff is, and how rough.
    uniform vec2 finish;
    // The rows of lamps under the ceiling: the middle of the room, its length, and where the two rows hang.
    uniform vec4 rows;
    uniform float high;
    uniform vec3 lampColor;
    uniform vec3 stripColor;
    uniform vec3 haze;
    varying vec3 at;
    varying vec3 facing;
    varying vec2 place;
    varying vec3 tone;
    varying vec4 fallen;
    varying float gloss;
    #ifdef SUN
    // Planes that tell where on the wall of the door a ray of the sun came through: along it, up it, and how deep a place lies.
    uniform vec4 slopes[3];
    uniform vec4 gates[3];
    uniform vec2 panes[3];
    uniform vec3 sunWay;
    uniform vec3 sunColor;
    uniform vec3 sunFloor;
    uniform vec3 sunSky;
    uniform vec3 sunHaze;
    vec3 sloped(vec3 p) { return vec3(dot(slopes[0], vec4(p, 1.)), dot(slopes[1], vec4(p, 1.)), dot(slopes[2], vec4(p, 1.))); }
    // How much of the sun comes through the openings to a place, past the bars between their panes. Edges blur with the way.
    float through(vec3 q, float soft) {
      float share = 0.;
      for (int i = 0; i < 3; i++) {
        vec4 gate = gates[i];
        vec2 low = smoothstep(-soft, soft, q.xy - gate.xy), high = smoothstep(-soft, soft, gate.zw - q.xy);
        vec2 pane = (gate.zw - gate.xy) / panes[i], bar = abs(fract((q.xy - gate.xy) / pane + .5) - .5) * pane;
        bar = smoothstep(.06 - soft, .06 + soft, bar);
        share += low.x * low.y * high.x * high.y * bar.x * bar.y;
      }
      return share;
    }
    // The dust that the sun lights between the eye and a place: how long the look runs inside each shaft of light.
    vec3 dust(vec3 p) {
      vec3 from = sloped(eye), way = sloped(p) - from;
      way += step(abs(way), vec3(1e-4)) * 2e-4;
      float inside = 0.;
      for (int i = 0; i < 3; i++) {
        vec3 a = (vec3(gates[i].xy, 0.) - from) / way, b = (vec3(gates[i].zw, 40.) - from) / way, near = min(a, b), far = max(a, b);
        float enter = max(max(near.x, near.y), max(near.z, 0.)), leave = min(min(far.x, far.y), min(far.z, 1.));
        inside += max(0., leave - enter) * exp(-max(0., from.z + way.z * (enter + leave) * .5) * .05);
      }
      vec3 look = p - eye;
      float reach = length(look), toward = max(dot(look / reach, sunWay), 0.);
      return sunHaze * (1. - exp(-inside * reach * .009)) * (.24 + .9 * toward * toward * toward);
    }
    #endif
    vec3 film(vec3 x) { return clamp(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14), 0., 1.); }
    // What a thing in the room mirrors: the tubes where they really hang, the glow along the foot of the walls, and the dim rest.
    vec3 mirrored(vec3 ray, float rough) {
      vec3 seen = haze * mix(.25, 1., smoothstep(-.5, .4, ray.y));
      float low = ray.y / (.07 + rough * .4);
      seen += stripColor * .5 * exp(-low * low);
      #ifdef SUN
      // The openings are what shines most in here, and all that stands before them mirrors them.
      vec3 here = sloped(at), going = sloped(at + ray);
      float depth = going.z - here.z;
      if (depth < -.01) {
        float far = here.z / -depth, blur = .1 + rough * far * .8;
        seen += sunSky * through(here + (going - here) * far, blur) * (.6 / (.5 + blur));
      }
      #else
      if (ray.y > .04) {
        float far = (high - at.y) / ray.y;
        vec2 p = at.xz + ray.xz * far;
        vec2 off = max(vec2(abs(abs(p.x - rows.x) - .27 * rows.y) - .205 * rows.y, min(abs(p.y - rows.z), abs(p.y - rows.w)) - .14), 0.);
        float blur = .22 + rough * far * .7;
        seen += lampColor * (1. - smoothstep(0., blur, length(off))) * (.5 / (.28 + blur)) * smoothstep(.04, .16, ray.y);
      }
      #endif
      return seen;
    }
    void main() {
      vec4 picture = texture2D(image, place);
      #ifndef SOLID
      // Mode 8 is the filmed course, which fades out along its rim.
      if (mode > 7.5) { gl_FragColor = vec4(picture.rgb * picture.a, picture.a); return; }
      if (mode > 3.5 && mode < 4.5) {
        float away = length(place * 2. - 1.);
        gl_FragColor = vec4(tone * pow(max(0., 1. - away), 2.4), 0.);
        return;
      }
      #ifdef SUN
      if (mode > 5.5) {
        vec3 q = sloped(at);
        // Mode 7 is the light on the floor, and mode 6 the dust over it.
        if (mode > 6.5) gl_FragColor = vec4(1. - (1. - picture.rgb) * (1. - through(q, .05 + q.z * .012) * picture.a * sunFloor), 1.);
        else gl_FragColor = vec4(pow(film(dust(at) * 1.25), vec3(1. / 2.2)) * .55, 0.);
        return;
      }
      #endif
      // Mode 2 is a soft shadow, mode 1 an unlit picture. The others are surfaces in the light: 3 has its light in a
      // picture of its own, and 5 is a car, whose picture tells of the gaps in its panels.
      if (mode > 1.5 && mode < 2.5) { gl_FragColor = vec4(0., 0., 0., picture.a * tone.r * .8); return; }
      #endif
      if (mode > .5 && mode < 1.5) {
        // Close by, the floor shows a grain that its picture is too coarse for.
        if (finish.x > .5) picture.rgb *= .8 + .22 * texture2D(grain, at.xz * 1.3).r + .2 * texture2D(grain, at.zx * .43).g;
        gl_FragColor = vec4(picture.rgb, 1.);
        return;
      }
      #ifndef SOLID
      if (picture.a < .02) discard;
      #else
      picture.a = max(picture.a, .02);
      #endif
      // Negative gloss marks things that shine by themselves.
      if (gloss < -.5) {
        gl_FragColor = vec4(picture.rgb * tone, picture.a);
        #ifdef SOLID
        gl_FragColor.a = 1.;
        #endif
        return;
      }
      vec4 light = fallen;
      vec3 base = picture.rgb / max(picture.a, .001);
      float open = 1.;
      if (mode > 4.5) {
        open = 1. - picture.g * .8;
        base = tone * (1. - picture.r * .92) + picture.b * .1;
      } else if (mode > 2.5) {
        // The corners told where in the row; the row is kept clear of its neighbors.
        light = texture2D(walls, vec2(tone.x, (floor(tone.z * 5. + .5) + clamp(tone.y, .016, .984)) / 5.));
        base *= .84 + .32 * texture2D(grain, place * 5.).r;
      } else base *= tone;
      vec3 lit = light.rgb * light.rgb * 4. * open;
      vec3 n = normalize(facing), v = normalize(eye - at);
      float rough = max(finish.y, min(.8, BEND(n) * 2.5));
      if (dot(n, v) < 0.) n = -n;
      #ifdef SUN
      vec3 q = sloped(at);
      lit += sunColor * max(dot(n, sunWay), 0.) * through(q, .04 + max(q.z, 0.) * .012) * step(0., q.z) * light.a * open;
      #endif
      vec3 paint = pow(base, vec3(2.2));
      vec3 color = paint * lit * (1. - finish.x * .6);
      float shine = max(gloss, 0.);
      if (shine > .01) {
        float bright = clamp(dot(lit, vec3(.3, .6, .1)) * 2.4, .06, 1.) * open, edge = 1. - max(dot(n, v), 0.);
        edge *= edge; edge *= edge;
        vec3 seen = mirrored(reflect(-v, n), rough) * bright * shine;
        color += seen * mix(vec3(.07 + .6 * edge * (1. - rough)), paint * 1.3 + .3 * edge, finish.x);
      }
      color += max(-gloss, 0.) * paint * 2.;
      #ifdef SUN
      color += dust(at);
      #endif
      #ifdef SOLID
      gl_FragColor = vec4(pow(film(color * 1.25), vec3(1. / 2.2)), 1.);
      #else
      // A logo that is cut out along its edge lets through what is behind it.
      gl_FragColor = vec4(pow(film(color * 1.25), vec3(1. / 2.2)) * picture.a, picture.a);
      #endif
    }
  `));
  const release = () => gl.getExtension('WEBGL_lose_context')?.loseContext();
  if (!mixing || !hiding) {
    release();
    return null;
  }
  for (const program of [mixing, hiding]) {
    gl.useProgram(program.program);
    gl.uniform4f(program.at('rows'), cx, LX, ...lampRows.map(z => cz + z * K));
    gl.uniform1f(program.at('high'), (h - 1.05) * K);
    gl.uniform3fv(program.at('lampColor'), (style.lines ?? style.tint.map(v => v * .4)).map(v => v * 5));
    gl.uniform3fv(program.at('stripColor'), style.strip ?? [0, 0, 0]);
    gl.uniform3fv(program.at('haze'), style.sky.map(v => v * 2.6));
    if (sun) {
      gl.uniform4fv(program.at('slopes[0]'), sun.planes.flat());
      gl.uniform4fv(program.at('gates[0]'), sun.gates.flatMap(({ gate }) => gate));
      gl.uniform2fv(program.at('panes[0]'), sun.gates.flatMap(({ panes }) => panes));
      gl.uniform3fv(program.at('sunWay'), sun.way);
      for (const [name, color] of [['sunColor', style.sun.color], ['sunFloor', style.sun.floor], ['sunSky', style.sun.sky], ['sunHaze', style.sun.haze]]) gl.uniform3fv(program.at(name), color);
    }
    gl.uniform1i(program.at('walls'), 1);
    gl.uniform1i(program.at('grain'), 2);
  }
  at(0, 0, 0);
  begin(null);
  quad('floor', [X0, 0, Z0], [X1, 0, Z0], [X1, 0, Z1], [X0, 0, Z1], [0, 1, 0], [X0 / 11, Z0 / 11, X1 / 11, Z1 / 11]);
  quad('light', [X0, 0, Z0], [X1, 0, Z0], [X1, 0, Z1], [X0, 0, Z1], [0, 1, 0], [0, 0, 1, 1]);
  pictures.light = floorLight;
  // Until a broadcast is shown, the screen is on and waits.
  // Its size is not a power of two, so that it is shown as it is, with no smaller copies to make at each new picture.
  pictures.screen = garagePicture(240, 135, c => {
    c.fillStyle = '#1b2a33';
    c.fillRect(0, 0, 240, 135);
  });
  pictures.laptop = garagePicture(240, 150, c => {
    c.fillStyle = '#0b1014';
    c.fillRect(0, 0, 240, 150);
  });
  // The frames on the wall wait empty for the first drive that is kept.
  pictures.photos = garagePicture(1000, 280, c => paintGaragePhotos(c, []));
  // Positions and picture coordinates stay exact, while normals and colors fit in a byte each.
  const stride = 32,
    values = 12;
  // What each corner of the furniture is lit with. Corners that meet are worked out once.
  const unlit = new Set(['floor', 'outside', 'light', 'halo', 'shadow', 'rugShadow', 'screen', 'laptop', 'wall', 'roof']), known = new Map();
  const fallenOn = (data, i) => {
    const key = data.slice(i, i + 6).map((value, k) => Math.round(value * (k < 3 ? 24 : 5))).join();
    if (!known.has(key)) known.set(key, lightOf(data.slice(i, i + 3), data.slice(i + 3, i + 6)).map(packReplayRoomLight).concat(sun ? 255 * sun.clear(data.slice(i, i + 3)) : 255));
    return known.get(key);
  };
  function pack(data, lit) {
    const count = data.length / values,
      bytes = new DataView(new ArrayBuffer(count * stride));
    for (let i = 0; i < count; i++) {
      const from = i * values,
        to = i * stride;
      for (let k = 0; k < 3; k++) {
        bytes.setFloat32(to + k * 4, data[from + k], true);
        bytes.setInt8(to + 12 + k, Math.round(127 * data[from + 3 + k]));
        bytes.setUint8(to + 24 + k, Math.round(255 * Math.min(1, data[from + 8 + k])));
      }
      if (lit) fallenOn(data, from).forEach((value, k) => bytes.setUint8(to + 28 + k, value));
      bytes.setInt8(to + 15, Math.round(127 * data[from + 11]));
      bytes.setFloat32(to + 16, data[from + 6], true);
      bytes.setFloat32(to + 20, data[from + 7], true);
    }
    return bytes;
  }
  // Contiguous triangle batches retain the original ordering of transparent surfaces.
  function batches(data) {
    const result = [], step = 384 * 3 * values;
    for (let first = 0; first < data.length; first += step) {
      const end = Math.min(data.length, first + step);
      let l = Infinity, r = -Infinity, b = Infinity, t = -Infinity, f = Infinity, a = -Infinity;
      for (let i = first; i < end; i += values) {
        const x = data[i], y = data[i+1], z = data[i+2];
        l = Math.min(l,x); r = Math.max(r,x); b = Math.min(b,y); t = Math.max(t,y);
        f = Math.min(f,z); a = Math.max(a,z);
      }
      result.push({start:first/values, end:end/values, x:(l+r)/2, y:(b+t)/2, z:(f+a)/2,
        radius: Math.hypot(r-l,t-b,a-f)/2 + .002});
    }
    return result;
  }
  // How far a place is from a side of the room, and how far from it each of the things along it reaches.
  const offSide = (side, x, y, z) => side === 'above' ? h * K - y : [z - Z0, X1 - x, Z1 - z, x - X0][walls.indexOf(side)];
  for (const thing of Object.values(things)) {
    thing.reach = 0;
    for (const [group, ranges] of Object.entries(thing.ranges)) for (const [from, to] of ranges)
      for (let i = from; i < to; i += values) thing.reach = Math.max(thing.reach, offSide(thing.side, ...groups[group].slice(i, i + 3)));
  }
  let cameraAt, slopeX, slopeY, radiusX, radiusY;
  function visible(batch) {
    const [x,y,z] = cameraAt(batch.x,batch.y,batch.z), r = batch.radius;
    return z+r >= 0 && Math.abs(x) <= slopeX*z + radiusX*r && Math.abs(y) <= slopeY*z + radiusY*r;
  }
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic'),
    parts = {};
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const upload = (picture, exact = picture.exact) => {
    if (!picture.pixels) return gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    // Where the fourth part of a picture is not how clear it is, it must not dim the other three.
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !exact);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, picture.width, picture.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, picture.pixels);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  };
  const plainly = () => {
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
  };
  const smoothly = () => shrinkReplayPicture(gl, aniso);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  upload(wallLight);
  plainly();
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  // Concrete is the deeper for a grain that is dimmed by its fourth part. Timber has enough of its own.
  upload(replayGrain(), Boolean(sun));
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.activeTexture(gl.TEXTURE0);
  pictures.halo = square(4, c => c.fillRect(0, 0, 4, 4));
  for (const [name, data] of Object.entries(groups)) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, pack(data, !unlit.has(name)), gl.STATIC_DRAW);
    const texture = gl.createTexture(),
      picture = pictures[name];
    gl.bindTexture(gl.TEXTURE_2D, texture);
    upload(picture);
    // Only sizes that are powers of two can repeat and shrink smoothly.
    if (picture.width & (picture.width - 1)) {
      plainly();
    } else {
      smoothly();
    }
    parts[name] = { buffer, texture, count: data.length / values, batches: data.length > 2304 * values ? batches(data) : null };
    if (picture.getContext) picture.width = picture.height = 0;
  }
  const occupied = createReplayStanding(course, face => {
    for (const [name, v] of Object.entries(groups)) if (!['halo', 'shadow', 'rugShadow', 'light', 'floor', 'wall', 'roof', 'outside'].includes(name))
      for (let i = 0; i < v.length; i += values * 3) face(v[i], v[i + 1], v[i + 2], v[i + values], v[i + values + 1], v[i + values + 2], v[i + values * 2], v[i + values * 2 + 1], v[i + values * 2 + 2]);
  });
  // What is worth a picture of its own here: its corners, and the way it looks. The owner's car fills a picture, and need not be whole.
  const box3 = [0, 1, 2].map(k => groups.car.reduce(([low, high], value, i) => i % values === k ? [Math.min(low, value), Math.max(high, value)] : [low, high], [Infinity, -Infinity]));
  const [[carLeft, carRight], [carLow, carHigh], [carFar, carClose]] = box3, carAt = [(carLeft + carRight) / 2, (carFar + carClose) / 2];
  const look = (from, to) => { const way = [to[0] - from[0], to[1] - from[1]], long = Math.hypot(...way) || 1; return way.map(value => value / long); };
  const sights = [{ loose: true, facing: look(carAt, [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2]),
    corners: [carLow, carHigh].map(y => [carAt[0], y, carAt[1]]) }];
  if (places.display) {
    const ends = [places.display.spots[0], places.display.spots.at(-1)];
    sights.push({ facing: ends[0].facing, corners: ends.flatMap(({ at: [x, y, z] }) => [[x, y - .3, z], [x, y + .6, z]]) });
  }
  if (places.monitor?.glass) sights.push({ facing: places.monitor.facing, corners: places.monitor.glass });
  // Where names are written on the walls: the corners of each, and the way it looks, which is to the course.
  const lettered = stuck.map(([from, to]) => {
    const spots = [];
    for (let i = from; i < to; i += values) spots.push(groups.art.slice(i, i + 3));
    const ys = spots.map(([, y]) => y), [x, , z] = spots[0], far = spots.reduce((most, spot) => Math.hypot(spot[0] - x, spot[2] - z) > Math.hypot(most[0] - x, most[2] - z) ? spot : most);
    const long = Math.hypot(far[0] - x, far[2] - z) || 1, out = [-(far[2] - z) / long, (far[0] - x) / long], way = out[0] * ((Math.min(...xs) + Math.max(...xs)) / 2 - x) + out[1] * ((Math.min(...zs) + Math.max(...zs)) / 2 - z) < 0 ? -1 : 1;
    return { facing: out.map(value => value * way), corners: [[x, Math.min(...ys), z], [far[0], Math.min(...ys), far[2]], [far[0], Math.max(...ys), far[2]], [x, Math.max(...ys), z]] };
  });
  const attributes = [
    ['position', 3, gl.FLOAT, false, 0],
    ['normal', 4, gl.BYTE, true, 12],
    ['uv', 2, gl.FLOAT, false, 16],
    ['color', 4, gl.UNSIGNED_BYTE, true, 24],
    ['light', 4, gl.UNSIGNED_BYTE, true, 28],
  ];
  let program = null;
  // Takes up one of the two programs. What is solid needs no mixing with what is behind it.
  const use = next => {
    if (program === next) return;
    program = next;
    gl.useProgram(program.program);
    for (const [name] of attributes) if (program.attributeAt(name) >= 0) gl.enableVertexAttribArray(program.attributeAt(name));
    if (program === hiding) gl.disable(gl.BLEND);
    else gl.enable(gl.BLEND);
  };
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  const clear = () => gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  const finishes = { steel: [1, .14], leather: [0, .24], rubber: [0, .7], plain: [0, .12], car: [0, .05], floor: [1, 0], display: [0, .05], pine: [0, .5], oak: [0, .3], slat: [0, .5] };
  // `skips` leaves out the corners between pairs of places of the part, counted in values and given in their order.
  function draw(name, mode = 0, skips = []) {
    const part = parts[name];
    if (!part) return;
    gl.uniform1f(program.at('mode'), mode);
    gl.uniform2fv(program.at('finish'), finishes[name] ?? [0, .3]);
    gl.bindTexture(gl.TEXTURE_2D, part.texture);
    gl.bindBuffer(gl.ARRAY_BUFFER, part.buffer);
    for (const [attribute, size, type, normalized, offset] of attributes) {
      const location = program.attributeAt(attribute);
      if (location >= 0) gl.vertexAttribPointer(location, size, type, normalized, stride, offset);
    }
    if (part.batches) {
      let start = 0, end = 0;
      const flush = () => send(start, end, skips);
      for (const batch of part.batches) {
        if (!visible(batch)) continue;
        if (end !== batch.start) { flush(); start = batch.start; }
        end = batch.end;
      }
      flush();
      return;
    }
    send(0, part.count, skips);
  }
  function send(start, end, skips) {
    for (const [from, to] of skips) {
      if (start < Math.min(end, from / values)) gl.drawArrays(gl.TRIANGLES, start, Math.min(end, from / values) - start);
      start = Math.max(start, to / values);
    }
    if (start < end) gl.drawArrays(gl.TRIANGLES, start, end - start);
  }
  // The filmed course lies on the floor here, so that floor, course, light and room reach the picture in one copy, where
  // each had its own. Making and copying a picture costs a phone more than what is on it.
  let laidCourse = null;
  // The light darkens what is there already.
  function shadeFloor() {
    // The light of the lamps before it is drawn with a program of its own.
    use(mixing);
    gl.blendFuncSeparate(gl.DST_COLOR, gl.ZERO, gl.ZERO, gl.ONE);
    draw('light', sun ? 7 : 1);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  // The lamps of a car light the floor. They divide it by what they leave of the dark, so its markings stay, in two steps.
  const beamProgram = createReplayCarProgram(gl, replayBeamVertexShader, '#define TWICE\n' + replayBeamFragmentShader), beamGround = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, beamGround);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1.5, -2, 4.7, -2, -1.5, 2, 4.7, 2]), gl.STATIC_DRAW);
  function shineOnFloor({ head, tail, bright = 1, point }, projection) {
    if (!beamProgram) return;
    const { at, attributeAt } = beamProgram, origin = point([0, 0, 0]);
    gl.useProgram(beamProgram.program);
    program = null;
    gl.uniform4fv(at('projection'), projection);
    gl.uniform3fv(at('origin'), origin);
    gl.uniformMatrix3fv(at('axes'), false, [[1, 0, 0], [0, 1, 0], [0, 0, 1]].flatMap(axis => point(axis).map((value, i) => value - origin[i])));
    gl.uniform3fv(at('headlamp'), head);
    gl.uniform3fv(at('taillamp'), tail);
    gl.uniform1f(at('bright'), bright);
    gl.bindBuffer(gl.ARRAY_BUFFER, beamGround);
    gl.enableVertexAttribArray(attributeAt('corner'));
    gl.vertexAttribPointer(attributeAt('corner'), 2, gl.FLOAT, false, 8, 0);
    gl.blendFuncSeparate(gl.DST_COLOR, gl.ONE, gl.ZERO, gl.ONE);
    for (let i = 0; i < 2; i++) gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  // The owner's cars on their stand, the newest first from the left: { corners, picture } as replay-display.js makes them.
  // With none of them, a card on the first plate shows what the stand is for.
  let displayRanges = [], displayTurned = null;
  function showCars(cars) {
    if (gl.isContextLost()) return;
    const data = [], { gap, top, deep, angle, spots } = display;
    const sheet = cars.length ? garagePicture(replayDisplaySheet.width, replayDisplaySheet.height, c => cars.forEach(({ picture }, i) => c.drawImage(picture, i * replayDisplaySheet.wide, 0)))
      : garagePicture(512, 256, paintReplayDisplayCard);
    place = display.place;
    const put = (list, p, n, uv, color, gloss) => {
      const q = turn(p), m = turn(n);
      list.push(q[0] * K + place.x, q[1] * K, q[2] * K + place.z, ...m, ...uv, ...color, gloss);
    };
    displayRanges = cars.map(({ corners }, i) => {
      const from = data.length, { spot, way } = standing(spots[i], top + .022, deep, 1 / K, angle), colors = paints('#ffffff'), { wide, width } = replayDisplaySheet;
      for (const corner of corners) {
        const kind = corner[6], worn = [replayCarStuff.dark, replayCarStuff.gear, replayCarStuff.rim].includes(kind);
        put(data, spot(corner), way(corner.slice(3, 6)), [(i + corner[7]) * wide / width, corner[8]], worn ? [1, 1, 1] : colors[kind], replayParkedShines[kind]);
      }
      return [from, data.length];
    });
    if (!cars.length) {
      // It leans back a little on the plate, as a price does before a car.
      const x = spots[0], half = gap * .46, low = top + .022, high = low + half * .98, z = deep + .16, lean = .13;
      const card = (points, n, uvs, tone) => { for (const k of [0, 1, 2, 0, 2, 3]) put(data, points[k], n, uvs[k], tone, 0); };
      const front = [[x - half, low, z], [x + half, low, z], [x + half, high, z - lean], [x - half, high, z - lean]];
      card(front, [0, .3, .954], [[0, 1], [1, 1], [1, 0], [0, 0]], [1, 1, 1]);
      card(front.map(([a, b, c]) => [a, b, c - .02]), [0, -.3, -.954], Array(4).fill([.02, .04]), [.7, .7, .7]);
    }
    const part = parts.display ??= { buffer: gl.createBuffer(), texture: gl.createTexture() };
    gl.bindBuffer(gl.ARRAY_BUFFER, part.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, pack(data, true), gl.STATIC_DRAW);
    Object.assign(part, { count: data.length / 12, batches: batches(data) });
    gl.bindTexture(gl.TEXTURE_2D, part.texture);
    upload(sheet);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    sheet.width = sheet.height = 0;
    displayTurned = null;
    shadeCars(null);
  }
  // The shade under each car on the stand. It comes round with the one that is turned, `lifted`: { index, turn }.
  function shadeCars(lifted) {
    const turned = lifted ? `${lifted.index} ${lifted.turn}` : '';
    if (turned === displayTurned) return;
    displayTurned = turned;
    const data = [], { top, deep, angle, spots } = display;
    place = display.place;
    for (const i of displayRanges.keys()) {
      const { spot } = standing(spots[i], top + .022, deep, 1 / K, angle + (lifted?.index === i ? lifted.turn : 0));
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
        const [x, y, z] = turn(spot([a * .58, .003, b * .3]));
        data.push(x * K + place.x, y * K, z * K + place.z, 0, 1, 0, a * .5 + .5, b * .5 + .5, 1, 1, 1, 0);
      }
    }
    const part = parts.displayShade ??= { buffer: gl.createBuffer(), texture: parts.shadow.texture, batches: null };
    gl.bindBuffer(gl.ARRAY_BUFFER, part.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, pack(data, false), gl.DYNAMIC_DRAW);
    part.count = data.length / 12;
  }
  showCars([]);
  let waiting = false;
  // A video is often filmed from higher than the ceiling, or from where a wall is, or the car that stands along it. While
  // the lens comes in from there, what it has yet to pass is left out, or it would hide the course. The way may lead out of
  // the reach of a thing and into it again, so a thing is left out until the lens is past it for good, and then comes up
  // once, over a moment, for it may be in the picture. On the way out all of this runs backward.
  const shareOf = ({ side, reach }, { eyes, at, step, end, fade }) => {
    const last = eyes.findLast(({ eye }) => offSide(side, ...eye) < reach);
    return last ? Math.max(0, Math.min(1, (at - Math.min(last.in + step, end - fade)) / fade)) : 1;
  };
  // What is left out of the picture, and what is laid over it after that, each time with more of the things: { left, alpha }.
  let unpassed = [], layers = [], layFloor = null;
  const between = (name, ...more) => [...unpassed.flatMap(({ ranges }) => ranges[name] ?? []), ...more].sort((a, b) => a[0] - b[0]);
  return {
    room: { left: X0, right: X1, far: Z0, close: Z1, seat, ...places },
    standing: occupied,
    sights,
    boards: lettered,
    // The car and its smoke take on the color of the lamps but stay brighter than the dark mat.
    lightAt: (x, z) => floorLightAt(x, z).map(level => .55 + .45 * level),
    // The way to the sun and what of it shines into a car at a place. Null in a room without it.
    sunAt: (x, z) => sun && { way: sun.way, color: style.sun.color.map(value => value * .6 * sun.through([x, .3, z]) * sun.clear([x, .3, z])) },
    // Indoors a car mirrors the lamps under the ceiling and little else.
    air: { sky: [.05, .05, .055], horizon: [.20, .19, .18], ground: [.05, .045, .04], lamps: [1.5, 1.42, 1.28], every: 2.8, high: 2.6, sun: .35, ...style.air, ...replayCarFinish },
    // Paint the bare floor first. The filmed course goes on top of it before paintRoom adds the light and furniture.
    // Given the picture of the course as `laid`, it lays that on the floor too, with the light of the `beams`, and says so.
    // All of it then waits for paintRoom.
    paintGround(ctx, camera, focal, near, eye, { laid = null, beams = null, arriving = null } = {}) {
      if (gl.isContextLost()) return false;
      const { width, height } = ctx.canvas;
      // A small picture, as the mirror in the cockpit or the monitor in the garage has, uses a corner of what is there: made
      // anew for it and back again many times a second, the canvas would cost far more than what is drawn.
      if (height > 160 ? canvas.width !== width || canvas.height !== height : canvas.width < width || canvas.height < height) {
        canvas.width = width;
        canvas.height = height;
      }
      const coming = arriving ? Object.values(things).map(thing => ({ thing, share: shareOf(thing, arriving) })).filter(({ share }) => share < 1) : [];
      const shares = [...new Set(coming.map(({ share }) => share))].filter(Boolean).sort((a, b) => b - a);
      const without = least => coming.filter(({ share }) => share < least).map(({ thing }) => thing);
      // A picture with all that has come as far as `share` covers what has come further too, so it is given only the rest.
      layers = shares.map((share, i) => ({ left: without(share), alpha: (share - (shares[i + 1] ?? 0)) / (1 - (shares[i + 1] ?? 0)) }));
      unpassed = laid ? without(1) : without(Number.MIN_VALUE);
      cameraAt = camera;
      slopeX = width/(2*focal); slopeY = height/(2*focal);
      radiusX = Math.hypot(1,slopeX); radiusY = Math.hypot(1,slopeY);
      const origin = camera(0, 0, 0),
        axes = [camera(1, 0, 0), camera(0, 1, 0), camera(0, 0, 1)].flatMap(axis => [...axis.map((value, i) => value - origin[i]), 0]),
        far = 160;
      gl.viewport(0, canvas.height - height, width, height);
      for (const next of [hiding, mixing]) {
        use(next);
        gl.uniformMatrix4fv(program.at('view'), false, [...axes, ...origin, 1]);
        gl.uniform4f(
          program.at('projection'),
          (2 * focal) / width,
          (2 * focal) / height,
          (far + near) / (far - near),
          (-2 * far * near) / (far - near),
        );
        gl.uniform3fv(program.at('eye'), eye);
      }
      if (laid && laidCourse !== laid) {
        parts.course = layReplayCourse(gl, laid, { pack, upload, plainly, smoothly });
        laidCourse = laid;
      }
      layFloor = () => {
        use(mixing);
        clear();
        gl.depthMask(false);
        draw('floor', 1);
        if (laid) draw('course', 8);
        if (laid && beams) shineOnFloor(beams, [2 * focal / width, 2 * focal / height, (far + near) / (far - near), -2 * far * near / (far - near)]);
      };
      layFloor();
      ctx.fillStyle = '#1a120c';
      ctx.fillRect(0, 0, width, height);
      waiting = Boolean(laid);
      if (!waiting) ctx.drawImage(canvas, 0, 0);
      return laid ? 'laid' : true;
    },
    // `flown` leaves out the drone, which is then where the picture is seen from. `lifted` tells the place on
    // the stand whose car is drawn by itself, in full, and how far it is turned: { index, turn }.
    paintRoom(ctx, flown = false, lifted = null) {
      // One that is only just coming, or going, is laid over the light one.
      if (lifted?.fade < 1) lifted = null;
      shadeCars(lifted);
      const furnish = () => {
        draw('shadow', 2, between('shadow'));
        gl.depthMask(true);
        use(hiding);
        draw('car', 5, between('car'));
        for (const name of ['plain', 'leather', 'steel', 'rubber', 'oak', 'pine', 'slat', 'screen', 'laptop', 'photos']) draw(name, 0, between(name, ...(flown && name === 'plain' ? [droneRange] : [])));
        draw('display', 0, lifted && displayRanges[lifted.index] ? [displayRanges[lifted.index]] : []);
        draw('wall', 3, between('wall'));
        draw('roof', 3, between('roof'));
        draw('outside', 1, between('outside'));
        use(mixing);
        draw('art', 0, between('art'));
        gl.depthMask(false);
        draw('rugShadow', 2, between('rugShadow'));
        draw('displayShade', 2);
        if (sun) draw('light', 6);
        draw('halo', 4, between('halo'));
        gl.depthMask(true);
      };
      use(mixing);
      gl.depthMask(false);
      if (waiting) shadeFloor();
      else {
        gl.depthMask(true);
        clear();
        gl.depthMask(false);
        draw('light', sun ? 7 : 1);
        ctx.save();
        ctx.globalCompositeOperation = 'multiply';
        ctx.drawImage(canvas, 0, 0);
        ctx.restore();
        gl.depthMask(true);
        clear();
        gl.depthMask(false);
      }
      furnish();
      ctx.drawImage(canvas, 0, 0);
      // Without the course on its floor a second picture would lay the shadows twice, so there a thing is back at once.
      if (waiting) for (const { left, alpha } of layers) {
        unpassed = left;
        layFloor();
        shadeFloor();
        furnish();
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.drawImage(canvas, 0, 0);
        ctx.restore();
      }
      waiting = false;
    },
    // Puts a new picture on the monitor's glass. It is as large as the first one.
    // `name` is the screen it goes on: the monitor's, or the laptop's. The photos on the wall are one more.
    showOnScreen(picture, name = 'screen') {
      if (!parts[name] || gl.isContextLost()) return;
      gl.bindTexture(gl.TEXTURE_2D, parts[name].texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    },
    showCars,
    // Lays another pit mat, without building the room again.
    showMat(name) {
      if (gl.isContextLost()) return;
      const [x, y, w, h] = replayPitMatPlace;
      gl.bindTexture(gl.TEXTURE_2D, parts.art.texture);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, garagePicture(w, h, c => paintReplayPitMat(c, w, h, name)));
      gl.generateMipmap(gl.TEXTURE_2D);
    },
    dispose: release,
  };
}
