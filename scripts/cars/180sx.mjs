import { every, mix, radians, foldedAway } from './common.mjs';
import { materials } from '../car-mesh.mjs';
import { hatch, hatchLamps, hatchRear, moulding, pillars, skirts, spoiler, towEye } from './hatch.mjs';

const { paint, trim, dark, gear, plate, headlight, amber, bare } = materials;

// The page splits every face of paint in four and rounds it, so the panels of the kit get by with few of them. Their narrow
// edges are `bare`, which stays as it is.

// With the kit its own wings are cut back, and the fenders stand on what is left of them.
export const cutBack = { stations: [-.08, .02, .11], half: [[-.42, .188], [-.34, .193], [-.242, .195], [-.15, .195], [0, .193], [.12, .194], [.22, .195], [.303, .195], [.36, .192], [.40, .187]] };

// What the panels cover is dark, as what one sees past the wheels is.
export const shell = (level, x) => level < 4 && (x < -.323 ? x > -.42 && level > 2 : x < -.161 || (x > .222 && x < .384) || (x > .384 && x < .40 && level % 3 > 0)) ? trim : paint;

// The wide body of the kit, measured on photographs of it. Its panels are glued on and have no bolts: they swell out of the
// sides, flare round the wheels, and end in edges of their own.
export function panels({ put, section, front: nose, back }) {
  const { front, rear } = hatch.axles, radius = .0715;
  // How far out the car is at a height, also over the shoulder, where the lines of its section run inward.
  const skin = (x, up) => {
    const grid = x > .40 ? nose : x < -.42 ? back : null, line = grid ? grid.map(row => {
      const k = Math.max(1, row.findIndex(point => Math.abs(point[0]) >= Math.abs(x))), [a, b] = [row[k - 1], row[k]];
      return mix(a, b, Math.max(0, Math.min(1, (x - a[0]) / (b[0] - a[0])))).slice(1);
    }) : section(x);
    const i = Math.max(1, line.findIndex(([high]) => high >= up)), [a, b] = [line[i - 1], line[i]];
    return a[1] + (b[1] - a[1]) * Math.max(0, Math.min(1, (up - a[0]) / (b[0] - a[0] || 1)));
  };
  const on = ([x, up], off = .0015) => [x, up, skin(x, up) + off];
  const clear = ([x, up, z]) => [x, up, Math.max(z, skin(x, up) + .0012)];
  const arc = axle => ([degrees, r, out]) => [axle + Math.cos(radians(degrees)) * r, radius + Math.sin(radians(degrees)) * r, out];
  // The faces between lines that follow one another, as one round where they are `soft`.
  const sheet = (lines, group, { id = paint, soft = true, inside } = {}) => {
    for (let k = 1; k < lines.length; k++) for (let i = 1; i < lines[k].length; i++) {
      const [a, b, c, d] = [lines[k - 1][i - 1], lines[k - 1][i], lines[k][i], lines[k][i - 1]];
      put(id, [a, b, c, d], inside ?? [(a[0] + c[0]) / 2, .12, .05], group, soft);
    }
  };
  // The dark wall that an arch turns in toward the wheel. It starts a little nearer to the wheel than the paint.
  const wall = (line, axle) => {
    const near = line.map(([x, up, z]) => [axle + (x - axle) * .985, radius + (up - radius) * .985, z - .0008]);
    for (let i = 1; i < near.length; i++) {
      const [a, b] = [near[i - 1], near[i]], away = [a, b].map(([x, up]) => [axle + (x - axle) * 3, radius + (up - radius) * 3]);
      put(trim, [a, b, [b[0], b[1], b[2] - .050], [a[0], a[1], a[2] - .050]], [(away[0][0] + away[1][0]) / 2, (away[0][1] + away[1][1]) / 2, a[2]], 8);
    }
  };
  // A side between an upper and a lower line. Without the wheel it would come down to `flat`, and it flares from there to
  // the lower line, the more the nearer it comes to it.
  const swell = (upper, lower, flat, { shares = [0, .34, .64, .84, 1], round = 1, flare = 2 } = {}) => shares.map(t => upper.map((point, i) => {
    const [x, up] = mix(point, lower[i], t);
    return [x, up, point[2] + (flat[i] - point[2]) * t ** round + (lower[i][2] - flat[i]) * t ** flare];
  }));
  // The same between lines with twice as many places from the line `at` on: one with fewer takes every second of them.
  const spread = (lines, at, group) => {
    const half = line => line.filter((_, i) => i % 2 === 0);
    sheet(lines.slice(0, at).map(half), group);
    const [few, many] = [half(lines[at - 1]), lines[at]];
    for (let i = 1; i < few.length; i++) for (const face of [[few[i - 1], many[2 * i - 2], many[2 * i - 1]], [few[i - 1], many[2 * i - 1], few[i]], [few[i], many[2 * i - 1], many[2 * i]]]) put(paint, face, [face[1][0], .12, .05], group, true);
    sheet(lines.slice(at), group);
  };
  // The end of a panel turns in to the car.
  const hem = (line, ahead, group) => sheet([line, line.map(([x, up]) => [x + ahead, up, skin(x + ahead, up) - .0015])], group, { id: bare, inside: [line[0][0] - ahead * 9, .12, .10] });
  return { on, skin, clear, arc: { front: arc(front), rear: arc(rear) }, sheet, spread, wall: { front: line => wall(line, front), rear: line => wall(line, rear) }, swell, hem };
}

// Behind, from the door to the tail lamp: a narrow shoulder, a ridge that begins at the door and grows sharper toward the
// tail, and a side that flares round the wheel. Behind the wheel a box with an open end hangs under it.
export function rearFender(kit) {
  const { put } = kit, { on, skin, arc, sheet, spread, wall, swell, hem } = panels(kit);
  const along = [-.1155, -.126, -.140, -.156, -.172, -.190, -.212, -.234, -.256, -.280, -.305, -.332, -.357, -.382, -.408];
  const edge = along.map((x, i) => on([x, .1935 + .0055 * Math.min(1, i / 9)]));
  const ridge = [on([along[0], .1890], .0020)[2], .1890, .1925, .1965, .1990, .2010, .2025, .2030, .2030, .2025, .2015, .1995, .1965, .1930, .1890].map((out, i) => [along[i], .1890 - Math.max(0, i - 7) * .0005, out]);
  const arch = [[11, .0820, .2170], [24, .0790, .2170], [41, .0775, .2160], [57, .0770, .2160], [73, .0770, .2160], [90, .0770, .2160], [106, .0775, .2160], [124, .0790, .2170], [146, .0860, .2180]].map(arc.rear);
  const low = [on([-.1115, .0870], .0022), [-.127, .0870, .1995], [-.1450, .0870, .2075], ...arch, [-.345, .1275, .2070], [-.376, .1310, .2000], [-.414, .1360, .1945]];
  const flat = [low[0][2], .1970, .2000, .2020, .2030, .2035, .2040, .2040, .2040, .2040, .2030, .2020, .2000, .1975, .1945];
  const side = swell(ridge, low, flat);
  side.forEach(line => { line[0] = on(line[0], .0022); });
  sheet([edge, ridge].map(line => line.filter((_, i) => i % 2 === 0)), 20);
  spread(side, 2, 21);
  hem([edge[0], ...side.map(line => line[0])], .0030, 22);
  // Its upper corner is drawn out into a point over the lamp, and the end below it is a clean edge.
  const tip = on([-.443, .1930], .001), end = side.map(line => line.at(-1));
  put(paint, [edge.at(-1), end[0], tip], [-.42, .12, .05], 20, true);
  const inner = end.map(([x, up], i) => i ? [-.4245 - .010 * (1 - i / (end.length - 1)) ** 3, up, skin(-.4245, up) - .002] : tip);
  sheet([end, inner], 23, { id: bare, inside: [-.38, .15, .12] });
  wall.rear(low.slice(3, 12));
  // The box: a little prouder than the side above it, so that the light catches its upper edge.
  const top = [[-.3130, .1190, .2220], [-.345, .1268, .2105], [-.376, .1303, .2035], [-.413, .1345, .1985]], foot = [[-.3300, .0880, .2170], [-.3560, .0915, .2090], [-.3830, .0945, .2030], [-.413, .0980, .1985]];
  sheet([low.slice(-4), top], 24, { id: bare, inside: [-.36, .05, .15] });
  sheet([top, foot], 25);
  sheet([foot, foot.map(([x, up]) => [x, up + .002, skin(x, up) - .004])], 26, { id: trim, inside: [-.36, .15, .18] });
  wall.rear([top[0], mix(top[0], foot[0], .5), foot[0]]);
  // Its end is a frame round a dark hollow.
  const back = [[-.4130, .1345, .1985], [-.4130, .0980, .1985], [-.4150, .0990, .1840], [-.4150, .1355, .1840]], heart = [-.4140, .1168, .1912];
  const hole = back.map(([x, up, z]) => [x, up + Math.sign(heart[1] - up) * .0032, z + Math.sign(heart[2] - z) * .0028]), deep = hole.map(([x, up, z]) => [x + .016, up, z]);
  for (let k = 0; k < 4; k++) {
    const n = (k + 1) % 4;
    put(bare, [back[k], back[n], hole[n], hole[k]], [-.38, .117, .19], 27);
    put(dark, [hole[k], hole[n], deep[n], deep[k]], mix(hole[k], heart, -2), 28);
  }
  put(trim, deep, [-.38, .117, .19], 29);
}

// The side step: a post before the rear wheel that swells out of the door, a tall one behind the front wheel, and between
// them a low step whose upper face leans in to the door. A black board lies under it and rises into it in the middle.
export function sideStep(kit) {
  const { put } = kit, { on, skin, sheet } = panels(kit);
  const cuts = [
    [[-.1615, .0871, .2170], [-.1617, .0620, .2172], [-.1620, .0410, .2182], [-.1630, .0225, .2205]],
    [[-.1450, .0870, .2075], [-.1445, .0620, .2090], [-.1440, .0408, .2145], [-.1440, .0225, .2200]],
    [[-.1270, .0870, .1995], [-.1260, .0610, .2020], [-.1240, .0406, .2115], [-.1240, .0225, .2195]],
    [on([-.1115, .0870], .0022), on([-.1090, .0600], .0040), [-.1070, .0404, .2095], [-.1070, .0225, .2190]],
    [on([-.0850, .0660], .0004), on([-.0850, .0520], .0012), [-.0850, .0402, .2080], [-.0850, .0225, .2185]],
    [on([.1520, .0620], .0004), on([.1520, .0510], .0012), [.1520, .0400, .2080], [.1520, .0225, .2180]],
  ];
  // The step breaks at a line that fades away toward the rear wheel.
  sheet([0, 1, 2, 3].map(k => cuts.map(cut => cut[k])), 40, { soft: false });
  // The post is a box with a rounded edge toward the door, and the step runs into it.
  const tall = [.0850, .0400, .0225], post = (x, lean, out) => tall.map(up => [x + lean * (.0850 - up), up, out + (.0850 - up) * .145]);
  const [near, bend, ahead] = [[.2055, .2085, .2180].map((out, k) => [.1705, tall[k], out]), post(.1740, 0, .2085), post(.2060, .02, .2090)];
  sheet([near, bend, ahead], 41, { inside: [.185, .05, .10] });
  sheet([[on([.1580, .0850], .0010), [.1580, .0400, .2080], [.1580, .0225, .2180]], near], 42, { id: bare, soft: false, inside: [.20, .06, .15] });
  sheet([cuts.at(-1).slice(1), [on([.1580, .0510], .0012), [.1580, .0400, .2080], [.1580, .0225, .2180]]], 40, { soft: false });
  put(bare, [near[0], bend[0], ahead[0], [.2060, .0862, .1900], [.1580, .0862, .1880]], [.19, 0, .19], 43);
  // The ends that look at the wheels.
  sheet([ahead, ahead.map(([x, up, z]) => [x - .003, up, z - .034])], 44, { id: bare, inside: [.10, .05, .19] });
  sheet([cuts[0], cuts[0].map(([x, up, z]) => [x, up, z - .040])], 44, { id: trim, inside: [-.06, .05, .19] });
  // The board, and the part of it that stands in the step.
  const step = [[-.0980, .0225], [-.0880, .0350], [.1560, .0345], [.1660, .0225]].map(([x, up]) => [x, up, .2205 - (up - .0225) * .52]);
  put(gear, step, [.03, .03, .1], 45);
  const rim = [[-.1660, .2235], [.2090, .2220]], board = [.0225, .0165].map(up => rim.map(([x, z]) => [x, up, z]));
  sheet(board, 46, { id: gear, soft: false });
  put(gear, [...board[0], [.2090, .0225, .2000], [-.1660, .0225, .2000]], [0, 0, .21], 47);
  for (const [i, way] of [[0, -1], [1, 1]]) put(gear, [board[0][i], board[1][i], [rim[i][0], .0165, .190], [rim[i][0], .0225, .190]], [rim[i][0] - way * .1, .02, .20], 48);
  // The gap over the post before the rear wheel.
  const line = cuts.slice(0, 4).map(cut => cut[0]);
  sheet([line, line.map(([x, up, z]) => [x, up - .0011, z])].map(row => row.map(([x, up, z]) => [x, up, z + .0008])), 49, { id: trim, soft: false });
}

// In front, from the door to the end of the arch ahead of the wheel. Behind the wheel the panel lies deeper than the arch,
// and a step leads from the one to the other. `upper` is its edge on the car, and `ahead` are the last two places of its
// lower edge, beyond the arch. Where it stops it stands `end`
// clear of the car, and rounds over as quickly as `brow` tells. Tells those lines, for what goes on from there.
export function frontFender(kit, { upper, ahead, fade = [.1935, .1880, .1820], end = .0022, brow = .85 }) {
  const { on, skin, arc, sheet, spread, wall, hem, clear } = panels(kit);
  const over = [[137, .0815, .2160], [122, .0790, .2155], [105, .0778, .2145], [88, .0775, .2135], [70, .0775, .2125], [54, .0780, .2110], [40, .0800, .2095], [27.5, .0830, .2075]].map(arc.front);
  const shelf = [over.at(-1), ...ahead];
  const step = [[.1690, .1360, .1980], [.1940, .1335, .2040], [.2180, .1305, .2100]];
  const low = [...step, ...over, ...shelf.slice(1)].map(clear), edge = upper.map(point => on(point, -.0012));
  // From its upper edge, which lies in the car, it rounds over to an upright side and flares from there to the arch.
  const flat = [.1965, .2005, .2035, .2050, .2055, .2055, .2045, .2025, .2000, .1970, ...fade];
  const side = [0, .22, .50, .76, 1].map(t => edge.map(([x, up, out], i) => {
    const [foot, low1, lift] = [low[i], low[i][1], up - low[i][1]], bend = [out, out + (flat[i] - out) * (brow + (.85 - brow) * Math.min(1, (edge.length - 1 - i) / 5)), flat[i], foot[2]], high = [up, up - lift * .16, low1 + lift * .38, low1];
    const at = ([a, b, c, d]) => a * (1 - t) ** 3 + 3 * b * t * (1 - t) ** 2 + 3 * c * t * t * (1 - t) + d * t ** 3;
    return [x + (foot[0] - x) * t, at(high), t && t < 1 ? Math.max(at(bend), skin(x + (foot[0] - x) * t, at(high)) + end + (.0022 - end) * Math.min(1, (edge.length - 1 - i) / 3)) : at(bend)];
  }));
  spread(side, 3, 31);
  hem(side.map(line => line[0]), -.0045, 32);
  // The step, and the deeper panel under it down to the side step.
  const under = [...step, over[0]].map(([x, up], i) => [x - (i === 3 ? .0035 : 0), up - .0020, [.1960, .1975, .1990, .2000][i]]), sill = [[.1690, .0855, .2000], [.1820, .0855, .2010], [.1950, .0855, .2015], [.2070, .0855, .2020]];
  for (const [from, id] of [[0, bare], [2, trim]]) sheet([[...step, over[0]], under].map(line => line.slice(from, from ? 4 : 3)), 33, { id, inside: [.21, .30, .20] });
  const curved = t => under.map((point, i) => { const [x, up, z] = mix(point, sill[i], t); return [x - Math.sin(t * Math.PI) * .0040 * i / 3, up, z]; }), panel = [0, .5, 1].map(curved);
  sheet(panel, 34);
  hem(panel.map(line => line[0]), -.0045, 32);
  wall.front(low.slice(3, 11));
  wall.front(panel.map(line => line.at(-1)));
  return { side, low, shelf };
}

// Ahead of the wheel the fender of the 180SX runs out over the bumper in a point. Its arch ends in a small shelf, and the
// panel goes on below it down to the lip. `seam` is the line where the bumper begins, from its top down, and that point.
function frontCorner(kit, seam) {
  const { put } = kit, { on, sheet, wall, clear } = panels(kit), [head, waist, foot] = seam.map(point => on(point));
  const { side, low, shelf } = frontFender(kit, {
    upper: [[.160, .1930], [.180, .1920], [.202, .1905], [.226, .1880], [.250, .1845], [.275, .1810], [.300, .1765], [.325, .1710], [.349, .1645], [.372, .1575], [.392, .1505], [.408, .1455], [.4225, .1415]],
    ahead: [[.3985, .1115, .1960], on([head[0], .1130])] });
  put(paint, [side[0].at(-1), on(seam[3], -.0012), low.at(-1), ...side.slice(1, -1).map(line => line.at(-1)).reverse()], [.40, .10, .05], 31, true);
  // The shelf, the panel between it and the seam, and the corner of the lip under that.
  const tuck = [clear([shelf[0][0] + .0035, shelf[0][1] - .0030, shelf[0][2] - .0100]), ...shelf.slice(1)], brow = [[.3890, .0890, .1950], [(.3890 + waist[0]) / 2, .0885, .1890], waist].map(clear), base = [[.3895, .0530, .1935], [(.3895 + foot[0]) / 2, .0515, .1885], foot].map(clear);
  put(trim, [shelf[0], shelf[1], tuck[0]], [.40, .30, .19], 35);
  sheet([tuck, brow, base], 31);
  wall.front([tuck[0], brow[0], base[0]]);
  // The gaps beside the bumper and between the two parts.
  const gap = (a, b, [dx, dy]) => put(trim, [a, b, [b[0] + dx, b[1] + dy, b[2]], [a[0] + dx, a[1] + dy, a[2]]].map(([x, up, z]) => [x, up, z + .0007]), [.40, .09, .05], 37);
  for (const [a, b] of [[head, shelf[2]], [shelf[2], waist], [waist, foot]]) gap(clear(a), clear(b), [.0011, 0]);
  for (let i = 1; i < 3; i++) gap(brow[i - 1], brow[i], [0, -.0010]);
}

// The lip: a skirt of paint that flares out under the bumper, a black board below it, and a plank before the mouth.
export function frontLip(kit, { mouth = .080, behind = [[.3895, .0525, .1935], [.4210, .0500, .1815]], corner = [.4110, .2075] } = {}) {
  const { put, front } = kit, { sheet } = panels(kit);
  const root = [...behind, ...front[1].slice(1).map(([x, up, z]) => [x + .0010, up - .0010, z ? z + .0010 : 0])];
  const rim = [[.3905, .0310, .2000], [.4120, .0315, .1960], [.4420, .0320, .1865], [.4770, .0320, .1720], [.5010, .0315, .1420], [.5080, .0305, .0950], [.5095, .0300, .0580], [.5110, .0300, 0]];
  const waist = root.map((point, i) => { const [x, up, z] = mix(point, rim[i], .30); return [x, up - (point[1] - rim[i][1]) * [.05, .10, .18, .25][Math.min(i, 3)], z]; });
  sheet([root, waist, rim], 50, { inside: [.36, .10, 0] });
  const under = rim.map(([x, , z]) => [x - .001, .0262, z ? z - .001 : 0]);
  sheet([rim, under], 51, { id: bare, inside: [.36, .03, 0] });
  const outer = [[.3820, .2040], corner, [.4530, .1905], [.4940, .1680], [.5095, .1440], [.5155, .1050], [.5175, .0600], [.5185, 0]], [upper, lower] = [.0262, .0205].map(up => outer.map(([x, z]) => [x, up, z]));
  sheet([under, upper], 52, { id: gear, inside: [.45, -1, .1] });
  sheet([upper, lower], 53, { id: gear, inside: [.36, .023, 0] });
  put(gear, [upper[0], lower[0], [.3820, .0205, .170], [.3820, .0262, .170]], [.45, .023, .18], 54);
  put(trim, [root[0], waist[0], rim[0], under[0], [.3895, .0262, .175], [.3895, root[0][1], .175]], [.45, .04, .18], 55);
  // The dark slot, and the plank that lies before it.
  const at = (share, off, z) => { const a = root.at(-1), b = rim.at(-1); return [a[0] + (b[0] - a[0]) * share + off, a[1] + (b[1] - a[1]) * share, z]; };
  put(trim, [at(.10, .0018, 0), at(.10, .0008, mouth), at(1, .0018, mouth), at(1, .0030, 0)], [.40, .04, 0], 56);
  const plank = [[.5050, .0385], [.5165, .0350], [.5165, .0305]], wide = mouth + .004;
  for (let k = 1; k < 3; k++) put(gear, [[...plank[k - 1], 0], [...plank[k - 1], wide], [plank[k][0], plank[k][1], wide], [plank[k][0], plank[k][1], 0]].map(([x, up, z]) => [x - (z ? .0030 : 0), up, z]), [.45, 0, 0], 57 + k);
  put(gear, plank.map(([x, up]) => [x - .0030, up, wide]).concat([[.5030, .0305, wide]]), [.50, .03, 0], 59);
}

// A slim blade that comes down from the wheel along the lip and turns forward.
function canard({ put }) {
  const outer = [[.3920, .0725, .2035], [.4090, .0705, .2030], [.4210, .0620, .2015], [.4340, .0520, .1990], [.4520, .0445, .1930], [.4740, .0405, .1810], [.4940, .0400, .1640], [.5060, .0415, .1430]];
  const inner = [[.3920, .0735, .1900], [.4070, .0715, .1850], [.4170, .0635, .1810], [.4300, .0535, .1790], [.4460, .0460, .1750], [.4650, .0420, .1630], [.4830, .0415, .1480], [.4960, .0425, .1320]];
  const lift = line => line.map(([x, up, z], i) => [x + [0, .003, .003, .002, .001, 0, 0, 0][i], up + .0040, z]), [over, within] = [lift(outer), lift(inner)];
  for (let i = 1; i < outer.length; i++) for (const [a, b, inside, group] of [[outer, over, [.40, .05, 0], 61], [over, within, [.44, -1, .1], 62], [outer, inner, [.44, 1, .1], 63]]) put(gear, [a[i - 1], a[i], b[i], b[i - 1]], inside, group);
  for (const [i, x] of [[0, .45], [7, .40]]) put(gear, [outer[i], over[i], within[i], inner[i]], [x, .05, .16], 64);
}

// The lamps that come up out of the bonnet. The lid hangs at its rear edge and carries the lamp under its front one. They stand as
// they are told here when they are up. Folded away the lid lies in the skin of the bonnet.
const hinge = [.3799, .1598], up = radians(38.73);
const pods = { hinge, up, by: 'button', hides: true, shape({ put: place }) {
  const inBonnet = foldedAway(hinge, up), heart = [.40, .16, .118], lid = (x, y) => [[x, y, .0825], [x, y, .1535]], [rear, edge, lip] = [lid(.374, .1665), lid(.434, .1895), lid(.4345, .1850)];
  const put = (id, corners, group) => place(id, corners.map(inBonnet), inBonnet(heart), group);
  put(bare, [...rear, edge[1], edge[0]], 41);
  put(bare, [...edge, lip[1], lip[0]], 42);
  for (const i of [0, 1]) put(gear, [rear[i], edge[i], [.431, .140, edge[i][2]], [.374, .140, edge[i][2]]]);
  put(gear, [...lid(.431, .187), ...lid(.431, .140).reverse()]);
  put(headlight, [[.4325, .1820, .0885], [.4325, .1820, .1475], [.4325, .1570, .1475], [.4325, .1570, .0885]]);
} };
// Their lids as they lie, and the bonnet between them, for a car as broad as that.
const lidsOf = broad => ({ lids: [[[.3770, .0800], [.3770, .1560], [.4180, .1560], [.4460, .1500], [.4460, .0800]]].map(lid => lid.map(([x, z]) => [x, z * broad])),
  bonnet: [[.273, .152], [.3712, .1403], [.3712, .0742], [.4440, .0742], [.4560, 0]].map(([x, z]) => [x, z * broad]) });

export default {
  stock: { arches: { front: .211, rear: .213, shaped: false }, tone: undefined, slim: .95, curves: hatch.curves, ...lidsOf(.95) },
  ...hatch, ...lidsOf(1), pods,
  arches: { ...hatch.arches, shaped: true }, curves: { ...hatch.curves, ...cutBack }, plain: true, skirt: -.022, tone: shell,
  wheel: { radius: .0715, rim: .735, breadth: .060, camber: { front: .10, rear: .035 }, dish: .016, hub: .28,
    spokes: every(9, at => ({ at, wide: [.20, .13, .17] })) },
  // A low nose like a wedge, with the bumper of the Type X: the mouth is in three parts over a chin in the color of the car.
  nose: { from: .40, soft: true, round: .74, lip: { reach: -.014 }, turns: [0, .16, .40, .62, .83, .89, 1],
    middles: [[.507, .028], [.501, .047], [.503, .080], [.502, .097], [.492, .122], [.468, .137]],
    openings: [
      { levels: [1, 2], columns: [5, 6], deep: .034, kind: trim },
      { levels: [1, 2], columns: [2, 4], deep: .022, kind: trim },
    ],
    lift: (level, k) => level === 1 ? [0, .004, .008, .004, .002, -.003, -.003][k] : level === 2 ? [0, 0, -.002, .001, .001, -.002, -.002][k] : 0 },
  exhausts: [[[-.505, .060, -.108], .0145]],
  lensed: true,
  mount: { lip: .8025 },
  wing: { along: -.452, up: .269, breadth: .388, stand: .088, chord: .066, plates: 1.7, small: .65 },
  extras({ kit, asWing, addInlay, addBox, addRod, addSide, addTail, addTop, put, front, back, skin, section }) {
    if (kit) for (const up of [.052, .061, .070]) addBox(plate, [.476, up, 0], [.004, .005, .096]);
    else addBox(plate, [.507, .083, 0], [.004, .034, .072]);
    // Clear indicators, round fog lamps at the outer ends of the mouth, a slot at the corner and a small lamp on the wing.
    addInlay(trim, front, 3, 2, [.22, .84], [.14, .82], .0014);
    addInlay(plate, front, 3, 2, [.28, .78], [.24, .72], .0024);
    put(plate, Array.from({ length: 8 }, (_, i) => [.473, .066 + Math.cos(i * Math.PI / 4) * .0085, .139 + Math.sin(i * Math.PI / 4) * .0085]), [.4, .066, .139]);
    if (!kit) addSide(trim, [[[.452, .080], [.436, .078]], [[.450, .066], [.440, .066]]], 1);
    addSide(amber, [[[.440, .1125], [.422, .1125]], [[.440, .1055], [.422, .1055]]], 1, .0022);
    hatchLamps(put, back);
    pillars(put);
    hatchRear({ addBox, addTail, addRod });
    moulding(kit ? (id, lines, ...rest) => addSide(id, lines.map(line => line.map(([x, up]) => [Math.max(-.111, Math.min(.160, x)), up])), ...rest) : addSide, .0022);
    if (!kit) skirts(put, skin);
    if (!kit) return asWing(() => spoiler(put));
    towEye(addRod, [.505, .044, .102], trim);
    addTop(trim, [[[.262, .030], [.260, .052], [.256, .074]], [[.246, .030], [.244, .052], [.240, .074]]], 1, .0022);
    addTop(trim, [[[.236, .030], [.234, .052], [.230, .074]], [[.220, .030], [.218, .052], [.214, .074]]], 1, .0022);
    const all = { put, section, front, back };
    rearFender(all);
    sideStep(all);
    frontCorner(all, [[.4205, .1295], [.4205, .0880], [.4210, .0500], [.4430, .1345]]);
    frontLip(all);
    canard(all);
  },
};
