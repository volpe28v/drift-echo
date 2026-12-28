// The stuff a garage is made of, painted as pictures that repeat without a seam. Each is a square of `size` dots.

function wrapReplayPaint(size, draw) {
  // What reaches over an edge comes in again on the other side.
  for (const x of [-size, 0, size]) for (const y of [-size, 0, size]) draw(x, y);
}

function paintReplayCracks(c, size, random, count, color) {
  for (let n = 0; n < count; n++) {
    let x = random() * size, y = random() * size, way = random() * 6.28;
    const points = [[x, y]];
    for (let i = 0; i < 26; i++) {
      way += (random() - .5) * .9;
      x += Math.cos(way) * size * .014;
      y += Math.sin(way) * size * .014;
      points.push([x, y]);
    }
    wrapReplayPaint(size, (ox, oy) => {
      for (const [shift, tone, width] of [[1.2, 'rgba(255,250,240,.12)', 1.2], [0, color, .7 + random() * .7]]) {
        c.strokeStyle = tone;
        c.lineWidth = width;
        c.beginPath();
        points.forEach(([px, py], i) => c[i ? 'lineTo' : 'moveTo'](px + ox + shift, py + oy + shift));
        c.stroke();
      }
    });
  }
}

// Concrete as it was poured: broad clouds of damp and dry, fine grain, and small holes where air was caught.
function paintReplayConcrete(c, size, seed, { base = '#8f8c86', holes = 240, clouds = 90 } = {}) {
  const random = garageRandom(seed);
  c.fillStyle = base;
  c.fillRect(0, 0, size, size);
  for (let i = 0; i < clouds; i++) {
    const x = random() * size, y = random() * size, a = size * (.03 + random() ** 2 * .22), b = a * (.4 + random() * .8), dark = random() < .55, share = .04 + random() * .1;
    wrapReplayPaint(size, (ox, oy) => {
      if (x + ox + a > 0 && x + ox - a < size && y + oy + b > 0 && y + oy - b < size) glowGarage(c, x + ox, y + oy, a, b, dark ? '38,36,34' : '222,218,208', share);
    });
  }
  speckleGarage(c, size, size, 20, seed + 1);
  for (let i = 0; i < holes; i++) {
    const x = random() * size, y = random() * size, r = .6 + random() ** 3 * 3.4;
    c.fillStyle = 'rgba(255,250,240,.16)';
    c.beginPath(); c.arc(x + .8, y + 1, r, 0, 7); c.fill();
    c.fillStyle = `rgba(28,26,24,${.3 + random() * .4})`;
    c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
  }
}

// A wall cast against boards: panels that each came out a little different, their seams, and the holes of the ties, from
// which years of damp have run down.
function paintReplayFormwork(c, size) {
  const random = garageRandom(23);
  paintReplayConcrete(c, size, 19);
  const wide = size / 2, tall = size / 2;
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    const x = i * wide, y = j * tall, tone = (random() - .5) * .22;
    c.fillStyle = tone < 0 ? `rgba(20,20,22,${-tone})` : `rgba(235,232,224,${tone})`;
    c.fillRect(x, y, wide, tall);
    // The grain that the boards left.
    for (let k = 0; k < 60; k++) {
      c.fillStyle = random() < .5 ? `rgba(30,28,26,${random() * .06})` : `rgba(240,236,228,${random() * .05})`;
      c.fillRect(x, y + random() * tall, wide, 1 + random() * 3);
    }
    const edge = c.createLinearGradient(0, y + tall - 34, 0, y + tall);
    edge.addColorStop(0, 'rgba(20,18,16,0)');
    edge.addColorStop(1, 'rgba(20,18,16,.26)');
    c.fillStyle = edge;
    c.fillRect(x, y + tall - 34, wide, 34);
    for (const [px, py] of [[.16, .22], [.84, .22], [.16, .78], [.84, .78]]) {
      const hx = x + px * wide, hy = y + py * tall, r = size * .0125;
      const run = c.createLinearGradient(0, hy, 0, hy + tall * .5);
      run.addColorStop(0, `rgba(26,22,18,${random() ** 2 * .22})`);
      run.addColorStop(1, 'rgba(26,22,18,0)');
      c.fillStyle = run;
      c.fillRect(hx - r * .5, hy, r * (.6 + random() * .8), Math.min(tall * .5, size - hy));
      c.fillStyle = 'rgba(240,236,228,.3)';
      c.beginPath(); c.arc(hx + 1.5, hy + 2, r * 1.08, 0, 7); c.fill();
      const well = c.createRadialGradient(hx, hy - r * .3, 1, hx, hy, r);
      well.addColorStop(0, '#1b1a19');
      well.addColorStop(1, '#45413c');
      c.fillStyle = well;
      c.beginPath(); c.arc(hx, hy, r, 0, 7); c.fill();
    }
  }
  for (let i = 0; i < 2; i++) {
    c.fillStyle = 'rgba(16,15,14,.72)';
    c.fillRect(0, i * tall, size, 3);
    c.fillRect(i * wide, 0, 3, size);
    c.fillStyle = 'rgba(245,240,230,.2)';
    c.fillRect(0, i * tall + 3, size, 2);
    c.fillRect(i * wide + 3, 0, 2, size);
  }
  paintReplayCracks(c, size, random, 3, 'rgba(22,20,18,.5)');
}

// A garage floor that is worked on: slabs with a cut between them, hairline cracks, oil, and the rubber of tires.
function paintReplaySlab(c, size) {
  const random = garageRandom(31);
  paintReplayConcrete(c, size, 29, { base: '#a19d96', holes: 90, clouds: 120 });
  for (let i = 0; i < 9; i++) {
    const x = random() * size, y = random() * size, r = size * (.006 + random() ** 2 * .035);
    wrapReplayPaint(size, (ox, oy) => {
      glowGarage(c, x + ox, y + oy, r * 2.4, r * 2, '30,26,20', .3);
      glowGarage(c, x + ox, y + oy, r, r * .8, '18,15,12', .5);
    });
  }
  // Rubber was left where a car came in and backed out: two broad tracks, hardly to be seen.
  for (let i = 0; i < 2; i++) {
    const y = (.24 + i * .46) * size, bow = (random() - .5) * size * .1;
    for (const track of [0, .13]) for (let k = 0; k < 6; k++) {
      c.strokeStyle = 'rgba(24,24,26,.016)';
      c.lineWidth = size * (.034 - k * .004);
      c.beginPath();
      c.moveTo(0, y + track * size);
      c.bezierCurveTo(size * .33, y + track * size + bow, size * .66, y + track * size - bow, size, y + track * size);
      c.stroke();
    }
  }
  for (let i = 0; i < 70; i++) {
    const x = random() * size, y = random() * size, way = random() * 6.28, long = size * (.01 + random() * .05);
    c.strokeStyle = random() < .5 ? 'rgba(240,236,228,.13)' : 'rgba(24,22,20,.13)';
    c.lineWidth = .6 + random();
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(way) * long, y + Math.sin(way) * long); c.stroke();
  }
  paintReplayCracks(c, size, random, 3, 'rgba(26,23,20,.34)');
  for (const [x, y, w, h] of [[0, 0, size, 5], [0, 0, 5, size]]) {
    c.fillStyle = 'rgba(18,17,16,.8)';
    c.fillRect(x, y, w, h);
    c.fillStyle = 'rgba(240,236,228,.22)';
    c.fillRect(w > h ? 0 : 5, w > h ? 5 : 0, w > h ? size : 2, w > h ? 2 : size);
  }
}

// Hide, in tones to be laid over a color: pebbled grain, and folds where it was sat on.
function paintReplayLeather(c, size) {
  const random = garageRandom(11);
  c.fillStyle = '#d8d8d8';
  c.fillRect(0, 0, size, size);
  for (let i = 0; i < size * 5; i++) {
    const x = random() * size, y = random() * size, r = 1.2 + random() * 1.6;
    c.fillStyle = `rgba(70,70,70,${.05 + random() * .08})`;
    c.beginPath(); c.arc(x, y + .8, r, 0, 7); c.fill();
    c.fillStyle = `rgba(255,255,255,${.05 + random() * .07})`;
    c.beginPath(); c.arc(x, y - .5, r * .7, 0, 7); c.fill();
  }
  for (let i = 0; i < 12; i++) {
    const x = random() * size, y = random() * size, way = (random() - .5) * 1.1, long = size * (.06 + random() * .2), bow = (random() - .5) * size * .06;
    wrapReplayPaint(size, (ox, oy) => {
      for (const [shift, tone, width] of [[2.2, 'rgba(255,255,255,.1)', 4], [0, 'rgba(24,24,24,.12)', 4]]) {
        c.strokeStyle = tone;
        c.lineWidth = width;
        c.beginPath();
        c.moveTo(x + ox, y + oy + shift);
        c.quadraticCurveTo(x + ox + Math.cos(way) * long / 2, y + oy + shift + bow, x + ox + Math.cos(way) * long, y + oy + shift + Math.sin(way) * long);
        c.stroke();
      }
    });
  }
  for (let i = 0; i < 20; i++) {
    const x = random() * size, y = random() * size, r = size * (.05 + random() * .16);
    wrapReplayPaint(size, (ox, oy) => glowGarage(c, x + ox, y + oy, r, r, random() < .5 ? '60,60,60' : '255,255,255', .12));
  }
}

// Metal that was handled: brushed along its length, with scratches across.
function paintReplaySteel(c, size) {
  const random = garageRandom(13);
  c.fillStyle = '#d2d2d2';
  c.fillRect(0, 0, size, size);
  for (let i = 0; i < size; i++) {
    c.fillStyle = random() < .5 ? `rgba(40,40,44,${random() * .16})` : `rgba(255,255,255,${random() * .2})`;
    c.fillRect(random() * size, 0, 1, size);
  }
  for (let i = 0; i < 18; i++) {
    c.strokeStyle = `rgba(40,36,30,${.1 + random() * .2})`;
    c.lineWidth = .6;
    const x = random() * size, y = random() * size;
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + (random() - .5) * size * .3, y + random() * size * .2); c.stroke();
  }
}

// The tread of a tire around, its walls beyond: the picture runs across the tire from wall to wall.
function paintReplayTire(c, size) {
  c.fillStyle = '#8c8c8c';
  c.fillRect(0, 0, size, size);
  speckleGarage(c, size, size, 26, 5);
  c.fillStyle = 'rgba(0,0,0,.72)';
  for (const y of [.36, .455, .545, .64]) c.fillRect(0, (y - .012) * size, size, size * .024);
  for (let i = 0; i < 8; i++) {
    const x = i / 8 * size;
    for (const [from, to, lean] of [[.25, .36, 1], [.375, .455, .6], [.555, .64, -.6], [.64, .75, -1]]) {
      c.beginPath();
      c.moveTo(x, from * size); c.lineTo(x + size * .03, from * size);
      c.lineTo(x + size * (.03 + lean * .05), to * size); c.lineTo(x + size * lean * .05, to * size);
      c.fill();
    }
  }
  // Raised rings on the walls, worn pale.
  for (const y of [.06, .16, .84, .94]) {
    c.fillStyle = 'rgba(255,255,255,.16)';
    c.fillRect(0, y * size, size, 3);
    c.fillStyle = 'rgba(0,0,0,.3)';
    c.fillRect(0, y * size + 3, size, 3);
  }
}

// What years of use leave on painted things. White at its corner, for what is to stay clean.
function paintReplayWear(c, size) {
  const random = garageRandom(17);
  c.fillStyle = '#fff';
  c.fillRect(0, 0, size, size);
  for (let i = 0; i < 30; i++) glowGarage(c, (.2 + random() * .8) * size, (.2 + random() * .8) * size, size * (.04 + random() * .14), size * (.03 + random() * .1), '60,54,46', .03 + random() * .06);
  for (let i = 0; i < 40; i++) {
    c.strokeStyle = random() < .6 ? 'rgba(70,64,56,.2)' : 'rgba(255,255,255,.5)';
    c.lineWidth = .7;
    const x = (.1 + random() * .9) * size, y = (.1 + random() * .9) * size;
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + (random() - .5) * size * .2, y + (random() - .5) * size * .12); c.stroke();
  }
  c.fillStyle = '#fff';
  c.fillRect(0, 0, size * .04, size * .04);
}

// A screen of upright walnut slats with dark between them.
function paintReplaySlats(c, size) {
  const random = garageRandom(37), count = 16, step = size / count, wide = step * .66;
  c.fillStyle = '#0d0a08';
  c.fillRect(0, 0, size, size);
  for (let i = 0; i < count; i++) {
    const x = i * step, tone = .84 + random() * .32, shade = c.createLinearGradient(x, 0, x + wide, 0);
    for (const [at, part] of [[0, .55], [.12, 1.1], [.8, .95], [1, .45]]) shade.addColorStop(at, `rgb(${[118, 84, 60].map(v => Math.round(v * tone * part)).join()})`);
    c.fillStyle = shade;
    c.fillRect(x, 0, wide, size);
    for (let k = 0; k < 9; k++) {
      c.fillStyle = random() < .6 ? `rgba(40,20,8,${.08 + random() * .2})` : `rgba(220,170,120,${random() * .1})`;
      c.fillRect(x + 1 + random() * (wide - 3), 0, .8 + random() * 1.4, size);
    }
  }
}

// Broad boards that were walked on or weathered for years, running up the picture: grain that bends around knots, gaps
// between them, and with `joints` the ends where one board meets the next, held by nails.
function paintReplayPlanks(c, size, { seed = 3, count = 6, base = [128, 88, 56], vary = 34, joints = false, worn = .1 } = {}) {
  const random = garageRandom(seed), wide = size / count;
  for (let i = 0; i < count; i++) {
    const cut = joints ? random() * size : 0;
    for (const part of joints ? [0, 1] : [0]) {
      const from = joints && part ? cut : 0, to = joints && !part ? cut : size, tone = (random() - .5) * vary, x0 = i * wide;
      c.save();
      c.beginPath(); c.rect(x0, from, wide, to - from); c.clip();
      c.fillStyle = `rgb(${base.map((v, k) => Math.round(v + tone * (1 - k * .15))).join()})`;
      c.fillRect(x0, from, wide, to - from);
      const knots = Array.from({ length: random() < .6 ? 1 : 2 }, () => [x0 + wide * (.2 + random() * .6), random() * size, 4 + random() * 7]);
      for (let k = 0; k < 46; k++) {
        const x = x0 + random() * wide;
        c.strokeStyle = random() < .72 ? `rgba(48,26,12,${.06 + random() * .2})` : `rgba(240,206,160,${.04 + random() * .1})`;
        c.lineWidth = .6 + random() * 2;
        c.beginPath();
        for (let y = 0; y <= size; y += size / 32) {
          // A repeat has no seam where the grain comes back to where it began.
          let at = x + Math.sin(y / size * 2 * Math.PI + k) * 3;
          for (const [kx, ky, r] of knots) { const near = Math.exp(-(((y - ky) / (r * 4)) ** 2)); at += Math.sign(x - kx || 1) * near * r * Math.exp(-Math.abs(x - kx) / (r * 2.4)) * 1.5; }
          c[y ? 'lineTo' : 'moveTo'](at, y);
        }
        c.stroke();
      }
      for (const [kx, ky, r] of knots) for (const [share, alpha] of [[1, .35], [.7, .45], [.4, .7]]) {
        c.fillStyle = `rgba(44,22,10,${alpha})`;
        c.beginPath(); c.ellipse(kx, ky, r * share * .72, r * share, 0, 0, 7); c.fill();
      }
      c.restore();
      if (joints) {
        c.fillStyle = 'rgba(14,8,4,.8)';
        c.fillRect(x0, cut - 1.5, wide, 3);
        for (const side of [-1, 1]) for (const across of [.2, .8]) {
          c.fillStyle = 'rgba(20,16,14,.75)';
          c.beginPath(); c.arc(x0 + wide * across, cut + side * size * .016, size * .0028, 0, 7); c.fill();
        }
      }
    }
    const x = i * wide;
    c.fillStyle = 'rgba(12,7,4,.82)';
    c.fillRect(x, 0, size * .004, size);
    c.fillStyle = 'rgba(255,226,184,.16)';
    c.fillRect(x + size * .004, 0, size * .002, size);
  }
  for (let i = 0; i < 26; i++) {
    const x = random() * size, y = random() * size, r = size * (.05 + random() * .2);
    wrapReplayPaint(size, (ox, oy) => glowGarage(c, x + ox, y + oy, r * .7, r, random() < .5 ? '30,18,10' : '226,204,172', worn));
  }
  speckleGarage(c, size, size, 14, seed + 1);
}

// The land outside in the last hour of sun: hazy hills, trees against the light, and a field that has caught it.
// `sun` is where its glow stands, in shares of the picture.
function paintReplayEvening(c, w, h, sun) {
  const random = garageRandom(8), sky = c.createLinearGradient(0, 0, 0, h * .8);
  for (const [at, color] of [[0, '#8fa3b8'], [.4, '#d9c3a2'], [.72, '#ffd28a'], [1, '#ffe2ac']]) sky.addColorStop(at, color);
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) glowGarage(c, random() * w, h * (.08 + random() * .46), w * (.03 + random() * .1), h * (.006 + random() * .018), random() < .5 ? '255,214,160' : '196,150,140', .5);
  glowGarage(c, w * sun[0], h * sun[1], w * .3, h * .8, '255,226,150', .9);
  glowGarage(c, w * sun[0], h * sun[1], w * .05, h * .1, '255,252,232', 1);
  for (const [level, tall, color] of [[.7, .1, '#c99a68'], [.76, .07, '#a87c4e'], [.82, .05, '#7f6238']]) {
    const a = random() * 6, b = random() * 6;
    c.fillStyle = color;
    c.beginPath(); c.moveTo(0, h);
    for (let x = 0; x <= w; x += 4) c.lineTo(x, h * (level - tall * (.5 + .3 * Math.sin(x / w * 11 + a) + .2 * Math.sin(x / w * 27 + b))));
    c.lineTo(w, h); c.fill();
  }
  const field = c.createLinearGradient(0, h * .82, 0, h);
  field.addColorStop(0, '#e0b25e');
  field.addColorStop(1, '#a98445');
  c.fillStyle = field;
  c.fillRect(0, h * .84, w, h * .16);
  // A hedge far off, then trees in loose groups: leaves by the hundred, dark in the heart and lit through at the edges.
  const leaves = (x, y, wide, tall, count) => {
    for (let k = 0; k < count; k++) {
      const a = random() * 6.28, far = Math.sqrt(random()), out = far * (.5 - Math.cos(a - .9) * .5), warm = Math.round(out * 110);
      c.fillStyle = `rgba(${74 + warm},${66 + Math.round(warm * .74)},${34 + Math.round(warm * .22)},.62)`;
      c.beginPath(); c.arc(x + Math.cos(a) * far * wide, y + Math.sin(a) * far * tall * (1 - .3 * Math.sin(a)), 1 + random() * 2.4, 0, 7); c.fill();
    }
  };
  for (let x = 0; x < w; x += 9) leaves(x, h * .845, 9, h * (.014 + random() * .014), 16);
  for (let i = 0; i < 44; i++) {
    const x = ((i * .618) % 1) * w, tall = h * (.07 + random() ** 1.6 * .24), y = h * .87;
    c.fillStyle = '#4b3d28';
    c.fillRect(x - tall * .025, y - tall * .5, Math.max(1, tall * .05), tall * .5);
    for (let k = 0; k < 4; k++) leaves(x + (random() - .5) * tall * .4, y - tall * (.5 + random() * .34), tall * .24, tall * .2, 70);
  }
}

// A flat-woven rug in madder, indigo and undyed wool: stepped diamonds between bands.
function paintReplayKilim(c, w, h) {
  const random = garageRandom(4), step = 10, colors = ['#5e2c24', '#2b323a', '#b3a386', '#7f5a38'];
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
    const u = x / w * 6, side = Math.min(x, w - x), away = Math.abs(u % 1 - .5) * 2 + Math.abs(y / h - .5) * 2.6;
    const color = side < 60 ? (Math.floor(y / 30) % 2 ? 1 : 2) : y < 40 || y > h - 50 ? 1 : away < .3 ? 2 : away < .55 ? 1 : away < .8 ? 3 : away < .95 ? 2 : 0;
    c.fillStyle = colors[color];
    c.fillRect(x, y, step, step);
    c.fillStyle = `rgba(${random() < .5 ? '20,12,8' : '240,220,190'},${random() * .16})`;
    c.fillRect(x, y, step, step);
  }
  for (let y = 0; y < h; y += 4) { c.fillStyle = 'rgba(16,10,8,.2)'; c.fillRect(0, y, w, 1.4); }
}

// Embers and flames behind the glass of a stove.
function paintReplayFire(c, w, h) {
  const random = garageRandom(6);
  c.fillStyle = '#1a0703';
  c.fillRect(0, 0, w, h);
  glowGarage(c, w / 2, h * .85, w * .6, h * .8, '255,96,18', .9);
  for (let i = 0; i < 34; i++) {
    const x = w * (.14 + random() * .72), tall = h * (.25 + random() * .55) * (1 - Math.abs(x / w - .5)), wide = 10 + random() * 24, bend = (random() - .5) * 60;
    const flame = c.createLinearGradient(0, h * .86, 0, h * .86 - tall);
    for (const [at, color] of [[0, 'rgba(255,240,180,.5)'], [.4, 'rgba(255,170,50,.42)'], [1, 'rgba(255,70,10,0)']]) flame.addColorStop(at, color);
    c.fillStyle = flame;
    c.beginPath(); c.moveTo(x - wide, h * .86); c.quadraticCurveTo(x - wide, h * .86 - tall * .5, x + bend, h * .86 - tall); c.quadraticCurveTo(x + wide, h * .86 - tall * .4, x + wide, h * .86); c.fill();
  }
  for (const [x, y, long, lean] of [[.3, .88, .4, -.1], [.68, .9, .42, .12], [.5, .78, .44, .04]]) {
    c.save(); c.translate(w * x, h * y); c.rotate(lean);
    c.fillStyle = '#2a0f06'; c.fillRect(-w * long / 2, -15, w * long, 30);
    for (let i = 0; i < 26; i++) { c.fillStyle = `rgba(255,${90 + Math.round(random() * 90)},20,${random() * .7})`; c.fillRect((random() - .5) * w * long, -14 + random() * 26, 6 + random() * 18, 2 + random() * 4); }
    c.restore();
  }
}

// The end of a sawn log: rings around its heart, cracks that run in from the bark.
function paintReplayRings(c, w, h) {
  const random = garageRandom(14);
  c.fillStyle = '#4a3322';
  c.fillRect(0, 0, w, h);
  for (let r = w * .47, i = 0; r > 2; r -= 2.6 + random() * 4, i++) {
    c.fillStyle = i % 2 ? '#c99d66' : `rgb(${168 + Math.round(random() * 24)},${122 + Math.round(random() * 14)},74)`;
    c.beginPath(); c.ellipse(w * .5 - (w * .47 - r) * .06, h * .5, r, r * .97, .3, 0, 7); c.fill();
  }
  for (let i = 0; i < 7; i++) {
    const a = random() * 6.28, from = .08 + random() * .16;
    c.strokeStyle = 'rgba(58,32,14,.7)';
    c.lineWidth = 1.2 + random() * 1.6;
    c.beginPath(); c.moveTo(w * (.5 + Math.cos(a) * from), h * (.5 + Math.sin(a) * from)); c.lineTo(w * (.5 + Math.cos(a + .06) * .45), h * (.5 + Math.sin(a + .06) * .45)); c.stroke();
  }
}
