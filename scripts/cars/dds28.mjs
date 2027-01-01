import { mix, radians, every } from './common.mjs';
import { curve, materials } from '../car-mesh.mjs';
import { skinOf } from './evo6.mjs';

const { paint, trim, gear, plate, headlight, taillight, tire, bare } = materials;

// A body of DDLABO's own, and no car from a works. The wide one is measured on three drawings, from ahead, from behind and from the
// side, and how things lie seen from above is judged from these. Of the narrow one there is no drawing: it is the same body without what is bolted on.
const axles = { front: .254, rear: -.276 }, radius = .0735;
const curves = {
  half: [[-.383, .190], [-.33, .194], [-.276, .195], [-.20, .191], [-.10, .188], [0, .187], [.12, .188], [.20, .191], [.254, .194], [.32, .194], [.372, .184]],
  crest: [[-.383, .1810], [-.33, .1860], [-.25, .1890], [-.15, .1860], [0, .1775], [.10, .1745], [.17, .1725], [.254, .1700], [.30, .1630], [.34, .1490], [.372, .1340]],
  deck: [[-.383, .1905], [-.34, .1935], [-.20, .1950], [0, .1860], [.14, .1840], [.19, .1850], [.286, .1795], [.32, .1755], [.345, .1690], [.372, .1605]],
  line: [[-.383, .140], [-.30, .158], [-.157, .163], [0, .151], [.128, .139], [.254, .130], [.372, .106]],
  sill: [[-.383, .048], [-.28, .040], [0, .034], [.28, .032], [.372, .028]],
  stations: [-.150, -.075, 0, .075, .140, .205, .216, .2275, .300, .320, .340],
};

// The side between the wheels. From behind the front wheel a crease rises along the door, through its handle, to the rear fender. Low on
// the door lies a narrow ledge that rises the same way, and under it the door turns in toward the sill. What stands here is how high
// each line is at the front edge of the door and at its rear one, and how far out, as a share of how wide the car is there.
const doorEdges = [.1232, -.1408], doorLines = [[.0512, .0560, .962], [.0637, .0850, .991], [.0701, .0867, .972], [.1280, .1480, .984], [.1418, .1620, 1.006]];
const flank = ({ section, kit }) => {
  // Without the wide fenders over its ends, what the door is folded into runs out gently as far as the wheels.
  const reach = radius * 1.13 + .0005, ends = [axles.rear + reach, axles.front - reach], places = kit ? [-.150, -.1425, -.075, 0, .1245, .1325] : [-.1425, -.075, 0, .1245], stations = [ends[0], ...curves.stations.filter(x => x > ends[0] && x < ends[1]), ends[1]];
  // The shoulder runs straight from station to station, as what lies over it does.
  const top = x => { const i = stations.findIndex(at => at >= x), [a, b] = [stations[i - 1], stations[i]]; return mix(section(a)[5], section(b)[5], (x - a) / (b - a)); };
  const plain = x => { const [foot, low, belly, mark, high, edge] = section(x); return [foot, low, mix(low, belly, .4), mix(low, belly, .7), mix(belly, mark, .6), mark, high, edge]; };
  const column = x => {
    const t = (doorEdges[0] - x) / (doorEdges[0] - doorEdges[1]), rows = section(x), lines = doorLines.map(([ahead, behind, out]) => [ahead + (behind - ahead) * t, out * rows[3][1]]);
    return [rows[0], ...lines, mix(lines.at(-1), rows[4], .6), top(x)];
  };
  return { columns: [ends[0], ...places, ends[1]].map(x => [x, x > doorEdges[1] - .002 && x < .125 ? column(x) : ends.includes(x) ? plain(x) : [...plain(x).slice(0, 7), top(x)]]),
    // The light breaks at the ledge, above it and below, and at the crease.
    parted: k => k === 2 || k === 3 || k === 5, face: (k, x) => ({ id: !kit ? paint : x > .1325 && k < 6 ? null : x < -.150 ? bare : paint, group: k < 3 ? 41 : k === 3 ? 42 : k < 6 ? 43 : 3, soft: true }) };
};

// The face, by level and column. The bonnet ends in a lip that juts out over a slot from lamp to lamp. A broad beak runs across under the
// lamps, and leans forward as it goes down. Under it the bumper stands back, with the mouth and a duct on either side in it; from the
// ducts on it turns round flat to the wheels, its edge there farther ahead the higher it is. Its foot is a ledge before all of them.
const face = {
  0: [null, [.3970, .0240, .1865], [.4340, .0240, .1545], [.4610, .0240, .0945], [.4690, .0295, .0860], [.4755, .0285, 0]],
  1: [null, [.3920, .0455, .1790], [.4127, .0449, .1682], [.4430, .0440, .0965], [.4463, .0475, .0870], [.4500, .0455, 0]],
  2: [null, [.3980, .0900, .1700], [.4235, .0865, .1560], [.4455, .0810, .0745], [.4480, .0795, .0680], [.4530, .0790, 0]],
  3: [null, [.3960, .1040, .1700], [.4195, .1018, .1530], [.4425, .0990, .1170], [.4605, .0975, .0760], [.4680, .0970, 0]],
  4: [null, [.3850, .1085, .1640], [.4090, .1055, .1430], [.4290, .1035, .1130], [.4435, .1022, .0800], [.4500, .1010, 0]],
  5: [null, [.3880, .1272, .1600], [.4150, .1262, .1430], [.4350, .1250, .1120], [.4460, .1246, .0800], [.4550, .1255, 0]],
};
const noseFoot = [[.372, .0350, .1830], [.3960, .0350, .1850], [.4333, .0352, .1538], [.4600, .0330, .0935], [.4690, .0375, .0860], [.4755, .0360, 0]];
const beakFoot = [[.372, .0980, .1830], [.3975, .0925, .1715], [.4215, .0897, .1535], [.4450, .0857, .1180], [.4632, .0833, .0762], [.4710, .0815, 0]];
// The underside of the lip, back to where the lamps stand.
const lipRoot = [[.372, .1290, .1700], ...face[5].slice(1)].map(([x, up, z], k) => k ? [x - .0085, up - .0022, z && z - .0040] : [x, up, z]);
// The tail has wide round corners seen from above. Its bumper stands out as a shelf under the panel with the lamps, and frames a
// dark diffuser, whose ends lean outward as they go down.
const rump = {
  0: [null, [-.4180, .0470, .1900], [-.4480, .0450, .1740], [-.4700, .0470, .1300], [-.4770, .0470, .0620], [-.4790, .0470, 0]],
  1: [null, [-.4260, .0780, .2000], [-.4640, .0900, .1620], [-.4860, .0990, .1300], [-.4970, .1000, .0620], [-.4990, .1000, 0]],
  2: [null, [-.4300, .1095, .2010], [-.4660, .1095, .1800], [-.4885, .1095, .1360], [-.5000, .1095, .0660], [-.5020, .1095, 0]],
  3: [null, [-.4280, .1370, .1970], [-.4630, .1370, .1760], [-.4845, .1380, .1360], [-.4960, .1385, .0660], [-.4985, .1385, 0]],
  4: [null, [-.4260, .1480, .1810], [-.4530, .1480, .1590], [-.4680, .1480, .1230], [-.4760, .1480, .0660], [-.4790, .1480, 0]],
  5: [null, [-.4200, .1800, .1710], [-.4510, .1845, .1490], [-.4710, .1890, .1190], [-.4840, .1915, .0660], [-.4870, .1925, 0]],
};

// On the narrow car the corners of both bumpers stand out less beside the wheels.
const narrowFace = { ...face, 0: face[0].map((point, k) => k === 1 ? [point[0], point[1], .1805] : point) };
const narrowFoot = noseFoot.map((point, k) => k === 1 ? [point[0], point[1], .1800] : point);
const narrowRump = Object.fromEntries(Object.entries(rump).map(([level, line]) => [level, level > 3 ? line : line.map((point, k) => point && [point[0], point[1], point[2] * [1, .950, .975, 1, 1, 1][k]])]));

const arc = (axle, r, degrees, out) => [axle + Math.cos(radians(degrees)) * r, radius + Math.sin(radians(degrees)) * r, out];
// Twice as many points on a line, along a curve through them that breaks at its `corners`.
const fine = (line, ...corners) => line.flatMap((point, i) => {
  const next = line[i + 1];
  if (!next) return [point];
  const [a, d] = [corners.includes(i) || !i ? point : line[i - 1], corners.includes(i + 1) ? next : line[i + 2] ?? next];
  return [point, point.map((value, k) => (9 * (value + next[k]) - a[k] - d[k]) / 16)];
});

// A strip of faces from one line to another.
const stripOf = put => (upper, lower, group, { id = bare, soft = false, heart } = {}) => {
  for (let i = 1; i < upper.length; i++) put(id, [upper[i - 1], upper[i], lower[i], lower[i - 1]], heart ?? [(upper[i][0] + lower[i][0]) / 2, (upper[i][1] + lower[i][1]) / 2 - .05, .08], group, soft);
};

// The side of the front bumper: a flat face from a line beside the wheel as far as the ducts. It is painted, for the logos keep to paint.
// Under them it runs on into the foot of the bumper. Over a crease it leans in under the beak, as far back as `inward`.
function bumperSide({ put }, flange, { inward = [], foot = [face[1], noseFoot, face[0]] } = {}) {
  const between = stripOf(put), corner = [.4265, .0789, .1610], high = face[2][2], low = face[1][2];
  const cheek = [corner, mix(low, corner, .70), mix(low, corner, .36), low];
  between(flange.slice(0, 4), cheek, 37, { id: paint, heart: [.36, .07, .05] });
  between([flange[3], mix(flange[3], flange[4], .5), flange[4]], foot.map(line => mix(line[1], line[2], .03)), 37, { heart: [.36, .03, .05] });
  put(bare, [flange[3], low, face[1][1]], [.38, .04, .05], 37);
  // The corner of the duct is cut off there.
  const [, wing, outer] = beakFoot.map(([x, up, z]) => [x, up + .0012, z]);
  put(bare, [flange[0], corner, outer, wing, ...inward], [.36, .05, .05], 38);
  put(bare, [corner, high, low], [.38, .07, .1], 39);
  put(bare, [corner, outer, mix(high, face[2][3], .16)], [.38, .07, .1], 38);
}

// Without the kit the side of the bumper begins where the body ends, and the wings swell over the wheels in one piece with it.
function narrowBody({ put, look, skin, section }) {
  // A wing stands a little off the skin at the wheel, and comes back to it on all sides.
  const { at, way } = skinOf({ skin, section }), edge = radius * 1.07, swell = .0070, rings = [0, .2, .45, .72, 1];
  // Behind it is as far as the bumper.
  const reachOf = axle => axle > 0 ? .036 : .028;
  const wing = (axle, x, up) => { const t = Math.min(1, Math.max(0, (Math.hypot(x - axle, up - radius) - edge) / reachOf(axle))), n = way(x, up); return at(x, up).map((value, k) => value + n[k] * (.0010 + swell * (1 - t) ** 2 * (1 + 2 * t))); };
  // A place on a ring round the wheel, which ends at the foot of the body.
  const round = (axle, angle, r) => {
    const x = axle + Math.cos(angle) * r, up = radius + Math.sin(angle) * r, foot = section(x)[0][0];
    return up > foot ? [x, up] : [axle + Math.sign(Math.cos(angle)) * Math.sqrt(r ** 2 - (radius - foot) ** 2), foot];
  };
  for (const axle of [axles.front, axles.rear]) {
    const rows = Array.from({ length: 23 }, (_, i) => {
      const angle = radians(-27 + 234 * i / 22), line = rings.map(t => {
        const r = edge + reachOf(axle) * t, [x, up] = round(axle, angle, r), point = wing(axle, x, up), d = .012;
        const [ahead, behind, over, under] = [[x + d, up], [x - d, up], [x, up + d], [x, Math.max(up - d, section(x)[0][0])]].map(place => wing(axle, ...place)), u = ahead.map((v, k) => v - behind[k]), w = over.map((v, k) => v - under[k]);
        look(90, point, [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]);
        return point;
      }), [x, up, z] = line[0], near = [axle + (x - axle) * .99, radius + (up - radius) * .99, z - .0010];
      return [[near[0], near[1], near[2] - .055], near, ...line];
    });
    // At the foot of the body two rows run together: their points are one there.
    for (let i = 1; i < rows.length; i++) rows[i] = rows[i].map((point, k) => Math.hypot(...point.map((value, m) => value - rows[i - 1][k][m])) < .0012 ? rows[i - 1][k] : point);
    for (let i = 1; i < rows.length; i++) for (let k = 1; k < rows[i].length; k++) {
      const [x, up] = rows[i][1], heart = k < 2 ? [axle + (x - axle) * 3, radius + (up - radius) * 3, .2] : [axle, radius * .6, 0];
      const corners = [rows[i - 1][k - 1], rows[i][k - 1], rows[i][k], rows[i - 1][k]].filter((point, n, ring) => point !== ring[(n + 1) % 4]);
      if (corners.length > 2) put(k < 2 ? trim : bare, corners, heart, k < 2 ? 8 : k < 3 ? 89 : 90);
    }
  }

  const [base, low, belly, mark] = section(.372), beside = up => [.372, up, mix(belly, mark, (up - belly[0]) / (mark[0] - belly[0]))[1]];
  bumperSide({ put }, [beside(beakFoot[0][1]), beside(.0860), ...[belly, low, base].map(([up, z]) => [.372, up, z])], { foot: [face[1], narrowFoot, narrowFace[0]] });
}

// The wide fenders and the sills. Each fender hangs between a line on the car and the arch over its wheel, which ends in a flat rim.
function wideBody({ put, skin }) {
  const on = ([x, up], off = .0012) => [x, up, skin(x, up) + off];
  const between = stripOf(put);
  const midway = (upper, lower, share, off) => upper.map((point, i) => { const [x, up, out] = mix(point, lower[i], share); return [x, up + off * .5, out + off]; });
  // The dark wall that an arch turns in toward the wheel.
  const wall = (line, axle) => {
    const near = line.map(([x, up, z]) => [axle + (x - axle) * .985, radius + (up - radius) * .985, z - .0008]);
    for (let i = 1; i < near.length; i++) {
      const [a, b] = [near[i - 1], near[i]], away = [a, b].map(([x, up]) => [axle + (x - axle) * 3, radius + (up - radius) * 3]);
      put(trim, [a, b, [b[0], b[1], b[2] - .058], [a[0], a[1], a[2] - .058]], [(away[0][0] + away[1][0]) / 2, (away[0][1] + away[1][1]) / 2, a[2]], 8);
    }
  };
  // A rim of even breadth along an arch, and the line where the fender meets it. The rim leans in under that line, which is an edge.
  const rimOf = (arch, axle, wide, lean) => arch.map(([x, up, z]) => { const long = Math.hypot(x - axle, up - radius); return [x + (x - axle) / long * wide, up + (up - radius) / long * wide, z + lean]; });
  // The edge of a fender turns in to the car, which is not as round as the line on it.
  const tuck = (line, group, deep = .0070) => between(line, line.map(([x, up, z]) => [x, up + deep * .22, z - deep]), group, { heart: [(line[0][0] + line.at(-1)[0]) / 2, .05, .1] });
  const bolt = ([x, up, z]) => put(gear, [0, 1, 2, 3, 4, 5].map(k => [x + Math.cos(k * Math.PI / 3) * .0022, up + Math.sin(k * Math.PI / 3) * .0022, z + .0012]), [x, up, 0], 45);

  // Behind: a broad panel whose upper edge is a crease level with the tail lamps. Ahead it ends as a blunt wedge on the door, and
  // behind the wheel it goes down to the foot of the bumper.
  const arch = fine([[198, .0845], [188, .0830], [170, .0800], [152, .0778], [132, .0768], [112, .0765], [92, .0765], [72, .0765], [52, .0768], [32, .0778], [18, .0790]].map(([degrees, r], i) => arc(axles.rear, r, degrees, [.2085, .2125, .2160, .2180, .2195, .2200, .2200, .2200, .2195, .2180, .2165][i])));
  const rim = rimOf(arch, axles.rear, .0080, .0022);
  const edge = fine([[-.4050, .0500], [-.4160, .0800], [-.4215, .1150], [-.4200, .1480], [-.4120, .1715], [-.3700, .1735], [-.3250, .1745], [-.2800, .1740], [-.2250, .1722], [-.1800, .1700], [-.1590, .1642]].map(point => on(point)), 4);
  const swell = midway(edge, rim, .5, .0045);
  tuck(edge, 29);
  between(edge, swell, 20, { soft: true });
  between(swell, rim, 20, { soft: true });
  between(rim, arch, 21);
  wall(arch, axles.rear);
  // The wedge: two flat faces that meet in a crease, its blunt front, and its underside.
  const last = edge.length - 1, tip = [-.1385, .1055, skin(-.1385, .1055) + .0130], top = edge[last], foot = rim[last];
  put(bare, [top, swell[last], tip], [-.16, .12, .1], 22);
  put(bare, [swell[last], foot, tip], [-.16, .12, .1], 23);
  put(bare, [top, tip, on([-.1360, .1055], 0), on([-.1570, .1642], 0)], [-.25, .13, .15], 24);
  put(trim, [tip, foot, [foot[0], .1045, .185], [tip[0], .1050, .185]], [-.17, .15, .20], 25);
  // A strap with three bolts holds it from below.
  const strapOut = x => .2045 - (x + .1480) * .18, strap = [[-.1450, .1045], [-.1970, .1045], [-.1940, .0975], [-.1485, .0975]].map(([x, up], i) => [x, up, strapOut(x) - (i > 1 ? .0045 : 0)]);
  put(bare, strap, [-.17, .10, .1], 26);
  put(bare, [strap[2], strap[3], ...[strap[3], strap[2]].map(([x, up]) => on([x, up], 0))], [-.17, .12, .19], 27);
  for (const x of [-.1530, -.1710, -.1890]) bolt([x, .1010, strapOut(x) - .0012]);
  // Under it the side comes out toward the wheel, and runs down into the sill.
  const wheelward = [[20, .0800], [4, .0815], [-14, .0850], [-27, .0900], [-36, .0950]].map(([degrees, r], i) => arc(axles.rear, r, degrees, [.2050, .2070, .2085, .2095, .2100][i]));
  const doorward = [[-.1430, .1000], [-.1426, .0850], [-.1270, .0680], [-.1180, .0560], [-.1120, .0480]].map(point => on(point));
  between(doorward, wheelward, 28, { soft: true, heart: [-.16, .07, .05] });
  wall(wheelward, axles.rear);

  // In front: a step in the wing bounds it from the door to the tail of the lamp. It bows out over the wheel, thins out on the door behind,
  // where its lower edge goes on into the crease of the door, and ahead of the wheel it runs on under the lamp to a slanted end.
  const bow = fine([[138, .0800, .2120], [127, .0782, .2150], [115, .0772, .2170], [103, .0768, .2180], [90, .0767, .2185], [77, .0770, .2185], [63, .0778, .2185], [49, .0800, .2185], [36, .0840, .2180], [25, .0895, .2165]].map(([degrees, r, out]) => arc(axles.front, r, degrees, out)));
  const rear = [[.1325, .1415], [.1500, .1388], [.1730, .1330]], ahead = [[.3530, .1065, .2020], [.3720, .1015, .1880], [.3880, .0975, .1765], [.4040, .0945, .1660]];
  const edgeLow = [...rear.map(([x, up], i) => [x, up, skin(x, up) + [.0012, .0060, .0150][i]]), ...bow, ...ahead];
  const wide = [0, .0020, .0045], brim = [...rear.map(([x, up], i) => [x, up + wide[i], edgeLow[i][2] + .0006 * i]), ...rimOf(bow, axles.front, .0072, .0022), ...ahead.map(([x, up, z], i) => [x, up + [.0060, .0045, .0030, .0015][i], z + [.0016, .0012, .0008, 0][i]])];
  const ridge = curve([.1325, .1530], [.150, .1580], [.180, .1622], [.210, .1642], [.240, .1642], [.267, .1622], [.290, .1570], [.310, .1500], [.328, .1420], [.345, .1290], [.357, .1205], [.372, .1130], [.385, .1070], [.404, .1022]);
  const along = brim.map(([x]) => Math.min(x, .4035));
  const seam = along.map(x => on([x, ridge(x)], .0006)), step = along.map((x, i) => { const end = Math.min(1, i / 3, (along.length - 1 - i) / 2); return on([x, ridge(x) - .0045], .0012 + .0026 * end); }), crown = midway(step, brim, .5, .0030).map((point, i) => i ? point : mix(step[0], brim[0], .5));
  tuck(seam, 29, .0180);
  between(seam, step, 35, { soft: true });
  // At its narrow end the faces turn too far from one another to share a light.
  for (const [upper, lower, group] of [[step, crown, 30], [crown, brim, 32]]) {
    between(upper.slice(0, -3), lower.slice(0, -3), 30, { soft: true });
    between(upper.slice(-4), lower.slice(-4), group + 10);
  }
  between(brim, edgeLow, 31);
  // Its end is cut off.
  put(bare, [seam.at(-1), step.at(-1), brim.at(-1), edgeLow.at(-1), edgeLow.at(-1).map((value, n) => value - (n > 1 ? .0120 : 0))], [.36, .10, .14], 46);
  wall(bow, axles.front);
  // It stands off from what lies under it, and lets the air out behind the wheel.
  const under = (line, deep) => between(line, line.map(([x, up, z]) => [x, up - .0010, z - deep]), 33, { id: trim, heart: [.25, .3, .2] });
  under(edgeLow.slice(0, 4), .022);
  under(edgeLow.slice(-5), .030);
  // The side behind the wheel: it lies under the edge of the fender, and goes down into the sill.
  const back = [[.1315, .1410], [.1310, .1080], [.1300, .0905], [.1255, .0755], [.1180, .0480]].map(point => on(point));
  const shin = [[.1880, .1265, .1950], [.1775, .1080, .1985], [.1695, .0915, .2015], [.1655, .0755, .2040], [.1640, .0480, .2085]];
  between(back, shin, 34, { soft: true, heart: [.15, .07, .05] });
  wall(shin, axles.front);
  // The side of the bumper: an upright flange along the opening of the wheel, and from that on a flat face as far as the ducts. Over a
  // crease that leans in under the fender.
  const lip = [[.3345, .1085, .2055], [.3415, .0920, .2035], [.3478, .0690, .1990], [.3510, .0450, .1950], [.3520, .0240, .1930]];
  const flange = [[.3531, .0995, .1968], [.3565, .0900, .1962], [.3615, .0690, .1935], [.3665, .0450, .1895], [.3695, .0240, .1870]];
  between(lip, flange, 36, { heart: [.35, .07, .05] });
  wall(lip, axles.front);
  bumperSide({ put }, flange, { inward: [[.3540, .1060, .1880]] });

  // Inside the openings the plain side would show as a bright strip.
  for (const [line, way] of [[shin, 1], [lip, -1]]) between(line, line.map(([x, up]) => [x + way * .020, up, way > 0 ? .1965 : Math.min(skin(x - .020, up) + .0015, .1990)]), 39, { id: trim, heart: [(line[0][0] + line.at(-1)[0]) / 2, .07, .05] });

  // The sill: a step that comes out from under the door, with an upright side, over a black board.
  const sill = [[-.1930, .0500], [-.1120, .0520], [.1180, .0520], [.1640, .0480]].map(([x, up], i) => [x, up, [wheelward.at(-1)[2], skin(x, up) + .001, skin(x, up) + .001, shin.at(-1)[2]][i]]);
  const ledge = [[-.1940, .0430, .2120], [-.1120, .0405, .2120], [.1180, .0405, .2120], [.1640, .0415, .2120]], hem = ledge.map(([x]) => [x, .0240, .2140]);
  between(sill, ledge, 50, { heart: [0, 0, .12] });
  between(ledge, hem, 51);
  for (const [i, way] of [[0, 1], [3, -1]]) put(trim, [sill[i], ledge[i], hem[i], [hem[i][0], hem[i][1], .170], [sill[i][0], sill[i][1], .170]], [sill[i][0] + way * .1, .04, .19], 52);
  // The long hollow in its side.
  const at = ([x, up]) => [x, up, .2140 - (up - .024) / .0165 * .0020 + .0009];
  for (const line of [[[-.0850, .0362], [.0950, .0362], [.0935, .0345], [-.0835, .0345]], [[-.0850, .0362], [-.0835, .0345], [-.1010, .0250], [-.1035, .0250]], [[.0950, .0362], [.0935, .0345], [.1110, .0250], [.1135, .0250]]]) put(trim, line.map(at), [0, .03, .1], 53);
  const ends = [-.2010, .1740], board = [[.0240, .2090], [.0240, .2185], [.0150, .2185]].map(([up, z]) => ends.map(x => [x, up, z]));
  between(board[0], board[1], 54, { id: gear, heart: [0, 0, .21] });
  between(board[1], board[2], 55, { id: gear });
  for (const [x, way] of [[ends[0], 1], [ends[1], -1]]) put(gear, [[x, .0240, .2185], [x, .0150, .2185], [x, .0150, .1750], [x, .0240, .1750]], [x + way * .1, .02, .20], 56);
}

// The splitter: a black board under the bumper, whose ends stand up beside the wheel as fins.
function splitter({ put }) {
  const plan = [[.3500, .2130], [.3900, .2110], [.4250, .1800], [.4470, .1460], [.4660, .1100], [.4810, .0700], [.4880, 0]], roots = [[.3500, .186], [.3900, .186], [.4150, .168], [.4320, .150], [.4530, .104], [.4630, .066], [.4690, 0]];
  const line = (from, up) => from.map(([x, z]) => [x, up, z]), [root, top, low] = [line(roots, .0235), line(plan, .0220), line(plan, .0140)];
  for (let k = 1; k < plan.length; k++) {
    put(gear, [root[k - 1], root[k], top[k], top[k - 1]], [.42, -.4, 0], 62);
    put(gear, [top[k - 1], top[k], low[k], low[k - 1]], [.36, .018, 0], 63);
  }
  const fin = [[.3490, .0140], [.3490, .0530], [.3760, .0530], [.3980, .0220], [.4020, .0140]], out = x => x < .390 ? .2130 - (x - .350) * .05 : .2110 - (x - .390) * .88;
  for (const side of [.0012, -.0028]) put(gear, fin.map(([x, up]) => [x, up, out(x) + side]), [.37, .03, side > 0 ? .1 : .3], 65);
  for (const [i, n] of [[0, 1], [1, 2], [2, 3]]) put(gear, [[i, .0012], [n, .0012], [n, -.0028], [i, -.0028]].map(([k, side]) => [fin[k][0], fin[k][1], out(fin[k][0]) + side]), [.385, .025, .21], 66);
}

// The wing: a blade on two posts that lean back from the boot, between tall plates whose back corners hang down far.
const post = .083, half = .1940;
function tallWing({ asWing, put, deck }) {
  asWing(() => {
    // Across the blade by how far out: where its middle is, how long it is, and how far its back stands over its front.
    const cuts = [[0, -.4330, .2500, .078, .0280], [.090, -.4330, .2500, .078, .0280], [.128, -.4340, .2530, .072, .0200], [half, -.4350, .2545, .066, .0140]].map(([z, x, up, chord, rise]) =>
      [[x + chord * .5, up - rise * .5, z], [x + chord * .14, up - rise * .05 + .0045, z], [x - chord * .5, up + rise * .5, z], [x - chord * .1, up - .0035, z], [x + chord * .36, up - rise * .5 - .003, z]]);
    for (let i = 1; i < cuts.length; i++) {
      const heart = [0, 1, 2].map(k => [...cuts[i], ...cuts[i - 1]].reduce((sum, point) => sum + point[k], 0) / 10);
      for (let k = 0; k < 5; k++) { const n = (k + 1) % 5; put(gear, [cuts[i - 1][k], cuts[i][k], cuts[i][n], cuts[i - 1][n]], heart, k < 2 ? 80 : 81); }
    }
    const outline = [[-.3900, .2680], [-.3920, .2610], [-.4090, .2400], [-.4400, .2380], [-.4540, .2290], [-.4640, .2120], [-.4730, .1860], [-.4850, .1850], [-.4790, .2790], [-.4760, .2810]];
    for (const [out, way] of [[0, 1], [.0045, -1]]) {
      // In two pieces, for the outline is hollow under its back half.
      put(gear, [0, 1, 2, 3, 8, 9].map(k => [...outline[k], half + out]), [-.440, .250, half + way * .1], 82 + way);
      put(gear, [3, 4, 5, 6, 7, 8].map(k => [...outline[k], half + out]), [-.470, .230, half + way * .1], 82 + way);
    }
    outline.forEach((point, i) => {
      const next = outline[(i + 1) % outline.length], [dx, dy] = [next[0] - point[0], next[1] - point[1]], long = Math.hypot(dx, dy);
      // The outline runs round with its inside always on the same hand.
      put(gear, [[...point, half], [...next, half], [...next, half + .0045], [...point, half + .0045]], [(point[0] + next[0]) / 2 + dy / long * .01, (point[1] + next[1]) / 2 - dx / long * .01, half + .002], 84 + i);
    });
    // The posts on their feet.
    const stand = [[-.3880, .1950], [-.4260, .1950], [-.4620, .2500], [-.4260, .2470]], out = [-.0035, .0035];
    for (const side of out) put(gear, stand.map(([x, up]) => [x, up, post + side]), [-.42, .22, post], 96 + Math.sign(side));
    for (const [i, n] of [[1, 2], [3, 0]]) put(gear, [[i, 0], [n, 0], [n, 1], [i, 1]].map(([k, side]) => [...stand[k], post + out[side]]), [-.425, .222, post], 98 + i);
    const base = [[-.3840, -.0100], [-.4300, -.0100], [-.4300, .0100], [-.3840, .0100]].map(([x, z]) => [x, post + z]), up = .1985;
    put(gear, base.map(([x, z]) => [x, up, z]), [-.407, .1, post], 102);
    base.forEach(([x, z], i) => { const [p, q] = base[(i + 1) % 4]; put(gear, [[x, up, z], [p, up, q], [p, deck(p) - .0060, q], [x, deck(x) - .0060, z]], [-.407, .195, post], 103 + i); });
  });
}

// The headlamps: low and long, from a point on the wing to a slanted end beside the slot. Here are their edges, from that point on.
const lids = [[.3420, .1290, .1760], [.3740, .1252, .1660], [.3980, .1236, .1500], [.4170, .1226, .1310], [.4310, .1220, .1050], [.4390, .1218, .0800]];
const feet = [[.3450, .1260, .1770], [.3700, .1170, .1720], [.3930, .1095, .1560], [.4150, .1060, .1340], [.4330, .1046, .1060], [.4420, .1036, .0810]];
function headlamps({ put, lay }) {
  // Each is laid on the car from ahead and from aside at once, where it is seen best.
  const way = [.72, .12, .68], on = (line, t) => { const i = Math.min(4, Math.floor(t * 5)); return mix(line[i], line[i + 1], t * 5 - i); };
  // From one share of its length to another, and between two shares of its height. The ends may `lean`.
  const pane = (id, [from, to], [high, low], off, { lean = 0, steps = 3, rows = 1 } = {}) => {
    const grid = Array.from({ length: steps + 1 }, (_, i) => Array.from({ length: rows + 1 }, (_, k) => {
      const share = k / rows, t = from + (to - from) * i / steps + lean * (1 - 2 * share), point = mix(on(lids, t), on(feet, t), high + (low - high) * share);
      return lay(point.map((value, n) => value + way[n] * .3), way.map(value => -value), off, [paint, trim]);
    }));
    for (let i = 1; i < grid.length; i++) for (let k = 0; k < rows; k++) put(id, [grid[i - 1][k], grid[i][k], grid[i][k + 1], grid[i - 1][k + 1]], [.25, .08, .05], 15 + id);
  };
  // Under the lip the car itself is dark. Only the point on the wing is laid on paint.
  pane(trim, [0, .32], [0, 1], .0024, { steps: 5, rows: 2 });
  // What shines in the dark of each is small: a slanted light beside the slot, and two narrower ones farther out.
  pane(plate, [.795, .925], [.34, .70], .0040, { lean: .03, steps: 2 });
  pane(headlight, [.815, .905], [.42, .62], .0050, { lean: .03, steps: 2 });
  for (const [from, to] of [[.44, .55], [.62, .73]]) pane(headlight, [from, to], [.42, .60], .0040, { lean: .012, steps: 2 });
}

const levels = [0, 1, 2, 3, 4, 5], middles = place => levels.map(level => place[level].at(-1).slice(0, 2));
const nose = { from: .372, round: .62, lip: { reach: -.012 }, turns: [0, .16, .38, .66, .81, 1], middles: middles(face), place: face, shelf: 3,
  openings: [{ levels: [4, 5], columns: [4, 5], deep: .016, kind: trim }, { levels: [1, 2], columns: [4, 5], deep: .046, kind: trim }, { levels: [1, 2], columns: [2, 3], deep: .046, kind: trim }],
  // Its side is hidden under the face that turns round to the wheel.
  cells: (level, k) => (level === 1 && k < 2) || (!level && !k) ? null : level === 4 ? trim : paint, folds: { 0: [noseFoot], 2: [beakFoot], 4: [lipRoot] } };
// A step frames the diffuser from above.
const frameOf = place => ({ 1: [place[2].map((point, k) => point ? [point[0], .1060, point[2]] : [-.383, .0910, .1905]), place[2].map((point, k) => point ? [point[0] + [0, .004, .009, .011, .011, .011][k], .1025, point[2] - [0, .004, .006, .003, 0, 0][k]] : [-.383, .0870, .1900])] });
const tail = { from: -.383, round: .55, turns: [0, .24, .46, .66, .84, 1], middles: middles(rump), place: rump, openings: [], folds: frameOf(rump), cells: (level, k) => level === 0 && k > 1 ? trim : paint };
const seams = { gaps: [[[.102, .176], [.128, .153], [.131, .120], [.125, .074], [.112, .0535], [0, .0535], [-.111, .0535], [-.1305, .084], [-.150, .165], [-.141, .187]]], creases: [],
  // The edges in the door itself are drawn by the light alone. They are told here for the logos, which keep off them, and off the
  // rim of the white wave that one livery has behind them.
  folds: [[[-.0360, .0795], [-.0870, .0900], [-.1200, .0960]], ...[doorLines[2], doorLines[4]].map(([ahead, behind], i) => [[doorEdges[0] + .010, ahead + i * .0018], [doorEdges[1], behind + i * .0018]])] };
// Without the fenders the corner of the rear bumper is seen from the side as far as the wheel, with the step and the edges on it,
// and so is the upper edge of the door where it runs on behind the door.
const cornerFolds = [[[-.383, .0910], [-.430, .1060], [-.466, .1060]], [[-.383, .0720], [-.426, .0780], [-.464, .0900]], [[-.418, .0470], [-.426, .0780], [-.430, .1060]],
  [[-.1408, .1638], [-.1900, .1620]]];
export default {
  stock: { seams: { ...seams, folds: [...seams.folds, ...cornerFolds] }, arches: { front: .2035, rear: .2035, flush: true, shares: [-1, -.85, -.5, 0, .5, .85, 1] },
    nose: { ...nose, lip: { reach: .002 }, place: narrowFace, folds: { ...nose.folds, 0: [narrowFoot] } }, tail: { ...tail, place: narrowRump, folds: frameOf(narrowRump) } },
  axles, track: .187, beltline: .199, flank,
  wheel: { radius, rim: .80, breadth: .060, camber: { front: .09, rear: .05 }, dish: .012, hub: .34, ring: .85, bolt: .23, nut: tire, bend: .52, ridge: .0012, color: [1.56, 1.56, 1.52],
    spokes: every(8, at => ({ at, wide: [.33, .125, .095] })) },
  arches: { front: .220, rear: .220, shaped: true }, plain: true, curves,
  hood: [[.172, .140], [.230, .158], [.290, .1600], [.345, .1505], [.378, .1410], [.412, .1290]],
  seams,
  nose,
  tail,
  // The cabin is small and sits far back, and its rear window runs down gently to the boot.
  cabin: {
    belt: { at: [-.335, -.277, -.232, -.190, -.145, .010, .098, .134], up: [.1925, .1950, .1930, .1915, .1895, .1810, .1765, .1770], out: [.141, .156, .161, .165, .168, .169, .166, .157] },
    rail: { at: [-.229, -.221, -.205, -.183, -.145, -.040, -.006, .005], up: [.2350, .2375, .2415, .2460, .2505, .2525, .2465, .2430], out: [.116, .119, .122, .125, .129, .131, .128, .124] },
    // The side window runs out behind to a point low over the wheel, under one bow with the edge of the roof.
    panes: { 0: [.2030, .2260], 1: [.1965, .1985], 2: [.1960, .2200], 3: [.1945, .2335], 4: [.1925, .2440], 5: [.1840, .2485], 6: [.1795, .2405] },
    screen: { bow: [.018, .008], puff: .003 }, rear: { bow: [-.022, -.012], puff: .013 }, crown: { front: .0115, rear: .012, high: .0005 }, glazed: [1, 2, 3, 4, 5],
  },
  mount: { along: -.442, broad: .88, lip: .72, legs: .136 },
  mirror: { at: [.088, .1920, .1930], dark: true }, exhausts: [], lensed: true, bulbs: [.010, .006],
  extras(tools) {
    const { kit, put, addTail, addSide, addBox, addMark, front } = tools;
    if (kit) {
      wideBody(tools);
      splitter(tools);
      tallWing(tools);
    } else narrowBody(tools);
    headlamps(tools);

    // Each duct has dark walls of its own: the outer one, and a slanted one from the post beside the mouth, which runs
    // outward as it goes in. Its upper corner outside is cut off, and two blades lie across it.
    const [[, , outLow, inLow], [, , outHigh, inHigh]] = [front[1], front[2]], deeper = ([x, up, z], back, out) => [x - back, up, z + out];
    put(trim, [outLow, outHigh, deeper(outHigh, .032, -.014), deeper(outLow, .032, -.014)], [.42, .07, .1], 78);
    put(trim, [inLow, inHigh, deeper(inHigh, .038, .012), deeper(inLow, .038, .012)], [.43, .07, .18], 79);
    for (const share of [.34, .70]) {
      const a = deeper(mix(outLow, outHigh, share), .014, -.006), b = deeper(mix(inLow, inHigh, share), .014, .006);
      put(plate, [a, b, [b[0], b[1] + .0020, b[2]], [a[0], a[1] + .0020, a[2]]], [.3, .07, .1], 79);
    }
    // In the middle the foot ends higher, over a dark step.
    for (const [k, n] of [[3, 4], [4, 5]]) { const [a, b] = [front[0][k], front[0][n]], low = ([x, , z]) => [x - .0060, .0235, z]; put(trim, [a, b, low(b), low(a)], [.42, .03, .03], 77); }
    // The lip of the bonnet is as thick as a sheet, and throws the lamps and the slot under it into the dark.
    for (let k = 1; k < 6; k++) { const [a, b] = [front[5][k - 1], front[5][k]], low = ([x, up, z]) => [x - .0008, up - .0019, z]; put(bare, [a, b, low(b), low(a)], [.30, .12, 0], 74); }
    // The cooler behind the mouth, and a bar that runs along the black slot between the lamps.
    for (const up of [.0470, .0515, .0560, .0605, .0650, .0695, .0740]) { const out = .0870 - (up - .0475) * .60; put(plate, [[.4330, up, 0], [.4290, up + .001, out], [.4290, up + .0031, out], [.4330, up + .0021, 0]], [.4, up, 0], 75); }
    const under = { 4: front[4][4], 5: lipRoot[4] };
    put(trim, [[4, 0], [5, 0], [5, .0070], [4, .0070]].map(([level, out]) => [under[level][0] + .0026 - out * .3, under[level][1], under[level][2] + out]), [.3, .1, .05], 76);
    put(trim, [[4, .0026, 0], [5, .0026, 0], [5, -.0060, -.0004], [4, -.0060, -.0004]].map(([level, ahead, out]) => [under[level][0] + ahead, under[level][1], under[level][2] + out]), [.45, .11, .1], 76);
    put(trim, [[.4410, .1145, 0], [.4350, .1145, .0740], [.4330, .1100, .0780], [.4410, .1085, 0]], [.4, .11, 0], 76);

    // The tail lamps: low and long as well, with a slanted end toward the middle and a clear edge along it.
    const red = [[.1620, .1715, .1560], [.1480, .1745, .1540], [.1300, .1750, .1530], [.1100, .1752, .1527], [.0940, .1754, .1526]];
    const lines = (grow, more) => [red.map(([z, up], i) => [z - (i === 4 ? .0110 + more : 0), up + grow]), red.map(([z, , up], i) => [z + (i === 4 ? .0080 - more : 0), up - grow])];
    addTail(trim, lines(.0022, .0060), 2, .0022);
    addTail(taillight, lines(0, 0), 2, .0036);
    addTail(plate, [[[.0830, .1754], [.0785, .1754]], [[.1020, .1526], [.0970, .1526]]], 2, .0036);
    addTail(gear, [[[.1560, .1650], [.1300, .1655], [.1060, .1655]], [[.1560, .1630], [.1300, .1634], [.1075, .1634]]], 1, .0044);
    addSide(trim, [[[-.4560, .1740], [-.4400, .1735], [-.4230, .1725]], [[-.4560, .1535], [-.4440, .1545], [-.4260, .1650]]], 2, .0022);
    addSide(taillight, [[[-.4545, .1715], [-.4420, .1712], [-.4275, .1706]], [[-.4545, .1560], [-.4450, .1568], [-.4300, .1655]]], 2, .0036);

    // The number plate in the middle of the bumper, and the diffuser under it: two square pipes on either side, and fins between them.
    addBox(plate, [-.5050, .1060, 0], [.0050, .0330, .0820], { pitch: -.04 });
    for (const s of [-1, 1]) for (const z of [.1060, .1300]) {
      addBox(plate, [-.4801, .0730, s * z], [.0260, .0200, .0205]);
      addBox(trim, [-.4926, .0730, s * z], [.0016, .0140, .0145]);
    }
    if (kit) for (const z of [-.0620, -.0230, .0230, .0620]) addBox(gear, [-.4780, .0560, z], [.0400, .0440, .0035], { pitch: -.25 });
    // A black lip runs round the foot of the bumper to the wheels.
    const foot = [[-.3580, .0480, .2085], ...rump[0].slice(1)];
    if (kit) for (let k = 1; k < foot.length; k++) {
      const [a, b] = [foot[k - 1], foot[k]], low = ([x, up, z], more = 0) => [x - .0040 * (k > 1 ? 1 : 0), up - .0085, z && z + .0030 - more];
      put(gear, [a, b, low(b), low(a)], [-.40, .05, .05], 77);
      put(gear, [low(a), low(b), low(b, .03).map((value, n) => n ? value : value + .02), low(a, .03).map((value, n) => n ? value : value + .02)], [-.40, .3, .05], 78);
    }

    // The doorhandle with its lock.
    addMark([[[-.1260, .1690], [-.0960, .1705], [-.0840, .1660]], [[-.1260, .1565], [-.0960, .1560], [-.0840, .1595]]]);
    addSide(bare, [[[-.1245, .1674], [-.0965, .1690], [-.0862, .1654]], [[-.1245, .1581], [-.0965, .1576], [-.0862, .1601]]], 1, .0032);
    addSide(trim, [[[-.1120, .1654], [-.0970, .1660], [-.0885, .1642]], [[-.1120, .1606], [-.0970, .1602], [-.0885, .1616]]], 1, .0042);
  },
};
