import { every, mix } from './common.mjs';
import { materials } from '../car-mesh.mjs';
import { cutBack, frontFender, frontLip, panels, rearFender, shell, sideStep } from './180sx.mjs';
import { hatch, hatchLamps, hatchRear, moulding, pillars, spoiler, towEye, wrapped } from './hatch.mjs';

const { trim, plate, headlight, amber, reflector, bare } = materials;

// What is drawn on the front of the car, by how far out and how high it is.
const seen = points => points.map(([z, up]) => [-z, -up]);
const drawn = bands => [{ pitch: 0, scale: 1, at: { picture: [0, 0], along: .4, up: 0, across: 0 }, bands: bands.map(([id, lines, rows, off]) => [id, lines.map(seen), rows, off]) }];
// The indicators in the bumper.
const blinkers = [
  [trim, [[[.157, .1090], [.136, .1100], [.110, .1105]], [[.157, .0962], [.136, .0967], [.110, .0972]]], 1, .0020],
  [amber, [[[.156, .1084], [.136, .1094], [.111, .1099]], [[.156, .0970], [.136, .0975], [.111, .0980]]], 1, .0032],
];
// The face of the S13: slim lamps from corner to corner with the grille between them, over a thick bumper.
const nose = {
  from: .40, soft: true, round: .66, lip: { reach: .008 }, turns: [0, .16, .42, .64, .80, .90, 1],
  middles: [[.507, .028], [.501, .048], [.504, .086], [.4982, .1275], [.494, .146], [.480, .157]],
  openings: [
    { levels: [1, 2], columns: [4, 6], deep: .034, kind: trim },
    { levels: [1, 2], columns: [2, 3], deep: .020, kind: trim },
    { levels: [3, 4], columns: [1, 6], deep: .006, kind: trim },
  ],
  lift: (level, k) => level === 2 ? [0, -.004, -.006, -.004, 0, 0, 0][k] : 0,
};

// The curves of the car as the works made it: its hood ends higher than that of the 180SX, over the lamps.
const curves = { ...hatch.curves,
  crest: [...hatch.curves.crest.slice(0, 7), [.30, .185], [.36, .1755], [.40, .1685]],
  deck: [...hatch.curves.deck.slice(0, 5), [.28, .193], [.35, .1825], [.40, .1735]],
  line: [[-.42, .150], [0, .142], [.3, .141], [.40, .124]] };

// Ahead of the wheel the kit of the S13 has a corner of its own: the arch ends on a bar that carries on the upper half of the
// bumper, and a hollow panel stands under that, down to the lip.
function frontCorner(kit) {
  const { put } = kit, { on, sheet, wall, clear } = panels(kit);
  const { shelf } = frontFender(kit, {
    upper: [[.160, .1930], [.180, .1922], [.202, .1912], [.226, .1895], [.250, .1870], [.275, .1840], [.300, .1800], [.325, .1750], [.348, .1692], [.368, .1625], [.3840, .1560], [.3980, .1490], [.4090, .1410]],
    ahead: [[.3980, .1120, .1985], [.4200, .1135, .1870]], fade: [.1950, .1905, .1840], end: .0006, brow: .55 });
  const top = [[.3740, .1115, .2115], [.3980, .1125, .2050], [.4200, .1135, .1945], [.4360, .1135, .1830]].map(clear), foot = [[.3825, .0935, .2125], [.4010, .0935, .2060], [.4200, .0940, .1940], [.4360, .0945, .1825]].map(clear);
  sheet([[...shelf, on([.4360, .1135], -.001)], top], 34, { id: bare, soft: false, inside: [.40, .05, .18] });
  sheet([top, foot], 35);
  sheet([foot, foot.map(([x, up]) => on([x, up - .0010]))], 36, { id: trim, inside: [.40, .15, .18] });
  put(bare, [top.at(-1), foot.at(-1), on([.4362, .0945], -.001), on([.4362, .1135], -.001)], [.40, .10, .18], 37);
  const deep = [0, .5, 1].map(t => [[.3860 + .0040 * Math.sin(t * Math.PI), .2095 - .0060 * Math.sin(t * Math.PI)], [.4040 + .0020 * Math.sin(t * Math.PI), .1955 - .0035 * Math.sin(t * Math.PI)], [.4225 + .0045 * t + .0030 * Math.sin(t * Math.PI), 0]].map(([x, out], i) => clear([x, .0935 + ([.0480, .0465, .0450][i] - .0935) * t, out])));
  sheet(deep, 38);
  wall.front([top[0], foot[0], ...deep.map(line => line[0])]);
  const seam = deep.map(line => line.at(-1));
  sheet([seam, seam.map(([x, up, z]) => [x + .0011, up, z])].map(line => line.map(([x, up, z]) => [x, up, z + .0007])), 39, { id: trim, soft: false, inside: [.40, .09, .05] });
  return deep.at(-1);
}

export default {
  // Without the kit it has the bumper of the works: one wide mouth, and a row of slats from one indicator to the other.
  stock: { arches: { front: .211, rear: .213, shaped: false }, slim: .95, tone: undefined, curves,
    nose: { ...nose, lip: { reach: .002 }, openings: [{ levels: [1, 2], columns: [3, 6], deep: .026, kind: trim }, nose.openings[2]],
      lift: (level, k) => level === 1 ? [0, 0, .006, .012, .002, 0, 0][k] : level === 2 ? [0, -.004, -.004, -.004, -.004, -.004, -.004][k] : 0 },
    lamps: drawn([...blinkers,
      [trim, [[[.110, .1112], [.055, .1117], [0, .1117]], [[.110, .0967], [.055, .0972], [0, .0972]]], 1, .0020],
      ...[.1007, .1057].map(up => [plate, [[[.110, up + .0010], [.055, up + .0013], [0, up + .0013]], [[.110, up - .0010], [.055, up - .0007], [0, up - .0007]]], 1, .0028])]) },
  ...hatch, plain: true, smoked: [.72, hatch.smoked[1]], mirror: { ...hatch.mirror, dark: true },
  // Wheels of crossed spokes with a deep lip.
  wheel: { radius: .0715, rim: .735, breadth: .060, camber: { front: .10, rear: .035 }, dish: .014, hub: .30,
    spokes: every(6, at => [.42, -.42].map(lean => ({ at: at - lean / 2, wide: [.10, .085, .10], lean }))).flat() },
  arches: { ...hatch.arches, shaped: true }, curves: { ...curves, ...cutBack }, skirt: -.022, tone: shell,
  nose: { ...nose, lip: { reach: -.014 } }, lamps: drawn(blinkers),
  exhausts: [[[-.505, .060, -.108], .0125]],
  lensed: true,
  mount: { lip: .8025 },
  extras({ kit, asWing, addInlay, addBox, addRod, addSide, addTail, put, front, back, section }) {
    if (kit) for (const up of [.056, .066, .076]) addBox(plate, [.478, up, 0], [.004, .005, .15]);
    else addBox(plate, [.509, .078, 0], [.004, .034, .072]);
    // One slim band from corner to corner: a clear lens that runs round the corner to a point, a lamp in three dark panes over
    // a bright sill, and the slit of the grille with two thin bars in it.
    const ahead = wrapped(put, front);
    ahead(trim, [[2, .1465], [1, .1470], [.30, .1462]], [[2, .1275], [1, .1275], [.62, .1290]], 1, .0018);
    ahead(reflector, [[.86, .1456], [.38, .1456]], [[.99, .1290], [.68, .1300]], 1, .0030);
    ahead(plate, [[1.94, .1450], [1.30, .1455]], [[1.94, .1425], [1.36, .1430]], 1, .0030);
    for (const [from, to] of [[2.06, 2.94], [3.04, 3.96], [4.04, 4.64]]) {
      ahead(headlight, [from, to].map(k => [k, .1428]), [from, to].map(k => [k, .1332]), 1, -.0040);
      ahead(plate, [from, to].map(k => [k, .1318]), [from, to].map(k => [k, .1302]), 1, -.0040);
    }
    // The bright ribs between the panes.
    for (const k of [2.96, 3.97, 4.66]) ahead(plate, [k, k + .045].map(at => [at, .1430]), [k, k + .045].map(at => [at, .1302]), 1, -.0036);
    for (const up of [.1335, .1395]) ahead(plate, [4.76, 5, 6].map(k => [k, up + .0005]), [4.76, 5, 6].map(k => [k, up - .0005]), 1, -.0040);
    // A fine groove runs through the bumper on either side of the indicators.
    if (kit) for (const columns of [[1.2, 1.88], [3.36, 4, 5.1]]) ahead(trim, columns.map(k => [k, .0992]), columns.map(k => [k, .0976]), 1, .0016);
    hatchLamps(put, back);
    pillars(put);
    hatchRear({ addBox, addTail, addRod });
    moulding(kit ? (id, lines, ...rest) => addSide(id, lines.map(line => line.map(([x, up]) => [Math.max(-.111, Math.min(.160, x)), up])), ...rest) : addSide, kit ? .0022 : .0055);
    if (!kit) return;
    asWing(() => spoiler(put));
    towEye(addRod, [.496, .044, .128], trim);
    const all = { put, section, front, back };
    rearFender(all);
    sideStep(all);
    const [rear, middle, fore] = frontCorner(all);
    frontLip(all, { mouth: .112, behind: [rear, mix(middle, fore, .6)], corner: [.4240, .2110] });
  },
};
