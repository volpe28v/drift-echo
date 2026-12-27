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

// Four home garages built from the same parts. Walls are listed as [far, right, near, left].
const replayGarageStyles = {
  loft: {
    walls: ['front', 'sofa', 'car', 'bike'],
    tint: [1.16, .99, .8],
    ambient: [.11, .105, .105],
    fill: .17,
    wall: [1, .98, .95],
    ceil: 'ceil',
    pine: [150, 100, 62],
    oak: [82, 50, 30],
    leather: '#6a4327',
    deep: '#573520',
    accent: '#a3562f',
    car: ['silvia', '#5d1512'],
    box: '#8e2219',
    drawer: '#a32a1f',
    tank: '#24483c',
    neon: ['255,140,50', '255,170,80', '#fff1d6'],
    glow: [1.2, .8, .45],
  },
  wood: {
    walls: ['front', 'bike', 'car', 'sofa'],
    tint: [1.18, .96, .72],
    ambient: [.1, .09, .085],
    fill: .16,
    wall: [1, 1, 1],
    lining: 'pine',
    ceil: 'ceil',
    pine: [146, 94, 56],
    oak: [78, 47, 28],
    leather: '#4a2d1d',
    deep: '#3b2417',
    accent: '#7d8a5a',
    car: ['corvette', '#c4b99e'],
    box: '#24483c',
    drawer: '#2d5a4b',
    tank: '#8e2219',
    neon: ['255,140,50', '255,170,80', '#fff1d6'],
    glow: [1.2, .8, .45],
  },
  mono: {
    walls: ['front', 'bike', 'car', 'sofa'],
    tint: [.94, 1, 1.1],
    ambient: [.062, .07, .088],
    fill: .1,
    wall: [.5, .52, .56],
    ceil: 'concrete',
    pine: [92, 80, 70],
    oak: [44, 42, 42],
    leather: '#222426',
    deep: '#191a1c',
    accent: '#8b9096',
    car: ['supra', '#d3d6d8'],
    box: '#25282c',
    drawer: '#30343a',
    tank: '#b7bbbf',
    neon: ['40,150,255', '90,190,255', '#e4f6ff'],
    glow: [.35, .85, 1.5],
    lines: true,
    strip: [.5, .85, 1],
  },
  day: {
    walls: ['car', 'bike', 'front', 'sofa'],
    tint: [1.08, 1, .88],
    ambient: [.25, .265, .29],
    fill: .34,
    wall: [1, .99, .965],
    ceil: 'concrete',
    pine: [172, 130, 88],
    oak: [112, 78, 50],
    leather: '#5b6249',
    deep: '#4a513b',
    accent: '#c9a25a',
    car: ['sedan', '#1f3d5c'],
    box: '#2d5a60',
    drawer: '#356a70',
    tank: '#b5482a',
    neon: ['255,120,60', '255,160,90', '#fff1d6'],
    glow: [.5, .35, .2],
    shutter: true,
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

// The pit mat a car is set up on: a dark work mat with a bay for the car, ruled edges and hazard ends.
// It is drawn the same on the garage's floor and under the car in the pit.
function paintReplayPitMat(c, w, h) {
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
  c.restore();
}

// A home garage seen from a palm-sized car: the mat lies on its floor and everything around it is life size.
// `covered` tells where the filmed floor lies, so that the pit can be set down beside it.
function createReplayGarage(course, kind, antialias = true, covered = null) {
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
  const turn = ([x, y, z]) => [x * place.c - z * place.s, y, x * place.s + z * place.c];
  const vertex = (group, p, n, uv, color, gloss) => {
    const q = turn(p),
      m = turn(n);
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
  const box = (cx, cy, cz, sx, sy, sz, color, { group = 'plain', gloss = 0, k = 4 } = {}) => {
    const col = typeof color === 'string' ? hex(color) : color,
      x = sx / 2,
      y = sy / 2,
      z = sz / 2,
      P = (a, b, c) => [cx + a * x, cy + b * y, cz + c * z];
    const f = (a, b, c, d, n, w, h) => {
      const o = r();
      quad(group, a, b, c, d, n, [o, 0, o + w / k, h / k], col, gloss);
    };
    f(P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), [0, 0, 1], sx, sy);
    f(P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1), [0, 0, -1], sx, sy);
    f(P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), [1, 0, 0], sz, sy);
    f(P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1), [-1, 0, 0], sz, sy);
    f(P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1), [0, 1, 0], sx, sz);
    f(P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1), [0, -1, 0], sx, sz);
  };
  // Cushions and tanks: a box whose edges are rolled over by `round`.
  const soft = (cx, cy, cz, sx, sy, sz, round, color, { group = 'plain', gloss = 0, n = 5 } = {}) => {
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
                t.map(v => [s[v].p[0] / 3 + s[v].p[2] / 3, s[v].p[1] / 3]),
                col,
                gloss,
              );
          }
  };
  const tube = (a, b, r0, color, { r1 = r0, gloss = 0, seg = 12, cap = true, group = 'plain' } = {}) => {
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
        tri(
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
  const torus = (c, R, t, color, { gloss = 0, seg = t > .25 ? 48 : 28, axis = 2 } = {}) => {
    const ring = t > .25 ? 16 : 8,
      col = hex(color),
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
            'plain',
            k.map(v => s[v].p),
            k.map(v => s[v].n),
            k.map(() => [0, 0]),
            col,
            gloss,
          );
      }
  };
  const decal = (name, cx, cy, z, w, h, gloss = 0) => {
    const [u0, v0, u1, v1] = art[name];
    quad(
      'art',
      [cx - w / 2, cy - h / 2, z],
      [cx + w / 2, cy - h / 2, z],
      [cx + w / 2, cy + h / 2, z],
      [cx - w / 2, cy + h / 2, z],
      [0, 0, 1],
      [u0, v1, u1, v0],
      [1, 1, 1],
      gloss,
    );
  };
  const shadow = (cx, cz, sx, sz, a = .75) =>
    quad(
      'shadow',
      [cx - sx / 2, .012, cz - sz / 2],
      [cx + sx / 2, .012, cz - sz / 2],
      [cx + sx / 2, .012, cz + sz / 2],
      [cx - sx / 2, .012, cz + sz / 2],
      [0, 1, 0],
      [0, 0, 1, 1],
      [a, a, a],
      0,
    );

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
      const coupe = (x, y, w, color) => {
        c.fillStyle = color;
        c.beginPath();
        c.moveTo(x, y);
        c.quadraticCurveTo(x + w * .02, y - w * .1, x + w * .24, y - w * .13);
        c.quadraticCurveTo(x + w * .38, y - w * .25, x + w * .55, y - w * .25);
        c.quadraticCurveTo(x + w * .74, y - w * .24, x + w * .83, y - w * .15);
        c.lineTo(x + w * .99, y - w * .14);
        c.lineTo(x + w, y);
        c.fill();
        for (const k of [.2, .79]) {
          c.beginPath();
          c.arc(x + w * k, y, w * .075, 0, 7);
          c.fill();
        }
      };
      put('roll', 0, 0, 520, 620, (w, h) => {
        c.fillStyle = '#8c1f1d';
        c.fillRect(0, 0, w, h);
        c.fillStyle = '#f0e6d0';
        [
          ['HAIRPIN', 62],
          ['COUNTER STEER', 50],
          ['SIDEWAYS', 66],
          ['FULL LOCK', 60],
          ['MIDNIGHT RUN', 54],
        ].forEach(([t, s], i) => {
          c.font = `900 ${s}px sans-serif`;
          c.fillText(t, w / 2, 72 + i * 92);
        });
        c.font = '900 80px sans-serif';
        c.fillText('DRIFT ECHO', w / 2, 552, 480);
      });
      put('sunset', 540, 0, 400, 540, (w, h) => {
        c.fillStyle = '#ece0c6';
        c.fillRect(0, 0, w, h);
        c.fillStyle = '#d9623a';
        c.beginPath();
        c.arc(w / 2, 210, 130, 0, 7);
        c.fill();
        c.fillStyle = '#ece0c6';
        for (let i = 0; i < 6; i++) c.fillRect(0, 210 + i * 24, w, 4 + i * 2.5);
        coupe(50, 360, 300, '#23282b');
        c.fillStyle = '#23282b';
        c.font = '900 46px sans-serif';
        c.fillText('SIDEWAYS', w / 2, 455);
        c.font = '600 20px sans-serif';
        c.fillText('LATE NIGHT GARAGE CLUB', w / 2, 496);
      });
      put('plan', 960, 0, 560, 400, (w, h) => {
        c.fillStyle = '#1f3d52';
        c.fillRect(0, 0, w, h);
        c.strokeStyle = 'rgba(220,235,240,.22)';
        c.lineWidth = 1;
        for (let i = 0; i < 28; i++) {
          c.beginPath();
          c.moveTo(i * 20, 0);
          c.lineTo(i * 20, h);
          c.moveTo(0, i * 20);
          c.lineTo(w, i * 20);
          c.stroke();
        }
        c.strokeStyle = '#e6eef0';
        c.lineWidth = 9;
        c.beginPath();
        c.moveTo(90, 300);
        c.bezierCurveTo(60, 60, 250, 60, 260, 190);
        c.bezierCurveTo(270, 320, 400, 310, 390, 190);
        c.bezierCurveTo(380, 70, 530, 90, 490, 260);
        c.bezierCurveTo(460, 370, 120, 390, 90, 300);
        c.stroke();
      });
      put('photo', 1540, 0, 400, 290, (w, h) => {
        c.fillStyle = '#f1eadb';
        c.fillRect(0, 0, w, h);
        c.fillStyle = '#6f7a78';
        c.fillRect(34, 34, w - 68, h - 68);
        c.fillStyle = '#454d4d';
        c.fillRect(34, 180, w - 68, 76);
        glowGarage(c, 270, 170, 150, 60, '235,235,230', .9);
        coupe(90, 205, 190, '#1c2021');
      });
      put('peg', 0, 660, 1100, 560, (w, h) => {
        c.fillStyle = '#b5834c';
        c.fillRect(0, 0, w, h);
        c.fillStyle = 'rgba(50,26,10,.55)';
        for (let x = 18; x < w; x += 28)
          for (let y = 18; y < h; y += 28) {
            c.beginPath();
            c.arc(x, y, 3.5, 0, 7);
            c.fill();
          }
      });
      put('neon', 0, 1240, 1200, 260, (w, h) => {
        c.clearRect(0, 0, w, h);
        c.font = 'italic 700 170px "Snell Roundhand", "Brush Script MT", cursive';
        c.shadowColor = `rgb(${style.neon[0]})`;
        for (const [b, l, s] of [
          [46, 12, `rgba(${style.neon[0]},.55)`],
          [20, 9, `rgba(${style.neon[1]},.9)`],
          [0, 5, style.neon[2]],
        ]) {
          c.shadowBlur = b;
          c.lineWidth = l;
          c.strokeStyle = s;
          c.lineJoin = 'round';
          c.strokeText('Drift Echo', w / 2, h / 2, w - 120);
        }
      });
      put('foot', 1540, 560, 64, 80, (w, h) => {
        const g = c.createLinearGradient(0, 2, 0, h - 4);
        for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, `rgba(255,255,255,${.42 * (1 - i / 8) ** 2})`);
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
      });
      put('setupMat', 1500, 1520, 528, 350, (w, h) => paintReplayPitMat(c, w, h));
      put('pit', 1120, 660, 900, 200, (w, h) => {
        c.fillStyle = '#2a2e33';
        c.fillRect(0, 0, w, h);
        c.strokeStyle = '#e2ddd0';
        c.lineWidth = 5;
        c.strokeRect(12, 12, w - 24, h - 24);
        for (let i = 0; i < 5; i++) {
          c.beginPath();
          c.moveTo(72 + i * 106, 40);
          c.lineTo(72 + i * 106, h - 30);
          c.stroke();
        }
        c.fillStyle = '#e2ddd0';
        c.font = 'italic 900 40px sans-serif';
        c.fillText('PIT', w - 150, h - 46);
      });
      put('outside', 1220, 900, 800, 490, (w, h) => {
        const g = c.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#eef4f6');
        g.addColorStop(.55, '#f7f3e6');
        g.addColorStop(.72, '#c9cdbd');
        g.addColorStop(.73, '#cfcabd');
        g.addColorStop(1, '#e6e0d2');
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
        const q = garageRandom(8);
        for (let i = 0; i < 70; i++)
          glowGarage(c, q() * w, h * (.5 + q() * .16), 40 + q() * 60, 26 + q() * 46, q() < .5 ? '112,140,86' : '150,172,118', .5);
      });
      put('rug', 0, 1520, 900, 500, (w, h) => {
        c.fillStyle = '#1d2531';
        c.fillRect(0, 0, w, h);
        c.strokeStyle = '#b9ab8c';
        c.lineWidth = 6;
        c.strokeRect(34, 34, w - 68, h - 68);
        c.strokeRect(58, 58, w - 116, h - 116);
        c.lineWidth = 4;
        for (let x = 100; x < w - 70; x += 78)
          for (let y = 100; y < h - 70; y += 78) {
            c.strokeStyle = (x + y) % 156 ? '#8d3b33' : '#b9ab8c';
            c.beginPath();
            c.moveTo(x, y - 28);
            c.lineTo(x + 28, y);
            c.lineTo(x, y + 28);
            c.lineTo(x - 28, y);
            c.closePath();
            c.stroke();
          }
        stainGarage(c, w, h, 16, garageRandom(2), .16);
      });
      put('window', 960, 1520, 520, 400, (w, h) => {
        const g = c.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#22324e');
        g.addColorStop(.7, '#4a5674');
        g.addColorStop(1, '#b07a5c');
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
        c.fillStyle = '#10161f';
        for (let x = 0; x < w; x += 6) c.fillRect(x, h - 50 - 45 * Math.abs(Math.sin(x * .013) + .4 * Math.sin(x * .07)), 6, 200);
      });
    });

  const wood = { group: 'pine', k: 6 },
    dark = { group: 'oak', k: 5 };
  const LX = X1 - X0,
    LZ = Z1 - Z0,
    cx = (X0 + X1) / 2,
    cz = (Z0 + Z1) / 2,
    lx = LX / K,
    lz = LZ / K;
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
  for (const name of walls) {
    const L = face(name);
    quad(
      style.lining ?? 'concrete',
      [-L / 2, 0, 0],
      [L / 2, 0, 0],
      [L / 2, h, 0],
      [-L / 2, h, 0],
      [0, 0, 1],
      [0, 0, L / 8, h / 8],
      style.wall,
    );
    box(0, .16, .04, L, .32, .08, '#26272a');
    if (style.strip) {
      box(0, .36, .05, L, .07, .1, style.strip, { gloss: -1 });
      const [u0, v0, u1, v1] = art.foot;
      quad(
        'art',
        [-L / 2, .015, 4],
        [L / 2, .015, 4],
        [L / 2, .015, .1],
        [-L / 2, .015, .1],
        [0, 1, 0],
        [u0, v1, u1, v0],
        style.strip,
        -1,
      );
      quad(
        'art',
        [-L / 2, .4, .03],
        [L / 2, .4, .03],
        [L / 2, 3.4, .03],
        [-L / 2, 3.4, .03],
        [0, 0, 1],
        [u0, v0, u1, v1],
        style.strip,
        -1,
      );
    }
  }
  at(cx, cz, 0, K);
  quad(
    style.ceil,
    [-lx / 2, h, -lz / 2],
    [lx / 2, h, -lz / 2],
    [lx / 2, h, lz / 2],
    [-lx / 2, h, lz / 2],
    [0, -1, 0],
    [0, 0, lx / 7, lz / 7],
    style.ceil === 'ceil' ? [1, 1, 1] : style.wall.map(v => v * .7),
  );
  for (let i = 1; i < 6; i++) {
    const x = -lx / 2 + (lx * i) / 6;
    if (style.ceil === 'ceil') box(x, h - .4, 0, .5, .8, lz, '#ffffff', dark);
    else {
      box(x, h - .62, 0, .42, .1, lz, '#1b1d20');
      box(x, h - .3, 0, .1, .6, lz, '#1b1d20');
    }
  }
  for (const [z, s] of [
    [-lz / 2 + (far === 'car' ? 11 : 4.2), -1],
    [lz / 2 - (close === 'car' ? 11 : 4.2), 1],
  ]) {
    if (style.lines) {
      for (const k of [-.27, .27]) {
        box(lx * k, h - .95, z, lx * .42, .16, .3, '#101113');
        box(lx * k, h - 1.05, z, lx * .41, .05, .2, [.93, .98, 1], { gloss: -1 });
      }
      continue;
    }
    box(0, h - 1.05, z, lx * .86, .1, .14, '#101010');
    for (let i = 0; i < 6; i++) {
      const x = lx * (-.38 + i * .152);
      tube([x, h - 1.1, z], [x, h - 1.4, z], .05, '#101010');
      tube([x, h - 1.35, z - s * .1], [x, h - 1.9, z + s * .42], .2, '#151515', { r1: .27, gloss: .3 });
      tube([x, h - 1.89, z + s * .41], [x, h - 1.91, z + s * .43], .22, [1, .88, .66], { gloss: -1 });
    }
  }

  // Small things on shelves: bottles, tins, books, cameras, plants, and model cars.
  const palette = ['#2d4a4a', '#8a3324', '#c9b48a', '#34404c', '#b9772f', '#4f5c39', '#1f2224', '#d8d0bd', '#6c4630', '#7d8a86'];
  const pick = () => palette[Math.floor(r() * palette.length)];
  const clutter = (x0, x1, y, z, tall) => {
    for (let x = x0 + .25; x < x1 - .3;) {
      const k = r(),
        h = tall * (.45 + r() * .5);
      if (k < .16) {
        const w = .16 + r() * .12;
        tube([x, y, z], [x, y + h * .65, z], w, pick(), { gloss: .5 });
        tube([x, y + h * .65, z], [x, y + h, z], w * .4, '#cfc7b4', { gloss: .4 });
        x += w * 2 + .18;
      } else if (k < .32) {
        for (let i = 0; i < 5; i++) {
          const w = .1 + r() * .09;
          box(x + w / 2, y + h * .45, z, w, h * (.8 + r() * .12), .7, pick());
          x += w + .012;
        }
        x += .2;
      } else if (k < .42) {
        const w = .5 + r() * .4;
        box(x + w / 2, y + h * .3, z, w, h * .6, .7, '#ffffff', wood);
        x += w + .18;
      } else if (k < .5) {
        tube([x + .25, y, z], [x + .25, y + .32, z], .2, '#a5583a', { r1: .26 });
        for (let i = 0; i < 8; i++) {
          const a = r() * 6.3,
            l = .25 + r() * .35;
          tube([x + .25, y + .32, z], [x + .25 + Math.cos(a) * l, y + .5 + r() * h * .6, z + Math.sin(a) * l], .075, '#4c6b3c', {
            r1: .015,
            seg: 4,
            cap: false,
          });
        }
        x += .8;
      } else if (k < .6) {
        const w = .28 + r() * .12;
        tube([x + w, y, z], [x + w, y + h * .55, z], w, pick(), { gloss: .45, seg: 14 });
        tube([x + w, y + h * .55, z], [x + w, y + h * .59, z], w * 1.03, '#b9b6ac', { gloss: .6, seg: 14 });
        x += w * 2 + .16;
      } else {
        addCar(['supra', 'silvia', 'corvette', 'yaris'][Math.floor(r() * 4)], x + .42, y, z, 1 / K, pick(), .15, true);
        x += .88;
      }
    }
  };
  const decoded = new Map();
  const decode = (mesh, scale) => {
    if (decoded.has(mesh)) return decoded.get(mesh);
    const bytes = b => Uint8Array.from(atob(b), q => q.charCodeAt(0)),
      raw = bytes(mesh.vertices),
      v = new DataView(raw.buffer),
      o = new DataView(bytes(mesh.indices).buffer),
      list = [];
    for (let i = 0; i < o.byteLength; i += 2) {
      const k = o.getUint16(i, true) * 10;
      list.push([
        v.getInt16(k, true) / scale,
        v.getInt16(k + 2, true) / scale,
        v.getInt16(k + 4, true) / scale,
        v.getInt8(k + 6) / 127,
        v.getInt8(k + 7) / 127,
        v.getInt8(k + 8) / 127,
        raw[k + 9],
      ]);
    }
    decoded.set(mesh, list);
    return list;
  };
  function addCar(type, x, y, z, size, color, angle = 0, toy = false) {
    const model = replayCarTypes[type],
      col = [hex(color), hex('#141516'), hex('#10161b'), hex('#c9c9c2'), hex('#e9e4d4'), hex('#8e1714'), hex('#141414'), hex('#a9a9a4')],
      gl0 = [.85, .1, 1, .2, .8, .7, .05, .7],
      ca = Math.cos(angle),
      sa = Math.sin(angle);
    const put = (mesh, ox, oy, oz, flip) => {
      for (const [a, b, c, p, q, w, m] of decode(mesh, model.positionScale)) {
        const X = (a + ox) * size,
          Z = (c * flip + oz) * size,
          W = w * flip;
        vertex(
          'plain',
          [x + X * ca - Z * sa, y + (b + oy) * size, z + X * sa + Z * ca],
          [p * ca - W * sa, q, p * sa + W * ca],
          [0, 0],
          col[m],
          gl0[m],
        );
      }
    };
    put(model.body, 0, 0, 0, 1);
    const wheelAt = (a, side, out) => {
      const p = [a * size, (side * model.track + side * out) * size];
      return [x + p[0] * ca - p[1] * sa, y + model.wheelRadius * size, z + p[0] * sa + p[1] * ca];
    };
    if (toy) {
      for (const a of [model.axles.front, model.axles.rear])
        for (const s of [-1, 1]) {
          tube(wheelAt(a, s, -.04), wheelAt(a, s, .035), model.wheelRadius * size, '#141414', { seg: 14 });
          tube(wheelAt(a, s, .03), wheelAt(a, s, .038), model.wheelRadius * size * .66, '#a9a9a4', { gloss: .7, seg: 14 });
        }
      return;
    }
    for (const a of [model.axles.front, model.axles.rear])
      for (const s of [-1, 1]) {
        const before = groups.plain.length;
        put(model.wheel, a, model.wheelRadius, s * model.track, s);
        const kept = [];
        const all = groups.plain;
        for (let i = before; i < all.length; i += 36) if (all[i + 11] !== .05) kept.push(...all.slice(i, i + 36));
        all.length = before;
        for (const v of kept) all.push(v);
        const w = model.wheelRadius * size,
          u = [a * size, s * model.track * size],
          at2 = [x + u[0] * ca - u[1] * sa, y + w, z + u[0] * sa + u[1] * ca],
          out = [-sa * s, 0, ca * s];
        torus([at2[0] + out[0] * w * .1, at2[1], at2[2] + out[2] * w * .1], w * .83, w * .17, '#121212', { seg: 56 });
        torus([at2[0] - out[0] * w * .22, at2[1], at2[2] - out[2] * w * .22], w * .83, w * .17, '#121212', { seg: 56 });
        tube(
          [at2[0] - out[0] * w * .3, at2[1], at2[2] - out[2] * w * .3],
          [at2[0] - out[0] * w * .08, at2[1], at2[2] - out[2] * w * .08],
          w * .86,
          '#0c0c0c',
          { seg: 40 },
        );
      }
  }
  const collection = (x0, x1, y, z) => {
    for (let x = x0 + .45, i = 0; x < x1 - .3; x += .92, i++) {
      box(x, y + .04, z, .84, .08, .5, '#141517', { gloss: .6 });
      addCar(['silvia', 'supra', 'corvette', 'yaris', 'sedan'][Math.floor(r() * 5)], x, y + .08, z, 1 / K, pick(), .25, true);
    }
  };
  const frame = (name, x, y, w, h) => {
    box(x, y, .1, w + .24, h + .24, .18, '#ffffff', dark);
    decal(name, x, y, .2, w, h);
  };

  // The owner's car along one wall, nose toward the door.
  let L = face('car');
  const long = Math.min(4.35 * M, L * .72);
  shadow(0, 5.9, long * 1.06, long * .52, .9);
  addCar(style.car[0], 0, 0, 5.9, long, style.car[1], Math.PI);
  if (style.shutter) decal('neon', L * .05, 8.4, .12, 9.5, 2.06, -.5);
  frame('plan', -L * .33, 7.6, 4.4, 3.1);
  frame('photo', L * .36, 7.4, 2.9, 2.1);

  // Sofa corner: where the driver sits.
  let seat, places, droneRange, photoWall;
  L = face('sofa');
  {
    const x = -L * .16,
      leather = style.leather,
      deep = style.deep;
    shadow(x, 2.7, 11.5, 5.6, .85);
    quad(
      'art',
      [x - 6.5, .02, 5.2],
      [x + 6.5, .02, 5.2],
      [x + 6.5, .02, 1.2],
      [x - 6.5, .02, 1.2],
      [0, 1, 0],
      [art.rug[0], art.rug[3], art.rug[2], art.rug[1]],
    );
    for (const a of [-4, 4]) for (const b of [1, 4]) tube([x + a, 0, b], [x + a, .6, b], .14, '#2b1a10');
    soft(x, 1.1, 2.5, 9, 1.1, 3.9, .3, deep, { gloss: .22 });
    soft(x, 2.4, .95, 9, 2.7, 1.2, .5, deep, { gloss: .22 });
    for (const k of [-1, 1]) {
      soft(x + k * 4.55, 1.75, 2.5, 1.15, 2.2, 4, .5, leather, { gloss: .25 });
      soft(x + k * 2, 1.95, 2.9, 3.85, .85, 3.1, .36, leather, { gloss: .25 });
      soft(x + k * 2, 3.1, 1.7, 3.8, 1.9, 1, .42, leather, { gloss: .25 });
    }
    soft(x - 3.1, 2.95, 2.5, 1.7, 1.6, .6, .28, style.accent);
    soft(x + 3.2, 2.5, 2.6, 2.2, .22, 3.3, .1, '#8d8a78');
    const [seatX, , seatZ] = turn([x + 1.6, 0, 3.4]);
    // Leaning forward, as drivers do, which also brings the far wall into view.
    seat = [seatX * K + place.x, 5.2, seatZ * K + place.z];
    // The transmitter lies where the driver left it.
    soft(x + .3, 2.55, 3.4, .75, .35, .6, .12, '#17191b', { gloss: .4 });
    torus([x + .72, 2.7, 3.4], .24, .07, '#202325', { gloss: .3, axis: 0 });
    tube([x + .1, 2.65, 3.4], [x - .5, 3.3, 3.2], .02, '#b9b9b4', { gloss: .8 });
    const t = x + 7.2;
    shadow(t, 2.2, 3, 3, .7);
    tube([t, 0, 2], [t, 2.2, 2], 1.05, '#ffffff', { group: 'oak', seg: 22 });
    tube([t + .3, 2.2, 1.8], [t + .3, 2.85, 1.8], .2, '#d9d4c4', { gloss: .3 });
    soft(t - .4, 2.35, 2.3, .8, .16, .6, .06, '#2e4a4a');
    const l = x - 6.6;
    tube([l, 0, 1.2], [l, .12, 1.2], .75, '#1b1b1b', { seg: 20 });
    tube([l, .1, 1.2], [l, 6.3, 1.2], .06, '#b58a3c', { gloss: .8 });
    tube([l, 5.6, 1.2], [l, 7.1, 1.2], 1.1, [1, .76, .44], { r1: .7, gloss: -1, seg: 22, cap: false });
    // Over the sofa hang the photos of the drives that were kept, four across and two down, the newest at the top left.
    // Their pictures share one sheet, which is painted again as drives are kept.
    {
      const w = 2.3, t = w * 9 / 16, gap = .34, middle = x + 1, up = 6.7;
      for (let n = 0; n < 8; n++) {
        const px = middle + (n % 4 - 1.5) * (w + gap), py = up + (.5 - (n >> 2)) * (t + gap);
        box(px, py, .1, w + .22, t + .22, .18, '#ffffff', dark);
        quad('photos', [px - w / 2, py - t / 2, .2], [px + w / 2, py - t / 2, .2], [px + w / 2, py + t / 2, .2], [px - w / 2, py + t / 2, .2],
          [0, 0, 1], [(n % 4) / 4, ((n >> 2) + 1) / 2, (n % 4 + 1) / 4, (n >> 2) / 2]);
      }
      // They are looked at from out on the floor, over the back of the sofa.
      const [fromX, , fromZ] = turn([x + 1.6, 0, 8.6]), [atX, , atZ] = turn([middle, 0, .2]);
      photoWall = { x: fromX * K + place.x, z: fromZ * K + place.z, at: [atX * K + place.x, up * K, atZ * K + place.z] };
    }
    // Keep the display cars beside the interactive pit, clear of the walking lane.
    const displayX = x - 5.6;
    // The pit: spare 1/28 cars, batteries, and a drink, all at true size.
    quad(
      'art',
      [displayX - 3.6, .03, 7.1],
      [displayX + 3.6, .03, 7.1],
      [displayX + 3.6, .03, 5.5],
      [displayX - 3.6, .03, 5.5],
      [0, 1, 0],
      [art.pit[0], art.pit[3], art.pit[2], art.pit[1]],
    );
    [
      ['supra', '#b9772f'],
      ['silvia', '#d8d0bd'],
      ['corvette', '#2d4a4a'],
      ['yaris', '#a32a1f'],
    ].forEach(([type, color], i) => {
      shadow(displayX - 2.6 + i * .85, 6.25, .6, 1, .7);
      addCar(type, displayX - 2.6 + i * .85, .035, 6.25, 1 / K, color, Math.PI / 2, true);
    });
    soft(displayX + 1.15, .3, 6.2, .62, .42, .36, .1, '#17191b', { gloss: .4 });
    tube([displayX + 1.15, .1, 6.2], [displayX + 1.15, -.0, 6.2], .28, '#17191b');
    torus([displayX + 1.5, .42, 6.2], .17, .05, '#2a2d30', { gloss: .3, axis: 0 });
    tube([displayX + 1, .5, 6.2], [displayX + .8, 1.1, 6.1], .015, '#b9b9b4', { gloss: .8 });
    for (let i = 0; i < 3; i++) box(displayX + 1.95 + i * .2, .12, 6.1, .14, .17, .34, ['#3c6ea0', '#3c6ea0', '#b9772f'][i], { gloss: .3 });
    tube([displayX + 2.75, .03, 6.5], [displayX + 2.75, .53, 6.5], .145, style.accent, { gloss: .9, seg: 22 });
    tube([displayX + 2.75, .53, 6.5], [displayX + 2.75, .55, 6.5], .125, '#c9cac8', { gloss: 1, seg: 22 });
    // Things a visitor the size of the cars can walk up to and use. They stand between the sofa and the mat.
    const floorAt = (a, b) => {
      const [px, , pz] = turn([a, 0, b]);
      return [px * K + place.x, pz * K + place.z];
    };
    const [aheadX, , aheadZ] = turn([0, 0, 1]),
      facing = Math.atan2(aheadZ, aheadX);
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
      shadow(lx, lz, 1.9, 1.5, .6);
      box(lx, .035, lz, 1.4, .07, .95, '#2a2e33', { gloss: .45 });
      box(lx, .075, lz - .08, 1.2, .012, .5, '#16181b', { gloss: .2 });
      box(lx, .52, lz + .5, 1.4, .92, .06, '#2a2e33', { gloss: .45 });
      // Its screen shows the line of the drive as the car goes along it: a picture of its own, painted again and again.
      quad('laptop', [lx + .63, .92, lz + .466], [lx - .63, .92, lz + .466], [lx - .63, .14, lz + .466], [lx + .63, .14, lz + .466],
        [0, 0, -1], [0, 0, 1, 1], [1, 1, 1], -1);
      const [laptopX, laptopZ] = world(lx, lz), [fromX, fromZ] = world(lx, lz - 2.2);
      places.laptop = { x: fromX, z: fromZ, at: [laptopX, 1.25 * monitorScale, laptopZ] };
      places.photos = photoWall;
      place = sofa;
    }
    const s = L * .32;
    shadow(s, 1.1, 8, 3, .8);
    for (const k of [-3.4, 0, 3.4]) box(s + k, 4.1, 1, .14, 8.2, 1.7, '#16181a', { gloss: .2 });
    for (let i = 0; i < 5; i++) {
      box(s, .35 + i * 1.9, 1, 7, .14, 1.75, '#ffffff', wood);
      for (const k of [-3.4, 0])
        i < 2 ? collection(s + k + .1, s + k + 3.3, .42 + i * 1.9, 1.3) : clutter(s + k + .05, s + k + 3.3, .42 + i * 1.9, 1.15, 1.25);
    }
  }

  // Workbench under a wall of tools.
  L = face('front');
  {
    const x = -L * .12;
    shadow(x, 1.8, 14, 4.6, .85);
    box(x, 3.85, 1.7, 13, .34, 3.2, '#ffffff', wood);
    for (const k of [-6.1, 6.1]) for (const z of [.5, 2.9]) box(x + k, 1.84, z, .38, 3.68, .38, '#ffffff', dark);
    box(x, .9, 1.7, 12.2, .14, 2.6, '#ffffff', wood);
    collection(x - 5.8, x - 2.6, .98, 2.5);
    clutter(x - 5.8, x - .2, .98, 1.1, 1.7);
    box(x + 3.4, 1.95, 1.8, 4.6, 3.3, 2.5, style.box, { gloss: .55 });
    for (let i = 0; i < 5; i++) {
      box(x + 3.4, .75 + i * .62, 3.08, 4.35, .54, .06, style.drawer, { gloss: .6 });
      box(x + 3.4, .95 + i * .62, 3.16, 2.6, .07, .1, '#c9c8c2', { gloss: .9 });
    }
    clutter(x - 6, x - 1.6, 4.03, 1, 1.25);
    soft(x + .6, 4.65, 1.9, 1.25, 1.25, 1.35, .6, '#d8d3c4', { gloss: .9, n: 8 });
    soft(x + .6, 4.68, 2.36, 1.05, .5, .5, .22, '#101214', { gloss: 1 });
    box(x + 4.6, 4.35, 1.5, 1.2, .6, .9, '#38424a', { gloss: .4 });
    tube([x + 4.6, 4.7, 1.5], [x + 4.6, 5.05, 1.5], .16, '#38424a', { gloss: .4 });
    decal('peg', x, 6.6, .1, 13, 4.2);
    for (let i = 0; i < 15; i++) {
      const X = x - 5.9 + i * .84,
        t = i % 5,
        y = 7.9;
      if (t < 2) {
        tube([X, y, .22], [X, y - 1.5 - r(), .22], .07, '#b4b5b0', { gloss: .9 });
        torus([X, y + .14, .22], .16, .06, '#b4b5b0', { gloss: .9, seg: 12 });
      } else if (t === 2) {
        tube([X, y, .24], [X, y - .9, .24], .13, '#b8452a', { gloss: .5 });
        tube([X, y - .9, .24], [X, y - 2.1, .24], .045, '#b4b5b0', { gloss: .9 });
      } else if (t === 3) {
        tube([X, y - 1.9, .25], [X, y, .25], .09, '#8a5a30');
        box(X, y + .1, .28, .75, .3, .28, '#4a4d4f', { gloss: .6 });
      } else {
        torus([X, y - .4, .3], .42, .11, '#23282b', { seg: 18 });
      }
    }
    for (let i = 0; i < 3; i++) {
      const X = x + 9.6,
        y = .62 + i * 1.22;
      torus([X, y, 1.9], 1.1, .55, '#151515', { axis: 1 });
      tube([X, y - .42, 1.9], [X, y + .42, 1.9], .78, i % 2 ? '#b08a3c' : '#a9aaa6', { gloss: .8, seg: 24 });
    }
    shadow(x + 9.6, 1.9, 4.4, 4.4, .85);
    const g = L * .39;
    box(g, 9.3, .2, .1, .1, .5, '#222222');
    soft(g, 5, .5, 2.1, 2.3, .5, .25, '#b0642a', { gloss: .7 });
    soft(g, 6.5, .5, 1.6, 1.5, .5, .25, '#b0642a', { gloss: .7 });
    tube([g, 5.6, .77], [g, 5.6, .78], .42, '#1b120c');
    box(g, 8.2, .6, .32, 2.7, .2, '#3a2415', dark);
    box(g, 9.8, .6, .5, .7, .2, '#3a2415', dark);
    const w = -L * .41;
    if (L > 28) {
      box(w, 8, .06, 4.1, 3.2, .16, '#ffffff', dark);
      decal('window', w, 8, .17, 3.7, 2.8, -.35);
      box(w, 8, .2, .1, 2.8, .08, '#ffffff', dark);
    }
  }

  // Motorcycle by the door, boards and a ladder behind it.
  L = face('bike');
  {
    const x = L * .12,
      R = 1.42,
      z = 3.1;
    shadow(x, z, 10.5, 3.4, .85);
    for (const k of [-3, 3]) {
      torus([x + k, R, z], R - .28, .29, '#131313');
      tube([x + k, R, z - .2], [x + k, R, z + .2], .24, '#8d8e8a', { gloss: .9 });
      torus([x + k, R, z], .92, .07, '#b8b8b2', { gloss: .9 });
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6;
        tube([x + k, R, z + (i % 2 ? .1 : -.1)], [x + k + Math.cos(a) * .92, R + Math.sin(a) * .92, z], .018, '#b8b8b2', {
          gloss: .9,
          seg: 5,
          cap: false,
        });
      }
    }
    for (const s of [-.3, .3]) {
      tube([x + 3, R, z + s], [x + 2.05, 4.15, z + s], .11, '#c4c4be', { gloss: 1 });
      tube([x - 3, R, z + s], [x - 1.7, 3, z + s], .1, '#2a2b2c', { gloss: .5 });
    }
    tube([x + 2.2, 3.7, z], [x - 1.1, 2.9, z], .13, '#1c1d1e', { gloss: .5 });
    tube([x + 2.2, 3.5, z], [x + .9, .85, z], .12, '#1c1d1e', { gloss: .5 });
    tube([x + .9, .85, z], [x - 1.5, 1, z], .12, '#1c1d1e', { gloss: .5 });
    soft(x + .6, 3.6, z, 2.5, 1.05, 1.15, .5, style.tank, { gloss: .95, n: 7 });
    soft(x - 1.6, 3.4, z, 2.7, .42, .95, .2, '#5a3820', { gloss: .25 });
    soft(x - .1, 1.5, z, 2, 1.15, 1.25, .3, '#4b4d4e', { gloss: .6 });
    for (const a of [.35, -.45])
      for (let i = 0; i < 5; i++) box(x + a, 2.05 + i * .17, z, .85, .07, .95, '#6f7170', { gloss: .7 });
    tube([x + .6, 2.1, z + .6], [x + .9, 1, z + .75], .12, '#c9c2b0', { gloss: 1 });
    tube([x + .9, 1, z + .75], [x - 3.5, 1.15, z + .75], .15, '#c9c2b0', { r1: .22, gloss: 1 });
    tube([x + 2.3, 3.75, z], [x + 2.72, 3.7, z], .46, '#1d1e1f', { gloss: .6, seg: 20 });
    tube([x + 2.72, 3.7, z], [x + 2.76, 3.7, z], .42, [.9, .86, .72], { gloss: .9, seg: 20 });
    tube([x + 2, 4.3, z - 1.25], [x + 2, 4.3, z + 1.25], .06, '#c4c4be', { gloss: 1 });
    for (const s of [-1.35, 1.35]) tube([x + 1.95, 4.3, z + s - .25], [x + 1.95, 4.3, z + s + .25], .1, '#141414');
    soft(x - 3, 2.95, z, 1.9, .12, .5, .05, style.tank, { gloss: .9 });
    soft(x + 3, 2.98, z, 1.7, .1, .45, .04, style.tank, { gloss: .9 });
    for (const [k, c0, c1] of [
      [-L * .3, '#d9cfb6', '#b4482f'],
      [-L * .3 - 2.6, '#33594f', '#e0d6be'],
    ]) {
      soft(k, 4.7, .75, 2, 9, .28, 1, c0, { gloss: .6, n: 9 });
      box(k, 4.7, .91, .14, 8.2, .03, c1);
      box(k, 2.6, .91, 1.7, .3, .03, c1);
    }
    const l = -L * .12;
    for (const s of [-.75, .75]) tube([l + s, 0, 1.9], [l + s, 8.4, .25], .1, '#ffffff', { group: 'oak' });
    for (let i = 1; i < 8; i++)
      tube([l - .75, i * 1.05, 1.9 - i * .206], [l + .75, i * 1.05, 1.9 - i * .206], .08, '#ffffff', { group: 'oak' });
    soft(l, 5.9, .95, 1.5, 2.6, .3, .14, '#4d5640');
    shadow(l, 1, 2.8, 2.6, .6);
    if (style.shutter) {
      decal('outside', x, 2.9, .05, 9.4, 5.8, -1);
      for (let y = 5.9; y < h - .9; y += .5) {
        box(x, y, .22, 9.5, .46, .1, '#9fa4a5', { gloss: .25 });
      }
      box(x, h - .7, .5, 10, 1.2, 1, '#6d7273', { gloss: .2 });
      box(x, 5.6, .24, 9.5, .16, .2, '#2c2e30');
      for (const k of [-4.85, 4.85]) box(x + k, h / 2, .25, .24, h, .5, '#54595b', { gloss: .3 });
    } else {
      decal('neon', x + .2, 6.3, .14, 9.5, 2.06, -1);
      frame('photo', x - 2.6, 8.2, 2.4, 1.75);
      frame('plan', x + 2.6, 8.4, 3, 2.1);
      for (const [X, w, t, n] of [
        [-L * .12 + 2.6, 2.3, 3.1, 'sunset'],
        [L * .31, 2.6, 1.9, 'plan'],
      ]) {
        box(X, t / 2 + .1, .75, w + .2, t + .2, .14, '#ffffff', dark);
        decal(n, X, t / 2 + .1, .83, w, t);
      }
    }
    tube([x + 6, 8.3, .2], [x + 6, 8.3, .55], 1.15, '#8e2219', { gloss: .5, seg: 30 });
    tube([x + 6, 8.3, .55], [x + 6, 8.3, .58], 1, [.92, .88, .78], { seg: 30 });
    box(x + 6, 8.62, .62, .07, .65, .03, '#151515');
    box(x + 6.24, 8.3, .62, .5, .07, .03, '#151515');
    const b = L * .42;
    shadow(b, 1.9, 4, 4, .8);
    tube([b, 0, 1.7], [b, 3.9, 1.7], 1.3, '#274b4b', { gloss: .35, seg: 26 });
    for (const y of [.1, 1.3, 2.6, 3.85]) torus([b, y, 1.7], 1.3, .07, '#223f3f', { axis: 1, gloss: .35 });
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
  const concrete = seed =>
    garagePicture(1024, 1024, (c, w, h) => {
      const q = garageRandom(seed);
      c.fillStyle = '#928d84';
      c.fillRect(0, 0, w, h);
      speckleGarage(c, w, h, 16, seed);
      for (let i = 0; i < 60; i++) {
        const x = q() * w,
          y = q() * h,
          a = 60 + q() * 150,
          b = 40 + q() * 110,
          dk = q() < .55,
          o = .05 + q() * .13;
        for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) glowGarage(c, x + ox, y + oy, a, b, dk ? '50,46,40' : '215,208,194', o);
      }
    });
  const formwork = garagePicture(1024, 1024, (c, w, h) => {
    c.drawImage(concrete(19), 0, 0);
    c.fillStyle = 'rgba(40,36,32,.5)';
    c.fillRect(0, 0, w, 4);
    c.fillRect(0, 0, 4, h);
    c.fillRect(w / 2, 0, 4, h);
    for (const x of [128, 384, 640, 896])
      for (const y of [180, 512, 844]) {
        c.beginPath();
        c.arc(x, y, 11, 0, 7);
        c.fill();
      }
  });
  const pictures = {
    plain: garagePicture(4, 4, c => {
      c.fillStyle = '#fff';
      c.fillRect(0, 0, 4, 4);
    }),
    pine: boards(style.pine, 3, 8),
    oak: boards(style.oak, 5, 3),
    ceil: boards([84, 56, 36], 9, 9),
    concrete: formwork,
    floor: concrete(29),
    art: sheet,
    shadow: garagePicture(128, 128, c => {
      const d = c.createImageData(128, 128);
      for (let y = 0; y < 128; y++)
        for (let x = 0; x < 128; x++) {
          const a = Math.min(1, Math.min(x, 127 - x) / 34),
            b = Math.min(1, Math.min(y, 127 - y) / 34),
            s = a * a * (3 - 2 * a) * b * b * (3 - 2 * b);
          d.data[(y * 128 + x) * 4 + 3] = 255 * s;
        }
      c.putImageData(d, 0, 0);
    }),
  };

  // Warm lamps: position, aim, color, and how wide they open.
  const lamps = [];
  const lamp = (wall, x, y, z, dir, power, cone, color = style.tint) => {
    const L = wall ? face(wall) : (at(cx, (Math.min(...zs) + Math.max(...zs)) / 2, 0, K), lx),
      q = turn([x * L, 0, 0]),
      o = turn([0, 0, z]),
      d = turn(dir);
    lamps.push([(q[0] + o[0]) * K + place.x, y * K, (q[2] + o[2]) * K + place.z, ...d, power * K * K, cone, color]);
  };
  for (const k of [-.2, .2]) lamp(null, k, h - 1, 0, [0, -1, 0], 34, .55);
  lamp('sofa', -.16, h - 1.5, 5, [0, -.66, -.75], 46, .84);
  {
    const L = face('sofa');
    lamp('sofa', -.16 - 6.6 / L, 6.3, 1.2, [0, -1, 0], 17, -1, [1.2, .9, .6]);
  }
  lamp('front', -.12, h - 1.5, 5, [0, -.62, -.78], 48, .84);
  lamp('bike', .12, h - 1.5, 5.5, [0, -.71, -.7], 48, .84);
  if (style.shutter) lamp('bike', .12, 4, .8, [0, -.2, 1], 62, -1, [1.05, 1.08, 1.12]);
  else lamp('bike', .12, 6.3, 1.6, [0, -.3, 1], 10, -1, style.glow);
  for (const k of [-.2, .12]) lamp('car', k, h - 1.5, 11, [0, -.72, -.7], 44, .8);
  const shade = ([x, y, z], n) => {
    const s = [style.fill, style.fill, style.fill];
    for (const [a, b, c, dx, dy, dz, power, cone, color] of lamps) {
      const l = [a - x, b - y, c - z],
        d = Math.hypot(...l),
        u = l.map(v => v / d),
        t = -(u[0] * dx + u[1] * dy + u[2] * dz) / Math.hypot(dx, dy, dz),
        k = cone < 0 ? 1 : Math.max(0, Math.min(1, (t - cone + .25) / .38));
      const a0 =
        (power / (14 * K * K + d * d)) * k * k * (3 - 2 * k) * (Math.max(0, u[0] * n[0] + u[1] * n[1] + u[2] * n[2]) * .85 + .15);
      for (let m = 0; m < 3; m++) s[m] += a0 * color[m];
    }
    return s;
  };
  const floorLightAt = (x, z) => shade([x, 0, z], [0, 1, 0]).map(v => Math.min(1, (1 - Math.exp(-v * 1.28)) * 1.18));
  const floorLight = garagePicture(96, 96, (c, w, h) => {
    const d = c.createImageData(w, h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const level = floorLightAt(X0 + (LX * (x + .5)) / w, Z0 + (LZ * (y + .5)) / h),
          i = (y * w + x) * 4;
        for (let k = 0; k < 3; k++) d.data[i + k] = 255 * level[k];
        d.data[i + 3] = 255;
      }
    c.putImageData(d, 0, 0);
  });

  const program = createReplayCarProgram(
    gl,
    `
    attribute vec3 position;
    attribute vec4 normal;
    attribute vec2 uv;
    attribute vec4 color;
    uniform mat4 view;
    uniform vec4 projection;
    varying vec3 at;
    varying vec3 facing;
    varying vec2 place;
    varying vec3 tone;
    varying float gloss;
    void main() {
      vec4 camera = view * vec4(position, 1.);
      gl_Position = vec4(camera.xy * projection.xy, projection.z * camera.z + projection.w, camera.z);
      at = position;
      facing = normal.xyz;
      gloss = normal.w;
      place = uv;
      tone = color.rgb;
    }
  `,
    `
    precision highp float;
    uniform sampler2D image;
    uniform vec3 eye;
    uniform vec4 lampAt[${lamps.length}];
    uniform vec4 lampAim[${lamps.length}];
    uniform vec3 lampTint[${lamps.length}];
    uniform vec3 tint;
    uniform vec3 ambient;
    uniform float mode;
    varying vec3 at;
    varying vec3 facing;
    varying vec2 place;
    varying vec3 tone;
    varying float gloss;
    void main() {
      vec4 picture = texture2D(image, place);
      // Mode 2 is a soft shadow, mode 1 an unlit picture, and mode 0 a surface under the lamps.
      if (mode > 1.5) { gl_FragColor = vec4(0., 0., 0., picture.a * tone.r * .8); return; }
      if (picture.a < .02) discard;
      vec3 base = picture.rgb / max(picture.a, .001) * tone;
      if (mode > .5) { gl_FragColor = vec4(base, 1.); return; }
      // Negative gloss marks things that shine by themselves.
      if (gloss < -.5) { gl_FragColor = vec4(picture.rgb * tone, picture.a); return; }
      vec3 n = normalize(facing), v = normalize(eye - at);
      if (dot(n, v) < 0.) n = -n;
      vec3 lit = ambient * (.75 + .25 * n.y);
      float shine = 0.;
      for (int i = 0; i < ${lamps.length}; i++) {
        vec3 l = lampAt[i].xyz - at;
        float d = length(l);
        l /= d;
        float cone = lampAim[i].w;
        float inside = cone < 0. ? 1. : smoothstep(0., 1., (dot(-l, lampAim[i].xyz) - cone + .25) / .38);
        float power = lampAt[i].w / (${(14 * K * K).toFixed(2)} + d * d) * inside;
        lit += power * lampTint[i] * (max(dot(n, l), 0.) * .88 + .12);
        shine += power * pow(max(dot(n, normalize(l + v)), 0.), 50.);
      }
      lit *= mix(.5, 1., smoothstep(-.2, 1.6, at.y));
      vec3 paint = pow(base, vec3(2.2));
      float rim = pow(1. - max(dot(n, v), 0.), 4.);
      vec3 color = paint * lit * 1.55 + max(gloss, 0.) * (shine * .9 + rim * .13) * tint + max(-gloss, 0.) * paint * 2.;
      gl_FragColor = vec4(pow(1. - exp(-color * 1.5), vec3(1. / 2.2)), 1.);
    }
  `,
  );
  const release = () => gl.getExtension('WEBGL_lose_context')?.loseContext();
  if (!program) {
    release();
    return null;
  }
  gl.useProgram(program.program);
  gl.uniform3fv(program.at('tint'), style.tint);
  gl.uniform3fv(program.at('ambient'), style.ambient);
  gl.uniform3fv(
    program.at('lampTint'),
    lamps.flatMap(l => l[8]),
  );
  gl.uniform4fv(
    program.at('lampAt'),
    lamps.flatMap(l => [l[0], l[1], l[2], l[6]]),
  );
  gl.uniform4fv(
    program.at('lampAim'),
    lamps.flatMap(l => {
      const d = Math.hypot(l[3], l[4], l[5]);
      return [l[3] / d, l[4] / d, l[5] / d, l[7]];
    }),
  );
  at(0, 0, 0);
  quad('floor', [X0, 0, Z0], [X1, 0, Z0], [X1, 0, Z1], [X0, 0, Z1], [0, 1, 0], [X0 / 9, Z0 / 9, X1 / 9, Z1 / 9]);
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
  const stride = 28,
    values = 12;
  function pack(data) {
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
  let cameraAt, slopeX, slopeY, radiusX, radiusY;
  function visible(batch) {
    const [x,y,z] = cameraAt(batch.x,batch.y,batch.z), r = batch.radius;
    return z+r >= 0 && Math.abs(x) <= slopeX*z + radiusX*r && Math.abs(y) <= slopeY*z + radiusY*r;
  }
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic'),
    parts = {};
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  for (const [name, data] of Object.entries(groups)) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, pack(data), gl.STATIC_DRAW);
    const texture = gl.createTexture(),
      picture = pictures[name];
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    // Only sizes that are powers of two can repeat and shrink smoothly.
    if (picture.width & (picture.width - 1)) {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    } else {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    }
    parts[name] = { buffer, texture, count: data.length / values, batches: data.length > 2304 * values ? batches(data) : null };
    picture.width = picture.height = 0;
  }
  const attributes = [
    ['position', 3, gl.FLOAT, false, 0],
    ['normal', 4, gl.BYTE, true, 12],
    ['uv', 2, gl.FLOAT, false, 16],
    ['color', 4, gl.UNSIGNED_BYTE, true, 24],
  ].map(([name, ...rest]) => [gl.getAttribLocation(program.program, name), ...rest]);
  for (const [location] of attributes) gl.enableVertexAttribArray(location);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  const uniforms = Object.fromEntries(['view', 'projection', 'eye', 'mode'].map(name => [name, program.at(name)]));
  const clear = () => gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  // `skip` leaves out the corners between two places of the part, counted in values.
  function draw(name, mode = 0, skip = null) {
    const part = parts[name];
    if (!part) return;
    gl.uniform1f(uniforms.mode, mode);
    gl.bindTexture(gl.TEXTURE_2D, part.texture);
    gl.bindBuffer(gl.ARRAY_BUFFER, part.buffer);
    for (const [location, size, type, normalized, offset] of attributes)
      gl.vertexAttribPointer(location, size, type, normalized, stride, offset);
    if (part.batches) {
      const cut = skip ? skip[0]/values : Infinity, resume = skip ? skip[1]/values : Infinity;
      let start = 0, end = 0;
      function flush() {
        if (end <= start) return;
        if (start < cut) gl.drawArrays(gl.TRIANGLES, start, Math.min(end,cut)-start);
        if (end > resume) gl.drawArrays(gl.TRIANGLES, Math.max(start,resume), end-Math.max(start,resume));
      }
      for (const batch of part.batches) {
        if (!visible(batch)) continue;
        if (end !== batch.start) { flush(); start = batch.start; }
        end = batch.end;
      }
      flush();
      return;
    }
    if (!skip) return gl.drawArrays(gl.TRIANGLES, 0, part.count);
    const [from, to] = skip.map(place => place / values);
    gl.drawArrays(gl.TRIANGLES, 0, from);
    gl.drawArrays(gl.TRIANGLES, to, part.count - to);
  }
  return {
    room: { left: X0, right: X1, far: Z0, close: Z1, seat, ...places },
    // The car and its smoke take on the color of the lamps but stay brighter than the dark mat.
    lightAt: (x, z) => floorLightAt(x, z).map(level => .55 + .45 * level),
    // Indoors a car mirrors the lamps under the ceiling and little else.
    air: { sky: [.05, .05, .055], horizon: [.20, .19, .18], ground: [.05, .045, .04], lamps: [1.5, 1.42, 1.28], every: 2.8, high: 2.6, sun: .35, ...replayCarFinish },
    // Paint the bare floor first. The filmed course goes on top of it before paintRoom adds the light and furniture.
    paintGround(ctx, camera, focal, near, eye) {
      if (gl.isContextLost()) return false;
      const { width, height } = ctx.canvas;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      cameraAt = camera;
      slopeX = width/(2*focal); slopeY = height/(2*focal);
      radiusX = Math.hypot(1,slopeX); radiusY = Math.hypot(1,slopeY);
      const origin = camera(0, 0, 0),
        axes = [camera(1, 0, 0), camera(0, 1, 0), camera(0, 0, 1)].flatMap(axis => [...axis.map((value, i) => value - origin[i]), 0]),
        far = 160;
      gl.viewport(0, 0, width, height);
      gl.uniformMatrix4fv(uniforms.view, false, [...axes, ...origin, 1]);
      gl.uniform4f(
        uniforms.projection,
        (2 * focal) / width,
        (2 * focal) / height,
        (far + near) / (far - near),
        (-2 * far * near) / (far - near),
      );
      gl.uniform3fv(uniforms.eye, eye);
      clear();
      draw('floor', 1);
      ctx.fillStyle = '#1a120c';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(canvas, 0, 0);
      return true;
    },
    // `flown` leaves out the drone, which is then where the picture is seen from.
    paintRoom(ctx, flown = false) {
      clear();
      draw('light', 1);
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(canvas, 0, 0);
      ctx.restore();
      clear();
      gl.depthMask(false);
      draw('shadow', 2);
      gl.depthMask(true);
      for (const name of ['pine', 'concrete', 'ceil', 'oak', 'plain', 'art', 'screen', 'laptop', 'photos']) draw(name, 0, flown && name === 'plain' ? droneRange : null);
      ctx.drawImage(canvas, 0, 0);
    },
    // Puts a new picture on the monitor's glass. It is as large as the first one.
    // `name` is the screen it goes on: the monitor's, or the laptop's. The photos on the wall are one more.
    showOnScreen(picture, name = 'screen') {
      if (!parts[name] || gl.isContextLost()) return;
      gl.bindTexture(gl.TEXTURE_2D, parts[name].texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    },
    dispose: release,
  };
}
