// Videos whose camera follows the car. Nothing in them stands still, so the floor itself is followed from picture to
// picture, the car is what moves over that floor, and the smoke lies on it: it is kept where it was left on the floor,
// and brought back into each picture as the camera saw it.
// Homographies are rows of nine numbers. `apply` writes the point it finds into `out` and tells how far off it lies.
const movingCamera = (() => {
  const identity = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  // What moves is looked for this many seconds before and after a picture.
  const apart = .2;
  const longEdge = 640;

  function apply(h, x, y, out = []) {
    const w = h[6] * x + h[7] * y + h[8];
    out[0] = (h[0] * x + h[1] * y + h[2]) / w;
    out[1] = (h[3] * x + h[4] * y + h[5]) / w;
    out[2] = w;
    return out;
  }
  function multiply(a, b) {
    const m = new Array(9);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
    return m.map(value => value / m[8]);
  }
  function invert([a, b, c, d, e, f, g, h, i]) {
    const m = [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d];
    return m.map(value => value / m[8]);
  }

  const solidOf = m => m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
  // From a floor to the picture that shows it, so that `apply` gives a depth above zero for all that lies before the camera.
  // A homography is the same turned to its negative, and dividing by the last number does so once the floor's own middle
  // has gone behind the camera. A floor looked down on tells which of the two it is.
  function fromFloor(toFloor) {
    const m = invert(toFloor);
    return solidOf(m) > 0 ? m.map(value => -value) : m;
  }

  // The homography that brings the points nearest to where they went: rows of x, y and then where that is.
  function fit(matches) {
    if (matches.length < 4) return null;
    const middle = [0, 0, 0, 0], reach = [0, 0];
    for (const match of matches) for (let i = 0; i < 4; i++) middle[i] += match[i] / matches.length;
    for (const [x, y, u, v] of matches) {
      reach[0] += (Math.abs(x - middle[0]) + Math.abs(y - middle[1])) / matches.length;
      reach[1] += (Math.abs(u - middle[2]) + Math.abs(v - middle[3])) / matches.length;
    }
    if (!(reach[0] > 1e-9 && reach[1] > 1e-9)) return null;
    const rows = Array.from({ length: 8 }, () => new Float64Array(9));
    const add = row => { for (let i = 0; i < 8; i++) if (row[i]) for (let j = 0; j < 9; j++) rows[i][j] += row[i] * row[j]; };
    for (const match of matches) {
      const x = (match[0] - middle[0]) / reach[0], y = (match[1] - middle[1]) / reach[0];
      const u = (match[2] - middle[2]) / reach[1], v = (match[3] - middle[3]) / reach[1];
      add([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
      add([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
    }
    for (let c = 0; c < 8; c++) {
      let top = c;
      for (let r = c + 1; r < 8; r++) if (Math.abs(rows[r][c]) > Math.abs(rows[top][c])) top = r;
      [rows[c], rows[top]] = [rows[top], rows[c]];
      if (Math.abs(rows[c][c]) < 1e-11) return null;
      for (let r = 0; r < 8; r++) if (r !== c) {
        const share = rows[r][c] / rows[c][c];
        for (let k = c; k < 9; k++) rows[r][k] -= share * rows[c][k];
      }
    }
    const h = [...rows.map((row, i) => row[8] / row[i]), 1];
    const from = [1 / reach[0], 0, -middle[0] / reach[0], 0, 1 / reach[0], -middle[1] / reach[0], 0, 0, 1];
    const back = [reach[1], 0, middle[2], 0, reach[1], middle[3], 0, 0, 1];
    const found = multiply(multiply(back, h), from);
    return found.every(Number.isFinite) ? found : null;
  }

  // The brightness of a picture, and of ever smaller ones of it.
  function shrink({ W, H, p }) {
    const g = new Float32Array(W * H);
    for (let i = 0, k = 0; i < g.length; i++, k += 4) g[i] = .3 * p[k] + .59 * p[k + 1] + .11 * p[k + 2];
    const levels = [{ w: W, h: H, g }];
    while (levels.length < 4) {
      const { w: wide, g: from, h: high } = levels.at(-1), w = wide >> 1, h = high >> 1, to = new Float32Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const k = 2 * y * wide + 2 * x;
        to[y * w + x] = (from[k] + from[k + 1] + from[k + wide] + from[k + wide + 1]) / 4;
      }
      levels.push({ w, h, g: to });
    }
    return levels;
  }

  // The best corner of every part of the picture that has one: what is followed.
  function findCorners({ w, h, g }) {
    const cell = Math.max(14, Math.round(Math.min(w, h) / 16)), reach = 3, found = [];
    for (let top = 10; top + cell < h - 10; top += cell) for (let left = 10; left + cell < w - 10; left += cell) {
      let best = 350, bx = -1, by = 0;
      for (let y = top; y < top + cell; y += 3) for (let x = left; x < left + cell; x += 3) {
        let xx = 0, xy = 0, yy = 0;
        for (let j = -reach; j <= reach; j++) for (let k = (y + j) * w + x - reach, end = k + 2 * reach; k <= end; k++) {
          const dx = g[k + 1] - g[k - 1], dy = g[k + w] - g[k - w];
          xx += dx * dx; xy += dx * dy; yy += dy * dy;
        }
        const strength = (xx + yy) / 2 - Math.sqrt((xx - yy) ** 2 / 4 + xy * xy);
        if (strength > best) { best = strength; bx = x; by = y; }
      }
      if (bx >= 0) found.push([bx, by]);
    }
    return found;
  }

  const patch = 6, side = patch * 2 + 1;
  const seen = new Float32Array(side * side), slopeX = new Float32Array(side * side), slopeY = new Float32Array(side * side), off = new Float32Array(side * side);
  function light({ w, g }, x, y) {
    const i = x | 0, j = y | 0, u = x - i, v = y - j, k = j * w + i;
    return (g[k] * (1 - u) + g[k + 1] * u) * (1 - v) + (g[k + w] * (1 - u) + g[k + w + 1] * u) * v;
  }
  // Where the patch around a point went, starting from a guess: from the smallest picture to the full one.
  function followPoint(before, after, x0, y0, guessX, guessY) {
    let dx = guessX - x0, dy = guessY - y0;
    for (let level = before.length - 1; level >= 0; level--) {
      const s = 1 / (1 << level), a = before[level], b = after[level], x = x0 * s, y = y0 * s;
      const lost = level === 0 ? null : undefined;
      if (x < patch + 2 || y < patch + 2 || x > a.w - patch - 3 || y > a.h - patch - 3) { if (lost === null) return null; continue; }
      let xx = 0, xy = 0, yy = 0, n = 0;
      for (let j = -patch; j <= patch; j++) for (let i = -patch; i <= patch; i++, n++) {
        const sx = (light(a, x + i + 1, y + j) - light(a, x + i - 1, y + j)) / 2, sy = (light(a, x + i, y + j + 1) - light(a, x + i, y + j - 1)) / 2;
        seen[n] = light(a, x + i, y + j); slopeX[n] = sx; slopeY[n] = sy;
        xx += sx * sx; xy += sx * sy; yy += sy * sy;
      }
      const determinant = xx * yy - xy * xy;
      if (determinant < 1) { if (lost === null) return null; continue; }
      let ux = dx * s, uy = dy * s, inside = true, error = 0;
      for (let turn = 0; turn < 10; turn++) {
        const cx = x + ux, cy = y + uy;
        if (!(cx >= patch + 1 && cy >= patch + 1 && cx <= b.w - patch - 3 && cy <= b.h - patch - 3)) { inside = false; break; }
        let mean = 0, bx = 0, by = 0;
        n = 0;
        for (let j = -patch; j <= patch; j++) for (let i = -patch; i <= patch; i++, n++) mean += off[n] = seen[n] - light(b, cx + i, cy + j);
        // The camera may have grown lighter or darker as a whole.
        mean /= n;
        error = 0;
        for (let k = 0; k < n; k++) { const value = off[k] - mean; bx += value * slopeX[k]; by += value * slopeY[k]; error += Math.abs(value); }
        const ex = (yy * bx - xy * by) / determinant, ey = (xx * by - xy * bx) / determinant;
        ux += ex; uy += ey;
        if (ex * ex + ey * ey < 4e-4) break;
      }
      if (!inside) { if (lost === null) return null; continue; }
      dx = ux / s; dy = uy / s;
      if (level === 0 && error / n > 9) return null;
    }
    return [x0 + dx, y0 + dy];
  }

  let seed = 1;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const point = [];
  const miss = (h, [x, y, u, v]) => { apply(h, x, y, point); return Math.hypot(point[0] - u, point[1] - v); };
  // The motion that most of the lower picture agrees on, which is where the floor is. Then all that lies on it is asked.
  function agree(matches, height) {
    const low = matches.filter(match => match[1] > height * .42);
    if (low.length < 10) return null;
    let best = null, most = 0;
    for (let i = 0; i < 120; i++) {
      const four = [];
      while (four.length < 4) { const one = low[random() * low.length | 0]; if (!four.includes(one)) four.push(one); }
      const h = fit(four);
      if (!h) continue;
      let count = 0;
      for (const match of low) if (miss(h, match) < 1.2) count++;
      if (count > most) { most = count; best = h; }
    }
    if (!best) return null;
    let on = low.filter(match => miss(best, match) < 1.2);
    for (let i = 0; i < 3; i++) {
      const h = fit(on);
      if (!h) break;
      best = h;
      on = matches.filter(match => miss(best, match) < 1.2);
    }
    const sure = low.filter(match => miss(best, match) < 1.2).length;
    return sure >= 10 && sure >= low.length * .3 ? { h: best, share: sure / low.length } : null;
  }

  // From one picture to the next: how the floor moved, or null where it could not be told.
  function floorMotion(before, after, guess = identity) {
    const matches = [], at = [];
    for (const [x, y] of findCorners(before[0])) {
      apply(guess, x, y, at);
      const went = followPoint(before, after, x, y, at[0], at[1]);
      if (went) matches.push([x, y, ...went]);
    }
    return agree(matches, before[0].h);
  }

  // A picture at half the size, for telling what moves.
  function halve({ W, H, p }) {
    const w = W >> 1, h = H >> 1, c = new Uint8Array(w * h * 3);
    for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 3) {
      const k = (2 * y * W + 2 * x) * 4, down = W * 4;
      for (let i = 0; i < 3; i++) c[o + i] = (p[k + i] + p[k + 4 + i] + p[k + down + i] + p[k + down + 4 + i]) >> 2;
    }
    return { w, h, c };
  }
  // What is on neither of the other pictures of the same floor, one byte for each pixel of the halved picture. `others`
  // are such pictures, each with the homography that leads from a point of this one, at its full size, to its own.
  function findMoving({ w, h, c }, others) {
    const moving = new Uint8Array(w * h), at = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 3;
      let least = 999;
      for (const { half, to } of others) {
        apply(to, x * 2 + .5, y * 2 + .5, at);
        const u = Math.round((at[0] - .5) / 2), v = Math.round((at[1] - .5) / 2);
        if (!(u >= 1 && v >= 1 && u < w - 1 && v < h - 1)) continue;
        let near = 999;
        for (let j = -1; j <= 1 && near > 24; j++) for (let i = -1; i <= 1; i++) {
          const k = ((v + j) * w + u + i) * 3;
          const unlike = Math.abs(c[o] - half.c[k]) + Math.abs(c[o + 1] - half.c[k + 1]) + Math.abs(c[o + 2] - half.c[k + 2]);
          if (unlike < near) near = unlike;
        }
        if (near < least) least = near;
        if (least <= 24) break;
      }
      moving[y * w + x] = least === 999 ? 0 : least >> 2;
    }
    return moving;
  }
  // Two to the pixel are enough to keep: whether something moves there, and whether it surely does.
  function pack(moving) {
    const bits = new Uint8Array((moving.length + 3) >> 2);
    for (let i = 0; i < moving.length; i++) if (moving[i] > 8) bits[i >> 2] |= (moving[i] > 10 ? 3 : 1) << (i & 3) * 2;
    return bits;
  }

  // The thing that moves near a place, both in pixels of the full small picture. `length` is how long the car should be.
  function findNear({ bits, w, h }, x, y, length) {
    const cx = Math.round((x - .5) / 2), cy = Math.round((y - .5) / 2), long = Math.max(4, length / 2), reach = Math.round(Math.max(10, long * 1.5));
    const read = (a, b) => a < 0 || b < 0 || a >= w || b >= h ? 0 : bits[(b * w + a) >> 2] >> ((b * w + a) & 3) * 2 & 3;
    const around = Math.max(1, Math.round(long * .3));
    // How much surely moves above and to the left of each place, from which any square of it is counted at once.
    const wide = 2 * (reach + around) + 2, left = cx - reach - around - 1, top = cy - reach - around - 1, sums = new Int32Array(wide * wide);
    for (let j = 1; j < wide; j++) for (let i = 1, row = 0; i < wide; i++) {
      if (read(left + i, top + j) === 3) row++;
      sums[j * wide + i] = sums[(j - 1) * wide + i] + row;
    }
    let bx = 0, by = 0, most = 0;
    for (let b = cy - reach; b <= cy + reach; b++) for (let a = cx - reach; a <= cx + reach; a++) {
      if (!read(a, b)) continue;
      const i0 = a - left - around - 1, i1 = a - left + around, j0 = (b - top - around - 1) * wide, j1 = (b - top + around) * wide;
      const count = sums[j1 + i1] - sums[j0 + i1] - sums[j1 + i0] + sums[j0 + i0];
      const weight = count * (1 - .6 * Math.min(1, Math.hypot(a - cx, b - cy) / reach));
      if (weight > most) { most = weight; bx = a; by = b; }
    }
    if (!most) return null;
    const far = long * .8, points = [];
    let sx = 0, sy = 0;
    for (let b = Math.floor(by - far); b <= by + far; b++) for (let a = Math.floor(bx - far); a <= bx + far; a++) {
      if (!read(a, b) || Math.hypot(a - bx, b - by) > far) continue;
      points.push(a, b); sx += a; sy += b;
    }
    const count = points.length / 2;
    if (count < Math.max(4, long * long * .03)) return null;
    sx /= count; sy /= count;
    let xx = 0, xy = 0, yy = 0;
    for (let i = 0; i < points.length; i += 2) { const a = points[i] - sx, b = points[i + 1] - sy; xx += a * a / count; xy += a * b / count; yy += b * b / count; }
    const spread = (xx + yy) / 2 + Math.sqrt((xx - yy) ** 2 / 4 + xy * xy);
    return { x: sx * 2 + .5, y: sy * 2 + .5, length: 8 * Math.sqrt(spread), breadth: 8 * Math.sqrt(Math.max(0, xx + yy - spread)), axis: Math.atan2(2 * xy, xx - yy) / 2 };
  }

  // Reads a video one small picture after another. What moves can be told only once the pictures after are known too.
  function createReader(rate) {
    const gap = Math.max(1, Math.round(rate * apart)), steps = [], maps = [], kept = [];
    let before = null, last = identity, lost = 0;
    function settle(index) {
      const at = kept.find(entry => entry.index === index);
      if (!at?.half) return;
      const others = [], from = offset => {
        const other = kept.find(entry => entry.index === index + offset);
        if (!other?.half) return;
        let way = identity;
        for (let i = Math.min(index, other.index) + 1; i <= Math.max(index, other.index); i++) way = multiply(steps[i], way);
        others.push({ half: other.half, to: offset < 0 ? invert(way) : way });
      };
      from(-gap);
      from(gap);
      // At the ends of the video there is one side only. One picture there shows the floor bared where the car was in it,
      // which passes for a car: a second one, where it was elsewhere, tells them apart.
      if (others.length === 1) from(index < gap ? gap * 2 : -gap * 2);
      if (!others.length) return;
      maps[index] = { bits: pack(findMoving(at.half, others)), w: at.half.w, h: at.half.h };
    }
    return {
      // `picture` is null where the video has none for this moment: it shows the one before.
      add(picture) {
        const index = steps.length;
        if (picture) {
          const levels = shrink(picture), found = before && floorMotion(before, levels, last);
          if (before && !found) lost++;
          if (found) last = found.h;
          steps.push(before ? last : identity);
          before = levels;
          kept.push({ index, half: halve(picture) });
        } else {
          steps.push(identity);
          kept.push({ index, half: kept.at(-1)?.half ?? null });
        }
        if (index >= gap * 2) settle(index - gap * 2);
        while (kept[0].index < index - gap * 4) kept.shift();
      },
      finish() {
        for (let index = Math.max(0, steps.length - gap * 2); index < steps.length; index++) settle(index);
        kept.length = 0;
        return { steps, maps, lost };
      },
    };
  }

  // The floor as each picture shows it: homographies from the pictures to one floor. `floor` is that of picture `index`.
  function layFloor(steps, index, floor) {
    const floors = [];
    floors[index] = floor;
    for (let i = index + 1; i < steps.length; i++) floors[i] = multiply(floors[i - 1], invert(steps[i]));
    for (let i = index - 1; i >= 0; i--) floors[i] = multiply(floors[i + 1], steps[i + 1]);
    return floors;
  }
  // How many pixels of the picture one unit of the floor takes up at a place on it: where it shows widest.
  function scaleAt(toPicture, x, y, unit) {
    const from = apply(toPicture, x, y), to = [];
    if (!(from[2] > 0)) return 0;
    let widest = 0;
    for (let i = 0; i < 4; i++) {
      const turn = i * Math.PI / 4;
      apply(toPicture, x + Math.cos(turn) * unit * .1, y + Math.sin(turn) * unit * .1, to);
      if (to[2] > 0) widest = Math.max(widest, Math.hypot(to[0] - from[0], to[1] - from[1]) / (unit * .1));
    }
    return widest;
  }

  // The car through the whole video, both ways from the picture it was chosen on: where it is on the floor, and how its
  // body lies there. `length` is how long it is on the floor.
  const farthest = 1;
  function followCar(maps, floors, index, start, length, reach = farthest) {
    const waits = 90, found = [], back = floors.map(fromFloor);
    for (const way of [1, -1]) {
      let [x, y] = apply(floors[index], start.x, start.y), vx = 0, vy = 0, missed = 0, long = start.length;
      for (let i = index; i >= 0 && i < floors.length; i += way) {
        const guess = apply(back[i], x + vx, y + vy), scale = guess[2] > 0 ? scaleAt(back[i], x + vx, y + vy, length) : 0;
        // As long as the floor says, but never far from how long it was just now: the floor may be laid a little askew.
        const size = Math.max(long * .7, Math.min(long * 1.4, scale * length));
        const seen = scale > 0 && maps[i] ? findNear(maps[i], guess[0], guess[1], Math.max(9, Math.min(140, size))) : null;
        const on = seen && apply(floors[i], seen.x, seen.y);
        // No car goes farther than this between two pictures, or from where it was lost. What is found there is something
        // else that moves.
        const car = seen && (i === index || Math.hypot(on[0] - x, on[1] - y) < length * reach * (1 + missed * .3)) ? seen : null;
        if (!car) {
          // It is waited for where it was going, slower and slower.
          missed++; x += vx; y += vy; vx *= .8; vy *= .8;
          if (missed > waits) break;
          continue;
        }
        const [nx, ny] = on;
        const share = i === index ? 0 : missed ? .7 : .4;
        long += (Math.max(size * .7, Math.min(size * 1.4, car.length)) - long) * .2;
        vx += (nx - x - vx) * share; vy += (ny - y - vy) * share;
        x = nx; y = ny; missed = 0;
        const dx = Math.cos(car.axis) * car.length * .4, dy = Math.sin(car.axis) * car.length * .4;
        const [ax, ay] = apply(floors[i], car.x - dx, car.y - dy), [bx, by] = apply(floors[i], car.x + dx, car.y + dy);
        found[i] = { x: nx, y: ny, axis: Math.atan2(by - ay, bx - ax), picture: car };
      }
    }
    return found;
  }

  // The floor to a picture, as a camera sees it that looks down at it `tilt` degrees off straight down, with the floor
  // falling away `direction` degrees off straight up. A camera of a phone is taken for granted, as elsewhere in the app.
  function floorSeen(width, height, tilt, direction) {
    const t = tilt * Math.PI / 180, d = direction * Math.PI / 180, focal = Math.max(width, height) * .9;
    const up = [Math.sin(d) * Math.sin(t), -Math.cos(d) * Math.sin(t), -Math.cos(t)];
    const long = Math.hypot(1 - up[0] * up[0], up[0] * up[1], up[0] * up[2]);
    const right = [(1 - up[0] * up[0]) / long, -up[0] * up[1] / long, -up[0] * up[2] / long];
    // Toward the camera, so that the floor is seen from above and not as in a mirror.
    const near = [up[1] * right[2] - up[2] * right[1], up[2] * right[0] - up[0] * right[2], up[0] * right[1] - up[1] * right[0]];
    const column = v => [focal * v[0] + width / 2 * v[2], focal * v[1] + height / 2 * v[2], v[2]];
    const a = column(right), b = column(near);
    return [a[0], b[0], width / 2, a[1], b[1], height / 2, a[2], b[2], 1];
  }
  const middle = values => [...values].sort((a, b) => a - b)[values.length >> 1];

  // The floor of a video, found with nothing but the car: it is as big in one place as in another, so the floor lies the
  // way that makes it so. Turning on the spot, as a camera does that follows a car, tells nothing of the floor by itself.
  // `start` is the car in picture `index`. Null where it cannot be followed.
  // `rest` is waited for between its turns, as it can take seconds on a phone.
  async function levelFloor(film, index, start, width, height, rest) {
    // Of a car that hardly moves when it is chosen only a part shows, and of one that is lit from behind its shadow too.
    let best = null;
    for (const share of [1, 1.7, 2.8, .6]) {
      const level = await levelFloorFor(film, index, { ...start, length: start.length * share, breadth: start.breadth * share }, width, height, rest);
      if (level && (!best || level.count > best.count)) best = level;
      if (best?.count > film.steps.length * .75) break;
    }
    // Where it is lost on the way, it is followed again from other moments at which it was found: from some of them the
    // floor is leveled better. It has to be the car that was chosen.
    for (const share of [.5, .85, .15]) {
      if (!best || best.count > film.steps.length * .93) break;
      const known = best.found.flatMap((at, i) => at ? i : []), from = known[Math.floor(known.length * share)];
      const level = await levelFloorFor(film, from, best.found[from].picture, width, height, rest), there = level?.found[index]?.picture;
      if (level?.count > best.count && there && Math.hypot(there.x - start.x, there.y - start.y) < Math.max(12, start.length * .6)) best = level;
    }
    return best;
  }
  async function levelFloorFor({ steps, maps }, index, start, width, height, rest) {
    const chain = [];
    chain[index] = identity;
    for (let i = index + 1; i < steps.length; i++) chain[i] = multiply(steps[i], chain[i - 1]);
    for (let i = index - 1; i >= 0; i--) chain[i] = multiply(invert(steps[i + 1]), chain[i + 1]);
    const lengthOn = floor => {
      const dx = Math.cos(start.axis) * start.length / 2, dy = Math.sin(start.axis) * start.length / 2;
      const a = apply(floor, start.x - dx, start.y - dy), b = apply(floor, start.x + dx, start.y + dy);
      return Math.hypot(a[0] - b[0], a[1] - b[1]);
    };
    // A floor that is not leveled yet tells no distances, so then the car may be found at any.
    function follow(tilt, direction, reach) {
      const floors = layFloor(steps, index, invert(floorSeen(width, height, tilt, direction)));
      const length = lengthOn(floors[index]), found = followCar(maps, floors, index, start, length, reach);
      return { tilt, direction, floors, found, length: usualLength(floors, found, length), count: found.reduce(sum => sum + 1, 0) };
    }
    // Across the picture a car shows another length than along it, so it is asked at every turn of the drive.
    function usualLength(floors, found, first) {
      const lengths = [], every = Math.max(1, Math.round(found.length / 200));
      found.forEach((at, i) => {
        if (i % every || !at) return;
        const { x, y, length, axis } = at.picture, dx = Math.cos(axis) * length / 2, dy = Math.sin(axis) * length / 2;
        const a = apply(floors[i], x - dx, y - dy), b = apply(floors[i], x + dx, y + dy);
        lengths.push(Math.hypot(a[0] - b[0], a[1] - b[1]));
      });
      return lengths.length > 20 ? middle(lengths) : first;
    }
    // How unlike in size the cars are over the floor, in shares of their size.
    function unlike(cars, tilt, direction) {
      const seen = floorSeen(width, height, tilt, direction), sizes = [];
      for (const { way, x, y, size } of cars) {
        const m = [];
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[i * 3 + j] = way[i * 3] * seen[j] + way[i * 3 + 1] * seen[3 + j] + way[i * 3 + 2] * seen[6 + j];
        const on = apply(invert(m), x, y);
        const solid = solidOf(m);
        // The floor is looked down on, which makes this negative wherever the car is before the camera.
        const away = -(m[6] * on[0] + m[7] * on[1] + m[8]) / Math.cbrt(solid);
        if (away > 0) sizes.push(size + Math.log(away));
      }
      // Hardly any car stands beyond the end of the floor.
      if (sizes.length < cars.length * .95) return Infinity;
      const usual = middle(sizes);
      return middle(sizes.map(size => Math.abs(size - usual)));
    }
    function better({ found, tilt, direction }) {
      const cars = [], every = Math.max(1, Math.round(found.length / 200));
      found.forEach((at, i) => {
        if (i % every || !at) return;
        const { x, y, length, breadth } = at.picture;
        // A car that is cut off by the edge of the picture looks smaller than it is.
        if (x < length * .6 || y < length * .6 || x > width - length * .6 || y > height - length * .6) return;
        cars.push({ way: chain[i], x, y, size: Math.log(Math.max(1, length * breadth)) / 2 });
      });
      if (cars.length < 20) return { tilt, direction, spread: Infinity };
      let best = { tilt, direction, spread: Infinity };
      const look = (tilts, directions) => {
        for (const t of tilts) for (const d of directions) {
          const spread = unlike(cars, t, d);
          if (spread < best.spread) best = { tilt: t, direction: d, spread };
        }
      };
      const steps = (from, to, by) => Array.from({ length: Math.floor((to - from) / by) + 1 }, (_, i) => from + i * by);
      look(steps(20, 80, 4), steps(-40, 40, 8));
      look(steps(best.tilt - 3, best.tilt + 3, 1), steps(best.direction - 6, best.direction + 6, 2));
      return best;
    }
    let best = null;
    for (const first of [60, 45, 72]) {
      await rest?.();
      let at = follow(first, 0, Infinity), spread = Infinity;
      for (let turn = 0; turn < 3 && at.count > steps.length * .1; turn++) {
        await rest?.();
        const next = better(at);
        if (!Number.isFinite(next.spread)) break;
        const moved = Math.abs(next.tilt - at.tilt) + Math.abs(next.direction - at.direction);
        spread = next.spread;
        await rest?.();
        at = follow(next.tilt, next.direction);
        if (moved < 2) break;
      }
      // Whichever keeps the car the longest is right, and among those the one that keeps its size.
      const worth = at.count / steps.length - (Number.isFinite(spread) ? spread : .5);
      if (!best || worth > best.worth) best = { ...at, spread, worth };
      if (at.count > steps.length * .9 && spread < .15) break;
    }
    return best.count > Math.min(20, steps.length * .1) ? best : null;
  }

  // Where the car is at each picture, evenly driven, with its speed and how far it slides. Null where it is not known.
  function smoothDrive(found, count, rate, length) {
    const spread = Math.max(1, rate * .07), reach = Math.round(spread * 2.5), drive = [];
    for (let i = 0; i < count; i++) {
      let x = 0, y = 0, weight = 0;
      for (let k = -reach; k <= reach; k++) {
        const at = found[i + k];
        if (!at) continue;
        const share = Math.exp(-k * k / (2 * spread * spread));
        x += at.x * share; y += at.y * share; weight += share;
      }
      drive[i] = weight > spread ? { t: i / rate, x: x / weight, y: y / weight, known: Boolean(found[i]) } : null;
    }
    const step = Math.max(1, Math.round(rate * .1));
    const slips = drive.map((at, i) => {
      const from = drive[i - step], to = drive[i + step];
      if (!at) return null;
      const a = from ?? at, b = to ?? at, passed = b.t - a.t;
      at.vx = passed ? (b.x - a.x) / passed : 0;
      at.vy = passed ? (b.y - a.y) / passed : 0;
      at.speed = Math.hypot(at.vx, at.vy);
      if (!found[i] || at.speed < length) return null;
      const turn = found[i].axis - Math.atan2(at.vy, at.vx);
      return Math.abs(Math.atan2(Math.sin(2 * turn), Math.cos(2 * turn)) / 2) * 180 / Math.PI;
    });
    // One picture may show the body askew. Half a second of them does not.
    const wide = Math.round(rate * .25);
    drive.forEach((at, i) => {
      if (!at) return;
      const near = slips.slice(Math.max(0, i - wide), i + wide + 1).filter(value => value !== null && value !== undefined).sort((a, b) => a - b);
      at.slip = near.length > wide / 2 ? near[near.length >> 1] : 0;
    });
    return drive;
  }

  // Every puff of the drive, on the floor. They come by the way the car goes and not by the clock, so that a fast car
  // leaves a trail and no beads.
  function raiseSmoke(drive, length, { amount, startAngle, dust, variants }) {
    const puffs = [];
    let density = 0, since = 0, state = 8233;
    const chance = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
    for (let i = 1; i < drive.length; i++) {
      const from = drive[i - 1], to = drive[i];
      if (!from || !to) { density = since = 0; continue; }
      const passed = to.t - from.t, lengths = to.speed / length;
      density = settleSmokeDensity(density, lengths > .8 ? smokeDensityFor(to.slip, lengths, startAngle, dust) : 0, passed, .3);
      const way = Math.hypot(to.x - from.x, to.y - from.y);
      if (way > length * farthest) { density = since = 0; continue; }
      if (density < .03 || lengths < .5) { since = 0; continue; }
      const every = length * .13, ax = to.vx / to.speed, ay = to.vy / to.speed;
      const drag = Math.min(.075, .42 / lengths) * (dust ? .3 : 1);
      since += way;
      while (since >= every) {
        since -= every;
        const share = way ? 1 - since / way : 1, back = length * .3, side = (chance() < .5 ? -1 : 1) * length * (.04 + chance() * .14);
        const drift = length * (.05 + chance() * .16) * Math.sign(side), thick = Math.min(1, density / .2) * (.18 + .62 * density);
        puffs.push({
          kind: dust ? 'dust' : 'white', t: from.t + passed * share,
          x: from.x + (to.x - from.x) * share - ax * back - ay * side, y: from.y + (to.y - from.y) * share - ay * back + ax * side,
          vx: to.vx * drag - ay * drift, vy: to.vy * drag + ax * drift,
          life: (1.15 + chance() * .4) * (1 + (amount - 1) * .18),
          size: length * (.30 + chance() * .16), growth: length * (.75 + chance() * .35) * (1 + (amount - 1) * .24) * (.7 + .3 * density),
          lift: length * .14, alpha: Math.min(.8, thick * (.75 + chance() * .25) * amount), texture: Math.floor(chance() * variants),
        });
      }
    }
    return puffs;
  }

  // The puffs of a moment as they lie in its picture, the farthest first. `floor` leads from it to the floor.
  function smokeInPicture(puffs, time, floor, length) {
    const toPicture = fromFloor(floor);
    const seen = [];
    for (const puff of puffs) {
      const age = time - puff.t;
      if (age < 0) break;
      if (age >= puff.life) continue;
      const progress = age / puff.life, rise = Math.min(1, age / .12);
      const x = puff.x + puff.vx * age, y = puff.y + puff.vy * age, scale = scaleAt(toPicture, x, y, length);
      if (!scale) continue;
      const at = apply(toPicture, x, y), width = (puff.size + puff.growth * (1 - (1 - progress) ** 2)) * scale, height = width * .75;
      seen.push({ x: at[0], y: at[1] - (puff.lift * (1 - Math.exp(-age / .55))) * scale - height * .16, width, height, foot: at[1],
        alpha: puff.alpha * (1 - progress) ** 1.5 * (.32 + .68 * rise * rise * (3 - 2 * rise)), kind: puff.kind, texture: puff.texture });
    }
    return seen.sort((a, b) => a.foot - b.foot);
  }

  // Which way the nose points at each picture, as an angle on the floor. A reading tells how the body lies but not which
  // end is the front, and is good for little by itself, so it is evened out, and the front is the end that mostly goes
  // ahead without the car being turned about from one picture to the next.
  function noseOf(drive, found, length, rate) {
    const wide = Math.round(rate * .4), noses = [], ways = [];
    let costs = [0, 0], before = null;
    const flat = drive.map((at, i) => {
      if (!at) return null;
      let c = 0, s = 0;
      for (let k = -wide; k <= wide; k++) {
        const seen = found[i + k];
        if (!seen) continue;
        const sure = Math.exp(-k * k / (2 * (rate * .16) ** 2)) * Math.min(1, Math.max(.05, seen.picture.length / Math.max(1, seen.picture.breadth) - 1));
        c += Math.cos(2 * seen.axis) * sure; s += Math.sin(2 * seen.axis) * sure;
      }
      return c || s ? Math.atan2(s, c) / 2 : Math.atan2(at.vy, at.vx);
    });
    flat.forEach((angle, i) => {
      if (angle === null) { before = null; return; }
      const { vx, vy, speed } = drive[i], ahead = speed ? (Math.cos(angle) * vx + Math.sin(angle) * vy) / speed * Math.min(1, speed / length / 2) : 0;
      const same = before === null ? 0 : Math.cos(angle - before) * 3, last = before === null ? [0, 0] : costs, from = [];
      costs = [0, 1].map(turned => {
        const stay = last[turned] - same, turn = last[1 - turned] + same;
        from[turned] = before === null ? null : stay <= turn ? turned : 1 - turned;
        return Math.min(stay, turn) + (turned ? ahead : -ahead);
      });
      ways[i] = { from, end: costs[1] < costs[0] ? 1 : 0 };
      before = angle;
    });
    let turned = null;
    for (let i = flat.length - 1; i >= 0; i--) {
      if (flat[i] === null) { turned = null; continue; }
      turned ??= ways[i].end;
      noses[i] = flat[i] + turned * Math.PI;
      turned = ways[i].from[turned];
    }
    return noses;
  }

  // The rubber that the rear wheels leave on the floor where the car slides: for each wheel its places one after another,
  // with how dark it is there. Null parts one mark from the next.
  function layRubber(drive, found, floors, length, rate) {
    const noses = noseOf(drive, found, length, rate), wide = Math.round(rate * .3);
    // The middle of a car is seen above the floor, so what lies under it shows a little lower in the picture.
    const under = drive.map((at, i) => {
      if (!at) return null;
      const toPicture = fromFloor(floors[i]), size = scaleAt(toPicture, at.x, at.y, length), [x, y] = apply(toPicture, at.x, at.y);
      return size ? apply(floors[i], x, y + .12 * length * size) : null;
    });
    return [-1, 1].map(side => {
      const track = [];
      let dark = 0, last = null;
      drive.forEach((at, i) => {
        if (!at || !under[i]) { dark = 0; last = null; track.push(null); return; }
        dark += ((at.speed > length * .8 ? Math.min(1, Math.max(0, (at.slip - 12) / 22)) : 0) - dark) * Math.min(1, 7.5 / rate);
        // Where the wheel is from the middle of the car, evened out so that it swings across.
        let c = 0, s = 0, sum = 0;
        for (let k = -wide; k <= wide; k++) {
          if (noses[i + k] === undefined) continue;
          const share = Math.exp(-k * k / (2 * (rate * .11) ** 2));
          c += Math.cos(noses[i + k]) * share; s += Math.sin(noses[i + k]) * share; sum += share;
        }
        c *= length / sum; s *= length / sum;
        const x = under[i][0] - c * .28 - s * .17 * side, y = under[i][1] - s * .28 + c * .17 * side;
        const way = last ? Math.hypot(x - last.x, y - last.y) : 0;
        if (way > length * 2.5) track.push(null);
        else if (last && way < length * .06) return;
        track.push(last = { x, y, t: at.t, dark });
      });
      return track;
    });
  }

  // The marks are kept faint: they are to be seen on the floor, and not to draw the eye from the car.
  const faint = .34;
  // They stay to the end of the video. So that a long slide is not drawn piece for piece in every picture, an old part of
  // a mark is drawn in longer pieces, and of each wheel no more than `most` pieces are shown, the latest ones.
  const most = 1200, coarser = [10, 20, 40];
  // For each place of a track, how many places before it and itself lie in one mark, and when the last place up to it was.
  const lines = new WeakMap();
  function lineOf(track) {
    let line = lines.get(track);
    if (!line) {
      line = { run: new Uint32Array(track.length), times: new Float64Array(track.length) };
      track.forEach((at, i) => {
        line.run[i] = at ? (i ? line.run[i - 1] : 0) + 1 : 0;
        line.times[i] = at ? at.t : i ? line.times[i - 1] : -Infinity;
      });
      lines.set(track, line);
    }
    return line;
  }
  // What has been laid of it by a moment, as it lies in its picture: the four corners of each piece, `narrow` for the
  // mark and `wide` for its soft edge, the latest piece first. A piece lies over the next, so that no gap shows between
  // them. It pales after a while and stays so. `clear` is a place on the floor that is left out, as wide as the car.
  function rubberInPicture(tracks, time, floor, length, width, height, clear = null) {
    const toPicture = fromFloor(floor), pieces = [];
    const inPicture = ({ x, y }, dx, dy, half) => [...apply(toPicture, x - dy * half, y + dx * half), ...apply(toPicture, x + dy * half, y - dx * half)];
    const turn = (a, b) => { const far = Math.hypot(b.x - a.x, b.y - a.y) || 1; return [(b.x - a.x) / far, (b.y - a.y) / far]; };
    for (const track of tracks) {
      const { run, times } = lineOf(track);
      let low = -1, high = track.length - 1;
      while (low < high) { const middle = (low + high + 1) >> 1; if (times[middle] <= time) low = middle; else high = middle - 1; }
      // How many places a piece that ends at `i` reaches back over: more the older it is, where the mark is whole so
      // far. Pieces begin at the same places whenever they are asked for, so that an old mark does not creep.
      const reach = i => {
        const age = time - track[i].t;
        let over = 1 << coarser.filter(old => age >= old).length;
        while (over > 1 && (i % over || run[i] <= over)) over >>= 1;
        return over;
      };
      // `next` and `after` are the ends of the two pieces laid before this one, which come after it on the floor.
      for (let i = low, shown = 0, next = null, after = null; i > 0 && shown < most;) {
        const at = track[i];
        if (!at || run[i] < 2) { i--; next = after = null; continue; }
        const over = reach(i), start = i - over, from = track[start], before = run[start] > 1 ? track[start - reach(start)] : from;
        const ends = [next, after];
        after = next; next = at; i = start;
        let dark = 0, darkest = from.dark;
        for (let k = start + 1; k <= start + over; k++) { dark += track[k].dark / over; darkest = Math.max(darkest, track[k].dark); }
        if (darkest < .05) continue;
        if (clear && Math.hypot(at.x - clear.x, at.y - clear.y) < length * .75) continue;
        const to = ends[0] ?? at;
        const [ax, ay, an] = apply(toPicture, from.x, from.y), [bx, by, bn] = apply(toPicture, to.x, to.y);
        if (!(an > 0 && bn > 0) || Math.max(ax, bx) < -width * .3 || Math.min(ax, bx) > width * 1.3 || Math.max(ay, by) < -height * .3 || Math.min(ay, by) > height * 1.3) continue;
        const first = turn(before, at), last = turn(ends[0] ? at : from, ends[1] ?? to);
        // A corner behind the camera would be seen on the other side of the picture, and one right at it anywhere.
        const deep = [...inPicture(from, ...first, length * .05), ...inPicture(to, ...last, length * .05)].filter((_, k) => k % 3 === 2);
        if (!(Math.min(...deep) > Math.max(...deep) * .3)) continue;
        const band = half => { const a = inPicture(from, ...first, half), b = inPicture(to, ...last, half); return [a[0], a[1], b[0], b[1], b[3], b[4], a[3], a[4]]; };
        const wide = band(length * .05), xs = [wide[0], wide[2], wide[4], wide[6]], ys = [wide[1], wide[3], wide[5], wide[7]];
        if (Math.max(...xs) < 0 || Math.max(...ys) < 0 || Math.min(...xs) > width || Math.min(...ys) > height) continue;
        // The oldest of those shown go out softly, where there are more than are shown.
        pieces.push({ wide, narrow: band(length * .028), dark: faint * dark * Math.min(1, Math.max(.35, 1 - (time - at.t - 4) / 6)) * Math.min(1, (most - shown) / 100) });
        shown++;
      }
    }
    return pieces;
  }

  // The body of the car in the map of its picture, to lay it over what lies on the floor: one byte for each pixel of the
  // halved picture from `left` and `top` on. What is closed in by the body belongs to it.
  function cutOut({ bits, w, h }, { x, y, length }) {
    const cx = (x - .5) / 2, cy = (y - .5) / 2, reach = length * .43, left = Math.max(0, Math.floor(cx - reach) - 1), top = Math.max(0, Math.floor(cy - reach) - 1);
    const width = Math.min(w, Math.ceil(cx + reach) + 2) - left, height = Math.min(h, Math.ceil(cy + reach) + 2) - top;
    if (!(width > 0 && height > 0)) return null;
    const moves = (a, b) => a >= 0 && b >= 0 && a < w && b < h && Math.hypot(a - cx, b - cy) < reach && bits[(b * w + a) >> 2] >> ((b * w + a) & 3) * 2 & 3;
    const body = new Uint8Array(width * height).fill(1), open = [];
    const near = (a, b) => { let sum = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (moves(left + a + i, top + b + j)) sum++; return sum > 2; };
    const leave = (a, b) => { if (a >= 0 && b >= 0 && a < width && b < height && body[b * width + a] && !near(a, b)) { body[b * width + a] = 0; open.push(a, b); } };
    for (let a = 0; a < width; a++) { leave(a, 0); leave(a, height - 1); }
    for (let b = 0; b < height; b++) { leave(0, b); leave(width - 1, b); }
    while (open.length) { const b = open.pop(), a = open.pop(); leave(a - 1, b); leave(a + 1, b); leave(a, b - 1); leave(a, b + 1); }
    return { left, top, width, height, body };
  }

  // How far the floor went between two pictures, in shares of their longer side. Null where it cannot be followed.
  function wentBetween(a, b) {
    const found = floorMotion(shrink(a), shrink(b));
    if (!found) return null;
    const [x, y] = apply(found.h, a.W / 2, a.H * .6);
    return Math.hypot(x - a.W / 2, y - a.H * .6) / Math.max(a.W, a.H);
  }
  // Whether pictures from all over a video look at different places: next to every pair does. A hand that trembles or
  // someone who walks through one of them does not make it so.
  function placesDiffer(pictures) {
    let same = 0, pairs = 0;
    for (let i = 0; i < pictures.length; i++) for (let j = i + 1; j < pictures.length; j++) {
      const went = wentBetween(pictures[i], pictures[j]);
      pairs++;
      if (went !== null && went < .12 && ++same > 2) return false;
    }
    return pairs > 2;
  }
  // Whether the floor is seen to go between two pictures of nearly one moment. A floor that cannot be followed does not.
  const isGoing = (a, b) => wentBetween(a, b) > .006;

  // What moves in the picture of a moment, from pictures of it and of moments before and after, given in turn. They are
  // kept small, as there can be many.
  function createGlance() {
    const steps = [], halves = [];
    let before = null, last = identity;
    return {
      add(picture) {
        const levels = shrink(picture), step = before ? floorMotion(before, levels, last)?.h ?? null : null;
        last = step ?? identity;
        steps.push(step);
        halves.push(halve(picture));
        before = levels;
      },
      // The map of picture `index`. Null where the floor cannot be followed from it.
      map(index) {
        const end = halves.length - 1, others = [];
        // Near an end of the video there is one side only, of which two pictures are asked, as when it is read.
        for (const other of index > 0 && index < end ? [0, end] : [index ? 0 : end, end >> 1]) {
          if (other === index || !halves[other]) continue;
          const between = steps.slice(Math.min(index, other) + 1, Math.max(index, other) + 1);
          if (between.includes(null)) continue;
          const way = between.reduce((way, step) => multiply(step, way), identity);
          others.push({ half: halves[other], to: other < index ? invert(way) : way });
        }
        if (!others.length) return null;
        const { w, h } = halves[index];
        return { bits: pack(findMoving(halves[index], others)), w, h };
      },
    };
  }
  // The car that was tapped, whose size nobody knows yet.
  function findTapped(map, x, y) {
    let best = null;
    for (const size of [18, 26, 38, 56, 80, 115]) {
      const car = findNear(map, x, y, size);
      if (!car || Math.hypot(car.x - x, car.y - y) > Math.max(12, car.length * .7)) continue;
      const unlike = Math.abs(Math.log(car.length / size));
      if (!best || unlike < best.unlike) best = { car, unlike };
    }
    return best?.car ?? null;
  }

  // The size of the small pictures that a video is read in.
  function pictureSize(width, height) {
    const share = Math.min(1, longEdge / Math.max(width, height));
    return { width: Math.round(width * share / 2) * 2, height: Math.round(height * share / 2) * 2, share };
  }

  return { apart, identity, apply, multiply, invert, fit, shrink, floorMotion, halve, findMoving, pack, findNear, createReader,
    layFloor, scaleAt, followCar, floorSeen, levelFloor, smoothDrive, raiseSmoke, smokeInPicture, layRubber, rubberInPicture, cutOut, fromFloor, placesDiffer, isGoing, createGlance, findTapped, pictureSize };
})();
