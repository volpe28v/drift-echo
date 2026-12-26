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

  const ground = { paint: () => true, covers: null };

  return {
    // No mat lies on this road: the place of the filmed floor is taken by nothing.
    ground,
    // Under a lamp the car is lit warm, and between two it falls into the dark.
    lightAt(x, z) {
      let level = 0;
      for (const lamp of lamps) level += Math.exp(-((lamp.hx - x) ** 2 + (lamp.hz - z) ** 2) / 5);
      level = Math.min(1, level);
      return [.42 + .58 * level, .42 + .5 * level, .46 + .36 * level];
    },
    paintGround(ctx, camera, focal, near, eye) {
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
      const fill = (color, shapes) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        for (const shape of shapes) trace(shape);
        ctx.fill();
      };
      const spot = point => point[2] < near ? null : [width / 2 + point[0] * focal / point[2], height / 2 - point[1] * focal / point[2], focal / point[2]];

      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#05070d';
      ctx.fillRect(0, 0, width, height);
      // The glow of the town over the horizon, in a few rings that fade upward.
      const ring = (low, high, color) => {
        const shapes = [], away = 420;
        for (let i = 0; i < 16; i++) {
          const a = i / 16 * Math.PI * 2, b = (i + 1) / 16 * Math.PI * 2;
          shapes.push([camera(eye[0] + Math.cos(a) * away, low, eye[2] + Math.sin(a) * away), camera(eye[0] + Math.cos(b) * away, low, eye[2] + Math.sin(b) * away),
            camera(eye[0] + Math.cos(b) * away, high, eye[2] + Math.sin(b) * away), camera(eye[0] + Math.cos(a) * away, high, eye[2] + Math.sin(a) * away)]);
        }
        fill(color, shapes);
      };
      ring(0, 150, '#080b16');
      ring(0, 70, '#0c1122');
      ring(0, 30, '#141a31');
      ring(0, 11, '#22233c');
      fill('#0a0d17', blocks.map(({ a, b, tall }) => [camera(a[0], 0, a[1]), camera(b[0], 0, b[1]), camera(b[0], tall, b[1]), camera(a[0], tall, a[1])]));
      for (const lit of windows) {
        const seen = spot(camera(lit.x, lit.y, lit.z));
        if (!seen) continue;
        const size = Math.max(1, Math.min(3, seen[2] * .5));
        ctx.fillStyle = lit.color;
        ctx.fillRect(seen[0] - size / 2, seen[1] - size / 2, size, size);
      }
      // The ground out to the town.
      const out = 500;
      fill('#07090e', [[camera(eye[0] - out, 0, eye[2] - out), camera(eye[0] + out, 0, eye[2] - out), camera(eye[0] + out, 0, eye[2] + out), camera(eye[0] - out, 0, eye[2] + out)]]);

      // The road itself.
      const flat = (side, inward = 0) => line.map((_, i) => { const [x, z] = edge(i, side, halfAt(i, side) - inward); return camera(x, 0, z); });
      const last = closed ? count : count - 1, next = i => (i + 1) % count;
      const strip = (a, b, keep = () => true) => {
        const shapes = [];
        for (let i = 0; i < last; i++) if (keep(i)) shapes.push([a[i], a[next(i)], b[next(i)], b[i]]);
        return shapes;
      };
      const leftEdge = flat(-1), rightEdge = flat(1);
      // Each piece is drawn a little over the next, so that no seam of the dark shows between them.
      ctx.lineJoin = 'round';
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#1d2027';
      fill('#1d2027', strip(leftEdge, rightEdge));
      ctx.stroke();
      // The light of each lamp on the road under it.
      ctx.globalCompositeOperation = 'lighter';
      // Many faint rounds, each smaller than the last, fade into each other as light does.
      for (let round = 0; round < 10; round++) {
        const reach = 3 - round * .28;
        fill('rgba(255,184,112,.024)', lamps.map(lamp => Array.from({ length: 24 }, (_, k) => {
          const turn = k / 24 * Math.PI * 2;
          return camera(lamp.hx + Math.cos(turn) * reach, 0, lamp.hz + Math.sin(turn) * reach);
        })));
      }
      ctx.globalCompositeOperation = 'source-over';
      // A line at each side, where the road has a side.
      for (const side of [-1, 1]) {
        const keep = i => kerbs[side < 0 ? 0 : 1][i] && kerbs[side < 0 ? 0 : 1][next(i)];
        fill('#c9ccd2', strip(flat(side, .12), flat(side, .07), keep));
      }
      // The walls at both sides, lit from above, with an amber light on each at even steps.
      for (const side of [-1, 1]) {
        const kerb = kerbs[side < 0 ? 0 : 1], keep = i => kerb[i] && kerb[next(i)];
        const foot = line.map((_, i) => kerb[i] ? camera(kerb[i][0], 0, kerb[i][1]) : null);
        const top = line.map((_, i) => kerb[i] ? camera(kerb[i][0], .2, kerb[i][1]) : null);
        fill('#5c616c', strip(foot, top, keep));
        const cap = line.map((_, i) => kerb[i] ? camera(kerb[i][0] + sides[i][0] * side * .07, .2, kerb[i][1] + sides[i][1] * side * .07) : null);
        fill('#8c919b', strip(top, cap, keep));
        ctx.fillStyle = '#ffb347';
        for (let i = 0; i < count; i += Math.max(1, Math.round(1 / step))) {
          const seen = kerb[i] && spot(camera(kerb[i][0], .24, kerb[i][1]));
          if (!seen) continue;
          const size = Math.max(1.2, Math.min(7, seen[2] * .05));
          ctx.fillRect(seen[0] - size / 2, seen[1] - size / 2, size, size);
        }
      }
      // The lamps, the furthest first.
      const posts = lamps.map(lamp => ({ lamp, foot: camera(lamp.x, 0, lamp.z), top: camera(lamp.x, 2.2, lamp.z), head: camera(lamp.hx, 2.15, lamp.hz) }))
        .filter(post => post.head[2] >= near && post.top[2] >= near).sort((a, b) => b.head[2] - a.head[2]);
      for (const { foot, top, head } of posts) {
        const up = spot(top), light = spot(head), down = spot(foot[2] < near ? top : foot);
        ctx.strokeStyle = '#3b3f49';
        ctx.lineWidth = Math.max(1, up[2] * .05);
        ctx.beginPath();
        if (foot[2] >= near) { ctx.moveTo(down[0], down[1]); ctx.lineTo(up[0], up[1]); } else ctx.moveTo(up[0], up[1]);
        ctx.lineTo(light[0], light[1]);
        ctx.stroke();
        const glow = Math.max(3, light[2] * .9);
        ctx.globalCompositeOperation = 'lighter';
        const shine = ctx.createRadialGradient(light[0], light[1], 0, light[0], light[1], glow);
        shine.addColorStop(0, 'rgba(255,214,160,.95)');
        shine.addColorStop(.12, 'rgba(255,190,120,.55)');
        shine.addColorStop(1, 'rgba(255,160,80,0)');
        ctx.fillStyle = shine;
        ctx.fillRect(light[0] - glow, light[1] - glow, glow * 2, glow * 2);
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.restore();
      return true;
    },
    paintRoom() {},
    dispose() {},
  };
}
