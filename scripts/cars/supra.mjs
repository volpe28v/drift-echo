import { mix, radians, every } from './common.mjs';
import { curve, materials } from '../car-mesh.mjs';

const { paint, trim, dark, gear, plate, headlight, taillight, reflector, bare } = materials;

const curves = {
  half: [[-.40, .192], [-.35, .211], [-.285, .219], [-.21, .211], [-.10, .194], [0, .189], [.10, .192], [.20, .205], [.28, .212], [.34, .208], [.385, .193]],
  crest: [[-.40, .203], [-.34, .213], [-.27, .217], [-.18, .210], [-.08, .203], [.04, .200], [.14, .201], [.24, .203], [.30, .198], [.35, .184], [.385, .167]],
  deck: [[-.40, .226], [-.34, .216], [-.2, .211], [0, .208], [.12, .213], [.22, .211], [.3, .205], [.35, .195], [.385, .183]],
  line: [[-.40, .170], [-.3, .166], [-.16, .150], [0, .138], [.15, .143], [.28, .148], [.35, .140], [.385, .130]],
  sill: [[-.40, .054], [-.3, .042], [0, .034], [.3, .034], [.385, .038]],
  stations: [-.16, -.13, -.09, -.045, .0, .09, .165],
};
// With the kit its own wings are cut back, and the fenders stand on what is left of them.
const cutBack = { ...curves, half: [[-.40, .192], [-.35, .202], [-.285, .205], [-.21, .202], [-.10, .194], [0, .189], [.10, .190], [.20, .196], [.28, .200], [.34, .200], [.385, .193]] };

// The side between the wheels, measured on photographs of the car. A soft shoulder runs under the windows. Below it the door sinks
// in, deeper toward the rear, and comes out again to a round foot. The body behind the door laps over that hollow as a blade, whose
// edge leaves the foot of the door and sweeps up to the corner of the window, with a dark slit along it.
// Each line of it tells, by how far along, how high it is and how far out.
const flankLines = {
  foot: [[-.160, .0590, .1970], [-.130, .0560, .1985], [-.090, .0490, .1995], [.090, .0480, .1990], [.165, .0480, .1955]],
  panel: [[-.160, .0920, .2015], [-.130, .0800, .2035], [-.090, .0700, .2045], [.0, .0660, .2040], [.090, .0660, .2020], [.165, .0700, .1970]],
  blade: [[-.160, .1285, .2035], [-.130, .1065, .2050], [-.090, .0890, .2050], [-.045, .0855, .2045], [.0, .0850, .2035], [.090, .0840, .2015], [.165, .0900, .1960]],
  lee: [[-.160, .1317, .1970], [-.130, .1095, .1980], [-.090, .0912, .2042], [-.045, .0960, .2020], [.0, .1000, .2011], [.090, .1000, .2001], [.165, .1080, .1953]],
  hollow: [[-.160, .1510, .1889], [-.130, .1360, .1869], [-.090, .1265, .1894], [-.045, .1280, .1927], [.0, .1290, .1956], [.090, .1280, .1970], [.165, .1360, .1943]],
  crease: [[-.160, .1720, .1940], [-.130, .1665, .1940], [-.090, .1635, .1955], [-.045, .1620, .1975], [.0, .1600, .1990], [.090, .1550, .1985], [.165, .1720, .1880]],
};
const flank = ({ section, kit }) => {
  const ends = [-.199185, .193185], places = curves.stations, stations = [ends[0], ...curves.stations, ends[1]];
  const lines = Object.values(flankLines).map(points => [1, 2].map(k => curve(...points.map(point => [point[0], point[k]]))));
  // The shoulder runs straight from station to station, as what lies over it does.
  const top = x => { const i = stations.findIndex(at => at >= x), [a, b] = [stations[i - 1], stations[i]]; return mix(section(a)[5], section(b)[5], (x - a) / (b - a)); };
  // At both ends the lines run together into those of the plain side.
  const [rear, nose] = ends.map(section);
  return { columns: [
    [ends[0], [rear[0], rear[1], rear[2], rear[3], rear[3], mix(rear[3], rear[4], .5), rear[4], rear[5]]],
    ...places.map(x => [x, [section(x)[0], ...lines.map(([up, out]) => [up(x), out(x)]), top(x)]]),
    [ends[1], [nose[0], nose[1], mix(nose[1], nose[2], .5), nose[2], mix(nose[2], nose[3], .5), nose[3], nose[4], nose[5]]],
  ], parted: (k, x) => (k === 3 || k === 4) && x < -.08 && x > -.19, face: (k, x) => {
    if (kit && (k === 1 && x < .14 && x > -.16)) return { id: null };
    // Under the fenders the round of the paint would be lost.
    if (kit && ((k < 7 && x > .165) || (k === 1 && x < -.16))) return { id: bare, group: 3, soft: true };
    return k === 4 && x < -.09 ? { id: trim, group: 5 } : { id: paint, group: 3, soft: true };
  } };
};

// The wide body of the kit, measured on photographs of it. Each fender hangs between three lines: the edge that is riveted
// to the car, a ridge under it, and its lower end, which is the arch over the wheel and goes on past it. `skin` tells how far
// out the car itself is.
function wideBody({ put, skin, section, front }) {
  const radius = .0755, axles = { front: .279, rear: -.285 }, on = ([x, up], off = .0015) => [x, up, skin(x, up) + off];
  const arc = (axle, degrees, r, out) => [axle + Math.cos(radians(degrees)) * r, radius + Math.sin(radians(degrees)) * r, out];
  // The faces between two lines, all in the light of one round where they are `soft`.
  const between = (upper, lower, group, { id = paint, soft = false, heart } = {}) => {
    for (let i = 1; i < upper.length; i++) put(id, [upper[i - 1], upper[i], lower[i], lower[i - 1]], heart ?? [(upper[i][0] + lower[i][0]) / 2, .10, .05], group, soft);
  };
  // The dark wall that an arch turns in toward the wheel. It starts a little nearer to the wheel than the rim, so that it
  // stays behind the paint where that is rounded.
  const wall = (line, axle) => {
    const near = line.map(([x, up, z]) => [axle + (x - axle) * .985, radius + (up - radius) * .985, z - .0008]);
    for (let i = 1; i < near.length; i++) {
      const [a, b] = [near[i - 1], near[i]], away = [a, b].map(([x, up]) => [axle + (x - axle) * 3, radius + (up - radius) * 3]);
      put(trim, [a, b, [b[0], b[1], b[2] - .050], [a[0], a[1], a[2] - .050]], [(away[0][0] + away[1][0]) / 2, (away[0][1] + away[1][1]) / 2, a[2]], 8);
    }
  };
  // Where an arch stands off from the wheel, the car behind it would show as a bright sliver. It is black down to the tire.
  const shade = (line, axle) => {
    const at = ([x, up], r) => { const long = Math.hypot(x - axle, up - radius); return on([axle + (x - axle) / long * r, radius + (up - radius) / long * r], .0022); };
    const rim = line.map(point => at(point, Math.hypot(point[0] - axle, point[1] - radius)));
    between(rim, line.map(point => at(point, .0785)), 9, { id: trim, heart: [axle, .08, 0] });
  };
  // A line on the way from one to another, a little outside the straight one: by `bulge` at each place.
  const midway = (upper, lower, share, bulge) => upper.map((point, i) => {
    const off = bulge[i] ?? bulge.at(-1);
    const [x, up, out] = mix(point, lower[i], share), rise = point[1] - lower[i][1], reach = lower[i][2] - point[2], long = Math.hypot(rise, reach) || 1;
    return [x, up + reach / long * off, out + rise / long * off];
  });
  // A fender from its edge over the ridge to its lower end, which turns in under the ridge. The light breaks there, and that
  // draws the line along the fender.
  const fender = (edge, ridge, low, group, share, bulge) => {
    const swell = midway(edge, ridge, share, bulge);
    for (const [upper, lower] of [[edge, swell], [swell, ridge]]) between(upper, lower, group, { soft: true });
    // Over the wheel this band lies nearly level and looks down, so what is behind it is over it.
    for (let i = 1; i < ridge.length; i++) between(ridge.slice(i - 1, i + 1), low.slice(i - 1, i + 1), group + 1, { soft: true, heart: [(ridge[i][0] + low[i][0]) / 2, (ridge[i][1] + low[i][1]) / 2 + .10, .15] });
    return swell;
  };
  // A small dark head on the way from one place to another.
  const rivet = (a, b, share) => {
    const [x, up, out] = a.map((value, k) => value + (b[k] - value) * share), long = Math.hypot(b[1] - a[1], b[2] - a[2]), [u, v] = [(b[1] - a[1]) / long, (b[2] - a[2]) / long], n = [v, -u].map(value => value * (u < 0 ? 1 : -1));
    const lift = .0012, at = angle => [x + Math.cos(angle) * .0021, up + Math.sin(angle) * .0021 * u + n[0] * lift, out + Math.sin(angle) * .0021 * v + n[1] * lift];
    put(gear, [0, 1, 2, 3, 4].map(k => at(k * .4 * Math.PI)), [x, up - n[0], out - n[1]], 45);
  };

  // In front, from the door forward. Behind the wheel it reaches back to the door as a blade that comes to a point.
  const seam = [[.1345, .1705], [.1500, .1722], [.1680, .1736], [.1890, .1750], [.211, .1765], [.236, .1780], [.260, .1788], [.284, .1785], [.308, .1765], [.331, .1720], [.351, .1640], [.3675, .1520], [.3810, .1370], [.3940, .1180], [.4180, .0750]].map(point => on(point));
  const bend = [[.1375, .1570, .1965], [.1520, .1535, .2035], [.1690, .1495, .2110], [.1890, .1458, .2185], [.2100, .1440, .2240], [.2310, .1490, .2280], [.2540, .1552, .2295], [.2800, .1582, .2300], [.3050, .1570, .2298], [.3280, .1505, .2290], [.3480, .1395, .2275], [.3620, .1270, .2260], [.3710, .1140, .2245], [.3775, .1000, .2230], [.3820, .0810, .2210]];
  const over = [[.1530, .1305, .1970], [.1680, .1262, .2032], [.1860, .1215, .2105], [.2070, .1165, .2165], ...[[136, .0820], [120, .0820], [104, .0820], [88, .0820], [72, .0820], [56, .0825], [41, .0840], [29, .0865], [19, .0895], [10, .0925], [3.5, .0960]].map(([degrees, r], i) => arc(axles.front, degrees, r, [.2212, .2230, .2245, .2252, .2252, .2248, .2240, .2232, .2225, .2217, .2205][i]))];
  const brow = fender(seam, bend, over, 31, .5, [.0012]);
  wall(over.slice(3), axles.front);
  shade([...over.slice(10), arc(axles.front, -12, .0990, 0), arc(axles.front, -24, .1020, 0)], axles.front);
  // The end at the door, and the one over the lip, turn in to the car.
  put(paint, [seam[0], bend[0], over[0], on([.1510, .1300], 0)], [.22, .15, .19], 36);
  put(trim, [seam.at(-1), bend.at(-1), over.at(-1), [.3750, .0790, .190], [.4170, .0740, .180]], [.39, .20, .19], 33);
  // Below the blade a panel lies deeper, whose back leans down from the door to the sill.
  const back = [[.1500, .1330], [.1570, .1130], [.1620, .0970], [.1660, .0800], [.1690, .0620]].map(point => on(point)), rim = [[150, .2050], [161, .2065], [171, .2075], [181, .2080], [190, .2085]].map(([degrees, out]) => arc(axles.front, degrees, .0815, out));
  between(back, rim, 34, { soft: true, heart: [.18, .10, .10] });
  wall(rim, axles.front);
  between(over.slice(0, 4), [back[0], ...[.33, .67, 1].map(t => mix(back[0], [rim[0][0], rim[0][1] + .003, rim[0][2]], t))], 35, { id: trim, heart: [.17, .30, .22] });

  // Its foot lies in the shade of the blade.
  const lee = over.slice(0, 4).map(([x, up, z]) => [x, up + .0005, z - .0020]);
  between(lee, lee.map(([x, up, z]) => [x + .0010, up - .0042, z - .0040]), 37, { id: trim });

  // Behind, from the tail forward. Its foot ahead of the wheel ends as a thin blade over the back of the door.
  // Beside the lid its edge lies on the shoulder of the car.
  const onShoulder = ([x, share]) => { const rows = section(Math.max(x, -.40)), [up, out] = mix(rows[5], rows[6], share); return [x, up + .0015, out + .0010]; };
  const edge = [...[[-.4080, .50], [-.3670, .46], [-.3440, .38], [-.3220, .26], [-.3000, .10]].map(onShoulder), ...[[-.2780, .1970], [-.2570, .1885], [-.2380, .1775], [-.2190, .1635], [-.2010, .1465], [-.1840, .1270], [-.1680, .1070]].map(point => on(point))];
  const ridge = [[-.4060, .1675, .2070], [-.3610, .1688, .2165], [-.3390, .1692, .2203], [-.3190, .1690, .2240], [-.3000, .1678, .2270], [-.2810, .1652, .2284], [-.2630, .1605, .2280], [-.2460, .1535, .2262], [-.2310, .1445, .2235], [-.2165, .1335, .2195], [-.2010, .1220, .2125], [-.1840, .1115, .2030]];
  const low = [[-.4040, .1540, .2030], [-.3600, .1455, .2148], ...[[129, .0860], [117, .0835], [103, .0820], [89, .0820], [75, .0820], [61, .0820], [48, .0820], [36, .0820]].map(([degrees, r], i) => arc(axles.rear, degrees, r, [.2185, .2207, .2227, .2237, .2237, .2226, .2208, .2178][i])), [-.2010, .1150, .2108], [-.1840, .1065, .2018]];
  const hip = fender(edge, ridge, low, 21, .36, [.0050, .0046, .0042, .0036, .0030, .0024, .0016, .0012]), tip = on([-.1670, .1045], .0005);
  wall(low.slice(2, 10), axles.rear);
  put(paint, [edge.at(-1), ridge.at(-1), low.at(-1), tip], [-.22, .11, .19], 29);
  between(low.slice(9), [[-.2190, .1200, .1960], [-.2010, .1120, .1960], tip], 23, { id: trim, heart: [-.20, .30, .21] });
  put(paint, [edge[0], ridge[0], low[0], [-.4060, .1530, .1850]], [-.36, .17, .19], 28);
  // Under its back half a second panel, three-cornered, goes on down behind the wheel.
  const side = [[-.4030, .1515, .2015], [-.3990, .1330, .2080], [-.3905, .1000, .2135], [-.3850, .0600, .2130]], curl = [[129, .0845], [143, .0860], [157, .0880], [172, .0905], [190, .0915]].map(([degrees, r], i) => arc(axles.rear, degrees, r, [.2175, .2215, .2230, .2215, .2160][i]));
  put(paint, [curl[0], [-.3700, .1452, .2115], side[0], curl[1]], [-.37, .12, .05], 25, true);
  for (let i = 1; i < side.length; i++) put(paint, [curl[i], side[i - 1], side[i], curl[i + 1]], [-.37, .12, .05], 25, true);
  between(side, side.map(([x, up]) => [x - .014, up, skin(x - .014, up) - .001]), 26, { heart: [-.30, .12, .20] });
  wall(curl, axles.rear);
  shade([...curl, arc(axles.rear, 199, .0935, 0)], axles.rear);
  put(trim, [low[0], low[1], low[2], curl[0], side[0]].map(([x, up, z]) => [x, up, z - .0035]), [-.37, .12, .05], 27);

  // The sill: blocks before and behind it that stand higher, a ledge under the door, and an upright side whose lower end is
  // drawn up between the blocks over a black board.
  const top = [[.1900, .0545], [.1740, .0540], [.1600, .0505], [.1480, .0485], [.0500, .0485], [-.0500, .0500], [-.1180, .0530], [-.1460, .0685], [-.1700, .0700], [-.1985, .0710]].map(point => on(point, .0005));
  const ledge = [[.1915, .0455, .2100], [.1745, .0455, .2090], [.1600, .0440, .2065], [.1480, .0430, .2055], [.0500, .0430, .2060], [-.0500, .0445, .2065], [-.1180, .0475, .2075], [-.1460, .0625, .2090], [-.1700, .0640, .2110], [-.1990, .0650, .2125]];
  const base = [[.1950, .0125, .2240], [.1770, .0125, .2240], [.1640, .0255, .2195], [.1520, .0305, .2170], [.0500, .0310, .2160], [-.0500, .0318, .2160], [-.1250, .0328, .2175], [-.1560, .0335, .2205], [-.1780, .0150, .2250], [-.2040, .0150, .2255]];
  between(top, ledge, 40, { id: bare, heart: [0, 0, .10] });
  between(ledge, base, 41, { id: bare, heart: [0, .04, .10] });
  for (const [i, way] of [[0, -1], [9, 1]]) put(bare, [top[i], ledge[i], base[i], [base[i][0], base[i][1], .185]], [base[i][0] + way * .1, .04, .20], 42 + way);
  const under = base.slice(2, 9).map(([x, up, z]) => [x, up + .001, z - .0080]);
  // Over the board the lower end is out of sight. It has an underside only beyond that, beside the blocks.
  for (const [from, to] of [[0, 2], [5, 7]]) between(base.slice(2, 9).slice(from, to), under.slice(from, to), 44, { id: gear, heart: [0, .20, .22] });
  const board = [[.1590, .0265], [-.1650, .0285]], step = (up, out) => board.map(([x, height]) => [x, height + up, out]);
  between(step(.0060, .2085), step(0, .2085), 46, { id: gear });
  between(step(0, .2085), step(-.0010, .2180), 47, { id: gear, heart: [0, -.10, .21] });
  between(step(-.0010, .2180), step(-.0110, .2195), 48, { id: gear });
  between(step(-.0110, .2195), step(-.0110, .1900), 49, { id: gear, heart: [0, .10, .21] });

  // The lip: a board of paint from wheel to wheel round the nose. At the sides it is thicker, ends in a block beside the
  // wheel, and has a fin standing on that. Black shows under the middle of it, and between it and the bumper.
  const roots = [[.3720, 0, .1900], [.4040, 0, .1900], front[0][1], mix(front[0][1], front[0][2], .7), mix(front[0][2], front[0][3], .3), front[0][3], front[0][4], front[0][6]].map(([x, , z], i) => [x, [.0235, .0240, .0250, .0260][i] ?? .0270, z]);
  const crown = [[.3720, .0230, .2285], [.4080, .0165, .2280], [.4350, .0118, .2230], [.4570, .0121, .1990], [.4745, .0125, .1690], [.4895, .0128, .1310], [.5000, .0131, .0905]], foot = [[.3705, .0092, .2310], [.4070, .0086, .2300], [.4360, .0082, .2240], [.4578, .0085, .1998], [.4752, .0089, .1697], [.4902, .0092, .1315], [.5007, .0095, .0910]];
  const middle = [[.4970, .0140, .0900], [.5060, .0145, .0500], [.5090, .0145, 0]], beneath = middle.map(([x, up, z]) => [x + .0006, up - .0028, z]);
  const shelf = [...roots.slice(0, 6), mix(roots[5], roots[6], .55)], heart = [.40, -.40, 0];
  const inner = shelf.map((point, i) => mix(point, crown[i], .03)), center = [mix(shelf[6], middle[0], .03), mix(roots[6], middle[1], .03), mix(roots[7], middle[2], .03)];
  between([...shelf, roots[6], roots[7]], [...inner, center[1], center[2]], 49, { id: gear, heart });
  between(inner, crown, 50, { id: bare, heart });
  between(crown, foot, 51, { id: bare, heart: [.38, .015, 0] });
  put(bare, [inner[6], crown[6], foot[6], [.4960, .0095, .0890]], [.48, .012, .20], 52);
  between(center, middle, 50, { id: bare, heart });
  between(middle, beneath, 53, { id: bare, heart: [.38, .015, 0] });
  between(beneath, beneath.map(([x, up, z]) => [x - .0025, up - .0034, z]), 54, { id: gear, heart: [.38, .015, 0] });
  between(foot, foot.map(([x, , z]) => [Math.max(.3710, x - .040), .0100, z * .8]), 55, { id: gear, heart: [.40, .40, 0] });
  put(bare, [shelf[0], crown[0], foot[0], [.3705, .0100, .190]], [.45, .02, .20], 56);
  // The fin.
  const fin = [[.3730, .0225], [.4160, .0150], [.3930, .0310], [.3745, .0375]], [near, far] = [.2178, .2212].map(z => fin.map(([x, up]) => [x, up, z]));
  put(bare, far, [.39, .03, .10], 57);
  put(bare, near, [.39, .03, .40], 58);
  for (const [i, k] of [[1, 2], [2, 3], [3, 0]]) put(bare, [far[i], far[k], near[k], near[i]], [.386, .025, .217], 59 + i);
  // The black foot of the bumper, as far as it stands over the lip.
  const black = [[[.3630, .0260], [.3630, .0500]].map(([x, up]) => [x, up, skin(x, up) + .0024]), ...[0, 1, 2, 3, 4].map(k => [0, [.45, .32, .26, .26, .45][k]].map(t => { const [x, up, z] = mix(front[0][k], front[1][k], t); return [x + (k ? .0018 : 0), up - (t ? 0 : .0090), z + .0020]; }))];
  for (let i = 1; i < black.length; i++) put(dark, [black[i - 1][0], black[i][0], black[i][1], black[i - 1][1]], [.33, .05, .05], 63);

  // The rivets along the edges, and on the ledge of the sill.
  for (const i of [1, 3, 5, 7, 9, 11]) rivet(seam[i], brow[i], .4);
  for (const i of [1, 3, 5, 7, 9]) rivet(edge[i], hip[i], .6);
  rivet(mix(edge[0], edge[1], .35), mix(hip[0], hip[1], .35), .6);
  for (const x of [.132, .083, .034, -.015, -.064, -.113, -.187]) {
    const i = top.findIndex(point => point[0] < x), t = (top[i - 1][0] - x) / (top[i - 1][0] - top[i][0]);
    rivet(mix(top[i - 1], top[i], t), mix(ledge[i - 1], ledge[i], t), .72);
  }
}

// The lid bows up in the middle to the edge that the air leaves from. The foot of the bumper is black, high in the
// middle and falling away at the corners.
const worksTail = { from: -.40, round: .80, turns: [0, .20, .40, .58, .74, .87, 1],
  middles: [[-.476, .044], [-.492, .106], [-.500, .150], [-.496, .172], [-.486, .196], [-.492, .236]],
  openings: [],
  cells: level => level === 0 ? dark : paint,
  lift: (level, k) => level === 1 ? [0, -.004, .006, .004, 0, 0, 0][k] : 0 };

// The diffuser of the car with the kit, measured on two photographs from behind. A black shelf sticks out under the paint, level
// from side to side, and comes down at its ends as two legs. Between them lie two deep openings with a pipe and a fin in each, and
// in the middle a tapering lamp with a grille in it.
function rearFoot({ put, addBox }) {
  const strip = (upper, lower, group, id, heart) => {
    for (let i = 1; i < upper.length; i++) put(id, [upper[i - 1], upper[i], lower[i], lower[i - 1]], heart, group);
  };
  const top = [[-.4865, .1060, 0], [-.4840, .1040, .0900], [-.4790, .0995, .1414], [-.4680, .0750, .1500], [-.4610, .0405, .1709]];
  const edge = [[-.5035, .0870, 0], [-.5010, .0860, .0900], [-.4885, .0855, .1375], [-.4745, .0640, .1420], [-.4690, .0405, .1540]];
  const lip = [mix(edge[0], edge[1], .378), ...edge.slice(1)], under = lip.map(([x, up, z], i) => i < 3 ? [x + .0015, up - .0050, z - (i > 1 ? .0010 : 0)] : [x, up, z]);
  const deep = [[-.4700, .0790, .0340], [-.4700, .0780, .0900], [-.4620, .0760, .1290], [-.4560, .0580, .1340], [-.4500, .0400, .1450]];
  strip(top, edge, 70, gear, [-.44, .04, .06]);
  strip(lip.slice(0, 3), under, 71, gear, [-.44, .07, .10]);
  strip(under, deep, 72, trim, [-.46, .20, .30]);
  // The lamp.
  const face = [edge[0], lip[0], [-.4965, .0465, .0165], [-.4965, .0465, 0]];
  put(gear, face, [-.40, .07, 0], 73);
  put(gear, [face[1], face[2], [-.4650, .0465, .0165], [-.4650, .0890, .0340]], [-.48, .07, 0], 74);
  put(trim, [[-.5027, .0755, 0], [-.5027, .0755, .0188], [-.4995, .0550, .0104], [-.4995, .0550, 0]], [-.40, .07, 0], 76);
  // The fins.
  const fin = [[-.4920, .0800], [-.4800, .0395], [-.4600, .0415], [-.4600, .0800]], [far, near] = [.0815, .0755].map(z => fin.map(([x, up]) => [x, up, z]));
  put(gear, far, [-.47, .06, 0], 77);
  put(gear, near, [-.47, .06, .20], 78);
  put(gear, [far[0], far[1], near[1], near[0]], [-.40, .06, .078], 79);
  // Outside the legs the paint comes down to the wheel as a post, with a black wedge between the two that runs out over the ground.
  const post = [[-.3705, .0720, .2010], [-.4005, .0750, .1920], [-.3885, .0235, .1925], [-.3630, .0250, .1965]];
  put(bare, post, [-.38, .05, .05], 80);
  put(trim, [post[0], post[3], [-.3630, .0250, .150], [-.3705, .0720, .150]], [-.45, .05, .17], 81);
  put(gear, [[-.3980, .0640, .1928], post[2], [-.4280, .0330, .1880], [-.4280, .0465, .1840]], [-.40, .05, .05], 82);
  put(gear, [[-.4280, .0465, .1840], [-.4640, .0455, .1580], [-.4640, .0400, .1709], [-.4280, .0330, .1880]], [-.44, -.10, .10], 84);
  // The cover of the towing eye.
  addBox(plate, [-.4965, .1180, -.0857], [.003, .006, .008]);
}

// What the cabin and the rear window stand on is never seen.
const onDeck = (level, x) => level > (x < -.371 ? 99 : x < -.347 ? 8 : x < -.285 ? 7 : x > -.160 && x < .090 ? 5 : 99) ? null : paint;

// Length, breadth, height and wheelbase are close to 4380, 1865, 1290 and 2470 mm, on 19 inch wheels. Hardly a line
// of it is straight: the waist draws in at the doors, the wings swell over the wheels, and both ends are round.
// It wears the kit of a car for drifting: fenders bolted over its wings, a lip whose ends stand up, sills, and a
// broad wing that hangs from two bowed necks over the edge of the lid.
export default {
  stock: { arches: { front: .218, rear: .226, shaped: false }, slim: .985, curves, tone: onDeck, tail: worksTail, exhausts: [[[-.487, .058, -.130], .0150], [[-.487, .058, .130], .0150]] },
  axles: { front: .279, rear: -.285 }, track: .200, beltline: .215, flank,
  // The gaps of the door, from the mirror round its foot to the corner of the window, and the crease where the blade begins on its foot.
  seams: { gaps: [[[.100, .193], [.112, .150], [.112, .079], [.108, .052], [-.120, .056], [-.148, .070], [-.176, .102], [-.196, .137], [-.2035, .160], [-.2025, .172], [-.183, .197]]],
    creases: [[[.008, .050], [-.006, .063], [-.020, .076], [-.040, .083], [-.094, .0905]]] },
  wheel: { radius: .0755, rim: .74, breadth: .064, camber: { front: .09, rear: .03 }, dish: .016, hub: .27,
    spokes: every(5, at => at).flatMap(at => [-1, 1].map(s => ({ at: at + s * .13, lean: s * .15, wide: [.17, .13, .15] }))) },
  arches: { front: .230, rear: .231, reach: .072, soft: true, shaped: true },
  top: { upper: .968, drop: .013, out: [.90, .80, .66, .49, .32, .16, 0], rise: [0, .42, .74, .91, .98, 1] },
  curves: cutBack,
  // What lies wholly under the rear fender has no need to be round.
  tone: (level, x) => (level === 4 && x < -.285 || level === 3 && x < -.223) && x > -.347 ? bare : onDeck(level, x),
  // One wide mouth, that the slanted struts of `extras` part in three. Under its middle the bumper is black down to the ground,
  // and under its sides a painted lip rises toward the corners, where the mouth ends high and pointed.
  // The lip of the kit covers the splitter from below.
  nose: { from: .385, round: .84, lip: { reach: -.004, covered: true }, turns: [0, .20, .40, .60, .78, .86, 1],
    middles: [[.486, .034], [.497, .044], [.503, .092], [.504, .112], [.494, .134], [.470, .153]],
    openings: [{ levels: [1, 2], columns: [2, 6], deep: .030, kind: trim }],
    cells: (level, k) => level === 0 && k > 3 ? dark : paint,
    lift: (level, k) => level === 2 ? [0, .004, .010, .010, .004, .001, -.002][k] : level === 1 ? [0, .004, .018, .014, .003, 0, 0][k] : 0 },
  // With the kit the paint ends in a level line over the diffuser, and comes down to the ground outside it. The black under
  // that line lies deep, behind the diffuser.
  tail: { ...worksTail,
    middles: [[-.455, .046], [-.486, .105], ...worksTail.middles.slice(2)],
    cells: (level, k) => level ? paint : [bare, dark][k] ?? trim,
    lift: (level, k) => (level === 1 ? [0, -.043, -.049, .001, 0, 0, 0] : level === 0 ? [0, -.021, -.010, 0, 0, 0, 0] : [])[k] ?? 0 },
  // It has its own diffuser, in `rearFoot`.
  plain: true,
  cabin: {
    belt: { at: [-.400, -.290, -.215, -.160, -.10, .0, .092, .132], up: [.216, .216, .214, .209, .206, .204, .202, .201], out: [.098, .134, .154, .164, .169, .170, .166, .152] },
    rail: { at: [-.255, -.225, -.190, -.155, -.115, -.06, -.008, .012], up: [.259, .266, .2715, .276, .2795, .281, .276, .268], out: [.098, .108, .116, .122, .126, .129, .128, .123] },
    // The side window narrows to a point behind the door. The pillar ahead of it is black, so that the glass runs round the front in one piece.
    panes: { 2: [.236, .240], 3: [.219, .263] },
    screen: { bow: [.042, .022] }, rear: { bow: [-.030, -.018] }, crown: { front: .013, rear: .012, high: .002 }, bubble: .0055, glazed: [2, 3, 4, 5, 6],
  },
  lensed: true, bulbs: [0, -1],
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
    // The tail lamp is a leaf that lies round the corner and points at the middle, nearly black, with a loop of light in its
    // broad end and a line from there to its point.
    { end: -1, pitch: radians(6), scale: .000538, at: { picture: [1435, 838], along: -.49, up: .196, across: 0 }, bands: [
      [trim, [
        [[1080, 876], [1086, 860], [1093, 845], [1118, 832], [1170, 831], [1230, 834], [1302, 847]],
        [[1082, 902], [1092, 902], [1104, 901], [1142, 896], [1187, 887], [1242, 873], [1302, 854]],
      ], 3, .0024],
      [taillight, [[[1092, 858], [1103, 843], [1122, 837], [1168, 836], [1212, 840]], [[1101, 862], [1111, 853], [1126, 847], [1166, 846], [1198, 849]]], 1, .0060],
      [taillight, [[[1198, 849], [1180, 862], [1156, 871], [1122, 877], [1101, 878]], [[1212, 840], [1196, 868], [1162, 882], [1122, 889], [1091, 892]]], 1, .0060],
      [taillight, [[[1092, 858], [1088, 875], [1091, 892]], [[1101, 862], [1098, 870], [1101, 878]]], 1, .0060],
      [taillight, [[[1222, 841], [1256, 843], [1294, 849]], [[1220, 851], [1254, 852], [1290, 854]]], 1, .0060],
    ] },
  ],
  mirror: { at: [.060, .214, .200], dark: true }, exhausts: [[[-.4944, .0574, -.1190], .0125], [[-.4944, .0574, .1190], .0125]],
  mount: { broad: .85, lip: .74 },
  wing: { along: -.462, up: .272, breadth: .412, stand: .070, chord: .076, plates: 1.9, small: .60, swan: true },
  extras({ kit, face, addBox, addMark, addTop, addSide, front, put, skin, section }) {
    // A place on the upper or the lower edge of the mouth, by how far out it is, and a little beyond that edge.
    const edge = (level, out) => {
      const row = front[level], k = row.findIndex(point => point[2] <= out), [a, b] = [row[k - 1], row[k]], [x, up] = mix(a, b, (a[2] - out) / (a[2] - b[2]));
      return [x + .002, up + (level > 1 ? .003 : -.003), out];
    };
    // The struts stand wide at the ground and lean in under the nose, so that the middle of the mouth is a trapeze.
    const strut = [edge(1, .077), edge(2, .054), edge(2, .080), edge(1, .106)], deep = strut.map(([x, up, out], i) => [x - .028, up, out + (i < 2 ? .004 : -.004)]);
    put(paint, strut, [.3, .07, .07], 50);
    put(paint, [strut[0], strut[1], deep[1], deep[0]], [.48, .07, .2], 51);
    put(paint, [strut[2], strut[3], deep[3], deep[2]], [.48, .07, 0], 52);
    if (kit) for (const up of [.058, .070, .082]) {
      const bar = [[.472, .003], [.476, .003], [.476, -.003], [.472, -.003]].map(([x, y]) => [-.05, .05].map(z => [x, up + y, z]));
      for (const i of [1, 2, 3]) face(plate, [...bar[i - 1], ...[...bar[i]].reverse()], [.474, up, 0]);
    }
    // The slit under the headlamp, that lets the air out past the front wheel.
    addSide(trim, [[[.391, .134], [.395, .121], [.403, .109], [.415, .097]], [[.406, .134], [.411, .122], [.415, .110], [.418, .099]]], 1, .0026);
    if (!kit) {
      // Another runs down the bumper from the corner of each tail lamp.
      addSide(trim, [[[-.409, .154], [-.412, .140], [-.419, .124], [-.430, .108]], [[-.416, .154], [-.420, .140], [-.426, .125], [-.433, .110]]], 1, .0024);
      // The plate, on the paint above the black foot, and in the middle of that the lamp for fog, under the one for reversing.
      addBox(plate, [-.5015, .132, 0], [.004, .026, .068]);
      for (const [wide, high, narrow, low] of [[.0225, .098, .0205, .091], [.0175, .087, .0115, .062]]) {
        const at = (out, up) => [-.4795 - (up - .044) * .26, up, out];
        put(high > .09 ? plate : reflector, [at(0, low), at(narrow, low), at(wide, high), at(0, high)], [0, .07, 0], 53);
      }
    } else {
      // The plate in its black frame stands on the diffuser.
      addBox(trim, [-.4935, .1215, 0], [.012, .0310, .0700], { pitch: -.20 });
      put(plate, [[-.4977, .1325, 0], [-.4977, .1325, .0300], [-.5023, .1095, .0300], [-.5023, .1095, 0]], [-.40, .12, 0], 83);
      rearFoot({ put, addBox });
    }
    // The handle of the door stands on its shoulder.
    const grip = [[-.1165, .1625], [-.1300, .1720], [-.1500, .1755], [-.1680, .1725], [-.1570, .1620], [-.1310, .1575]].map(([x, up]) => [x, up, skin(x, up) + .0018]);
    for (let i = 0; i < 6; i++) put(bare, [grip[i], grip[(i + 1) % 6], [-.1420, .1675, skin(-.142, .1675) + .0060]], [-.142, .1665, .10], 90, true);
    // The short slit on the wing beside the bonnet.
    addTop(trim, [[[.198, .146], [.186, .164], [.168, .184]], [[.192, .143], [.177, .162], [.163, .183]]], 1, .0024);
    // Black corners at the feet of the bumpers, that rise toward the wheels.
    if (!kit) {
      addSide(dark, [[[.372, .076], [.392, .064], [.420, .046]], [[.372, .042], [.392, .042], [.420, .042]]]);
      addSide(dark, [[[-.378, .086], [-.399, .076]], [[-.378, .056], [-.399, .058]]], 2, .0040);
      return;
    }
    wideBody({ put, skin, section, front });
    // Two dark grilles let the heat out of the bonnet.
    addTop(trim, [[[.322, .052], [.280, .066], [.240, .078], [.200, .088]], [[.318, .078], [.280, .094], [.240, .108], [.204, .118]]], 2, .0024);
  },
};
