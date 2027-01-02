// A circuit at night, laid along the line that was driven: the car slides where it slid, and the place around it is
// another one. One unit is the length of the car, so a car of full size makes a lane about .8 wide and a lamp 2.2 high.

// The middle of the road: the driver's own lap where the drive goes round, and the way it went where it does not.
// Evenly stepped, with whether it closes on itself.
function replayRoadLine(course, step = .25) {
  if (typeof analyzeDrive !== 'function') return null;
  const data = analyzeDrive(course), laps = findDriveLaps(data), overlay = overlayDriveLaps(data, laps);
  const closed = Boolean(overlay);
  let raw = [];
  if (closed) {
    for (let i = 0; i < overlay.count; i++) if (overlay.mean.x[i] !== null) raw.push([overlay.mean.x[i], overlay.mean.z[i]]);
  } else {
    for (let i = 0; i < data.x.length; i += 3) if (data.x[i] !== null) raw.push([data.x[i], data.z[i]]);
  }
  if (raw.length < 8) return null;
  // Smoothed, so that the road does not shake where the readings do.
  const smooth = (points, reach) => points.map((_, i) => {
    let x = 0, z = 0, n = 0;
    for (let k = -reach; k <= reach; k++) {
      const j = closed ? (i + k + points.length) % points.length : Math.max(0, Math.min(points.length - 1, i + k));
      x += points[j][0]; z += points[j][1]; n++;
    }
    return [x / n, z / n];
  });
  raw = smooth(smooth(raw, 3), 3);
  if (closed) raw.push(raw[0]);
  const line = [raw[0]];
  let left = step;
  for (let i = 1; i < raw.length; i++) {
    let [ax, az] = raw[i - 1];
    const [bx, bz] = raw[i];
    let span = Math.hypot(bx - ax, bz - az);
    while (span >= left) {
      ax += (bx - ax) * left / span; az += (bz - az) * left / span;
      span -= left;
      line.push([ax, az]);
      left = step;
    }
    left -= span;
  }
  if (closed && Math.hypot(line.at(-1)[0] - line[0][0], line.at(-1)[1] - line[0][1]) < step * .6) line.pop();
  const driven = [];
  for (let i = 0; i < data.x.length; i += 2) if (data.x[i] !== null) driven.push([data.x[i], data.z[i]]);
  return { line, closed, driven, step };
}

// How the road lies about its middle: which way is across it at each place, and how wide it is to either side.
function replayRoadShape(road) {
  const { line, closed, driven, step } = road, count = line.length;
  const at = i => line[closed ? (i + count) % count : Math.max(0, Math.min(count - 1, i))];
  const sides = line.map((point, i) => {
    const [ax, az] = at(i - 1), [bx, bz] = at(i + 1), long = Math.hypot(bx - ax, bz - az) || 1;
    return [-(bz - az) / long, (bx - ax) / long];
  });
  const edge = (i, side, out) => [line[i][0] + sides[i][0] * side * out, line[i][1] + sides[i][1] * side * out];
  // The road is as wide as the car ever strayed to that side at that place, and room for the car itself: narrow where
  // every lap ran the same line, wider where they did not.
  const strayed = [line.map(() => 0), line.map(() => 0)];
  for (const [x, z] of driven) {
    let nearest = 0, least = Infinity;
    for (let i = 0; i < count; i++) {
      const apart = (line[i][0] - x) ** 2 + (line[i][1] - z) ** 2;
      if (apart < least) [nearest, least] = [i, apart];
    }
    // Further off than this, the car was on another part of the road, or off it.
    if (least > 2.5 * 2.5) continue;
    const across = (x - line[nearest][0]) * sides[nearest][0] + (z - line[nearest][1]) * sides[nearest][1];
    const which = across < 0 ? 0 : 1;
    strayed[which][nearest] = Math.max(strayed[which][nearest], Math.abs(across));
  }
  const around = Math.round(1.5 / step), reach = (values, i, k) => closed ? values[(i + k + count) % count] : values[Math.max(0, Math.min(count - 1, i + k))];
  const halves = strayed.map(values => {
    const widest = values.map((_, i) => { let most = 0; for (let k = -around; k <= around; k++) most = Math.max(most, reach(values, i, k)); return most; });
    return widest.map((_, i) => { let sum = 0; for (let k = -around; k <= around; k++) sum += reach(widest, i, k); return Math.max(.75, sum / (around * 2 + 1) + .6); });
  });
  return { sides, edge, halves };
}

// The rubber and the ruts that the car itself left: a stroke for each wheel wherever it ran, as strong as `strength`
// makes it for the angle the car slid at there, in degrees.
function replayWheelTracks(course, pen, spot, density, across, strength) {
  const slides = driveSlides(course), { points } = course, size = course.carScale || 1;
  const wheel = (point, along, aside) => spot(point.x + (Math.cos(point.heading) * along - Math.sin(point.heading) * aside) * size,
    point.z + (Math.sin(point.heading) * along + Math.cos(point.heading) * aside) * size);
  for (let i = 1; i < points.length; i++) {
    const from = points[i - 1], to = points[i];
    if (to.t - from.t > .2 || Math.hypot(to.x - from.x, to.z - from.z) > 1.2) continue;
    for (const [along, share] of [[-.31, 1], [.31, .35]]) {
      const color = strength(Math.abs(slides[i] ?? 0), share);
      if (!color) continue;
      pen.strokeStyle = color;
      pen.lineWidth = Math.max(1, across * size * density);
      for (const aside of [-.18, .18]) {
        pen.beginPath();
        pen.moveTo(...wheel(from, along, aside));
        pen.lineTo(...wheel(to, along, aside));
        pen.stroke();
      }
    }
  }
}

// Where along the road the car slid deepest: the places worth a stand of people, deepest first.
function replayShowPlaces(course, { line, step, closed }) {
  const slides = driveSlides(course), deep = new Float32Array(line.length), runs = new Float32Array(line.length);
  course.points.forEach((point, i) => {
    if (slides[i] === null) return;
    let nearest = 0, least = Infinity;
    for (let k = 0; k < line.length; k++) {
      const apart = (line[k][0] - point.x) ** 2 + (line[k][1] - point.z) ** 2;
      if (apart < least) [nearest, least] = [k, apart];
    }
    if (least < 4) { deep[nearest] += Math.abs(slides[i]); runs[nearest]++; }
  });
  const reach = Math.round(1.5 / step), count = line.length;
  const even = line.map((_, i) => {
    let sum = 0, n = 0;
    for (let k = -reach; k <= reach; k++) {
      const j = closed ? (i + k + count) % count : Math.max(0, Math.min(count - 1, i + k));
      sum += deep[j]; n += runs[j];
    }
    return n ? sum / n : 0;
  });
  return line.map((_, i) => i).sort((a, b) => even[b] - even[a]);
}

const replayNightLook = `
  const vec3 mist = vec3(.021, .026, .044);
  // The sky over a town at night: its lights glow up from the horizon, faintly warm on one side and blue on the other, and
  // under the horizon the same sky lies in the water.
  vec3 sky(vec3 way) {
    float up = abs(way.y), side = .5 + .5 * dot(normalize(way.xz + 1e-4), vec2(.8, -.6));
    vec3 glow = mix(vec3(.030, .038, .066), vec3(.085, .068, .056), side);
    vec3 color = mix(vec3(.006, .010, .034), vec3(.014, .020, .042), exp(-up * 3.2)) + glow * exp(-up * 9.);
    vec2 over = way.xz / (up + .14);
    float cloud = smoothstep(.5, .8, texture2D(grain, over * .05).b * .65 + texture2D(grain, over * .17 + .3).g * .35);
    color += (glow * .34 + vec3(.012, .014, .034)) * cloud * smoothstep(.02, .25, up) * exp(-up * 1.6);
    float star = texture2D(grain, over * .55).a * texture2D(grain, over * .31 + .5).a;
    color += vec3(.75, .85, 1.) * smoothstep(.45, .8, star) * (1. - cloud) * smoothstep(.16, .5, up) * .4;
    float moon = dot(way * vec3(1., sign(way.y), 1.), normalize(vec3(-.55, .42, .62)));
    color += vec3(1., .93, .8) * smoothstep(.99955, .9997, moon) * 1.6 + vec3(.16, .17, .26) * exp((moon - 1.) * 260.);
    return color;
  }
  vec3 hazed(vec3 light, vec3 way, float far) { return mix(light, mist, 1. - exp(-far * .0042)); }
  //GROUND
  uniform vec4 island;
  vec4 ground(vec3 at) {
    vec2 p = at.xz;
    vec3 way = at - eye;
    float far = length(way);
    way /= far;
    float blur = max(.004, far * pixel / max(.06, -way.y) * .7), grazing = pow(1. + way.y, 4.);
    vec4 m = texture2D(map, (p - bounds.xy) * bounds.zw);
    float inside = (m.r - .5) * 1.4;
    vec4 fine = texture2D(grain, p * 1.7), mid = texture2D(grain, p * .21 + .31), wide = texture2D(grain, p * .043 + .7);
    float close = 1. - smoothstep(3., 13., far);
    vec3 lamp = texture2D(extra, (p - extraBounds.xy) * extraBounds.zw).rgb;
    lamp = lamp * lamp * 2.6;
    vec3 own = carLamps(vec3(p.x, 0., p.y));
    float shore = length(max(abs(p - island.xy) - island.zw, 0.)) - 3.;

    // Asphalt: old and new stretches, the stones in it, and water standing where it dips.
    float road = smoothstep(-blur, blur, inside);
    vec3 tar = vec3(.055, .058, .066) * (.72 + .56 * mid.g) * (.8 + .4 * wide.b) * (1. + (fine.r - .5) * 1.1 * close);
    tar += vec3(.05) * smoothstep(.62, .95, fine.a) * close;
    float seam = abs(texture2D(grain, p * .09 + .15).g - .5);
    tar *= 1. - .22 * smoothstep(.010 + blur * .1, .003, seam);
    // The apron about it: slabs of concrete with joints between them, and bands of paint along the road.
    vec2 slab = abs(fract(p / 1.6) - .5) * 1.6;
    float joint = smoothstep(.8 - .022 - blur, .8 - .008, max(slab.x, slab.y));
    vec3 stone = vec3(.105, .105, .112) * (.7 + .35 * mid.g + .3 * wide.g) * (1. + (fine.g - .5) * .5 * close) * (1. - .55 * joint);
    float band = smoothstep(-.62 - blur, -.62 + blur, inside) * smoothstep(-.34 + blur, -.34 - blur, inside);
    stone = mix(stone, vec3(.03, .17, .20) * (.7 + .6 * mid.g), band * .75);
    // The lines at the edges of the road, worn through where the wheels cross them.
    float line = smoothstep(.055 - blur, .055 + blur, inside) * smoothstep(.115 + blur, .115 - blur, inside);
    vec3 color = mix(stone, tar, road);
    color = mix(color, vec3(.62, .63, .62), line * (.55 + .45 * mid.g) * (1. - m.g * .5));
    // Rubber lies where the car slid: black, and smooth enough to shine.
    float rubber = min(1., m.g * 1.2) * road * (.72 + .5 * (fine.g - .5) * close + .2 * mid.b);
    color *= 1. - .82 * rubber;

    float pool = smoothstep(.50, .66, mid.b * .5 + wide.g * .5 + (mid.g - .5) * .3);
    float wet = mix(mix(.10, .20, mid.g), mix(.30, .86, pool), road) + rubber * .12;
    wet *= .30 + .70 * grazing;
    vec3 light = color * (mix(vec3(.30, .34, .54), vec3(.42, .45, .55), road) + lamp) + color * own * 4.6;
    // The lamps of the car stand in the wet road as streaks.
    light += own * wet * .3;
    // What else stands in it is barely seen: the road is damp, not under water.
    wet *= .36;

    // Past the quay lies the bay, and the town in it.
    if (shore > -.25) {
      float quay = smoothstep(-.18, -.16, shore) * smoothstep(-.0, -.02, shore);
      light = mix(light, vec3(.5, .42, .2) * (.25 + lamp), quay);
      float sea = smoothstep(-.01, .01, shore);
      vec2 drift = vec2(time * .012, time * .007);
      vec4 swell = texture2D(grain, p * vec2(.10, .045) + drift), chop = texture2D(grain, p * .31 - drift * 2.);
      float ripple = (swell.g + chop.g - 1.) * (1. - smoothstep(20., 160., far) * .7);
      light = mix(light, vec3(.004, .010, .022) + sky(vec3(way.x, .12, way.z)) * .12 * (1. + ripple * 2.), sea);
      wet = mix(wet, clamp(.32 + .24 * grazing + ripple * .6, .08, .62), sea);
      road *= 1. - sea;
    }
    light = mix(light, mist, 1. - exp(-far * .0042));
    return vec4(film(light), 1. - wet);
  }
`;

// Where the blocks of people lie on the sheet: [x, y, wide, tall].
const replayCrowdPlaces = [...[0, 1, 2, 3, 4, 5].map(i => [i % 2 * 256, 256 + (i >> 1) * 64, 256, 64]), [768, 0, 256, 64],
  ...[0, 1, 2, 3].map(i => [i * 256, 928, 256, 96])];

// Where the stairs of a stand are, along it from its middle.
const replayStandAisles = [-.66, .66];

// A row of people at night, seen from the road: dark coats, and the floodlights along their hair and shoulders. No face
// is told. 64 of the picture is as high as someone who sits, so a taller one has room for people on their feet.
function paintReplayCrowd(pen, w, h, random) {
  const pick = list => list[Math.floor(random() * list.length)], upright = h > 64;
  const coats = ['#353c50', '#5e2f33', '#263c66', '#5f4c34', '#2a4d46', '#463757', '#666b76', '#22252f', '#2d3138', '#7d4130', '#85806f'];
  const rim = 'rgba(196,212,246,.8)', limb = (color, wide, ...way) => {
    pen.strokeStyle = color;
    pen.lineWidth = wide;
    pen.beginPath();
    way.forEach(([x, y], i) => pen[i ? 'lineTo' : 'moveTo'](x, y));
    pen.stroke();
  };
  pen.lineCap = pen.lineJoin = 'round';
  for (let x = 12; x < w - 11; x += 14.5 + random() * 8) {
    // The back of a seat where nobody sits.
    if (random() < .13) {
      pen.fillStyle = '#26324c';
      pen.fillRect(x - 8, h - 24, 16, 24);
      pen.fillStyle = '#5d6c8c';
      pen.fillRect(x - 8, h - 24, 16, 2);
      continue;
    }
    const stands = upright && random() < .6, top = h - (stands ? 70 + random() * 15 : 46 + random() * 11), half = 8.6 + random() * 3.4, head = 4.8 + random() * 1.1;
    const coat = pick(coats), neck = top + head * 2 + 1, lean = (random() - .5) * 3, hx = x + lean, arm = random();
    const shade = pen.createLinearGradient(0, neck, 0, neck + 34);
    shade.addColorStop(0, coat);
    shade.addColorStop(1, '#10121a');
    pen.fillStyle = shade;
    pen.beginPath();
    pen.moveTo(x - half, h);
    pen.lineTo(x - half, neck + 7);
    pen.quadraticCurveTo(x - half, neck + 1, hx - 3, neck);
    pen.lineTo(hx + 3, neck);
    pen.quadraticCurveTo(x + half, neck + 1, x + half, neck + 7);
    pen.lineTo(x + half, h);
    pen.fill();
    // Where the arms lie against the body, and the coat that is open over a shirt. Who stands has legs under it.
    for (const side of [-1, 1]) limb('rgba(6,7,12,.5)', 1.3, [x + side * (half - 3.4), neck + 9], [x + side * (half - 3), neck + 27]);
    if (random() < .3) limb(pick(['#7d7a72', '#5d6880', '#14161d']), 4.4, [hx, neck + 2.5], [x, neck + 6]);
    if (stands) {
      pen.fillStyle = '#0b0c12';
      pen.fillRect(x - half, neck + 33, half * 2, h);
      limb('#262a36', 1.2, [x, neck + 37], [x, h]);
    }
    pen.strokeStyle = rim;
    pen.lineWidth = 1.2;
    for (const side of [-1, 1]) {
      pen.beginPath();
      pen.moveTo(x + side * half, neck + 10);
      pen.quadraticCurveTo(x + side * half, neck + 1, hx + side * 4, neck + .5);
      pen.stroke();
    }
    pen.fillStyle = pick(['#5e473b', '#6e5345', '#4a372f']);
    pen.beginPath();
    pen.arc(hx, top + head, head, 0, Math.PI * 2);
    pen.fill();
    // Hair, or a cap, with the light on top of it.
    pen.fillStyle = random() < .3 ? pick(coats) : pick(['#15131a', '#1d1715', '#2c211b']);
    pen.beginPath();
    pen.arc(hx, top + head - .6, head + .7, Math.PI * .93, Math.PI * 2.07);
    pen.fill();
    pen.strokeStyle = rim;
    pen.beginPath();
    pen.arc(hx, top + head - .4, head + .2, Math.PI * 1.25, Math.PI * 1.75);
    pen.stroke();
    const side = random() < .5 ? -1 : 1, shoulder = [x + side * (half - 1.5), neck + 5], high = Math.max(4, top - 5 - random() * 5);
    if (arm < .1) {
      // A telephone held up to take a picture, its screen lit.
      limb(coat, 3.6, shoulder, [x + side * (half + 2), neck - 1], [hx + side * 5, top + 2]);
      pen.fillStyle = '#e9f6ff';
      pen.fillRect(hx + side * 5 - 3.5, top - 4, 7, 5);
    } else if (arm < .2) {
      limb(coat, 3.8, shoulder, [x + side * (half + 1.5), high + 3]);
      limb(rim, 1.1, [x + side * (half + 2.6), neck], [x + side * (half + 2.6), high + 3]);
    } else if (arm < .235) {
      // A towel stretched over the head.
      for (const to of [-1, 1]) limb(coat, 3.4, [x + to * (half - 1), neck + 5], [x + to * (half + 1), high + 4]);
      pen.fillStyle = pick(['#9a3a3a', '#3b7c86', '#a8a290']);
      pen.fillRect(x - half - 3, high, half * 2 + 6, 5.5);
    } else if (arm < .275) {
      // A small flag.
      limb(coat, 3.4, shoulder, [x + side * (half + 1), top + 4]);
      limb('#8d919b', 1.4, [x + side * (half + 1), top + 8], [x + side * (half + 2), 2]);
      pen.fillStyle = pick(['#a8442f', '#2f7f8c', '#b0913a']);
      pen.beginPath();
      pen.moveTo(x + side * (half + 2), 2); pen.lineTo(x + side * (half + 15), 5.5); pen.lineTo(x + side * (half + 2), 11);
      pen.fill();
    }
  }
}

// The pictures that what stands about the circuit is dressed in, all on one sheet of 1024. Each is told by where it
// lies: from the left, from the top, to the right and to the bottom, in shares of the sheet.
function paintReplayNightSheet() {
  const size = 1024, canvas = Object.assign(document.createElement('canvas'), { width: size, height: size }), pen = canvas.getContext('2d');
  const random = garageRandom(53), parts = {};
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
  const speckle = (w, h, amount, colors) => {
    for (let i = 0; i < amount; i++) {
      pen.fillStyle = colors[Math.floor(random() * colors.length)];
      pen.fillRect(random() * w, random() * h, 1 + random() * 5, 1 + random() * 3);
    }
  };
  part('concrete', 0, 0, 256, 64, (w, h) => {
    pen.fillStyle = '#a5a39c';
    pen.fillRect(0, 0, w, h);
    speckle(w, h, 700, ['rgba(255,255,255,.08)', 'rgba(40,36,30,.10)', 'rgba(90,80,66,.10)']);
    for (let i = 0; i < 18; i++) {
      pen.fillStyle = 'rgba(40,34,26,.12)';
      pen.fillRect(random() * w, 0, 2 + random() * 6, h * (.3 + random() * .7));
    }
    // Where cars have rubbed along it.
    for (let i = 0; i < 8; i++) {
      pen.fillStyle = 'rgba(14,14,18,.32)';
      pen.fillRect(random() * w, h * (.45 + random() * .3), 30 + random() * 90, 2 + random() * 3);
    }
    pen.fillStyle = 'rgba(20,18,16,.6)';
    pen.fillRect(0, 0, 3, h);
    pen.fillRect(0, h - 7, w, 7);
    pen.fillStyle = 'rgba(255,255,255,.35)';
    pen.fillRect(0, 0, w, 3);
  });
  part('kerb', 256, 0, 128, 64, (w, h) => {
    pen.fillStyle = '#e4e2da';
    pen.fillRect(0, 0, w, h);
    pen.fillStyle = '#c21f1f';
    pen.fillRect(0, 0, w / 2, h);
    speckle(w, h, 160, ['rgba(20,18,18,.18)', 'rgba(20,18,18,.3)']);
  });
  part('plain', 384, 0, 32, 32, (w, h) => { pen.fillStyle = '#fff'; pen.fillRect(0, 0, w, h); });
  part('steel', 416, 0, 96, 64, (w, h) => {
    for (let x = 0; x < w; x++) {
      const shade = 128 + 60 * Math.sin(x / w * Math.PI * 12);
      pen.fillStyle = `rgb(${shade},${shade},${shade})`;
      pen.fillRect(x, 0, 1, h);
    }
    pen.fillStyle = 'rgba(0,0,0,.4)';
    pen.fillRect(0, 0, w, 4);
    pen.fillRect(0, h - 5, w, 5);
  });
  part('arrow', 512, 0, 128, 64, (w, h) => {
    pen.fillStyle = '#17191f';
    pen.fillRect(0, 0, w, h);
    pen.strokeStyle = '#ffd21f';
    pen.lineWidth = 15;
    for (const x of [14, 54, 94]) {
      pen.beginPath();
      pen.moveTo(x, 6);
      pen.lineTo(x + 24, h / 2);
      pen.lineTo(x, h - 6);
      pen.stroke();
    }
  });
  part('mesh', 640, 0, 128, 64, (w, h) => {
    pen.strokeStyle = 'rgba(190,200,214,.62)';
    pen.lineWidth = 1.6;
    for (let x = -h; x < w + h; x += 10.667) {
      pen.beginPath();
      pen.moveTo(x, 0); pen.lineTo(x + h, h);
      pen.moveTo(x + h, 0); pen.lineTo(x, h);
      pen.stroke();
    }
  });
  const word = (text, x, y, height, wide, fill) => {
    pen.font = `italic 900 ${height}px "Arial Black", "Helvetica Neue", Arial, sans-serif`;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.fillStyle = fill;
    pen.fillText(text, x, y, wide);
  };
  [['DRIFT ECHO', '#0f1218', '#ff5a36'], ['SIDEWAYS', '#f0ede2', '#14161c'], ['1/28 NIGHT RUN', '#0c4a6b', '#f4f7fa'],
    ['HOLD THE ANGLE', '#c8261f', '#fff4e0'], ['ECHO TIRE', '#f3c515', '#17140a'], ['LATE ENTRY', '#3c1a63', '#7df4ff']].forEach(([text, back, ink], i) => {
    part(`banner${i}`, i % 2 * 512, 64 + Math.floor(i / 2) * 64, 512, 64, (w, h) => {
      pen.fillStyle = back;
      pen.fillRect(0, 0, w, h);
      pen.fillStyle = ink;
      pen.globalAlpha = .85;
      for (const x of [10, 24, w - 24, w - 38]) {
        pen.beginPath();
        pen.moveTo(x + 14, 0); pen.lineTo(x + 22, 0); pen.lineTo(x + 6, h); pen.lineTo(x - 2, h);
        pen.fill();
      }
      pen.globalAlpha = 1;
      word(text, w / 2, h / 2 + 3, 50, w - 110, ink);
      speckle(w, h, 90, ['rgba(20,18,18,.2)']);
    });
  });
  replayLogoBoards.forEach((board, i) => part(`logos${i}`, 0, 448 + i * 96, 1024, 96, (w, h) => {
    paintReplayLogoBoard(pen, w, h, board, .94);
    speckle(w, h, 120, ['rgba(20,18,18,.12)']);
  }));
  // The people of the stands, a block of seats to a picture: some sit low, and in the taller ones many are on their feet.
  replayCrowdPlaces.forEach(([x, y, w, h], i) => part(`people${i}`, x, y, w, h, () => paintReplayCrowd(pen, w, h, random)));
  part('gantry', 512, 256, 512, 96, (w, h) => {
    pen.fillStyle = '#0b0d12';
    pen.fillRect(0, 0, w, h);
    const stripe = pen.createLinearGradient(0, 0, w, 0);
    stripe.addColorStop(0, '#ff3c6e');
    stripe.addColorStop(.5, '#ff9a3c');
    stripe.addColorStop(1, '#2fe0ff');
    pen.fillStyle = stripe;
    pen.fillRect(0, 0, w, 6);
    pen.fillRect(0, h - 6, w, 6);
    word('DRIFT ECHO', w / 2, h / 2 + 3, 68, w - 60, stripe);
  });
  part('truss', 512, 352, 256, 48, (w, h) => {
    pen.strokeStyle = '#c4cad4';
    pen.lineWidth = 6;
    pen.strokeRect(-6, 4, w + 12, h - 8);
    pen.lineWidth = 4;
    pen.beginPath();
    for (let x = 0; x <= w; x += 32) pen[x ? 'lineTo' : 'moveTo'](x, x / 32 % 2 ? 5 : h - 5);
    pen.stroke();
  });
  part('marker', 768, 352, 64, 48, (w, h) => {
    ['#ff6a1f', '#f6f2e8', '#ff6a1f', '#f6f2e8'].forEach((color, i) => { pen.fillStyle = color; pen.fillRect(0, i * h / 4, w, h / 4 + 1); });
  });
  return { canvas, parts };
}

// Walls of windows, some lit: a tower is a piece of this picture as large as the tower. It repeats without a seam.
function paintReplayTowers() {
  const canvas = Object.assign(document.createElement('canvas'), { width: 512, height: 512 }), pen = canvas.getContext('2d'), random = garageRandom(71);
  pen.fillStyle = '#07090f';
  pen.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 32; row++) {
    // A floor is busy, or all but dark, or in between: few windows are lit on any of them.
    const floor = random();
    for (let col = 0; col < 32; col++) {
      const lit = random() < (floor < .2 ? .28 : floor < .55 ? .04 : .13), warm = random();
      pen.fillStyle = lit ? (warm < .62 ? `rgba(255,${190 + random() * 40},${110 + random() * 60},${.45 + random() * .55})`
        : `rgba(${150 + random() * 60},${205 + random() * 40},255,${.35 + random() * .5})`) : `rgba(70,84,120,${.1 + random() * .12})`;
      pen.fillRect(col * 16 + 3, row * 16 + 4, 10, 8);
    }
  }
  return canvas;
}

// Where boards of `size` go along a wall: for each stretch which board it is, and from where to where on it. A board is hung only
// where the wall runs on for the whole of it, measured along the wall, so that none is cut off. The rest is left bare.
function replayWallBoards(wall, last, next, bare, step, size = 2) {
  const hung = [];
  for (let i = 0, n = 0; i < last;) {
    const marks = [0];
    let j = i;
    while (j < last && marks.at(-1) < size - step / 2 && wall[j] && wall[next(j)] && !bare(j)) {
      const [a, b] = [wall[j], wall[next(j)]];
      marks.push(marks.at(-1) + Math.hypot(b[0] - a[0], b[1] - a[1]));
      j++;
    }
    const whole = marks.at(-1);
    if (whole >= size - step / 2) {
      for (let k = i; k < j; k++) hung[k] = { n, ends: [marks[k - i] / whole, marks[k - i + 1] / whole] };
      n++;
    }
    i = Math.max(j, i + 1);
  }
  return hung;
}

function createReplayRoad(course) {
  const road = typeof document === 'undefined' ? null : replayRoadLine(course, .125);
  if (!road) return null;
  const { line, closed, step } = road, count = line.length, shape = replayRoadShape(road), { sides, edge, halves } = shape;
  const last = closed ? count : count - 1, next = i => (i + 1) % count, random = garageRandom(41);
  const halfAt = (i, side) => halves[side < 0 ? 0 : 1][i], bends = replayRoadBends(road), show = replayShowPlaces(course, road);
  const map = replayRoadMap(road, shape, (pen, spot, density) => replayWheelTracks(course, pen, spot, density, .085,
    (slide, share) => slide > 10 ? `rgb(0,${Math.round(Math.min(1, (slide - 10) / 40) * share * 92)},0)` : null));
  const free = replayRoomFor(course, map), room = replayRoomAround(course);
  const island = [(room.left + room.right) / 2, (room.far + room.close) / 2, (room.right - room.left) / 2 - 1, (room.close - room.far) / 2 - 1];
  const { canvas: sheet, parts } = paintReplayNightSheet(), mesh = createReplayMesh(), blockers = [];

  // Where a wall may stand: `out` lengths off the edge of the road, and no stretch of road there.
  const wallAt = (i, side, out) => {
    const [x, z] = edge(i, side, halfAt(i, side) + out);
    return map.inside(x, z) < -out + .12 ? [x, z] : null;
  };
  // Outside a bend, and along a straight, a wall. Inside a bend the road is left open, with a kerb to cut over.
  const inner = (i, side) => bends[i] * side > .16, outer = (i, side) => bends[i] * side < -.16;
  const gap = .34, walls = [-1, 1].map(side => line.map((_, i) => inner(i, side) ? null : wallAt(i, side, gap)));

  // The lamps, an even way apart, each reaching over the road from behind the wall. No light is worked out for the
  // ground while it is drawn: all of it lies in one picture, made here.
  const lamps = [], every = Math.max(8, Math.round(4.5 / step));
  for (let i = 0; i < count && lamps.length < 60; i += every) {
    for (const side of bends[i] > 0 ? [-1, 1] : [1, -1]) {
      const foot = wallAt(i, side, .62);
      if (!foot || !free(foot[0], foot[1], .1, 0)) continue;
      const [hx, hz] = edge(i, side, Math.max(0, halfAt(i, side) - .5));
      lamps.push({ x: foot[0], z: foot[1], hx, hz });
      break;
    }
  }
  const lights = lamps.map(({ hx, hz }) => ({ x: hx, y: 2.1, z: hz, reach: 2.5, color: [.56, .45, .33], full: [1, .66, .34] }));
  // The boards on the walls and the kerbs are lit in `full`, so that they read as well as ever. All else has the softer light.
  const lightOn = (x, y, z, nx = 0, ny = 1, nz = 0, full = false) => {
    const color = [0, 0, 0];
    for (const lamp of lights) {
      const dx = lamp.x - x, dy = lamp.y - y, dz = lamp.z - z, apart = dx * dx + dz * dz;
      if (apart > lamp.reach * lamp.reach * 7) continue;
      const facing = Math.max(.12, (dx * nx + dy * ny + dz * nz) / Math.sqrt(apart + dy * dy + 1e-6));
      const level = Math.exp(-apart / (lamp.reach * lamp.reach)) * Math.min(1, facing * 1.15);
      for (let k = 0; k < 3; k++) color[k] += (full && lamp.full || lamp.color)[k] * level;
    }
    return color;
  };
  const night = [.09, .105, .18];

  // The stands go where the slides are deepest, on the outside, with floodlights over them.
  // They keep clear of where the cameras of the broadcast stand, 1.7 lengths off the line.
  const stands = [];
  for (const i of show) {
    if (stands.length === 3) break;
    const side = bends[i] > 0 ? -1 : 1, out = Math.max(halfAt(i, side), .9) + 2.05, [x, z] = edge(i, side, out), away = [sides[i][0] * side, sides[i][1] * side];
    if (stands.some(stand => Math.hypot(stand.x - x, stand.z - z) < 7)) continue;
    const along = [-away[1], away[0]], spots = [-1.8, -.9, 0, .9, 1.8].flatMap(a => [-.7, 0, .7].map(b => [x + along[0] * a + away[0] * b, z + along[1] * a + away[1] * b]));
    if (!spots.every(([px, pz]) => free(px, pz, .3, 1.9))) continue;
    stands.push({ x, z, away, along, i, side });
    lights.push({ x: x - away[0] * 1.9, y: 2.6, z: z - away[1] * 1.9, reach: 2.7, color: [.62, .74, .95] });
    lights.push({ x: x - away[0] * .4, y: 2.2, z: z - away[1] * .4, reach: 1.7, color: [.5, .5, .56] });
  }
  // A gate over the straightest stretch of the road, with a sign that glows onto it. From the sofa it hides nothing.
  const { seat } = room, apart = i => Math.hypot(line[i][0] - seat[0], line[i][1] - seat[2]), middle = line.reduce((sum, _, i) => sum + apart(i), 0) / count;
  const bent = i => { let sum = 0; for (let k = -12; k <= 12; k++) sum += Math.abs(bends[closed ? (i + k + count) % count : Math.max(0, Math.min(count - 1, i + k))]); return sum; };
  const gate = line.map((_, i) => i).filter(i => (closed || (i > 16 && i < count - 16)) && [-1, 1].every(side => wallAt(i, side, .5) && free(...wallAt(i, side, .5), .1, 0)) && apart(i) > middle)
    .sort((a, b) => bent(a) - bent(b))[0];
  if (gate !== undefined) for (const shift of [-.5, .5]) {
    const [dx, dz] = [sides[gate][1], -sides[gate][0]];
    lights.push({ x: line[gate][0] + dx * shift * 1.6, y: 1.1, z: line[gate][1] + dz * shift * 1.6, reach: .95, color: [.3, .3, .32], full: shift < 0 ? [.9, .16, .4] : [.1, .55, .8] });
  }

  const lit = (tint = [1, 1, 1], more = 1, full = false) => (x, y, z, nx = 0, ny = 1, nz = 0) => lightOn(x, y, z, nx, ny, nz, full).map((value, k) => (value * 1.25 + night[k]) * tint[k] * more);
  const own = level => () => [level, level, level];
  // One stretch of an upright strip along the road, seen from the road.
  const strip = (sheetName, a, b, low, high, [u0, v0, u1, v1], from, to, light, kind) => mesh.quad(sheetName,
    [[a[0], low, a[1]], [b[0], low, b[1]], [b[0], high, b[1]], [a[0], high, a[1]]], [u0 + (u1 - u0) * from, v0, u0 + (u1 - u0) * to, v1], light, kind);
  // Where names are written: the corners of each board, and the way it looks.
  const boards = [];
  const named = (a, b, low, high, facing) => boards.push({ facing, corners: [[a, low], [b, low], [b, high], [a, high]].map(([[x, z], y]) => [x, y, z]) });
  // A board that stands free is read from both sides.
  const board = (name, a, b, low, high, away, light) => {
    strip('sheet', a, b, low, high, parts[name], 0, 1, light);
    const [p, q] = [b, a].map(([x, z]) => [x + away[0] * .02, z + away[1] * .02]);
    for (const way of [-1, 1]) named(a, b, low, high, away.map(value => value * way));
    strip('sheet', p, q, low, high, parts[name], 0, 1, light);
  };
  // Two stretches of a wall are dressed and one is bare. The logos have three out of five of the boards.
  const dress = ['logos0', 'banner0', 'logos1', 'logos2', 'banner1', 'logos3', 'banner5', 'logos4', 'banner4', 'logos2', 'logos0', 'banner2', 'logos1', 'banner3'];
  const tall = .2, long = Math.round(2 / step);
  [-1, 1].forEach((side, which) => {
    const wall = walls[which];
    const back = (i, by) => [wall[i][0] + sides[i][0] * side * by, wall[i][1] + sides[i][1] * side * by];
    // Outside a sharp bend arrows on the wall point the way round, lit from within.
    const sharp = i => outer(i, side) && Math.abs(bends[i]) > .3;
    const hung = replayWallBoards(wall, last, next, sharp, step);
    let begun = null;
    for (let i = 0; i < last; i++) {
      const j = next(i);
      if (inner(i, side) || inner(j, side)) {
        // The kerb rises from the road and drops behind.
        const near = [i, j].map(k => edge(k, side, halfAt(k, side) - .02)), top = [i, j].map(k => edge(k, side, halfAt(k, side) + .17)), far = [i, j].map(k => edge(k, side, halfAt(k, side) + .25));
        if (map.inside(...far[0]) > -.12 || map.inside(...far[1]) > -.12) continue;
        const [u0, v0, u1, v1] = parts.kerb, area = i % 4 > 1 ? [u0, v0, (u0 + u1) / 2, v1] : [(u0 + u1) / 2, v0, u1, v1];
        const flat = (p, y) => [p[0], y, p[1]];
        mesh.quad('sheet', [flat(near[0], .003), flat(near[1], .003), flat(top[1], .035), flat(top[0], .035)], area, lit([1, 1, 1], 1, true));
        mesh.quad('sheet', [flat(top[0], .035), flat(top[1], .035), flat(far[1], .003), flat(far[0], .003)], area, lit([.6, .6, .6], 1, true));
      }
      if (!wall[i] || !wall[j]) continue;
      const share = i % long / long, ends = side > 0 ? [1 - share, 1 - share - 1 / long] : [share, share + 1 / long];
      const facing = [-sides[i][0] * side, 0, -sides[i][1] * side], face = (tint, more, full) => { const light = lit(tint, more, full); return (x, y, z) => light(x, y, z, ...facing); };
      // Two boards are hung and one is left out, in turn.
      const board = hung[i], dressed = board && (board.n + which) % 3 < 2 ? parts[dress[(board.n + which * 6) % dress.length]] : null;
      if (dressed && board.ends[0] === 0) begun = wall[i];
      if (dressed && board.ends[1] === 1) named(begun, wall[j], 0, tall, [facing[0], facing[2]]);
      if (sharp(i)) strip('sheet', wall[i], wall[j], 0, tall, parts.arrow, i % 8 / 8, i % 8 / 8 + .125, own(.8));
      else strip('sheet', wall[i], wall[j], 0, tall, dressed ?? parts.concrete, ...(dressed ? board.ends.map(share => side > 0 ? 1 - share : share) : ends), face([1, 1, 1], dressed ? 1.15 : 1, !!dressed));
      // Where the wall begins and ends, its end is closed.
      for (const [k, beside] of [[i, closed ? (i + count - 1) % count : i - 1], [j, next(j)]]) {
        if (!wall[beside] || (!closed && (k === 0 || k === count - 1))) strip('sheet', wall[k], back(k, .1), 0, tall, parts.marker, 0, 1, lit([1, 1, 1], 1.2));
      }
      mesh.quad('sheet', [[...wall[i], 0], [...wall[j], 0], [...back(j, .1), 0], [...back(i, .1), 0]].map(([x, z]) => [x, tall, z]), parts.plain, lit([.62, .62, .6]));
      strip('sheet', back(i, .1), back(j, .1), 0, tall, parts.concrete, ...ends, (x, y, z) => lit([.8, .8, .8])(x, y, z, -facing[0], 0, -facing[2]));
      blockers.push({ x: (wall[i][0] + wall[j][0]) / 2, z: (wall[i][1] + wall[j][1]) / 2, reach: step * .7 });
      // Small lamps run along every wall.
      if (i % Math.max(1, Math.round(1 / step)) === 0) mesh.glow(wall[i][0] + sides[i][0] * side * .05, tall + .025, wall[i][1] + sides[i][1] * side * .05, .06, outer(i, side) ? [.6, .10, .07] : [.55, .38, .22]);
    }
  });
  const pole = (x, z, high, thick, tint) => mesh.block('sheet', x, z, 0, thick, thick, 0, high, parts.plain, null, lit(tint));
  const beam = (a, b, thick, light) => {
    // A bar between two places, as two sheets that cross.
    const [dx, dz] = [b[0] - a[0], b[2] - a[2]], flat = Math.hypot(dx, dz) || 1, across = [-dz / flat * thick / 2, dx / flat * thick / 2];
    mesh.quad('sheet', [[a[0], a[1] - thick / 2, a[2]], [b[0], b[1] - thick / 2, b[2]], [b[0], b[1] + thick / 2, b[2]], [a[0], a[1] + thick / 2, a[2]]], parts.plain, light);
    mesh.quad('sheet', [[a[0] - across[0], a[1], a[2] - across[1]], [b[0] - across[0], b[1], b[2] - across[1]], [b[0] + across[0], b[1], b[2] + across[1]], [a[0] + across[0], a[1], a[2] + across[1]]], parts.plain, light);
  };
  for (const { x, z, hx, hz } of lamps) {
    pole(x, z, 1.7, .05, [.34, .37, .42]);
    // The arm bends over the road.
    let from = [x, 1.7, z];
    for (let k = 1; k <= 4; k++) {
      const turn = k / 4 * Math.PI / 2, to = [x + (hx - x) * (1 - Math.cos(turn)) , 1.7 + .46 * Math.sin(turn), z + (hz - z) * (1 - Math.cos(turn))];
      beam(from, to, .036, own(.05));
      from = to;
    }
    mesh.block('sheet', hx, hz, Math.atan2(hz - z, hx - x), .26, .1, 2.11, 2.16, parts.plain, parts.plain, own(.06));
    mesh.glow(hx, 2.09, hz, .15, [2.3, 1.85, 1.3]);
    mesh.glow(hx, 2.09, hz, .6, [.15, .11, .07]);
    if (replayGlow.street) mesh.glow(hx, 2.09, hz, 1.25, [.16, .12, .08].map(value => value * replayGlow.street));
    blockers.push({ x, z, reach: .1 });
  }

  // What is worth a picture of its own here: its corners, and the way it looks.
  const sights = stands.map(({ x, z, away, along }) => ({ facing: [-away[0], -away[1]],
    corners: [[-1.8, .3], [1.8, .3], [1.8, 2.75], [-1.8, 2.75]].map(([a, y]) => [x + along[0] * a - away[0] * .76, y, z + along[1] * a - away[1] * .76]) }));
  for (const [n, { x, z, away, along }] of stands.entries()) {
    const yaw = Math.atan2(along[1], along[0]), spot = (a, b) => [x + along[0] * a + away[0] * b, z + along[1] * a + away[1] * b], wide = 3.8, rows = 6;
    const front = [-away[0], 0, -away[1]];
    // A piece of the stand, its corners told along it, away from the road, and up.
    const face = (corners, name, light, turned = false) => {
      const [u0, v0, u1, v1] = parts[name];
      mesh.quad('sheet', corners.map(([a, b, y]) => { const [px, pz] = spot(a, b); return [px, y, pz]; }), turned ? [u1, v0, u0, v1] : [u0, v0, u1, v1], light);
    };
    const toward = (tint, [nx, ny, nz], more = 1) => { const light = lit(tint, more); return (px, py, pz) => light(px, py, pz, nx, ny, nz); };
    // How far from the road a place of the stand is: what is deep under the roof has less of the floodlights.
    const depth = (px, pz) => (px - x) * away[0] + (pz - z) * away[1];
    const end = wide / 2, riser = toward([.42, .44, .5], front), tread = toward([.5, .52, .58], [0, 1, 0]), stair = toward([.3, .31, .34], front), stairTop = toward([.5, .46, .32], [0, 1, 0]);
    for (let row = 0; row < rows; row++) {
      const out = -.72 + row * .24, high = .2 + row * .17, below = row ? high - .17 : 0, half = high - .085;
      face([[-end, out, below], [end, out, below], [end, out, high], [-end, out, high]], 'concrete', riser);
      face([[-end, out, high], [end, out, high], [end, out + .24, high], [-end, out + .24, high]], 'plain', tread);
      // Two stairs part the people into three blocks. Each has a step between one row and the next.
      for (const a of replayStandAisles) {
        face([[a - .1, out - .12, below], [a + .1, out - .12, below], [a + .1, out - .12, half], [a - .1, out - .12, half]], 'plain', stair);
        face([[a - .1, out - .12, half], [a + .1, out - .12, half], [a + .1, out, half], [a - .1, out, half]], 'plain', stairTop);
      }
      const level = [2.3, 2, 1.7, 1.4, 1.15, .95][row];
      [[-1.87, -.77], [-.55, .55], [.77, 1.87]].forEach(([from, to], block) => {
        // Only in the last row are people on their feet: lower down they would stand before the boards on the fence.
        // No picture is next to itself, nor shown the same way round close by.
        const turn = row * 3 + block, k = row < 5 ? (turn * 3 + n * 2) % 7 : 7 + (block + n) % 4, turned = turn % 14 >= 7 !== n % 2 > 0, tall = (row < 3 ? .24 : .27) * replayCrowdPlaces[k][3] / 64;
        const light = toward([1, 1, 1], front, level);
        face([[from, out + .13, high], [to, out + .13, high], [to, out + .13, high + tall], [from, out + .13, high + tall]], `people${k}`,
          (px, py, pz) => light(px, py, pz).map(value => value * (py > high ? 1 : .45)), turned);
        // From behind, over the wall, the rows at the back are seen against the light: the same people, as dark shapes.
        if (row > 2) face([[from, out + .14, high], [to, out + .14, high], [to, out + .14, high + tall], [from, out + .14, high + tall]], `people${k}`, [.3, .32, .42], turned);
      });
    }
    // The stand is closed at both ends, along the edges of its rows, and behind as high as the last row. Over that it is open
    // to the roof, so that a camera behind it looks past the people at the road and the lights of the town.
    const sill = 1.05, back = toward([.4, .43, .52], [away[0], 0, away[1]], 1.6);
    for (const side of [-1, 1]) for (let row = 0; row < rows; row++) {
      const from = -.72 + row * .24, high = .2 + row * .17;
      face([[end * side, from, 0], [end * side, from + .24, 0], [end * side, from + .24, high], [end * side, from, high]], 'concrete', toward([.5, .52, .58], [along[0] * side, 0, along[1] * side]));
    }
    const roofAt = b => 2.05 - (b + .75) / 1.65 * .23, warm = [1, .8, .56], lampAt = .2;
    // Lamps lie in a line in the roof, and light it. It is of one thin sheet, and some of that comes through.
    const under = (px, py, pz) => { const level = .07 + .24 * Math.exp(-(((depth(px, pz) - lampAt) / .5) ** 2)); return warm.map(value => value * level); };
    // The sheets of the wall go in three, each as wide as its waves ask for, and every other one turned to go on from the last.
    for (let k = 0; k < 3; k++) { const [from, to] = [-end + wide * k / 3, -end + wide * (k + 1) / 3]; face([[from, .72, 0], [to, .72, 0], [to, .72, sill], [from, .72, sill]], 'steel', back, k === 1); }
    for (const a of [-end, 0, end]) pole(...spot(a, .8), roofAt(.82), .05, [.6, .62, .68]);
    // The roof is no thicker than a sheet: its beams are bands of it, and its lamps are bright places in it. The crane of the
    // broadcast looks out from close under it, and all that hung there would be before the boards of logos. Nor do the lamps
    // glow, for from behind the stand that would lie over the sign and the boards.
    const edge = end + .15, beams = [-1.24, -.41, .41, 1.24].flatMap(a => [a - .025, a + .025]), lamps = [-.825, 0, .825].flatMap(a => [a - .28, a + .28]);
    const roof = (cuts, from, to, [one, other]) => { for (let k = 0; k + 1 < cuts.length; k++)
      face([[cuts[k], from, roofAt(from)], [cuts[k + 1], from, roofAt(from)], [cuts[k + 1], to, roofAt(to)], [cuts[k], to, roofAt(to)]], ...(k % 2 ? other : one)); };
    for (const [from, to] of [[-.75, lampAt - .025], [lampAt + .025, .9]]) roof([-edge, ...beams, edge], from, to, [['steel', under], ['plain', own(.1)]]);
    roof([-edge, ...lamps, edge], lampAt - .026, lampAt + .026, [['plain', own(.1)], ['plain', () => [2.4, 1.9, 1.3]]]);
    // A rail before the first row, lower than their heads and behind the boards on the fence.
    const metal = toward([.9, .94, 1], front);
    const [[lx, lz], [rx, rz]] = [spot(-end, -.7), spot(end, -.7)];
    for (const y of [.3, .39]) beam([lx, y, lz], [rx, y, rz], .016, metal);
    for (let k = 0; k <= 6; k++) { const a = -end + .03 + (wide - .06) * k / 6; face([[a - .01, -.7, .2], [a + .01, -.7, .2], [a + .01, -.7, .39], [a - .01, -.7, .39]], 'plain', metal); }
    const sign = [spot(-1.25, -.76), spot(1.25, -.76)];
    // The sign reads from the road, whichever way round the stand was put up.
    const area = parts.gantry, [u0, v0, u1, v1] = area;
    mesh.quad('sheet', [[sign[0][0], 1.98, sign[0][1]], [sign[1][0], 1.98, sign[1][1]], [sign[1][0], 2.36, sign[1][1]], [sign[0][0], 2.36, sign[0][1]]], [u0, v0, u1, v1], own(1.5));
    // Over it stands a longer one of the logos, lit from within, and two more hang on the fence.
    board('logos0', spot(-1.8, -.76), spot(1.8, -.76), 2.39, 2.75, away, own(1.05));
    for (const [k, name] of [[-1, 'logos4'], [1, 'logos2']]) {
      const ends = [spot(k * .95 - .9, -1.04), spot(k * .95 + .9, -1.04)];
      if (ends.every(end => map.inside(...end) < -.3)) board(name, ...ends, .3, .48, away, (px, py, pz) => lit([1, 1, 1], 1.25, true)(px, py, pz, ...front));
    }
    for (let k = 0; k <= 12; k++) { const [px, pz] = spot(-wide / 2 + wide * k / 12, -.77); mesh.glow(px, 2.0, pz, .09, k % 2 ? [.3, 1.5, 1.8] : [1.8, .4, .9]); }
    for (const a of [-wide / 2 - .5, wide / 2 + .5]) {
      const [px, pz] = spot(a, .1);
      if (!free(px, pz, .1, 0)) continue;
      pole(px, pz, 3.1, .07, [.4, .42, .48]);
      mesh.block('sheet', px, pz, yaw, .6, .06, 3, 3.34, parts.plain, parts.plain, own(.08));
      for (const [k, up] of [[-.2, 3.08], [0, 3.08], [.2, 3.08], [-.2, 3.25], [0, 3.25], [.2, 3.25]]) {
        const [gx, gz] = [px + along[0] * k - away[0] * .06, pz + along[1] * k - away[1] * .06];
        mesh.glow(gx, up, gz, .15, [2.6, 2.9, 3.4]);
      }
      mesh.glow(px - away[0] * .1, 3.17, pz - away[1] * .1, 1.5, [.34, .4, .52]);
      blockers.push({ x: px, z: pz, reach: .4 });
    }
    // A fence between the people and the road.
    for (let k = 0; k < 8; k++) {
      const a = spot(-wide / 2 + wide * k / 8, -1.02), b = spot(-wide / 2 + wide * (k + 1) / 8, -1.02);
      if (map.inside(...a) > -.3 || map.inside(...b) > -.3) continue;
      mesh.quad('sheet', [[a[0], .1, a[1]], [b[0], .1, b[1]], [b[0], .62, b[1]], [a[0], .62, a[1]]], parts.mesh, lit([.9, .95, 1]), 'sheer');
      pole(...a, .64, .025, [.6, .64, .7]);
    }
    for (const a of [-1.6, -.8, 0, .8, 1.6]) { const [px, pz] = spot(a, 0); blockers.push({ x: px, z: pz, reach: 1.1 }); }
  }

  if (gate !== undefined) {
    const [a, b] = [-1, 1].map(side => wallAt(gate, side, .5)), yaw = Math.atan2(b[1] - a[1], b[0] - a[0]), wide = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], along = [Math.cos(yaw), Math.sin(yaw)], out = [-along[1], along[0]];
    for (const way of [1, -1]) named(a, b, 1.02, 1.58 + wide / 10, out.map(value => value * way));
    for (const way of [1, -1]) sights.push({ facing: out.map(value => value * way), corners: [[a, .2], [b, .2], [b, 1.58 + wide / 10], [a, 1.58 + wide / 10]].map(([[x, z], y]) => [x, y, z]) });
    for (const foot of [a, b]) {
      mesh.block('sheet', foot[0], foot[1], yaw, .14, .14, 0, 1.5, parts.plain, null, lit([.3, .32, .36]));
      blockers.push({ x: foot[0], z: foot[1], reach: .15 });
    }
    for (const by of [-.09, .09]) {
      const ends = by < 0 ? [b, a] : [a, b], place = ends.map(([x, z]) => [x + out[0] * by, z + out[1] * by]);
      mesh.quad('sheet', [[place[0][0], 1.18, place[0][1]], [place[1][0], 1.18, place[1][1]], [place[1][0], 1.56, place[1][1]], [place[0][0], 1.56, place[0][1]]], parts.gantry, own(1.45));
      // The logos stand on top of the gate, as high as their length asks for.
      strip('sheet', ...place, 1.58, 1.58 + wide / 10, parts[by < 0 ? 'logos0' : 'logos2'], 0, 1, own(1.05));
    }
    for (let k = 0; k <= 4; k++) blockers.push({ x: mid[0] + along[0] * wide * (k / 4 - .5), z: mid[1] + along[1] * wide * (k / 4 - .5), reach: .4 });
  }

  // Poles to clip with the nose of the car, at the middle of every bend.
  for (let i = 0; i < last; i++) {
    const at = k => bends[closed ? (i + k + count) % count : Math.max(0, Math.min(count - 1, i + k))], side = Math.sign(bends[i]), sharp = Math.abs(bends[i]);
    if (sharp < .28 || Array.from({ length: 21 }, (_, k) => k - 10).filter(Boolean).some(k => Math.abs(at(k)) > sharp || (Math.abs(at(k)) === sharp && k < 0))) continue;
    const [x, z] = edge(i, side, halfAt(i, side) + .33);
    if (map.inside(x, z) > -.25) continue;
    mesh.block('sheet', x, z, .4, .055, .055, 0, .42, parts.marker, parts.plain, lit([1.2, 1.2, 1.2], 1.4));
    mesh.glow(x, .45, z, .16, [2.4, .9, .25]);
    blockers.push({ x, z, reach: .08 });
  }

  // Boxes from the harbor, stacked about the quay.
  const paints = [[.75, .18, .12], [.12, .32, .55], [.72, .45, .1], [.14, .42, .32], [.5, .5, .52]];
  for (let n = 0, tries = 0; n < 26 && tries < 400; tries++) {
    const x = room.left + 1 + random() * (room.right - room.left - 2), z = room.far + 1 + random() * (room.close - room.far - 2);
    const rows = 1 + Math.floor(random() * 3), yaw = (random() < .5 ? 0 : Math.PI / 2) + (random() - .5) * .08;
    if (map.inside(x, z) > -.99 || !free(x, z, 1.7, rows * .6) || stands.some(stand => Math.hypot(stand.x - x, stand.z - z) < 4)) continue;
    // Kept to the rim, so that the middle of the circuit is open to look over.
    if (Math.min(x - room.left, room.right - x, z - room.far, room.close - z) > 7) continue;
    for (let row = 0; row < rows; row++) mesh.block('sheet', x + (random() - .5) * .1, z, yaw, 1.45, .58, row * .6, row * .6 + .59, parts.steel, parts.plain, lit(paints[Math.floor(random() * paints.length)], 2.4));
    blockers.push({ x, z, reach: .85 });
    n++;
  }
  // Lamps along the edge of the quay.
  const [cx, cz, hx, hz] = island;
  for (let k = 0; k < 72; k++) {
    const turn = k / 72 * Math.PI * 2, far = Math.min((hx + 2.7) / Math.max(1e-6, Math.abs(Math.cos(turn))), (hz + 2.7) / Math.max(1e-6, Math.abs(Math.sin(turn))));
    mesh.glow(cx + Math.cos(turn) * far, .1, cz + Math.sin(turn) * far, .11, [.16, .28, .34]);
  }

  // The town across the water: towers all around in three rows, each a block with windows, and red lamps on the tallest.
  const span = Math.max(hx, hz);
  for (let ring = 0; ring < 3; ring++) {
    const many = [64, 76, 84][ring];
    for (let i = 0; i < many; i++) {
      const turn = (i + random() * .7) / many * Math.PI * 2, far = span + [62, 100, 150][ring] + random() * 24;
      const wide = 3.5 + random() * 6, high = [2, 4, 8][ring] + random() ** 2.4 * [13, 30, 50][ring];
      const x = cx + Math.cos(turn) * far, z = cz + Math.sin(turn) * far, u = Math.floor(random() * 32) / 32, v = Math.floor(random() * 32) / 32, bright = [.75, .6, .5][ring] * (.6 + random() * .8);
      mesh.block('towers', x, z, turn + (random() - .5) * .5, wide, wide * .8, 0, high, (w, h) => [u, v, u + Math.round(w * 2.6) / 32, v + Math.round(h * 2.4) / 32], null, () => [bright, bright, bright]);
      if (high > 24) mesh.glow(x, high + .5, z, 1.3, [.9, .06, .05]);
      else if (random() < .3) {
        // Of the signs on the houses one in four is lit, and none is gaudy.
        const up = high * (.5 + random() * .4), color = [[.5, .36, .22], [.24, .36, .48], [.52, .4, .24]][Math.floor(random() * 3)];
        if (i % 4 === 1) mesh.glow(x - Math.cos(turn) * wide * .6, up, z - Math.sin(turn) * wide * .6, 1.3, color);
      }
    }
  }
  // A bridge hung over the bay, and a wheel of lights on the shore.
  const bay = -.9, bridge = span + 30, over = [Math.cos(bay), Math.sin(bay)], way = [-over[1], over[0]], base = [cx + over[0] * bridge, cz + over[1] * bridge];
  const deck = k => [base[0] + way[0] * k, base[1] + way[1] * k];
  mesh.block('sheet', ...base, Math.atan2(way[1], way[0]), 110, 1, 3.2, 3.7, parts.plain, parts.plain, () => [.05, .055, .085]);
  for (const k of [-20, 20]) {
    mesh.block('sheet', ...deck(k), Math.atan2(way[1], way[0]), 1, 1.2, 0, 15, parts.plain, parts.plain, () => [.16, .17, .25]);
    mesh.glow(...[deck(k)].map(([x, z]) => [x, 15.6, z])[0], 1.4, [.9, .06, .05]);
  }
  for (let k = -54; k <= 54; k += 1.5) {
    const [x, z] = deck(k), hang = Math.abs(k) <= 20 ? 4.6 + (k / 20) ** 2 * 10 : Math.max(3.8, 14.6 - (Math.abs(k) - 20) * .36);
    mesh.glow(x, hang, z, .45, [.34, .38, .46]);
    if (k % 3 === 0) mesh.glow(x, 3.9, z, .5, [.6, .4, .22]);
  }
  const hub = [cx + Math.cos(bay + 1.5) * (span + 34), 8.6, cz + Math.sin(bay + 1.5) * (span + 34)], around = [-Math.sin(bay + 1.5), Math.cos(bay + 1.5)];
  for (let k = 0; k < 48; k++) {
    const turn = k / 48 * Math.PI * 2, color = [.42, .38, .32];
    for (const r of k % 2 ? [] : k % 8 ? [7.5] : [7.5, 5.6, 3.7, 1.8]) mesh.glow(hub[0] + around[0] * Math.cos(turn) * r, hub[1] + Math.sin(turn) * r, hub[2] + around[1] * Math.cos(turn) * r, .55, color);
  }
  for (const k of [-3, 3]) beam([hub[0] + around[0] * k, 0, hub[2] + around[1] * k], hub, .3, own(.12));

  // The light on the ground, as a picture from above.
  const size = 192, glowing = new Uint8Array(size * size * 4), left = room.left - 4, front = room.far - 4, broad = room.right - room.left + 8, deep = room.close - room.far + 8;
  for (let row = 0; row < size; row++) for (let col = 0; col < size; col++) {
    const rim = Math.min(row, col, size - 1 - row, size - 1 - col) > 0 ? 1 : 0;
    lightOn(left + (col + .5) / size * broad, 0, front + (row + .5) / size * deep).forEach((value, k) => { glowing[(row * size + col) * 4 + k] = 255 * Math.min(1, Math.sqrt(value / 1.35)) * rim; });
  }
  const scene = createReplayScene({ look: replayNightLook, map, mesh, blockers, mirrored: true, uniforms: { island },
    extra: { width: size, height: size, pixels: glowing, bounds: [left, front, 1 / broad, 1 / deep] },
    sheets: { sheet: { image: sheet }, towers: { image: paintReplayTowers(), repeats: true } } });
  if (!scene) return null;

  // People take pictures as a car comes by sideways: the flashes of one moment are the same whenever it is shown.
  const flashesAt = ({ time = 0, cars = [] }) => {
    const [car] = cars, flashes = [];
    if (!car) return flashes;
    const beat = Math.floor(time * 12);
    stands.forEach(({ x, z, along, away }, n) => {
      if (Math.hypot(car.x - x, car.z - z) > 5.5) return;
      const chance = garageRandom(1 + beat * 31 + n * 977);
      chance();
      if (chance() > .6) return;
      const row = Math.floor(chance() * 6), seat = (chance() - .5) * 3.6, b = -.62 + row * .24;
      // Nobody sits on a stair: it comes from the seat beside it.
      const stair = replayStandAisles.find(at => Math.abs(seat - at) < .14), a = stair === undefined ? seat : stair + (seat < stair ? -.14 : .14);
      flashes.push([x + along[0] * a + away[0] * b, .44 + row * .17, z + along[1] * a + away[1] * b, .34, [4.2, 4.6, 5.4]]);
    });
    return flashes;
  };
  return {
    // No mat lies on this road: the place of the filmed floor is taken by nothing.
    ground: { paint: () => true },
    // The lamps of the cars are part of the light here.
    ownBeams: true,
    // `wet` tells how much of a light the ground shows at a place: only the road does.
    // A dark sky over the lights of the town, and the lamps of the road that run along the body.
    air: { sky: [.010, .016, .042], horizon: [.19, .165, .175], ground: [.028, .026, .034], lamps: [1.45, 1.15, .82], every: 3.4, high: 1.9, sun: .12, dark: 1, wet: (x, z) => Math.max(0, Math.min(1, map.inside(x, z) * 8)), ...replayCarFinish },
    // Under a lamp the car is lit warm, before a stand white, and between them it falls into the dark.
    lightAt: (x, z) => lightOn(x, .2, z).map((value, k) => Math.min(1.2, [.62, .60, .62][k] + value * [.72, .7, .66][k])),
    paintGround: (ctx, camera, focal, near, eye, moment) => scene.paint(ctx, camera, focal, eye, moment, flashesAt(moment ?? {})),
    paintRoom() {},
    paintFront: scene.paintFront,
    standing: standReplayMesh(mesh, course),
    sights,
    boards,
    dispose: scene.dispose,
  };
}
