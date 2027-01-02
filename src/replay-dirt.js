// A rally stage late in the day, laid along the line that was driven: gravel and earth through a wood in autumn, with
// the ruts where the car really ran and the banks it threw up outside its bends. The sun stands low, so that the
// trees lay long shadows over the road and the dust is lit through.

// Toward the sun, and how far a shadow falls for each length that throws it.
const replayDirtSun = [-.62, .36, -.70], replayDirtShade = Math.hypot(replayDirtSun[0], replayDirtSun[2]) / replayDirtSun[1];

const replayDirtLook = `
  const vec3 sun = vec3(-.619, .359, -.699);
  // The air between is gold toward the sun and blue away from it.
  vec3 veil(vec3 way) {
    float toward = max(dot(normalize(vec3(way.x, 0., way.z) + 1e-4), normalize(vec3(sun.x, 0., sun.z))), 0.);
    return mix(vec3(.36, .44, .56), vec3(1.05, .72, .42), toward * toward * .85);
  }
  vec3 sky(vec3 way) {
    float up = max(way.y, 0.), toward = max(dot(way, sun), 0.);
    vec3 color = mix(veil(way) * 1.05, vec3(.075, .19, .47), smoothstep(0., .62, pow(up, .75)));
    vec2 over = way.xz / (up + .12) * .085;
    vec4 broad = texture2D(grain, over), small = texture2D(grain, over * 3.3 + .4);
    float cloud = broad.b * .62 + small.g * .3 + small.r * .08;
    // Each cloud is bright at the rim turned to the sun, and grey-blue where it is thick.
    float toSun = texture2D(grain, over + sun.xz * .012).b * .62 + small.g * .3 + small.r * .08;
    float thick = smoothstep(.49, .7, cloud), rim = clamp((cloud - toSun) * 9. + .5, 0., 1.);
    vec3 body = mix(vec3(.40, .42, .52), vec3(1.35, 1.02, .74), rim * (.55 + .45 * toward));
    color = mix(color, body, thick * .88 * smoothstep(.015, .16, up));
    color += vec3(1.3, .72, .30) * pow(toward, 9.) * .42 + vec3(1.5, 1.1, .7) * pow(toward, 90.) * .7;
    color += vec3(7., 5.6, 3.8) * smoothstep(.9988, .9994, toward) * (1. - thick * .7);
    return color;
  }
  vec3 hazed(vec3 light, vec3 way, float far) { return mix(light, veil(way), 1. - exp(-far * .0062)); }
  //GROUND
  vec4 ground(vec3 at) {
    vec2 p = at.xz;
    vec3 way = at - eye;
    float far = length(way);
    way /= far;
    vec4 m = texture2D(map, (p - bounds.xy) * bounds.zw);
    vec4 fine = texture2D(grain, p * 1.13), tiny = texture2D(grain, p * 3.7 + .2), mid = texture2D(grain, p * .163 + .31);
    vec4 wide = texture2D(grain, p * .031 + .7), part = texture2D(grain, p * .43 + .13);
    // Near the eye the grains themselves show. Far off they are too small to.
    float close = 1. - smoothstep(3., 14., far), closer = 1. - smoothstep(1., 5., far);
    float inside = (m.r - .5) * 1.4;
    // The road has a rough edge: the grass has grown in here and the gravel been thrown far out there.
    float ragged = (mid.g - .5) * .34 + (part.b - .5) * .28 + (part.g - .5) * .22 + (fine.r - .5) * .2 * close;
    float onRoad = smoothstep(-.10, .06, inside + ragged);
    // Loose gravel lies pale at the sides and in the middle. Where the wheels ran the earth is packed dark.
    vec3 loose = mix(vec3(.23, .155, .100), vec3(.44, .335, .235), mid.b * .5 + wide.g * .35 + part.g * .15);
    float rut = min(1., m.g * 1.5) * (.7 + .4 * mid.g);
    vec3 packed_ = mix(vec3(.105, .068, .043), vec3(.18, .122, .080), part.g);
    vec3 earth = mix(loose, packed_, min(1., rut));
    // The ground is lit as if it were as rough as it looks: a step toward the sun tells which way it leans.
    vec2 toward = -sun.xz * .016;
    float lean = (fine.r - texture2D(grain, p * 1.13 + toward * 1.13).r) * close * .5 + (tiny.r - texture2D(grain, (p + toward * .3) * 3.7 + .2).r) * closer * .5;
    lean += (texture2D(map, (p - bounds.xy + toward * 2.4) * bounds.zw).g - m.g) * 1.5;
    float stones = smoothstep(.5, .85, fine.a) * (1. - rut * .8) * close + smoothstep(.55, .9, tiny.a) * closer * .6;
    earth = mix(earth, vec3(.60, .52, .43) * (.75 + .5 * tiny.g), stones * .55);
    vec3 grass = mix(vec3(.050, .072, .022), vec3(.155, .150, .058), mid.g * .55 + wide.b * .5);
    grass = mix(grass, vec3(.27, .195, .095), smoothstep(.5, .78, wide.g * .6 + part.b * .4) * .8);
    grass *= .55 + .9 * mix(.5, fine.g * .6 + tiny.r * .4, close);
    // Leaves have fallen on the grass, and blown to the edge of the road.
    float leaf = smoothstep(.45, .8, tiny.a) * closer + smoothstep(.45, .8, fine.a) * close * .7;
    grass = mix(grass, mix(vec3(.62, .22, .04), vec3(.72, .46, .07), part.r), leaf * .75);
    float verge = onRoad * (1. - onRoad) * 4.;
    vec3 color = mix(grass, earth, onRoad) * (1. - .42 * verge);
    float lit = m.b < .002 ? 1. : 1. - m.b;
    // Water stands in the deepest ruts and shows the sky.
    vec3 light = color * (vec3(.30, .37, .52) + vec3(2.05, 1.42, .80) * lit * clamp(.62 + lean * 2.4, .1, 1.5));
    float puddle = smoothstep(.63, .70, wide.b * .45 + mid.b * .55 + rut * .05) * smoothstep(.1, .34, inside);
    float grazing = pow(1. + way.y, 4.);
    vec3 sheen = sky(normalize(vec3(way.x, max(-way.y, .02) + (part.g - .5) * .05, way.z)));
    light = mix(light, mix(vec3(.060, .043, .028), min(sheen, vec3(1.25, 1.05, .85)), .10 + .62 * grazing), puddle * .9);
    // Dry grass shines where one looks toward the sun through it.
    light += (1. - onRoad) * vec3(.5, .34, .1) * pow(max(dot(way, sun * vec3(1., -.2, 1.)), 0.), 6.) * lit * .5;
    return vec4(film(hazed(light, way, far)), 1.);
  }
`;

// The pictures that what stands about the stage is dressed in, on one sheet of 1024.
function paintReplayDirtSheet() {
  const size = 1024, canvas = Object.assign(document.createElement('canvas'), { width: size, height: size }), pen = canvas.getContext('2d');
  const random = garageRandom(29), parts = {};
  const part = (name, x, y, w, h, draw) => {
    pen.save();
    pen.beginPath();
    pen.rect(x, y, w, h);
    pen.clip();
    pen.translate(x, y);
    draw(w, h);
    pen.restore();
    parts[name] = [(x + 2) / size, (y + 2) / size, (x + w - 2) / size, (y + h - 2) / size];
  };
  // Leaves in clumps, lit from the upper left and dark within.
  const clump = (x, y, r, hue, spread, amount) => {
    for (let i = 0; i < amount; i++) {
      const turn = random() * Math.PI * 2, out = Math.sqrt(random()) * r, dx = Math.cos(turn) * out, dy = Math.sin(turn) * out;
      const bright = 20 + 26 * (.5 - (dx + dy * 1.5) / r / 3.4) + random() * 14;
      pen.fillStyle = `hsl(${hue + (random() - .5) * spread},${44 + random() * 20}%,${bright * .86}%)`;
      pen.beginPath();
      pen.ellipse(x + dx, y + dy, 2.6 + random() * 3.4, 1.8 + random() * 2.2, random() * 3, 0, Math.PI * 2);
      pen.fill();
    }
  };
  // Birches and maples in the colors of autumn.
  [[42, 18], [24, 18], [70, 30]].forEach(([hue, spread], n) => part(`tree${n}`, n * 192, 0, 192, 320, (w, h) => {
    const trunk = n === 0 ? '#c9c2b2' : '#4a3626';
    pen.strokeStyle = trunk;
    pen.lineCap = 'round';
    pen.lineWidth = 9;
    pen.beginPath();
    pen.moveTo(w / 2, h);
    pen.quadraticCurveTo(w / 2 + 6, h * .6, w / 2 - 2, h * .2);
    pen.stroke();
    for (let i = 0; i < 9; i++) {
      const y = h * (.3 + i * .045), way = i % 2 ? 1 : -1;
      pen.lineWidth = 4 - i * .25;
      pen.beginPath();
      pen.moveTo(w / 2, y + 26);
      pen.lineTo(w / 2 + way * (26 + random() * 34), y - 8 - random() * 16);
      pen.stroke();
    }
    if (n === 0) for (let i = 0; i < 22; i++) { pen.fillStyle = '#2c2620'; pen.fillRect(w / 2 - 4 + random() * 5, h * (.55 + random() * .44), 3 + random() * 4, 2); }
    for (let i = 0; i < 26; i++) {
      const up = random(), half = w * .40 * Math.sin(Math.PI * (.16 + up * .8));
      clump(w / 2 + (random() - .5) * 2 * half * .8, 26 + (1 - up) * h * .56, 17 + random() * 15, hue, spread, 78);
    }
  }));
  // Firs, dark among them.
  [0, 1].forEach(n => part(`fir${n}`, 576 + n * 160, 0, 160, 320, (w, h) => {
    pen.fillStyle = '#33261b';
    pen.fillRect(w / 2 - 4, h * .8, 8, h * .2);
    for (let row = 0; row < 26; row++) {
      const y = 8 + row / 26 * h * .87, half = 5 + row / 26 * w * .43 * (.86 + .14 * Math.sin(row * 2.4));
      for (let i = 0; i < 12 + row * 2.4; i++) {
        const dx = (random() * 2 - 1) * half, bright = 12 + 13 * (.5 - dx / half / 2) + random() * 9;
        pen.strokeStyle = `hsl(${104 + random() * 34 + n * 10},${26 + random() * 16}%,${bright}%)`;
        pen.lineWidth = 2.4;
        pen.beginPath();
        pen.moveTo(w / 2 + dx * .5, y);
        pen.lineTo(w / 2 + dx, y + 9 + Math.abs(dx) * .22 + random() * 5);
        pen.stroke();
      }
    }
  }));
  part('grass', 896, 0, 128, 64, (w, h) => {
    for (let i = 0; i < 120; i++) {
      const x = 14 + random() * (w - 28), tall = h * (.45 + random() * .52), bend = (random() - .5) * 26;
      pen.strokeStyle = `hsl(${40 + random() * 38},${28 + random() * 18}%,${18 + random() * 26}%)`;
      pen.lineWidth = 2.2;
      pen.beginPath();
      pen.moveTo(x, h);
      pen.quadraticCurveTo(x, h - tall * .6, x + bend, h - tall);
      pen.stroke();
    }
  });
  part('bush', 896, 64, 128, 96, (w, h) => { for (let i = 0; i < 12; i++) clump(20 + random() * (w - 40), h * .42 + random() * h * .42, 15, [24, 48, 84][i % 3], 22, 70); });
  part('rock', 896, 160, 96, 64, (w, h) => {
    pen.fillStyle = '#6e6458';
    pen.beginPath();
    pen.moveTo(6, h); pen.lineTo(14, h * .45); pen.lineTo(36, h * .12); pen.lineTo(64, h * .2); pen.lineTo(86, h * .55); pen.lineTo(91, h);
    pen.fill();
    pen.fillStyle = '#a89a86';
    pen.beginPath();
    pen.moveTo(14, h * .45); pen.lineTo(36, h * .12); pen.lineTo(46, h * .5); pen.lineTo(22, h * .8);
    pen.fill();
    pen.fillStyle = '#4a4239';
    pen.beginPath();
    pen.moveTo(64, h * .2); pen.lineTo(86, h * .55); pen.lineTo(91, h); pen.lineTo(56, h);
    pen.fill();
  });
  part('plain', 992, 160, 32, 32, (w, h) => { pen.fillStyle = '#fff'; pen.fillRect(0, 0, w, h); });
  part('tape', 896, 224, 128, 16, (w, h) => { for (let i = 0; i < 8; i++) { pen.fillStyle = i % 2 ? '#f4f0e6' : '#d8261c'; pen.fillRect(i * 16, 0, 17, h); } });
  part('bale', 896, 240, 128, 64, (w, h) => {
    pen.fillStyle = '#b58c42';
    pen.fillRect(0, 0, w, h);
    for (let i = 0; i < 520; i++) {
      pen.strokeStyle = `hsl(${38 + random() * 12},${46 + random() * 20}%,${36 + random() * 34}%)`;
      pen.beginPath();
      const x = random() * w, y = random() * h;
      pen.moveTo(x, y);
      pen.lineTo(x + (random() - .5) * 22, y + (random() - .5) * 8);
      pen.stroke();
    }
    pen.fillStyle = '#6b4a1c';
    pen.fillRect(30, 0, 3, h);
    pen.fillRect(94, 0, 3, h);
  });
  const word = (text, w, h, height, fill) => {
    pen.font = `italic 900 ${height}px "Arial Black", "Helvetica Neue", Arial, sans-serif`;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.fillStyle = fill;
    pen.fillText(text, w / 2, h / 2 + 3, w - 60);
  };
  part('arch', 0, 320, 512, 96, (w, h) => {
    pen.fillStyle = '#d9401f';
    pen.fillRect(0, 0, w, h);
    pen.fillStyle = '#f6efe0';
    pen.fillRect(0, h - 12, w, 12);
    word('DRIFT ECHO RALLY', w, h - 10, 58, '#fff6e2');
  });
  [['GRAVEL HEARTS', '#123c5a', '#f2f4f0'], ['ECHO TIRE', '#f0c01a', '#1a150a'], ['FULL SEND STAGE', '#f2eee2', '#a82a18']].forEach(([text, back, ink], i) => part(`banner${i}`, 0, 416 + i * 64, 512, 64, (w, h) => {
    pen.fillStyle = back;
    pen.fillRect(0, 0, w, h);
    word(text, w, h, 46, ink);
  }));
  replayLogoBoards.forEach((board, i) => part(`logos${i}`, i % 2 * 512, 800 + Math.floor(i / 2) * 64, 512, 64, (w, h) => paintReplayLogoBoard(pen, w, h, board)));
  part('arrow', 512, 320, 96, 96, (w, h) => {
    pen.fillStyle = '#f2c316';
    pen.fillRect(0, 0, w, h);
    pen.strokeStyle = '#14120e';
    pen.lineWidth = 17;
    for (const x of [16, 50]) { pen.beginPath(); pen.moveTo(x, 12); pen.lineTo(x + 30, h / 2); pen.lineTo(x, h - 12); pen.stroke(); }
  });
  // The people at the side of the stage.
  for (let n = 0; n < 4; n++) part(`person${n}`, 512 + n * 64, 416, 64, 160, (w, h) => {
    const coat = ['#b8322a', '#28507c', '#d9942a', '#3c6b46'][n], x = w / 2;
    pen.fillStyle = ['#2a2c38', '#4a3c2e', '#24303c', '#3a3330'][n];
    pen.fillRect(x - 11, h * .52, 9, h * .48);
    pen.fillRect(x + 2, h * .52, 9, h * .48);
    pen.fillStyle = coat;
    pen.beginPath();
    pen.moveTo(x - 15, h * .22); pen.lineTo(x + 15, h * .22); pen.lineTo(x + 14, h * .58); pen.lineTo(x - 14, h * .58);
    pen.fill();
    pen.strokeStyle = coat;
    pen.lineWidth = 8;
    pen.lineCap = 'round';
    for (const side of [-1, 1]) {
      const raised = (n + (side > 0 ? 1 : 0)) % 3 === 0;
      pen.beginPath();
      pen.moveTo(x + side * 14, h * .26);
      pen.lineTo(x + side * 22, h * (raised ? .14 : .4));
      pen.lineTo(x + side * (raised ? 19 : 14), h * (raised ? .03 : .48));
      pen.stroke();
    }
    pen.fillStyle = '#d8a47e';
    pen.beginPath();
    pen.arc(x, h * .13, 11, 0, Math.PI * 2);
    pen.fill();
    pen.fillStyle = ['#e8e0cc', '#1c1a18', '#b8322a', '#d9942a'][n];
    pen.beginPath();
    pen.arc(x, h * .115, 11.6, Math.PI, 0);
    pen.fill();
  });
  // The wood where it is too far off to tell its trees apart. It goes round without a seam.
  part('wood', 0, 640, 1024, 160, (w, h) => {
    for (let layer = 0; layer < 3; layer++) for (let n = 0; n < 150; n++) {
      const x = random() * w, tall = h * ([.78, .6, .42][layer] + random() * .2), fir = random() < .5, dim = [.62, .8, 1][layer];
      const color = fir ? `hsl(${110 + random() * 30},26%,${(12 + random() * 10) * dim + 5}%)` : `hsl(${22 + random() * 38},${48 + random() * 20}%,${(24 + random() * 18) * dim}%)`;
      pen.fillStyle = color;
      for (const shift of [-w, 0, w]) {
        pen.beginPath();
        if (fir) { pen.moveTo(x + shift, h - tall); pen.lineTo(x + shift + tall * .2, h); pen.lineTo(x + shift - tall * .2, h); }
        else pen.ellipse(x + shift, h - tall * .58, tall * .24, tall * .42, 0, 0, Math.PI * 2);
        pen.fill();
      }
    }
    pen.fillStyle = '#2c2412';
    pen.fillRect(0, h - 18, w, 18);
  });
  parts.wood[0] = 0;
  parts.wood[2] = 1;
  return { canvas, parts };
}

// Earth and turf for what rises from the ground. It repeats without a seam.
function paintReplayEarth(low, high, seed) {
  const grain = replayGrain(256, seed), { pixels } = grain;
  for (let i = 0; i < pixels.length; i += 4) {
    const level = (pixels[i] * .45 + pixels[i + 1] * .35 + pixels[i + 2] * .2) / 255;
    for (let k = 0; k < 3; k++) pixels[i + k] = low[k] + (high[k] - low[k]) * Math.max(0, Math.min(1, (level - .25) * 2));
    pixels[i + 3] = 255;
  }
  return grain;
}

function createReplayDirt(course) {
  const road = typeof document === 'undefined' ? null : replayRoadLine(course, .125);
  if (!road) return null;
  const { line, closed, step } = road, count = line.length, shape = replayRoadShape(road), { sides, edge, halves } = shape;
  const last = closed ? count : count - 1, next = i => (i + 1) % count, random = garageRandom(67);
  const halfAt = (i, side) => halves[side < 0 ? 0 : 1][i], bends = replayRoadBends(road), show = replayShowPlaces(course, road);
  const [sunX, sunY, sunZ] = replayDirtSun, room = replayRoomAround(course);
  const midX = (room.left + room.right) / 2, midZ = (room.far + room.close) / 2, span = Math.max(room.right - room.left, room.close - room.far) / 2;
  const clear = replayRoadMap(road, shape, () => {}, 3), free = replayRoomFor(course, clear);
  const { canvas: sheet, parts } = paintReplayDirtSheet(), mesh = createReplayMesh(), blockers = [], shadows = [];

  // What the sun does to a side that faces some way. The rest is the light of the sky.
  const sunOn = (tint = [1, 1, 1], more = 1) => (x, y, z, nx = 0, ny = 1, nz = 0) => {
    const facing = Math.max(0, nx * sunX + ny * sunY + nz * sunZ), sky = .75 + .25 * ny;
    return [(.32 * sky + 1.95 * facing) * tint[0] * more, (.38 * sky + 1.36 * facing) * tint[1] * more, (.50 * sky + .80 * facing) * tint[2] * more];
  };
  const even = (level, tint = [1, 1, 1]) => () => [1.18 * level * tint[0], .98 * level * tint[1], .78 * level * tint[2]];
  // A flat picture that stands on the ground. Two that cross make a tree that is one from every side.
  const card = (name, x, z, yaw, wide, high, light, low = 0) => {
    const dx = Math.cos(yaw) * wide / 2, dz = Math.sin(yaw) * wide / 2;
    mesh.quad('sheet', [[x - dx, low, z - dz], [x + dx, low, z + dz], [x + dx, low + high, z + dz], [x - dx, low + high, z - dz]], parts[name], light);
  };
  const strip = (name, a, b, low, high, from, to, light) => {
    const [u0, v0, u1, v1] = parts[name];
    mesh.quad('sheet', [[a[0], low, a[1]], [b[0], low, b[1]], [b[0], high, b[1]], [a[0], high, a[1]]], [u0 + (u1 - u0) * from, v0, u0 + (u1 - u0) * to, v1], light);
  };
  // Where names are written: the corners of each cloth, and the way it looks.
  const boards = [];
  const named = (a, b, low, high, facing) => boards.push({ facing, corners: [[a, low], [b, low], [b, high], [a, high]].map(([[x, z], y]) => [x, y, z]) });
  // A cloth that is read from both sides.
  const cloth = (name, a, b, low, high, away, light) => {
    for (const way of [-1, 1]) named(a, b, low, high, away.map(value => value * way));
    strip(name, a, b, low, high, 0, 1, light);
    strip(name, ...[b, a].map(([x, z]) => [x + away[0] * .02, z + away[1] * .02]), low, high, 0, 1, light);
  };
  const stake = (x, z, high, thick = .03, tint = [.42, .30, .19]) => mesh.block('sheet', x, z, .3, thick, thick, 0, high, parts.plain, null, sunOn(tint));

  // Banks outside the bends, where the wheels have thrown the earth up: a ridge along the edge of the road, that
  // swells with the bend and dies away with it.
  const rise = [-1, 1].map(side => {
    const wanted = line.map((_, i) => Math.max(0, Math.min(1, (-bends[i] * side - .10) / .3)));
    return wanted.map((_, i) => {
      let sum = 0;
      for (let k = -8; k <= 8; k++) sum += wanted[closed ? (i + k + count) % count : Math.max(0, Math.min(count - 1, i + k))];
      return sum / 17 * .17;
    });
  });
  const rim = [[-.02, 0], [.10, .55], [.22, 1], [.36, .72], [.62, 0]];
  [-1, 1].forEach((side, which) => {
    for (let i = 0; i < last; i++) {
      const j = next(i);
      if (rise[which][i] < .004 && rise[which][j] < .004) continue;
      if ([i, j].some(k => clear.inside(...edge(k, side, halfAt(k, side) + .62)) > -.55)) continue;
      const row = k => rim.map(([out, up]) => { const [x, z] = edge(k, side, halfAt(k, side) + (out + .03 * Math.sin(k * .9)) * Math.min(1, rise[which][k] / .07)); return [x, .002 + rise[which][k] * up * (.86 + .14 * Math.sin(k * 1.7) * Math.sin(k * .53)), z]; });
      const a = row(i), b = row(j);
      for (let k = 0; k < rim.length - 1; k++) {
        const slope = (a[k + 1][1] - a[k][1]) / (rim[k + 1][0] - rim[k][0]), long = Math.hypot(slope, 1);
        const normal = [-slope / long * sides[i][0] * side, 1 / long, -slope / long * sides[i][1] * side], light = sunOn(k > 2 ? [.42, .44, .30] : [.74, .70, .66]);
        mesh.quad('earth', [a[k], b[k], b[k + 1], a[k + 1]], [i * step * 1.5, k * .3, (i + 1) * step * 1.5, k * .3 + .3], (x, y, z) => light(x, y, z, ...normal));
      }
      if (i % 2 === 0) blockers.push({ x: a[2][0], z: a[2][2], reach: .3 });
    }
  });

  // People stand where the car slid deepest, behind tape, with banners before them.
  const crowds = [], hung = [], sights = [];
  for (const i of show) {
    if (crowds.length === 4) break;
    const side = bends[i] > 0 ? -1 : 1, away = [sides[i][0] * side, sides[i][1] * side], along = [-away[1], away[0]], [x, z] = edge(i, side, halfAt(i, side) + 1.5);
    if (crowds.some(crowd => Math.hypot(crowd.x - x, crowd.z - z) < 6)) continue;
    const spot = (a, b) => [x + along[0] * a + away[0] * b, z + along[1] * a + away[1] * b];
    if (![-1.6, -.8, 0, .8, 1.6].every(a => free(...spot(a, 0), .4, .5))) continue;
    crowds.push({ x, z });
    // What is worth a picture of its own here: its corners, and the way it looks.
    sights.push({ facing: [-away[0], -away[1]], corners: [[-1.79, .03], [1.79, .03], [1.79, .74], [-1.79, .74]].map(([a, y]) => { const [px, pz] = spot(a, .3); return [px, y, pz]; }) });
    const yaw = Math.atan2(along[1], along[0]);
    for (let n = 0; n < 17; n++) {
      const a = -1.7 + n * .2125 + (random() - .5) * .1, b = (n % 3) * .2 + (random() - .5) * .1, [px, pz] = spot(a, b), high = .37 + random() * .07;
      card(`person${Math.floor(random() * 4)}`, px, pz, yaw + (random() - .5) * .5, high * .4, high, even(.9 + random() * .35));
      shadows.push({ x: px, z: pz, high, wide: .11, dark: .55 });
    }
    for (let n = 0; n < 2; n++) {
      const a = spot(-1.75 + n * 1.8, -.36), b = spot(-.05 + n * 1.8, -.36), dark = Math.max(0, -(away[0] * sunX + away[1] * sunZ));
      cloth(n ? `banner${crowds.length % 3}` : `logos${(crowds.length * 2) % 5}`, a, b, .03, .24, away, even(.62 + dark * .75));
      // A second row of cloths hangs behind the people.
      const behind = [-1.75, -.05].map(k => spot(k + n * 1.8, .62));
      cloth(`logos${(crowds.length * 2 + 1 + n * 2) % 5}`, ...behind, .50, .7125, away, even(.62 + dark * .75));
    }
    // The stakes stand beside the cloths, not before them.
    for (const a of [-1.79, 0, 1.79]) {
      stake(...spot(a, .62), .74);
      stake(...spot(a, -.36), .27);
    }
    for (const a of [-1.2, 0, 1.2]) blockers.push({ x: spot(a, 0)[0], z: spot(a, 0)[1], reach: .8 });
  }
  const crowded = (x, z, reach) => crowds.some(crowd => Math.hypot(crowd.x - x, crowd.z - z) < reach);

  // Tape from stake to stake along the straights, bales inside the bends, and arrows before the sharp ones.
  [-1, 1].forEach(side => {
    let before = null;
    for (let i = 0; i < last; i += 8) {
      const [x, z] = edge(i, side, halfAt(i, side) + .8), bend = bends[i] * side;
      const stands = bend > -.12 && bend < .2 && clear.inside(x, z) < -.68 && free(x, z, .1, 0) && !crowded(x, z, 2.6) && Math.sin(i * .021 + side) > -.35;
      if (stands) {
        stake(x, z, .26);
        // On every third stretch a cloth with logos hangs in place of the tape.
        if (before && i / 8 % 3 === 1) {
          const away = [sides[i][0] * side, sides[i][1] * side], ends = (x - before[0]) * -away[1] + (z - before[1]) * away[0] > 0 ? [before, [x, z]] : [[x, z], before];
          // It is as long as its height asks for, and tape holds it to the stakes.
          const reach = Math.hypot(x - before[0], z - before[1]), high = Math.min(.2, (reach - .12) / 8), rest = (1 - high * 8 / reach) / 2;
          const [a, b] = [rest, 1 - rest].map(k => [0, 1].map(n => ends[0][n] + (ends[1][n] - ends[0][n]) * k));
          cloth(`logos${(i / 8 + (side > 0 ? 2 : 0)) % 5}`, a, b, .235 - high, .235, away, even(.95));
          if (rest > .01) for (const [p, q] of [[ends[0], a], [b, ends[1]]]) strip('tape', p, q, .213, .235, 0, rest, even(1));
          hung.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
        } else if (before) {
          const middle = [(x + before[0]) / 2, (z + before[1]) / 2];
          for (const [a, b, p, q] of [[before, middle, .235, .205], [middle, [x, z], .205, .235]]) {
            const [u0, v0, u1, v1] = parts.tape;
            mesh.quad('sheet', [[a[0], p - .022, a[1]], [b[0], q - .022, b[1]], [b[0], q, b[1]], [a[0], p, a[1]]], [u0, v0, u1, v1], even(1));
          }
        }
      }
      before = stands ? [x, z] : null;
    }
    for (let i = 0; i < last; i += 4) {
      const bend = bends[i] * side, yaw = Math.atan2(sides[i][0], -sides[i][1]);
      if (bend > .34 && i % 8 === 0) {
        const [x, z] = edge(i, side, halfAt(i, side) + .42);
        if (clear.inside(x, z) > -.38) continue;
        mesh.block('sheet', x, z, yaw + .12 * Math.sin(i), .34, .17, 0, .17, parts.bale, parts.bale, sunOn());
        if (i % 16 === 0) mesh.block('sheet', x, z, yaw + .3, .34, .17, .17, .33, parts.bale, parts.bale, sunOn());
        shadows.push({ x, z, high: .22, wide: .3, dark: .6 });
        blockers.push({ x, z, reach: .25 });
      } else if (bend < -.3 && i % 12 === 0) {
        const at = [i, next(i)].map(k => edge(k, side, halfAt(k, side) + .8)), [[ax, az], [bx, bz]] = at, long = Math.hypot(bx - ax, bz - az) || 1;
        if (clear.inside(ax, az) > -.68 || crowded(ax, az, 1.5)) continue;
        const dx = (bx - ax) / long * .13, dz = (bz - az) / long * .13;
        strip('arrow', [ax - dx, az - dz], [ax + dx, az + dz], .22, .46, 0, 1, even(1.1));
        stake(ax, az, .24);
        blockers.push({ x: ax, z: az, reach: .16 });
      }
    }
  });

  // An arch over the straightest stretch that is not between the sofa and the rest of the road.
  const { seat } = room, apart = i => Math.hypot(line[i][0] - seat[0], line[i][1] - seat[2]), middle = line.reduce((sum, _, i) => sum + apart(i), 0) / count;
  const bent = i => { let sum = 0; for (let k = -12; k <= 12; k++) sum += Math.abs(bends[closed ? (i + k + count) % count : Math.max(0, Math.min(count - 1, i + k))]); return sum; };
  const gate = line.map((_, i) => i).filter(i => (closed || (i > 16 && i < count - 16)) && [-1, 1].every(side => { const [x, z] = edge(i, side, halfAt(i, side) + .5); return clear.inside(x, z) < -.42 && free(x, z, .1, 0); }) && apart(i) > middle)
    .sort((a, b) => bent(a) - bent(b))[0];
  if (gate !== undefined) {
    const [a, b] = [-1, 1].map(side => edge(gate, side, halfAt(gate, side) + .5)), yaw = Math.atan2(b[1] - a[1], b[0] - a[0]), out = [-Math.sin(yaw), Math.cos(yaw)];
    for (const foot of [a, b]) {
      mesh.block('sheet', ...foot, yaw, .24, .24, 0, 1.3, parts.plain, null, sunOn([.85, .22, .10]));
      shadows.push({ x: foot[0], z: foot[1], high: 1.3, wide: .24, dark: .6 });
      blockers.push({ x: foot[0], z: foot[1], reach: .2 });
    }
    for (const by of [-.12, .12]) {
      const [p, q] = (by < 0 ? [b, a] : [a, b]).map(([x, z]) => [x + out[0] * by, z + out[1] * by]), face = Math.sign(by) * (out[0] * sunX + out[1] * sunZ);
      strip('arch', p, q, 1.02, 1.44, 0, 1, even(.6 + Math.max(0, face) * .8));
      strip(by < 0 ? 'logos4' : 'logos0', p, q, 1.45, 1.45 + Math.hypot(b[0] - a[0], b[1] - a[1]) / 8, 0, 1, even(.6 + Math.max(0, face) * .8));
    }
    const wide = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (const way of [1, -1]) named(a, b, 1.02, 1.45 + wide / 8, out.map(value => value * way));
    for (const way of [1, -1]) sights.push({ facing: out.map(value => value * way), corners: [[a, .2], [b, .2], [b, 1.45 + wide / 8], [a, 1.45 + wide / 8]].map(([[x, z], y]) => [x, y, z]) });
    mesh.block('sheet', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, yaw, wide + .24, .238, 1.02, 1.439, parts.plain, parts.plain, sunOn([.85, .22, .10]));
    for (let k = 0; k <= 5; k++) {
      const [x, z] = [0, 1].map(axis => a[axis] + (b[axis] - a[axis]) * k / 5);
      blockers.push({ x, z, reach: .35 });
      shadows.push({ x, z, from: 1.02, high: 1.44, wide: wide / 5, dark: .5 });
    }
  }

  // The trees: thinly by the road, thick further out. A wood that grew by chance has clearings in it.
  const trees = [], reach = span + 26;
  const thicket = (x, z) => .5 + .5 * Math.sin(x * .31 + 1.3 * Math.sin(z * .23)) * Math.cos(z * .27 + Math.sin(x * .19) * 1.7);
  for (let tries = 0; trees.length < 620 && tries < 9000; tries++) {
    const turn = random() * Math.PI * 2, out = Math.sqrt(random()) * reach, x = midX + Math.cos(turn) * out, z = midZ + Math.sin(turn) * out;
    const inRoom = x > room.left && x < room.right && z > room.far && z < room.close;
    if (inRoom && random() > .16 + .3 * thicket(x, z)) continue;
    if (!inRoom && random() > .35 + .65 * thicket(x, z)) continue;
    const fir = random() < .42, high = (fir ? 2.3 : 1.9) + random() * 1.5;
    if (clear.inside(x, z) > -.99 || !free(x, z, inRoom ? 1.25 : .9, inRoom ? high : 0) || crowded(x, z, 2.3)) continue;
    if (trees.some(tree => Math.abs(tree.x - x) < .55 && Math.abs(tree.z - z) < .55)) continue;
    trees.push({ x, z, high });
    const name = fir ? `fir${Math.floor(random() * 2)}` : `tree${Math.floor(random() * 3)}`, wide = high * (fir ? .46 : .6), yaw = random() * Math.PI, bright = .92 + random() * .4;
    for (const more of [0, Math.PI / 2]) {
      const facing = Math.abs(Math.sin(yaw + more) * -sunX + Math.cos(yaw + more) * sunZ);
      // Dark at the foot, where the others stand about it.
      card(name, x, z, yaw + more, wide, high, (px, py) => even(bright * (.74 + .34 * facing) * (py > .1 ? 1.12 : .55))());
    }
    if (inRoom || Math.hypot(x - midX, z - midZ) < span + 8) shadows.push({ x, z, from: high * .22, high: high * .96, wide: wide * .72, dark: .62, trunk: .07 });
    if (inRoom) blockers.push({ x, z, reach: wide * .5 });
  }
  // Grass and bushes along the road and over the fields, and rocks at its edge. None grows up before a cloth with a name on it.
  const hides = (x, z) => crowded(x, z, 2.3) || hung.some(([a, b]) => Math.hypot(x - a, z - b) < 1.6);
  for (let n = 0, tries = 0; n < 1100 && tries < 9000; tries++) {
    const i = Math.floor(random() * count), side = random() < .5 ? -1 : 1, out = .12 + random() ** 2.2 * 5.5, [x, z] = edge(i, side, halfAt(i, side) + out);
    if (clear.inside(x, z) > -.09 - random() * .12 || (out < .8 && rise[side < 0 ? 0 : 1][i] > .02) || hides(x, z)) continue;
    const size = .07 + random() * .12;
    card('grass', x, z, random() * Math.PI, size * 1.9, size, (px, py) => even(py > .01 ? 1.15 : .5)());
    n++;
  }
  for (let n = 0; n < 190; n++) {
    const i = Math.floor(random() * count), side = random() < .5 ? -1 : 1, rock = n % 3 === 0, out = rock ? .3 + random() * 1.4 : .8 + random() * 6, [x, z] = edge(i, side, halfAt(i, side) + out);
    if (clear.inside(x, z) > -.26 || !free(x, z, .1, .3) || hides(x, z)) continue;
    const size = rock ? .08 + random() * .13 : .22 + random() * .3, yaw = random() * Math.PI;
    for (const more of [0, Math.PI / 2]) card(rock ? 'rock' : 'bush', x, z, yaw + more, size * 1.4, size, (px, py) => even(py > .02 ? 1.1 : .55)());
    shadows.push({ x, z, high: size, wide: size, dark: .5 });
  }

  // Hills beyond: a sheet of ground that rises out of the fields, turf below and wood above, with mountains over it.
  const ring = (away, up, around) => Array.from({ length: around }, (_, i) => {
    const turn = i / around * Math.PI * 2, far = away * (1 + .06 * Math.sin(turn * 5 + away));
    return [midX + Math.cos(turn) * far, up(turn), midZ + Math.sin(turn) * far];
  });
  const swell = (turn, seed) => .5 + .22 * Math.sin(turn * 3 + seed) + .16 * Math.sin(turn * 7 + seed * 2.1) + .12 * Math.sin(turn * 13 + seed * .7);
  const around = 72, start = span + 18;
  const rings = [ring(start, () => -.05, around), ring(start + 22, turn => 1 + 2.5 * swell(turn, 1), around), ring(start + 60, turn => 5 + 11 * swell(turn, 2.2), around), ring(start + 110, turn => 9 + 24 * swell(turn, 3.7), around)];
  for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < around; i++) {
    const j = (i + 1) % around, [a, b, c, d] = [rings[r][i], rings[r][j], rings[r + 1][j], rings[r + 1][i]];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    let normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const long = Math.hypot(...normal) * (normal[1] < 0 ? -1 : 1);
    normal = normal.map(value => value / long);
    const light = sunOn(r ? [.62, .58, .42] : [.9, .9, .9], .8);
    mesh.quad('turf', [a, b, c, d], [i * 2, r * 3, i * 2 + 2, r * 3 + 3], (x, y, z) => light(x, y, z, ...normal));
  }
  const [w0, wTop, w1, wLow] = parts.wood;
  for (const [away, base, tall, seed, repeat, bright] of [[start + 4, 0, 4.4, 1, 9, 1], [start + 34, 2, 6, 2, 8, .95], [start + 76, 8, 8, 3, 7, .9]]) {
    const low = turn => away < start + 10 ? -.1 : base * .4 + base * 1.6 * swell(turn, seed);
    for (let i = 0; i < around; i++) {
      const [a, b] = [i, i + 1].map(k => { const turn = k / around * Math.PI * 2; return [midX + Math.cos(turn) * away, low(turn), midZ + Math.sin(turn) * away, turn]; });
      const from = i * repeat / around, u0 = w0 + (w1 - w0) * (from % 1), u1 = u0 + (w1 - w0) * repeat / around;
      const facing = Math.max(0, -Math.cos(a[3]) * sunX - Math.sin(a[3]) * sunZ), level = (.6 + facing * .75) * bright;
      // The picture is not run over its end: the last piece of each round takes the same share from before it.
      const back = u1 > w1 ? u1 - w1 : 0;
      mesh.quad('sheet', [[a[0], a[1], a[2]], [b[0], b[1], b[2]], [b[0], b[1] + tall, b[2]], [a[0], a[1] + tall, a[2]]], [u0 - back, wTop, u1 - back, wLow], even(level));
    }
  }
  // The mountains, with snow where they are highest.
  const peaks = 120, far = start + 330;
  for (let i = 0; i < peaks; i++) {
    const [a, b] = [i, (i + 1) % peaks].map(k => { const turn = k / peaks * Math.PI * 2, high = 26 + 62 * swell(turn, 5.1) + 15 * Math.abs(Math.sin(k * 2.9)) + 9 * Math.sin(k * 1.3); return { x: midX + Math.cos(turn) * far, z: midZ + Math.sin(turn) * far, high, turn }; });
    const slope = (b.high - a.high) / 14, facing = Math.max(0, Math.min(1, .5 + slope * (Math.sin(a.turn) * -sunX + Math.cos(a.turn) * sunZ) * .9 - (Math.cos(a.turn) * sunX + Math.sin(a.turn) * sunZ) * .35));
    const stone = level => [(.12 + .5 * facing) * level, (.15 + .36 * facing) * level, (.24 + .24 * facing) * level], snow = [.5 + 2 * facing, .56 + 1.4 * facing, .74 + .8 * facing];
    const band = (low, high, light) => mesh.quad('sheet', [[a.x, low(a), a.z], [b.x, low(b), b.z], [b.x, high(b), b.z], [a.x, high(a), a.z]], parts.plain, light);
    band(() => -2, ({ high }) => high * .72, () => stone(1));
    band(({ high }) => high * .72, ({ high }) => high, (x, y) => y > 62 ? snow : y > 52 ? snow.map((value, k) => (value + stone(1.2)[k]) / 2) : stone(1.2));
  }

  // The map of the ground: the ruts, and the shadows that lie on it.
  const map = replayRoadMap(road, shape, (pen, spot, density) => {
    // Any car leaves a pair along the middle of the road. This one left its own wherever it ran, deeper where it slid.
    pen.strokeStyle = 'rgb(0,64,0)';
    pen.lineWidth = .15 * density;
    for (const side of [-1, 1]) {
      pen.beginPath();
      for (let i = 0; i <= last; i++) { const k = i % count, at = spot(line[k][0] + sides[k][0] * side * .18, line[k][1] + sides[k][1] * side * .18); if (i) pen.lineTo(...at); else pen.moveTo(...at); }
      pen.stroke();
    }
    replayWheelTracks(course, pen, spot, density, .10, (slide, share) => `rgb(0,${Math.round((12 + Math.min(1, slide / 45) * 30) * share)},0)`);
    pen.globalCompositeOperation = 'lighten';
    pen.filter = 'none';
    for (const { x, z, from = 0, high, wide, dark, trunk } of shadows) {
      // Along the ground away from the sun, softer and wider the higher up it was thrown from.
      const flat = Math.hypot(sunX, sunZ), way = [-sunX / flat, -sunZ / flat], turn = Math.atan2(way[1], way[0]);
      const blob = (at, long, broad, level) => {
        const [px, py] = spot(x + way[0] * at, z + way[1] * at);
        pen.save();
        pen.translate(px, py);
        pen.rotate(turn);
        pen.scale(long * density, broad * density);
        const fade = pen.createRadialGradient(0, 0, 0, 0, 0, 1);
        fade.addColorStop(0, `rgb(0,0,${Math.round(255 * level)})`);
        fade.addColorStop(.62, `rgb(0,0,${Math.round(255 * level * .82)})`);
        fade.addColorStop(1, 'rgb(0,0,0)');
        pen.fillStyle = fade;
        pen.fillRect(-1, -1, 2, 2);
        pen.restore();
      };
      const near = from * replayDirtShade, end = high * replayDirtShade;
      if (trunk) {
        blob(near / 2, near * .7, trunk, dark);
        for (let k = 0; k < 7; k++) {
          const share = (k + .5) / 7, broad = wide * (.30 + .32 * Math.sin(Math.PI * Math.min(1, share * .9 + .12)));
          blob(near + (end - near) * share, (end - near) * .13, broad * (.8 + .4 * Math.abs(Math.sin(k * 2.3 + x))), dark * (.8 + .2 * Math.sin(k * 3.1 + z)));
        }
      } else blob((near + end) / 2, Math.max(.05, (end - near) * .6), Math.max(.05, wide * .62), dark);
    }
  }, 3);
  const scene = createReplayScene({ look: replayDirtLook, map, mesh, blockers, out: start + 24,
    sheets: { sheet: { image: sheet }, earth: { image: paintReplayEarth([92, 60, 34], [196, 146, 96], 31), repeats: true }, turf: { image: paintReplayEarth([46, 50, 16], [150, 122, 46], 43), repeats: true } } });
  if (!scene) return null;
  return {
    // No mat lies on this road: the place of the filmed floor is taken by nothing.
    ground: { paint: () => true },
    // The sun is up, and the lamps of a car throw no light that could be told beside it.
    ownBeams: true,
    // An evening sky over the woods, gold low down.
    air: { sky: [.13, .22, .40], horizon: [.80, .50, .26], ground: [.13, .075, .035], lamps: [0, 0, 0], every: 3, high: 2, sun: 1, dark: .4, ...replayCarFinish },
    // The way to the sun, and what of it shines into a car at a place.
    sunAt(x, z) {
      const lit = Math.max(0, (this.lightAt(x, z)[0] - .56) / .62);
      return { way: [-.619, .359, -.699], color: [2.9, 2.0, 1.05].map(value => value * lit) };
    },
    // In the sun the car is lit gold, and in the shadow of a tree it is lit by the sky alone.
    lightAt(x, z) {
      let shade = 0, seen = 0;
      for (const [dx, dz] of [[0, 0], [.25, 0], [-.25, 0], [0, .25], [0, -.25]]) {
        const at = map.texel(x + dx, z + dz);
        if (at >= 0) { shade += map.pixels[at * 4 + 2] / 255; seen++; }
      }
      const sun = 1 - (seen ? shade / seen : 0);
      return [.56 + .62 * sun, .60 + .42 * sun, .70 + .18 * sun];
    },
    paintGround: (ctx, camera, focal, near, eye, moment) => scene.paint(ctx, camera, focal, eye, { ...moment, lights: false }),
    paintRoom() {},
    paintFront: scene.paintFront,
    standing: standReplayMesh(mesh, course),
    sights,
    boards,
    dispose: scene.dispose,
  };
}
