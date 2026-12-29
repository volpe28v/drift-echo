import { every, mix } from './common.mjs';
import { materials } from '../car-mesh.mjs';

const { paint, trim, dark, glass, plate, headlight, taillight } = materials;

const hub = { radius: .0732, rim: .765, breadth: .064, camber: { front: .08, rear: .03 }, dish: .013, hub: .25 };
const pipes = (up, ...outs) => outs.flatMap(z => [-z, z]).map(z => [[-.488, up, z], .0112]);

const cabin = {
  belt: { at: [-.385, -.275, -.165, -.120, -.06, .02, .11, .185, .232], up: [.205, .206, .204, .200, .195, .190, .186, .182, .178], out: [.108, .134, .152, .160, .166, .168, .166, .158, .144] },
  rail: { at: [-.200, -.165, -.125, -.100, -.06, -.015, .030, .062, .080], up: [.245, .2515, .2565, .2585, .2600, .2600, .2580, .2530, .2475], out: [.098, .106, .113, .116, .119, .121, .120, .117, .112] },
  panes: { 2: [.219, .223], 3: [.205, .245] },
  screen: { bow: [.052, .026] }, rear: { bow: [-.018, -.008] }, crown: { front: .0065, rear: .006, high: .001 }, glazed: [2, 3, 4, 5, 6],
};

// Length, breadth, height and wheelbase of the C8 are 4630, 1933, 1234 and 2723 mm. The engine is behind the seats: the
// cabin stands far ahead, the nose is short and low, and a long window runs down to a broad flat tail.
// The Mini-Z body is measured from a photo of its side: from the rear axle to the tail it is far shorter than the real one,
// and its splitter reaches farther. `fit` brings the car, described here as the real one, to that.
// Without its kit it is the plain one on forked spokes, with a pipe pair at each corner. The kit makes it the one for the track:
// a black roof, a tall wing on two stands, and all four pipes in the middle.
export default {
  stock: { arches: { front: .216, rear: .226 }, slim: .965, exhausts: pipes(.068, .158, .131), mirror: { at: [.135, .200, .200] },
    wheel: { ...hub, camber: { front: .02, rear: .015 },
      spokes: every(5, at => at).flatMap(at => [-1, 1].map(s => ({ at: at + s * .09, lean: s * .24, wide: [.20, .11, .10] }))) } },
  fit: { tail: [-.372, .63], back: -.0225, wing: -.0055 },
  axles: { front: .300, rear: -.290 }, track: .190, beltline: .205,
  // Five blades, broad at the hub and drawn out to a point at the rim.
  wheel: { ...hub, spokes: every(5, at => at).flatMap(at => [-1, 1].map(s => ({ at: at + s * .16, lean: s * -.13, wide: [.27, .17, .10] }))) },
  arches: { front: .223, rear: .231, reach: .055, soft: true },
  top: { upper: .982, drop: .004, out: [.950, .86, .69, .50, .32, .16, 0], rise: [0, .45, .80, .93, .98, 1] },
  curves: {
    half: [[-.42, .206], [-.36, .217], [-.29, .221], [-.20, .211], [-.10, .197], [0, .194], [.10, .196], [.20, .205], [.30, .211], [.36, .205], [.40, .193]],
    crest: [[-.42, .203], [-.34, .210], [-.26, .209], [-.15, .198], [0, .182], [.10, .177], [.20, .183], [.28, .183], [.34, .168], [.40, .140]],
    deck: [[-.42, .206], [-.34, .206], [-.2, .200], [0, .190], [.15, .181], [.24, .172], [.30, .164], [.36, .150], [.40, .138]],
    line: [[-.42, .150], [-.3, .146], [-.1, .136], [.05, .131], [.2, .128], [.32, .120], [.40, .106]],
    sill: [[-.42, .056], [-.3, .042], [0, .034], [.3, .034], [.40, .034]],
    stations: [-.12, 0, .11],
  },
  // A broad trapeze in the middle, and an opening on either side of the painted struts.
  nose: { from: .40, round: .78, lip: { reach: .030, fins: .026 }, turns: [0, .24, .45, .62, .69, .85, 1],
    middles: [[.482, .030], [.494, .042], [.502, .084], [.503, .094], [.497, .105], [.482, .116]],
    openings: [
      { levels: [1, 2], columns: [4, 6], deep: .028, kind: trim },
      { levels: [1, 2], columns: [1, 3], deep: .018, kind: trim },
    ],
    lift: (level, k) => level === 2 ? [.004, .009, .008, .003, .002, 0, -.001][k] : level === 1 ? [0, 0, 0, .002, .004, 0, 0][k] : 0 },
  tail: { from: -.42, round: .60, turns: [0, .18, .36, .52, .68, .84, 1],
    middles: [[-.470, .050], [-.488, .100], [-.498, .140], [-.500, .160], [-.495, .190], [-.499, .209]],
    openings: [],
    // The black of the lower bumper ends before the corners, which stay painted down to the wheels.
    cells: (level, k) => level === 0 && k > 0 ? dark : paint },
  cabin,
  lensed: true, bulbs: [0, -1],
  mirror: { at: [.135, .200, .200], dark: true },
  exhausts: pipes(.062, .013, .039),
  mount: { along: -.4535, broad: .80 },
  wing: { along: -.448, up: .253, breadth: .362, stand: .092, small: .64 },
  extras({ kit, asWing, addBox, addTop, addTail, addSide, put, front, skin }) {
    // The intake behind the door. Its dark throat climbs off the door to an edge that stands out from the side like a blade,
    // and the wing falls away behind it.
    const out = ([x, up], off) => [x, up, skin(x, up) + off];
    const throat = [[.040, .1640], [-.008, .1530], [-.052, .1370], [-.090, .108], [-.082, .099], [-.052, .084]];
    const edge = [[.047, .1685], [-.012, .1630], [-.070, .1500], [-.127, .108], [-.106, .085], [-.056, .072]], high = [.001, .006, .011, .014, .011, .002];
    const fall = [[.040, .1740], [-.020, .1755], [-.090, .1700], [-.166, .110], [-.140, .066], [-.066, .062]];
    const rows = edge.map((point, i) => [out(throat[i], .0016), out(point, high[i]), out(mix(point, fall[i], .5), high[i] * .42), out(fall[i], -.0015)]);
    for (let i = 1; i < rows.length; i++) for (const k of [0, 1, 2]) put(k ? paint : trim, [rows[i - 1][k], rows[i][k], rows[i][k + 1], rows[i - 1][k + 1]], [-.05, .12, 0], k ? 51 : 50);
    // The struts of the mouth stand on broad feet, so that all its openings narrow downward.
    const mouth = (k, t, up, off = .001) => mix(mix(front[1][k], front[1][k + 1], t), mix(front[2][k], front[2][k + 1], t), up).map((value, i) => value + (i ? 0 : off));
    put(paint, [mouth(4, -.1, 0), mouth(4, .55, 0), mouth(4, 0, 1), mouth(4, -.1, 1)], [.3, .07, 0], 54);
    put(paint, [mouth(3, .15, 0), mouth(2, .50, 0), mouth(3, 0, 1), mouth(3, .15, 1)], [.3, .07, 0], 54);
    // The plain one has a painted blade across the opening at each corner.
    if (!kit) for (const k of [1, 2]) put(paint, [mouth(k, 0, .60), mouth(k, 1, .60), mouth(k, 1, .76), mouth(k, 0, .76)], [.3, .07, 0], 55);
    // The blade over the intake of the one for the track runs on along the wing to a point.
    if (kit) addSide(dark, [[[-.066, .151], [-.108, .1535], [-.150, .1545], [-.198, .1555]], [[-.092, .136], [-.120, .1420], [-.156, .1480], [-.200, .1535]]], 1, .0018);
    // The lamps are long blades that point forward along the wings, with a line of light round their outside.
    addTop(trim, [[[.350, .1765], [.372, .181], [.398, .177], [.422, .164], [.445, .143], [.466, .113]], [[.347, .165], [.372, .156], [.398, .142], [.422, .129], [.445, .117], [.467, .107]]], 3, .0022);
    addTop(headlight, [[[.356, .1745], [.374, .1775], [.398, .1735], [.421, .1605], [.442, .1415], [.458, .121]], [[.357, .1685], [.374, .1715], [.396, .168], [.418, .156], [.438, .1375], [.456, .118]]], 1, .0032);
    for (const [x, z] of [[.369, .165], [.387, .1575], [.405, .147]]) addTop(headlight, [[[x, z], [x + .013, z - .004]], [[x - .001, z - .0065], [x + .012, z - .0100]]], 1, .0032);
    // In each tail lamp two arrowheads of red light follow the outer edge and the floor of a dark housing, under a clear lens.
    addTail(trim, [[[.199, .172], [.190, .181], [.170, .181], [.150, .180], [.110, .178], [.086, .174]], [[.199, .164], [.186, .149], [.168, .1485], [.150, .148], [.106, .149], [.090, .154]]], 3, .0028);
    for (const [z, wide] of [[.143, .050], [.095, .044]]) {
      addTail(taillight, [[[z + wide - .002, .175], [z + wide - .011, .1595], [z + wide * .4, .1585], [z, .1585]], [[z + wide - .007, .175], [z + wide - .013, .1525], [z + wide * .4, .1515], [z + .004, .1515]]], 1, .0042);
      addTail(plate, [[[z + wide - .017, .1730], [z + .012, .1725]], [[z + wide - .020, .1670], [z + .009, .1665]]], 1, .0040);
    }
    // A dark grille in the corner under them, and the slit of the third lamp in the lid.
    addTail(trim, kit ? [[[.186, .138], [.156, .137], [.116, .131]], [[.182, .114], [.156, .113], [.124, .115]]] : [[[.196, .139], [.172, .138], [.144, .134]], [[.188, .108], [.172, .107], [.158, .108]]], 2, .0030);
    addTail(trim, [[[.075, .1985], [.036, .1985], [0, .1985]], [[.072, .1945], [.036, .1945], [0, .1945]]], 1, .0025);
    addBox(plate, [-.4975, .126, 0], [.004, .026, .066]);
    // What stands on the lid, from its middle to its end: how far out, how far along, how high and how deep.
    const blade = (id, stops, thick) => {
      const rings = stops.map(([z, x, up, deep, tilt]) => [[x + deep, up - tilt, z], [x, up, z], [x + .002, up - thick, z]]);
      for (let i = 1; i < rings.length; i++) for (let k = 0; k < (id === paint ? 2 : 3); k++) {
        const quad = [rings[i - 1][k], rings[i][k], rings[i][(k + 1) % 3], rings[i - 1][(k + 1) % 3]], heart = [0, 1, 2].map(axis => [...rings[i - 1], ...rings[i]].reduce((sum, point) => sum + point[axis], 0) / 6);
        put(id, quad, heart, 56 + k);
      }
      put(id, rings.at(-1), [rings.at(-1)[0][0], rings.at(-1)[0][1], 0], 59);
    };
    if (!kit) asWing(() => blade(paint, [[0, -.496, .218, .040, .012], [.090, -.494, .219, .040, .012], [.150, -.482, .224, .042, .016], [.176, -.470, .218, .040, .016]], .020));
    // The black panel of the roof and the black pillars beside the windscreen.
    if (kit) {
      const { belt, rail } = cabin, pillar = (i, t) => [belt.at[i] + (rail.at[i] - belt.at[i]) * t, belt.up[i] - .016 + (rail.up[i] - belt.up[i] + .016) * t];
      const roof = [-.120, -.075, -.03, .015, .055];
      addTop(dark, [[...roof, .103].map(x => [x, 0]), [...roof, .0765].map((x, i) => [x, [.112, .114, .116, .1165, .115, .109][i]])], 3, .0016);
      const heights = [.28, .55, .75, .95];
      addSide(dark, [heights.map(t => mix(pillar(8, t), pillar(7, t), .06)), heights.map(t => mix(pillar(8, t), pillar(7, t), .92))], 1, .0016);
    }
    // Slats beside the glass over the engine let its heat out.
    const pane = (t, share, off) => { const bow = 1 - share * share; return [-.385 + .185 * t - bow * (.018 - .010 * t), .189 + .056 * t + bow * .006 * t + off, share * (.108 - .010 * t)]; };
    const under = [-.28, .05, 0];
    put(trim, [pane(.40, .68, .0032), pane(.40, .95, .0032), pane(.94, .95, .0032), pane(.94, .74, .0032)], under, 60);
    for (const t of [.44, .57, .70, .83]) put(glass, [pane(t, .75, .0036), pane(t, .93, .0036), pane(t + .06, .93, .0066), pane(t + .06, .75, .0066)], under, 61);
  },
};
