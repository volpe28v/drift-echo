// Shapes a coupe with few faces, each where it tells: bumpers that run round the corners with real openings in them, a
// cabin with leaning pillars, wide arches bolted over the wheels, and wheels with depth of their own.
// Coordinates are [along, up, across] in car lengths, with the nose at .5 and the ground at 0.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { mix, radians } from './cars/common.mjs';
import { createCarBody, curve, joinMeshes, materials, pack, positionScale } from './car-mesh.mjs';

const { paint, trim, gear, glass, plate, headlight, taillight, tire, rim } = materials;
// The page swells the panels as it loads them. What lies on them is laid on the swollen ones, or they would cut through it.
const { roundReplayBody } = vm.runInNewContext(['replay-livery', 'replay-car-finish']
  .map(name => readFileSync(new URL(`../src/${name}.js`, import.meta.url), 'utf8')).join('\n') + ';({ roundReplayBody })', {});

const minus = (a, b) => a.map((value, i) => value - b[i]), dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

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

export function shapeCoupe({ axles, track, beltline, door, cabinRise, wheel, arches, curves, nose, tail, cabin, mirror, wing, exhausts, bulbs, skirt = 0, hood, plain = false, kit = true, slim = 1, tone = () => paint, lamps = [], lensed, smoked, top: over = flatTop, fit, flank, seams, extras, bonnet, lids, pods, lining = .955 }) {
  const { body, addBox, addSlab, face } = createCarBody();
  // The bonnet runs on past the end of the body to the edge of the nose. Told where that is, its curves arrive there with the
  // right slope, and leave no dent at the seam.
  const [ahead, foot] = nose.middles.at(-1), drop = foot - curves.deck.at(-1)[1];
  const [half, crest, deck, line, sill] = ['half', 'crest', 'deck', 'line', 'sill'].map(name => curve(...curves[name],
    ...name === 'crest' || name === 'deck' ? [[ahead, curves[name].at(-1)[1] + drop]] : []));
  const middle = shoulder + over.out.length - 1;
  const radius = wheel.radius, opening = radius * 1.13;

  // Both sides of the car at once. `group` parts the light at a crease without another face for it, and `soft` faces of one
  // group share it at every edge.
  function put(id, points, inside, group = 0, soft = false) {
    // Nothing is drawn where a car says that something else hides it.
    if (id === null) return;
    let bends = points.map(point => bent.get(group + ':' + point));
    // Of the two ways to split a field, the one along which the light changes less leaves no ridge.
    if (points.length === 4 && bends.every(Boolean) && dot(bends[0], bends[2]) < dot(bends[1], bends[3])) [points, bends] = [points, bends].map(([a, ...rest]) => [...rest, a]);
    for (const s of [1, -1]) {
      const from = body.length, corners = points.map(([x, y, z]) => [x, y, z * s]);
      face(id, corners, [inside[0], inside[1], inside[2] * s]);
      for (let i = from; i < body.length; i++) {
        Object.assign(body[i], { group, soft });
        if (bends.some(Boolean)) body[i].normals = body[i].corners.map(corner => { const n = bends[corners.indexOf(corner)]; return n && [n[0], n[1], n[2] * s]; });
      }
    }
  }
  // How a round is bent at its points, by the group of the faces there. Found from the lines through a point, and not from
  // the faces about it, whose sizes would pull at it.
  const bent = new Map();
  // The way of a line at its middle one of three points, or at an end of it. The shorter side counts for more, as on a curve
  // through the three. With a `pull` over nothing the longer one does.
  function wayAt(a, b, c, pull = -1) {
    const sides = [a && minus(b, a), c && minus(c, b)].filter(way => way && way.some(Boolean));
    if (!sides.length) return null;
    return [0, 1, 2].map(i => sides.reduce((sum, way) => { const long = Math.hypot(...way); return sum + way[i] / long * long ** pull; }, 0));
  }
  function bend(group, point, along, up) {
    const n = along && up && cross(along, up), size = n && Math.hypot(...n);
    if (!size) return;
    // It looks away from the heart of the car.
    const out = dot(n, [point[0], point[1] - .11, point[2]]) < 0 ? -1 : 1;
    bent.set(group + ':' + point, n.map(value => value / size * out));
  }

  // What is drawn in here is the wing of the car, which can be taken off it.
  function asWing(draw) {
    const from = body.length;
    draw();
    for (let i = from; i < body.length; i++) body[i].wing = true;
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

  // The side of a car with a `flank` of its own is drawn between the wheels from columns of points, each a place along and what
  // stands there from the sill to the shoulder, and `face` tells the stuff and the light of what lies between them. The first and the last lie on the plain side, where the wings go on.
  const { columns, face: flankFace, parted: flankParted } = flank?.({ section, kit }) ?? {}, sideAt = x => {
    const i = columns?.findIndex(([at]) => at >= x);
    if (!(i > 0)) return null;
    const [[a, from], [b, to]] = [columns[i - 1], columns[i]];
    return from.map((point, k) => mix(point, to[k], (x - a) / (b - a)));
  };
  const stations = new Set([tail.from, nose.from, ...curves.stations]);
  for (const axle of [axles.front, axles.rear]) for (const share of arches.shares ?? [-1, -.72, 0, .72, 1]) stations.add(axle + share * (opening + .0005));
  const rows = [...stations].filter(x => x >= tail.from && x <= nose.from).sort((a, b) => a - b).map(station);
  // The bonnet is creased along its edge, unless the nose is a `soft` one that flows into the wings.
  // Behind the wheel a `rolled` tail is round over the line along the side, a `whole` one from its foot up, and so is a `rolled` nose.
  const groupOf = (level, x) => level < 1 ? 1 : level < (tail.rolled && x < axles.rear - opening ? tail.whole ? 1 : 2 : nose.rolled && x > axles.front + opening ? 1 : 3) ? 2 : level < 7 || x < 0 || nose.soft ? 3 : 4;
  if (tail.rolled) {
    // The body ends where the lines round the tail begin.
    tail.place.forEach((line, level) => { rows[0][level] = line[0]; });
    bendTail();
  }
  // The bends of a `rolled` tail, as one round from the last piece of the side to the middle, and from the foot to the lid.
  function bendTail() {
    const { grid, folds, top } = layout(tail, rows[0], -1), lines = [];
    grid.forEach((line, level) => [line, ...folds[level] ?? []].forEach((points, i) => {
      const keen = tail.keen?.[level]?.includes(i);
      lines.push(points.map(point => ({ point, level: level + (i ? .5 : 0), keen })));
    }));
    // On over the edge, the lid runs ahead to the body. At its side it has no length, for it starts from one point.
    const over = [...top.slice(1, -1).reverse(), rows[0].slice(shoulder), rows[1].slice(shoulder)], size = lines.length;
    const at = (line, k) => line < size ? lines[line]?.[k].point : k && over[line - size]?.[k];
    // Its groups part under the lowest levels, where it has a crease.
    const groupsAt = line => line >= size ? [3] : [...new Set([lines[line][0].level - .1, lines[line][0].level].map(level => groupOf(level, tail.from)))];
    const inGroup = (line, group) => line >= 0 && line < size + over.length && groupsAt(line).includes(group);
    const ahead = line => { const { point, level } = lines[line][0], low = Math.floor(level), [a, b] = [rows[0][low], rows[0][low + 1]]; return low === level ? rows[1][low] : mix(rows[1][low], rows[1][low + 1], (point[1] - a[1]) / (b[1] - a[1])); };
    for (let line = 0; line < size + over.length - 1; line++) for (let k = 0; k <= middle - shoulder; k++) {
      const point = at(line, k);
      if (!point) continue;
      const next = k === middle - shoulder ? (([x, y, z]) => [x, y, -z])(at(line, k - 1)) : at(line, k + 1), before = k ? at(line, k - 1) || rows[0][shoulder] : ahead(line);
      for (const group of groupsAt(line)) {
        const up = wayAt(inGroup(line - 1, group) && at(line - 1, k), point, inGroup(line + 1, group) && (k ? at(line + 1, k) : line + 1 < size ? at(line + 1, 0) : rows[0][shoulder + 1]), lines[line]?.[0].keen ? 4 : line === size + over.length - 2 || (!k && line === size - 1) ? 1 : -1);
        bend(group, point, wayAt(before, point, next), up);
      }
    }
    // So do the shoulder and the lid, as far ahead as the body is round.
    for (let i = 1; rows[i + 1][0][0] < cabin.belt.at[2]; i++) for (let level = shoulder - 1; level <= middle; level++) {
      const row = rows[i], [x, y, z] = row[level - 1];
      bend(3, row[level], wayAt(rows[i - 1][level], row[level], rows[i + 1][level], 1), wayAt(row[level - 1], row[level], row[level + 1] ?? [x, y, -z]));
    }
  }
  const cabinOut = curve(...cabin.belt.at.map((x, i) => [x, cabin.belt.out[i]]));
  for (let i = 1; i < rows.length; i++) for (let level = 0; level < middle; level++) {
    const x = (rows[i - 1][0][0] + rows[i][0][0]) / 2;
    if (level < shoulder && sideAt(x)) continue;
    // What the cabin stands on is never seen.
    // The windows lean in over it, so its ends stay, and so does what reaches out beside it.
    if (level >= 7 && [rows[i - 1], rows[i]].every(row => row[level][2] < cabinOut(row[0][0]) - .004) && rows[i - 1][0][0] > cabin.belt.at[0] + .06 && rows[i][0][0] < cabin.belt.at.at(-1) - .05) continue;
    if (level < shoulder && archAt(x) && rows[i][level + 1][1] - rows[i][level][1] < .0035 && rows[i - 1][level + 1][1] - rows[i - 1][level][1] < .0035) continue;
    const soft = Boolean(tail.rolled) && x < cabin.belt.at[2], inside = [x, deck(x) * .5, 0], [low, high] = [rows[i][level], rows[i][level + 1]];
    const lines = i === 1 && tail.folds?.[level];
    if (!lines) {
      put(tone(level, x), [rows[i - 1][level], low, high, rows[i - 1][level + 1]], inside, groupOf(level, x), soft);
      continue;
    }
    // The lines over a tail begin on the last piece of the side, and are gone where it ends.
    const last = [rows[0][level], ...lines.map(line => line[0]), rows[0][level + 1]], half = last.length >> 1;
    put(tone(level, x), [last[half], low, high], inside, groupOf(level, x), soft);
    for (let k = 1; k < last.length; k++) put(tone(level, x), [last[k - 1], last[k], k > half ? high : low], inside, groupOf(level, x), soft);
  }

  // Which way the flank looks at a point of its grid: across the lines through the points beside it. The size of the faces around
  // it has no say in that, or the light would run in a zigzag where the columns stand unevenly. At an edge that is `parted`
  // it looks as the side it belongs to does.
  const slope = (a, b, c, axis) => {
    const [p, q] = [minus(b, a), minus(c, b)], [m, n] = [p[axis] || 1e-6, q[axis] || 1e-6];
    return p.map((value, i) => (value / m * n + q[i] / n * m) / (m + n));
  };
  const looks = (i, k, upper) => {
    const [x, column] = columns[i], here = [x, ...column[k]], parted = flankParted(k, x);
    // Beyond its ends the plain side goes on.
    const beside = way => columns[i + way] ? [columns[i + way][0], ...columns[i + way][1][k]] : [x + way * .02, here[1], across(section(x + way * .02), here[1])];
    const next = way => {
      let j = k + way;
      while (column[j] && Math.hypot(column[j][0] - here[1], column[j][1] - here[2]) < 1e-4) j += way;
      return column[j] ? [x, ...column[j]] : way > 0 ? [x, ...section(x)[shoulder + 1]] : null;
    };
    const below = parted && upper ? null : next(-1), above = parted && !upper ? null : next(1);
    const along = slope(beside(-1), here, beside(1), 0), up = below && above ? slope(below, here, above, 1) : below ? minus(here, below) : minus(above, here);
    const n = cross(along, up), long = Math.hypot(...n) * Math.sign(n[2]);
    return n.map(value => value / long);
  };
  // The faces from `first` on look that way at the points of these, on both sides of the car.
  const turn = (first, points, ways) => {
    for (const face of body.slice(first)) face.corners.forEach(([x, up, z], corner) => {
      const at = points.findIndex(point => Math.hypot(point[0] - x, point[1] - up, point[2] - Math.abs(z)) < 1e-6);
      if (at >= 0) (face.normals ??= [])[corner] = [ways[at][0], ways[at][1], ways[at][2] * Math.sign(z)];
    });
  };
  // What lies around the flank shares the light at its rim.
  if (columns) {
    const last = columns.length - 1, rim = columns.flatMap(([, column], i) => column.map((_, k) => [i, k])).filter(([i, k]) => i === 0 || i === last || k === columns[i][1].length - 1);
    turn(0, rim.map(([i, k]) => [columns[i][0], ...columns[i][1][k]]), rim.map(([i, k]) => looks(i, k, false)));
  }
  for (let i = 1; i < (columns?.length ?? 0); i++) for (let k = 1; k < columns[i][1].length; k++) {
    const [[a, from], [b, to]] = [columns[i - 1], columns[i]], x = (a + b) / 2, { id, group, soft } = flankFace(k, x), first = body.length;
    const points = [[a, ...from[k - 1]], [b, ...to[k - 1]], [b, ...to[k]], [a, ...from[k]]];
    put(id, points, [x, .10, 0], group, soft);
    if (soft) turn(first, points, [looks(i - 1, k - 1, true), looks(i, k - 1, true), looks(i, k, false), looks(i - 1, k, false)]);
  }

  // A bumper: every level of the side goes on round the corner to the middle of the car. `place` holds the points of it that
  // are known by themselves, by level and column. The faces over the level of a `shelf` are rounded into those about them, and
  // all of a `rolled` bumper are. `folds` are more lines across it, by the level that they lie over, and `keen`
  // tells by level which of its lines, itself being the first, are edges between a broad face and a narrow one.
  // First where its points are: the `grid` by level and column, the `folds` over each level, and the `top`, which is the
  // bonnet or the lid of the boot out to the edge of the bumper.
  function layout({ middles, round, turns, lift, place, folds, rolled }, edge, way) {
    const columns = middle - shoulder, grid = middles.map(([x, up], level) => Array.from({ length: columns + 1 }, (_, k) => {
      if (k === 0) return edge[level];
      if (place?.[level]?.[k]) return place[level][k];
      const angle = turns[k] * Math.PI / 2, [x0, y0, z0] = edge[level], share = Math.sin(angle) ** round;
      return [x0 + (x - x0) * share, y0 + (up - y0) * share + (lift?.(level, k) ?? 0), k === columns ? 0 : z0 * Math.cos(angle) ** round];
    }));
    const lean = (deck(edge[0][0]) - deck(edge[0][0] - .004)) / .004, steps = 3, top = Array.from({ length: steps + 1 }, (_, step) => Array.from({ length: columns + 1 }, (_, k) => {
      const t = step / steps, a = edge[shoulder + k], b = grid[shoulder][k], point = mix(a, b, t);
      // The lid leaves the body level and bends down toward the edge. The bonnet goes on as steeply as it came, and so does the
      // lid of a `rolled` tail.
      if (step && step < steps && way < 0 && !rolled) point[1] = a[1] + (b[1] - a[1]) * t ** 1.8;
      if (step && step < steps && (way > 0 || rolled)) {
        const fall = b[1] - a[1], next = rows[1][shoulder + k], start = rolled ? Math.min(0, Math.max(1.2 * Math.min(0, fall), (next[1] - a[1]) / (next[0] - a[0]) * (b[0] - a[0]))) : Math.min(0, Math.max(1.5 * Math.min(0, fall), lean * (b[0] - a[0])));
        point[1] = a[1] + start * t + (fall - start) * t * t;
      }
      return point;
    }));
    return { grid, folds: folds ?? {}, top };
  }
  function bumper(spec, edge, way) {
    const { openings, cells = () => paint, shelf, rolled } = spec, { grid, folds: more, top } = layout(spec, edge, way), columns = middle - shoulder;
    const inside = [edge[0][0] - way * .1, .11, 0], holes = new Set();
    // An opening under some of the `folds` of its level, `over` the first of them, is as high as what is left of that level. Its
    // ground lies as `deep` under each of those lines as is told, and runs out without a wall where that is nothing.
    for (const { levels: [low], columns: [from, to], deep, kind, over } of openings.filter(({ over }) => over)) {
      const lines = [...more[low], grid[low + 1]].slice(over - 1), ground = lines.map((line, i) => line.map(([x, up, z]) => [x - way * deep[i], up, z])), last = lines.length - 1;
      const wall = (a, b, c, d, look) => put(kind, [a, b, c, d].filter((point, i, all) => String(point) !== String(all[(i + 1) % 4])), [(a[0] + b[0]) / 2 + look[0], (a[1] + b[1]) / 2 + look[1], (a[2] + b[2]) / 2 + look[2]], 7);
      for (let k = from; k < to; k++) {
        for (let i = 1; i <= last; i++) {
          holes.add(low + ':' + k + ':' + (over + i - 1));
          put(kind, [ground[i - 1][k], ground[i - 1][k + 1], ground[i][k + 1], ground[i][k]], inside, 6, true);
        }
        for (const i of [0, last]) if (deep[i]) wall(lines[i][k], lines[i][k + 1], ground[i][k + 1], ground[i][k], [0, i ? .1 : -.1, 0]);
      }
      for (let i = 1; i <= last; i++) wall(lines[i - 1][from], lines[i][from], ground[i][from], ground[i - 1][from], [0, 0, .1]);
    }
    for (const { levels: [low, high], columns: [from, to], deep, kind, back = 0 } of openings.filter(({ over }) => !over)) {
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
      const lines = [grid[level], ...more[level] ?? [], grid[level + 1]];
      for (let i = 1; i < lines.length; i++) if (!holes.has(level + ':' + k + ':' + (i - 1))) put(cells(level, k), [lines[i - 1][k], lines[i - 1][k + 1], lines[i][k + 1], lines[i][k]], inside, groupOf(level, rolled ? edge[0][0] : 0), rolled || shelf === level);
    }
    for (let step = 1; step < top.length; step++) for (let k = 0; k < columns; k++) {
      put(tone(shoulder + k, (top[step - 1][k][0] + top[step][k][0]) / 2), [top[step - 1][k], top[step][k], top[step][k + 1], top[step - 1][k + 1]], [edge[0][0], .05, 0], groupOf(shoulder + k, way), rolled);
    }
    return grid;
  }
  const front = bumper(nose, rows.at(-1), 1), back = bumper(tail, rows[0], -1);

  // How far out the skin of the side is, also where the bumpers have begun to turn in.
  function skin(x, up) {
    const grid = x > nose.from ? front : x < tail.from ? back : null;
    const own = !grid && sideAt(x);
    if (own) {
      const i = own.findIndex(row => row[0] >= up), k = i < 0 ? own.length - 1 : Math.max(1, i), [a, b] = [own[k - 1], own[k]];
      return a[1] + (b[1] - a[1]) * Math.max(0, Math.min(1, (up - a[0]) / (b[0] - a[0] || 1)));
    }
    if (!grid) return across(section(x), up);
    const level = Math.max(1, Math.min(shoulder, grid.findIndex(row => row[0][1] >= up)));
    const row = grid[level < 0 ? shoulder : level], k = Math.max(1, row.findIndex(point => Math.abs(point[0]) >= Math.abs(x)));
    const [a, b] = [row[k - 1], row[k]];
    return a[2] + (b[2] - a[2]) * Math.max(0, Math.min(1, (x - a[0]) / (b[0] - a[0] || 1)));
  }

  const rims = {};
  // Wide arches: a flat rim around the wheel, and a slope from it down to the body. A car with shells of its `own` over them
  // needs no slope, and one whose fenders are `shaped` with its extras has no use for the rim either.
  for (const [axle, wide] of arches.shaped ? [] : [[axles.front, arches.front], [axles.rear, arches.rear]]) {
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
    rims[axle === axles.front ? 'front' : 'rear'] = ring;
    for (let i = 1; i <= count; i++) for (let k = 0; k < (arches.own ? 2 : ring[0].length - 1); k++) {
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
  // A window that bows out in the middle, from the pillar to the middle of the car. Half way up it stands out by its `puff` more.
  function window(i, { bow: ahead, puff = 0 }, lift) {
    // It has its corners where the pillar has its own, or a crack would open between the two.
    const levels = [0, 1, 2, 3].map(k => side(i, k)), [low, , , high] = heights(i);
    const grid = levels.map((point, row) => shares.map(share => {
      const bow = 1 - share * share, t = (heights(i)[row] - low) / (high - low);
      return [point[0] + bow * (ahead[0] + (ahead[1] - ahead[0]) * t), point[1] + bow * (lift * t + puff * Math.sin(t * Math.PI)), point[2] * share];
    }));
    for (let row = 0; row < 3; row++) for (let k = 0; k < 3; k++) put(glass, [grid[row][k], grid[row][k + 1], grid[row + 1][k + 1], grid[row + 1][k]], [-.08, .1, 0], 12);
    panes.push(grid);
    return grid[3];
  }
  const panes = [], start = window(0, rear, crown.rear), end = window(last, screen, crown.front);
  // A place on the windscreen: from its foot (0) to its top (1), and from its middle (0) to a pillar (1 or -1), a little off it.
  function onScreen(up, out, off = .003) {
    const [low, high] = [panes[1][1], panes[1][2]], share = Math.abs(out), k = Math.max(1, shares.findIndex(value => value <= share)), t = (shares[k - 1] - share) / (shares[k - 1] - shares[k]);
    const [x, y, z] = mix(mix(low[k - 1], low[k], t), mix(high[k - 1], high[k], t), up);
    return [x + off, y + off * .6, z * Math.sign(out || 1)];
  }
  const roof = [start, ...Array.from({ length: last - 1 }, (_, i) => shares.map((share, k) => {
    const t = (rail.at[i + 1] - rail.at[0]) / (rail.at[last] - rail.at[0]), point = mix(start[k], end[k], t), edge = side(i + 1, 3), bow = 1 - share * share;
    const high = edge[1] + bow * (crown.front + (crown.rear - crown.front) * (1 - t)) + bow * crown.high * Math.sin(t * Math.PI) + bubble * [0, 1, .75, -.5][k] * Math.sin(t * Math.PI) ** .5;
    return k ? [point[0] + (edge[0] - mix(start[0], end[0], t)[0]) * share, high, edge[2] * share] : edge;
  })), end];
  for (let i = 1; i < roof.length; i++) for (let k = 0; k < 3; k++) {
    put(paint, [roof[i - 1][k], roof[i][k], roof[i][k + 1], roof[i - 1][k + 1]], [roof[i][k][0], .15, 0], 13);
  }

  // A thin rod through some points: an arm, a stay, an aerial or the loop of a tow strap. Four sides are enough for most.
  function addRod(id, points, thick, sides = 4) {
    const rings = points.map((point, i) => {
      const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)], way = b.map((value, k) => value - a[k]), long = Math.hypot(...way);
      const side = Math.abs(way[1]) > long * .8 ? [1, 0, 0] : [0, 1, 0], unit = v => { const size = Math.hypot(...v); return v.map(value => value / size); };
      const u = unit(cross(way, side)), v = unit(cross(way, u));
      return Array.from({ length: sides }, (_, k) => point.map((value, axis) => value + (Math.cos((k + .5) * 2 * Math.PI / sides) * u[axis] + Math.sin((k + .5) * 2 * Math.PI / sides) * v[axis]) * thick));
    });
    for (let i = 1; i < rings.length; i++) for (let k = 0; k < sides; k++) {
      face(id, [rings[i - 1][k], rings[i][k], rings[i][(k + 1) % sides], rings[i - 1][(k + 1) % sides]], mix(points[i - 1], points[i], .5));
    }
  }
  // Two wipers lie at the foot of the windscreen.
  for (const [foot, tip] of [[-.62, .02], [.08, .70]]) addRod(trim, [onScreen(-.04, foot), onScreen(.10, foot + (tip - foot) * .45, .005), onScreen(.09, tip, .0035)], .0013);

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
    // They end above the foot of the bumper, which rises toward the tail.
    const foot = x < 0 ? .062 : .036;
    addBox(trim, [x, (top + foot) / 2, 0], [.004, top - foot, 2 * (half(x) * lining - .006)]);
  }
  for (const s of [-1, 1]) {
    // The mirror tapers toward its nose, and hangs on a thin arm.
    const [x, up, out] = mirror.at, shell = [[.017, .55], [.004, .95], [-.013, 1]].map(([along, size]) =>
      [[.010, -.016], [.010, .013], [.003, .019], [-.009, .015], [-.010, -.014]].map(([y, z]) => [x + along, up + y * size, s * (out + z * size)]));
    const heart = [x, up, s * out], id = mirror.dark ? gear : paint;
    for (let i = 1; i < shell.length; i++) for (let k = 0; k < 5; k++) face(id, [shell[i - 1][k], shell[i][k], shell[i][(k + 1) % 5], shell[i - 1][(k + 1) % 5]], heart);
    face(id, shell[0], heart);
    face(trim, shell.at(-1), heart);
    addBox(trim, [x + .004, up - .012, s * (out - .024)], [.010, .005, .034]);
    // Side skirts between the arches.
    const from = axles.rear + opening + .012, to = axles.front - opening - .012, wide = half((from + to) / 2);
    addBox(gear, [(from + to) / 2, .030, s * (wide - .003 + skirt)], [to - from, .010 + skirt * .6, .028]);
  }

  // A splitter that keeps to the outline of the bumper, and small wings on its corners. Where a car has a lip of its own under it,
  // it is `covered`, and nobody sees its underside.
  const { reach = .010, fins = 0, covered = false } = nose.lip ?? {};
  const outline = front[0].slice(0, -1).map(([x, , z], k) => [x + reach * Math.sin(nose.turns[k] * Math.PI / 2), z + reach * .4]), tip = front[0].at(-1)[0] + reach + .001;
  addSlab(gear, [...outline, [tip, 0], ...outline.map(([x, z]) => [x, -z]).reverse()], .024, .031, { open: covered });
  // Its ends stand up beside the bumper, higher toward the wheel.
  if (fins) for (const thick of [0, .004]) {
    const [[a, , c], [b, , d]] = [[outline[0][0] - .004, 0, outline[0][1]], [outline[1][0], 0, outline[1][1]]];
    put(gear, [[a, .024, c + thick], [b, .024, d + thick], [b, .031 + fins * .35, d + thick], [a, .031 + fins, c + thick]], [(a + b) / 2, .03, thick ? 0 : 1], 14);
  }
  for (const s of [-1, 1]) for (const up of nose.canards ?? []) {
    const [a, b] = [front[1][0], front[1][2]], at = mix(a, b, .45), turn = Math.atan2(b[2] - a[2], b[0] - a[0]), out = [-Math.sin(turn) * -1, 0, Math.cos(turn)];
    const place = (along, off, y) => [at[0] + Math.cos(turn) * along + out[0] * off, y, s * (at[2] + Math.sin(turn) * along + out[2] * off)];
    const blade = [place(.030, -.004, up - .004), place(-.034, -.004, up + .012), place(-.034, .015, up + .013), place(.012, .013, up)];
    face(gear, blade, [blade[0][0], up - 1, blade[0][2]]);
    face(gear, blade.map(([x, y, z]) => [x, y - .003, z]), [blade[0][0], up + 1, blade[0][2]]);
    face(gear, [blade[2], blade[3], [blade[3][0], blade[3][1] - .003, blade[3][2]], [blade[2][0], blade[2][1] - .003, blade[2][2]]], [blade[0][0], up, 0]);
  }
  // The diffuser under the tail.
  const base = back[0].at(-1);
  if (!plain) addBox(trim, [base[0] + .040, .046, 0], [.085, .007, .27], { pitch: -.28 });
  for (const z of plain ? [] : [-.115, -.058, 0, .058, .115]) addBox(trim, [base[0] + .036, .046, z], [.070, .028, .004]);
  // `plates` tells how deep the plates at its ends hang, and `small` what is left of their height on a wing that stands low.
  if (wing) asWing(() => {
    const { along, up, breadth, chord = .064, plates = 1, small = 1, kind = gear, post = .005 } = wing, strut = up - deck(along) + .007;
    addBox(kind, [along, up, 0], [chord, .008, breadth], { pitch: -.15, taper: .3 });
    addBox(gear, [along - chord * .5, up + .008, 0], [.012, .006, breadth], { pitch: -.6, taper: .5 });
    for (const s of [-1, 1]) {
      // Endplates cut away toward the front.
      const z = s * (breadth / 2 + .001), corners = [[-.60, -.024], [.34, -.018], [.58, .004], [.30, .014], [-.66, .022]].map(([x, y]) => [along + x * chord, up + y * (y < 0 ? plates : 1) * small, z]);
      face(kind, corners, [along, up, z - s]);
      face(kind, corners, [along, up, z + s]);
      if (!wing.swan) {
        // It ends inside the blade, and does not show above it.
        addBox(kind, [along + .014, up - .005 - strut / 2, s * wing.stand], [post > .005 ? .036 : .022, strut, post], { pitch: .16 });
        continue;
      }
      // The neck rises ahead of the blade, bows over its edge and holds it from above, so that the air under it is free.
      const foot = deck(along + .044) - .006, neck = [[.056, .028, foot], [.058, .034, up - .030], [.057, .036, up + .002], [.047, .030, up + .017], [.024, .018, up + .019], [-.004, .002, up + .003]];
      const outer = neck.map(([x, , y], i) => [along + x, y + (i === 2 ? .010 : i === 3 ? .006 : 0)]), inner = neck.map(([, x, y], i) => [along + x, i < 3 ? y - (i === 2 ? .010 : 0) : y - [.012, .013, .001][i - 3]]);
      for (let i = 1; i < neck.length; i++) {
        const at = ([x, y], out) => [x, y, s * (wing.stand + out)], middle = [(outer[i][0] + inner[i][0]) / 2, (outer[i][1] + inner[i][1]) / 2, s * wing.stand];
        for (const out of [-.003, .003]) face(gear, [at(outer[i - 1], out), at(outer[i], out), at(inner[i], out), at(inner[i - 1], out)], middle);
        for (const line of [outer, inner]) face(gear, [at(line[i - 1], -.003), at(line[i], -.003), at(line[i], .003), at(line[i - 1], .003)], middle);
      }
    }
  });
  // The skin of one material as the page will draw it.
  const swollen = new Map();
  function skinOf(stuff) {
    if (swollen.has(stuff)) return swollen.get(stuff);
    const skin = [];
    swollen.set(stuff, skin);
    const { vertices, indices } = pack(body.map(part => ({ ...part }))), read = text => new Uint8Array(Buffer.from(text, 'base64'));
    const round = roundReplayBody(read(vertices), new Uint16Array(read(indices).buffer), true), view = new DataView(round.vertices.buffer);
    const point = i => [0, 2, 4].map(k => view.getInt16(i * 10 + k, true) / positionScale);
    for (let i = 0; i < round.order.length; i += 3) {
      if (round.vertices[round.order[i] * 10 + 9] !== stuff) continue;
      const corners = [0, 1, 2].map(k => point(round.order[i + k]));
      if (corners.every(([, , z]) => z > -.001)) skin.push(corners);
    }
    return skin;
  }
  // Where a point that flies along `way` meets the painted skin, and a little out from there. It may be a skin of other `stuff`, or
  // of several.
  function lay(from, way, off, stuff = paint) {
    let best = null;
    for (const [a, b, c] of Array.isArray(stuff) ? stuff.flatMap(each => skinOf(each)) : skinOf(stuff)) {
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
    const grid = upper.map((point, i) => Array.from({ length: rows + 1 }, (_, k) => {
      const from = start(mix(point, lower[i], k / rows)), at = lay(from, way, off);
      // The two halves meet in the middle.
      return Math.abs(from[2]) < 1e-6 ? [at[0], at[1], 0] : at;
    }));
    for (let i = 1; i < grid.length; i++) for (let k = 0; k < rows; k++) put(id, [grid[i - 1][k], grid[i][k], grid[i][k + 1], grid[i - 1][k + 1]], inside, 15 + id);
  }
  // A lamp drawn on a picture of the car from its `end` and a little above. `pitch` is how far the picture looks down,
  // `scale` the size of its points, and `at` a point of it that is known on the car. A lamp that runs far round the corner is
  // given by points of the car itself instead, laid on it `from` where it is seen best.
  function addLamp({ end = 1, pitch, scale, at, from, bands }) {
    if (from) {
      for (const [id, lines, rows, off] of bands) layBand(id, lines, rows, off, [.279 * end, .08, .05], point => point.map((value, i) => value + from[i]), from.map(value => -value));
      return;
    }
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
  // Bolts that hold the wide arches of one end, on the slope beside the body: every `step`th place along the arch.
  function addBolts(end, { step = 2, size = .0026, at = .72, id = plate } = {}) {
    const ring = rims[end];
    for (let i = 2; i < ring.length - 1; i += step) {
      const [a, b] = ring[i].slice(-2), next = ring[i + 1].at(-1), heart = mix(a, b, at);
      const u = minus(b, a), w = minus(next, b), n = cross(u, w), long = Math.hypot(...n) * (n[2] < 0 ? -1 : 1), up = n.map(value => value / long);
      const e = u.map(value => value / Math.hypot(...u)), f = cross(up, e), middle = heart.map((value, k) => value + up[k] * .0016);
      put(id, Array.from({ length: 6 }, (_, k) => middle.map((value, axis) => value + (Math.cos(k * Math.PI / 3) * e[axis] + Math.sin(k * Math.PI / 3) * f[axis]) * size)), heart.map((value, k) => value - up[k]), 40 + i);
    }
  }
  // What is drawn on the side of the car, by how far along and how high it is, in any material and as many rows as it takes to follow the round of the side.
  const addSide = (id, lines, rows = 1, off = .0018) => layBand(id, lines, rows, off, [0, .12, 0], ([x, up]) => [x, up, 1], [0, 0, -1]);
  const addMark = lines => layBand(trim, lines, 1, .0018, [0, .12, 0], ([x, up]) => [x, up, 1], [0, 0, -1]);
  // A patch on a bumper, inside one field of its grid: from where to where along it, and from where to where up it.
  function addInlay(id, grid, level, k, [from, to], [low, high], off) {
    const at = (t, up) => mix(mix(grid[level][k], grid[level][k + 1], t), mix(grid[level + 1][k], grid[level + 1][k + 1], t), up);
    const [a, b, c] = [at(0, 0), at(1, 0), at(0, 1)], n = cross(minus(b, a), minus(c, a)), long = Math.hypot(...n) * (n[0] * a[0] < 0 ? -1 : 1);
    put(id, [at(from, low), at(to, low), at(to, high), at(from, high)].map(point => point.map((value, i) => value + n[i] / long * off)), [0, .1, 0], 30 + id);
  }
  // A point of the faces of one group looks the way it is told, on what goes over into the body without an edge.
  const look = (group, point, way) => { const long = Math.hypot(...way); bent.set(group + ':' + point, way.map(value => value / long)); };
  extras?.({ kit, look, lay, asWing, addBolts, addRod, addSide, addSlab, face, onScreen, addInlay, addBox, addPipe, addMark, addTop, addTail, put, front, back, skin, section, deck });

  // Headlamps that come up out of the bonnet are a mesh of their own, of the right one alone: the car is drawn without it while
  // they are folded away. They are told where they lie then, and turn about `hinge`, up to the angle `up`. `lid` is what
  // their lids are of: the same as the bonnet they lie in. `by` names their switch in
  // the cabin, and no logo of a racing livery stands behind one that `hides` it.
  const closed = body.length;
  pods?.shape({ put, lay, lid: tone(shoulder + 1, .43) === paint ? materials.bare : tone(shoulder + 1, .43) });
  for (const part of body.slice(closed)) part.pod = part.corners[0][2] > 0 ? 1 : -1;

  // Without its kit a car is as slim as it left the works.
  for (const part of body) part.corners = part.corners.map(([x, y, z]) => [x, y, z * slim]);
  // Brings the finished car to other overhangs: what lies behind the first number of `tail` is drawn in to that share of its
  // length, and everything moves `back` so that the car stays in the middle. The wing of the kit moves as a whole.
  if (fit) {
    const [from, share] = fit.tail, place = x => Math.max(x, from) + Math.min(0, x - from) * share + fit.back;
    for (const part of body) part.corners = part.corners.map(([x, y, z]) => [part.wing && kit ? x + fit.wing : place(x), y, z]);
    axles = { front: place(axles.front), rear: place(axles.rear) };
  }
  // The wing comes after everything else, and `from` tells the first of its faces.
  const [rest, own] = [false, true].map(wanted => pack(body.filter(part => !part.pod && Boolean(part.wing) === wanted)));
  const from = Buffer.from(rest.indices, 'base64').length / 6;
  return { positionScale, wheelRadius: radius, rim: wheel.radius * wheel.rim, axles, track, beltline, camber: wheel.camber, shaped: true, ...(cabinRise && { cabinRise }), ...(lensed && { lensed }), ...(smoked && { smoked }), ...(bulbs && { bulbs }), ...(door !== undefined && { door }), ...(seams && { seams }), ...(arches.shaped && !arches.flush && { bolted: true }), ...(wheel.color && { rimColor: wheel.color }), ...(hood && { hood }), ...(bonnet && { bonnet }), ...(lids && { lids }),
    ...(pods && { pods: { hinge: pods.hinge, up: pods.up, ...(pods.by && { by: pods.by }), ...(pods.hides && { hides: true }), ...pack(body.filter(part => part.pod > 0)) } }),
    ...(own.indices && { wing: { from } }), body: joinMeshes(rest, own), wheel: pack(shapeWheel(wheel)) };
}

// A wheel with its outside toward positive across: a tire with round shoulders, a deep barrel, a brake disc in the dark
// behind, and spokes that fall in toward the hub.
// A spoke has its bend `bend` of the way out, and a `ridge` down its middle where that is told.
// `ring` is how far in a flat ring reaches that the spokes run out into, and `bolt` the size of a nut of the stuff `nut` that stands on the hub.
function shapeWheel({ radius, rim: share, breadth, spokes, hub = .30, dish, ring, bolt, nut: nutKind = rim, bend = .62, ridge = 0 }) {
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
  if (ring) revolve(rim, [[lip * .955, out * .93], [lip * .94, out * .85], [lip * ring, out * .84]], 11, () => [0, 0, -9]);
  revolve(rim, ring ? [[lip * ring, out * .84], [lip * .80, -out * .2]] : [[lip * .955, out * .93], [lip * .90, out * .55], [lip * .88, -out * .2]], 3, i => turn(i + .5, radius, 0));
  const floor = -out * .2, away = [0, 0, -9];
  for (let i = 0; i < sides; i++) add(tire, [[0, 0, floor], turn(i, lip * .88, floor), turn(i + 1, lip * .88, floor)], away, 4);
  // Between thick spokes it is dark, and the disc is not seen.
  if (!ring) revolve(rim, [[lip * .34, out * .05], [lip * .78, out * .05]], 5, () => away);
  // Each spoke has a face and two flanks, and bends once on its way.
  const deep = out * .88 - dish, reach = [[hub * .8, deep], [bend, deep + dish * .42], [.965, out * .86]];
  for (const { at, wide, lean = 0 } of spokes) {
    const edge = (k, s, down = 0) => {
      const [r, z] = reach[k], angle = at + lean * k / 2, x = r * lip, y = s * wide[k] * lip / 2;
      return [Math.cos(angle) * x - Math.sin(angle) * y, Math.sin(angle) * x + Math.cos(angle) * y, z - down];
    };
    for (let k = 0; k < 2; k++) {
      if (ridge) for (const s of [-1, 1]) add(rim, [edge(k, s), edge(k, 0, -ridge), edge(k + 1, 0, -ridge), edge(k + 1, s)], away, 20 + s);
      else add(rim, [edge(k, -1), edge(k, 1), edge(k + 1, 1), edge(k + 1, -1)], away, 6);
      for (const s of [-1, 1]) add(rim, [edge(k, s), edge(k + 1, s), edge(k + 1, s * 1.25, .0065), edge(k, s * 1.25, .0065)], edge(k, 0), 7 + s);
    }
  }
  if (bolt) {
    const at = (i, z) => turn(i, bolt * lip, z, 6), top = deep + .0072;
    for (let i = 0; i < 6; i++) add(nutKind, [at(i, deep), at(i + 1, deep), at(i + 1, top), at(i, top)], [0, 0, (deep + top) / 2], 12 + i);
    add(nutKind, [0, 1, 2, 3, 4, 5].map(i => at(i, top)), away, 18);
    add(nutKind === rim ? tire : rim, [0, 1, 2, 3].map(i => turn(i, bolt * lip * .42, top + .0003, 4)), away, 19);
  }
  const nut = 10, cap = [[hub * lip, deep - .001], [hub * lip * .86, deep + .0022]];
  for (let i = 0; i < nut; i++) {
    add(rim, [turn(i, ...cap[0], nut), turn(i + 1, ...cap[0], nut), turn(i + 1, ...cap[1], nut), turn(i, ...cap[1], nut)], [0, 0, deep - .02], 9);
    add(rim, [[0, 0, deep + .0022], turn(i, ...cap[1], nut), turn(i + 1, ...cap[1], nut)], away, 10);
  }
  return faces;
}
