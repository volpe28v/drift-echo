// Shapes a coupe with few faces, each where it tells: bumpers that run round the corners with real openings in them, a
// cabin with leaning pillars, wide arches bolted over the wheels, and wheels with depth of their own.
// Coordinates are [along, up, across] in car lengths, with the nose at .5 and the ground at 0.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createCarBody, curve, materials, pack, positionScale } from './car-mesh.mjs';

const { paint, trim, glass, plate, headlight, taillight, tire, rim } = materials;
// The page swells the panels as it loads them. What lies on them is laid on the swollen ones, or they would cut through it.
const { roundReplayBody } = vm.runInNewContext(['replay-livery', 'replay-car-finish']
  .map(name => readFileSync(new URL(`../src/${name}.js`, import.meta.url), 'utf8')).join('\n') + ';({ roundReplayBody })', {});
const mix = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t);
const radians = degrees => degrees * Math.PI / 180;

// The half section of the body: levels 0 to 5 climb the side, and the rest run over the top to the middle. The bumpers
// carry the levels of the side round the corners, and meet the levels of the top one by one.
const shoulder = 5;
// How the section goes over the shoulder: how far out, and how far up from the edge of the wing to the deck.
const flatTop = { upper: .982, drop: .005, out: [.945, .87, .68, .45, .22, 0], rise: [0, .55, .85, .97, 1] };

// The same car without its kit, as it left the works: no wing, lip or diffuser, and wings that swell only as far as those
// of the real one, with the wheels drawn in under them. `stock` holds what is its own in that state.
export function stockCoupe({ stock, ...spec }) {
  const { arches, slim = 1, ...own } = stock, wide = { ...spec.arches, soft: true, reach: .050, ...arches };
  return { ...spec, wing: undefined, skirt: -.004, plain: true, kit: false, slim, track: wide.front * slim - .034,
    nose: { ...spec.nose, lip: { reach: .002 }, canards: [] }, wheel: { ...spec.wheel, camber: { front: .02, rear: .015 } }, arches: wide, ...own };
}

export function shapeCoupe({ axles, track, beltline, door, wheel, arches, curves, nose, tail, cabin, mirror, wing, exhausts, bulbs, skirt = 0, plain = false, kit = true, slim = 1, tone = () => paint, lamps = [], lensed, top: over = flatTop, extras }) {
  const { body, addBox, addSlab, face } = createCarBody();
  const [half, crest, deck, line, sill] = ['half', 'crest', 'deck', 'line', 'sill'].map(name => curve(...curves[name]));
  const middle = shoulder + over.out.length - 1;
  const radius = wheel.radius, opening = radius * 1.13;

  // Both sides of the car at once. `group` parts the light at a crease without another face for it.
  function put(id, points, inside, group = 0) {
    for (const s of [1, -1]) {
      const from = body.length;
      face(id, points.map(([x, y, z]) => [x, y, z * s]), [inside[0], inside[1], inside[2] * s]);
      for (let i = from; i < body.length; i++) body[i].group = group;
    }
  }

  function section(x) {
    const wide = half(x), low = sill(x), top = crest(x), mark = line(x), flat = deck(x);
    const side = [[low, .955], [low + .020, .985], [low + (mark - low) * .58, .970], [mark, 1], [mark + (top - mark) * .55, over.upper], [top - over.drop, over.out[0]]]
      .map(([up, share]) => [up, share * wide]);
    return [...side, ...over.out.slice(1).map((share, i) => [top + (flat - top) * over.rise[i], share * wide])];
  }
  const across = (rows, up) => {
    const i = Math.min(shoulder, Math.max(1, rows.findIndex(row => row[0] >= up))), [a, b] = [rows[i - 1], rows[i]];
    return a[1] + (b[1] - a[1]) * Math.max(0, Math.min(1, (up - a[0]) / (b[0] - a[0])));
  };
  const archAt = x => Math.max(...[axles.front, axles.rear].map(axle => Math.abs(x - axle) < opening
    ? radius + Math.sqrt(opening ** 2 - (x - axle) ** 2) : 0));
  function station(x) {
    const rows = section(x), arch = archAt(x);
    return rows.map(([up, z], level) => {
      if (!arch || level > shoulder) return [x, up, z];
      const raised = Math.max(up, Math.min(arch + level * .003, rows[shoulder][0] - (shoulder - level) * .001));
      return [x, raised, across(rows, raised)];
    });
  }

  const stations = new Set([tail.from, nose.from, ...curves.stations]);
  for (const axle of [axles.front, axles.rear]) for (const share of [-1, -.72, 0, .72, 1]) stations.add(axle + share * (opening + .0005));
  const rows = [...stations].filter(x => x >= tail.from && x <= nose.from).sort((a, b) => a - b).map(station);
  const cabinOut = curve(...cabin.belt.at.map((x, i) => [x, cabin.belt.out[i]]));
  const groupOf = (level, x) => level < 1 ? 1 : level < 3 ? 2 : level < 7 || x < 0 ? 3 : 4;
  for (let i = 1; i < rows.length; i++) for (let level = 0; level < middle; level++) {
    const x = (rows[i - 1][0][0] + rows[i][0][0]) / 2;
    // What the cabin stands on is never seen.
    // The windows lean in over it, so its ends stay, and so does what reaches out beside it.
    if (level >= 7 && [rows[i - 1], rows[i]].every(row => row[level][2] < cabinOut(row[0][0]) - .004) && rows[i - 1][0][0] > cabin.belt.at[0] + .06 && rows[i][0][0] < cabin.belt.at.at(-1) - .05) continue;
    if (level < shoulder && archAt(x) && rows[i][level + 1][1] - rows[i][level][1] < .0035 && rows[i - 1][level + 1][1] - rows[i - 1][level][1] < .0035) continue;
    put(tone(level, x), [rows[i - 1][level], rows[i][level], rows[i][level + 1], rows[i - 1][level + 1]], [x, deck(x) * .5, 0], groupOf(level, x));
  }

  // A bumper: every level of the side goes on round the corner to the middle of the car.
  function bumper({ middles, round, turns, openings, cells = () => paint, lift }, edge, way) {
    const columns = middle - shoulder, grid = middles.map(([x, up], level) => Array.from({ length: columns + 1 }, (_, k) => {
      if (k === 0) return edge[level];
      const angle = turns[k] * Math.PI / 2, [x0, y0, z0] = edge[level], share = Math.sin(angle) ** round;
      return [x0 + (x - x0) * share, y0 + (up - y0) * share + (lift?.(level, k) ?? 0), k === columns ? 0 : z0 * Math.cos(angle) ** round];
    }));
    const inside = [edge[0][0] - way * .1, .11, 0], holes = new Set();
    for (const { levels: [low, high], columns: [from, to], deep, kind, back = 0 } of openings) {
      const sunk = (level, k) => { const [x, y, z] = grid[level][k]; return [x - way * deep, y - back, z]; };
      for (let level = low; level < high; level++) for (let k = from; k < to; k++) {
        holes.add(level + ':' + k);
        put(kind, [sunk(level, k), sunk(level, k + 1), sunk(level + 1, k + 1), sunk(level + 1, k)], inside, 6);
      }
      // The walls of the opening look at its middle, not away from the car.
      const heart = [0, 1, 2].map(i => (grid[low][from][i] + grid[high][to][i]) / 2);
      const wall = (a, b, c, d) => {
        const centre = [0, 1, 2].map(i => (a[i] + b[i]) / 2);
        put(trim, [a, b, c, d], centre.map((value, i) => 2 * value - heart[i]), 7);
      };
      for (let k = from; k < to; k++) for (const level of [low, high]) wall(grid[level][k], grid[level][k + 1], sunk(level, k + 1), sunk(level, k));
      for (let level = low; level < high; level++) for (const k of to === columns ? [from] : [from, to]) wall(grid[level][k], grid[level + 1][k], sunk(level + 1, k), sunk(level, k));
    }
    for (let level = 0; level < shoulder; level++) for (let k = 0; k < columns; k++) {
      if (holes.has(level + ':' + k)) continue;
      put(cells(level, k), [grid[level][k], grid[level][k + 1], grid[level + 1][k + 1], grid[level + 1][k]], inside, groupOf(level, 0));
    }
    // The bonnet or the lid of the boot, out to the edge of the bumper.
    const steps = 3, top = Array.from({ length: steps + 1 }, (_, step) => Array.from({ length: columns + 1 }, (_, k) => {
      const t = step / steps, a = edge[shoulder + k], b = grid[shoulder][k], point = mix(a, b, t);
      // It leaves the body level and bends down toward the edge.
      if (step && step < steps) point[1] = a[1] + (b[1] - a[1]) * t ** (way > 0 ? 1.5 : 1.8);
      return point;
    }));
    for (let step = 1; step <= steps; step++) for (let k = 0; k < columns; k++) {
      put(tone(shoulder + k, (top[step - 1][k][0] + top[step][k][0]) / 2), [top[step - 1][k], top[step][k], top[step][k + 1], top[step - 1][k + 1]], [edge[0][0], .05, 0], groupOf(shoulder + k, way));
    }
    return grid;
  }
  const front = bumper(nose, rows.at(-1), 1), back = bumper(tail, rows[0], -1);

  // How far out the skin of the side is, also where the bumpers have begun to turn in.
  function skin(x, up) {
    const grid = x > nose.from ? front : x < tail.from ? back : null;
    if (!grid) return across(section(x), up);
    const level = Math.max(1, Math.min(shoulder, grid.findIndex(row => row[0][1] >= up)));
    const row = grid[level < 0 ? shoulder : level], k = Math.max(1, row.findIndex(point => Math.abs(point[0]) >= Math.abs(x)));
    const [a, b] = [row[k - 1], row[k]];
    return a[2] + (b[2] - a[2]) * Math.max(0, Math.min(1, (x - a[0]) / (b[0] - a[0] || 1)));
  }

  // Wide arches: a flat rim around the wheel, and a slope from it down to the body.
  for (const [axle, wide] of [[axles.front, arches.front], [axles.rear, arches.rear]]) {
    const count = arches.soft ? 13 : 16, ring = Array.from({ length: count + 1 }, (_, i) => {
      const angle = radians(-24 + 228 * i / count), at = (r, z) => [axle + Math.cos(angle) * r, radius + Math.sin(angle) * r, z];
      const foot = at(opening + arches.reach * (.55 + .45 * Math.max(0, Math.sin(angle))), 0);
      // It ends under the top of the wing, so that the bonnet keeps its own line.
      foot[1] = Math.min(foot[1], section(Math.max(tail.from, Math.min(nose.from, foot[0])))[shoulder][0] - .001);
      // The arch is widest over the wheel and draws in toward its feet.
      const out = Math.max(wide - .010 * (1 - Math.max(0, Math.sin(angle))) ** 2, skin(foot[0], foot[1]) + .003);
      if (arches.soft) {
        // The wing swells over the wheel in one piece with the body, and leaves it as gently as it comes back to it.
        const lip = at(opening + .003, 0);
        return [at(opening - .001, out - .030), at(opening - .001, out - .001), ...[0, .3, .64, 1].map(t => {
          const [x, up] = mix(lip, foot, t), low = skin(x, up) - .0015;
          return [x, up, low + (Math.max(out, low) - low) * (1 - t) ** 2 * (1 + 2 * t)];
        })];
      }
      return [at(opening - .001, out - .030), at(opening - .001, out), at(opening + .007, out), [foot[0], foot[1], skin(foot[0], foot[1]) - .0015]];
    });
    for (let i = 1; i <= count; i++) for (let k = 0; k < ring[0].length - 1; k++) {
      put(k ? arches.kind ?? paint : trim, [ring[i - 1][k], ring[i][k], ring[i][k + 1], ring[i - 1][k + 1]], k ? [axle, radius * .4, 0] : [axle + (ring[i][0][0] - axle) * 3, radius + (ring[i][0][1] - radius) * 3, wide], k && arches.soft ? 9 : 8 + k);
    }
  }

  // The cabin. Every pillar goes from its foot at the belt to its place at the edge of the roof.
  const { belt, rail, screen, rear, crown, bubble = 0, glazed } = cabin, last = belt.at.length - 1;
  const heights = i => [belt.up[i] - .016, ...(cabin.panes?.[i] ?? [belt.up[i] + .003, rail.up[i] - .009]), rail.up[i]];
  const side = (i, k) => {
    const [low, , , high] = heights(i), t = (heights(i)[k] - low) / (high - low), bow = .006 * Math.sin(t * Math.PI);
    return [belt.at[i] + (rail.at[i] - belt.at[i]) * t, heights(i)[k], belt.out[i] + (rail.out[i] - belt.out[i]) * t + bow];
  };
  for (let i = 0; i < last; i++) for (let k = 0; k < 3; k++) {
    put(k === 1 && glazed.includes(i) ? glass : paint, [side(i, k), side(i + 1, k), side(i + 1, k + 1), side(i, k + 1)], [side(i, k)[0], .15, 0], 11);
  }
  const shares = [1, .70, .36, 0];
  // A window that bows out in the middle, from the pillar to the middle of the car.
  function window(i, ahead, lift, way) {
    // It has its corners where the pillar has its own, or a crack would open between the two.
    const levels = [0, 1, 2, 3].map(k => side(i, k)), [low, , , high] = heights(i);
    const grid = levels.map((point, row) => shares.map(share => {
      const bow = 1 - share * share, t = (heights(i)[row] - low) / (high - low);
      return [point[0] + bow * (ahead[0] + (ahead[1] - ahead[0]) * t), point[1] + bow * lift * t, point[2] * share];
    }));
    for (let row = 0; row < 3; row++) for (let k = 0; k < 3; k++) put(glass, [grid[row][k], grid[row][k + 1], grid[row + 1][k + 1], grid[row + 1][k]], [-.08, .1, 0], 12);
    return grid[3];
  }
  const start = window(0, rear.bow, crown.rear, -1), end = window(last, screen.bow, crown.front, 1);
  const roof = [start, ...Array.from({ length: last - 1 }, (_, i) => shares.map((share, k) => {
    const t = (rail.at[i + 1] - rail.at[0]) / (rail.at[last] - rail.at[0]), point = mix(start[k], end[k], t), edge = side(i + 1, 3), bow = 1 - share * share;
    const high = edge[1] + bow * (crown.front + (crown.rear - crown.front) * (1 - t)) + bow * crown.high * Math.sin(t * Math.PI) + bubble * [0, 1, .75, -.5][k] * Math.sin(t * Math.PI) ** .5;
    return k ? [point[0] + (edge[0] - mix(start[0], end[0], t)[0]) * share, high, edge[2] * share] : edge;
  })), end];
  for (let i = 1; i < roof.length; i++) for (let k = 0; k < 3; k++) {
    put(paint, [roof[i - 1][k], roof[i][k], roof[i][k + 1], roof[i - 1][k + 1]], [roof[i][k][0], .15, 0], 13);
  }

  // A round pipe with a dark mouth, lying along the car.
  function addPipe([x, up, out], thick, long, id = plate, sides = 8) {
    const at = (i, r, along) => [x + along, up + Math.cos(i * 2 * Math.PI / sides) * r, out + Math.sin(i * 2 * Math.PI / sides) * r];
    for (let i = 0; i < sides; i++) {
      face(id, [at(i, thick, 0), at(i + 1, thick, 0), at(i + 1, thick, long), at(i, thick, long)], [x + long / 2, up, out]);
      face(id, [at(i, thick, 0), at(i + 1, thick, 0), at(i + 1, thick * .8, 0), at(i, thick * .8, 0)], [x + long, up, out]);
      face(trim, [[x + .004, up, out], at(i, thick * .8, .002), at(i + 1, thick * .8, .002)], [x + long, up, out]);
    }
  }
  for (const [at, thick] of exhausts) addPipe(at, thick, .05);

  // The dark inside keeps the wheel openings from showing through.
  addBox(trim, [-.02, .080, 0], [.76, .088, .26]);
  // So do walls ahead of the front wheels and behind the rear ones, or the backs of the lamps would shine through the arches.
  for (const x of [axles.front + opening + .010, axles.rear - opening - .010]) {
    const top = Math.min(crest(x), deck(x)) - .014;
    addBox(trim, [x, (top + .036) / 2, 0], [.004, top - .036, 2 * (half(x) * .955 - .006)]);
  }
  for (const s of [-1, 1]) {
    // The mirror tapers toward its nose, and hangs on a thin arm.
    const [x, up, out] = mirror.at, shell = [[.017, .55], [.004, .95], [-.013, 1]].map(([along, size]) =>
      [[.010, -.016], [.010, .013], [.003, .019], [-.009, .015], [-.010, -.014]].map(([y, z]) => [x + along, up + y * size, s * (out + z * size)]));
    const heart = [x, up, s * out], id = mirror.dark ? trim : paint;
    for (let i = 1; i < shell.length; i++) for (let k = 0; k < 5; k++) face(id, [shell[i - 1][k], shell[i][k], shell[i][(k + 1) % 5], shell[i - 1][(k + 1) % 5]], heart);
    face(id, shell[0], heart);
    face(trim, shell.at(-1), heart);
    addBox(trim, [x + .004, up - .012, s * (out - .024)], [.010, .005, .034]);
    // Side skirts between the arches.
    const from = axles.rear + opening + .012, to = axles.front - opening - .012, wide = half((from + to) / 2);
    addBox(trim, [(from + to) / 2, .030, s * (wide - .003 + skirt)], [to - from, .010 + skirt * .6, .028]);
  }

  // A splitter that keeps to the outline of the bumper, and small wings on its corners.
  const { reach = .010, fins = 0 } = nose.lip ?? {};
  const outline = front[0].slice(0, -1).map(([x, , z], k) => [x + reach * Math.sin(nose.turns[k] * Math.PI / 2), z + reach * .4]), tip = front[0].at(-1)[0] + reach + .001;
  addSlab(trim, [...outline, [tip, 0], ...outline.map(([x, z]) => [x, -z]).reverse()], .024, .031);
  // Its ends stand up beside the bumper, higher toward the wheel.
  if (fins) for (const thick of [0, .004]) {
    const [[a, , c], [b, , d]] = [[outline[0][0] - .004, 0, outline[0][1]], [outline[1][0], 0, outline[1][1]]];
    put(trim, [[a, .024, c + thick], [b, .024, d + thick], [b, .031 + fins * .35, d + thick], [a, .031 + fins, c + thick]], [(a + b) / 2, .03, thick ? 0 : 1], 14);
  }
  for (const s of [-1, 1]) for (const up of nose.canards ?? []) {
    const [a, b] = [front[1][0], front[1][2]], at = mix(a, b, .45), turn = Math.atan2(b[2] - a[2], b[0] - a[0]), out = [-Math.sin(turn) * -1, 0, Math.cos(turn)];
    const place = (along, off, y) => [at[0] + Math.cos(turn) * along + out[0] * off, y, s * (at[2] + Math.sin(turn) * along + out[2] * off)];
    const blade = [place(.030, -.004, up - .004), place(-.034, -.004, up + .012), place(-.034, .015, up + .013), place(.012, .013, up)];
    face(trim, blade, [blade[0][0], up - 1, blade[0][2]]);
    face(trim, blade.map(([x, y, z]) => [x, y - .003, z]), [blade[0][0], up + 1, blade[0][2]]);
    face(trim, [blade[2], blade[3], [blade[3][0], blade[3][1] - .003, blade[3][2]], [blade[2][0], blade[2][1] - .003, blade[2][2]]], [blade[0][0], up, 0]);
  }
  // The diffuser under the tail.
  const base = back[0].at(-1);
  if (!plain) addBox(trim, [base[0] + .040, .046, 0], [.085, .007, .27], { pitch: -.28 });
  for (const z of plain ? [] : [-.115, -.058, 0, .058, .115]) addBox(trim, [base[0] + .036, .046, z], [.070, .028, .004]);
  if (wing) {
    const { along, up, breadth, chord = .064, plates = 1, kind = trim, post = .005 } = wing, strut = up - deck(along) + .012;
    addBox(kind, [along, up, 0], [chord, .008, breadth], { pitch: -.15, taper: .3 });
    addBox(trim, [along - chord * .5, up + .008, 0], [.012, .006, breadth], { pitch: -.6, taper: .5 });
    for (const s of [-1, 1]) {
      // Endplates cut away toward the front.
      const z = s * (breadth / 2 + .001), corners = [[-.60, -.024], [.34, -.018], [.58, .004], [.30, .014], [-.66, .022]].map(([x, y]) => [along + x * chord, up + y * (y < 0 ? plates : 1), z]);
      face(kind, corners, [along, up, z - s]);
      face(kind, corners, [along, up, z + s]);
      if (!wing.swan) {
        addBox(kind, [along + .014, up - strut / 2, s * wing.stand], [post > .005 ? .036 : .022, strut, post], { pitch: .16 });
        continue;
      }
      // The neck rises ahead of the blade, bows over its edge and holds it from above, so that the air under it is free.
      const foot = deck(along + .044) - .006, neck = [[.056, .028, foot], [.058, .034, up - .030], [.057, .036, up + .002], [.047, .030, up + .017], [.024, .018, up + .019], [-.004, .002, up + .003]];
      const outer = neck.map(([x, , y], i) => [along + x, y + (i === 2 ? .010 : i === 3 ? .006 : 0)]), inner = neck.map(([, x, y], i) => [along + x, i < 3 ? y - (i === 2 ? .010 : 0) : y - [.012, .013, .001][i - 3]]);
      for (let i = 1; i < neck.length; i++) {
        const at = ([x, y], out) => [x, y, s * (wing.stand + out)], middle = [(outer[i][0] + inner[i][0]) / 2, (outer[i][1] + inner[i][1]) / 2, s * wing.stand];
        for (const out of [-.003, .003]) face(trim, [at(outer[i - 1], out), at(outer[i], out), at(inner[i], out), at(inner[i - 1], out)], middle);
        for (const line of [outer, inner]) face(trim, [at(line[i - 1], -.003), at(line[i], -.003), at(line[i], .003), at(line[i - 1], .003)], middle);
      }
    }
  }
  // The painted skin as the page will draw it.
  let swollen = null;
  function paintedSkin() {
    if (swollen) return swollen;
    const { vertices, indices } = pack(body.map(part => ({ ...part }))), read = text => new Uint8Array(Buffer.from(text, 'base64'));
    const round = roundReplayBody(read(vertices), new Uint16Array(read(indices).buffer), true), view = new DataView(round.vertices.buffer);
    const point = i => [0, 2, 4].map(k => view.getInt16(i * 10 + k, true) / positionScale);
    swollen = [];
    for (let i = 0; i < round.order.length; i += 3) {
      if (round.vertices[round.order[i] * 10 + 9] !== paint) continue;
      const corners = [0, 1, 2].map(k => point(round.order[i + k]));
      if (corners.every(([, , z]) => z > -.001)) swollen.push(corners);
    }
    return swollen;
  }
  const minus = (a, b) => a.map((value, i) => value - b[i]), dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  // Where a point that flies along `way` meets the skin, and a little out from there.
  function lay(from, way, off) {
    let best = null;
    for (const [a, b, c] of paintedSkin()) {
      const u = minus(b, a), v = minus(c, a), p = cross(way, v), size = dot(u, p);
      if (Math.abs(size) < 1e-12) continue;
      const t = minus(from, a), q = cross(t, u), s = dot(t, p) / size, r = dot(way, q) / size, far = dot(v, q) / size;
      if (s < -1e-4 || r < -1e-4 || s + r > 1.0001 || (best && best.far <= far)) continue;
      const n = cross(u, v), long = Math.hypot(...n) * (dot(n, way) > 0 ? -1 : 1);
      best = { far, n: n.map(value => value / long) };
    }
    if (!best) throw new Error(`Nothing to lie on at ${from}`);
    return from.map((value, i) => value + way[i] * best.far + best.n[i] * off);
  }
  // Bands between an upper and a lower line, cut so finely that they follow the round of the body.
  function layBand(id, [upper, lower], rows, off, inside, start, way) {
    const grid = upper.map((point, i) => Array.from({ length: rows + 1 }, (_, k) => lay(start(mix(point, lower[i], k / rows)), way, off)));
    for (let i = 1; i < grid.length; i++) for (let k = 0; k < rows; k++) put(id, [grid[i - 1][k], grid[i][k], grid[i][k + 1], grid[i - 1][k + 1]], inside, 15 + id);
  }
  // A lamp drawn on a picture of the car from its `end` and a little above. `pitch` is how far the picture looks down,
  // `scale` the size of its points, and `at` a point of it that is known on the car.
  function addLamp({ end = 1, pitch, scale, at, bands }) {
    const [dive, level] = [Math.sin(pitch), Math.cos(pitch)], start = ([px, py]) => {
      const drop = (py - at.picture[1]) * scale;
      return [at.along + (level + dive * drop) * end, at.up + dive - level * drop, at.across - (px - at.picture[0]) * scale];
    };
    for (const [id, lines, rows, off] of bands) layBand(id, lines, rows, off, [.279 * end, .08, .05], start, [-level * end, -dive, 0]);
  }
  for (const lamp of lamps) addLamp(lamp);
  // What is drawn on the top of the car, by how far along and how far out it is.
  const addTop = (id, lines, rows, off) => layBand(id, lines, rows, off, [.3, .05, .05], ([x, z]) => [x, 1, z], [0, -1, 0]);
  // What is drawn on its tail, by how far out and how high it is.
  const addTail = (id, lines, rows, off) => layBand(id, lines, rows, off, [-.279, .08, .05], ([z, up]) => [-1, up, z], [1, 0, 0]);
  // What is drawn on the side of the car, by how far along and how high it is.
  const addMark = lines => layBand(trim, lines, 1, .0018, [0, .12, 0], ([x, up]) => [x, up, 1], [0, 0, -1]);
  // A patch on a bumper, inside one field of its grid: from where to where along it, and from where to where up it.
  function addInlay(id, grid, level, k, [from, to], [low, high], off) {
    const at = (t, up) => mix(mix(grid[level][k], grid[level][k + 1], t), mix(grid[level + 1][k], grid[level + 1][k + 1], t), up);
    const [a, b, c] = [at(0, 0), at(1, 0), at(0, 1)], n = cross(minus(b, a), minus(c, a)), long = Math.hypot(...n) * (n[0] * a[0] < 0 ? -1 : 1);
    put(id, [at(from, low), at(to, low), at(to, high), at(from, high)].map(point => point.map((value, i) => value + n[i] / long * off)), [0, .1, 0], 30 + id);
  }
  extras?.({ kit, addInlay, addBox, addPipe, addMark, addTop, addTail, put, front, back, skin, section, deck });

  // Without its kit a car is as slim as it left the works.
  for (const part of body) part.corners = part.corners.map(([x, y, z]) => [x, y, z * slim]);
  return { positionScale, wheelRadius: radius, rim: wheel.radius * wheel.rim, axles, track, beltline, camber: wheel.camber, shaped: true, ...(lensed && { lensed }), ...(bulbs && { bulbs }), ...(door !== undefined && { door }),
    body: pack(body), wheel: pack(shapeWheel(wheel)) };
}

// A wheel with its outside toward positive across: a tire with round shoulders, a deep barrel, a brake disc in the dark
// behind, and spokes that fall in toward the hub.
function shapeWheel({ radius, rim: share, breadth, spokes, hub = .30, dish }) {
  const faces = [], out = breadth / 2, lip = radius * share, sides = 24;
  const turn = (i, r, z, count = sides) => [Math.cos(i * 2 * Math.PI / count) * r, Math.sin(i * 2 * Math.PI / count) * r, z];
  const add = (id, points, away, group) => {
    for (let i = 1; i < points.length - 1; i++) {
      const [a, b, c] = [points[0], points[i], points[i + 1]], u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      faces.push({ id, group, corners: n.reduce((sum, v, k) => sum + v * (away[k] - a[k]), 0) > 0 ? [a, c, b] : [a, b, c] });
    }
  };
  const revolve = (id, profile, group, away) => {
    for (let k = 1; k < profile.length; k++) for (let i = 0; i < sides; i++) {
      const [r0, z0] = profile[k - 1], [r1, z1] = profile[k];
      add(id, [turn(i, r0, z0), turn(i + 1, r0, z0), turn(i + 1, r1, z1), turn(i, r1, z1)], away(i), group);
    }
  };
  const heart = i => turn(i + .5, (radius + lip) / 2, 0);
  revolve(tire, [[lip, out * .90], [lip + (radius - lip) * .55, out], [radius * .985, out * .84], [radius, out * .62], [radius, -out * .8]], 1, heart);
  // The lip of the rim, and the barrel behind it, whose inside is what shows.
  revolve(rim, [[lip + .0004, out * .91], [lip * .955, out * .93]], 2, heart);
  revolve(rim, [[lip * .955, out * .93], [lip * .90, out * .55], [lip * .88, -out * .2]], 3, i => turn(i + .5, radius, 0));
  const floor = -out * .2, away = [0, 0, -9];
  for (let i = 0; i < sides; i++) add(tire, [[0, 0, floor], turn(i, lip * .88, floor), turn(i + 1, lip * .88, floor)], away, 4);
  revolve(rim, [[lip * .34, out * .05], [lip * .78, out * .05]], 5, () => away);
  // Each spoke has a face and two flanks, and bends once on its way.
  const deep = out * .88 - dish, reach = [[hub * .8, deep], [.62, deep + dish * .42], [.965, out * .86]];
  for (const { at, wide, lean = 0 } of spokes) {
    const edge = (k, s, down = 0) => {
      const [r, z] = reach[k], angle = at + lean * k / 2, x = r * lip, y = s * wide[k] * lip / 2;
      return [Math.cos(angle) * x - Math.sin(angle) * y, Math.sin(angle) * x + Math.cos(angle) * y, z - down];
    };
    for (let k = 0; k < 2; k++) {
      add(rim, [edge(k, -1), edge(k, 1), edge(k + 1, 1), edge(k + 1, -1)], away, 6);
      for (const s of [-1, 1]) add(rim, [edge(k, s), edge(k + 1, s), edge(k + 1, s * 1.25, .0065), edge(k, s * 1.25, .0065)], edge(k, 0), 7 + s);
    }
  }
  const nut = 10, cap = [[hub * lip, deep - .001], [hub * lip * .86, deep + .0022]];
  for (let i = 0; i < nut; i++) {
    add(rim, [turn(i, ...cap[0], nut), turn(i + 1, ...cap[0], nut), turn(i + 1, ...cap[1], nut), turn(i, ...cap[1], nut)], [0, 0, deep - .02], 9);
    add(rim, [[0, 0, deep + .0022], turn(i, ...cap[1], nut), turn(i + 1, ...cap[1], nut)], away, 10);
  }
  return faces;
}

const every = (count, make) => Array.from({ length: count }, (_, i) => make(i * 2 * Math.PI / count + Math.PI / 2));

// The upper and the lower half of a disc, as the two lines of a band.
const disc = (x, y, r) => [1, -1].map(s => Array.from({ length: 7 }, (_, i) => [x + Math.cos(i * Math.PI / 6) * r, y + s * Math.sin(i * Math.PI / 6) * r]));

// The 180SX: 4540, 1690, 1290 and 2475 mm. A long hatch, whose glass meets that of the sides at thin pillars. The
// Sileighty is the same car with the face of the Silvia S13 on it, so what lies behind the front wheels is said once.
const hatch = {
  axles: { front: .303, rear: -.242 }, track: .184, beltline: .212, door: -.116, skirt: .010,
  arches: { front: .217, rear: .222, reach: .058, soft: true },
  top: { upper: .972, drop: .010, out: [.915, .83, .68, .50, .32, .16, 0], rise: [0, .45, .78, .92, .98, 1] },
  curves: {
    half: [[-.42, .188], [-.34, .201], [-.242, .209], [-.15, .200], [0, .193], [.12, .194], [.22, .203], [.303, .208], [.36, .201], [.40, .187]],
    crest: [[-.42, .201], [-.34, .206], [-.24, .207], [-.1, .202], [0, .199], [.12, .197], [.22, .193], [.30, .182], [.36, .165], [.40, .150]],
    deck: [[-.42, .213], [-.3, .212], [-.1, .206], [.1, .204], [.2, .201], [.28, .191], [.35, .172], [.40, .155]],
    line: [[-.42, .150], [0, .142], [.3, .141], [.40, .118]],
    sill: [[-.42, .042], [-.3, .042], [0, .034], [.3, .034], [.40, .036]],
    stations: [-.16, -.08, .02, .11, .19],
  },
  tail: { from: -.42, round: .62, turns: [0, .16, .34, .52, .68, .84, 1],
    middles: [[-.484, .050], [-.496, .078], [-.501, .120], [-.499, .136], [-.492, .186], [-.482, .208]],
    openings: [],
    cells: level => level === 0 ? trim : paint },
  cabin: {
    belt: { at: [-.392, -.362, -.128, -.112, .03, .160, .203], up: [.210, .206, .203, .203, .201, .199, .199], out: [.135, .157, .171, .172, .172, .168, .157] },
    rail: { at: [-.200, -.178, -.122, -.104, -.040, .018, .036], up: [.253, .260, .272, .273, .274, .268, .262], out: [.112, .119, .127, .128, .129, .127, .123] },
    panes: { 1: [.210, .217] },
    screen: { bow: [.040, .020] }, rear: { bow: [-.034, -.014] }, crown: { front: .010, rear: .010, high: .002 }, glazed: [1, 3, 4],
  },
  mirror: { at: [.132, .216, .203] },
  // Two round lamps in a long lens on either side, whose inner end leans.
  bulbs: [.027, .0135],
};
const hatchLamps = addTail => {
  addTail(trim, [[[.182, .176], [.172, .184], [.150, .187], [.110, .187], [.056, .186]], [[.183, .146], [.172, .139], [.150, .137], [.110, .137], [.072, .138]]], 3, .0024);
  addTail(taillight, [[[.179, .174], [.170, .181], [.150, .184], [.110, .184], [.062, .183]], [[.180, .148], [.170, .142], [.150, .140], [.110, .140], [.074, .141]]], 3, .0040);
};

export const coupes = {
  // Length, breadth, height and wheelbase of the Trueno of the AE86 are 4205, 1625, 1335 and 2400 mm. A small light
  // hatchback of straight lines in two tones: black below the waist, with its bonnet black too, square lamps that stand up
  // out of it, and a long window down to a short tail. Its name is that of the first car, by which edits remember it.
  sedan: {
    stock: { arches: { front: .1965, rear: .197, reach: .012, soft: false }, tone: level => level < 3 ? trim : paint },
    axles: { front: .298, rear: -.276 }, track: .172, beltline: .212, door: -.128, plain: true, skirt: .006,
    wheel: { radius: .0725, rim: .715, breadth: .056, camber: { front: .08, rear: .03 }, dish: .013, hub: .34,
      spokes: every(8, at => ({ at, wide: [.24, .15, .19] })) },
    arches: { front: .211, rear: .216, reach: .028, kind: trim },
    tone: (level, x) => level < 3 || (level > 5 && x > .165 && x < .462) ? trim : paint,
    curves: {
      half: [[-.44, .184], [-.34, .190], [-.2, .192], [0, .193], [.2, .192], [.34, .190], [.43, .184]],
      crest: [[-.44, .192], [-.3, .196], [0, .197], [.17, .198], [.3, .185], [.43, .168]],
      deck: [[-.44, .206], [-.3, .208], [0, .208], [.17, .208], [.3, .193], [.43, .173]],
      line: [[-.44, .134], [0, .133], [.43, .136]],
      sill: [[-.44, .044], [-.3, .036], [0, .034], [.3, .034], [.43, .032]],
      stations: [-.13, -.06, .02, .10, .166, .21],
    },
    nose: { from: .43, round: .42, lip: { reach: .012 }, turns: [0, .30, .58, .80, .92, 1],
      middles: [[.489, .030], [.500, .054], [.504, .112], [.500, .136], [.489, .143], [.480, .164]],
      openings: [
        { levels: [1, 2], columns: [2, 5], deep: .022, kind: trim },
        { levels: [4, 5], columns: [2, 5], deep: .006, kind: trim },
        { levels: [4, 5], columns: [1, 2], deep: .003, kind: plate },
      ],
      cells: level => level < 3 ? trim : paint },
    tail: { from: -.44, round: .42, turns: [0, .30, .62, .89, .95, 1],
      middles: [[-.488, .042], [-.500, .062], [-.503, .108], [-.499, .130], [-.489, .168], [-.480, .200]],
      openings: [
        { levels: [3, 4], columns: [1, 3], deep: .003, kind: taillight },
        { levels: [3, 4], columns: [3, 5], deep: .003, kind: trim },
      ],
      cells: level => level < 3 ? trim : paint },
    cabin: {
      belt: { at: [-.428, -.402, -.152, -.130, .02, .156, .182], up: [.204, .200, .199, .199, .200, .204, .205], out: [.150, .163, .170, .170, .170, .166, .158] },
      rail: { at: [-.232, -.220, -.146, -.128, -.050, .006, .022], up: [.298, .302, .307, .308, .309, .305, .299], out: [.121, .126, .129, .130, .130, .128, .124] },
      // The window behind the door is a triangle that runs out to a point.
      panes: { 1: [.203, .209] },
      screen: { bow: [.024, .012] }, rear: { bow: [-.016, -.008] }, crown: { front: .009, rear: .009, high: .001 }, glazed: [1, 3, 4],
    },
    lensed: true,
    mirror: { at: [.130, .214, .198], dark: true }, exhausts: [[[-.500, .056, -.105], .0105]],
    extras({ kit, addBox, put, front, back, skin }) {
      // White lines run round the whole car: along the doors under the waist, and over both bumpers.
      const line = (points, up) => { for (let i = 1; i < points.length; i++) put(paint, [points[i - 1][0], points[i][0], points[i][1], points[i - 1][1]], up, 31); };
      line(Array.from({ length: 6 }, (_, i) => -.176 + i * .0722).map(x => [.1125, .1205].map(up => [x, up, skin(x, up) + .0016])), [0, .11, 0]);
      for (const [grid, way] of [[front, 1], [back, -1]]) line(grid[2].map((low, k) => [.52, .90].map(t => {
        const [x, up, z] = mix(low, grid[3][k], t);
        return [x + way * .0022, up, z + (k < grid[2].length - 1 ? .0014 : 0)];
      })), [way * .3, .11, 0]);
      if (kit) for (const up of [.074, .084, .094]) addBox(plate, [.488, up, 0], [.004, .005, .17]);
      addBox(plate, [-.4985, .149, 0], [.004, .026, .068]);
      for (const s of [-1, 1]) {
        // The lamps are up: a square lens in a dark frame, under a lid that was part of the bonnet.
        addBox(trim, [.424, .186, s * .126], [.044, .040, .076], { taper: .25 });
        addBox(headlight, [.4465, .187, s * .126], [.003, .026, .060]);
        addBox(kit ? trim : paint, [.424, .2075, s * .126], [.048, .004, .079], { pitch: .04 });
      }
      // The small spoiler at the end of the hatch.
      if (kit) addBox(trim, [-.468, .216, 0], [.044, .014, .310], { pitch: -.22, taper: .5 });
    },
  },
  // Length, breadth, height and wheelbase are those of the S15: 4445, 1695, 1285 and 2525 mm, on 18 inch wheels.
  // It wears the kit of a car of the D1: a bumper in three parts, wider arches with vents behind them, and a high wing.
  silvia: {
    stock: { arches: { front: .198, rear: .200 } },
    axles: { front: .288, rear: -.280 }, track: .190, beltline: .212,
    wheel: { radius: .0726, rim: .725, breadth: .060, camber: { front: .10, rear: .035 }, dish: .014,
      spokes: every(6, at => ({ at, wide: [.36, .25, .33] })) },
    arches: { front: .223, rear: .229, reach: .040 }, skirt: .008,
    curves: {
      half: [[-.43, .186], [-.34, .192], [-.2, .191], [0, .190], [.2, .191], [.33, .189], [.41, .180]],
      crest: [[-.43, .207], [-.36, .209], [-.2, .204], [0, .196], [.15, .189], [.27, .184], [.35, .175], [.41, .163]],
      deck: [[-.43, .215], [-.34, .213], [-.2, .208], [0, .198], [.17, .194], [.28, .188], [.36, .177], [.41, .166]],
      line: [[-.43, .163], [-.2, .160], [0, .152], [.2, .142], [.33, .130], [.41, .121]],
      sill: [[-.43, .052], [-.3, .042], [0, .034], [.3, .034], [.41, .036]],
      stations: [-.13, -.06, .02, .10, .165, .235],
    },
    nose: { from: .41, round: .62, lip: { reach: .017 }, turns: [0, .16, .40, .53, .80, 1],
      middles: [[.491, .036], [.499, .050], [.501, .088], [.500, .104], [.490, .127], [.474, .138]],
      openings: [
        { levels: [1, 2], columns: [3, 5], deep: .030, kind: trim },
        { levels: [1, 2], columns: [1, 2], deep: .020, kind: trim },
        { levels: [3, 4], columns: [4, 5], deep: .010, kind: trim },
      ],
      // The mouth is a trapeze, and the ducts beside it rise toward the corners.
      lift: (level, k) => level === 2 ? [0, .006, .004, -.002, 0, 0][k] : level === 3 ? [0, 0, 0, .006, .012, .012][k] : 0,
      canards: [.066, .088] },
    tail: { from: -.43, round: .55, turns: [0, .24, .46, .66, .84, 1],
      middles: [[-.482, .062], [-.494, .084], [-.499, .128], [-.497, .150], [-.491, .188], [-.480, .211]],
      openings: [
        { levels: [1, 2], columns: [4, 5], deep: .006, kind: trim },
      ],
      cells: level => level === 0 ? trim : paint },
    cabin: {
      belt: { at: [-.345, -.235, -.138, -.122, .02, .150, .188], up: [.206, .204, .200, .199, .194, .190, .189], out: [.146, .164, .170, .170, .171, .168, .158] },
      rail: { at: [-.190, -.158, -.122, -.108, -.045, .012, .030], up: [.263, .270, .275, .276, .277, .270, .264], out: [.122, .127, .130, .131, .131, .129, .125] },
      screen: { bow: [.030, .016] }, rear: { bow: [-.022, -.012] }, crown: { front: .012, rear: .010, high: .002 }, glazed: [1, 3, 4],
    },
    mirror: { at: [.118, .206, .200] }, exhausts: [[[-.505, .066, -.100], .0125]],
    lensed: true,
    lamps: [
      // Long eyes that run down to a point beside the slit, dark inside, with two round lenses in each.
      { pitch: radians(14), scale: .001, at: { picture: [0, -140], along: .47, up: .140, across: 0 }, bands: [
        [trim, [[[-174, -151], [-158, -156], [-136, -151], [-114, -142], [-100, -135], [-90, -127]], [[-174, -136], [-156, -127], [-134, -121], [-114, -118.5], [-100, -118.5], [-90, -121.5]]], 3, .0024],
        ...[[-152, -142, 8.5], [-128, -136, 7.5]].map(([x, y, r]) => [headlight, [[[x - r, y - r * .4], [x - r * .4, y - r], [x + r * .4, y - r], [x + r, y - r * .4]], [[x - r, y + r * .4], [x - r * .4, y + r], [x + r * .4, y + r], [x + r, y + r * .4]]], 1, .0036]),
        [headlight, [[[-168, -134], [-154, -129.5], [-134, -125.5], [-114, -123.5], [-98, -124.5]], [[-168, -131], [-154, -126], [-134, -122.5], [-114, -120.5], [-98, -121.5]]], 1, .0036],
      ] },
    ],
    wing: { along: -.462, up: .312, breadth: .400, stand: .072, chord: .074, plates: 2.6 },
    extras({ kit, addBox, addMark, addTail, deck }) {
      // The cooler behind the wide mouth of the bumper, the plate, and two ducts that let the heat out of the bonnet.
      if (kit) for (const up of [.059, .069, .079]) addBox(plate, [.474, up, 0], [.004, .006, .15]);
      addBox(plate, [-.4955, .107, 0], [.004, .026, .066]);
      if (kit) for (const s of [-1, 1]) for (const x of [.250, .268, .286]) addBox(trim, [x, deck(x) - .0005, s * .062], [.011, .004, .056], { pitch: -.12 });
      // The tail lamps are drops that lie round the corners and point at the middle.
      addTail(trim, [[[.176, .174], [.166, .186], [.146, .190], [.120, .186], [.100, .177], [.082, .165]], [[.176, .149], [.165, .142], [.146, .139], [.120, .143], [.100, .151], [.083, .162]]], 3, .0026);
      addTail(taillight, [[[.173, .170], [.164, .180], [.146, .184], [.121, .180], [.102, .172]], [[.173, .154], [.163, .148], [.146, .145], [.121, .149], [.103, .156]]], 2, .0042);
      if (!kit) return;
      // The wings are cut open behind the front wheels, and the corners behind the rear ones have slats.
      addMark([[[.178, .150], [.170, .118], [.168, .084], [.172, .060]], [[.156, .150], [.146, .118], [.144, .084], [.148, .060]]]);
      for (const x of [-.392, -.408, -.424]) addMark([[[x + .005, .116], [x + .005, .092], [x + .005, .070]], [[x - .004, .116], [x - .004, .092], [x - .004, .070]]]);
    },
  },
  // Length, breadth, height and wheelbase are close to 4380, 1865, 1290 and 2470 mm, on 19 inch wheels. Hardly a line
  // of it is straight: the waist draws in at the doors, the wings swell over the wheels, and both ends are round.
  // It wears the kit of a car of the D1: still wider wings with vents behind the wheels, a lip whose ends stand up, and a
  // broad wing that hangs from two bowed necks over the edge of the lid.
  supra: {
    stock: { arches: { front: .218, rear: .226 }, slim: .985 },
    axles: { front: .279, rear: -.285 }, track: .200, beltline: .215,
    wheel: { radius: .0755, rim: .74, breadth: .064, camber: { front: .09, rear: .03 }, dish: .016, hub: .27,
      spokes: every(5, at => at).flatMap(at => [-1, 1].map(s => ({ at: at + s * .13, lean: s * .15, wide: [.17, .13, .15] }))) },
    arches: { front: .233, rear: .243, reach: .072, soft: true }, skirt: .012,
    top: { upper: .968, drop: .013, out: [.90, .80, .66, .49, .32, .16, 0], rise: [0, .42, .74, .91, .98, 1] },
    curves: {
      half: [[-.40, .192], [-.35, .211], [-.285, .219], [-.21, .211], [-.10, .194], [0, .189], [.10, .192], [.20, .205], [.28, .212], [.34, .208], [.385, .193]],
      crest: [[-.40, .203], [-.34, .213], [-.27, .217], [-.18, .210], [-.08, .203], [.04, .200], [.14, .201], [.24, .203], [.30, .198], [.35, .184], [.385, .167]],
      deck: [[-.40, .226], [-.34, .216], [-.2, .211], [0, .208], [.12, .213], [.22, .211], [.3, .205], [.35, .195], [.385, .183]],
      line: [[-.40, .170], [-.3, .166], [-.16, .150], [0, .138], [.15, .143], [.28, .148], [.35, .140], [.385, .130]],
      sill: [[-.40, .054], [-.3, .042], [0, .034], [.3, .034], [.385, .038]],
      stations: [-.16, -.09, .0, .09, .165],
    },
    // The mouth in three parts: a trapeze in the middle, and a wide opening on either side of the painted struts.
    nose: { from: .385, round: .84, lip: { reach: .012, fins: .034 }, turns: [0, .20, .40, .60, .78, .86, 1],
      middles: [[.486, .034], [.497, .046], [.503, .094], [.504, .112], [.494, .134], [.470, .153]],
      openings: [
        { levels: [1, 2], columns: [5, 6], deep: .030, kind: trim },
        { levels: [1, 2], columns: [2, 4], deep: .020, kind: trim },
      ],
      // The openings at the sides rise toward the corners, and the nose hangs down between them.
      lift: (level, k) => level === 2 ? [0, .004, .006, .004, .001, 0, -.003][k] : 0,
      canards: [.066] },
    // The lid bows up in the middle to the edge that the air leaves from.
    tail: { from: -.40, round: .80, turns: [0, .20, .40, .58, .74, .87, 1],
      middles: [[-.470, .062], [-.488, .086], [-.500, .146], [-.496, .172], [-.486, .196], [-.492, .236]],
      openings: [{ levels: [1, 2], columns: [4, 6], deep: .006, kind: trim }],
      cells: level => level === 0 ? trim : paint },
    cabin: {
      belt: { at: [-.400, -.290, -.215, -.160, -.10, .0, .092, .132], up: [.216, .216, .214, .209, .206, .204, .202, .201], out: [.098, .134, .154, .164, .169, .170, .166, .152] },
      rail: { at: [-.255, -.225, -.190, -.155, -.115, -.06, -.008, .012], up: [.259, .266, .2715, .276, .2795, .281, .276, .268], out: [.098, .108, .116, .122, .126, .129, .128, .123] },
      // The side window narrows to a point behind the door.
      panes: { 2: [.236, .240], 3: [.219, .263] },
      screen: { bow: [.042, .022] }, rear: { bow: [-.030, -.018] }, crown: { front: .013, rear: .012, high: .002 }, bubble: .004, glazed: [2, 3, 4, 5],
    },
    lensed: true,
    lamps: [
      // The lamp of the A90: blunt and tall outside, and drawn down to a point beside the nose. In its dark housing three
      // pairs of lenses step down toward the middle, and a line of light runs down its outside and along its lower edge.
      { pitch: radians(20), scale: .000158, at: { picture: [110, 122], along: .37, up: .176, across: .188 }, bands: [
        [trim, [
          [[72, 170], [110, 122], [200, 142], [310, 192], [430, 250], [520, 350], [640, 530], [760, 578], [872, 662]],
          [[66, 260], [105, 372], [200, 424], [300, 474], [410, 524], [520, 564], [640, 604], [760, 640], [874, 668]],
        ], 3, .0022],
        [headlight, [[[104, 160], [92, 260], [116, 346], [200, 394], [300, 442], [410, 492], [520, 534], [650, 574]], [[134, 160], [124, 256], [142, 322], [212, 364], [308, 412], [416, 464], [524, 510], [650, 562]]], 1, .0032],
        ...[[172, 166], [272, 216], [366, 264]].flatMap(([x, y]) => [[x, y], [x + 6, y + 64]]).map(([x, y]) => [headlight, [[[x, y], [x + 74, y + 16]], [[x, y + 52], [x + 74, y + 66]]], 1, .0032]),
      ] },
      // The tail lamp is a leaf that lies round the corner and points at the middle. Under it a dark slit runs down the bumper.
      { end: -1, pitch: radians(6), scale: .000538, at: { picture: [1435, 838], along: -.49, up: .196, across: 0 }, bands: [
        [trim, [
          [[1080, 876], [1093, 845], [1118, 832], [1170, 831], [1230, 834], [1302, 847]],
          [[1082, 902], [1106, 901], [1142, 896], [1187, 887], [1242, 873], [1302, 854]],
        ], 3, .0024],
        [taillight, [
          [[1084, 878], [1096, 850], [1118, 838], [1170, 837], [1230, 840], [1292, 848]],
          [[1086, 896], [1106, 895], [1140, 890], [1185, 881], [1240, 867], [1293, 853]],
        ], 3, .0040],
        [trim, [[[1088, 906], [1091, 940], [1098, 986]], [[1097, 903], [1102, 940], [1106, 988]]], 1, .0020],
      ] },
    ],
    mirror: { at: [.060, .214, .200], dark: true }, exhausts: [[[-.488, .068, -.122], .0135], [[-.488, .068, .122], .0135]],
    wing: { along: -.462, up: .304, breadth: .392, stand: .070, chord: .076, plates: 1.9, swan: true },
    extras({ kit, addBox, addMark, addTop }) {
      if (kit) for (const up of [.060, .071, .082]) addBox(plate, [.474, up, 0], [.004, .006, .10]);
      addBox(plate, [-.4955, .112, 0], [.004, .026, .068]);
      // The dark slit that follows the back of the door, and the short one in the wing behind the front wheel.
      addMark([[[-.136, .184], [-.140, .166], [-.147, .148], [-.158, .124], [-.172, .102]], [[-.142, .184], [-.154, .166], [-.163, .148], [-.172, .124], [-.178, .102]]]);
      if (kit) addMark([[[.184, .152], [.176, .124], [.174, .094], [.177, .062]], [[.160, .156], [.148, .124], [.146, .094], [.150, .062]]]);
      addMark([[[-.384, .164], [-.382, .140], [-.386, .114]], [[-.396, .160], [-.396, .140], [-.397, .118]]]);
      // Two dark grilles let the heat out of the bonnet.
      if (kit) addTop(trim, [[[.322, .052], [.280, .066], [.240, .078], [.200, .088]], [[.318, .078], [.280, .094], [.240, .108], [.204, .118]]], 2, .0024);
    },
  },
  // Length, breadth, height and wheelbase of the C8 are 4630, 1933, 1234 and 2723 mm. The engine is behind the seats: the
  // cabin stands far ahead, the nose is short and low, and a long window runs down to a broad flat tail.
  corvette: {
    stock: { arches: { front: .216, rear: .226 }, slim: .965 },
    axles: { front: .300, rear: -.290 }, track: .190, beltline: .205,
    wheel: { radius: .0732, rim: .765, breadth: .064, camber: { front: .08, rear: .03 }, dish: .013, hub: .25,
      spokes: every(5, at => at).flatMap(at => [-1, 1].map(s => ({ at: at + s * .20, lean: s * -.13, wide: [.19, .13, .17] }))) },
    arches: { front: .223, rear: .231, reach: .055, soft: true },
    top: { upper: .982, drop: .004, out: [.950, .86, .69, .50, .32, .16, 0], rise: [0, .45, .80, .93, .98, 1] },
    curves: {
      half: [[-.42, .206], [-.36, .217], [-.29, .221], [-.20, .213], [-.10, .200], [0, .194], [.10, .196], [.20, .205], [.30, .211], [.36, .205], [.40, .193]],
      crest: [[-.42, .203], [-.34, .210], [-.26, .209], [-.15, .198], [0, .182], [.10, .177], [.20, .183], [.28, .183], [.34, .168], [.40, .140]],
      deck: [[-.42, .206], [-.34, .206], [-.2, .200], [0, .190], [.15, .181], [.24, .172], [.30, .164], [.36, .150], [.40, .138]],
      line: [[-.42, .150], [-.3, .146], [-.1, .136], [.05, .131], [.2, .128], [.32, .120], [.40, .106]],
      sill: [[-.42, .056], [-.3, .042], [0, .034], [.3, .034], [.40, .034]],
      stations: [-.16, -.09, 0, .09, .17, .25],
    },
    // A broad trapeze in the middle, and an opening on either side of the painted struts.
    nose: { from: .40, round: .78, turns: [0, .24, .45, .62, .69, .85, 1],
      middles: [[.482, .030], [.494, .042], [.502, .084], [.503, .094], [.497, .105], [.482, .116]],
      openings: [
        { levels: [1, 2], columns: [4, 6], deep: .028, kind: trim },
        { levels: [1, 2], columns: [1, 3], deep: .018, kind: trim },
      ],
      lift: (level, k) => level === 2 ? [.004, .009, .008, .003, .002, 0, -.001][k] : level === 1 ? [0, 0, 0, .002, .004, 0, 0][k] : 0 },
    tail: { from: -.42, round: .60, turns: [0, .18, .36, .52, .68, .84, 1],
      middles: [[-.470, .050], [-.486, .092], [-.498, .138], [-.500, .160], [-.495, .190], [-.499, .209]],
      openings: [],
      cells: level => level === 0 ? trim : paint },
    cabin: {
      belt: { at: [-.385, -.275, -.165, -.120, -.06, .02, .11, .185, .232], up: [.205, .206, .204, .200, .195, .190, .186, .182, .178], out: [.108, .134, .152, .160, .166, .168, .166, .158, .144] },
      rail: { at: [-.200, -.165, -.125, -.100, -.06, -.015, .030, .062, .080], up: [.245, .2515, .2565, .2585, .2600, .2600, .2580, .2530, .2475], out: [.098, .106, .113, .116, .119, .121, .120, .117, .112] },
      panes: { 2: [.219, .223], 3: [.205, .245] },
      screen: { bow: [.052, .026] }, rear: { bow: [-.018, -.008] }, crown: { front: .0065, rear: .006, high: .001 }, glazed: [2, 3, 4, 5, 6],
    },
    lensed: true,
    mirror: { at: [.135, .200, .200], dark: true },
    exhausts: [.158, .128].flatMap(z => [-z, z]).map(z => [[-.484, .066, z], .0120]),
    wing: { along: -.448, up: .288, breadth: .362, stand: .092 },
    extras({ kit, addBox, addMark, addTop, addTail }) {
      // The lamps are long blades that point forward along the wings, with a line of light round their outside.
      addTop(trim, [[[.350, .1765], [.372, .181], [.398, .177], [.422, .164], [.445, .143], [.466, .113]], [[.347, .165], [.372, .156], [.398, .142], [.422, .129], [.445, .117], [.467, .107]]], 3, .0022);
      addTop(headlight, [[[.356, .1745], [.374, .1775], [.398, .1735], [.421, .1605], [.442, .1415], [.458, .121]], [[.357, .1685], [.374, .1715], [.396, .168], [.418, .156], [.438, .1375], [.456, .118]]], 1, .0032);
      for (const [x, z] of [[.369, .165], [.387, .1575], [.405, .147]]) addTop(headlight, [[[x, z], [x + .013, z - .004]], [[x - .001, z - .0065], [x + .012, z - .0100]]], 1, .0032);
      // The intake behind the door is an open arrow: along the top of the door, back to its point, and down to the sill.
      addMark([[[.045, .1685], [-.015, .160], [-.075, .144], [-.140, .108], [-.118, .088], [-.062, .074]], [[.040, .1625], [-.008, .150], [-.055, .134], [-.098, .107], [-.088, .099], [-.058, .085]]]);
      // Two arrowheads of red in one dark housing, and a dark grille in the corner under them.
      addTail(trim, [[[.197, .170], [.188, .179], [.150, .179], [.100, .178], [.086, .168]], [[.197, .160], [.184, .146], [.150, .146], [.106, .148], [.086, .166]]], 3, .0028);
      addTail(taillight, [[[.192, .167], [.184, .174], [.168, .174], [.152, .174]], [[.184, .152], [.176, .150], [.160, .150], [.144, .151]]], 2, .0042);
      addTail(taillight, [[[.144, .174], [.122, .174], [.102, .173]], [[.137, .151], [.122, .151], [.110, .153]]], 2, .0042);
      addTail(trim, [[[.194, .136], [.176, .137], [.150, .136]], [[.190, .106], [.176, .102], [.158, .102]]], 2, .0030);
      addBox(plate, [-.4975, .126, 0], [.004, .026, .066]);
      // The lip at the end of the lid.
      addBox(trim, [-.492, .211, 0], [.016, .005, .29], { pitch: -.15 });
    },
  },
  // Length, breadth, height and wheelbase of the GR Yaris are 3995, 1805, 1455 and 2560 mm, on 18 inch wheels. A short
  // hatchback of three doors: its narrow cabin stands between wings that swell far out, and its roof falls toward the tail.
  yaris: {
    stock: { arches: { front: .228, rear: .234 }, slim: .985 },
    axles: { front: .318, rear: -.320 }, track: .196, beltline: .240, door: -.082,
    wheel: { radius: .0797, rim: .735, breadth: .062, camber: { front: .08, rear: .03 }, dish: .012, hub: .27,
      spokes: every(10, at => ({ at, wide: [.15, .11, .15] })) },
    arches: { front: .231, rear: .238, reach: .064, soft: true },
    top: { upper: .972, drop: .010, out: [.915, .83, .68, .50, .32, .16, 0], rise: [0, .45, .78, .92, .98, 1] },
    curves: {
      half: [[-.44, .204], [-.39, .220], [-.32, .230], [-.24, .222], [-.14, .206], [0, .200], [.12, .204], [.23, .218], [.318, .224], [.37, .218], [.405, .205]],
      crest: [[-.44, .226], [-.36, .238], [-.28, .238], [-.16, .232], [0, .228], [.14, .236], [.25, .234], [.32, .2275], [.37, .216], [.405, .203]],
      deck: [[-.44, .232], [-.34, .238], [-.1, .234], [.10, .243], [.22, .245], [.28, .239], [.34, .228], [.405, .212]],
      line: [[-.44, .160], [-.3, .165], [0, .150], [.3, .150], [.405, .136]],
      sill: [[-.44, .060], [-.32, .044], [0, .036], [.318, .036], [.405, .038]],
      stations: [-.18, -.09, .02, .12, .19],
    },
    // One black mouth nearly as broad as the car, a thin slit between the lamps, and a duct in each corner.
    nose: { from: .405, round: .72, turns: [0, .12, .37, .47, .66, .84, 1],
      middles: [[.486, .034], [.498, .046], [.503, .126], [.503, .148], [.497, .162], [.480, .187]],
      openings: [
        { levels: [1, 2], columns: [3, 6], deep: .026, kind: trim },
        { levels: [1, 2], columns: [1, 2], deep: .016, kind: trim },
        { levels: [3, 4], columns: [4, 6], deep: .006, kind: trim },
      ] },
    tail: { from: -.44, round: .62, turns: [0, .18, .36, .52, .68, .84, 1],
      middles: [[-.478, .066], [-.490, .096], [-.500, .150], [-.498, .178], [-.490, .205], [-.474, .236]],
      openings: [],
      cells: level => level === 0 ? trim : paint },
    cabin: {
      belt: { at: [-.428, -.330, -.225, -.165, -.078, -.060, .04, .172, .234], up: [.236, .240, .240, .238, .238, .239, .241, .244, .244], out: [.150, .168, .176, .180, .182, .182, .181, .174, .160] },
      rail: { at: [-.372, -.300, -.210, -.150, -.085, -.068, -.012, .026, .042], up: [.314, .330, .341, .346, .3505, .3515, .352, .346, .339], out: [.124, .131, .136, .139, .141, .141, .140, .136, .131] },
      // The window of the back seat grows narrow toward its round end.
      panes: { 2: [.264, .300], 3: [.246, .331] },
      screen: { bow: [.048, .022] }, rear: { bow: [-.030, -.014] }, crown: { front: .011, rear: .010, high: .002 }, glazed: [2, 3, 5, 6, 7],
    },
    lensed: true,
    lamps: [
      // An almond that comes to its point beside the slit, with three lenses in a row and the line of light under them.
      { pitch: radians(30), scale: .00083, at: { picture: [422, 752], along: .385, up: .223, across: 0 }, bands: [
        [trim, [[[190, 753], [212, 768], [240, 798], [262, 824], [284, 848]], [[184, 786], [196, 815], [216, 836], [245, 853], [283, 856]]], 3, .0024],
        [headlight, [[[188, 781], [200, 808], [219, 827], [246, 844], [268, 848]], [[193, 777], [205, 802], [223, 820], [248, 836], [268, 842]]], 1, .0034],
        ...[[200, 771], [216, 786], [233, 803]].map(([x, y]) => [headlight, [[[x, y], [x + 11, y + 10]], [[x + 2, y + 18], [x + 14, y + 27]]], 1, .0034]),
      ] },
    ],
    mirror: { at: [.150, .265, .214], dark: true }, exhausts: [[[-.486, .064, -.125], .0145], [[-.486, .064, .125], .0145]],
    // It wears the kit of the works: a wing on two bowed arms, and ducts in the bonnet, the wings and the corners behind.
    extras({ kit, addBox, addMark, addTop, addTail, put }) {
      for (const up of [.060, .071, .082]) addBox(plate, [.480, up, 0], [.004, .006, .17]);
      if (kit) addTop(trim, [[[.284, 0], [.284, .030], [.286, .062]], [[.316, 0], [.315, .028], [.311, .050]]], 1, .0022);
      // The duct behind the front wheel is a ladder that follows the arch.
      if (kit) for (const [x, up] of [[.219, .186], [.213, .172], [.209, .158], [.207, .144]]) addMark([[[x + .010, up], [x - .012, up - .001]], [[x + .009, up - .009], [x - .012, up - .008]]]);
      for (const up of [.118, .100]) addMark([[[.436, up], [.416, up + .004]], [[.436, up - .008], [.416, up - .003]]]);
      // A black band joins the lamps across the hatch. Each lamp is a bracket that is open toward the middle, and a thin
      // line of light leads along the foot of the band from one to the other.
      addTail(trim, [[[.190, .220], [.172, .229], [.135, .229], [.100, .228], [.085, .226], [0, .224]], [[.190, .205], [.176, .186], [.135, .186], [.100, .188], [.085, .203], [0, .205]]], 3, .0026);
      addTail(taillight, [[[.186, .2185], [.172, .2255], [.136, .2255], [.104, .2245]], [[.183, .2125], [.170, .2175], [.136, .2175], [.110, .2170]]], 1, .0040);
      addTail(taillight, [[[.183, .2080], [.172, .1985], [.136, .1985], [.106, .1990], [.088, .2105], [0, .2125]], [[.182, .2030], [.171, .1895], [.136, .1895], [.104, .1910], [.086, .2050], [0, .2070]]], 1, .0040);
      addTail(taillight, [[[.186, .2185], [.176, .2185]], [[.183, .2060], [.173, .2020]]], 1, .0041);
      for (const up of [.140, .127]) addTail(trim, [[[.190, up + .004], [.177, up + .003], [.164, up + .0015], [.150, up]], [[.190, up - .005], [.176, up - .006], [.162, up - .007], [.146, up - .008]]], 1, .0026);
      addTail(taillight, [[[.186, .112], [.175, .111], [.163, .110], [.152, .109]], [[.186, .105], [.174, .104], [.162, .103], [.150, .102]]], 1, .0026);
      addBox(plate, [-.4985, .150, 0], [.004, .028, .072]);
      // The end of the roof, and over it the wing. Each arm leaves the side of the window, bows down and climbs to the blade.
      addBox(trim, [-.386, .3185, 0], [.046, .008, .240], { pitch: .15, taper: .6 });
      if (!kit) return;
      addBox(trim, [-.450, .349, 0], [.056, .007, .300], { pitch: -.12, taper: .3 });
      const under = [[-.352, .296], [-.392, .279], [-.434, .284], [-.466, .312], [-.482, .359]], over = [[-.356, .321], [-.394, .303], [-.420, .306], [-.434, .322], [-.424, .353]];
      const out = [.123, .131, .140, .147, .151];
      for (let i = 1; i < out.length; i++) for (const thick of [0, .005]) {
        const at = (line, k) => [...line[k], out[k] + thick];
        put(trim, [at(under, i - 1), at(under, i), at(over, i), at(over, i - 1)], [-.42, .31, thick ? 0 : 1]);
      }
      for (const line of [under, over]) for (let i = 1; i < out.length; i++) put(trim, [[...line[i - 1], out[i - 1]], [...line[i], out[i]], [...line[i], out[i] + .005], [...line[i - 1], out[i - 1] + .005]], line === under ? [-.41, .34, .14] : [-.41, .25, .14]);
    },
  },
  '180sx': {
    stock: { arches: { front: .211, rear: .213 }, slim: .95 },
    ...hatch,
    wheel: { radius: .0715, rim: .735, breadth: .060, camber: { front: .10, rear: .035 }, dish: .016, hub: .28,
      spokes: every(9, at => ({ at, wide: [.20, .13, .17] })) },
    // A low nose like a wedge. The mouth is in three parts, with a square lamp over each of the outer ones.
    nose: { from: .40, round: .74, lip: { reach: .015, fins: .022 }, turns: [0, .16, .38, .52, .66, .78, 1],
      middles: [[.488, .034], [.498, .047], [.503, .080], [.502, .096], [.492, .122], [.468, .137]],
      openings: [
        { levels: [1, 2], columns: [5, 6], deep: .030, kind: trim },
        { levels: [1, 2], columns: [2, 4], deep: .022, kind: trim },
      ],
      lift: (level, k) => level === 2 ? [0, 0, .004, .002, 0, 0, -.002][k] : 0,
      canards: [.070] },
    exhausts: [[[-.505, .060, -.108], .0145]],
    lensed: true,
    wing: { along: -.452, up: .294, breadth: .388, stand: .088, chord: .066, plates: 1.7 },
    extras({ kit, addInlay, addBox, addMark, addTail, addTop, front }) {
      if (kit) for (const up of [.056, .066]) addBox(plate, [.476, up, 0], [.004, .005, .10]);
      addInlay(trim, front, 3, 2, [.18, .98], [.12, .72], .0012);
      addInlay(plate, front, 3, 2, [.28, .90], [.24, .62], .0022);
      hatchLamps(addTail);
      addBox(plate, [-.4995, .104, 0], [.004, .026, .068]);
      for (const s of [-1, 1]) {
        // The lamps are up. Their lids are in the color of the bonnet, and leave a dark well in it.
        addBox(trim, [.402, .163, s * .118], [.050, .044, .076], { taper: .25 });
        addBox(headlight, [.4275, .166, s * .118], [.003, .025, .062]);
        addBox(paint, [.402, .1855, s * .118], [.056, .005, .082], { pitch: .03 });
      }
      if (!kit) return;
      addTop(trim, [[[.262, .030], [.260, .052], [.256, .074]], [[.246, .030], [.244, .052], [.240, .074]]], 1, .0022);
      addTop(trim, [[[.236, .030], [.234, .052], [.230, .074]], [[.220, .030], [.218, .052], [.214, .074]]], 1, .0022);
      addMark([[[.196, .148], [.190, .118], [.188, .086], [.190, .062]], [[.178, .148], [.170, .118], [.168, .086], [.172, .062]]]);
    },
  },
  sileighty: {
    stock: { arches: { front: .211, rear: .213 }, slim: .95 },
    ...hatch,
    wheel: { radius: .0715, rim: .735, breadth: .060, camber: { front: .10, rear: .035 }, dish: .014, hub: .30,
      spokes: every(7, at => ({ at, wide: [.30, .20, .25] })) },
    curves: { ...hatch.curves,
      crest: [...hatch.curves.crest.slice(0, 7), [.30, .184], [.36, .173], [.40, .163]],
      deck: [...hatch.curves.deck.slice(0, 5), [.28, .193], [.35, .180], [.40, .169]],
      line: [[-.42, .150], [0, .142], [.3, .141], [.40, .124]] },
    // The face of the S13: a slim band of glass from corner to corner, with the grille in the middle of it.
    nose: { from: .40, round: .66, lip: { reach: .014 }, turns: [0, .16, .42, .64, .80, .90, 1],
      middles: [[.488, .034], [.499, .048], [.503, .086], [.500, .119], [.493, .146], [.478, .157]],
      openings: [
        { levels: [1, 2], columns: [3, 6], deep: .028, kind: trim },
        { levels: [1, 2], columns: [1, 2], deep: .016, kind: trim },
        { levels: [3, 4], columns: [1, 6], deep: .005, kind: trim },
      ],
      lift: (level, k) => level === 2 ? [0, -.010, -.008, 0, 0, 0, 0][k] : 0 },
    exhausts: [[[-.505, .060, -.108], .0125]],
    lensed: true,
    extras({ kit, addInlay, addBox, addMark, addTail, front }) {
      if (kit) for (const up of [.058, .069]) addBox(plate, [.476, up, 0], [.004, .005, .15]);
      // The lamps: an indicator round the corner, and two lenses beside each other.
      addInlay(plate, front, 3, 1, [.06, .60], [.14, .86], -.003);
      addInlay(headlight, front, 3, 2, [.06, .92], [.18, .82], -.003);
      addInlay(headlight, front, 3, 3, [.08, .86], [.18, .82], -.003);
      for (const k of [4, 5]) for (const up of [.22, .56]) addInlay(plate, front, 3, k, [0, 1], [up, up + .10], -.003);
      addInlay(plate, front, 2, 2, [.10, .90], [.52, .84], .0014);
      // A dark panel joins the lamps at the back.
      addTail(trim, [[[.058, .1855], [.030, .1855], [0, .1855]], [[.074, .140], [.036, .140], [0, .140]]], 3, .0024);
      hatchLamps(addTail);
      addBox(plate, [-.4995, .104, 0], [.004, .026, .068]);
      if (!kit) return;
      // The spoiler of the last 180SX: a blade in the color of the car on two broad feet, with its ends drawn down.
      addBox(paint, [-.454, .243, 0], [.064, .008, .360], { pitch: -.08, taper: .4 });
      for (const s of [-1, 1]) {
        addBox(paint, [-.450, .226, s * .128], [.056, .032, .034], { pitch: -.06, taper: .8 });
        addBox(paint, [-.454, .239, s * .178], [.058, .018, .006], { pitch: -.08, taper: .5 });
      }
      addMark([[[.196, .070], [.080, .070], [-.040, .070], [-.144, .070]], [[.196, .066], [.080, .066], [-.040, .066], [-.144, .066]]]);
    },
  },
  // The Skyline GT-R of the R34: 4600, 1785, 1360 and 2665 mm. A square car with a high tail, four round lamps and a wing
  // on two broad feet, and the bumper and the vents of the works.
  r34: {
    stock: { arches: { front: .220, rear: .222 }, slim: .95, wing: { along: -.450, up: .272, breadth: .370, stand: .108, chord: .058, plates: .5, kind: paint, post: .018 } },
    axles: { front: .310, rear: -.269 }, track: .192, beltline: .222, door: -.140, skirt: .012,
    wheel: { radius: .0748, rim: .745, breadth: .064, camber: { front: .07, rear: .03 }, dish: .012, hub: .30,
      spokes: every(5, at => ({ at, wide: [.50, .27, .34] })) },
    arches: { front: .225, rear: .229, reach: .056, soft: true },
    top: { upper: .978, drop: .008, out: [.930, .85, .70, .52, .34, .17, 0], rise: [0, .50, .80, .93, .98, 1] },
    curves: {
      half: [[-.42, .201], [-.35, .212], [-.269, .218], [-.17, .206], [0, .199], [.14, .201], [.23, .212], [.31, .217], [.36, .212], [.405, .200]],
      crest: [[-.42, .216], [-.3, .220], [-.15, .215], [0, .210], [.14, .207], [.24, .202], [.32, .192], [.38, .180], [.405, .172]],
      deck: [[-.42, .223], [-.3, .225], [-.1, .217], [.12, .214], [.22, .213], [.32, .203], [.38, .189], [.405, .181]],
      line: [[-.42, .152], [-.2, .150], [0, .142], [.3, .146], [.405, .130]],
      sill: [[-.42, .042], [-.3, .042], [0, .034], [.3, .034], [.405, .036]],
      stations: [-.15, -.07, .02, .11, .19],
    },
    nose: { from: .405, round: .58, lip: { reach: .016, fins: .016 }, turns: [0, .16, .46, .66, .80, .88, 1],
      middles: [[.488, .034], [.499, .047], [.504, .090], [.503, .114], [.495, .147], [.480, .165]],
      openings: [
        { levels: [1, 2], columns: [4, 6], deep: .030, kind: trim },
        { levels: [1, 2], columns: [1, 3], deep: .018, kind: trim },
        { levels: [3, 4], columns: [5, 6], deep: .014, kind: trim },
        { levels: [3, 4], columns: [1, 4], deep: .004, kind: trim },
      ],
      // The lamps rise toward the corners, and the ducts under them are low.
      lift: (level, k) => level === 2 ? [0, -.010, -.014, -.010, 0, 0, 0][k] : level === 4 ? [0, .003, .002, 0, 0, 0, 0][k] : 0 },
    tail: { from: -.42, round: .50, turns: [0, .14, .30, .48, .66, .84, 1],
      middles: [[-.486, .048], [-.498, .080], [-.503, .124], [-.500, .142], [-.493, .196], [-.484, .219]],
      openings: [{ levels: [1, 2], columns: [5, 6], deep: .006, kind: trim }],
      cells: level => level === 0 ? trim : paint },
    cabin: {
      belt: { at: [-.306, -.232, -.152, -.134, .01, .142, .186], up: [.221, .218, .215, .215, .212, .210, .210], out: [.150, .167, .176, .177, .178, .174, .163] },
      rail: { at: [-.172, -.152, -.124, -.106, -.045, .010, .028], up: [.271, .278, .285, .286, .287, .281, .274], out: [.121, .127, .132, .133, .134, .132, .128] },
      panes: { 1: [.226, .250] },
      screen: { bow: [.034, .016] }, rear: { bow: [-.024, -.010] }, crown: { front: .010, rear: .010, high: .002 }, glazed: [1, 3, 4],
    },
    mirror: { at: [.116, .229, .212] }, exhausts: [[[-.508, .062, -.112], .0145]],
    lensed: true, bulbs: [.0245, .0125],
    wing: { along: -.456, up: .304, breadth: .396, stand: .088, chord: .074, plates: 2.2 },
    extras({ kit, addInlay, addBox, addMark, addTail, addTop, front }) {
      for (const up of [.054, .064, .074]) addBox(plate, [.476, up, 0], [.004, .005, .15]);
      // Each lamp has a large lens and a smaller one inside it, and an indicator round the corner.
      addInlay(plate, front, 3, 1, [.10, .72], [.16, .84], -.002);
      addInlay(headlight, front, 3, 2, [.06, .88], [.16, .86], -.002);
      addInlay(headlight, front, 3, 3, [.10, .84], [.20, .80], -.002);
      addInlay(plate, front, 2, 2, [.12, .72], [.44, .86], .0014);
      for (const [z, r] of [[.158, .0225], [.109, .0185]]) {
        addTail(trim, disc(z, .170, r + .003), 2, .0022);
        addTail(taillight, disc(z, .170, r), 2, .0038);
      }
      addBox(plate, [-.4985, .105, 0], [.004, .028, .072]);
      if (!kit) return;
      // Two slits let the air of the bumper out ahead of the wheel, and a vent behind it that of the arch.
      for (const x of [.428, .414]) addMark([[[x - .004, .116], [x, .094], [x + .002, .074]], [[x - .012, .116], [x - .008, .094], [x - .006, .074]]]);
      addMark([[[.198, .152], [.192, .120], [.190, .086], [.194, .062]], [[.180, .152], [.172, .120], [.170, .086], [.176, .062]]]);
      addTop(trim, [[[.288, .040], [.286, .062], [.280, .086]], [[.268, .040], [.266, .062], [.262, .086]]], 1, .0022);
    },
  },
  // The GR86: 4265, 1775, 1310 and 2575 mm. High hips and a roof that falls to a short tail, with the kit it drifts in: wide
  // arches that are bolted on, and a tail that turns up into a blade whose ends come down to the corners.
  gr86: {
    stock: { arches: { front: .220, rear: .222 }, slim: .96 },
    axles: { front: .312, rear: -.292 }, track: .208, beltline: .226, door: -.138, skirt: .020,
    wheel: { radius: .0765, rim: .75, breadth: .068, camber: { front: .10, rear: .035 }, dish: .018, hub: .29,
      spokes: every(5, at => ({ at, wide: [.38, .24, .31] })) },
    arches: { front: .243, rear: .250, reach: .030 },
    top: { upper: .970, drop: .012, out: [.905, .81, .67, .50, .32, .16, 0], rise: [0, .43, .76, .92, .98, 1] },
    curves: {
      half: [[-.42, .200], [-.35, .216], [-.292, .220], [-.2, .208], [-.05, .200], [.1, .203], [.2, .213], [.312, .218], [.37, .211], [.40, .198]],
      crest: [[-.42, .214], [-.34, .226], [-.27, .228], [-.16, .218], [0, .212], [.14, .212], [.24, .213], [.312, .207], [.36, .191], [.40, .172]],
      deck: [[-.42, .231], [-.32, .231], [-.1, .222], [.12, .220], [.22, .217], [.3, .208], [.36, .192], [.40, .175]],
      line: [[-.42, .164], [-.2, .156], [0, .140], [.3, .150], [.40, .132]],
      sill: [[-.42, .044], [-.3, .040], [0, .034], [.3, .034], [.40, .036]],
      stations: [-.16, -.07, .02, .11, .19],
    },
    nose: { from: .40, round: .76, lip: { reach: .022, fins: .030 }, turns: [0, .16, .38, .54, .68, .82, 1],
      middles: [[.486, .034], [.499, .050], [.505, .104], [.503, .120], [.492, .142], [.466, .158]],
      openings: [
        { levels: [1, 2], columns: [3, 6], deep: .030, kind: trim },
        { levels: [1, 2], columns: [1, 2], deep: .016, kind: trim },
      ],
      canards: [.070, .092] },
    tail: { from: -.42, round: .62, turns: [0, .16, .34, .52, .68, .84, 1],
      middles: [[-.478, .050], [-.490, .082], [-.502, .140], [-.500, .158], [-.492, .206], [-.488, .233]],
      openings: [{ levels: [1, 2], columns: [5, 6], deep: .006, kind: trim }],
      cells: level => level === 0 ? trim : paint },
    cabin: {
      belt: { at: [-.385, -.325, -.150, -.132, .01, .152, .204], up: [.228, .226, .220, .219, .216, .215, .215], out: [.138, .158, .175, .176, .178, .174, .162] },
      rail: { at: [-.212, -.188, -.128, -.110, -.045, .012, .030], up: [.274, .282, .294, .295, .296, .290, .283], out: [.114, .121, .130, .131, .132, .130, .126] },
      panes: { 1: [.236, .245] },
      screen: { bow: [.040, .020] }, rear: { bow: [-.032, -.014] }, crown: { front: .011, rear: .010, high: .002 }, bubble: .003, glazed: [1, 3, 4],
    },
    mirror: { at: [.128, .236, .218], dark: true }, exhausts: [[[-.496, .062, -.128], .0145], [[-.496, .062, .128], .0145]],
    lensed: true,
    lamps: [
      // An eye that rises toward the wing, with one round lens and a line of light that turns up at its outer end.
      { pitch: radians(14), scale: .001, at: { picture: [0, -140], along: .47, up: .140, across: 0 }, bands: [
        [trim, [[[-184, -196], [-174, -212], [-154, -204], [-130, -186], [-110, -166], [-92, -146]], [[-184, -172], [-172, -161], [-150, -152], [-130, -146], [-110, -140], [-92, -138]]], 3, .0024],
        [headlight, disc(-138, -168, 9), 2, .0038],
        [headlight, disc(-159, -181, 7), 2, .0038],
        [headlight, [[[-182, -180], [-170, -168], [-150, -158.5], [-130, -152], [-108, -146]], [[-182, -175], [-171, -163.5], [-150, -154.5], [-130, -148.5], [-108, -142.5]]], 1, .0038],
      ] },
    ],
    extras({ kit, addBox, addMark, addTail, addTop, put }) {
      if (kit) for (const up of [.060, .071, .082, .093]) addBox(plate, [.474, up, 0], [.004, .006, .17]);
      if (kit) addTop(trim, [[[.272, 0], [.271, .034], [.266, .066]], [[.250, 0], [.249, .034], [.246, .066]]], 1, .0022);
      // The tail lamps are brackets round a dark middle, and a thin dark line joins them over the lid.
      addTail(trim, [[[.192, .197], [.176, .202], [.140, .203], [.112, .201], [.092, .1995], [0, .1995]], [[.192, .164], [.176, .159], [.140, .159], [.112, .161], [.092, .1945], [0, .1945]]], 3, .0026);
      addTail(taillight, [[[.189, .176], [.175, .171], [.140, .171], [.110, .173]], [[.189, .167], [.175, .1615], [.140, .1615], [.116, .163]]], 1, .0040);
      addTail(taillight, [[[.190, .195], [.178, .199]], [[.189, .174], [.177, .169]]], 2, .0041);
      addTail(taillight, [[[.180, .199], [.150, .2005], [.114, .1985]], [[.180, .195], [.150, .1965], [.116, .195]]], 1, .0040);
      addBox(plate, [-.4945, .110, 0], [.004, .028, .076]);
      addMark([[[.168, .128], [.165, .106], [.164, .084], [.168, .060]], [[.146, .128], [.143, .106], [.142, .084], [.148, .060]]]);
      if (!kit) return;
      // The blade: level over the lid, and bent down at its ends.
      const across = [0, .120, .165, .196, .212, .218], up = [.276, .275, .271, .260, .244, .222], chord = [.074, .074, .072, .066, .056, .044];
      for (let i = 1; i < across.length; i++) {
        const row = (k, lift, share) => [-.440 - .5 * chord[k] + share * chord[k] - (k > 3 ? 0 : .004), up[k] + lift - share * .014 + .010, across[k]];
        put(paint, [row(i - 1, 0, 0), row(i, 0, 0), row(i, 0, 1), row(i - 1, 0, 1)], [-.44, 0, 0], 20);
        put(paint, [row(i - 1, -.007, 0), row(i, -.007, 0), row(i, -.003, 1), row(i - 1, -.003, 1)], [-.44, .6, .05], 21);
        put(trim, [row(i - 1, 0, 0), row(i, 0, 0), row(i, -.007, 0), row(i - 1, -.007, 0)], [0, .26, 0], 22);
        put(paint, [row(i - 1, 0, 1), row(i, 0, 1), row(i, -.003, 1), row(i - 1, -.003, 1)], [-1, .26, 0], 23);
      }
      for (const s of [-1, 1]) addBox(trim, [-.438, .252, s * .090], [.034, .040, .005], { pitch: .1 });
    },
  },
};
