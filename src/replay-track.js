// A printed mat after the Drift Tracks of DDLABO, made along the line that was driven and spread on the floor of a garage
// in the place of the filmed course. It is painted once, as a picture from above, and laid as that is. Most of it is worn asphalt. Two or three slender islands are painted from blue to green along
// the insides of its bends, and the badges are worn into the asphalt where the car does not run. The colors and sizes were
// read off the pictures of the two mats that are sold. One unit is the length of the car, 155 mm.

const replayTrackSizes = {
  // Blocks of the kerb along the road, blue and then white, and how wide it is where it is widest.
  kerb: [.24, .175], kerbWide: .19, line: .032, dash: [.2, .12],
  // An island: how far off the road it begins, how much it keeps clear of any other road, how wide its head may be and how
  // long it is, the most wanted first. How many there are at most, and how far they keep from each other.
  island: .12, clear: .10, wides: [.78, .62, .5, .38], longs: [4.8, 3.8, 3, 2.2], most: 3, apart: 1.1,
  // How far beyond the outline of the course the mat goes on.
  margin: .34,
};

// The mat is told of from right above, without any light on it: the room it lies in has its own.
const replayTrackLook = `
  vec3 hazed(vec3 light, vec3 way, float far) { return light; }
  vec3 sky(vec3 way) { return vec3(0.); }
  //GROUND
  vec4 ground(vec3 at) {
    vec2 p = at.xz;
    vec4 mid = texture2D(grain, p * .21 + .31), wide = texture2D(grain, p * .043 + .7), fine = texture2D(grain, p * 1.7);
    vec4 m = texture2D(map, (p - bounds.xy) * bounds.zw);
    vec4 tile = texture2D(extra, p * extraBounds.zw), near = texture2D(extra, p * extraBounds.zw * 3.3 + .37);
    float paved = (m.a - .5) * 2.6;
    float stone = tile.g - .5 + (near.g - .5) * .9 - (tile.g - .5) * .45;
    // Asphalt, cracked all over. The car has rubbed it dark where it ran, and swept it pale beside that.
    vec3 tar = vec3(.368, .370, .392) * (.93 + .14 * wide.g) + stone * .30 + (mid.g - .5) * .05;
    float swept = (m.g - .5) * 2.;
    float dark = clamp(swept, 0., 1.) * (.88 + .24 * mid.g), pale = clamp(-swept, 0., 1.);
    tar = mix(tar, vec3(.200, .206, .208) + stone * .15, dark * .95) + vec3(.050, .048, .044) * pale;
    tar *= 1. - tile.r * .46;
    // Beyond the outline it crumbles into gravel, and grass grows in the corners. Neither has an even edge.
    float ragged = (mid.g - .5) * .30 + (wide.r - .5) * .55 + (fine.g - .5) * .07 + (tile.a - .4) * .09;
    vec3 gravel = vec3(.655, .592, .492) * (.62 + .74 * tile.a) * (.92 + .16 * mid.b);
    vec3 grass = mix(vec3(.215, .285, .105), vec3(.640, .690, .395), tile.b * (.75 + .25 * near.b)) * (.86 + .28 * mid.b);
    grass = mix(grass, vec3(.60, .55, .33), .30 * smoothstep(.55, .8, wide.b));
    vec3 print = mix(gravel, tar, smoothstep(-.44, -.22, paved + ragged * .4));
    print = mix(print, grass, smoothstep(-.52, -.68, paved + ragged));
    return vec4(print, 1.);
  }
`;

// The light that `film` turns into a value of the picture. Prints are told by how they look.
function replayUnfilmed(seen) {
  const a = 2.51 - 2.43 * seen, b = .03 - .59 * seen;
  return (Math.sqrt(b * b + .56 * a * seen) - b) / (2 * a);
}

// What the mat is printed with, close to: cracks, the stones of the asphalt, blades of grass and gravel, one in each
// channel. It repeats without a seam every four lengths.
function paintReplayTrackTile(size = 512) {
  const pixels = new Uint8Array(size * size * 4), random = garageRandom(19);
  // The borders between cells about points strewn evenly, that wander as cracks do. Some of them are open wide, some hardly at all.
  const many = 13, cell = size / many, [xs, ys] = [0, 1].map(() => Float32Array.from({ length: many * many }, () => .14 + random() * .72));
  const open = Float32Array.from({ length: many * many }, () => .5 + random() * .5), own = new Float32Array(18), wander = [0, 1].map(() => {
    const [slow, fast] = [many * 3, many * 8].map(knots => { const values = Float32Array.from({ length: knots }, () => random() - .5); return i => { const at = i / size * knots, k = Math.floor(at); return values[k] + (values[(k + 1) % knots] - values[k]) * (at - k); }; });
    return Float32Array.from({ length: size }, (_, i) => .42 * (slow(i) + fast(i) * .5));
  });
  for (let y = 0; y < size; y++) for (let x = 0, last = NaN, row = NaN; x < size; x++) {
    const u = x / cell + wander[0][(y + x) % size], v = y / cell + wander[1][(y - x + size) % size], i = Math.floor(u), j = Math.floor(v);
    if (i !== last || j !== row) {
      last = i; row = j;
      for (let n = 0; n < 9; n++) { const a = n % 3 - 1, b = Math.floor(n / 3) - 1, k = (j + b + many) % many * many + (i + a + many) % many; own[n * 2] = i + a + xs[k]; own[n * 2 + 1] = j + b + ys[k]; }
    }
    let first = 9, second = 9, which = 0;
    for (let n = 0; n < 9; n++) {
      const dx = own[n * 2] - u, dy = own[n * 2 + 1] - v, apart = dx * dx + dy * dy;
      if (apart < first) { second = first; first = apart; which = n; } else if (apart < second) second = apart;
    }
    const border = (Math.sqrt(second) - Math.sqrt(first)) * cell;
    if (border < 1.8) pixels[(y * size + x) * 4] = 255 * open[(j + Math.floor(which / 3) - 1 + many) % many * many + (i + which % 3 - 1 + many) % many] * (1 - border / 1.8);
  }
  // Pebbles are round, bright on top and dark between.
  const stones = 116, wide = size / stones;
  for (let n = 0; n < stones * stones; n++) {
    const px = (n % stones + random()) * wide, py = (Math.floor(n / stones) + random()) * wide, shade = 255 * (.35 + .65 * random());
    for (let y = Math.floor(py - 4); y <= py + 4; y++) for (let x = Math.floor(px - 4); x <= px + 4; x++) {
      const at = ((y + size) % size * size + (x + size) % size) * 4 + 3, level = shade * Math.min(1, 1.25 - Math.sqrt((x - px) ** 2 + (y - py) ** 2) / wide * 1.15);
      if (level > pixels[at]) pixels[at] = level;
    }
  }
  const loose = Float32Array.from({ length: size * size }, () => random());
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const right = (x + 1) % size, below = (y + 1) % size * size, row = y * size;
    const level = (loose[row + x] + loose[row + right] + loose[below + x] + loose[below + right]) / 4;
    pixels[(row + x) * 4 + 1] = 255 * Math.max(0, Math.min(1, .5 + (level - .5) * 1.25));
    pixels[(row + x) * 4 + 2] = 40 + 90 * level;
  }
  for (let i = 0; i < 15000; i++) {
    const turn = random() * Math.PI * 2, long = 4 + random() * 8, level = 60 + random() * 195;
    let x = random() * size, y = random() * size;
    for (let k = 0; k < long; k++) {
      pixels[((Math.floor(y) + size) % size * size + (Math.floor(x) + size) % size) * 4 + 2] = level * (.7 + .3 * k / long);
      x += Math.cos(turn); y += Math.sin(turn);
    }
  }
  return { width: size, height: size, pixels };
}

// How far inside the outline of the course a place is, below nothing outside it. The outline is a cord drawn tight about
// the road: what the road leaves open within it is asphalt as well.
function replayTrackOutline(road, shape, step = .25) {
  const { line } = road, { sides, halves } = shape, places = [];
  for (let i = 0; i < line.length; i += Math.max(1, Math.round(.25 / road.step))) {
    const near = halves[0][i], far = halves[1][i], shift = (far - near) / 2, r = (near + far) / 2;
    for (let k = 0; k < 24; k++) places.push([line[i][0] + sides[i][0] * shift + Math.cos(k * Math.PI / 12) * r, line[i][1] + sides[i][1] * shift + Math.sin(k * Math.PI / 12) * r]);
  }
  places.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = list => {
    const own = [];
    for (const at of list) {
      while (own.length > 1 && (own.at(-1)[0] - own.at(-2)[0]) * (at[1] - own.at(-2)[1]) - (own.at(-1)[1] - own.at(-2)[1]) * (at[0] - own.at(-2)[0]) <= 0) own.pop();
      own.push(at);
    }
    return own.slice(0, -1);
  };
  const cord = [...half(places), ...half([...places].reverse())];
  // Told on a coarse grid, for it is asked of every place on the map.
  const around = 3.5, left = Math.min(...cord.map(at => at[0])) - around, front = Math.min(...cord.map(at => at[1])) - around;
  const wide = Math.ceil((Math.max(...cord.map(at => at[0])) + around - left) / step) + 1, deep = Math.ceil((Math.max(...cord.map(at => at[1])) + around - front) / step) + 1;
  const values = Float32Array.from({ length: wide * deep }, (_, n) => replayTrackWithin(cord, left + n % wide * step, front + Math.floor(n / wide) * step));
  return (x, z) => {
    const u = Math.max(0, Math.min(wide - 1.001, (x - left) / step)), v = Math.max(0, Math.min(deep - 1.001, (z - front) / step));
    const i = Math.floor(u), j = Math.floor(v), du = u - i, dv = v - j, k = j * wide + i;
    return (values[k] * (1 - du) + values[k + 1] * du) * (1 - dv) + (values[k + wide] * (1 - du) + values[k + wide + 1] * du) * dv;
  };
}

// How far inside a ring of places another one is, and below nothing outside it.
function replayTrackWithin(ring, x, z) {
  let least = Infinity, within = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j], [bx, bz] = ring[i], dx = bx - ax, dz = bz - az, share = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    least = Math.min(least, (ax + dx * share - x) ** 2 + (az + dz * share - z) ** 2);
    if (az > z !== bz > z && x < ax + (z - az) / dz * dx) within = !within;
  }
  return Math.sqrt(least) * (within ? 1 : -1);
}

// Islands along the inner edges of the bends: a round head, and a body that keeps to the edge of the road and runs out to a
// point. Each has its two edges from head to point, `near` the road and `far` from it, and the `ring` they make.
// `roomAt` tells how far a place is from any road, and from the outline.
function findReplayTrackIslands({ line, closed, step }, { sides, halves }, bends, roomAt) {
  const { island, clear, wides, longs, most, apart } = replayTrackSizes, count = line.length, found = [];
  const index = i => closed ? (i + count * 4) % count : i;
  // The way across the road, evened out: far from the road the least shake of it would show.
  const across = line.map((_, i) => {
    let x = 0, z = 0;
    for (let k = -5; k <= 5; k++) { const own = sides[closed ? (i + k + count) % count : Math.max(0, Math.min(count - 1, i + k))]; x += own[0]; z += own[1]; }
    const long = Math.hypot(x, z) || 1;
    return [x / long, z / long];
  });
  const spot = (u, side, out) => {
    const i = Math.floor(u), share = u - i, a = index(i), b = closed ? index(i + 1) : Math.min(count - 1, i + 1), blend = (p, q) => p + (q - p) * share;
    const off = side * (blend(halves[side < 0 ? 0 : 1][a], halves[side < 0 ? 0 : 1][b]) + out);
    return [blend(line[a][0], line[b][0]) + blend(across[a][0], across[b][0]) * off, blend(line[a][1], line[b][1]) + blend(across[a][1], across[b][1]) * off];
  };
  // How far out from each place along the road an island may reach, before it comes near another road or folds in on itself.
  const reach = [-1, 1].map(side => line.map((_, i) => {
    let out = island;
    for (; out < island + wides[0] + .01; out += .06) {
      const at = spot(i, side, out);
      if (roomAt(...at) < Math.min(clear, out) - .02) break;
      if (!closed && i > count - 2) break;
      const next = spot(i + (i < count - 1 || closed ? 1 : 0), side, out), ahead = line[index(i + 1)] ?? line[i];
      if ((next[0] - at[0]) * (ahead[0] - line[i][0]) + (next[1] - at[1]) * (ahead[1] - line[i][1]) < .2 * step * step) break;
    }
    return out - .06 - island;
  }));
  const body = share => 1 - share * share;
  for (const [which, side] of [[0, -1], [1, 1]]) for (const long of longs) for (let from = 0; from < count; from += 3) for (const way of [1, -1]) {
    // The length is told along the island, which is shorter than the road where it lies within a bend.
    let last = 0, gone = 0;
    for (let [x, z] = spot(from, side, island); gone < long && last < count * .6; last++) {
      const next = from + (last + 1) * way;
      if (!closed && (next < 0 || next >= count)) break;
      const at = spot(index(next), side, island);
      gone += Math.hypot(at[0] - x, at[1] - z); [x, z] = at;
    }
    if (gone < long) continue;
    let within = 0;
    for (let n = 0; n <= last; n++) within += Math.max(0, Math.min(.5, bends[index(from + n * way)] * side));
    for (const wide of wides) {
      let fits = true;
      for (let n = 0; n <= last && fits; n++) fits = reach[which][index(from + n * way)] >= wide * body(n / last);
      if (!fits) continue;
      found.push({ side, from, way, last, wide, long, worth: wide * long * (.25 + within / last * 2.4) });
      break;
    }
  }
  const islands = [];
  for (const { side, from, way, last, wide, long } of found.sort((a, b) => b.worth - a.worth)) {
    if (islands.length === most) break;
    const near = [], far = [], round = Math.min(.45, wide * .5 / long);
    // Closer together about the head, which is round.
    for (let n = 0; n <= 44; n++) {
      const share = n < 12 ? round * (1 - Math.cos(n / 12 * Math.PI / 2)) : round + (1 - round) * (n - 12) / 32;
      const cap = n < 12 ? Math.sqrt(1 - (1 - share / round) ** 2) : 1, u = from + share * last * way + (way < 0 && closed ? count * 2 : 0), full = wide * body(share);
      near.push(spot(u, side, island + full / 2 * (1 - cap)));
      far.push(spot(u, side, island + full / 2 * (1 + cap)));
    }
    if (islands.some(other => near.some(([x, z]) => other.ring.some(([a, b]) => Math.hypot(a - x, b - z) < apart)))) continue;
    islands.push({ near, far, wide, long, ring: [...near, ...far.slice(1, -1).reverse()] });
  }
  return islands;
}

// How much room is left about each place between `left`, `front` and as far as `wide` and `deep`, up to one length: kept on a
// grid, for much is laid and it is asked often. What is laid takes a disc of it.
function replayTrackRoom(left, front, wide, deep, step = .1) {
  const cols = Math.ceil(wide / step), rows = Math.ceil(deep / step), spare = new Float32Array(cols * rows).fill(1);
  return {
    take(x, z, r) {
      const u = (x - left) / step, v = (z - front) / step, reach = (r + 1) / step;
      for (let j = Math.max(0, Math.ceil(v - reach)); j <= Math.min(rows - 1, v + reach); j++) for (let i = Math.max(0, Math.ceil(u - reach)); i <= Math.min(cols - 1, u + reach); i++) {
        const off = Math.sqrt((i - u) ** 2 + (j - v) ** 2) * step - r;
        if (off < spare[j * cols + i]) spare[j * cols + i] = off;
      }
    },
    at: (x, z) => spare[Math.max(0, Math.min(rows - 1, Math.round((z - front) / step))) * cols + Math.max(0, Math.min(cols - 1, Math.round((x - left) / step)))],
  };
}

// Whether two flat shapes lie over each other, each told by its corners in turn and without a hollow: they do where no
// line can be drawn between them.
function replayTrackOver(one, other) {
  return [one, other].every(shape => shape.every(([ax, az], i) => {
    const [bx, bz] = shape[(i + 1) % shape.length], nx = az - bz, nz = bx - ax;
    if (Math.abs(nx) + Math.abs(nz) < 1e-9) return true;
    let [least, most, low, high] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const [x, z] of one) { const at = x * nx + z * nz; least = Math.min(least, at); most = Math.max(most, at); }
    for (const [x, z] of other) { const at = x * nx + z * nz; low = Math.min(low, at); high = Math.max(high, at); }
    return most > low && high > least;
  }));
}

// Finds a place for something `long` by `high`, as large as may be: `spots` are where its middle may be and how it may be
// turned there. `spareAt` tells how much room is left about a place, and none of it may be short of any. Null where it fits
// nowhere. The room is asked for at places a little apart, and a thin line may pass between them. So the `lines` are given as
// well, each by its corners, and none of them may come under it or within `apart` of it.
function findReplayTrackPlace({ long, high, round = false, sizes = [1, .85, .7] }, spots, spareAt, lines = [], apart = .02) {
  for (const size of sizes) {
    const own = { long: long * size, high: high * size }, across = Math.max(2, Math.ceil(own.long / .14)), down = Math.max(2, Math.ceil(own.high / .14)), covers = [];
    for (let j = 0; j <= down; j++) for (let i = 0; i <= across; i++) {
      const u = (i / across - .5), v = (j / down - .5);
      if (!round || Math.hypot(u, v) <= .56) covers.push([u * own.long, v * own.high]);
    }
    // The corners first: they are the first to be in the way.
    covers.sort((a, b) => Math.hypot(...b) - Math.hypot(...a));
    const [wide, deep] = [own.long / 2 + apart, own.high / 2 + apart], reach = Math.hypot(wide, deep);
    // What is round is held by sixteen sides about it, not within it: the bar of a badge runs out to its very ends, past the
    // round of it.
    const out = 1 / Math.cos(Math.PI / 16), rim = round ? Array.from({ length: 16 }, (_, i) => [Math.cos(i * Math.PI / 8) * wide * out, Math.sin(i * Math.PI / 8) * deep * out]) : [[-wide, -deep], [wide, -deep], [wide, deep], [-wide, deep]];
    let best = null;
    for (const [x, z, turn] of spots) {
      const cos = Math.cos(turn), sin = Math.sin(turn);
      let spare = Infinity;
      for (const [u, v] of covers) {
        spare = Math.min(spare, spareAt(x + cos * u - sin * v, z + sin * u + cos * v));
        if (spare < (best?.spare ?? 0)) break;
      }
      if (spare < 0 || (best && spare <= best.spare)) continue;
      const shape = rim.map(([u, v]) => [x + cos * u - sin * v, z + sin * u + cos * v]);
      if (!lines.some(line => Math.hypot(line[0][0] - x, line[0][1] - z) < reach + Math.max(...line.map(([a, b]) => Math.hypot(line[0][0] - a, line[0][1] - b))) && replayTrackOver(shape, line))) best = { x, z, turn, ...own, spare };
    }
    if (best) return best;
  }
  return null;
}

// The least rectangle that holds all the places: its middle, its half sizes, and how it is turned. It lies straight
// in the room unless turning it saves a good part of it.
function replayTrackSheet(places, margin = replayTrackSizes.margin) {
  const at = turn => {
    const cos = Math.cos(turn), sin = Math.sin(turn);
    let [left, right, front, back] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const [x, z] of places) {
      const u = x * cos + z * sin, v = z * cos - x * sin;
      left = Math.min(left, u); right = Math.max(right, u); front = Math.min(front, v); back = Math.max(back, v);
    }
    const u = (left + right) / 2, v = (front + back) / 2;
    return { x: u * cos - v * sin, z: u * sin + v * cos, wide: (right - left) / 2 + margin, deep: (back - front) / 2 + margin, turn };
  };
  const straight = at(0), least = Array.from({ length: 30 }, (_, i) => at((i - 15) * Math.PI / 60)).sort((a, b) => a.wide * a.deep - b.wide * b.deep)[0];
  return least.wide * least.deep < straight.wide * straight.deep * .85 ? least : straight;
}

// The marks and the paint of lines and kerbs, white on one sheet. What color each has is told where it is laid.
function paintReplayTrackSheet() {
  const [width, height] = [1024, 512], canvas = Object.assign(document.createElement('canvas'), { width, height }), pen = canvas.getContext('2d', { willReadFrequently: true });
  const random = garageRandom(83), parts = {};
  const part = (name, x, y, w, h, wear, draw) => {
    pen.save();
    pen.beginPath();
    pen.rect(x, y, w, h);
    pen.clip();
    pen.translate(x, y);
    draw(w, h);
    // Worn off in specks, too small to take anything from what it says.
    pen.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < w * h * wear; i++) {
      pen.fillStyle = `rgba(0,0,0,${.15 + random() * .5})`;
      pen.fillRect(random() * w, random() * h, 1 + random() * 2.4, 1 + random() * 1.8);
    }
    pen.restore();
    parts[name] = [(x + 1) / width, (y + 1) / height, (x + w - 1) / width, (y + h - 1) / height];
  };
  const logo = name => (w, h) => paintReplayLogo(pen, name, w / 2, h / 2, Math.min(w - 8, (h - 8) * replayCabinLogoShapes[name].wide / replayCabinLogoShapes[name].tall), '#fff');
  part('badge', 0, 0, 432, 368, .05, logo('labo'));
  part('ball', 436, 0, 368, 368, .05, logo('ballWhite'));
  part('bar', 0, 376, 480, 105, .010, logo('laboBar'));
  part('smile', 484, 376, 536, 104, .006, logo('smileWhite'));
  part('paint', 808, 0, 128, 128, .05, (w, h) => { pen.fillStyle = '#fff'; pen.fillRect(0, 0, w, h); });
  // What a parking place is marked with: a hatched block, the long loop between two cars, and an arrow.
  part('hatch', 808, 160, 212, 64, .05, (w, h) => {
    pen.strokeStyle = '#fff';
    pen.lineWidth = 4;
    pen.beginPath();
    pen.moveTo(4, 4); pen.lineTo(w - 24, 4); pen.lineTo(w - 4, h - 24); pen.lineTo(w - 4, h - 4); pen.lineTo(4, h - 4);
    pen.closePath();
    pen.stroke();
    pen.clip();
    for (let x = -h; x < w; x += 13) { pen.moveTo(x, h); pen.lineTo(x + h, 0); }
    pen.stroke();
  });
  part('slot', 808, 232, 212, 18, .04, (w, h) => { pen.strokeStyle = '#fff'; pen.lineWidth = 3.4; pen.beginPath(); pen.roundRect(3, 3, w - 6, h - 6, 6); pen.stroke(); });
  part('arrow', 808, 256, 148, 48, .05, (w, h) => {
    pen.fillStyle = '#fff';
    pen.beginPath();
    for (const [x, y] of [[4, h * .32], [w * .62, h * .32], [w * .62, 3], [w - 4, h / 2], [w * .62, h - 3], [w * .62, h * .68], [4, h * .68]]) pen.lineTo(x, y);
    pen.fill();
  });
  // The paint of the islands, with the grain of what it lies on.
  part('felt', 808, 308, 64, 64, .02, (w, h) => { pen.fillStyle = '#fff'; pen.fillRect(0, 0, w, h); });
  part('plain', 940, 0, 16, 16, 0, (w, h) => { pen.fillStyle = '#fff'; pen.fillRect(0, 0, w, h); });
  const pixels = new Uint8Array(pen.getImageData(0, 0, width, height).data.buffer);
  // White to the very edge, where nothing is painted as well: else the edges would be drawn dark.
  for (let i = 0; i < pixels.length; i += 4) pixels[i] = pixels[i + 1] = pixels[i + 2] = 255;
  for (let y = 308; y < 372; y++) for (let x = 808; x < 872; x++) { const at = (y * width + x) * 4; pixels[at] = pixels[at + 1] = pixels[at + 2] = 175 + random() * 80; }
  canvas.width = canvas.height = 0;
  return { image: { width, height, pixels }, parts };
}

// The rubber the car left, in broad bands that lie over each other, and what it swept pale beside them: dark in one channel,
// pale in another. All of it is softened after, for on the mats it looks breathed on.
function paintReplayTrackRubber(course, { line, closed, step }, { sides, halves }, pen, spot, density) {
  const slides = driveSlides(course), { points } = course, size = course.carScale || 1, random = garageRandom(37), count = line.length;
  pen.lineCap = 'butt';
  // It comes on where the car is first seen, and dies away where it is lost.
  const broken = i => !points[i + 1] || points[i + 1].t - points[i].t > .2 || Math.hypot(points[i + 1].x - points[i].x, points[i + 1].z - points[i].z) > 1.2, seen = points.map(() => 1);
  for (const way of [1, -1]) for (let n = 0, long = 0; n < points.length; n++) {
    const i = way > 0 ? n : points.length - 1 - n, before = i - way;
    long = before < 0 || before >= points.length || broken(Math.min(i, before)) ? 0 : long + Math.hypot(points[i].x - points[before].x, points[i].z - points[before].z);
    seen[i] = Math.min(seen[i], long / 3);
  }
  for (let i = 0; i < points.length - 1; i += 4) {
    const run = points.slice(i, i + 5);
    if (run.some((_, k) => k && broken(i + k - 1))) continue;
    const slide = Math.abs(slides[i + 2] ?? slides[i] ?? 0), level = (.45 + .55 * Math.min(1, slide / 35)) * seen[i];
    pen.beginPath();
    // The rear of the car leaves the most of it.
    run.forEach(({ x, z, heading }, k) => pen[k ? 'lineTo' : 'moveTo'](...spot(x - Math.cos(heading) * .2 * size, z - Math.sin(heading) * .2 * size)));
    for (const [wide, amount] of [[1.7, 5], [1.2, 5], [.7, 4]]) {
      pen.strokeStyle = `rgb(0,${Math.round(amount * level)},0)`;
      pen.lineWidth = wide * density;
      pen.stroke();
    }
  }
  for (let n = 0; n < Math.min(70, count * step * 1.3); n++) {
    const from = Math.floor(random() * count), long = Math.round((3 + random() * 6) / step), across = (random() * 2 - 1) * .9, wide = .12 + random() ** 2 * .5, dark = n % 5 < 3;
    // It comes on and dies away.
    for (const share of [1, .8, .6, .4]) {
      const reach = Math.round(long * share / 2);
      pen.beginPath();
      for (let k = -reach, first = true; k <= reach; k += 2) {
        const i = closed ? (from + k + count * 8) % count : from + k;
        if (i < 0 || i >= count) continue;
        const out = across * halves[across < 0 ? 0 : 1][i];
        pen[first ? 'moveTo' : 'lineTo'](...spot(line[i][0] + sides[i][0] * out, line[i][1] + sides[i][1] * out));
        first = false;
      }
      pen.strokeStyle = dark ? 'rgb(0,8,0)' : 'rgb(0,0,30)';
      pen.lineWidth = wide * density;
      pen.stroke();
    }
  }
}

// Spreads one channel of a map over `reach` places to each side, twice over.
function softenReplayTrack(pixels, width, height, channel, reach) {
  const row = new Float32Array(Math.max(width, height)), share = 1 / (reach * 2 + 1);
  for (const [lines, long, over, step] of [[height, width, width * 4, 4], [width, height, 4, width * 4]]) for (let n = 0; n < lines; n++) for (let pass = 0; pass < 2; pass++) {
    const from = n * over + channel;
    let sum = 0;
    for (let i = 0; i < long; i++) row[i] = pixels[from + i * step];
    const at = i => row[Math.max(0, Math.min(long - 1, i))];
    for (let i = -reach; i < reach; i++) sum += at(i);
    for (let i = 0; i < long; i++) {
      sum += at(i + reach);
      pixels[from + i * step] = sum * share + .5;
      sum -= at(i - reach);
    }
  }
}

// The picture of the mat from right above, straight along its own sides, and the corners of what it shows. Around the mat
// it is clear, but for the thin shade the mat throws on the floor. Its sizes are powers of two, so that it can be taken
// smaller where it is seen from afar.
function pictureReplayTrackMat(scene, { x, z, wide, deep, turn }, rim = 16) {
  const long = Math.max(wide, deep) > 4.5 ? 2048 : 1024, least = Math.min(wide, deep) / Math.max(wide, deep) > .7 ? long : long / 2, [w, h] = wide >= deep ? [long, least] : [least, long];
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h }), pen = canvas.getContext('2d');
  const across = (w / 2 - rim) / wide, down = (h / 2 - rim) / deep, cos = Math.cos(turn), sin = Math.sin(turn), high = 12;
  const camera = (px, y, pz) => [((px - x) * cos + (pz - z) * sin) * across, ((px - x) * sin - (pz - z) * cos) * down, high - y];
  if (!pen || !scene.paint(pen, camera, high, [x, high, z])) return null;
  // The lamps of a garage are dim, and darken what lies under them. The mat is printed the brighter for it, so that it is
  // seen there about as it is on paper.
  pen.globalCompositeOperation = 'color-dodge';
  pen.fillStyle = 'rgb(76,76,76)';
  pen.fillRect(0, 0, w, h);
  pen.globalCompositeOperation = 'source-over';
  pen.fillStyle = '#000';
  for (const area of [[0, 0, w, rim], [0, h - rim, w, rim], [0, 0, rim, h], [w - rim, 0, rim, h]]) pen.clearRect(...area);
  pen.globalCompositeOperation = 'destination-over';
  pen.shadowColor = 'rgba(0,0,0,.8)';
  pen.shadowBlur = rim * .8;
  pen.fillRect(rim, rim, w - rim * 2, h - rim * 2);
  const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => {
    const u = a * w / 2 / across, v = b * h / 2 / down;
    return [x + u * cos - v * sin, z + u * sin + v * cos];
  });
  return { canvas, w, h, corners };
}

// The ground is the same under every course, and is made once. So are the paints and the marks.
let replayTrackTile, replayTrackPaints;

// The mat for a drive, given as the filmed floor is: the picture of it, and where it lies. Null where it cannot be made.
function createReplayTrackMat(course) {
  const road = typeof document === 'undefined' ? null : replayRoadLine(course, .125);
  if (!road) return null;
  const { line, closed } = road, count = line.length, shape = replayRoadShape(road), { edge, halves } = shape, sizes = replayTrackSizes;
  const halfAt = (i, side) => halves[side < 0 ? 0 : 1][i], bends = replayRoadBends(road), room = replayRoomAround(course);
  const map = replayRoadMap(road, shape, (pen, spot, density) => paintReplayTrackRubber(course, road, shape, pen, spot, density));
  const outline = replayTrackOutline(road, shape), { width, height, pixels, bounds } = map, density = width * bounds[2];

  // The rest of the map. The rubber has no hard edge anywhere, and however many laps were driven, the darkest of it is about as dark.
  for (const channel of [1, 2]) softenReplayTrack(pixels, width, height, channel, Math.max(1, Math.round(.16 * density)));
  const tally = new Uint32Array(256);
  let rubbedOver = 0;
  for (let at = 1; at < pixels.length; at += 4) if (pixels[at] > 4) { tally[pixels[at]]++; rubbedOver++; }
  let strong = 255;
  for (let left = rubbedOver * .10; strong > 24 && (left -= tally[strong]) > 0;) strong--;
  for (let row = 0, at = 0; row < height; row++) for (let col = 0; col < width; col++, at += 4) {
    const paved = outline(bounds[0] + (col + .5) / density, bounds[1] + (row + .5) / density), dark = Math.min(1, pixels[at + 1] / strong), pale = pixels[at + 2] / 255;
    pixels[at + 1] = 127.5 + 127.5 * Math.max(-1, Math.min(1, dark - pale * (1 - .45 * dark)));
    pixels[at + 2] = 0;
    pixels[at + 3] = 127.5 + 127.5 * Math.max(-1, Math.min(1, paved / 1.3));
  }
  const rubbed = (x, z) => { const at = map.texel(x, z); return at < 0 ? 0 : Math.max(0, pixels[at * 4 + 1] / 127.5 - 1); };

  const { image: sheet, parts } = replayTrackPaints ??= paintReplayTrackSheet(), mesh = createReplayMesh(), lines = [];
  // A print of some color lies in the picture as it looks on paper, and under the rubber where there is any.
  const print = color => (x, y, z) => { const worn = 1 - .5 * rubbed(x, z); return color.map(value => replayUnfilmed(value * worn)); };
  const white = [.80, .79, .77], blue = [.235, .500, .690];
  // All that is laid on the asphalt takes its room, for the marks to keep clear of.
  const free = replayTrackRoom(bounds[0], bounds[1], width / density, height / density);
  // Lays a strip along two edges that run side by side, in pieces that take turns: [how long, what color], or none for a gap.
  const strip = (near, far, turns, y) => {
    let turn = 0, left = turns[0][0];
    for (let i = 1; i < near.length; i++) {
      const long = Math.hypot(near[i][0] - near[i - 1][0], near[i][1] - near[i - 1][1]), at = (side, share) => [0, 1].map(k => side[i - 1][k] + (side[i][k] - side[i - 1][k]) * share);
      free.take((near[i][0] + far[i][0]) / 2, (near[i][1] + far[i][1]) / 2, Math.hypot(near[i][0] - far[i][0], near[i][1] - far[i][1]) / 2);
      for (let from = 0; from < long - 1e-6;) {
        const to = Math.min(long, from + left), [a, b] = [from / long, to / long], color = turns[turn][1];
        if (color) {
          const [p, q, r, s] = [at(near, a), at(near, b), at(far, b), at(far, a)], [u0, v0, u1, v1] = parts.paint, u = u0 + (u1 - u0) * (i * .37 % .6), v = v0 + (v1 - v0) * (i * .61 % .6), share = Math.min(.4, (to - from) * 1.3);
          lines.push([p, q, r, s]);
          mesh.quad('sheet', [p, q, r, s].map(([x, z]) => [x, y, z]), [u, v, u + (u1 - u0) * share, v + (v1 - v0) * .24], print(color), 'sheer');
        }
        left -= to - from;
        if (left < 1e-6) { turn = (turn + 1) % turns.length; left = turns[turn][0]; }
        from = to;
      }
    }
  };
  // The stretches of the road for which something holds, each from where to where. One that goes over the join is whole.
  const stretches = holds => {
    const found = [], start = closed ? Array.from({ length: count }, (_, i) => i).find(i => !holds(i)) ?? 0 : 0;
    let own = null;
    for (let n = 0; n <= count; n++) {
      const i = (start + n) % count;
      if (n < count && holds(i)) (own ??= []).push(i);
      else if (own) { found.push(own); own = null; }
    }
    return found;
  };

  // The lap begins on the straightest of the road.
  const bent = i => { let sum = 0; for (let k = -10; k <= 10; k++) sum += Math.abs(bends[closed ? (i + k + count) % count : Math.max(0, Math.min(count - 1, i + k))]); return sum; };
  const start = line.map((_, i) => i).filter(i => closed || (i > 16 && i < count - 16)).sort((a, b) => bent(a) - bent(b))[0];
  // About a bend tighter than the road is wide its edge folds back, or leaps over the road to the next place. Nothing is laid
  // along it there. Looked at all the way to the next place, over the breadth of a kerb. A little is let be: where the
  // road grows wider its edge is a little within the map of it, and no harm done.
  const folded = (i, side) => {
    const j = closed ? (i + 1) % count : Math.min(count - 1, i + 1);
    for (const out of [0, sizes.kerbWide / 2, sizes.kerbWide]) {
      const [ax, az] = edge(i, side, halfAt(i, side) + out), [bx, bz] = edge(j, side, halfAt(j, side) + out), steps = Math.ceil(Math.hypot(bx - ax, bz - az) / .08) || 1;
      for (let n = 0; n <= steps; n++) if (map.inside(ax + (bx - ax) * n / steps, az + (bz - az) * n / steps) > .15) return true;
    }
    return false;
  };
  // Beside the road and outside the lap. A drive that never closes has its outside wherever no road follows.
  const outside = (i, side) => {
    const [x, z] = edge(i, side, halfAt(i, side) + .15);
    if (map.inside(x, z) > -.07) return false;
    if (folded(i, side)) return false;
    if (closed) return replayTrackWithin(line, x, z) < 0;
    for (let far = .3; far < 12; far += .3) if (map.inside(...edge(i, side, halfAt(i, side) + far)) > -.05) return false;
    return true;
  };
  const islands = findReplayTrackIslands(road, shape, bends, (x, z) => Math.min(-map.inside(x, z), outline(x, z)));
  // An island beside the outer edge has its own line there.
  const beside = ([x, z]) => islands.some(({ near }) => near.some(([a, b]) => Math.hypot(a - x, b - z) < .3));
  const arcs = [];
  for (const side of [-1, 1]) {
    // Along the outer edge of the road: kerbs about the bends that lie on the outline, and lines between them, now whole and now broken.
    const outer = line.map((_, i) => outside(i, side));
    const swell = line.map((_, i) => {
      let sum = 0;
      for (let k = -6; k <= 6; k++) sum += Math.max(0, Math.min(1, (-bends[closed ? (i + k + count) % count : Math.max(0, Math.min(count - 1, i + k))] * side - .10) / .14));
      return outline(...edge(i, side, halfAt(i, side))) < .3 ? sum / 13 : 0;
    });
    // Where the whole lap is one bend, there are kerbs along two parts of it.
    const whole = closed && line.every((_, i) => outer[i] && swell[i] > .2), kerbs = stretches(i => outer[i] && swell[i] > .2 && !(whole && (i / count * 2) % 1 > .7)).filter(own => own.length > 8), kerbed = new Set(kerbs.flat());
    for (const own of kerbs) {
      // It swells and runs out over a good length, as thin as a line at its ends.
      const wide = own.map((i, n) => { const share = Math.min(1, Math.min(n, own.length - 1 - n) * road.step / Math.min(2.2, own.length * road.step * .4)); return sizes.line * 1.3 + (sizes.kerbWide - sizes.line * 1.3) * Math.min(1, swell[i] * 1.6) * share * (2 - share); });
      strip(own.map(i => edge(i, side, halfAt(i, side))), own.map((i, n) => edge(i, side, halfAt(i, side) + wide[n])), [[sizes.kerb[0], blue], [sizes.kerb[1], white]], .003);
    }
    stretches(i => outer[i] && !kerbed.has(i) && !beside(edge(i, side, halfAt(i, side)))).forEach((own, n) => {
      // A scrap of a line would look like something dropped.
      if (own.length < 10) return;
      strip(own.map(i => edge(i, side, halfAt(i, side))), own.map(i => edge(i, side, halfAt(i, side) + sizes.line)), n % 2 ? [[sizes.dash[0], white], [sizes.dash[1], null]] : [[99, white]], .002);
    });
    // Thin arcs on the road itself, a little in from the outside of its long bends.
    for (const own of kerbs.filter(own => own.length * road.step > 3).slice(0, 3)) {
      const part = own.slice(Math.round(own.length * .3), Math.round(own.length * .75)), out = i => halfAt(i, side) - .34;
      if (part.every(i => out(i) > .3 && Math.abs(i - start) > 6)) arcs.push([part.map(i => edge(i, side, out(i))), part.map(i => edge(i, side, out(i) + sizes.line * .8))]);
    }
  }
  for (const [near, far] of arcs) strip(near, far, [[99, white]], .002);
  // Where the lap begins: two short lines, one behind the other.
  if (start !== undefined) for (const [side, shift] of [[-1, 0], [1, 2]]) {
    const i = (start + shift) % count, ahead = [edge(i, 1, 0), edge(i, 1, 1)], along = [ahead[1][1] - ahead[0][1], ahead[0][0] - ahead[1][0]];
    const row = by => [.08, .28, .48, halfAt(i, side) - .08].map(out => { const [x, z] = edge(i, side, out); return [x + along[0] * by, z + along[1] * by]; });
    strip(row(0), row(sizes.line), [[99, white]], .002);
  }

  // Blue at the head, green at the point, and a white line about them. The last of three islands has blocks about its head instead.
  const hue = share => { const [a, b, by] = share < .5 ? [[.165, .435, .600], [.190, .480, .455], share * 2] : [[.190, .480, .455], [.215, .540, .225], share * 2 - 1]; return a.map((value, i) => value + (b[i] - value) * by); };
  islands.forEach(({ near, far, ring }, n) => {
    const [u0, v0, u1, v1] = parts.felt, last = near.length - 1, colors = near.map((_, i) => hue(i / last));
    let gone = 0;
    for (let i = 0; i < last; i++) {
      const long = Math.hypot(near[i + 1][0] - near[i][0], near[i + 1][1] - near[i][1]), wide = Math.hypot(far[i][0] - near[i][0], far[i][1] - near[i][1]);
      const u = gone * .9 % .5, corners = [near[i], near[i + 1], far[i + 1], far[i]], shades = [colors[i], colors[i + 1], colors[i + 1], colors[i]];
      let k = 0;
      mesh.quad('sheet', corners.map(([x, z]) => [x, .0015, z]), [u0 + (u1 - u0) * u, v0, u0 + (u1 - u0) * (u + long * .9), v0 + (v1 - v0) * Math.min(1, wide * .9 + .02)], (x, y, z) => print(shades[k++].map(value => value * 1.18))(x, y, z), 'sheer');
      gone += long;
    }
    // Toward the point the line grows thin with the island, so that neither side of it sticks out over the other.
    const inward = (list, from, by) => list.map(([x, z], i) => {
      const [ax, az] = list[Math.max(0, i - 1)], [bx, bz] = list[Math.min(list.length - 1, i + 1)], long = Math.hypot(bx - ax, bz - az) || 1, way = [-(bz - az) / long, (bx - ax) / long];
      const side = replayTrackWithin(ring, x + way[0] * .02, z + way[1] * .02) >= replayTrackWithin(ring, x - way[0] * .02, z - way[1] * .02) ? 1 : -1;
      const at = from(i), least = Math.min(by, Math.hypot(near[at][0] - far[at][0], near[at][1] - far[at][1]) * .5 + (at < 8 ? by : .004));
      return [x + way[0] * side * least, z + way[1] * side * least];
    });
    const end = n === 2 ? Math.round(last * .62) : last, about = [...near.slice(0, end + 1).reverse(), ...far.slice(1, end + 1)];
    strip(about, inward(about, i => Math.abs(i - end), n === 2 ? .12 : sizes.line), n === 2 ? [[.15, white], [.13, null]] : [[99, white]], .002);
    for (let i = 0; i <= last; i++) free.take((near[i][0] + far[i][0]) / 2, (near[i][1] + far[i][1]) / 2, Math.hypot(near[i][0] - far[i][0], near[i][1] - far[i][1]) / 2);
  });

  const upright = room.seat[2] > room.close - 5 ? 0 : -Math.PI / 2;
  const lay = (name, { x, z, turn, long, high }, color, y = .004) => {
    const right = [Math.cos(turn) * long / 2, Math.sin(turn) * long / 2], down = [-Math.sin(turn) * high / 2, Math.cos(turn) * high / 2];
    mesh.quad('sheet', [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([a, b]) => [x + right[0] * a + down[0] * b, y, z + right[1] * a + down[1] * b]), parts[name], print(color), 'sheer');
  };
  // Small words along the islands, that run with them.
  [['bar', 1.10, .24], ['smile', 1.30, .251], null].forEach((mark, n) => {
    if (!mark || !islands[n]) return;
    const { near, far, ring } = islands[n], spots = near.slice(4, 34).map((at, i) => {
      const other = far[i + 4], [ax, az] = near[i], [bx, bz] = near[i + 8], turn = Math.atan2(bz - az, bx - ax);
      return [(at[0] + other[0]) / 2, (at[1] + other[1]) / 2, Math.cos(turn - upright) < -.05 ? turn + Math.PI : turn];
    });
    const place = findReplayTrackPlace({ long: mark[1], high: mark[2], sizes: [1, .85, .72] }, spots, (x, z) => replayTrackWithin(ring, x, z) - sizes.line - .025, lines);
    if (place) lay(mark[0], place, [.86, .85, .83]);
  });
  // What is worn into the asphalt lies where little rubber does, and clear of all that is laid.
  const open = [];
  for (let z = bounds[1] + 2.4; z < bounds[1] + height / density - 2.4; z += .25) for (let x = bounds[0] + 2.4; x < bounds[0] + width / density - 2.4; x += .25) if (outline(x, z) > .3 && rubbed(x, z) < .5 && free.at(x, z) > .15) open.push([x, z]);
  const spareAt = (most, room, driven = 1) => (x, z) => Math.min(free.at(x, z) - room, (most - rubbed(x, z)) * .8, driven - map.inside(x, z), outline(x, z) - .1);
  for (const [name, long, high] of [['badge', 1.17, 1], ['ball', 1.08, 1.08]]) {
    const place = findReplayTrackPlace({ long, high, round: true, sizes: [1, .88, .76, .66] }, open.map(([x, z]) => [x, z, upright]), spareAt(.55, .07), lines);
    if (!place) continue;
    lay(name, place, [.70, .69, .68]);
    free.take(place.x, place.z, place.long / 2 + .3);
  }
  // Where there is still room, and nobody drives: places to park, as many as there is room for, and an arrow.
  const turns = Array.from({ length: 6 }, (_, i) => i * Math.PI / 6), wayward = open.filter((_, i) => i % 2 === 0).flatMap(([x, z]) => turns.map(turn => [x, z, turn]));
  let parked = false;
  for (const { long, high, pieces } of [
    { long: 2.2, high: 2.5, pieces: [['hatch', 0, -.93, 2.2, .64], ['slot', -.42, -.1, 1.3, .11], ['slot', -.42, .55, 1.3, .11], ['slot', -.42, 1.2, 1.3, .11]] },
    { long: 1.3, high: 1.4, pieces: [['slot', 0, -.65, 1.3, .11], ['slot', 0, 0, 1.3, .11], ['slot', 0, .65, 1.3, .11]] },
    { long: 1.5, high: .44, pieces: [['hatch', 0, 0, 1.5, .44]] },
    { long: .72, high: .23, pieces: [['arrow', 0, 0, .72, .23]] },
  ]) {
    const place = parked && pieces[0][0] !== 'arrow' ? null : findReplayTrackPlace({ long, high, sizes: [1] }, wayward, spareAt(.5, .08, .04), lines);
    if (!place) continue;
    parked = true;
    const { x, z, turn } = place, cos = Math.cos(turn), sin = Math.sin(turn);
    for (const [name, a, b, wide, deep] of pieces) lay(name, { x: x + cos * a - sin * b, z: z + sin * a + cos * b, turn, long: wide, high: deep }, white, .0035);
    for (let u = -long / 2; u <= long / 2; u += .2) for (let v = -high / 2; v <= high / 2; v += .2) free.take(x + cos * u - sin * v, z + sin * u + cos * v, .25);
  }

  const mat = replayTrackSheet(line.flatMap((_, i) => [-1, 1].map(side => edge(i, side, halfAt(i, side)))));
  const scene = createReplayScene({ look: replayTrackLook, map, mesh, out: 90, extra: { ...(replayTrackTile ??= paintReplayTrackTile()), bounds: [0, 0, .25, .25], repeats: true }, sheets: { sheet: { image: sheet } } });
  if (!scene) return null;
  const image = pictureReplayTrackMat(scene, mat);
  scene.dispose();
  return image && {
    image,
    covers(x, z) {
      const cos = Math.cos(mat.turn), sin = Math.sin(mat.turn), dx = x - mat.x, dz = z - mat.z;
      return Math.abs(dx * cos + dz * sin) < mat.wide && Math.abs(dz * cos - dx * sin) < mat.deep;
    },
    // It is only ever laid by a garage, which has the picture. Where that cannot draw, there is no mat either.
    paint: () => false,
    dispose() { image.canvas.width = image.canvas.height = 0; },
  };
}
