import { mix, radians, every, disc } from './common.mjs';
import { curve, materials } from '../car-mesh.mjs';
const minus = (a, b) => a.map((value, i) => value - b[i]);
const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

const { paint, trim, gear, plate, headlight, taillight, amber, reflector, bare } = materials;

const axles = { front: .302, rear: -.264 }, radius = .0735;
const curves = {
  half: [[-.41, .196], [-.35, .2085], [-.264, .2125], [-.19, .2045], [-.10, .1925], [0, .1885], [.10, .1900], [.19, .1980], [.25, .2065], [.302, .2090], [.36, .2030], [.41, .186]],
  crest: [[-.41, .183], [-.36, .191], [-.30, .195], [-.22, .193], [-.12, .187], [0, .182], [.12, .179], [.20, .1795], [.27, .1790], [.32, .1735], [.36, .1620], [.41, .1410]],
  deck: [[-.41, .2010], [-.36, .2030], [-.26, .2010], [-.1, .1920], [0, .1870], [.12, .1830], [.20, .1785], [.27, .1720], [.32, .1650], [.36, .1570], [.41, .1435]],
  line: [[-.41, .130], [-.264, .145], [-.12, .138], [0, .130], [.2, .132], [.302, .140], [.41, .104]],
  sill: [[-.41, .056], [-.3, .042], [0, .036], [.3, .036], [.41, .038]],
  stations: [-.150, -.105, -.045, .025, .095, .150, .190],
};
// The side between the wheels. The waist is drawn in, a soft round runs under the window, and the door sinks in below it,
// deepest behind the front wheel where the air comes out, before the sill stands out again.
const flank = places => ({ section }) => {
  const reach = radius * 1.13 + .0005, ends = [axles.rear + reach, axles.front - reach], stations = [ends[0], ...places, ends[1]], half = curve(...curves.half);
  // The shoulder runs straight from station to station, as what lies over it does.
  const top = x => { const i = stations.findIndex(at => at >= x), [a, b] = [stations[i - 1], stations[i]]; return mix(section(a)[5], section(b)[5], (x - a) / (b - a)); };
  const lines = [
    [[-.15, .0580, .983], [0, .0540, 1.004], [.15, .0540, 1.004], [.19, .0560, .990]],
    [[-.15, .0900, .980], [0, .0860, .985], [.12, .0850, .975], [.19, .0880, .955]],
    [[-.15, .1420, 1.004], [0, .1330, 1.002], [.12, .1300, .996], [.19, .1320, .990]],
    [[-.15, .1680, .985], [0, .1600, .984], [.12, .1570, .982], [.19, .1590, .978]],
  ].map(points => [1, 2].map(k => curve(...points.map(point => [point[0], point[k]]))));
  return { columns: [[ends[0], section(ends[0]).slice(0, 6)], ...places.map(x => [x, [section(x)[0], ...lines.map(([up, out]) => [up(x), out(x) * half(x)]), top(x)]]), [ends[1], section(ends[1]).slice(0, 6)]],
    parted: () => false, face: () => ({ id: paint, group: 3, soft: true }) };
};

// The tail, all of it round: seen from above its corners are wide. A full bumper stands out under the lamps, and over them
// the panel leans forward and rolls into the lid.
const plan = [[-.4100, .1960], [-.4370, .1860], [-.4600, .1660], [-.4755, .1380], [-.4870, .1000], [-.4950, .0530], [-.4985, 0]];
const ring = (out, up, ahead, side = up) => plan.map(([x, z], k) => [x + ahead * [0, .45, .75, .95, 1, 1, 1][k], up + (side - up) * (z / .186) ** 2, k ? z - ahead * [0, .60, .55, .35, .15, .05, 0][k] : out]);
const lid = [[-.4100, .1710, .1764], [-.4260, .1770, .1690], [-.4410, .1845, .1500], [-.4505, .1895, .1230], [-.4560, .1925, .0890], [-.4595, .1945, .0460], [-.4605, .1950, 0]];
const tail = { from: -.41, round: .7, rolled: true, whole: true, turns: [0, .16, .34, .52, .70, .86, 1], openings: [],
  middles: [[-.476, .052], [-.490, .080], [-.4985, .110], [-.491, .131], [-.473, .144], [-.4605, .195]],
  place: [ring(.1870, .050, .024), ring(.1935, .078, .008), ring(.1960, .110, 0), ring(.1950, .131, .0075), ring(.1915, .1440, .0255), lid],
  keen: {}, folds: { 4: [ring(.1885, .168, .0310, .160)] } };

// Under the bumper of the wide body there is more room in the middle, for the diffuser.
const wideTail = { ...tail, middles: [[-.478, .064], [-.490, .083], ...tail.middles.slice(2)], place: [ring(.1870, .064, .021, .046), ring(.1935, .083, .008, .076), ...tail.place.slice(2)] };

// The nose is one round piece, with a wide mouth low in the middle.
const nose = { from: .41, round: .80, soft: true, rolled: true, lip: { reach: .004 }, turns: [0, .17, .36, .55, .72, .87, 1],
  middles: [[.486, .034], [.4965, .049], [.5015, .078], [.5000, .094], [.4890, .112], [.4640, .1275]],
  openings: [{ levels: [1, 2], columns: [4, 6], deep: .026, kind: trim }],
  lift: (level, k) => level === 1 ? [0, 0, -.002, 0, .006, .001, 0][k] : level === 2 ? [0, 0, -.001, -.001, -.004, 0, 0][k] : 0 };

// The bumper of the wide body: the mouth goes down to the lip and has a deep duct on either side.
const wideNose = { ...nose, lip: { reach: -.012, covered: true },
  middles: [[.484, .034], [.4930, .0415], [.5015, .0790], [.5000, .0940], ...nose.middles.slice(4)],
  openings: [{ levels: [1, 2], columns: [4, 6], deep: .046, kind: trim }, { levels: [1, 2], columns: [2, 3], deep: .034, kind: trim }],
  lift: (level, k) => level === 1 ? [0, 0, .003, .002, .002, 0, 0][k] : level === 2 ? [0, 0, .001, .003, .003, .001, 0][k] : 0 };

// The lamps of the nose, by how far out and how high they are: a white one and the amber indicator in one dark almond.
const seen = points => points.map(([z, up]) => [-z * 1000, -up * 1000]), round = (z, up, r) => disc(-z * 1000, -up * 1000, r * 1000);
const eyes = [{ pitch: 0, scale: .001, at: { picture: [0, -130], along: .47, up: .130, across: 0 }, bands: [
  [trim, [seen([[.172, .1090], [.160, .1140], [.144, .1140], [.126, .1085], [.108, .1000]]), seen([[.174, .1000], [.160, .0955], [.144, .0930], [.126, .0920], [.108, .0940]])], 2, .0020],
  [headlight, round(.1295, .1015, .0072), 1, .0036],
  [amber, round(.1530, .1045, .0080), 1, .0036],
] }];
// Without the kit a round lamp lies low on either side of the mouth, in a dark ring.
const fogs = [{ ...eyes[0], at: { picture: [0, -65], along: .47, up: .065, across: 0 }, bands: [[trim, round(.1400, .0640, .0138), 2, .0016], [headlight, round(.1400, .0640, .0106), 1, .0030]] }];

// The skin of the side as one round that goes on over the shoulder: a place on it by how far along and how high it is, where what
// is higher than the shoulder runs on inward over the wing, and the way it looks there.
const skinOf = ({ skin, section }) => {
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
// The edge of a wing round its wheel, and the dark wall behind it.
function archEdge({ put, look, skin, section }, axle, { inner = radius * 1.07, reach = .024, from = -19, to = 199, count = 20 } = {}) {
  const { at, way } = skinOf({ skin, section }), group = axle > 0 ? 80 : 81;
  const rows = Array.from({ length: count + 1 }, (_, i) => {
    const angle = radians(from + (to - from) * i / count), place = (r, off) => {
      const [x, up] = [axle + Math.cos(angle) * r, radius + Math.sin(angle) * r], n = way(x, up), point = at(x, up).map((v, k) => v + n[k] * off);
      look(group, point, n);
      return point;
    };
    const edge = place(inner, .0030), foot = place(inner + reach, .0024);
    const near = [axle + Math.cos(angle) * inner * .992, radius + Math.sin(angle) * inner * .992, edge[2] - .0006];
    return [foot, edge, near, [near[0], near[1], near[2] - .050]];
  });
  for (let i = 1; i < rows.length; i++) for (const k of [1, 3]) {
    const [x, up] = rows[i][2], heart = k < 2 ? [axle, radius * .6, 0] : [axle + (x - axle) * 3, radius + (up - radius) * 3, .2];
    put(k < 2 ? paint : trim, [rows[i - 1][k - 1], rows[i][k - 1], rows[i][k], rows[i - 1][k]], heart, k < 2 ? group : 8);
  }
}

// The faces between two lines, each of them in the light of its group.
const between = (put, upper, lower, group, { id = bare, soft = false, heart = [0, .05, .10] } = {}) => {
  for (let i = 1; i < upper.length; i++) put(id, [upper[i - 1], upper[i], lower[i], lower[i - 1]], heart.map((v, k) => v ?? (upper[i][k] + lower[i][k]) / 2), group, soft);
};
// A small dark head at a place, on what looks `way`.
const rivet = (put, [x, up, z], way) => {
  const u = [way[1], -way[0], 0], long = Math.hypot(...u) || 1, a = u.map(v => v / long), b = [way[1] * a[2] - way[2] * a[1], way[2] * a[0] - way[0] * a[2], way[0] * a[1] - way[1] * a[0]];
  put(gear, [0, 1, 2, 3, 4].map(k => [x, up, z].map((v, i) => v + way[i] * .0010 + (Math.cos(k * .4 * Math.PI) * a[i] + Math.sin(k * .4 * Math.PI) * b[i]) * .0021)), [x, up, z].map((v, i) => v - way[i]), 45);
};
// A fender of the wide body: a shell riveted to the car all round the wheel. It lies flat along its edge, rises from there in one
// even bow, and ends round the wheel in an edge that shows how thick it is, with a narrow rim set back behind that. `out` is how
// far out it is there, and `reach` how far it goes on over the car.
function wideFender({ put, look, lay, skin, section }, axle, { out, reach, turns, thick = .0050, close = [0, 0] }) {
  const { at, way } = skinOf({ skin, section }), group = axle > 0 ? 82 : 83, inner = radius * 1.095, steps = [1, .64, .28, 0];
  const spot = (angle, r) => [axle + Math.cos(angle) * r, radius + Math.sin(angle) * r];
  // Where the body falls away in the round, as beside the lids of the lamps, the edge goes down to the skin as it is drawn: between
  // the turns that `close` tells.
  const isClose = angle => angle > radians(close[0]) && angle < radians(close[1]);
  const drops = {}, drop = angle => drops[angle] ??= (() => {
    const [x, up] = spot(angle, inner + reach(angle)), foot = at(x, up), n = way(Math.min(.395, x), Math.max(.078, up));
    return minus(lay(foot.map((v, k) => v + n[k] * .03), n.map(v => -v), .0024), foot.map((v, k) => v + n[k] * thick));
  })();
  const place = (angle, t, more = 0) => {
    const point = raised(angle, t, more), down = isClose(angle) ? Math.max(0, (t - .3) / .7) ** 1.5 : 0;
    return down ? point.map((v, k) => v + drop(angle)[k] * down) : point;
  };
  const raised = (angle, t, more = 0) => {
    const [x, up] = spot(angle, inner + reach(angle) * t), foot = at(x, up), n = way(Math.min(.395, x), Math.max(.078, up));
    const low = at(...spot(angle, inner))[2], s = Math.min(1, Math.max(0, 1 - t / .86)), rise = s * s * (3 - 2 * s) * .55 + s * .45 * s;
    const turn = mix(n, [0, 0, 1], rise), long = Math.hypot(...turn);
    return foot.map((v, k) => v + turn[k] / long * (thick + more + Math.max(0, out(angle) - low - thick) * rise));
  };
  const looks = (angle, t) => {
    const [a, b, c, e] = [raised(angle - .05, t), raised(angle + .05, t), raised(angle, Math.max(0, t - .06)), raised(angle, Math.min(1, t + .06))], u = b.map((v, k) => v - a[k]), w = e.map((v, k) => v - c[k]);
    const n = cross(u, w);
    const long = Math.hypot(...n) * (n[2] < 0 ? -1 : 1);
    // Beside the lids it looks up a little more than it does, so that the drawing of the side ends below it in one line.
    return n.map((v, k) => v / long + (k === 1 && isClose(angle) ? .30 * Math.sin((angle - radians(close[0])) / radians(close[1] - close[0]) * Math.PI) : 0));
  };
  const angles = turns.map(radians), count = turns.length - 1, from = turns[0], to = turns.at(-1);
  const rows = angles.map(angle => steps.map(t => { const point = place(angle, t); look(group, point, looks(angle, t)); return point; }));
  const line = k => rows.map(row => row[k]);
  for (let k = 1; k < steps.length; k++) between(put, line(k - 1), line(k), group, { id: paint, heart: [axle, radius * .5, 0] });
  // Its edge on the car.
  const under = angles.map(angle => place(angle, 1, -thick - .0012));
  // Before the wheel the edge is in the light and the color of the shell, as looking forward it would be a dark line; it only leans
  // as far from that as its own faces ask.
  const faces = angles.slice(1).map((_, i) => {
    const [a, b, c, e] = [under[i], under[i + 1], rows[i + 1][0], rows[i][0]];
    return [[a, b, c], [a, c, e], [a, b, e], [b, c, e]].map(([p, q, r]) => {
      const n = cross(minus(q, p), minus(r, p)), long = Math.hypot(...n) * (dot(n, minus(p, [axle, radius, .1])) < 0 ? -1 : 1);
      return n.map(v => v / long);
    });
  });
  angles.forEach((angle, i) => {
    if (angle >= radians(close[1])) return;
    let n = looks(angle, 1);
    for (let turn = 0; turn < 40; turn++) for (const face of [...faces[i - 1] ?? [], ...faces[i] ?? []]) {
      const lack = Math.max(0, .06 - dot(n, face));
      n = n.map((v, k) => v + face[k] * lack);
    }
    for (const point of [under[i], rows[i][0]]) look(group + 4, point, n);
  });
  between(put, under, line(0), group + 4, { heart: [axle, radius, .1] });
  // Round the wheel, in twice as many steps, as the painted skin is drawn: the rim behind its edge, and the dark wall.
  const fine = angles.flatMap((angle, i) => i ? [(angle + angles[i - 1]) / 2, angle] : [angle]);
  const ring = (r, back) => fine.map(angle => [...spot(angle, r), place(angle, 0)[2] - back]);
  const edge = ring(inner * 1.003, .0006), rim = ring(radius * 1.040, .0075), deep = ring(radius * 1.040, .062);
  for (let i = 1; i < fine.length; i++) {
    const far = spot((fine[i] + fine[i - 1]) / 2, radius * 3), z = edge[i][2];
    put(bare, [edge[i - 1], edge[i], rim[i], rim[i - 1]], [...far, z - .05], group + 8);
    if (i % 2 === 0) put(trim, [rim[i - 2], rim[i], deep[i], deep[i - 2]], [...far, z], 8);
  }
  // Both its ends are closed.
  for (const i of [0, count]) put(bare, [...rows[i], [rows[i].at(-1)[0], rows[i].at(-1)[1], rows[i][0][2] - .006], [rows[i][0][0], rows[i][0][1], rows[i][0][2] - .006]], [axle, .12, .15], group + 10);
  for (const t of [.16, .5, .85]) { const angle = radians(from + (to - from) * t); rivet(put, place(angle, .91), way(...spot(angle, inner + reach(angle)))); }
  // Behind the wheel three slots let the air out of the arch, each in a light frame that shows on a dark car as well.
  for (const turn of [150, 162.5, 175]) {
    const slot = (grow, off) => [[turn - grow, .74 + grow * .03], [turn + 5.5 + grow, .74 + grow * .03], [turn + 2.5 + grow, .26 - grow * .03], [turn - 3 - grow, .26 - grow * .03]].map(([degrees, t]) => place(radians(degrees), t, off));
    put(plate, slot(.9, .0018), [axle, radius, 0], group + 12);
    put(trim, slot(0, .0026), [axle, radius, 0], group + 12);
  }
}

// The sill of the wide body: a skirt that grows out of the fender behind the front wheel, is drawn in along its middle, flares at
// its foot over a thin black board, and rises again before the rear wheel.
function sideSkirt({ put, skin }) {
  const rows = [[.2100, .0600, .0540, .2150], [.1960, .0625, .0530, .2160], [.1740, .0600, .0490, .2130], [.1400, .0550, .0450, .2095], [.0300, .0535, .0435, .2078], [-.0900, .0565, .0460, .2115], [-.1350, .0680, .0540, .2165], [-.1640, .0800, .0640, .2205]];
  const top = rows.map(([x, up]) => [x, up, skin(x, up) + .0004]), ledge = rows.map(([x, , up, z]) => [x, up, z]), last = rows.length - 1;
  const waist = rows.map(([x, , up, z], i) => [x + (i === last ? -.004 : 0), .0245 + (up - .0245) * .50, z - .0050]), foot = rows.map(([x, , , z], i) => [x + (i === last ? -.010 : i ? 0 : .004), .0225, z + .0035]);
  between(put, top, ledge, 50, { heart: [null, -.05, .10] });
  between(put, ledge, waist, 51, { heart: [null, .04, .10] });
  between(put, waist, foot, 52, { heart: [null, .02, .10] });
  const board = [[.2100, .2215], [.1700, .2235], [-.1000, .2215], [-.1740, .2290]], upper = board.map(([x, z]) => [x, .0205, z]), lower = board.map(([x, z]) => [x, .0170, z - .0006]);
  between(put, upper.map(([x, up]) => [x, up + .0020, .190]), upper, 53, { id: gear, heart: [null, -.20, .20] });
  between(put, upper, lower, 54, { id: gear, heart: [null, .02, .10] });
  for (const [i, x] of [[0, .10], [last, -.05]]) put(bare, [top[i], ledge[i], waist[i], foot[i], [foot[i][0], foot[i][1], .180]], [x, .04, .19], 55);
  // A thin fin stands on the end of the board, and sweeps up before the rear wheel.
  const fin = [[-.1060, .0200], [-.1700, .0200], [-.1780, .0480], [-.1660, .0500], [-.1420, .0330]];
  for (const way of [1, -1]) put(gear, fin.map(([x, up]) => [x, up, .2262 + way * .0008]), [-.15, .030, .2262 - way], 74 + way);
}

// The lip of the wide body. It keeps under the bumper, which stays the tip of the car: a painted rim, and a thin black board that
// stands out from below it.
function frontLip({ put, addRod, front }) {
  const roots = [[.3870, .0440, .2000], [.4080, .0430, .1880], ...front[0].slice(1).map(([x, up, z], k) => mix([x, up, z], front[1][k + 1], .30))];
  const round = [[.3870, .2180], [.4180, .2070], [.4470, .1840], [.4670, .1580], [.4815, .1260], [.4905, .0890], [.4950, .0460], [.4965, 0]];
  const at = (up, grow) => round.map(([x, z]) => [x + grow * (1 - z * 2.6), up, z && z + grow * z * 3.4]);
  const rim = at(.0310, 0), foot = at(.0235, -.0012), out = at(.0215, .0042), low = at(.0175, .0036);
  between(put, roots, rim, 56, { heart: [.38, -.10, 0], soft: true });
  between(put, rim, foot, 57, { heart: [.36, .027, 0] });
  between(put, foot, out, 58, { id: gear, heart: [.40, -.40, .05] });
  between(put, out, low, 59, { id: gear, heart: [.36, .02, 0] });
  put(trim, [roots[0], rim[0], foot[0], [.3870, .0225, .170], [.3870, .0440, .170]], [.45, .03, .19], 60);
  // A thin fin stands on each end of the board.
  const fin = [[.3890, .0210], [.4320, .0210], [.4140, .0400], [.3910, .0530]].map(([x, up]) => [x, up, .2205 - Math.max(0, x - .39) * .34]);
  for (const way of [1, -1]) put(gear, fin.map(([x, up, z]) => [x, up, z + way * .0008]), [.40, .035, .2150 - way], 61 + way);
  // One strut on each side holds the board, from a foot on the pillar between the mouth and the duct.
  for (const s of [-1, 1]) addRod(plate, [[.4870, .0440, s * .0960], [.4935, .0215, s * .1010]], .0015, 4);
}

// Two small blades on each corner of the bumper. Their roots follow its skin a little under it, and they grow broad toward the wheel.
function canards({ put, lay }) {
  for (const [up, long] of [[.0560, .046], [.0790, .040]]) {
    const cuts = [0, .35, .7, 1].map(t => { const x = .4090 + long * (1 - t), high = up + .0130 * t * t; return { x, high, root: lay([x, high, 1], [0, 0, -1], -.0030), out: .0055 + .0135 * t }; });
    const inner = cuts.map(({ root }) => root), outer = cuts.map(({ root: [x, y, z], out, x: at }, i) => [x + out * .45 * (i < 3 ? 1 : .6), y + .0012, z + out]), under = outer.map(([x, y, z]) => [x, y - .0022, z]);
    // Its top is what is seen; from below it is a flat black sheet.
    between(put, inner, outer, 76, { id: gear, heart: [null, -1, .1] });
    put(gear, [inner[0], inner[3], under[3], under[2], under[1], under[0]].map(([x, y, z], i) => [x, i < 2 ? y - .0022 : y, z]), [.42, 1, .17], 77);
    between(put, outer, under, 78, { id: gear, heart: [.38, null, .10] });
    for (const [i, x] of [[3, 1]]) put(gear, [inner[i], outer[i], under[i], [inner[i][0], inner[i][1] - .0022, inner[i][2]]], [x, up, .15], 79);
  }
}

// Behind the mouth stands the cooler with a tank at each end, and across each duct, some way in, lies a slat.
function coolers({ put, addBox, front }) {
  for (const up of [.0470, .0545, .0620, .0695]) put(plate, [[.4620, up, 0], [.4620, up, .0720], [.4620, up + .0045, .0720], [.4620, up + .0045, 0]], [.3, up, 0], 72);
  for (const s of [-1, 1]) addBox(plate, [.4590, .0605, s * .0780], [.006, .034, .0085]);
  const [a, b, c, d] = [front[1][2], front[1][3], front[2][3], front[2][2]], slat = t => [mix(a, d, t), mix(b, c, t)].map(([x, up, z]) => [x - .0100, up, z]);
  put(plate, [...slat(.46), ...slat(.60).reverse()], [.3, .06, .13], 73);
}

// A strap to tow the car by.
function towStrap({ addRod }) {
  const [x, up, z] = [.4900, .0450, -.0600];
  addRod(reflector, Array.from({ length: 6 }, (_, i) => [x + Math.cos(i * Math.PI * .4) * .0070, up + Math.sin(i * Math.PI * .4) * .0070, z]), .0018, 3);
}

// The diffuser: a black floor that rises to the tail, and under it three fins on each side that grow deep toward their ends.
function diffuser({ put }) {
  const floor = [[-.3850, .0290], [-.4350, .0390], [-.4760, .0600]];
  between(put, floor.map(([x, up]) => [x, up, 0]), floor.map(([x, up]) => [x, up, .1420]), 64, { id: trim, heart: [null, .30, .05] });
  for (const [z, deep] of [[.0300, .0240], [.0760, .0230], [.1440, .0200]]) {
    const fin = [[-.3850, .0300], [-.4350, .0395], [-.4760, .0605], [-.4960, .0560], [-.4900, deep + .0040], [-.4780, deep], [-.4200, .0205], [-.3850, .0215]];
    for (const way of [1, -1]) put(gear, fin.map(([x, up]) => [x, up, z + way * .0011]), [-.44, .04, z - way], 66 + way);
    // The edge that is seen from behind.
    for (const [i, n] of [[2, 3], [3, 4], [4, 5]]) put(gear, [[...fin[i], z - .0011], [...fin[i], z + .0011], [...fin[n], z + .0011], [...fin[n], z - .0011]], [-.44, .045, z], 68);
  }
}

// The wing of the kit: a slim blade, bent over its length and hollow below, between thin plates, hung from two narrow necks.
function gtWing({ put, deck }) {
  const along = -.462, up = .2465, half = .2000, chord = .076, blade = [[.50, -.0045], [.40, -.0010], [.12, .0030], [-.20, .0065], [-.50, .0125], [-.49, .0105], [-.22, .0005], [.10, -.0060], [.38, -.0080]].map(([x, y]) => [along + x * chord, up + y]);
  blade.forEach((point, i) => { const next = blade[(i + 1) % blade.length]; put(gear, [[...point, 0], [...next, 0], [...next, half], [...point, half]], [along, up - .001, half / 2], i < 4 ? 84 : i === 4 ? 85 : 86); });
  // A strip stands up along its back edge.
  const [x, y] = blade[4], strip = [[x + .0004, y - .0010], [x - .0016, y + .0060]];
  for (const way of [1, -1]) put(gear, [[...strip[0], 0], [...strip[0], half], [...strip[1], half], [...strip[1], 0]], [x + way, y, .1], 87 + way);
  const outline = [[.0430, -.0010], [.0360, -.0090], [.0100, -.0165], [-.0310, -.0185], [-.0400, -.0110], [-.0415, .0190], [-.0260, .0190], [.0200, .0060]].map(([a, b]) => [along + a, up + b]);
  for (const way of [1, -1]) put(gear, outline.map(point => [...point, half + .0009 + way * .0009]), [along, up, half + .0009 - way], 90 + way);
  outline.forEach((point, i) => { const next = outline[(i + 1) % outline.length]; put(plate, [[...point, half], [...next, half], [...next, half + .0018], [...point, half + .0018]], [along, up, half + .0009], 92); });
  // The neck: from the lid up before the blade, over its front edge, and down on its back.
  const z = .0700, foot = deck(along + .040) - .006, outer = [[.060, foot], [.0545, up - .026], [.0510, up + .0010], [.0420, up + .0110], [.0200, up + .0120], [-.0060, up + .0045]], inner = [[.040, foot], [.0465, up - .024], [.0445, up - .0010], [.0375, up + .0060], [.0190, up + .0060], [.0060, up + .0030]];
  const at = ([a, b], side) => [along + a, b, z + side * .0014];
  for (let i = 1; i < outer.length; i++) {
    const heart = [along + (outer[i][0] + inner[i][0] + outer[i - 1][0] + inner[i - 1][0]) / 4, (outer[i][1] + inner[i][1] + outer[i - 1][1] + inner[i - 1][1]) / 4, z];
    for (const side of [-1, 1]) put(gear, [at(outer[i - 1], side), at(outer[i], side), at(inner[i], side), at(inner[i - 1], side)], heart, 94 + side);
    for (const line of [outer, inner]) put(gear, [at(line[i - 1], -1), at(line[i], -1), at(line[i], 1), at(line[i - 1], 1)], heart, 97);
  }
}

// The wing of the works stands on the lid on two broad feet that lean out, and joins them with a slim blade.
function hoop({ put, deck, section }) {
  const cuts = [[0, .2350, .036, .0036], [.070, .2342, .036, .0036], [.116, .2320, .037, .0038], [.1440, .2280, .040, .0050]].map(([z, up, half, thick]) =>
    [[-.448 + half * .95, up - .0055], [-.448 + half * .3, up + thick * .4], [-.448 - half, up + .0070], [-.448 - half * .9, up + .0025], [-.448 + half * .2, up - thick - .0025]].map(([x, y]) => [x, y, z]));
  for (let i = 1; i < cuts.length; i++) for (let k = 0; k < 5; k++) put(paint, [cuts[i - 1][k], cuts[i][k], cuts[i][(k + 1) % 5], cuts[i - 1][(k + 1) % 5]], [-.449, (cuts[i][1][1] + cuts[i][4][1]) / 2, (cuts[i][0][2] + cuts[i - 1][0][2]) / 2], 60 + (k < 2 ? 0 : k));
  // Each foot from its line on the lid up to its edge, with a flat side within and a round one without.
  const lidAt = (x, z) => { const rows = section(Math.max(-.405, x)), i = rows.findIndex((row, k) => k > 4 && row[1] <= z), [a, b] = [rows[i - 1], rows[i]]; return a[0] + (b[0] - a[0]) * (a[1] - z) / (a[1] - b[1]) - Math.max(0, -.405 - x) * .16; };
  const foot = [[-.384, .1455, .1475], [-.405, .1425, .1520], [-.430, .1410, .1530], [-.450, .1420, .1500]], head = [[-.392, .2080, .1470, .1490], [-.418, .2300, .1445, .1520], [-.450, .2415, .1435, .1530], [-.482, .2455, .1440, .1510]];
  const lines = foot.map(([x, a, b], i) => { const [hx, up, c, d] = head[i], low = z => [x, lidAt(x, z) - .004, z]; return [low(a), [hx, up, c], [hx + .002, up - .001, d], mix([hx, up, d + .0030], low(b), .45), low(b)]; });
  for (let i = 1; i < lines.length; i++) for (let k = 1; k < 5; k++) put(paint, [lines[i - 1][k - 1], lines[i][k - 1], lines[i][k], lines[i - 1][k]], [(lines[i][0][0] + lines[i - 1][0][0]) / 2, .215, .145], 66 + (k > 2 ? 3 : k), k > 2);
  for (const [end, x] of [[lines[0], -.45], [lines[3], -.40]]) put(paint, end, [x, .215, .145], 70);
}

// The lamps that come up out of the bonnet. The lid is the skin of the bonnet itself, by its places along and across, with walls of
// its color down its sides, and under its front edge lies a dark housing with one wide lens. It turns up about its back edge.
const pods = { hinge: [.3640, .1540], up: radians(30), shape({ put, lay }) {
  const lid = [[[.3620, .1010], [.3660, .1310], [.3680, .1600]], [[.4060, .0997], [.4110, .1290], [.4160, .1562]], [[.4500, .0980], [.4480, .1190], [.4440, .1380]]].map(row => row.map(([x, z]) => lay([x, 1, z], [0, -1, 0], .0008)));
  const under = [.41, .08, .127], drop = (point, down, back = down * .10) => [point[0] - back, point[1] - down, point[2]];
  for (let i = 1; i < 3; i++) for (let k = 1; k < 3; k++) put(bare, [lid[i - 1][k - 1], lid[i][k - 1], lid[i][k], lid[i - 1][k]], under, 100, true);
  // The lid is as thick as a sheet that is folded over, and the housing under it is set back a little.
  const edge = lid[2], fold = edge.map(point => drop(point, .0042));
  for (let k = 1; k < 3; k++) put(bare, [edge[k - 1], edge[k], fold[k], fold[k - 1]], [.40, .12, .12], 101);
  const [a, b] = [fold[0], fold[2]].map(([x, up, z]) => [x - .0025, up + .0010, z]), low = [drop(a, .0400), drop(b, .0400)];
  put(trim, [a, b, low[1], low[0]], [.40, .10, .12], 102);
  for (const k of [0, 2]) put(bare, [lid[0][k], lid[1][k], drop(edge[k], .0032), k ? low[1] : low[0]].map(([x, up, z]) => [x, up - .0006, z + (k ? -.0008 : .0008)]), [.41, .10, .12], 103 + k);
  // The lens stands before the housing, as wide as that lets it.
  const at = (u, v) => { const top = mix(a, b, u), foot = mix(low[0], low[1], u); return mix(top, foot, v).map((value, i) => value + [.0016, 0, .0004][i]); };
  put(headlight, [[.13, .08], [.87, .08], [.95, .17], [.95, .55], [.87, .64], [.13, .64], [.05, .55], [.05, .17]].map(point => at(...point)), [.40, .10, .12], 106);
} };

const wheel = { radius, rim: .760, breadth: .062, camber: { front: .08, rear: .03 }, dish: .012, hub: .25, ring: .84, bolt: .12, color: [1.5, 1.5, 1.48],
  spokes: every(6, at => ({ at, wide: [.26, .19, .25] })) };

// The fenders of the wide body: `turns` are the angles round the wheel, in degrees from its front, at which each is bent.
const shells = [
  [axles.front, { thick: .0036, close: [12, 70], turns: [-18, 4, 22, 28, 35, 46, 62, 80, 102, 125, 149, 173, 198], out: angle => .2290 - .0050 * (1 - Math.max(0, Math.sin(angle))) ** 2, reach: angle => Math.min(.040 + .008 * Math.max(0, -Math.cos(angle)), angle < 1.2 ? .1000 / Math.cos(angle) - radius * 1.095 : 1) }],
  [axles.rear, { turns: [-17, 4, 22, 36, 52, 72, 94, 118, 144, 170, 195], out: angle => .2315 - .0050 * (1 - Math.max(0, Math.sin(angle))) ** 2, reach: angle => .044 + .010 * Math.max(0, Math.cos(angle)) }],
];
// Where they end on the car, as a line before the wheel and one behind it, as far up as the side goes.
const shellEdge = ([axle, { turns, reach }]) => [turns.filter(turn => turn < 40), turns.filter(turn => turn > 135)].map(side => side.map(radians).map(angle => {
  const far = radius * 1.095 + reach(angle);
  return [axle + Math.cos(angle) * far, radius + Math.sin(angle) * far];
}));

// The RX-7 of the last years: 4285, 1760, 1230 and 2425 mm. A long low nose with its lamps folded away, a small round cabin set
// far back, a waist drawn in between swelling wings, and a full, round tail.
export default {
  stock: { seams: { gaps: [[[.112, .176], [.131, .160], [.133, .110], [.126, .050], [.050, .049], [-.024, .057], [-.087, .076], [-.133, .108], [-.160, .146], [-.167, .188]]], creases: [] }, curves, tail, flank: flank(curves.stations), arches: { front: .212, rear: .215, flush: true, shares: [-1, -.85, -.5, 0, .5, .85, 1] }, track: .180, nose, lamps: [...eyes, ...fogs], exhausts: [[[-.497, .048, .094], .0105], [[-.497, .048, .118], .0105]],
    wheel: { ...wheel, color: undefined, camber: { front: .02, rear: .015 } }, skirt: -.004 },
  axles, track: .1980, beltline: .200, flank: flank([-.150, -.085, .005, .100, .175]),
  // The door ends at the fenders of the wide body.
  seams: { gaps: [[[.112, .176], [.131, .160], [.133, .110], [.126, .050], [.050, .049], [-.024, .057], [-.087, .076], [-.1220, .0985], [-.1325, .1055]], ...shells.flatMap(shellEdge)], creases: [] },
  // The bonnet between the lids of the lamps, and those lids.
  bonnet: [[.200, .150], [.300, .148], [.352, .120], [.374, .092], [.440, .080], [.452, .055], [.455, 0]],
  pods,
  lids: [[[.362, .101], [.368, .160], [.418, .156], [.444, .138], [.450, .098]]],
  wheel, arches: { front: .229, rear: .231, shaped: true }, lining: .90,
  top: { upper: .972, drop: .012, out: [.905, .81, .67, .50, .33, .16, 0], rise: [0, .40, .70, .88, .97, 1] },
  curves: { ...curves, stations: [-.150, -.085, .005, .100, .175] }, plain: true, skirt: -.020,
  nose: wideNose,
  cabin: {
    belt: { at: [-.388, -.285, -.200, -.172, -.10, .0, .085, .128], up: [.2145, .204, .195, .191, .188, .185, .186, .193], out: [.112, .140, .158, .163, .167, .167, .162, .149] },
    rail: { at: [-.205, -.180, -.150, -.134, -.10, -.05, .0, .022], up: [.236, .245, .2505, .2535, .2565, .2575, .2515, .2425], out: [.096, .103, .1095, .1125, .1155, .1165, .1135, .106] },
    panes: { 0: [.2010, .228], 7: [.1800, .2345], 2: [.210, .224], 3: [.1945, .248] },
    screen: { bow: [.050, .020] }, rear: { bow: [-.012, .020] }, crown: { front: .0190, rear: .0190, high: .0030 }, bubble: .0048, glazed: [2, 3, 4, 5, 6],
  },
  mirror: { at: [.078, .197, .189] }, exhausts: [[[-.503, .0355, .1130], .0150]],
  lensed: true, bulbs: [0, -1], lamps: eyes,
  mount: { along: -.436, broad: .86, lip: .74 },
  tail: wideTail,
  extras(kit) {
    const { asWing, addBox, addRod, addSide, addTail, addTop, put, skin } = kit;
    if (!kit.kit) for (const axle of [axles.front, axles.rear]) archEdge(kit, axle, axle < 0 ? { to: 192 } : {});
    // The mouth has slats across it.
    if (!kit.kit) for (const up of [.056, .064, .072]) addBox(plate, [.4785, up, 0], [.003, .0028, .150]);
    // The tail lamps lie round the corners in a black band that joins them over the panel. In the dark of each are three rounds, the
    // indicator outside and two red ones.
    addTail(trim, [[[.1800, .1650], [.1680, .1708], [.1500, .1800], [.1250, .1862], [.1000, .1882], [.0860, .1887], [.0760, .1890]], [[.1830, .1500], [.1700, .1478], [.1500, .1470], [.1250, .1472], [.1040, .1505], [.0900, .1600], [.0760, .1705]]], 3, .0024);
    addTail(trim, [[[.0762, .1890], [.0380, .1900], [0, .1905]], [[.0762, .1704], [.0380, .1722], [0, .1728]]], 2, .0024);
    addSide(trim, [[[-.4450, .1655], [-.4360, .1650], [-.4270, .1630], [-.4215, .1590]], [[-.4430, .1495], [-.4360, .1500], [-.4280, .1520], [-.4220, .1560]]], 2, .0026);
    addTail(amber, disc(.1520, .1628, .0110), 2, .0044);
    for (const z of [.1245, .0985]) addTail(taillight, disc(z, .1680, .0115), 2, .0044);
    addTail(taillight, [[[.0330, .1845], [0, .1850]], [[.0330, .1795], [0, .1800]]], 1, .0044);
    // Low in the bumper lie a reflector with the lamp for going back in it, and the number plate in its recess.
    addTail(reflector, [[[.1420, .1120], [.1300, .1145], [.1040, .1150]], [[.1420, .1060], [.1300, .1030], [.1040, .1030]]], 1, .0034);
    addTail(plate, [[[.1040, .1150], [.0880, .1130]], [[.1040, .1030], [.0880, .1050]]], 1, .0034);
    addTail(trim, [[[.0430, .1185], [0, .1185]], [[.0430, .0815], [0, .0815]]], 3, .0030);
    addBox(plate, [-.5005, .0995, 0], [.004, .030, .072]);
    // Without the kit, the air that has cooled the brakes leaves by a slot behind the front wheel, which runs out into a crease toward the door.
    if (!kit.kit) addSide(trim, [[[.1965, .1040], [.1955, .0850], [.1850, .0690], [.1620, .0635], [.1385, .0612]], [[.1870, .1040], [.1845, .0880], [.1765, .0760], [.1590, .0672], [.1385, .0624]]], 1, .0018);
    if (!kit.kit) addSide(amber, [[[.1980, .1235], [.1925, .1255], [.1870, .1235]], [[.1980, .1200], [.1925, .1180], [.1870, .1200]]], 1, .0022);
    // The handle hides in the dark corner behind the window.
    kit.addSide(trim, [[[-.1440, .1865], [-.1600, .1868], [-.1720, .1885]], [[-.1450, .1795], [-.1600, .1790], [-.1700, .1815]]], 1, .0016);
    kit.addSide(bare, [[[-.1470, .1850], [-.1610, .1850]], [[-.1475, .1818], [-.1610, .1815]]], 1, .0032);
    // The lid of the tank, on the left, clear of the logo on the quarter. The fender of the kit goes over it.
    if (!kit.kit) addRod(trim, Array.from({ length: 11 }, (_, i) => { const [x, up] = [-.334 + Math.cos(i * Math.PI / 5) * .0120, .1700 + Math.sin(i * Math.PI / 5) * .0120]; return [x, up, -skin(x, up) - .0016]; }), .0009, 3);
    if (!kit.kit) return asWing(() => hoop(kit));
    canards(kit);
    coolers(kit);
    for (const [axle, shell] of shells) wideFender(kit, axle, shell);
    sideSkirt(kit);
    frontLip(kit);
    diffuser(kit);
    towStrap(kit);
    asWing(() => gtWing(kit));
    addTop(trim, [[[.3440, 0], [.3420, .024], [.3360, .046]], [[.3270, 0], [.3255, .024], [.3220, .046]]], 1, .0022);
    // Slots let the heat out of the bonnet.
    for (const x of [.300, .278, .256]) addTop(trim, [[[x, .030], [x - .003, .055], [x - .008, .080]], [[x - .011, .030], [x - .013, .055], [x - .016, .080]]], 1, .0022);
  },
};
