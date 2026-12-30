import { mix, radians, every } from './common.mjs';
import { materials } from '../car-mesh.mjs';

const { paint, trim, dark, gear, plate, headlight, taillight, amber, bare } = materials;

// The face of the car, measured on photographs: the bumper rolls back at its upper edge to a shelf, and on the shelf stand the
// headlamps, with a slot between them under the lip of the bonnet. By level and column, as the bumper is laid out.
const visage = {
  3: [null, [.4484, .1000, .1660], [.4700, .1030, .1480], [.4890, .1040, .1120], [.4985, .1040, .0660], [.5030, .1040, 0]],
  4: [null, [.4260, .1105, .1670], [.4440, .1068, .1300], [.4650, .1085, .0920], [.4785, .1142, .0620], [.4838, .1190, 0]],
  5: [null, [.4190, .1385, .1590], [.4350, .1300, .1280], [.4530, .1275, .0940], [.4690, .1228, .0690], [.4800, .1245, 0]],
};
// The tail, measured in the same way. Seen from above its corners are wide rounds. Under the lamps a shelf rounds into a band,
// which ends in a groove. Below that it draws in to a waist, and flares out again at the foot. Over the lamps it leans forward
// and rolls into the lid.
const plan = [[-.4100, .1850], [-.4410, .1755], [-.4655, .1550], [-.4774, .1240], [-.4862, .0745], [-.4935, 0]];
// A line round the tail, from its place on the side: `out` there, `up` in the middle and at the corner, and how much
// further ahead than the plan.
const ring = (out, up, ahead, side = up) => plan.map(([x, z], k) => [x + ahead * [0, .45, .80, 1, 1, 1][k], up + (side - up) * (z / .177) ** 2, k ? z - ahead * [0, .60, .50, .20, .06, 0][k] : out]);
const lid = [[-.4100, .1815, .1745], [-.4262, .1813, .1675], [-.4450, .1865, .1460], [-.4550, .1930, .1175], [-.4614, .1988, .0745], [-.4660, .2015, 0]];
const rump = { from: -.41, round: .55, rolled: true, turns: [0, .24, .46, .66, .84, 1],
  // The number plate lies in a recess that cuts into the band.
  openings: [{ levels: [1, 2], columns: [4, 5], deep: [0, .0002, .0161, .0155], kind: paint, over: 1 }],
  middles: [[-.4855, .042], [-.4995, .055], [-.4895, .107], [-.4935, .137], [-.4835, .1485], [-.466, .2015]],
  place: [ring(.1780, .042, .008), ring(.1850, .055, -.006), ring(.1805, .107, .004), ring(.1845, .137, 0, .133), ring(.1835, .1485, .010, .1450), lid],
  // The foot of the bumper ends in an edge under the groove, and the lamps stand on the shelf.
  keen: { 1: [3], 4: [0] },
  // The lines between those levels.
  folds: { 1: [ring(.1838, .067, -.0040), ring(.1790, .083, .0055), ring(.1835, .1015, .0002)], 2: [ring(.1830, .122, .0002)],
    3: [ring(.1842, .1440, .0035, .1400)], 4: [ring(.1800, .172, .0125, .166), ring(.1770, .191, .0185, .176)] } };
const slot = { levels: [4, 5], columns: [4, 5], deep: .030, kind: trim };
// Points of the car in the picture that its headlamps are drawn on, which is taken from ahead and a little above.
const dive = radians(14), ahead = points => points.map(([x, up, z]) => [-z * 1000, -140 + ((x - .47) * Math.sin(dive) - (up - .14) * Math.cos(dive)) * 1000]);
// A round lens in the picture of a lamp, as the two lines of a band with eight corners between them.
const lens = (x, y, r) => [-1, 1].map(s => [[-1, .4], [-.4, 1], [.4, 1], [1, .4]].map(([a, b]) => [x + a * r, y + s * b * r]));
// The headlamps: from a round end on the wing they narrow along the edge of the bonnet to a point beside the slot. Inside, in
// the dark, are two round lenses, an upright bar, and a flat reflector in the narrow end.
const [low, high] = [ahead([[.4215, .1290, .1605]])[0], ahead([[.4320, .1238, .1430]])[0]];
const eyes = kit => [{ pitch: dive, scale: .001, at: { picture: [0, -140], along: .47, up: .140, across: 0 }, bands: [
  [trim, [ahead([[.4190, .1383, .1590], [.4270, .1336, .1440], [.4366, .1290, .1261], [.4480, .1276, .1050], [.4590, .1262, .0860], [.4742, .1142, .0738]]),
    ahead([[.4295, .1115, .1590], [.4350, .1105, .1440], [.4449, .1088, .1261], [.4560, .1093, .1050], [.4660, .1105, .0860], [.4742, .1126, .0736]])], 3, .0034],
  [plate, lens(...low, 7.8), 1, .0044],
  [headlight, lens(...low, 5.8), 1, .0052],
  [plate, lens(...high, 7.0), 1, .0044],
  [headlight, lens(...high, 5.0), 1, .0052],
  [plate, [ahead([[.4370, .1285, .1275], [.4378, .1283, .1240]]), ahead([[.4445, .1100, .1275], [.4455, .1100, .1240]])], 1, .0046],
  [plate, [ahead([[.4405, .1265, .1195], [.4490, .1255, .1040], [.4580, .1240, .0880], [.4645, .1195, .0815]]), ahead([[.4460, .1125, .1195], [.4560, .1122, .1040], [.4640, .1130, .0880], [.4685, .1136, .0805]])], 1, .0044],
  // The kit has a slit over each duct, which runs out to a point.
  ...kit ? [[trim, [ahead([[.4660, .0955, .1580], [.4760, .0940, .1420], [.4850, .0928, .1260], [.4905, .0920, .1140]]), ahead([[.4720, .0885, .1510], [.4785, .0862, .1380], [.4860, .0846, .1220], [.4925, .0840, .1060]])], 2, .0030]] : [],
]}];

// The axles stand as on the Mini-Z body, 90 mm apart on a length of 165, which is closer together than on the real one.
const axles = { front: .279, rear: -.270 }, arches = { front: .223, rear: .223, shaped: true }, radius = .0726;
// The wide body of the kit, measured on photographs of it. Each fender is a thin shell that hangs between two lines: the edge
// that is riveted to the car, where it stands off by its own thickness, and the arch round the wheel, almost level with the
// tire. `skin` tells how far out the car itself is. What is bolted on is `bare`: the seams of the panels do not run over it.
function wideBody({ put, skin, front }) {
  const on = ([x, up], off = .0012) => [x, up, skin(x, up) + off];
  // The faces between two lines. Those of the fenders share their light, so that only the lines themselves show.
  const between = (upper, lower, group, { id = bare, soft = false, from = [0, .05, -.05] } = {}) => {
    for (let i = 1; i < upper.length; i++) put(id, [upper[i - 1], upper[i], lower[i], lower[i - 1]], [(upper[i][0] + lower[i][0]) / 2 + from[0], (upper[i][1] + lower[i][1]) / 2 - from[1], .15 + from[2]], group, soft);
  };
  // A line on the way from one to another, a little `off` the straight one: outward where it is positive.
  const midway = (upper, lower, share, off) => upper.map((point, i) => {
    const [x, up, out] = mix(point, lower[i], share), rise = point[1] - lower[i][1], reach = lower[i][2] - point[2], long = Math.hypot(rise, reach) || 1;
    return [x, up + reach / long * off, out + rise / long * off];
  });
  // Twice as many points on a line, along a curve through them that breaks at its `corners`.
  const fine = (line, ...corners) => line.flatMap((point, i) => {
    const next = line[i + 1];
    if (!next) return [point];
    const [a, d] = [corners.includes(i) || !i ? point : line[i - 1], corners.includes(i + 1) ? next : line[i + 2] ?? next];
    return [point, point.map((value, k) => (9 * (value + next[k]) - a[k] - d[k]) / 16)];
  });
  // An edge on the car, evened out where the body turns, so that the light runs over the shell without a ripple.
  const seated = points => {
    let line = points.map(point => on(point));
    for (let pass = 0; pass < 3; pass++) line = line.map(([x, up, z], i) => [x, up, i && i < line.length - 1 ? Math.max(skin(x, up) + .0006, (line[i - 1][2] + 2 * z + line[i + 1][2]) / 4) : z]);
    return fine(line);
  };
  // The top of the shell along its riveted edge, a step out from the car.
  const step = (edge, arch, high) => edge.map((point, i) => { const [x, up] = mix(point, arch[i], .0032 / Math.hypot(arch[i][0] - point[0], arch[i][1] - point[1])); return [x, up, point[2] + (high[i] ?? high.at(-1))]; });
  const shell = (edge, arch, high, group) => {
    const rim = step(edge, arch, high), lines = [rim, midway(rim, arch, .36, -.0007), midway(rim, arch, .74, -.0009), arch];
    between(edge, rim, group, { from: [0, .02, 0] });
    for (let i = 1; i < lines.length; i++) between(lines[i - 1], lines[i], group + 1, { soft: true });
    return rim;
  };
  // The dark wall that an arch turns in toward the wheel. It starts a little nearer to the wheel than the shell.
  const wall = (line, axle) => {
    const near = line.map(([x, up, z]) => [axle + (x - axle) * .985, radius + (up - radius) * .985, z - .0008]);
    for (let i = 1; i < near.length; i++) {
      const [a, b] = [near[i - 1], near[i]], away = [a, b].map(([x, up]) => [axle + (x - axle) * 3, radius + (up - radius) * 3]);
      put(trim, [a, b, [b[0], b[1], b[2] - .058], [a[0], a[1], a[2] - .058]], [(away[0][0] + away[1][0]) / 2, (away[0][1] + away[1][1]) / 2, a[2]], 8);
    }
  };
  const arc = (axle, r, degrees, out) => [axle + Math.cos(radians(degrees)) * r, radius + Math.sin(radians(degrees)) * r, out];
  // The rivets, each a small dark head on the shell beside its edge.
  const rivet = (a, b, share) => {
    const [x, up, out] = mix(a, b, share), long = Math.hypot(b[1] - a[1], b[2] - a[2]), [u, v] = [(b[1] - a[1]) / long, (b[2] - a[2]) / long], n = [v, -u].map(value => value * (u < 0 ? 1 : -1));
    const at = angle => [x + Math.cos(angle) * .0021, up + Math.sin(angle) * .0021 * u + n[0] * .0011, out + Math.sin(angle) * .0021 * v + n[1] * .0011];
    put(gear, [0, 1, 2, 3, 4].map(k => at(k * .4 * Math.PI)), [x, up - n[0], out - n[1]], 45);
  };

  // Behind, from the tail forward: a blade that ends blunt on the corner, rises over the wheel, and runs down the back of the
  // door to a point.
  const edge = seated([[-.3920, .1643], [-.3690, .1660], [-.3400, .1683], [-.3160, .1710], [-.2940, .1741], [-.2730, .1757], [-.2500, .1747], [-.2280, .1705], [-.2070, .1640], [-.1880, .1540], [-.1710, .1405], [-.1560, .1265], [-.1420, .1095], [-.1300, .0935]]);
  const arch = fine([[-.3780, .1365, .2085], [-.3535, .1312, .2125], [-.3290, .1272, .2165], ...[[128, .0790, .2185], [112, .0780, .2205], [97, .0775, .2215], [82, .0775, .2220], [67, .0775, .2220], [53, .0780, .2215], [40, .0795, .2205], [29, .0830, .2190]].map(([degrees, r, out]) => arc(axles.rear, r, degrees, out)), [-.1770, .1062, .2130], [-.1550, .1005, .2065], [-.1330, .0950, .2005]], 2, 10);
  const rim = shell(edge, arch, [.0040, .0046], 20);
  wall(arch.slice(4, 21), axles.rear);
  // Its blunt end, and the underside of the blade.
  const tuck = fine([[-.3835, .1325], [-.3580, .1290], [-.3320, .1250]].map(point => on(point, .003)));
  put(bare, [edge[0], rim[0], arch[0], tuck[0]], [-.36, .15, .15], 23);
  between(arch.slice(0, 5), tuck, 24, { from: [0, -.05, -.02] });
  // The corner below it is a pad on the car.
  const pad = [[-.3790, .1310], [-.3710, .0970], [-.3560, .0970], [-.3310, .1240]].map(point => on(point, .0032));
  put(bare, pad, [-.36, .11, .1], 25, true);
  put(bare, [pad[0], pad[1], ...[[-.3795, .0965], [-.3890, .1310]].map(point => on(point, 0))], [-.34, .11, .15], 25, true);
  // Under the front of the blade the panel lies deeper, down to the sill, with a rim along the door. The rim slopes: a face
  // turned more ahead than aside would take the colors of the nose from a livery.
  const door = [edge.at(-1), on([-.1170, .0740]), on([-.1030, .0490])], ledge = [rim.at(-1), ...door.slice(1).map(([x, up, z]) => [x - .0092, up, z + .0056])];
  const high = [rim.at(-1), [-.1550, .0985, .2000], [-.1770, .1042, .2040], [-.1950, .1085, .2075]], low = [[ledge[2][0], .0490, ledge[2][2]], [-.1350, .0490, .2020], [-.1600, .0490, .2050], [-.1885, .0490, .2085]];
  put(bare, [door[1], ledge[1], ledge[0], door[0]], [-.13, .08, .1], 27);
  between(door.slice(1), ledge.slice(1), 27, { from: [0, 0, -.05] });
  const waist = [ledge[1], [-.1440, .0740, .2005], [-.1660, .0760, .2040], [-.1905, .0800, .2080]];
  between(high, waist, 28);
  between(waist, low, 28);
  between([high[3], waist[3], low[3]], [high[3], waist[3], low[3]].map(([x, up]) => [x, up, .160]), 38, { id: trim, from: [.1, 0, .05] });
  between([26, 24, 22, 20].map(i => arch[i]), high, 29, { from: [0, -.05, -.02] });

  // In front, from the door forward: it begins as a wedge that lies on the panel behind the wheel, bows over the wheel, and
  // goes on below the lamp as the corner of the bumper.
  const seam = seated([[.1571, .1591], [.1720, .1570], [.1860, .1560], [.2010, .1568], [.2170, .1592], [.2350, .1618], [.2553, .1638], [.2760, .1644], [.2965, .1628], [.3160, .1583], [.3350, .1516], [.3530, .1412], [.3700, .1285], [.3850, .1160], [.3960, .1020], [.4060, .0878]]);
  const hoop = [[.1620, .1475, .2085], [.1800, .1430, .2130], [.1980, .1385, .2170], [.2130, .1345, .2200], ...[[131, .0805, .2215], [117, .0785, .2225], [103, .0775, .2230], [90, .0775, .2230], [77, .0775, .2230], [65, .0775, .2230], [53, .0780, .2228], [42, .0790, .2225], [32, .0800, .2220], [22, .0815, .2212], [11, .0850, .2200]].map(([degrees, r, out]) => arc(axles.front, r, degrees, out))];
  hoop.splice(4, 0, arc(axles.front, .0815, 139, .2210));
  const bow = fine(hoop, 4);
  const brow = shell(seam, bow, [...Array(26).fill(.0050), .0055, .0062, .0072, .0088, .0115], 30);
  wall(bow.slice(8), axles.front);
  // The wedge turns under toward the door.
  const under = hoop.slice(0, 5).map(([x, up, z], i) => [x + .0015, up - [.0110, .0105, .0100, .0080, .0004][i], z - [.0060, .0060, .0060, .0050, .0010][i]]);
  between(hoop.slice(0, 5), under, 33);
  put(bare, [seam[0], brow[0], bow[0], under[0], on([.1610, .1360])], [.20, .15, .15], 34);
  between(under, under.map(([x, up, z]) => [x, up + .001, z - .014]), 35, { id: trim, from: [0, -.05, 0] });
  // The panel behind the wheel, with a rim along the door.
  const back = [[.1640, .1370], [.1620, .1176], [.1585, .0930], [.1505, .0730], [.1420, .0480]].map(point => on(point)), post = back.map(([x, up, z]) => [x + .0100, up, z + .0062]);
  const inner = [[.2130, .1290, .2110], [.2060, .1130, .2105], [.1995, .0960, .2095], [.1960, .0780, .2085], [.1890, .0480, .2080]];
  between(back, post, 36, { from: [0, 0, -.05] });
  between(post, inner, 37);
  put(trim, [inner[0], inner[1], [inner[1][0], inner[1][1], .16], [inner[0][0], inner[0][1], .16]], [.10, .16, .19], 38);
  between(inner, inner.map(([x, up]) => [x - .002, up, .160]), 38, { id: trim, from: [-.1, 0, .05] });
  // A dark line parts the fender from the bumper.
  between([brow[26], bow[26]].map(([x, up, z]) => [x, up + .0007, z + .0009]), [brow[26], bow[26]].map(([x, up, z]) => [x + .0006, up - .0009, z + .0009]), 39, { id: trim });
  // Below that corner the bumper steps in, and stands on the lip as a post between the wheel and the ducts.
  const [heel, head] = [1, 2].map(level => [1, 2].map(k => front[level][k]).map(([x, up, z]) => [x + .0012, up, z + .0018]));
  const foot = [[.3655, .0875, .2110], [.3850, .0875, .2030], [.4060, .0875, .1910], ...head], base = [[.3700, .0400, .2120], [.3900, .0410, .2040], [.4120, .0420, .1930], ...heel];
  between([bow.at(-1), mix(bow.at(-1), brow.at(-1), .5), brow.at(-1)], foot, 40, { from: [0, -.05, -.02] });
  between(foot, base, 41);
  put(bare, [seam.at(-1), brow.at(-1), foot[2]], [.38, .09, .12], 42);
  put(trim, [foot[0], base[0], [base[0][0], base[0][1], .15], [foot[0][0], foot[0][1], .15]], [.45, .06, .19], 38);

  // The sill: a rail along the door that leans out from under it, a block at either end before the wheel, and a black board below.
  const crown = [[-.1805, .0665], [-.1323, .0655], [-.1090, .0500], [.1540, .0480], [.1735, .0588], [.1845, .0590]].map(([x, up]) => [x, up, skin(x, up) + (up > .055 ? .010 : .001)]);
  const edgeOf = crown.map(([x, up], i) => [x, up - .0050, [.2115, .2110, .2100, .2100, .2110, .2115][i]]);
  between(crown, edgeOf, 50, { from: [0, .03, 0] });
  const keel = [[-.1300, .0330, .2110], [.1690, .0320, .2110]];
  put(bare, [edgeOf[1], edgeOf[2], keel[0]], [-.12, .04, .1], 51);
  put(bare, [edgeOf[2], edgeOf[3], keel[1], keel[0]], [0, .04, .1], 51);
  put(bare, [edgeOf[3], edgeOf[4], keel[1]], [.16, .04, .1], 51);
  // The blocks are cut round toward the wheels.
  const blocks = [[edgeOf[0], edgeOf[1], keel[0], [-.1300, .0175, .2135], [-.1890, .0205, .2145], [-.1825, .0420, .2125]], [edgeOf[5], edgeOf[4], keel[1], [.1735, .0170, .2135], [.1895, .0175, .2140], [.1870, .0390, .2125]]];
  blocks.forEach((block, i) => {
    put(bare, block, [i ? .18 : -.15, .04, .1], 51);
    const way = i ? 1 : -1, id = i ? trim : bare, [a, , , d, e, f] = block;
    for (const [p, q] of [[a, f], [f, e]]) put(id, [p, q, [q[0], q[1], .185], [p[0], p[1], .185]], [p[0] - way * .1, p[1], .20], 52);
    put(id, [a, crown[i ? 5 : 0], [a[0], a[1], .185]], [a[0] - way * .1, a[1], .20], 52);
    put(gear, [d, block[2], [d[0], .0330, .185], [d[0], d[1], .185]], [d[0] + way * .1, .03, .20], 53);
  });
  const board = [[-.1300, .0330, .2085], [.1720, .0330, .2085]], skid = [[-.1300, .0270, .2125], [.1720, .0270, .2125]];
  between(board, skid, 54, { id: gear, from: [0, .03, 0] });
  between(skid, skid.map(([x, , z]) => [x, .0185, z]), 55, { id: gear });

  for (const i of [2, 10, 16, 22, 26]) rivet(rim[i], arch[i], .10);
  for (const i of [7, 13, 19, 25]) rivet(brow[i], bow[i], .14);
  for (const x of [-.105, -.058, -.011, .035, .082, .129]) { const t = (x + .109) / .263; rivet(mix(crown[2], crown[3], t), mix(edgeOf[2], edgeOf[3], t), .45); }
  for (const x of [-.170, -.140]) { const t = (x + .1805) / .0482; rivet(mix(crown[0], crown[1], t), mix(edgeOf[0], edgeOf[1], t), .45); }

  // The lip: a ledge of paint round the foot of the bumper whose rim stands upright, over a black board that reaches out a
  // little further and rises beside the wheel. In the middle, under the mouth, the board comes up over the paint.
  const round = front[1].slice(1), roots = [[.3700, .0440, .2060], [.3930, .0480, .1960], ...round.map(([x, up, z]) => [x + .0008, up + .0012, z && z + .0008])];
  // The outline of the board, seen from above: it keeps behind the bumper over it, so that the bumper is the tip of the car.
  const plank = [[.3710, .2255], [.3965, .2190], [.4440, .1915], [.4735, .1592], [.4935, .1160], [.4995, .0805], [.5012, 0]].map(([x, z], k) => [x, k ? .0245 : .0300, z]);
  const inward = far => plank.map(([x, , z], k) => { const turn = Math.atan2(z, x - .33); return [x - Math.cos(turn) * far[k], z - Math.sin(turn) * far[k]]; });
  const top = inward([.0098, .0095, .0092, .0082, .0070, .0064, .0062]).map(([x, z], k) => [x, [.0400, .0415, .0385, .0370, .0360, .0355, .0355][k], z]);
  const bottom = inward([.0085, .0083, .0080, .0070, .0058, .0052, .0050]).map(([x, z], k) => [x, plank[k][1], z]);
  between(roots, top, 60, { from: [0, .3, -.1] });
  for (let k = 1; k < top.length; k++) {
    put(bare, [top[k - 1], top[k], bottom[k], bottom[k - 1]], [.38, .03, 0], 61);
    put(gear, [bottom[k - 1], bottom[k], plank[k], plank[k - 1]], [.42, -.4, 0], 62);
    put(gear, [plank[k - 1], plank[k], [plank[k][0], .0165, plank[k][2]], [plank[k - 1][0], .0165, plank[k - 1][2]]], [.38, .02, 0], 63);
  }
  const [side, middle] = [top[5], top[6]].map(([x, , z]) => [x + .0022, z]), bend = mix([bottom[5][0], .0245, bottom[5][2]], [bottom[4][0], .0245, bottom[4][2]], .22);
  put(gear, [[side[0], .0325, side[1]], [middle[0], .0325, 0], [middle[0], .0240, 0], [side[0], .0240, side[1]], [bend[0] + .0022, .0240, bend[2]]], [.38, .03, 0], 63);
  put(bare, [roots[0], top[0], bottom[0]], [.42, .03, .15], 64);
  // The end of the board is a small fin.
  const fin = [[.3655, .0325, .2266], [.3870, .0320, .2228], [.3990, .0165, .2192], [.3655, .0165, .2266]];
  put(gear, fin, [.38, .02, .15], 65);
  put(gear, fin.map(([x, up, z]) => [x, up, z - .001]), [.38, .02, .30], 66);

  // Behind the rear wheel a black strake follows the cut of the bumper and turns in below it.
  const hem = [[-.3707, .0963], [-.3745, .0842], [-.3800, .0689], [-.3888, .0583], [-.4000, .0490], [-.4110, .0465], [-.4510, .0465], [-.4600, .0350]].map(point => on(point, .0030));
  const flank = [[-.3530, .0970, .2050], [-.3530, .0820, .2060], [-.3540, .0660, .2070], [-.3570, .0500, .2080], [-.3640, .0315, .2090], [-.3950, .0330, .1990], [-.4300, .0345, .1880], [-.4600, .0345, .1740]].map((point, i) => mix(hem[i], point, [1, .85, .70, .60, .55, .50, .60, 1][i]));
  between(hem, flank, 70, { id: trim, soft: true });
  between(hem, hem.map(([x, up, z]) => [x - .0030, up + .0015, z - .0050]), 71, { id: trim, from: [-.02, -.02, 0] });
}

const wing = { along: -.462, up: .274, breadth: .408, stand: .072, chord: .074, plates: 2.6, small: .62 };
export default {
  stock: { arches: { front: .198, rear: .200, shaped: false },
    // The bumper of the works has a smaller mouth, and a round fog lamp in a pocket on either side of it.
    nose: { from: .41, round: .62, lip: { reach: .002 }, canards: [], turns: [0, .16, .40, .68, .80, 1],
      middles: [[.488, .034], [.498, .052], [.501, .090], [.503, .104], [.4905, .1145], [.480, .1245]], place: visage, shelf: 3,
      openings: [slot,
        { levels: [1, 2], columns: [4, 5], deep: .026, kind: trim },
        { levels: [1, 2], columns: [2, 3], deep: .012, kind: trim },
      ],
      lift: (level, k) => level === 1 ? [0, 0, .004, 0, .008, 0][k] : level === 2 ? [0, 0, -.004, 0, -.002, 0][k] : 0 },
    exhausts: [-.086, -.108].map(z => [[-.503, .046, z], .0100]), lamps: eyes(false), bulbs: [0, -1] },
  // The bonnet parts from the wings along these lines, down to the headlamps.
  hood: [[.215, .150], [.260, .166], [.310, .1695], [.360, .1655], [.390, .1616], [.418, .1580]],
  axles, track: .190, beltline: .212,
  wheel: { radius, rim: .725, breadth: .060, camber: { front: .10, rear: .035 }, dish: .014,
    spokes: every(6, at => ({ at, wide: [.36, .25, .33] })) },
  arches, plain: true,
  curves: {
    half: [[-.41, .185], [-.34, .192], [-.2, .191], [0, .190], [.2, .191], [.33, .189], [.41, .180]],
    crest: [[-.41, .187], [-.36, .201], [-.2, .204], [0, .196], [.15, .189], [.26, .182], [.33, .163], [.41, .142]],
    deck: [[-.41, .2095], [-.36, .2140], [-.2, .208], [0, .198], [.17, .194], [.28, .188], [.36, .178], [.41, .1665]],
    line: [[-.41, .140], [-.33, .155], [-.2, .160], [0, .152], [.2, .142], [.33, .125], [.41, .102]],
    sill: [[-.41, .050], [-.3, .042], [0, .034], [.3, .034], [.41, .036]],
    stations: [-.13, -.06, .02, .10, .165, .235],
  },
  // The bumper of the kit: a mouth for the cooler, and a deep duct on either side of it. Its foot draws in over the lip.
  nose: { from: .41, round: .62, lip: { reach: .002 }, turns: [0, .16, .38, .66, .81, 1],
    middles: [[.484, .036], [.4910, .046], [.5015, .0785], [.503, .104], [.4905, .1145], [.480, .1245]], place: visage, shelf: 3,
    openings: [slot,
      { levels: [1, 2], columns: [4, 5], deep: .030, kind: trim },
      { levels: [1, 2], columns: [2, 3], deep: .022, kind: trim },
    ],
    // The mouth is a trapeze, and the ducts beside it rise toward the corners.
    lift: (level, k) => level === 1 ? [0, .003, .0060, .0045, 0, 0][k] : level === 2 ? [0, 0, -.004, -.008, 0, 0][k] : 0 },
  // The kit leaves the tail as it is.
  tail: rump,
  cabin: {
    belt: { at: [-.345, -.235, -.138, -.122, .02, .150, .188], up: [.206, .204, .200, .199, .194, .190, .189], out: [.146, .164, .170, .170, .171, .168, .158] },
    rail: { at: [-.190, -.158, -.122, -.108, -.045, .012, .030], up: [.263, .270, .275, .276, .277, .270, .264], out: [.122, .127, .130, .131, .131, .129, .125] },
    screen: { bow: [.030, .016] }, rear: { bow: [-.022, -.012] }, crown: { front: .012, rear: .010, high: .002 }, glazed: [1, 3, 4],
  },
  // The lid falls away behind this, and to its sides: what lies or stands on it ends short of the tail lamps.
  mount: { along: -.442, ground: [-.449, 1], broad: .91, lip: .67, legs: .134 },
  mirror: { at: [.118, .206, .200] }, exhausts: [[[-.507, .050, -.100], .0140]],
  lensed: true,
  lamps: eyes(true), bulbs: [.0125, .0075],
  wing,
  extras({ kit, asWing, addBox, addMark, addTail, addSide, face, put, front, skin, deck }) {
    // The tail lamps lie round the corners and run down to a point toward the middle: a bar over the red lamp, and the reversing lamp in the point.
    addTail(trim, [[[.167, .1777], [.155, .1811], [.140, .1805], [.122, .1755], [.102, .1660], [.086, .1560], [.074, .1475]], [[.170, .1475], [.155, .1475], [.140, .1482], [.122, .1490], [.102, .1495], [.086, .1495], [.074, .1487]]], 3, .0026);
    addSide(trim, [[[-.4345, .1791], [-.4285, .1779], [-.4245, .1753], [-.4215, .1707]], [[-.4380, .1475], [-.4330, .1475], [-.4290, .1483], [-.4255, .1510]]], 3, .0026);
    const upper = kit ? plate : amber;
    addTail(upper, [[[.165, .1750], [.155, .1772], [.140, .1765], [.126, .1725]], [[.168, .1655], [.155, .1655], [.140, .1650], [.120, .1650]]], 2, .0050);
    addSide(upper, [[[-.4352, .1756], [-.4290, .1742], [-.4247, .1700]], [[-.4372, .1655], [-.4310, .1655], [-.4258, .1655]]], 2, .0050);
    addTail(taillight, [[[.168, .1620], [.155, .1620], [.140, .1618], [.116, .1615]], [[.170, .1508], [.155, .1508], [.140, .1514], [.112, .1524]]], 2, .0042);
    addSide(taillight, [[[-.4376, .1620], [-.4310, .1620], [-.4262, .1620]], [[-.4386, .1508], [-.4325, .1510], [-.4278, .1530]]], 2, .0042);
    addTail(plate, [[[.108, .1650], [.098, .1600], [.087, .1530]], [[.106, .1524], [.098, .1525], [.087, .1520]]], 1, .0042);
    // The headlamps end on the wings.
    addSide(trim, [[[.4205, .1372], [.4165, .1384], [.4040, .1360], [.3950, .1322]], [[.4310, .1114], [.4230, .1128], [.4080, .1168], [.3950, .1268]]], 3, .0034);
    if (!kit) {
      addBox(plate, [-.4895, .087, 0], [.004, .031, .070], { pitch: -.37 });
      addBox(plate, [.5035, .078, 0], [.003, .030, .068]);
      // The fog lamps, in their rings.
      for (const [id, r, x] of [[plate, .0145, .4745], [headlight, .0110, .4760]]) put(id, Array.from({ length: 10 }, (_, i) => [x - Math.cos(i * Math.PI / 5) * r * .42, .072 + Math.sin(i * Math.PI / 5) * r, .137 + Math.cos(i * Math.PI / 5) * r]), [0, .07, .1]);
      // The seams of the bumper and of the sill, and the indicator in the wing.
      addTail(trim, [.0008, -.0008].map(up => [.171, .163, .150, .130, .110, .092, .0775].map(z => [z, .088 + up])), 1, .0022);
      addSide(trim, [[[-.180, .066], [-.09, .064], [.06, .064], [.180, .066]], [[-.180, .0645], [-.09, .0625], [.06, .0625], [.180, .0645]]], 1, .0014);
      addSide(amber, [[[.187, .124], [.171, .124]], [[.187, .115], [.171, .115]]], 1, .0024);
      return;
    }
    addBox(plate, [-.4895, .087, 0], [.004, .031, .070], { pitch: -.37 });
    // The skirt is cut out round the pipe.
    for (const [low, high, a, b] of [[[.0415, -.4765], [.0550, -.4905], .021, .020], [[.0550, -.4905], [.0665, -.4885], .020, .014]]) {
      face(trim, [[low, -a], [low, a], [high, b], [high, -b]].map(([[up, x], z]) => [x + z * -.2, up, -.100 + z]), [0, .06, -.1]);
    }
    // The cooler behind the wide mouth of the bumper, and two ducts that let the heat out of the bonnet.
    for (const up of [.0515, .0585, .0655, .0725]) put(plate, [[.476, up, 0], [.476, up, .078], [.476, up + .0055, .078], [.476, up + .0055, 0]], [.4, up, 0]);
    for (const x of [.250, .268, .286]) {
      // Each slat rises toward the windscreen and is open there.
      const [low, high] = [x + .006, x - .005].map((at, k) => [.034, .090].map(z => [at, deck(at) + .0008 + k * .0030, z])), foot = high.map(([a, b, z]) => [a, b - .005, z]);
      put(trim, [low[0], low[1], high[1], high[0]], [x, .1, .06]);
      put(trim, [high[0], high[1], foot[1], foot[0]], [x + .1, .19, .06], 1);
    }
    wideBody({ put, skin, front });
    // The wing stands on plates that spread toward the boot.
    // Their feet are on the level part of the lid, ahead of its edge.
    const { along, up, stand } = wing;
    asWing(() => {
      for (const s of [-1, 1]) {
        const z = s * stand, plateOf = [[-.412, .2045], [-.452, .1985], [along - .010, up - .004], [along + .016, up - .002]];
        for (const side of [-1, 1]) face(gear, plateOf.map(([x, y]) => [x, y, z + side * .003]), [along, up - .04, z]);
        addBox(plate, [-.431, .2037, z], [.046, .006, .016], { pitch: .12 });
      }
    });
  },
};
