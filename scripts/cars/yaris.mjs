import { mix, radians, every } from './common.mjs';
import { materials } from '../car-mesh.mjs';

const { paint, trim, dark, gear, plate, headlight, taillight, reflector, bare } = materials;

const curves = {
  half: [[-.44, .204], [-.39, .220], [-.32, .230], [-.24, .222], [-.14, .206], [0, .200], [.12, .204], [.23, .218], [.318, .224], [.37, .218], [.405, .205]],
  crest: [[-.44, .226], [-.36, .238], [-.28, .238], [-.16, .232], [0, .228], [.14, .236], [.25, .234], [.32, .2275], [.37, .216], [.405, .203]],
  deck: [[-.44, .232], [-.34, .238], [-.1, .234], [.10, .243], [.22, .245], [.28, .239], [.34, .228], [.405, .212]],
  line: [[-.44, .160], [-.3, .165], [0, .150], [.3, .150], [.405, .136]],
  sill: [[-.44, .056], [-.32, .044], [0, .036], [.318, .036], [.405, .038]],
  stations: [-.18, -.09, .02, .12, .19],
};
// With the kit its own wings are cut back, and the fenders stand on what is left of them.
const cutBack = { ...curves, half: [[-.44, .204], [-.39, .210], [-.32, .211], [-.24, .209], [-.14, .204], [0, .200], [.12, .202], [.23, .206], [.318, .208], [.37, .207], [.405, .205]] };

// Where the wheels stand, and how big they are. The arches of the kit lie round them.
const axles = { front: .318, rear: -.320 }, radius = .0797;

// The wide body of the kit, measured on photographs of it. Each fender hangs between three lines: the edge that is riveted
// to the car, a ridge below it, and the arch round the wheel. `skin` tells how far out the car itself is.
function wideBody({ put, skin, front }) {
  const on = ([x, up], off = .0015) => [x, up, skin(x, up) + off];
  const arc = (axle, degrees, out, r = .0885) => [axle + Math.cos(radians(degrees)) * r, radius + Math.sin(radians(degrees)) * r, out];
  // The faces between two lines, which take the light as one round face where they are `soft`, and the dark wall that an arch
  // turns in toward the wheel.
  const between = (upper, lower, group, { id = paint, soft = false } = {}) => {
    for (let i = 1; i < upper.length; i++) put(id, [upper[i - 1], upper[i], lower[i], lower[i - 1]], [(upper[i][0] + lower[i][0]) / 2, .13, .05], group, soft);
  };
  // It starts a little nearer to the wheel than the rim, so that it stays behind the paint where that is rounded.
  const wall = (line, axle) => {
    const near = line.map(([x, up, z]) => [axle + (x - axle) * .985, radius + (up - radius) * .985, z - .0008]);
    for (let i = 1; i < near.length; i++) {
      const [a, b] = [near[i - 1], near[i]], away = [a, b].map(([x, up]) => [axle + (x - axle) * 3, radius + (up - radius) * 3]);
      put(trim, [a, b, [b[0], b[1], b[2] - .058], [a[0], a[1], a[2] - .058]], [(away[0][0] + away[1][0]) / 2, (away[0][1] + away[1][1]) / 2, a[2]], 8);
    }
  };

  // A line on the way from one to another, a little `off` the straight one: outward where it is positive.
  const midway = (upper, lower, share, off) => upper.map((point, i) => {
    const [x, up, out] = mix(point, lower[i], share), rise = point[1] - lower[i][1], reach = lower[i][2] - point[2], long = Math.hypot(rise, reach) || 1;
    return [x, up + reach / long * off, out + rise / long * off];
  });
  // Lines so near to a ridge on both sides of it that the ridge between them looks rounded.
  const beside = (from, to, near) => from.map((point, i) => mix(point, to[i], near / Math.hypot(...point.map((value, k) => to[i][k] - value))));

  // Behind, from the tail forward: it begins as a blunt end before the bumper and thins out over the back of the door.
  const edge = [[-.392, .2125], [-.369, .2160], [-.340, .2175], [-.305, .2150], [-.270, .2105], [-.235, .2050], [-.200, .1990], [-.176, .1935], [-.155, .1855], [-.135, .1765], [-.112, .1650]].map(point => on(point));
  const ridge = [[-.426, .1885, .2220], [-.392, .1920, .2320], [-.360, .1945, .2400], [-.325, .1952, .2455], [-.290, .1925, .2465], [-.255, .1875, .2430], [-.220, .1810, .2370], [-.193, .1750, .2300], [-.171, .1690, .2235], [-.151, .1625, .2175], [-.132, .1560, .2115]];
  const arch = [[158, .241], [134, .247], [111, .2495], [92, .2505], [73, .2505], [54, .2505], [35, .2500], [18, .2490], [4, .2470]].map(([degrees, out]) => arc(axles.rear, degrees, out));
  const low = [...arch, [-.174, .0850, .2320], [-.1180, .0825, .2160]], tip = on([-.0870, .0810], .002), corner = [-.433, .1350, .2270];
  // The band of the rivets, the slope, the rounded ridge, the upright side, and the rim that flares out round the wheel.
  const brink = beside(ridge, edge, .0045), brim = beside(ridge, low, .0045), band = midway(edge, ridge, .24, -.0022), flare = midway(brim, low, .70, -.0038);
  for (const [upper, lower] of [[edge, band], [band, brink], [brink, brim], [brim, flare], [flare, low]]) between(upper, lower, 21, { soft: true });
  put(paint, [flare[0], brim[0], corner, low[0]], [-.42, .15, .05], 21, true);
  // The end that lies on the door turns in to it.
  const bow = [brim.at(-1), low.at(-1)].map(([x, up, z]) => [x + .0045, up - .0005, z - .0022]);
  put(paint, [brim.at(-1), low.at(-1), bow[1], bow[0]], [-.16, .12, .15], 21, true);
  put(paint, [edge.at(-1), brink.at(-1), brim.at(-1), bow[0]], [-.16, .12, .15], 21, true);
  put(paint, [edge.at(-1), bow[0], bow[1], tip], [-.16, .12, .15], 21, true);
  wall(arch, axles.rear);
  // Below, the panel is open toward the sill.
  between([arch.at(-1), low.at(-2), low.at(-1), tip], [arch.at(-1), low.at(-2), low.at(-1), tip].map(([x, up, z], i) => [x, up + .004, z - (i < 3 ? .040 : .004)]), 23, { id: trim });
  // The blunt end is hollow, with three fins across it.
  const top = [-.4405, .2010, .2000], deep = [[-.4380, .1900, .2000], [-.4400, .1350, .2020]];
  put(paint, [band[0], brink[0], top, edge[0]], [-.41, .10, .15], 24);
  put(trim, [brink[0], brim[0], corner, deep[1], deep[0]], [-.40, .16, .18], 25);
  for (const up of [.179, .164, .149]) {
    const t = (.1885 - up) / .0535, [x, , z] = mix(ridge[0], corner, t), out = [x - .0005, up, z - .0005], inside = [-.4420, up, .2010];
    put(bare, [out, inside, [inside[0], up - .0055, inside[2]], [out[0], up - .0055, out[2]]].map(([x, y, z]) => [x - .002, y, z]), [-.40, up, .19], 26);
  }
  // The side of the bumper goes on below it.
  put(paint, [[-.4090, .1300, .2180], [-.4410, .1340, .2060], [-.4420, .0700, .2060], [-.4120, .0700, .2160]], [-.42, .10, .10], 28);
  // Under it a guard goes round the corner of the bumper and turns in below the tail.
  const guard = [[-.413, .0760, .220], [-.441, .0760, .2170], [-.449, .0350, .2250], [-.416, .0350, .2290]], blade = [[-.4640, .0420, .1960], [-.4860, .0440, .1550]];
  put(bare, guard, [-.43, .055, .15], 27);
  put(bare, [guard[1], guard[2], [-.4620, .0350, .2010], [-.4530, .0760, .2050]], [-.42, .055, .18], 28);
  put(bare, [guard[2], [-.4720, .0350, .2010], [-.4930, .0390, .1520], blade[1], blade[0]], [-.46, 0, .18], 29);

  // In front, from the door forward: it hangs over the panel behind the wheel, loses its ridge over the wheel, and runs down
  // before it as a post between the wheel and the black of the bumper.
  const corners = [3, 2, 1].map(level => front[level][1]), face = ([x, up, z]) => [x + .001, up, z + .002];
  // The corner of the bumper stands out beside the mouth, whose black goes on to it. So the post is slim from ahead.
  const post = [[.4400, .1370, .2060], [.4420, .1120, .2170], [.4405, .0340, .2225]], mouth = corners.map(face);
  mouth[2][1] = .0340;
  const seam = [...[[.2030, .2170], [.2350, .2165], [.2700, .2120], [.3050, .2055], [.3370, .1975], [.3620, .1870], [.3850, .1725], [.4040, .1560], [.4190, .1385]].map(point => on(point)), ...post];
  const bend = [[.2030, .2050, .2235], [.2330, .2050, .2280], [.2670, .1990, .2270], [.3030, .1915, .2240], [.3380, .1830, .2215], [.3640, .1705, .2190], [.3860, .1545, .2175], [.4025, .1345, .2175], [.4140, .1115, .2195], [.4215, .0880, .2235], [.4230, .0600, .2260], [.4230, .0320, .2265]];
  const over = [...[[136, .2475], [118, .2495], [101, .2505], [84, .2505], [67, .2500], [50, .2490], [34, .2480], [19, .2475], [4, .2470], [-9, .2465]].map(([degrees, out]) => arc(axles.front, degrees, out)), [.4060, .0480, .2460], [.4080, .0300, .2455]];
  const step = [[.2010, .1700, .2225], [.2220, .1590, .2350]];
  for (const i of [1, 2]) put(i > 1 ? dark : paint, [mouth[i - 1], mouth[i], post[i], post[i - 1]], [.30, .08, .20], 36);
  put(paint, [seam[8], post[0], mouth[0]], [.40, .05, .15], 37);
  const roll = midway(bend, over, .64, -.0020);
  // The light breaks at the bend, which draws the line along the fender.
  between(seam, bend, 32);
  for (const [upper, lower] of [[bend, roll], [roll, over]]) between(upper, lower, 31, { soft: true });
  put(paint, [roll[0], over[0], step[1], step[0], bend[0]], [.24, .15, .05], 31, true);
  wall(over, axles.front);
  // The end at the door rounds in to the car. Under the fender flanges go on from its corners: they are not seen, but turn
  // the light there outward, and with it the choice between the pictures of the side and of the ends.
  const foot = on([.1960, .1680], .001);
  put(paint, [seam[0], bend[0], step[0], foot], [.24, .19, .19], 31, true);
  put(paint, [foot, [.2400, .1680, foot[2] + .001], seam[0]], [.22, .18, .10], 31, true);
  put(paint, [step[0], [.2440, .1680, .2205], [.2400, .2000, .2185]], [.22, .18, .10], 31, true);
  // Under the step the panel lies deeper, down to the sill.
  const behind = [[.1990, .1720, .2035], [.2220, .1620, .2110], [.2530, .1450, .2200]], down = [[.2030, .0670, .2050], [.2160, .0670, .2095], [arc(axles.front, 188, 0)[0], .0670, .2160]];
  between(behind, down, 33);
  put(trim, [step[0], step[1], over[0], behind[2], behind[1], behind[0]], [.22, .30, .23], 34);
  put(trim, [behind[2], down[2], [down[2][0] - .004, .0670, .180], [behind[2][0] - .004, .1450, .180]], [.10, .12, .21], 35);

  // The sill: a shoulder that leans out from under the door, an upright side with a long black slot in it, and a black board
  // below, which shows more toward the rear wheel.
  const along = [-.2320, -.1850, -.0900, .0500, .1850, .2290], sill = [[.0600, .2160], [.0680, 0], [.0700, 0], [.0700, 0], [.0690, 0], [.0690, .2160]].map(([up, out], i) => [along[i], up, out || skin(along[i], up) - .001]);
  const brow = along.map((x, i) => [x, .0580, i ? .2330 : .2280]), base = along.map((x, i) => [x, [.0460, .0420, .0270, .0270, .0270, .0270][i], .2370]);
  between(sill, brow, 40);
  between(brow, base, 41);
  for (const [i, way] of [[0, 1], [5, -1]]) put(bare, [sill[i], brow[i], base[i], [along[i], base[i][1], .190]], [along[i] + way * .1, .05, .21], 40 + way);
  put(trim, [[-.1640, .0530, .2352], [.1800, .0530, .2352], [.1890, .0440, .2368], [.1800, .0310, .2386], [-.1420, .0310, .2386], [-.1720, .0460, .2366]], [0, .044, .1], 42);
  const board = [[-.2380, .0440], [-.1900, .0400], [-.1450, .0270], [.2320, .0270]].map(([x, up]) => [x, up, .2400]);
  between(board, board.map(([x, , z]) => [x, .0200, z]), 43, { id: gear });
  put(gear, [...board.slice(2), [.2320, .0270, .2000], [-.1450, .0270, .2000]], [0, 0, .22], 44);

  // The rivets along the edges, each a small dark head on the band beside the car.
  const rivet = (a, b, share) => {
    const [x, up, out] = a.map((value, k) => value + (b[k] - value) * share), long = Math.hypot(b[1] - a[1], b[2] - a[2]), [u, v] = [(b[1] - a[1]) / long, (b[2] - a[2]) / long], n = [v, -u].map(value => value * (u < 0 ? 1 : -1));
    const lift = .0011, at = angle => [x + Math.cos(angle) * .0022, up + Math.sin(angle) * .0022 * u + n[0] * lift, out + Math.sin(angle) * .0022 * v + n[1] * lift];
    put(gear, [0, 1, 2, 3, 4].map(k => at(k * .4 * Math.PI)), [x, up - n[0], out - n[1]], 45);
  };
  for (const i of [1, 3, 5, 7, 9]) rivet(edge[i], ridge[i], .22);
  // Two more hold the thin end on the door. They also keep the logos of the door from lying across its edge.
  const [head, heel] = [edge.at(-1), tip], onto = (x, up) => {
    const t = (head[1] - up) / (head[1] - heel[1]), [left, , out] = mix(bow[0], bow[1], (bow[0][1] - up) / (bow[0][1] - bow[1][1])), [right, , inner] = mix(head, heel, t);
    return [x, up, out + (inner - out) * (x - left) / (right - left)];
  };
  for (const [x, up] of [[-.102, .122], [-.098, .102]]) rivet(onto(x, up), onto(x, up - .015), 0);
  for (const i of [0, 1, 2, 3, 5, 7]) rivet(seam[i], bend[i], .20);
  for (const i of [1, 2, 3, 4]) rivet(sill[i], brow[i], .28);

  // The lip: a broad board of paint from wheel to wheel round the nose, whose rim turns up toward its corners, over a
  // black one that stands out a little further.
  const roots = [[.4100, .0480, .2350], ...front[1].slice(1).map(([x, , z]) => [x, .0460, z])];
  const rim = [[.4090, .0350, .2540], [.4480, .0400, .2400], [.4770, .0405, .2090], [.4950, .0375, .1690], [.5060, .0335, .1080], [.5095, .0325, .0600], [.5105, .0325, 0]];
  const under = rim.map(([x, up, z]) => [x - .001, up - .0072, z - .0008]), ahead = rim.map(([x, , z], k) => [x + [0, .005, .007, .008, .0085, .0085, .0085][k], rim[k][1] - .0080, z + [.002, .006, .006, .004, .002, 0, 0][k]]);
  for (let k = 1; k < rim.length; k++) {
    put(bare, [roots[k - 1], roots[k], rim[k], rim[k - 1]], [.42, -.4, 0], 50);
    put(bare, [rim[k - 1], rim[k], under[k], under[k - 1]], [.38, .035, 0], 51);
    put(gear, [under[k - 1], under[k], ahead[k], ahead[k - 1]], [.42, -.4, 0], 52);
    put(gear, [ahead[k - 1], ahead[k], [ahead[k][0], .0200, ahead[k][2]], [ahead[k - 1][0], .0200, ahead[k - 1][2]]], [.38, .024, 0], 53);
  }
}

// The wheels from the works. Ten thin spokes stand in pairs at the hub and evenly at the rim.
const tenSpokes = { radius, rim: .735, breadth: .062, camber: { front: .02, rear: .015 }, dish: .012, hub: .27,
  spokes: every(5, at => at).flatMap(at => [-1, 1].map(s => ({ at: at + s * .20, lean: s * .114, wide: [.13, .085, .13] }))) };

// The headlamps, measured on the same photographs from three sides: a long blade that comes to a point beside the slit, rises
// along the bonnet, and runs out in a narrow tail on the wing. Its foot is level as far as the corner, where it turns up steeply.
const brow = [[.4918, .1665, .1070], [.4790, .1780, .1330], [.4600, .1875, .1520], [.4320, .1960, .1680], [.4050, .2000, .1800], [.3875, .2015, .1855], [.3680, .2025, .1895], [.3500, .2030, .1930]];
const foot = [[.4906, .1610, .1150], [.4880, .1510, .1340], [.4780, .1540, .1610], [.4606, .1590, .1820], [.4330, .1640, .1970], [.4105, .1685, .1990], [.3820, .1865, .1965], [.3570, .1940, .1960]];
// A line of light in the shape of an L, given by its outer side.
const hook = points => [points, points.map(([x, up, z], i) => [x + [.0008, .0006, 0, 0][i], up + [0, .0012, .0018, .0018][i], z - [.0024, .0020, .0006, 0][i]])];
const eye = [
  [trim, [brow, foot], 4, .0046],
  // The clear glass over it is bright along the bonnet.
  [plate, [[[.4868, .1705, .1195], [.4786, .1790, .1410], [.4600, .1885, .1606], [.4370, .1950, .1750], [.4065, .1988, .1860], [.3640, .2005, .1935]], [[.4869, .1680, .1217], [.4801, .1765, .1425], [.4664, .1838, .1609], [.4450, .1899, .1759], [.4176, .1947, .1868], [.3700, .1989, .1946]]], 1, .0062],
  [headlight, hook([[.4208, .1900, .1885], [.4335, .1810, .1910], [.4430, .1770, .1900], [.4555, .1755, .1817]]), 1, .0062],
  [headlight, hook([[.4481, .1846, .1818], [.4570, .1745, .1810], [.4630, .1735, .1757], [.4700, .1720, .1666]]), 1, .0062],
  [headlight, hook([[.4677, .1785, .1670], [.4740, .1720, .1640], [.4770, .1695, .1580], [.4810, .1700, .1500]]), 1, .0062],
  // Another goes round them outside and along the foot, and beside it the wall of the housing shines.
  [headlight, [[[.4024, .1917, .1933], [.4170, .1815, .1955], [.4310, .1722, .1960], [.4450, .1675, .1910], [.4592, .1635, .1820], [.4769, .1582, .1613], [.4870, .1545, .1355]],
    [[.4060, .1935, .1917], [.4205, .1840, .1938], [.4340, .1755, .1945], [.4465, .1708, .1893], [.4600, .1664, .1803], [.4775, .1610, .1600], [.4875, .1573, .1350]]], 1, .0062],
  [plate, [[[.3915, .1875, .1970], [.4020, .1800, .1978], [.4125, .1722, .1985]], [[.3965, .1905, .1955], [.4090, .1820, .1963], [.4215, .1735, .1970]]], 1, .0062],
];
// The slit between them hangs under the lip of the bonnet, and a bright bar parts it from each lamp.
const slit = [
  [trim, [[[.503, .1530, 0], [.501, .1530, .0650], [.497, .1575, .0870], [.493, .1655, .1040]], [[.503, .1415, 0], [.499, .1420, .0650], [.495, .1455, .0900], [.490, .1530, .1240]]], 1, .0030],
  [plate, [[[.492, .1662, .1035], [.489, .1548, .1210]], [[.492, .1650, .1092], [.489, .1535, .1300]]], 1, .0060],
];

// Length, breadth, height and wheelbase of the GR Yaris are 3995, 1805, 1455 and 2560 mm, on 18 inch wheels. A short
// hatchback of three doors: its narrow cabin stands between wings that swell far out, and its roof falls toward the tail.
export default {
  stock: { arches: { front: .228, rear: .234, shaped: false }, slim: .985, wheel: tenSpokes, curves },
  axles, track: .214, beltline: .240, door: -.082,
  // It is about a quarter taller than the coupes, and so is its bonnet: the cabin goes up with them, as far as the roof lets it.
  cabinRise: .036,
  // Six straight, thick spokes of white, which run out into a flat ring, and a nut on the hub.
  wheel: { radius, rim: .785, breadth: .062, camber: { front: .08, rear: .03 }, dish: .010, hub: .24, ring: .83, bolt: .12, color: [1.5, 1.5, 1.48],
    spokes: every(6, at => at).map(at => ({ at, wide: [.215, .175, .24] })) },
  // The fenders of the kit are faces of its own, in `wideBody`.
  arches: { shaped: true },
  top: { upper: .972, drop: .010, out: [.915, .83, .68, .50, .32, .16, 0], rise: [0, .45, .78, .92, .98, 1] },
  curves: cutBack,
  // Under the edge of the bonnet lies a thin slit. The mouth is black from corner to corner: a grille above, the mesh of
  // the cooler below it, and beside that two ducts with a dark strut between them. Only the lip at the corners is painted.
  nose: { from: .405, round: .72, turns: [0, .17, .36, .50, .73, .87, 1],
    middles: [[.490, .034], [.500, .048], [.505, .104], [.504, .148], [.495, .177], [.482, .187]],
    openings: [
      { levels: [1, 2], columns: [4, 6], deep: .020, kind: trim },
      { levels: [1, 2], columns: [3, 4], deep: .026, kind: trim },
      { levels: [1, 2], columns: [1, 2], deep: .014, kind: trim },
      { levels: [2, 3], columns: [4, 6], deep: .005, kind: trim },
    ],
    // The mouth narrows toward its top, whose line runs on outward as a crease, under which the bumper steps out over the ducts.
    place: { 2: [null, null, null, null, [.4945, .1065, .1240]],
      3: [null, null, [.4665, .1360, .1800], [.4805, .1255, .1590], [.4960, .1265, .1060], [.5010, .1270, .0640], [.5025, .1270, 0]],
      4: [null, null, [.4608, .1750, .1748], [.4720, .1755, .1520]] },
    lift: (level, k) => level === 2 ? [0, .010, .014, .010, 0, 0, 0][k] : 0,
    cells: (level, k) => (level === 0 && k > 3) || (level === 1 && k > 1) ? dark : paint },
  tail: { from: -.44, round: .62, turns: [0, .18, .36, .52, .68, .84, 1],
    middles: [[-.482, .056], [-.492, .078], [-.500, .150], [-.498, .178], [-.490, .205], [-.474, .236]],
    openings: [],
    cells: level => level === 0 ? dark : paint },
  cabin: {
    belt: { at: [-.428, -.330, -.222, -.200, -.160, -.069, .04, .194, .234], up: [.236, .238, .236, .234, .232, .232, .232, .238, .243], out: [.150, .168, .176, .178, .180, .182, .181, .170, .160] },
    rail: { at: [-.372, -.300, -.212, -.192, -.152, -.0765, -.012, .024, .042], up: [.314, .330, .341, .343, .346, .351, .352, .3465, .339], out: [.124, .131, .136, .137, .139, .141, .140, .136, .131] },
    // The window of the back seat ends blunt and round.
    panes: { 2: [.264, .300], 3: [.248, .323], 4: [.242, .336], 5: [.2415, .342], 6: [.244, .343], 7: [.247, .3375] },
    screen: { bow: [.048, .022] }, rear: { bow: [-.030, -.014] }, crown: { front: .011, rear: .010, high: .002 }, glazed: [2, 3, 4, 5, 6],
  },
  lensed: true, bulbs: [0, -1],
  lamps: [{ from: [.694, .423, .583], bands: eye }, { from: [.97, .243, 0], bands: slit }],
  // Its roof runs on to the tail, and leaves no lid for a wing.
  mount: null,
  mirror: { at: [.156, .264, .199], dark: true }, plain: true, exhausts: [[[-.494, .060, -.143], .0165], [[-.494, .060, .143], .0165]],
  // It wears a wide body: fenders riveted on over the wheels, sills and a lip to go with them, a duct in the bonnet, and a
  // wing that folds down beside the window behind.
  extras({ kit, asWing, addBox, addMark, addTop, addTail, put, front, skin }) {
    // The mesh before the cooler, in lozenges.
    for (let i = 0; i <= 4; i++) for (const lean of i ? [-1, 1] : [1]) {
      const at = i * .022, wide = .0014, foot = at - lean * .011, head = at + lean * .011;
      for (const [low, high, a, b] of [[.052, .076, foot, head], [.076, .100, head, foot]]) put(plate, [[.4865, low, a - wide], [.4865, low, a + wide], [.4865, high, b + wide], [.4865, high, b - wide]], [0, .07, 0]);
    }
    for (const up of [.111, .119]) addBox(trim, [.4985, up, 0], [.006, .003, .18]);
    if (!kit) addBox(plate, [.507, .112, 0], [.003, .028, .072]);
    // The painted lip of the corners reaches out over the black one.
    if (!kit) {
      const foot = [[.419, .054, front[1][1][2] + .003], ...front[1].slice(1, 5)];
      const edge = foot.map(([x, , z], k) => [x + [0, .005, .012, .012, .005][k], [.040, .040, .037, .036, .036][k], z + [.010, .010, .008, .005, 0][k]]);
      for (let k = 1; k < 5; k++) put(paint, [foot[k - 1], foot[k], edge[k], edge[k - 1]], [.40, 0, 0], 50);
      // Under the doors the sill flares out into a blade.
      const sill = [[-.205, .214], [-.06, .205], [.10, .206], [.190, .211]];
      for (let i = 1; i < sill.length; i++) put(paint, [[sill[i - 1][0], .052, sill[i - 1][1] - .012], [sill[i][0], .052, sill[i][1] - .012], [sill[i][0], .038, sill[i][1]], [sill[i - 1][0], .038, sill[i - 1][1]]], [0, 0, 0], 51);
    }
    // The door and the window behind it meet at a black pillar.
    const post = [[.241, .1797], [.295, .1658], [.343, .1466]].map(([up, out]) => [-.069 - (up - .216) * .056, up, out]);
    for (let i = 1; i < post.length; i++) put(dark, [[-1, i - 1], [1, i - 1], [1, i], [-1, i]].map(([s, k]) => [post[k][0] + s * .007, post[k][1], post[k][2]]), [-.07, .2, 0]);
    // The roof is of bare carbon between two painted rails, with an aerial like a fin at its end.
    const along = [kit ? -.366 : -.334, -.30, -.24, -.17, -.10, -.04, .005, .029, .045];
    addTop(dark, [along.map((x, i) => [x + (i > 5 ? [.006, .014, .0185][i - 6] : 0), 0]), along.map(x => [x, .112 + .012 * Math.min(1, (x + .352) / .2) - Math.max(0, x) * .1])], 2, .0026);
    put(gear, [[-.272, .343, .004], [-.318, .333, .005], [-.316, .354, .001], [-.306, .353, .001]], [-.30, .33, 0]);
    if (kit) {
      addTop(trim, [[[.342, 0], [.341, .028], [.337, .054]], [[.318, 0], [.317, .027], [.315, .048]]], 2, .0024);
      wideBody({ put, skin, front });
    }
    // A duct in the bumper ahead of the front wheel, with two fins across.
    else for (const [top, low, x] of [[.116, .102, .434], [.098, .085, .432], [.081, .072, .430]]) addMark([[[x, top], [x - .015, top + .001]], [[x, low], [x - .014, low]]]);
    // The black of the window runs on down between the lamps, and out in a point along the shoulder.
    const rim = [[-.4735, 0], [-.4725, .070], [-.4705, .120], [-.4675, .152], [-.4620, .174]];
    addTop(dark, [rim.map(([, z]) => [-.426, z]), rim], 1, .0026);
    addTop(dark, [rim, rim.map(([x, z]) => [x - .006, z])], 1, .0026);
    addTop(dark, [[[-.470, .172], [-.450, .178], [-.430, .181], [-.400, .181], [-.350, .178]], [[-.470, .140], [-.450, .142], [-.430, .146], [-.400, .160], [-.350, .177]]], 3, .0030);
    // Each lamp is a bracket that is open toward the middle, and a line of light leads along the foot of the band from one
    // to the other.
    addTail(dark, [[[.191, .217], [.186, .2215], [.180, .2255], [.170, .2285], [.135, .231], [.100, .232], [.085, .233], [0, .2345]], [[.191, .194], [.187, .187], [.182, .181], [.174, .176], [.135, .175], [.108, .178], [.085, .198], [0, .201]]], 3, .0034);
    addTail(taillight, [[[.187, .2165], [.182, .2205], [.172, .2245], [.136, .2265], [.104, .2255]], [[.185, .2100], [.180, .2130], [.170, .2155], [.136, .2180], [.106, .2230]]], 1, .0052);
    addTail(taillight, [[[.187, .2050], [.182, .1980], [.172, .1935], [.136, .1925], [.110, .1950], [.088, .2085], [0, .2110]], [[.185, .1945], [.180, .1865], [.172, .1810], [.136, .1795], [.110, .1825], [.086, .2015], [0, .2040]]], 1, .0052);
    addTail(taillight, [[[.187, .2165], [.182, .2205], [.176, .2230]], [[.187, .1960], [.182, .1890], [.175, .1850]]], 2, .0054);
    // The gap round the hatch.
    addTail(trim, [[[.142, .176], [.136, .150], [.124, .134], [.100, .1285], [0, .1275]], [[.1395, .176], [.1335, .1515], [.122, .1365], [.099, .1312], [0, .1302]]], 1, .0020);
    addTail(reflector, [[[.188, .100], [.176, .100], [.158, .099]], [[.186, .092], [.174, .091], [.164, .090]]], 1, .0026);
    // The black part of the bumper climbs between the pipes.
    addTail(trim, [[[.172, .084], [.154, .096], [.138, .107], [.07, .109], [0, .109]], [[.172, .080], [.154, .080], [.138, .080], [.07, .080], [0, .080]]], 2, .0024);
    addBox(plate, [-.4985, .152, 0], [.004, .028, .072]);
    for (const up of [.063, .070]) addBox(plate, [-.4905, up, 0], [.003, .0022, .17]);
    // The roof ends in a spoiler that bends down at its sides. With the kit it is short and black, the gap under the wing.
    const root = [[-.362, .3320, 0], [-.360, .3300, .060], [-.355, .3225, .108], [-.360, .3155, .1285]], lip = kit ? [[-.392, .3240, 0], [-.390, .3225, .060], [-.384, .3150, .107], [-.374, .3080, .1285]]
      : [[-.436, .3170, 0], [-.433, .3155, .060], [-.424, .3095, .106], [-.404, .2930, .129]];
    for (let i = 1; i < root.length; i++) {
      const low = ([x, up, z]) => [x + .004, up - .007, z], back = ([x, up, z]) => [x + (kit ? .016 : .032), up - .018, z];
      put(kit ? gear : bare, [root[i - 1], root[i], lip[i], lip[i - 1]], [-.40, .2, 0], 52);
      put(kit ? gear : bare, [lip[i - 1], lip[i], low(lip[i]), low(lip[i - 1])], [-.3, .3, 0], 53);
      put(gear, [low(lip[i - 1]), low(lip[i]), back(lip[i]), back(lip[i - 1])], [-.42, .4, 0], 54);
    }
    if (!kit) return;
    asWing(() => {
      // A blade as broad as the roof that bows up in the middle, folds down at its ends, and runs forward from there to
      // a foot on the side of the car: its upper face, from the front edge to the back, by cuts from the middle outward.
      const cuts = [
        [[-.392, .3420, 0], [-.428, .3480, 0], [-.467, .3600, 0]],
        [[-.391, .3405, .055], [-.427, .3462, .055], [-.465, .3578, .056]],
        [[-.387, .3350, .098], [-.423, .3398, .099], [-.460, .3515, .102]],
        [[-.383, .3275, .1235], [-.418, .3315, .1255], [-.4545, .3415, .1265]],
        [[-.376, .3190, .1370], [-.411, .3220, .1395], [-.4480, .3310, .1385]],
        [[-.361, .3075, .1465], [-.394, .3080, .1490], [-.4290, .3135, .1480]],
        [[-.347, .2930, .1535], [-.376, .2910, .1555], [-.4080, .2930, .1560]],
        [[-.3415, .2760, .1590], [-.362, .2720, .1620], [-.3870, .2740, .1630]],
        [[-.3415, .2590, .1650], [-.351, .2565, .1670], [-.3640, .2560, .1675]],
      ], last = cuts.length - 1;
      const under = cuts.map((cut, i) => cut.map(([x, up, z]) => [x, up - Math.max(.0008, .0050 - Math.max(0, i - 2) * .0010), z - Math.min(.0045, Math.max(0, i - 2) * .0012)]));
      // The foot grows thick toward its end and goes into the pillar beside the window, or the wing would hang in the air.
      for (const [i, inner] of [[last - 2, [.1475, .1488, .1492]], [last - 1, [.1495, .1505, .1505]], [last, [.1510, .1500, .1480]]]) inner.forEach((z, k) => { under[i][k][2] = z; });
      put(bare, [cuts[last][0], cuts[last][2], under[last][2], under[last][0]], [-.35, .30, .155], 69);
      for (let i = 1; i <= last; i++) {
        const heart = [-.42, i < 5 ? .20 : .27, i < 5 ? .06 : .10];
        for (let k = 1; k < 3; k++) put(bare, [cuts[i - 1][k - 1], cuts[i][k - 1], cuts[i][k], cuts[i - 1][k]], heart, 60);
        put(bare, [under[i - 1][0], under[i][0], under[i][2], under[i - 1][2]], [-.42, i < 5 ? .50 : .33, i < 5 ? .06 : .30], 63);
        for (const [k, x] of [[0, -.45], [2, -.35]]) put(bare, [cuts[i - 1][k], cuts[i][k], under[i][k], under[i - 1][k]], [x, cuts[i][k][1], cuts[i][k][2] - .001], 66 + k);
      }
    });
  },
};
