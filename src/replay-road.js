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

function createReplayRoad(course) {
  const road = replayRoadLine(course);
  if (!road) return null;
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
