import { mix, every, disc, radians } from './common.mjs';
import { curve, materials } from '../car-mesh.mjs';

const { paint, trim, dark, gear, plate, headlight, taillight, amber, bare } = materials;

const radius = .0735, axles = { front: .295, rear: -.282 };
// With the kit the body sits lower over its wheels, by this much from the doors to the nose. Its lid stays where it was, as the
// wings to choose from are made once for both.
const low = .006;
// Where the sides are cut over a wheel, as shares of its opening.
const shares = [-1, -.8, -.3, .3, .8, 1];
const sunk = (x, down) => down * Math.max(0, Math.min(1, (x + .34) / .24));

// The front of the car from above: how far along its skin lies at a place across. The corners are round, the middle is nearly flat.
const plan = [[0, .5000], [.046, .4990], [.080, .4965], [.100, .4935], [.118, .4890], [.135, .4825], [.150, .4740], [.163, .4630], [.1735, .4490], [.1810, .4320], [.1860, .4100]];
const ahead = z => { const i = Math.max(1, plan.findIndex(([at]) => at >= z)), [a, b] = [plan[i - 1], plan[i]]; return a[1] + (b[1] - a[1]) * (z - a[0]) / (b[0] - a[0]); };
// One level of it, by how high it is, how far it stands back, and its places across from the corner to the middle.
const level = (up, back, across) => [null, ...across].map(z => z === null ? null : [ahead(z) - back, up, z]);

// The body between the wheels is cut at these places.
const places = [-.120, .030, .168];
// The side there is one round from the sill to the shoulder, a little fuller along its middle.
const flank = ({ section }) => {
  const reach = radius * 1.13 + .0005, ends = [axles.rear + reach, axles.front - reach], on = (rows, up, out) => {
    const i = Math.max(1, rows.findIndex(row => row[0] >= up)), [a, b] = [rows[i - 1], rows[i]];
    return [up, mix(a, b, (up - a[0]) / (b[0] - a[0]))[1] * out];
  };
  const column = x => { const rows = section(x), lift = rows[3][0]; return [rows[0], on(rows, rows[0][0] + .018, 1), on(rows, lift - .052, 1.004), on(rows, lift, 1), on(rows, lift + .034, 1), rows[5]]; };
  return { columns: [[ends[0], section(ends[0]).slice(0, 6)], ...places.map(x => [x, column(x)]), [ends[1], section(ends[1]).slice(0, 6)]],
    parted: () => false, face: () => ({ id: paint, group: 3, soft: true }) };
};

// The tail from above, and the lines round it: a full bumper stands out under the lamps, over its rounded edge an upright panel goes
// up, and that rolls into the lid.
const stern = [[-.4200, .1860], [-.4470, .1832], [-.4655, .1735], [-.4775, .1565], [-.4850, .1250], [-.4895, .0800], [-.4922, .0400], [-.4930, 0]];
const ring = (out, up, inward, side = up) => stern.map(([x, z], k) => [x + inward * [0, .40, .72, .92, 1, 1, 1, 1][k], up + (side - up) * (z / .186) ** 2, k ? z - inward * [0, .60, .55, .38, .18, .08, .03, 0][k] : out]);
const tail = { from: -.42, round: .5, rolled: true, whole: true, turns: [0, .2, .4, .55, .7, .8, .9, 1], openings: [],
  middles: [[-.480, .058], [-.490, .078], [-.493, .108], [-.492, .1330], [-.478, .190], [-.470, .2330]],
  place: [ring(.1790, .0580, .0130), ring(.1835, .0780, .0030), ring(.1850, .1080, 0), ring(.1860, .1330, .0010), ring(.1835, .1900, .0150), ring(.1765, .2335, .0230, .2190)],
  keen: { 3: [0, 1] }, folds: { 3: [ring(.1858, .1385, .0045), ring(.1855, .1425, .0125)], 4: [ring(.1805, .2230, .0165, .2110)] } };

// What the car is made from, `down` lower than it left the works. Lengths are shares of its 4350 mm.
function body(down, wide = 0) {
  const y = (up, x) => Number((up - sunk(x, down)).toFixed(5)), lower = points => points.map(([x, up]) => [x, y(up, x)]), all = (at, ups) => ups.map((up, i) => y(up, at[i]));
  const belt = [-.336, -.272, -.062, -.046, .070, .166, .200], rail = [-.226, -.196, -.056, -.040, .010, .060, .077];
  return {
    beltline: y(.214, 0),
    curves: {
      // The wings swell over the wheels, and more with the kit.
      half: [[-.42, .1860], [-.365, .1965], [-.325, .2012], [-.282, .2024], [-.239, .2012], [-.199, .1962], [-.15, .1925], [-.05, .1912], [.08, .1912], [.16, .1925], [.212, .1962], [.252, .2010], [.295, .2022], [.338, .2008], [.378, .1950], [.41, .1860]]
        .map(([x, out]) => [x, out + wide * Math.max(0, 1 - (Math.min(Math.abs(x - axles.front), Math.abs(x - axles.rear)) / .125) ** 2)]),
      crest: lower([[-.42, .2240], [-.32, .2250], [-.15, .2200], [0, .2160], [.14, .2110], [.22, .2050], [.30, .1950], [.36, .1830], [.41, .1690]]),
      deck: lower([[-.42, .2370], [-.33, .2390], [-.15, .2260], [0, .2210], [.14, .2180], [.22, .2150], [.30, .2040], [.36, .1915], [.41, .1770]]),
      line: lower([[-.42, .1370], [-.282, .1480], [-.10, .1460], [.10, .1440], [.295, .1420], [.41, .1290]]),
      sill: lower([[-.42, .0560], [-.34, .0480], [0, .0400], [.34, .0400], [.41, .0400]]),
      stations: places,
    },
    tail,
    cabin: {
      belt: { at: belt, up: all(belt, [.2290, .2230, .2160, .2155, .2130, .2110, .2110]), out: [.1490, .1650, .1745, .1745, .1740, .1700, .1560] },
      rail: { at: rail, up: all(belt, [.2995, .3080, .3165, .3165, .3150, .3085, .3010]), out: [.1165, .1235, .1295, .1295, .1290, .1260, .1190] },
      // The glass of the rear door runs out to a point behind.
      panes: { 1: [y(.2320, belt[1]), y(.2600, belt[1])] },
      screen: { bow: [.036, .018] }, rear: { bow: [-.024, -.010] }, crown: { front: .0085, rear: .0085, high: .0015 }, glazed: [1, 3, 4],
    },
    mirror: { at: [.136, y(.2290, .136), .2010] },
    // The gaps of four doors. That of the rear one goes up over the wheel.
    seams: { creases: [], gaps: [
      [[.1700, .2090], [.1840, .1900], [.1880, .1500], [.1840, .0560], [-.0540, .0560], [-.0540, .2130]],
      [[-.0540, .0560], [-.1730, .0560], [-.1830, .0900], [-.2080, .1380], [-.2400, .1640], [-.2680, .1780], [-.2740, .2200]],
    ].map(lower) },
  };
}

// The levels of the nose: its foot, the lower and the upper edge of the mouth, the foot of the lamps and the grille, their upper
// edge, and the edge of the bonnet. Between the lamps a frame stands out around the grille.
const proud = (points, more) => points.map((point, k) => point && k > 4 ? [point[0] + more, point[1], point[2]] : point);
function nose(down, { mouth, duct, foot, head }) {
  const y = up => up - down;
  // Over the edge of the bumper the lamps stand back. That line begins on the edge of the side, `share` of its next piece up.
  const ledge = (up, back, more, share) => { const line = proud(level(y(up), back, [.1795, .1640, duct[1], duct[0], .060, .030, 0]), more); line[0] = [.41, y(.1290 + .0220 * share), (down ? .1875 : .1860) - .0028 * share]; return line; };
  return { from: .41, round: .5, soft: true, rolled: true, lip: { reach: -.014, covered: true }, turns: [0, .2, .42, .58, .70, .80, .90, 1],
    middles: [[.490, .036], [.499, foot], [.497, head], [.499, .1240], [.489, .1510], [.477, .1630]].map(([x, up]) => [x, y(up)]),
    place: [
      level(y(.036), .006, [.1810, .1655, .134, .110, mouth[0], .046, 0]),
      level(y(foot), .001, [.1810, .1660, duct[1], duct[0], mouth[0], .046, 0]),
      level(y(head), .0015, [.1810, .1660, duct[1] - .002, duct[0] - .002, mouth[1], .042, 0]),
      proud(level(y(.1240), .0020, [.1810, .1655, duct[1] - .002, duct[0] - .002, .058, .029, 0]), .001),
      proud(level(y(.1510), .0150, [.1750, .1590, .124, .088, .070, .035, 0]), .006),
      proud(level(y(.1630), .0250, [.1670, .1480, .118, .092, .074, .037, 0]), .005),
    ],
    folds: { 3: [ledge(.1262, .0050, .003, .05), ledge(.1280, .0110, .0085, .14)] },
    openings: [
      { levels: [1, 2], columns: [5, 7], deep: .030, kind: trim },
      { levels: [1, 2], columns: [3, 4], deep: .020, kind: trim },
      { levels: [3, 4], columns: [5, 7], deep: .014, kind: trim },
    ] };
}

// The headlamps by how far out and how high they are: wide and low, upright beside the grille, and round the corner.
const seen = points => points.map(([z, up]) => [-z * 1000, -up * 1000]), lampAt = { pitch: 0, scale: .001, at: { picture: [0, -130], along: .47, up: .130, across: 0 } };
const eyes = (down, side) => {
  const on = points => seen(points.map(([z, up]) => [z, up - down]));
  return { ...lampAt, bands: [
    [trim, [on([[.1732, .1482], [.1660, .1508], [.1500, .1530], [.1340, .1535], [.1085, .1535], [.0820, .1535]]), on([[.1740, .1325], [.1660, .1306], [.1500, .1296], [.1340, .1293], [.1085, .1293], [.0820, .1293]])], 2, .0024],
    [side, [on([[.1714, .1473], [.1655, .1496], [.1500, .1518], [.1365, .1522]]), on([[.1722, .1338], [.1655, .1319], [.1500, .1309], [.1340, .1306]])], 2, .0042],
    // Two lamps, each nearly square, stand side by side in it.
    ...[[.1325, .1310, .1100, .1105], [.1076, .1070, .0845, .0845]].map(([a, b, c, d]) => [headlight, [on([[a, .1500], [a - .0026, .1523], [c + .0026, .1523], [c, .1500]]), on([[b, .1330], [b - .0026, .1306], [d + .0026, .1306], [d, .1330]])], 2, .0042]),
  ] };
};
// Without the kit a round fog lamp lies deep in a pipe on either side of the mouth.
const fogs = { ...lampAt, bands: [[trim, disc(-147, -76, 16.5), 2, .0020], [headlight, disc(-147, -76, 11.5), 1, .0034]] };

// The tail lamps run round the corners. They are told by points of the tail from the side to the middle, and how high the lines through
// them are. Under a clear cell and the amber indicator all of it is red.
const corner = tail.place[4].slice(0, 6).flatMap((point, k, all) => k ? [mix(all[k - 1], point, .5), point] : []).slice(1).map(([x, , z]) => [x, z]).filter((_, i) => i < 9);
const rears = (() => {
  const along = (from, to, ...ups) => { const points = corner.slice(from, to + 1); return points.map(([x, z], i) => { const t = i / (points.length - 1); return [x, ups[0] + (ups.at(-1) - ups[0]) * t, z]; }); };
  const cell = (from, to, top, foot) => [along(from, to, ...top), along(from, to, ...foot)], inset = ([[x, up, z], ...rest], by) => [[x - by, up, z - by * .2], ...rest];
  const field = (...of) => { const [upper, lower] = cell(...of); return [inset(upper, of[0] ? 0 : .0020), inset(lower, of[0] ? 0 : .0020)]; };
  return { end: -1, from: [-.5, 0, .5], bands: [
    [trim, cell(0, 8, [.2070, .1960], [.1450, .1450]), 2, .0020],
    [taillight, field(0, 8, [.1725, .1725], [.1480, .1480]), 1, .0036],
    [amber, field(0, 5, [.2045, .1995], [.1755, .1755]), 1, .0036],
    [plate, cell(5, 6, [.1985, .1975], [.1755, .1755]), 1, .0036],
    [taillight, cell(6, 8, [.1965, .1938], [.1755, .1755]), 1, .0036],
  ] };
})();

// The skin of the side as one round that goes on over the shoulder: a place on it by how far along and how high it is, where what
// is higher than the shoulder runs on inward over the wing, and the way it looks there.
export const skinOf = ({ skin, section }) => {
  const at = (x, up) => {
    const rows = section(x), top = rows[5][0] - .004;
    if (up <= top) return [x, up, skin(x, up)];
    let left = up - top, a = [top, skin(x, top)];
    for (const b of rows.slice(5)) {
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (long >= left) return [x, ...mix(a, b, left / long)];
      left -= long;
      a = b;
    }
  };
  const way = (x, up, d = .009) => {
    const [a, b, c, e] = [at(x - d, up), at(x + d, up), at(x, up - d), at(x, up + d)], u = b.map((v, i) => v - a[i]), w = e.map((v, i) => v - c[i]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], long = Math.hypot(...n) * (n[2] < 0 ? -1 : 1);
    return n.map(v => v / long);
  };
  return { at, way };
};
// The edge of a wing round its wheel, a little proud of it, and the dark wall behind it.
function archEdge({ put, look, skin, section }, axle, { inner = radius * 1.07, reach = .022, from = -19, to = 199, count = 15 } = {}) {
  const { at, way } = skinOf({ skin, section }), group = axle > 0 ? 80 : 81;
  const rows = Array.from({ length: count + 1 }, (_, i) => {
    const angle = radians(from + (to - from) * i / count), place = (r, off) => {
      const [x, up] = [axle + Math.cos(angle) * r, radius + Math.sin(angle) * r], n = way(x, up), point = at(x, up).map((v, k) => v + n[k] * off);
      look(group, point, n);
      return point;
    };
    const edge = place(inner, .0030), foot = place(inner + reach, .0008);
    const near = [axle + Math.cos(angle) * inner * .992, radius + Math.sin(angle) * inner * .992, edge[2] - .0006];
    return [foot, edge, near, [near[0], near[1], near[2] - .050]];
  });
  for (let i = 1; i < rows.length; i++) for (const k of [1, 3]) {
    const [x, up] = rows[i][2], heart = k < 2 ? [axle, radius * .6, 0] : [axle + (x - axle) * 3, radius + (up - radius) * 3, .2];
    put(k < 2 ? paint : trim, [rows[i - 1][k - 1], rows[i][k - 1], rows[i][k], rows[i - 1][k]], heart, k < 2 ? group : 8);
  }
}
const unit = v => { const long = Math.hypot(...v); return v.map(value => value / long); };
// Rounds an edge of the car: a band over it, from as far down the one face as up the other, that turns from the light of the one to
// that of the other. Each of `points` tells the edge, the way down the first face and the way over the second, and how wide it is.
function roundEdge({ put, look }, points, group, { id = paint, heart = [-.05, .15, 0], off = .0010 } = {}) {
  const rows = points.map(([at, down, over, wide], i) => {
    const before = points[Math.max(0, i - 1)][0], next = points[Math.min(points.length - 1, i + 1)][0], along = unit(next.map((v, k) => v - before[k]));
    const side = ([x, y, z]) => { const n = unit([along[1] * z - along[2] * y, along[2] * x - along[0] * z, along[0] * y - along[1] * x]); return n.reduce((sum, v, k) => sum + v * (at[k] - heart[k]), 0) < 0 ? n.map(v => -v) : n; };
    const [a, b] = [unit(down), unit(over)], [p, q] = [side(a), side(b)], m = unit(p.map((v, k) => v + q[k]));
    const row = [[a, p, wide], [a, m, 0], [b, q, wide]].map(([way, n, far]) => [at.map((v, k) => v + way[k] * far + n[k] * off), n]);
    for (const [point, n] of row) look(group, point, n);
    return row.map(([point]) => point);
  });
  for (let i = 1; i < rows.length; i++) for (let k = 1; k < 3; k++) put(id, [rows[i - 1][k - 1], rows[i][k - 1], rows[i][k], rows[i - 1][k]], heart, group);
}

// The roof goes over into the sides, and the pillar behind into the rear window, in a round and not in an edge. The pillars beside the
// windscreen are black.
function roundCabin(tools, { belt, rail, panes, crown }) {
  const last = belt.at.length - 1, heights = i => [belt.up[i] - .016, ...(panes[i] ?? [belt.up[i] + .003, rail.up[i] - .009]), rail.up[i]];
  const side = (i, k) => { const all = heights(i), t = (all[k] - all[0]) / (all[3] - all[0]); return [belt.at[i] + (rail.at[i] - belt.at[i]) * t, all[k], belt.out[i] + (rail.out[i] - belt.out[i]) * t + .006 * Math.sin(t * Math.PI)]; };
  const minus = (a, b) => a.map((v, k) => v - b[k]), over = [0, crown.front * .5, -.036];
  const top = [0, 1, 2, 4, 5, 6].map(i => [side(i, 3), minus(side(i, 2), side(i, 3)), over, i && i < last ? .0104 : .0080]);
  const pillar = (i, next, glass) => [1, 2].map(k => [side(i, k), minus(side(next, k), side(i, k)), glass, .0060]);
  const rear = pillar(0, 1, [-.010, 0, -.045]), fore = pillar(last, last - 1, [.016, 0, -.045]);
  roundEdge(tools, [...rear, ...top], 86, { id: bare });
  roundEdge(tools, [...fore, [side(last, 3), minus(side(last - 1, 3), side(last, 3)), [.014, .003, -.036], .0055]], 87, { id: dark, off: .0014 });
}

// The Lancer Evolution VI: 4350, 1770, 1415 and 2510 mm. A square saloon with four doors, upright lamps, wings that swell over the
// wheels, holes in its bonnet and a big wing in two stories. The kit follows a 1:28 body of it: a bumper without fog lamps that
// reaches lower, side steps, a wing on stands and white dished wheels.
export default {
  ...body(low, .0095), flank,
  stock: { ...body(0), arches: { front: .2035, rear: .2035, flush: true, shaped: true, shares }, track: .1715, skirt: -.006,
    nose: nose(0, { mouth: [.090, .082], duct: [.104, .124], foot: .0540, head: .1080 }), lamps: [eyes(0, plate), fogs, rears], exhausts: [[[-.507, .0520, -.1180], .0125]],
    // The wheels of the works have eight slim spokes.
    wheel: { radius, rim: .765, breadth: .060, camber: { front: .02, rear: .015 }, dish: .008, hub: .26, spokes: every(8, at => ({ at, wide: [.20, .14, .16] })) } },
  // The gaps of the doors are told above. A `door` keeps the page from drawing its usual four.
  axles, door: -.054, track: .1820, skirt: -.006, plain: true,
  // White, with five broad spokes that lie deep in the rim around a dark hub.
  wheel: { radius, rim: .790, breadth: .064, camber: { front: .08, rear: .03 }, dish: .020, hub: .27, bolt: .17, ring: .84, color: [1.5, 1.5, 1.48],
    spokes: every(5, at => ({ at, wide: [.36, .33, .33] })) },
  arches: { front: .2130, rear: .2140, flush: true, shaped: true, shares },
  top: { upper: .985, drop: .0080, out: [.948, .888, .80, .66, .50, .33, .16, 0], rise: [0, .48, .70, .84, .93, .98, 1] },
  nose: nose(low, { mouth: [.094, .081], duct: [.109, .133], foot: .0540, head: .1120 }),
  lensed: true, bulbs: [0, -1], lamps: [eyes(low, amber), rears],
  exhausts: [[[-.511, .0480, -.1180], .0170]],
  mount: { along: -.448 },
  wing: { along: -.464, up: .2960, breadth: .372, stand: .088, chord: .064, plates: 1.5, small: .8 },
  extras(tools) {
    const { kit, lay, look, asWing, addBox, addRod, addSide, addTail, addTop, face, put, front, back, skin, deck } = tools;
    const y = (up, x = .1) => up - sunk(x, kit ? low : 0), lower = points => points.map(([x, up]) => [x, y(up, x)]);
    for (const axle of [axles.front, axles.rear]) archEdge(tools, axle);
    roundCabin(tools, body(kit ? low : 0).cabin);
    // A level bar on the side: from where to where along it, and its upper and its lower edge.
    const bar = (from, to, top, foot) => [top, foot].map(up => [[from, y(up, from)], [to, y(up, from)]]);
    // What runs round the foot of a bumper: its root on the skin, as high as `roots` tells at each column, and below it lines of
    // [how high, how far off the foot].
    const apron = (grid, way, roots, profile, group, run) => {
      const onSkin = (k, up) => { const i = Math.max(1, grid.findIndex(line => line[k][1] >= up)), [a, b] = [grid[i - 1][k], grid[i][k]]; return mix(a, b, (up - a[1]) / (b[1] - a[1])); };
      const last = grid[0].length - 1, feet = grid[0].map((_, k) => onSkin(k, .062)), ways = feet.map((_, k) => { const [a, b] = [feet[Math.max(0, k - 1)], feet[Math.min(last, k + 1)]]; return k === last ? [way, 0] : k ? unit([(a[2] - b[2]) * way, Math.abs(b[0] - a[0])]) : [0, 1]; });
      const at = (k, [up, off]) => { const [x, , z] = feet[k], [n, m] = ways[k]; return [x + Math.abs(n) * way * off, up, z && z + m * off]; };
      const rows = feet.map((_, k) => { const root = onSkin(k, roots[k]); return [[root[0] + Math.abs(ways[k][0]) * way * .0006, root[1], root[2] && root[2] + ways[k][1] * .0006], ...profile.map(point => at(k, point))]; });
      // On the side it runs out toward the wheel.
      rows.unshift(rows[0].map(([x, up, z], i) => [x - way * run, i ? up : up + .006, i ? skin(x - way * run, .062) + profile[i - 1][1] * .7 : skin(x - way * run, up) + .0008]));
      // Its slope and its ledge share their light.
      for (let k = 1; k < rows.length; k++) for (let i = 1; i < rows[0].length; i++) { const [, , part = 0] = profile[i - 1]; put(part > 1 ? gear : bare, [rows[k - 1][i - 1], rows[k][i - 1], rows[k][i], rows[k - 1][i]], [way * .3, part > 1 ? .20 : .03, 0], group + part, part < 2); }
      // Its end beside the wheel.
      put(bare, [...rows[0], [rows[0].at(-1)[0], rows[0].at(-1)[1], rows[0][0][2] - .01]], [way * .5, .04, .1], group + 3);
    };
    // The chin. With the kit it reaches far out under the bumper, and on each corner a slope comes down to it from the wing.
    if (kit) apron(front, 1, [.0980, .0880, .0620, .0490, .0470, .0470, .0470, .0470], [[.0400, .0080], [.0370, .0130], [.0225, .0125, 1], [.0205, .0020, 2]], 90, .032);
    else apron(front, 1, Array(8).fill(.0500), [[.0430, .0045], [.0300, .0045, 1], [.0290, -.004, 2]], 90, .030);
    apron(back, -1, Array(8).fill(.0740), kit ? [[.0610, .0060], [.0340, .0065], [.0330, .0010, 2]] : [[.0660, .0040], [.0430, .0045], [.0420, .0010, 2]], 94, .048);
    // The corners of the holes are round: a small piece of the bumper fills each.
    const fillet = (levels, [from, to], [tall, broad], corners) => {
      const [a, b, c, d] = [front[levels[0]][from], front[levels[0]][to], front[levels[1]][to], front[levels[1]][from]], spot = (u, v) => mix(mix(a, b, u), mix(d, c, u), v).map((value, i) => i ? value : value + .0006);
      const across = k => { const [e, f] = [front[1][k - 1], front[1][k + 1] ?? front[1][k]]; return unit([e[2] - f[2], 0, f[0] - e[0]]); }, lit = [across(from), across(to)];
      for (const [u, v] of corners) { const [p, q] = [u ? 1 - broad : broad, v ? 1 - tall : tall], bow = (one, far) => one + (far - one) * .30; const far = (w, by) => w ? 1 + by : -by; const piece = [[far(u, .02), far(v, .015)], [p, far(v, .015)], [bow(u, p), bow(v, q)], [far(u, .02), q]].map(([a, b]) => { const point = spot(a, b); look(88, point, mix(...lit, a)); return point; }); put(bare, piece, [.3, .08, .08], 88); }
    };
    fillet([1, 2], [3, 4], [.20, .42], [[0, 0], [0, 1], [1, 0], [1, 1]]);
    fillet([1, 2], [5, 6], [.20, .22], [[0, 0], [0, 1]]);

    // The cooler shows in the mouth, behind bars without the kit, and behind a black net with it. Another net lies in the grille.
    const net = (levels, k, back, across, down) => {
      const edge = i => [front[i][k], front[i].at(-1)].map(([x, up, z]) => [x - back, up, z]), [low, high] = levels.map(edge), spot = (u, v, off = 0) => mix(mix(low[0], low[1], u), mix(high[0], high[1], u), v).map((value, i) => i ? value : value + off);
      const sheet = (id, a, b, c, d, off) => put(id, [spot(a, c, off), spot(b, c, off), spot(b, d, off), spot(a, d, off)], [.3, .09, 0], 73);
      sheet(trim, 0, 1, 0, 1, 0);
      for (let i = 1; i < down; i++) sheet(gear, 0, 1, i / down - .013, i / down + .013, .0005);
      for (let i = 1; i < across; i++) sheet(gear, i / across - .005, i / across + .005, 0, 1, .0005);
    };
    if (kit) net([1, 2], 5, .010, 8, 6);
    else for (const up of [.064, .075, .086, .097]) addBox(plate, [.4780, y(up), 0], [.003, .0022, .164]);
    net([3, 4], 5, .007, 7, 3);
    // The number plate has no place in the middle, where the air goes in: it stands to the left.
    addBox(plate, [.4965, y(.0820), -.1060], [.0035, .0250, .0560]);
    addBox(trim, [.4890, y(.0820), -.1040], [.0120, .0120, .0200]);

    if (!kit) {
      // The pipe around each fog lamp, and the slots at the corners that let the air out before the wheels.
      for (const s of [-1, 1]) addRod(bare, Array.from({ length: 13 }, (_, i) => { const [z, up] = [.147 + Math.cos(i * Math.PI / 6) * .0165, .0760 + Math.sin(i * Math.PI / 6) * .0165]; const at = lay([1, up, z], [-1, 0, 0], .0022); return [at[0], at[1], at[2] * s]; }), .0019, 3);
      for (const up of [.0720, .0880, .1040]) {
        const along = [0, 2, 4].map(i => .4330 - i * .0060);
        addSide(trim, [along.map((x, i) => [x, up + .0050 - i * .0016]), along.map((x, i) => [x, up - .0010 - i * .0016])], 1, .0022);
      }
    } else {
      // A slit low in each corner of the bumper.
      const along = [0, .5, 1];
      addSide(trim, [along.map(t => [.4340 - .0280 * t, y(.0700 + .0200 * t)]), along.map(t => [.4340 - .0280 * t, y(.0655 + .0165 * t)])], 1, .0022);
    }

    // Two holes in the bonnet let the heat of the engine out, each behind a raised lip, and a small one on the left takes air in.
    addTop(trim, [[[.3480, .0200], [.3460, .0480], [.3410, .0760]], [[.3120, .0200], [.3100, .0480], [.3060, .0700]]], 2, .0020);
    addTop(bare, [[[.3560, .0170], [.3540, .0490], [.3480, .0800]], [[.3470, .0170], [.3450, .0490], [.3400, .0800]]], 1, .0042);
    for (const x of [.3350, .3240]) addTop(gear, [[[x, .0210], [x - .005, .0690]], [[x - .0030, .0210], [x - .008, .0685]]], 1, .0027);
    face(trim, [[.2860, .1120], [.2620, .1260], [.2560, .1240], [.2560, .0960], [.2620, .0960]].map(([x, z]) => { const at = lay([x, 1, z], [0, -1, 0], .0020); return [at[0], at[1], -at[2]]; }), [.27, 0, -.11]);

    // The pillar between the doors is black.
    addSide(dark, [lower([[-.0408, .3080], [-.0461, .2160]]), lower([[-.0553, .3080], [-.0603, .2160]])], 1, .0016);
    // A bar stands in the glass of the rear door.
    const { belt, rail, panes: { 1: pane } } = body(kit ? low : 0).cabin, glassAt = (u, k) => {
      const [a, b] = [1, 2].map(i => {
        const foot = belt.up[i] - .016, up = i === 1 ? pane[k] : k ? rail.up[i] - .009 : belt.up[i] + .003, t = (up - foot) / (rail.up[i] - foot);
        return [belt.at[i] + (rail.at[i] - belt.at[i]) * t, up, belt.out[i] + (rail.out[i] - belt.out[i]) * t + .006 * Math.sin(t * Math.PI) + .0012];
      });
      return mix(a, b, u);
    };
    put(gear, [glassAt(.330, 0), glassAt(.358, 0), glassAt(.398, 1), glassAt(.370, 1)], [-.2, .2, 0], 56);
    // The handles of the four doors.
    for (const x of [-.0260, -.2200]) {
      addSide(trim, bar(x + .0330, x, .1985, .1900), 1, .0014);
      addSide(bare, bar(x + .0315, x + .0015, .1975, .1925), 1, .0034);
    }
    // The repeater in the wing.
    addSide(amber, bar(.2120, .2020, .1660, .1610), 1, .0018);

    // A painted step runs along the sill between the wheels.
    const ends = [axles.rear + radius * 1.13 + .006, axles.front - radius * 1.13 - .006], out = kit ? .0130 : .0060;
    const sill = [0, .04, .96, 1].map((t, i) => {
      const x = ends[0] + (ends[1] - ends[0]) * t, top = y(.0700), z = skin(x, top), more = i % 3 ? out : out * .6, deep = kit ? .0230 : .0340;
      return [[x, top, z + .0004], [x, top - .0110, z + more * .78], [x, top - .0200, z + more], [x, deep, z + more - .0015], [x, deep - .0010, z - .020]];
    });
    for (let i = 1; i < sill.length; i++) for (let k = 1; k < 5; k++) put(k > 3 ? gear : bare, [sill[i - 1][k - 1], sill[i][k - 1], sill[i][k], sill[i - 1][k]], [0, k > 3 ? .3 : .05, .05], k > 3 ? 54 : 50, k < 4);
    for (const line of [sill[0], sill.at(-1)]) put(bare, line, [0, .05, .19], 55);

    // The gap of the lid, the number plate in its recess, and a slot in the bumper.
    addTail(trim, [[[.0840, .1395], [0, .1395]], [[.0840, .1375], [0, .1375]]], 1, .0014);
    addTail(trim, [[[.0420, .1755], [0, .1755]], [[.0420, .1425], [0, .1425]]], 2, .0012);
    addBox(plate, [-.4815, .1600, 0], [.0040, .0270, .0720]);
    addTail(trim, [[[.1080, .0820], [0, .0830]], [[.1080, .0785], [0, .0790]]], 1, .0016);

    if (kit) return;
    // The wing of the works: a broad plate stands on each side of the lid, a blade joins them at the top, and another lies under it on two feet.
    asWing(() => {
      // The corners of the plates are cut, and their rim shares its light, so that it runs round.
      const sharp = [[-.4300, .2560], [-.4580, .2930], [-.5060, .2990], [-.5050, .2640], [-.4700, .2480]], along = (a, b, by) => mix(a, b, by / Math.hypot(a[0] - b[0], a[1] - b[1]));
      const plateLine = [[-.3800, 0], ...sharp.flatMap((point, i) => [along(point, sharp[i - 1] ?? [-.3900, .2250], .0095), along(point, sharp[i + 1] ?? [-.4480, .2250], .0095)]), [-.4440, 0]];
      const at = ([x, up], z) => [x, up || lay([x, 1, z], [0, -1, 0], -.0040)[1], z], [near, far] = [.1420, .1540], middle = [-.455, .262, .148];
      for (const z of [near, far]) put(bare, plateLine.map(point => at(point, z)), [middle[0], middle[1], z === near ? 1 : 0], 60);
      plateLine.forEach((point, i) => { const next = plateLine[(i + 1) % plateLine.length]; if (i < plateLine.length - 1) put(bare, [at(point, near), at(next, near), at(next, far), at(point, far)], middle, 62); });
      const blade = (x, up, half, rise, thick, end, group) => {
        const cut = [[half, -rise], [half * .2, thick * .6], [-half, rise], [-half * .9, rise - thick * .7], [half * .3, -thick * .7]].map(([a, b]) => [x + a, up + b]);
        cut.forEach((point, i) => { const next = cut[(i + 1) % 5]; put(bare, [[...point, 0], [...next, 0], [...next, end], [...point, end]], [x, up, end / 2], group + (i < 2 ? 0 : i)); });
      };
      blade(-.4790, .2880, .0240, .0040, .0060, near, 70);
      blade(-.4560, .2540, .0250, .0030, .0070, near, 76);
      const post = [[-.4400, .2540], [-.4700, .2540]];
      for (const z of [.0420, .0500]) put(bare, [...post.map(([x, up]) => [x, up, z]), [-.4740, deck(-.42) - .012, z], [-.4340, deck(-.42) - .006, z]], [-.455, .24, z < .045 ? 1 : 0], 82);
      for (const [a, b] of [[-.4400, -.4340], [-.4700, -.4740]]) put(bare, [[a, .2540, .0420], [a, .2540, .0500], [b, deck(-.42) - .010, .0500], [b, deck(-.42) - .010, .0420]], [-.455, .24, .046], 83);
    });
  },
};
