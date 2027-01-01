import { mix, every, radians, foldedAway } from './common.mjs';
import { materials } from '../car-mesh.mjs';

const { paint, trim, dark, gear, plate, headlight, taillight, amber, reflector, bare } = materials;

const wheel = { radius: .0725, rim: .715, breadth: .056, camber: { front: .08, rear: .03 }, dish: .013, hub: .34,
  spokes: every(8, at => ({ at, wide: [.25, .17, .25] })) };

// The lamps that come up out of the bonnet: a square lens deep in a black housing, whose lid was the corner of the bonnet. They
// stand as they are told here when they are up. Folded away their lid lies in the skin of the bonnet, from its front edge back.
const hinge = [.3759, .1879], up = radians(26.62);
const pods = { hinge, up, by: 'dial', hides: true, shape({ put: place, lid: skin }) {
  const inBonnet = foldedAway(hinge, up), [inner, outer] = [.090, .152], heart = [.43, .175, .121];
  const put = (id, corners, inside, ...rest) => place(id, corners.map(inBonnet), inBonnet(inside), ...rest);
  const side = z => [[.472, .150, z], [.468, .206, z], [.396, .185, z], [.396, .165, z]];
  put(gear, side(inner), heart); put(gear, side(outer), heart);
  put(gear, [side(inner)[2], side(outer)[2], side(outer)[3], side(inner)[3]], heart);
  const pane = (wide, low, high, cut, off) => [[-wide, low + cut], [cut - wide, low], [wide - cut, low], [wide, low + cut], [wide, high - cut], [wide - cut, high], [cut - wide, high], [-wide, high - cut]]
    .map(([z, y]) => [.472 - (y - .150) * .07 + off, y, .121 + z]);
  put(trim, pane(.031, .150, .206, .002, 0), heart);
  put(plate, pane(.0262, .1635, .2025, .005, .0012), heart);
  put(headlight, pane(.0240, .1655, .2005, .004, .0026), heart);
  const lid = [[.394, .087], [.394, .155], [.466, .155], [.474, .150], [.474, .092], [.466, .087]].map(([x, z]) => [x, .2065 + (x - .468) * .29, z]);
  const raised = lid.map(([x, y, z]) => [x, y + .004, z]);
  put(skin, raised, heart, 50);
  lid.forEach((point, i) => put(i === 0 ? skin : trim, [point, lid[(i + 1) % 6], raised[(i + 1) % 6], raised[i]], heart, 51));
} };

// Length, breadth, height and wheelbase of the Trueno of the AE86 are 4205, 1625, 1335 and 2400 mm. A small light
// hatchback of straight lines in two tones: black below the waist, with bumpers whose upper halves are white, square
// lamps that stand up out of the bonnet, and a long window down to a short flat lid. This is the later one, whose red
// lamps are joined by a strip across the tail. Its name is that of the first car, by which edits remember it.
export default {
  stock: { arches: { front: .1965, rear: .197, reach: .012, soft: false }, tone: level => level < 3 ? dark : paint,
    // The wheels of the works are discs with eight narrow windows.
    wheel: { ...wheel, rim: .70, camber: { front: .02, rear: .015 }, dish: .007, hub: .42, spokes: every(8, at => ({ at, wide: [.33, .36, .52] })) } },
  axles: { front: .298, rear: -.276 }, track: .172, beltline: .212, door: -.128, plain: true, skirt: .006,
  wheel,
  arches: { front: .211, rear: .216, reach: .028, kind: dark },
  // With the kit the bonnet is of black carbon, down to its edge over the grille.
  tone: (level, x) => level < 3 || (level > 5 && x > .165) ? dark : paint,
  curves: {
    half: [[-.44, .184], [-.34, .190], [-.2, .192], [0, .193], [.2, .192], [.34, .190], [.43, .184]],
    crest: [[-.44, .200], [-.3, .198], [0, .197], [.17, .198], [.3, .185], [.43, .168]],
    deck: [[-.44, .216], [-.3, .213], [0, .208], [.17, .208], [.3, .193], [.43, .173]],
    line: [[-.44, .134], [0, .133], [.43, .136]],
    sill: [[-.44, .044], [-.3, .036], [0, .034], [.3, .034], [.43, .032]],
    stations: [-.13, -.06, .02, .10, .166, .21],
  },
  // The black strip under the edge of the bonnet, and the grille low in the bumper.
  nose: { from: .43, round: .42, lip: { reach: .012 }, turns: [0, .30, .58, .78, .90, 1],
    middles: [[.486, .030], [.494, .086], [.496, .114], [.497, .138], [.486, .143], [.476, .163]],
    openings: [
      { levels: [1, 2], columns: [4, 5], deep: .014, kind: trim },
      { levels: [4, 5], columns: [4, 5], deep: .012, kind: trim },
    ],
    cells: (level, k) => level < 3 || (level === 4 && k > 0) ? dark : paint },
  // The tail leans in over the bumper, and all of it between the lamps is black.
  tail: { from: -.44, round: .42, turns: [0, .30, .62, .89, .95, 1],
    middles: [[-.486, .044], [-.494, .066], [-.495, .102], [-.486, .124], [-.477, .172], [-.466, .206]],
    openings: [],
    cells: (level, k) => level < 3 || (level === 3 && k > 0) ? dark : paint },
  cabin: {
    belt: { at: [-.440, -.374, -.152, -.130, .02, .156, .182], up: [.222, .200, .199, .199, .200, .204, .205], out: [.150, .166, .170, .170, .170, .166, .158] },
    rail: { at: [-.232, -.220, -.146, -.128, -.050, .006, .022], up: [.298, .302, .307, .308, .309, .305, .299], out: [.121, .126, .129, .130, .130, .128, .124] },
    // The window behind the door is a triangle that runs out to a point.
    panes: { 1: [.203, .211] },
    screen: { bow: [.024, .012] }, rear: { bow: [-.010, -.008] }, crown: { front: .009, rear: .009, high: .001 }, glazed: [1, 3, 4],
  },
  lensed: true, bulbs: [.0135, .0070],
  // Between the glass of its hatch and the tail there is only a short lid to stand on.
  mount: { along: -.456, ground: [-.463, -.442], legs: .152 },
  mirror: { at: [.130, .214, .198], dark: true }, exhausts: [[[-.500, .050, -.105], .0125]],
  // Their lids, and the bonnet between them.
  lids: [[[.3920, .0865], [.3920, .1555], [.4650, .1555], [.4708, .1420], [.4738, .0865]]],
  bonnet: [[.24, .152], [.3862, .1381], [.3862, .0805], [.4740, .0805], [.4750, 0]],
  pods,
  extras({ kit, lay, asWing, addBox, addBolts, addSide, addTail, face, put, front, back, skin, section }) {
    // A place on a bumper: how many columns from the wheel toward the middle, or how far along the side, and how high.
    const spot = (grid, way, k, up) => {
      if (k < 0) { const x = (way > 0 ? .43 : -.44) + way * k; return [x, up, skin(x, up)]; }
      const low = Math.min(grid[0].length - 2, Math.floor(k)), rows = grid.map(row => mix(row[low], row[low + 1], k - low));
      const level = Math.max(1, Math.min(rows.length - 1, rows.findIndex(row => row[1] >= up))), [a, b] = [rows[level - 1], rows[level]];
      return mix(a, b, (up - a[1]) / (b[1] - a[1]));
    };
    // What runs round a bumper, as lines of [how high, how far off it].
    const wrap = (id, grid, way, places, profile, group = 31) => {
      const lines = places.map(k => {
        const [a, b] = [spot(grid, way, Math.max(-.07, k - .2), profile[0][0]), spot(grid, way, Math.min(5, k + .2), profile[0][0])];
        const long = Math.hypot(b[0] - a[0], b[2] - a[2]), n = k === 5 ? [way, 0] : [(a[2] - b[2]) / long * way, Math.abs(b[0] - a[0]) / long];
        return profile.map(([up, off]) => { const [x, y, z] = spot(grid, way, k, up); return [x + Math.abs(n[0]) * way * off, y, z + n[1] * off]; });
      });
      for (let i = 1; i < lines.length; i++) for (let k = 1; k < profile.length; k++) {
        put(id, [lines[i - 1][k - 1], lines[i][k - 1], lines[i][k], lines[i - 1][k]], [way * .3, .115, 0], group + k);
      }
    };
    // The lamp at the corner of the wing.
    const corner = (from, to, low, high) => [high, low].map(up => [0, .25, .5, .75, 1].map(t => [from + (to - from) * t, up]));
    addSide(trim, corner(.397, .461, .1410, .1555), 2, .0018);
    addSide(plate, corner(.401, .458, .1430, .1535), 1, .0034);
    // The lock of the hatch.
    addTail(trim, [[[.0028, .1925], [0, .1938]], [[.0028, .1895], [0, .1882]]], 1, .0016);

    // The upper halves of the bumpers stand out in the color of the body, and a line of it runs along the doors.
    wrap(paint, front, 1, [-.054, 0, 1, 2, 3, 5], [[.1205, .0005], [.1215, .0045], [.136, .0045], [.1395, .001]]);
    wrap(paint, back, -1, [-.080, 0, 1, 2, 3, 5], [[.099, .0005], [.100, .0045], [.1205, .0045], [.125, .001]]);
    const doors = Array.from({ length: 5 }, (_, i) => -.192 + i * .10175);
    for (let i = 1; i < doors.length; i++) for (const [low, high, a, b] of [[.108, .1195, .003, .003], [.1195, .1205, .003, 0]]) {
      put(paint, [[doors[i - 1], low, a], [doors[i], low, a], [doors[i], high, b], [doors[i - 1], high, b]].map(([x, up, off]) => [x, up, skin(x, up) + off]), [0, .11, 0], 36);
    }

    // The indicators: a clear half at the corner, and a ribbed one beside the grille.
    wrap(plate, front, 1, [1.35, 2, 2.65], [[.091, .0015], [.112, .0015]]);
    for (let i = 0; i < 4; i++) wrap(amber, front, 1, [2.76 + i * .27, 2.97 + i * .27], [[.091, .0015], [.112, .0015]]);
    // Slats lie in both openings, leaning back so that they catch the light of the sky.
    for (const [x, up] of [[.496, .0935], [.496, .1005], [.496, .1075], [.4835, .1515]]) {
      put(trim, [[x, up - .0022, 0], [x - .006, up + .0018, 0], [x - .006, up + .0018, .079], [x, up - .0022, .079]], [x - .02, up - .01, 0], 48);
    }
    // The chin steps out under the bumper, further with the kit.
    wrap(gear, front, 1, [0, 1, 2, 5], kit ? [[.062, .0005], [.056, .006], [.036, .013], [.031, .013]] : [[.056, .0005], [.052, .005], [.034, .006]], 44);
    if (!kit) addBox(plate, [.4985, .068, 0], [.003, .038, .078]);

    // The drawing of the panels goes over paint alone. In the black bonnet of the kit a thin seam runs round the lids instead.
    if (kit) {
      const ring = grow => { const round = .012 + grow, [inner, outer, rear] = [.0865 - grow, .1555 + grow, .3920 - grow], arc = (x, z, from) => [0, 1, 2, 3].map(i => { const t = radians(from + i * 30); return [x + Math.cos(t) * round, z + Math.sin(t) * round]; });
        return [...arc(.4650 - .012, outer - round, 0), ...arc(rear + round, outer - round, 90), ...arc(rear + round, inner + round, 180), ...arc(.4738 - .012, inner + round, 270), [.4708 + grow, .1420]]; };
      const [within, beyond] = [-.0004, .0009].map(grow => ring(grow).map(([x, z]) => { const [at, up] = lay([x, 1, z], [0, -1, 0], 0, dark); return [at, up + .0008, z]; }));
      within.forEach((point, i) => { const next = (i + 1) % within.length; put(trim, [point, within[next], beyond[next], beyond[i]], [.43, .1, .121], 90); });
    }

    // The tail: a red strip from side to side, lamps with a clear one among them under it, and the number plate.
    wrap(reflector, back, -1, [1.06, 2, 3, 5], [[.1605, .0018], [.1695, .0018]]);
    wrap(taillight, back, -1, [1.06, 1.35, 1.65, 1.92], [[.133, .0018], [.137, .0018], [.142, .0018], [.1575, .0018]]);
    wrap(taillight, back, -1, [1.98, 2.42], [[.133, .0018], [.142, .0018], [.1575, .0018]]);
    wrap(plate, back, -1, [2.48, 2.78], [[.133, .0018], [.1575, .0018]]);
    addBox(plate, [-.4835, .1425, 0], [.003, .034, .074]);

    if (!kit) {
      // Mud flaps hang behind the wheels.
      for (const x of [.204, -.370]) for (const way of [-1, 1]) put(trim, [[x, .025, .152], [x, .025, .191], [x, .071, .191], [x, .071, .152]], [x - way, .048, .172]);
      return;
    }
    for (const end of ['front', 'rear']) addBolts(end, { step: 3, size: .0028 });
    // The lid of the hatch ends in a small tail that turns up.
    const top = (x, z) => { const rows = section(Math.max(-.44, x)), i = rows.findIndex(row => row[1] <= z); return mix(rows[i - 1], rows[i], (rows[i - 1][1] - z) / (rows[i - 1][1] - rows[i][1]))[0]; };
    asWing(() => {
      const cuts = [[0, 1], [.070, 1], [.120, .96], [.152, .72], [.171, .20]].map(([z, t]) =>
        [[-.432, top(-.432, z) + .0005], [-.462, top(-.44, z) + .003 + .006 * t], [-.484 - .006 * t, .208 + .017 * t], [-.484 - .006 * t, .204 + .017 * t], [-.464, .196]].map(([x, up]) => [x, up, z]));
      for (let i = 1; i < cuts.length; i++) for (let k = 1; k < 5; k++) put(paint, [cuts[i - 1][k - 1], cuts[i][k - 1], cuts[i][k], cuts[i - 1][k]], [-.462, .205, 0], 60 + (k > 2 ? k : 0));
      put(paint, cuts.at(-1), [-.462, .205, 0], 66);
    });
    // Hooks to be towed by.
    for (const [x, z, way] of [[.508, .070, 1], [-.497, .098, -1]]) {
      const ring = r => Array.from({ length: 7 }, (_, i) => [x, .049 + r * Math.cos(i * Math.PI / 3), z + r * Math.sin(i * Math.PI / 3)]), [out, hole] = [ring(.0098), ring(.0058)];
      for (let i = 1; i < 7; i++) face(plate, [out[i - 1], out[i], hole[i], hole[i - 1]], [x - way, .049, z]);
    }
  },
};
