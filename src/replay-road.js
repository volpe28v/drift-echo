// A road at night, laid along the line that was driven: the car slides where it slid, and the place around it is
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

function createReplayRoad(course) {
  const road = replayRoadLine(course);
  if (!road) return null;
  const { line, closed, step } = road, count = line.length, { sides, edge, halves } = replayRoadShape(road);
  const halfAt = (i, side) => halves[side < 0 ? 0 : 1][i];
  const kerbs = [-1, 1].map(side => line.map((_, i) => {
    const out = halfAt(i, side) + .16, [x, z] = edge(i, side, out);
    // A wall stands only where no stretch of the road runs: not its own, and not another that passes close by.
    return line.every(([px, pz], j) => {
      const across = (x - px) * sides[j][0] + (z - pz) * sides[j][1];
      return Math.hypot(x - px, z - pz) >= Math.min(out, halfAt(j, across < 0 ? -1 : 1) + .1) - .05;
    }) ? [x, z] : null;
  }));
  // Lamps stand along one side, an even way apart, each reaching over the road.
  const lamps = [], every = Math.max(8, Math.round(4.5 / step));
  for (let i = 0; i < count; i += every) {
    for (const side of [1, -1]) {
      if (!kerbs[side < 0 ? 0 : 1][i]) continue;
      const [x, z] = edge(i, side, halfAt(i, side) + .36), [hx, hz] = edge(i, side, Math.max(0, halfAt(i, side) - .7));
      lamps.push({ x, z, hx, hz });
      break;
    }
  }
  // The town far off: dark blocks with lit windows all around.
  const random = garageRandom(41), xs = line.map(p => p[0]), zs = line.map(p => p[1]);
  const midX = (Math.min(...xs) + Math.max(...xs)) / 2, midZ = (Math.min(...zs) + Math.max(...zs)) / 2;
  const far = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) / 2;
  const blocks = [], windows = [];
  for (let i = 0; i < 64; i++) {
    const turn = (i + random() * .8) / 64 * Math.PI * 2, away = far + 40 + random() * 70;
    const wide = 5 + random() * 9, tall = 6 + random() * random() * 34;
    const cx = midX + Math.cos(turn) * away, cz = midZ + Math.sin(turn) * away, tx = -Math.sin(turn), tz = Math.cos(turn);
    blocks.push({ away, a: [cx - tx * wide / 2, cz - tz * wide / 2], b: [cx + tx * wide / 2, cz + tz * wide / 2], tall });
    const tone = random() < .7 ? '255,214,150' : '170,210,255';
    for (let n = 0; n < 6 + tall * 1.1; n++) {
      const along = (random() - .5) * wide * .86;
      windows.push({ x: cx + tx * along, y: 1 + random() * (tall - 1.6), z: cz + tz * along, color: `rgba(${tone},${(.35 + random() * .6).toFixed(2)})` });
    }
  }
  blocks.sort((a, b) => b.away - a.away);

  // How brightly the lamps light a place on the ground, from 0 in the dark to 1 right under one.
  const litAt = (x, z) => {
    let level = 0;
    for (const lamp of lamps) level += Math.exp(-((lamp.hx - x) ** 2 + (lamp.hz - z) ** 2) / 3.4);
    return Math.min(1, level);
  };
  const tone = (dark, lit, level) => `rgb(${dark.map((value, k) => Math.round(value + (lit[k] - value) * level)).join(',')})`;
  const last = closed ? count : count - 1, next = i => (i + 1) % count;
  // The road in small pieces, six across, each as bright as the lamps make it there: the light falls off evenly
  // from piece to piece, with no edge of its own.
  const across = 6, shades = 24;
  const lanes = line.map((_, i) => Array.from({ length: across + 1 }, (_, k) => {
    const out = -halfAt(i, -1) - .16 + (halfAt(i, -1) + halfAt(i, 1) + .32) * k / across;
    return [line[i][0] + sides[i][0] * out, line[i][1] + sides[i][1] * out];
  }));
  const pieces = Array.from({ length: shades }, () => []);
  for (let i = 0; i < last; i++) {
    for (let k = 0; k < across; k++) {
      const [ax, az] = lanes[i][k], [bx, bz] = lanes[next(i)][k + 1];
      pieces[Math.min(shades - 1, Math.floor(litAt((ax + bx) / 2, (az + bz) / 2) * shades))].push([i, k]);
    }
  }
  const asphalt = Array.from({ length: shades }, (_, level) => tone([17, 19, 24], [78, 67, 56], (level / (shades - 1)) ** 1.5));
  // The walls piece by piece, and the lamps: whatever stands up from the ground, to be drawn from the furthest on.
  const standing = [];
  [-1, 1].forEach((side, which) => {
    const kerb = kerbs[which];
    for (let i = 0; i < last; i++) {
      const j = next(i);
      if (!kerb[i] || !kerb[j]) continue;
      const level = litAt((kerb[i][0] + kerb[j][0]) / 2, (kerb[i][1] + kerb[j][1]) / 2);
      const back = k => [kerb[k][0] + sides[k][0] * side * .09, kerb[k][1] + sides[k][1] * side * .09];
      standing.push({ wall: true, a: kerb[i], b: kerb[j], backA: back(i), backB: back(j),
        face: tone([30, 33, 40], [112, 101, 90], level), top: tone([46, 50, 58], [150, 138, 124], level), light: i % Math.max(1, Math.round(1.25 / step)) === 0 });
    }
  });
  for (const lamp of lamps) standing.push({ lamp });
  const high = .2;

  let seen = null;
  // What is needed to draw on the picture as the camera sees it now.
  function pencil(ctx, camera, focal, near) {
    const { width, height } = ctx.canvas;
    // A shape in the world, cut where it passes behind the eye, as a path on the picture.
    const trace = points => {
      let drawn = 0;
      for (let i = 0; i < points.length; i++) {
        const a = points[i], b = points[(i + 1) % points.length];
        if (a[2] >= near) {
          const x = width / 2 + a[0] * focal / a[2], y = height / 2 - a[1] * focal / a[2];
          if (drawn++) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        }
        if ((a[2] < near) !== (b[2] < near)) {
          const w = (near - a[2]) / (b[2] - a[2]);
          const x = width / 2 + (a[0] + (b[0] - a[0]) * w) * focal / near, y = height / 2 - (a[1] + (b[1] - a[1]) * w) * focal / near;
          if (drawn++) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        }
      }
      if (drawn) ctx.closePath();
    };
    const fill = (color, shapes, seam = false) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (const shape of shapes) trace(shape);
      ctx.fill();
      // Pieces that meet are drawn a hair over each other, so that nothing of what lies under shows between them.
      if (seam) { ctx.strokeStyle = color; ctx.stroke(); }
    };
    const spot = point => point[2] < near ? null : [width / 2 + point[0] * focal / point[2], height / 2 - point[1] * focal / point[2], focal / point[2]];
    return { width, height, camera, trace, fill, spot };
  }
  // One thing that stands, with or without the glow of its lamp.
  function stand(ctx, { camera, fill, spot }, thing, near, glowing) {
    if (thing.wall) {
      const { a, b, backA, backB } = thing;
      const footA = camera(a[0], 0, a[1]), footB = camera(b[0], 0, b[1]), topA = camera(a[0], high, a[1]), topB = camera(b[0], high, b[1]);
      if (footA[2] < near && footB[2] < near) return;
      fill(thing.face, [[footA, footB, topB, topA]], true);
      fill(thing.top, [[topA, topB, camera(backB[0], high, backB[1]), camera(backA[0], high, backA[1])]], true);
      if (thing.light) {
        const at = spot(camera(a[0], high + .035, a[1]));
        if (at) {
          const size = Math.max(1.2, Math.min(8, at[2] * .05));
          ctx.fillStyle = '#ffb347';
          ctx.fillRect(at[0] - size / 2, at[1] - size / 2, size, size);
        }
      }
      return;
    }
    const { lamp } = thing, foot = camera(lamp.x, 0, lamp.z), top = camera(lamp.x, 2.2, lamp.z), head = camera(lamp.hx, 2.12, lamp.hz);
    if (top[2] < near || head[2] < near) return;
    const up = spot(top), light = spot(head), down = spot(foot[2] < near ? top : foot);
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#2c3038';
    ctx.lineWidth = Math.max(1, up[2] * .032);
    ctx.beginPath();
    ctx.moveTo(down[0], down[1]);
    ctx.lineTo(up[0], up[1]);
    ctx.stroke();
    ctx.lineWidth = Math.max(1, up[2] * .022);
    ctx.beginPath();
    ctx.moveTo(up[0], up[1]);
    ctx.lineTo(light[0], light[1]);
    ctx.stroke();
    if (!glowing) return;
    const glow = Math.max(3, light[2] * 1.1);
    ctx.globalCompositeOperation = 'lighter';
    const shine = ctx.createRadialGradient(light[0], light[1], 0, light[0], light[1], glow);
    shine.addColorStop(0, 'rgba(255,222,176,1)');
    shine.addColorStop(.1, 'rgba(255,190,120,.6)');
    shine.addColorStop(.4, 'rgba(255,160,84,.12)');
    shine.addColorStop(1, 'rgba(255,150,70,0)');
    ctx.fillStyle = shine;
    ctx.fillRect(light[0] - glow, light[1] - glow, glow * 2, glow * 2);
    ctx.globalCompositeOperation = 'source-over';
  }

  return {
    // No mat lies on this road: the place of the filmed floor is taken by nothing.
    ground: { paint: () => true, covers: null },
    // Under a lamp the car is lit warm, and between two it falls into the dark.
    lightAt(x, z) {
      const level = litAt(x, z);
      return [.4 + .6 * level, .4 + .52 * level, .44 + .38 * level];
    },
    paintGround(ctx, camera, focal, near, eye) {
      const pen = pencil(ctx, camera, focal, near), { width, height, fill, spot } = pen;
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.lineJoin = 'round';
      ctx.lineWidth = 1;
      ctx.fillStyle = '#04060b';
      ctx.fillRect(0, 0, width, height);
      // The glow of the town over the horizon, in rings that fade upward.
      const ring = (high, color) => {
        const shapes = [], away = 420;
        for (let i = 0; i < 16; i++) {
          const a = i / 16 * Math.PI * 2, b = (i + 1) / 16 * Math.PI * 2;
          shapes.push([camera(eye[0] + Math.cos(a) * away, 0, eye[2] + Math.sin(a) * away), camera(eye[0] + Math.cos(b) * away, 0, eye[2] + Math.sin(b) * away),
            camera(eye[0] + Math.cos(b) * away, high, eye[2] + Math.sin(b) * away), camera(eye[0] + Math.cos(a) * away, high, eye[2] + Math.sin(a) * away)]);
        }
        fill(color, shapes, true);
      };
      [[230, '#060812'], [150, '#080b17'], [100, '#0a0e1d'], [64, '#0d1224'], [40, '#11172b'], [24, '#161b32'], [13, '#1c2039'], [6, '#25253f']]
        .forEach(([high, color]) => ring(high, color));
      fill('#090c15', blocks.map(({ a, b, tall }) => [camera(a[0], 0, a[1]), camera(b[0], 0, b[1]), camera(b[0], tall, b[1]), camera(a[0], tall, a[1])]));
      for (const lit of windows) {
        const at = spot(camera(lit.x, lit.y, lit.z));
        if (!at) continue;
        const size = Math.max(1, Math.min(3, at[2] * .5));
        ctx.fillStyle = lit.color;
        ctx.fillRect(at[0] - size / 2, at[1] - size / 2, size, size);
      }
      // The ground out to the town.
      const out = 500;
      fill('#06080c', [[camera(eye[0] - out, 0, eye[2] - out), camera(eye[0] + out, 0, eye[2] - out), camera(eye[0] + out, 0, eye[2] + out), camera(eye[0] - out, 0, eye[2] + out)]]);

      // The road, the darkest pieces first.
      const lane = lanes.map(row => row.map(([x, z]) => camera(x, 0, z)));
      pieces.forEach((list, level) => {
        if (list.length) fill(asphalt[level], list.map(([i, k]) => [lane[i][k], lane[next(i)][k], lane[next(i)][k + 1], lane[i][k + 1]]), true);
      });
      // A line at each side, where the road has a side, and a broken one down the middle where it has both.
      const flat = (side, inward) => line.map((_, i) => { const [x, z] = edge(i, side, halfAt(i, side) - inward); return camera(x, 0, z); });
      const strip = (a, b, keep) => {
        const shapes = [];
        for (let i = 0; i < last; i++) if (keep(i)) shapes.push([a[i], a[next(i)], b[next(i)], b[i]]);
        return shapes;
      };
      const walled = which => i => kerbs[which][i] && kerbs[which][next(i)];
      ctx.globalAlpha = .6;
      fill('#d9dade', strip(flat(-1, .13), flat(-1, .07), walled(0)));
      fill('#d9dade', strip(flat(1, .13), flat(1, .07), walled(1)));
      const middle = (shift) => line.map((_, i) => {
        const centre = (halfAt(i, 1) - halfAt(i, -1)) / 2 + shift;
        return camera(line[i][0] + sides[i][0] * centre, 0, line[i][1] + sides[i][1] * centre);
      });
      const dash = Math.max(1, Math.round(.9 / step));
      fill('#cfc9a6', strip(middle(-.03), middle(.03), i => walled(0)(i) && walled(1)(i) && Math.floor(i / dash) % 3 === 0));
      ctx.globalAlpha = 1;
      // What stands on the ground is drawn later, the furthest first, so that the nearer hides it.
      const depth = thing => thing.wall
        ? (camera(thing.a[0], 0, thing.a[1])[2] + camera(thing.b[0], 0, thing.b[1])[2]) / 2 : camera(thing.lamp.x, 0, thing.lamp.z)[2];
      const order = standing.map(thing => ({ thing, far: depth(thing) })).filter(({ far }) => far > -2).sort((a, b) => b.far - a.far);
      ctx.restore();
      seen = { order, pen, near, eye };
      return true;
    },
    // After the light of the car's lamps is on the road: the walls and the lamps, which that light is not painted on.
    paintRoom(ctx) {
      if (!seen) return;
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.lineJoin = 'round';
      ctx.lineWidth = 1;
      for (const { thing } of seen.order) stand(ctx, seen.pen, thing, seen.near, true);
      ctx.restore();
    },
    // Once the cars are in the picture: whatever stands between the eye and a car is drawn again, over it.
    paintFront(ctx, cars) {
      if (!seen) return;
      const { order, pen, near, eye } = seen;
      // Whether a piece of wall hides some of the car: the way from the eye to the car goes through it.
      const hides = (thing, car) => {
        const dx = car.x - eye[0], dz = car.z - eye[2], long = Math.hypot(dx, dz);
        if (long < .01) return false;
        const sx = thing.b[0] - thing.a[0], sz = thing.b[1] - thing.a[1], length = Math.hypot(sx, sz);
        const eyeSide = sx * (eye[2] - thing.a[1]) - sz * (eye[0] - thing.a[0]), carSide = sx * (car.z - thing.a[1]) - sz * (car.x - thing.a[0]);
        if (eyeSide * carSide >= 0 || length < 1e-6) return false;
        // Where the way from the eye to the car goes through the line of the piece: on the piece itself, or within
        // a third of a car past either end, for the car is wider than the one point it is taken for. A piece that
        // runs along beside that way, as the wall a car slides along does, is gone through far from itself, if at
        // all, and hides nothing.
        const share = eyeSide / (eyeSide - carSide), x = eye[0] + dx * share, z = eye[2] + dz * share;
        const along = ((x - thing.a[0]) * sx + (z - thing.a[1]) * sz) / length;
        return along > -.33 && along < length + .33;
      };
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.lineJoin = 'round';
      ctx.lineWidth = 1;
      const far = (x, z) => Math.hypot(x - eye[0], z - eye[2]);
      for (const { thing } of order) {
        const [x, z] = thing.wall ? [(thing.a[0] + thing.b[0]) / 2, (thing.a[1] + thing.b[1]) / 2] : [thing.lamp.x, thing.lamp.z];
        const stands = car => thing.wall ? hides(thing, car) : far(x, z) < far(car.x, car.z) - .3;
        // What hides one car is not drawn over another that stands before it: a wall between the eye and a car far
        // off, as one parked beyond the road, lies behind the car that slides along this side of it.
        const behind = car => {
          const dx = car.x - eye[0], dz = car.z - eye[2], long = Math.hypot(dx, dz);
          if (long < .01 || far(x, z) <= long) return false;
          const deep = ((x - eye[0]) * dx + (z - eye[2]) * dz) / long;
          return deep > 0 && Math.abs(((z - eye[2]) * dx - (x - eye[0]) * dz) / long) * long / deep < 1.1;
        };
        if (cars.some(stands) && !cars.some(car => !stands(car) && behind(car))) stand(ctx, pen, thing, near, false);
      }
      ctx.restore();
    },
    dispose() {},
  };
}

// A rally stage by day, laid along the line that was driven: a road of gravel and earth through grass, with the ruts
// of the wheels where the car really ran, a wood far off all around and an open sky. Its ground is no shapes of one
// colour each: every point of the picture is worked out for itself, from a map of the road and from grain that
// repeats, so that the earth looks like earth however near the eye comes.
function createReplayDirt(course) {
  const road = typeof document === 'undefined' ? null : replayRoadLine(course);
  if (!road) return null;
  const { line, driven } = road, { sides, halves } = replayRoadShape(road);
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false });
  if (!gl || gl.isContextLost()) return null;
  const program = gl.createProgram();
  const shaders = [
    [gl.VERTEX_SHADER, `
      attribute vec3 camera;
      attribute vec3 place;
      attribute vec2 uv;
      uniform vec4 projection;
      varying vec3 at;
      varying vec2 st;
      void main() {
        gl_Position = vec4(camera.xy * projection.xy, projection.z * camera.z + projection.w, camera.z);
        at = place;
        st = uv;
      }
    `],
    [gl.FRAGMENT_SHADER, `
      #ifdef GL_FRAGMENT_PRECISION_HIGH
      precision highp float;
      #else
      precision mediump float;
      #endif
      uniform sampler2D map, grain, wood;
      uniform vec4 bounds;
      uniform vec3 eye;
      uniform vec2 what;
      varying vec3 at;
      varying vec2 st;
      const vec3 haze = vec3(.70, .78, .86);
      // Darks are let fall deeper and lights stand out, as in sunlight.
      vec3 deepen(vec3 color) { return mix(color, color * color * (3. - 2. * color), .7); }
      void main() {
        if (what.x < .5) {
          // The sky: pale at the horizon and deep overhead, with clouds drifting flat above.
          vec3 way = normalize(at - eye);
          float up = max(way.y, 0.);
          vec3 color = mix(haze, vec3(.10, .29, .68), pow(up, .55));
          vec2 over = way.xz / (up + .1) * .11;
          float cloud = texture2D(grain, over).b * .62 + texture2D(grain, over * 3.1 + .4).g * .38;
          // Each cloud is white above and grey beneath, where it is thick.
          float thick = smoothstep(.5, .72, cloud);
          color = mix(color, mix(vec3(1., .99, .96), vec3(.62, .66, .73), smoothstep(.66, .9, cloud)), thick * .9 * smoothstep(.02, .2, up));
          gl_FragColor = vec4(color, 1.);
        } else if (what.x < 1.5) {
          vec2 p = at.xz;
          float far = length(at - eye);
          vec4 m = texture2D(map, (p - bounds.xy) * bounds.zw);
          vec4 fine = texture2D(grain, p * .83), mid = texture2D(grain, p * .137 + .31), wide = texture2D(grain, p * .029 + .7);
          // Near the eye the grains themselves show. Far off they are too small to.
          float close = 1. - smoothstep(4., 16., far);
          // The road has a rough edge: the grass has grown in here and the gravel been thrown far out there, in
          // bays and tongues of every size.
          vec4 part = texture2D(grain, p * .41 + .13);
          float ragged = (mid.g - .5) * .62 + (part.b - .5) * .5 + (part.g - .5) * .3 + (fine.r - .5) * .26 * close;
          float onRoad = smoothstep(.42, .58, m.r + ragged);
          vec3 earth = mix(vec3(.30, .21, .13), vec3(.70, .55, .36), mid.b * .55 + wide.g * .45);
          earth *= .88 + .24 * mix(.5, fine.r, close);
          // Where the wheels run the earth is packed dark and smooth, and loose stones lie everywhere else.
          float rut = min(1., m.g * 1.25) * (.75 + .25 * mid.g);
          earth = mix(earth, vec3(.20, .14, .09) * (.9 + .2 * fine.g), rut * .78);
          earth += vec3(.3, .28, .25) * smoothstep(.55, .9, fine.a) * (1. - rut) * close;
          vec3 grass = mix(vec3(.07, .16, .04), vec3(.36, .44, .13), mid.g * .6 + wide.b * .4);
          grass = mix(grass, vec3(.5, .42, .22), smoothstep(.56, .8, wide.g) * .7);
          grass *= .6 + .8 * mix(.5, fine.g, close);
          // Right at the edge of the road the ground is bare and dark, in the shadow of the grass.
          float verge = onRoad * (1. - onRoad) * 4.;
          vec3 color = deepen(mix(grass, earth, onRoad) * (1. - .4 * verge));
          gl_FragColor = vec4(mix(color, haze, 1. - exp(-far * .0055)), 1.);
        } else {
          // The wood, paler the further off it stands.
          vec4 tree = texture2D(wood, st);
          gl_FragColor = vec4(mix(deepen(tree.rgb), haze, what.y), tree.a);
        }
      }
    `],
  ].map(([type, code]) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    return shader;
  });
  gl.linkProgram(program);
  for (const shader of shaders) gl.deleteShader(shader);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  gl.useProgram(program);

  // The map of the road, seen from above: how much each place is road, and how much the wheels have run on it.
  const xs = line.map(point => point[0]), zs = line.map(point => point[1]), margin = 5;
  const left = Math.min(...xs) - margin, front = Math.min(...zs) - margin;
  const wide = Math.max(...xs) + margin - left, deep = Math.max(...zs) + margin - front;
  const density = Math.min(40, 1024 / Math.max(wide, deep));
  const sheet = Object.assign(document.createElement('canvas'), { width: Math.ceil(wide * density), height: Math.ceil(deep * density) });
  const pen = sheet.getContext('2d');
  const spot = (x, z) => [(x - left) * density, (z - front) * density];
  pen.fillStyle = '#000';
  pen.fillRect(0, 0, sheet.width, sheet.height);
  pen.globalCompositeOperation = 'lighten';
  line.forEach(([x, z], i) => {
    const half = (halves[0][i] + halves[1][i]) / 2 - .15, shift = (halves[1][i] - halves[0][i]) / 2;
    const [cx, cy] = spot(x + sides[i][0] * shift, z + sides[i][1] * shift), reach = (half + .9) * density;
    const fade = pen.createRadialGradient(cx, cy, 0, cx, cy, reach);
    fade.addColorStop(0, '#f00');
    fade.addColorStop(Math.max(0, (half - .6) / (half + .9)), '#f00');
    fade.addColorStop(1, '#000');
    pen.fillStyle = fade;
    pen.fillRect(cx - reach, cy - reach, reach * 2, reach * 2);
  });
  // The ruts: a pair along the middle of the road, as any car leaves, and a pair wherever this car ran, each pass
  // packing the earth a little more.
  pen.globalCompositeOperation = 'lighter';
  pen.lineCap = pen.lineJoin = 'round';
  const tracks = (points, strength, across) => {
    for (const side of [-1, 1]) {
      pen.strokeStyle = `rgb(0,${Math.round(255 * strength)},0)`;
      pen.lineWidth = across * density;
      pen.beginPath();
      let before = null;
      points.forEach(([x, z], i) => {
        const [ax, az] = points[Math.max(0, i - 1)], [bx, bz] = points[Math.min(points.length - 1, i + 1)], long = Math.hypot(bx - ax, bz - az) || 1;
        const here = spot(x - (bz - az) / long * side * .18, z + (bx - ax) / long * side * .18);
        if (before && Math.hypot(x - before[0], z - before[1]) < 1.2) pen.lineTo(...here); else pen.moveTo(...here);
        before = [x, z];
      });
      pen.stroke();
    }
  };
  tracks(road.closed ? [...line, line[0]] : line, .34, .16);
  tracks(driven, .16, .11);

  // Grain that repeats without a seam: fine, middling and broad, and stones strewn thinly.
  const size = 256, grains = new Uint8Array(size * size * 4), random = garageRandom(97);
  const rough = cells => {
    const values = Array.from({ length: cells * cells }, () => random());
    return (x, y) => {
      const u = x / size * cells, v = y / size * cells, i = Math.floor(u), j = Math.floor(v);
      const fx = (u - i) ** 2 * (3 - 2 * (u - i)), fy = (v - j) ** 2 * (3 - 2 * (v - j));
      const value = (a, b) => values[(b % cells) * cells + a % cells];
      return (value(i, j) * (1 - fx) + value(i + 1, j) * fx) * (1 - fy) + (value(i, j + 1) * (1 - fx) + value(i + 1, j + 1) * fx) * fy;
    };
  };
  const layers = [[rough(128), rough(64)], [rough(32), rough(16)], [rough(8), rough(4)]];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      layers.forEach(([small, large], channel) => { grains[i + channel] = Math.round(255 * (small(x, y) * .45 + large(x, y) * .55)); });
      grains[i + 3] = random() > .93 ? Math.round(120 + random() * 135) : 0;
    }
  }

  // The wood as it shows over the fields: firs side by side, with the brush under them.
  const firs = Object.assign(document.createElement('canvas'), { width: 1024, height: 128 }), brush = firs.getContext('2d');
  for (let layer = 0; layer < 2; layer++) {
    for (let n = 0; n < 70; n++) {
      const x = random() * 1024, tall = (layer ? 50 : 70) + random() * (layer ? 50 : 58), half = tall * (.17 + random() * .07), green = random();
      brush.fillStyle = `rgb(${Math.round((layer ? 20 : 44) + green * 22)},${Math.round((layer ? 44 : 74) + green * 30)},${Math.round((layer ? 24 : 44) + green * 14)})`;
      // Drawn again a sheet to either side, so that the wood goes round without a seam.
      for (const shift of [-1024, 0, 1024]) {
        for (const [from, to, share] of [[.05, .55, 1], [.3, .78, .74], [.55, 1, .46]]) {
          brush.beginPath();
          brush.moveTo(x + shift - half * share, 128 - tall * from);
          brush.lineTo(x + shift + half * share, 128 - tall * from);
          brush.lineTo(x + shift, 128 - tall * to);
          brush.fill();
        }
      }
    }
    brush.fillStyle = layer ? '#14301a' : '#2c4a2c';
    brush.fillRect(0, 128 - (layer ? 16 : 26), 1024, 26);
  }

  const textures = [[sheet, false, 'map'], [null, true, 'grain'], [firs, true, 'wood']].map(([image, repeats, name], unit) => {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    if (image) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, grains);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeats ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeats && !image ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    // Grain seen from far off would glitter. It is taken smaller there.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, repeats ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    if (repeats) gl.generateMipmap(gl.TEXTURE_2D);
    gl.uniform1i(gl.getUniformLocation(program, name), unit);
    return texture;
  });
  sheet.width = sheet.height = firs.width = firs.height = 0;

  const turns = 32, vertices = new Float32Array((turns + 1) * 2 * 8), buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, vertices.byteLength, gl.DYNAMIC_DRAW);
  for (const [attribute, count, offset] of [['camera', 3, 0], ['place', 3, 12], ['uv', 2, 24]]) {
    const location = gl.getAttribLocation(program, attribute);
    gl.vertexAttribPointer(location, count, gl.FLOAT, false, 32, offset);
    gl.enableVertexAttribArray(location);
  }
  const uniform = name => gl.getUniformLocation(program, name);
  const projection = uniform('projection'), eyeAt = uniform('eye'), what = uniform('what');
  gl.uniform4f(uniform('bounds'), left, front, 1 / wide, 1 / deep);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  const midX = left + wide / 2, midZ = front + deep / 2, around = Math.max(wide, deep) / 2;

  return {
    // No mat lies on this road: the place of the filmed floor is taken by nothing.
    ground: { paint: () => true, covers: null },
    // By day the lamps of a car throw no light on the ground that could be seen.
    day: true,
    lightAt: () => [1, .97, .9],
    paintGround(ctx, camera, focal, near, eye) {
      if (gl.isContextLost()) return false;
      const { width, height } = ctx.canvas;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const far = 4000;
      gl.viewport(0, 0, width, height);
      gl.uniform4f(projection, 2 * focal / width, 2 * focal / height, (far + near) / (far - near), -2 * far * near / (far - near));
      gl.uniform3f(eyeAt, eye[0], eye[1], eye[2]);
      let filled = 0;
      const put = (x, y, z, u = 0, v = 0) => {
        vertices.set(camera(x, y, z), filled);
        vertices.set([x, y, z, u, v], filled + 3);
        filled += 8;
      };
      const draw = (kind, fade = 0) => {
        gl.uniform2f(what, kind, fade);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, vertices.subarray(0, filled));
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, filled / 8);
        filled = 0;
      };
      // A ring of upright sheets about a middle: the sky about the eye, and the wood about the road.
      const ring = (cx, cz, away, low, high, repeat) => {
        for (let i = 0; i <= turns; i++) {
          const turn = i / turns * Math.PI * 2, x = cx + Math.cos(turn) * away, z = cz + Math.sin(turn) * away;
          put(x, high, z, i / turns * repeat, 0);
          put(x, low, z, i / turns * repeat, 1);
        }
      };
      gl.disable(gl.BLEND);
      ring(eye[0], eye[2], 600, -80, 2400, 0);
      draw(0);
      const out = 900;
      put(eye[0] - out, 0, eye[2] - out);
      put(eye[0] + out, 0, eye[2] - out);
      put(eye[0] - out, 0, eye[2] + out);
      put(eye[0] + out, 0, eye[2] + out);
      draw(1);
      gl.enable(gl.BLEND);
      for (const [away, tall, fade] of [[around + 150, 17, .34], [around + 70, 9.5, .06]]) {
        ring(midX, midZ, away, 0, tall, Math.max(1, Math.round(Math.PI * 2 * away / (tall * 8))));
        draw(2, fade);
      }
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.drawImage(canvas, 0, 0);
      ctx.restore();
      return true;
    },
    paintRoom() {},
    paintFront() {},
    dispose() {
      for (const texture of textures) gl.deleteTexture(texture);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
