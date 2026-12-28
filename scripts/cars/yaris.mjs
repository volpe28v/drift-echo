import { radians, every } from './common.mjs';
import { materials } from '../car-mesh.mjs';

const { paint, trim, dark, gear, plate, headlight, taillight, reflector, bare } = materials;

// Length, breadth, height and wheelbase of the GR Yaris are 3995, 1805, 1455 and 2560 mm, on 18 inch wheels. A short
// hatchback of three doors: its narrow cabin stands between wings that swell far out, and its roof falls toward the tail.
export default {
  stock: { arches: { front: .228, rear: .234 }, slim: .985 },
  axles: { front: .318, rear: -.320 }, track: .196, beltline: .240, door: -.082,
  wheel: { radius: .0797, rim: .735, breadth: .062, camber: { front: .08, rear: .03 }, dish: .012, hub: .27,
    // Ten thin spokes, which stand in pairs at the hub and evenly at the rim.
    spokes: every(5, at => at).flatMap(at => [-1, 1].map(s => ({ at: at + s * .20, lean: s * .114, wide: [.13, .085, .13] }))) },
  arches: { front: .231, rear: .238, reach: .064, soft: true },
  top: { upper: .972, drop: .010, out: [.915, .83, .68, .50, .32, .16, 0], rise: [0, .45, .78, .92, .98, 1] },
  curves: {
    half: [[-.44, .204], [-.39, .220], [-.32, .230], [-.24, .222], [-.14, .206], [0, .200], [.12, .204], [.23, .218], [.318, .224], [.37, .218], [.405, .205]],
    crest: [[-.44, .226], [-.36, .238], [-.28, .238], [-.16, .232], [0, .228], [.14, .236], [.25, .234], [.32, .2275], [.37, .216], [.405, .203]],
    deck: [[-.44, .232], [-.34, .238], [-.1, .234], [.10, .243], [.22, .245], [.28, .239], [.34, .228], [.405, .212]],
    line: [[-.44, .160], [-.3, .165], [0, .150], [.3, .150], [.405, .136]],
    sill: [[-.44, .056], [-.32, .044], [0, .036], [.318, .036], [.405, .038]],
    stations: [-.18, -.09, .02, .12, .19],
  },
  // Under the edge of the bonnet lies a thin slit. The mouth is black from corner to corner: a grille above, the mesh of
  // the cooler below it, and beside that two ducts with a dark strut between them. Only the lip at the corners is painted.
  nose: { from: .405, round: .72, turns: [0, .17, .36, .50, .73, .87, 1],
    middles: [[.490, .034], [.500, .048], [.505, .104], [.504, .148], [.495, .177], [.482, .187]],
    openings: [
      { levels: [1, 2], columns: [4, 6], deep: .020, kind: trim },
      { levels: [1, 2], columns: [3, 4], deep: .026, kind: trim },
      { levels: [1, 2], columns: [1, 2], deep: .014, kind: trim },
      { levels: [2, 3], columns: [3, 6], deep: .005, kind: trim },
      { levels: [4, 5], columns: [4, 6], deep: .006, kind: trim },
    ],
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
  lamps: [
    // A tall almond that comes to its point beside the slit. A line of light runs down its outside and along its foot, and
    // three lenses stand in a row over it.
    { pitch: radians(30), scale: .00083, at: { picture: [422, 752], along: .385, up: .223, across: 0 }, bands: [
      [trim, [[[187, 742], [199, 750], [212, 761], [226, 776], [240, 793], [264, 823], [288, 850]], [[181, 790], [186, 815], [197, 838], [211, 855], [228, 867], [254, 871], [287, 863]]], 5, .0030],
      [headlight, [[[186, 758], [191, 796], [201, 828], [220, 847], [234, 854], [250, 858], [276, 855]], [[193, 762], [198, 794], [208, 820], [225, 836], [237, 842], [251, 846], [274, 849]]], 1, .0052],
      ...[[202, 766], [219, 783], [237, 803]].map(([x, y]) => [headlight, [[[x, y], [x + 13, y + 12]], [[x + 3, y + 30], [x + 16, y + 38]]], 1, .0052]),
    ] },
  ],
  // Its roof runs on to the tail, and leaves no lid for a wing.
  mount: null,
  mirror: { at: [.156, .264, .199], dark: true }, plain: true, exhausts: [[[-.494, .060, -.143], .0165], [[-.494, .060, .143], .0165]],
  // It wears the kit of the works: a wing between two tall plates, a lip, and ducts in the bonnet, the wings and the
  // corners behind.
  extras({ kit, asWing, addBox, addMark, addTop, addTail, put, front }) {
    // The mesh before the cooler, in lozenges.
    for (let i = 0; i <= 4; i++) for (const lean of i ? [-1, 1] : [1]) {
      const at = i * .022, wide = .0014, foot = at - lean * .011, head = at + lean * .011;
      for (const [low, high, a, b] of [[.052, .076, foot, head], [.076, .100, head, foot]]) put(plate, [[.4865, low, a - wide], [.4865, low, a + wide], [.4865, high, b + wide], [.4865, high, b - wide]], [0, .07, 0]);
    }
    for (const up of [.120, .134]) addBox(trim, [.4985, up, 0], [.006, .003, .18]);
    if (!kit) addBox(plate, [.507, .112, 0], [.003, .028, .072]);
    // The painted lip of the corners reaches out over the black one.
    const foot = [[.419, .054, front[1][1][2] + .003], ...front[1].slice(1, 5)];
    const edge = foot.map(([x, , z], k) => [x + [0, .005, .012, .012, .005][k], [.040, .040, .037, .036, .036][k], z + [.010, .010, .008, .005, 0][k]]);
    for (let k = 1; k < 5; k++) put(paint, [foot[k - 1], foot[k], edge[k], edge[k - 1]], [.40, 0, 0], 50);
    // Under the doors the sill flares out into a blade.
    const sill = [[-.205, .214], [-.06, .205], [.10, .206], [.190, .211]];
    for (let i = 1; i < sill.length; i++) put(paint, [[sill[i - 1][0], .052, sill[i - 1][1] - .012], [sill[i][0], .052, sill[i][1] - .012], [sill[i][0], .038, sill[i][1]], [sill[i - 1][0], .038, sill[i - 1][1]]], [0, 0, 0], 51);
    // The door and the window behind it meet at a black pillar.
    const post = [[.241, .1797], [.295, .1658], [.343, .1466]].map(([up, out]) => [-.069 - (up - .216) * .056, up, out]);
    for (let i = 1; i < post.length; i++) put(dark, [[-1, i - 1], [1, i - 1], [1, i], [-1, i]].map(([s, k]) => [post[k][0] + s * .007, post[k][1], post[k][2]]), [-.07, .2, 0]);
    // The roof is of bare carbon between two painted rails, with an aerial like a fin at its end.
    const along = [kit ? -.366 : -.334, -.30, -.24, -.17, -.10, -.04, .005, .029, .045];
    addTop(dark, [along.map((x, i) => [x + (i > 5 ? [.006, .014, .0185][i - 6] : 0), 0]), along.map(x => [x, .112 + .012 * Math.min(1, (x + .352) / .2) - Math.max(0, x) * .1])], 2, .0026);
    put(gear, [[-.272, .343, .004], [-.318, .333, .005], [-.316, .354, .001], [-.306, .353, .001]], [-.30, .33, 0]);
    // The ducts of the kit: one in the bonnet, and a ladder behind the front wheel that follows the arch.
    if (kit) {
      addTop(trim, [[[.342, 0], [.341, .028], [.337, .054]], [[.318, 0], [.317, .027], [.315, .048]]], 2, .0024);
      for (const [top, low, x, y] of [[.170, .157, .240, .230], [.153, .141, .228, .221], [.137, .126, .219, .215], [.122, .112, .214, .212]]) addMark([[[x, top], [.206, top + .003]], [[y, low], [.206, low + .004]]]);
    }
    // A duct in the bumper ahead of it, with two fins across.
    for (const [top, low, x] of [[.116, .102, .434], [.098, .085, .432], [.081, .072, .430]]) addMark([[[x, top], [x - .015, top + .001]], [[x, low], [x - .014, low]]]);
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
    if (kit) for (const up of [.124, .111]) addTail(trim, [[[.190, up + .004], [.177, up + .003], [.164, up + .0015], [.146, up]], [[.190, up - .004], [.176, up - .005], [.162, up - .006], [.140, up - .007]]], 1, .0026);
    addTail(reflector, [[[.188, .100], [.176, .100], [.158, .099]], [[.186, .092], [.174, .091], [.164, .090]]], 1, .0026);
    // The black part of the bumper climbs between the pipes.
    addTail(trim, [[[.172, .084], [.154, .096], [.138, .107], [.07, .109], [0, .109]], [[.172, .080], [.154, .080], [.138, .080], [.07, .080], [0, .080]]], 2, .0024);
    addBox(plate, [-.4985, .152, 0], [.004, .028, .072]);
    for (const up of [.063, .070]) addBox(plate, [-.4905, up, 0], [.003, .0022, .17]);
    // The roof ends in a spoiler that bends down at its sides. With the kit it is black and
    // carries the wing.
    const root = [[-.362, .3320, 0], [-.360, .3300, .060], [-.355, .3225, .108], [-.360, .3155, .1285]], lip = [[-.436, .3170, 0], [-.433, .3155, .060], [-.424, .3095, .106], [-.404, .2930, .129]];
    for (let i = 1; i < root.length; i++) {
      const low = ([x, up, z]) => [x + .004, up - .007, z], back = ([x, up, z]) => [x + .032, up - .018, z];
      put(kit ? gear : bare, [root[i - 1], root[i], lip[i], lip[i - 1]], [-.40, .2, 0], 52);
      put(kit ? gear : bare, [lip[i - 1], lip[i], low(lip[i]), low(lip[i - 1])], [-.3, .3, 0], 53);
      put(gear, [low(lip[i - 1]), low(lip[i]), back(lip[i]), back(lip[i - 1])], [-.42, .4, 0], 54);
    }
    if (!kit) return;
    asWing(() => {
      addBox(gear, [-.452, .352, 0], [.052, .007, .242], { pitch: -.14, taper: .3 });
      // Each plate grows out of the side of the window and leans in as it climbs.
      const plateAt = [[-.362, .3130], [-.392, .2760], [-.420, .2850], [-.474, .3330], [-.486, .3630], [-.436, .3560], [-.402, .3280]];
      const leaf = thick => plateAt.map(([x, up]) => [x, up, .138 - (up - .276) * .24 + thick]);
      for (const thick of [0, .005]) put(gear, leaf(thick), [-.42, .32, thick ? 0 : 1]);
      const [a, b] = [leaf(0), leaf(.005)];
      for (let i = 0; i < a.length; i++) { const n = (i + 1) % a.length; put(gear, [a[i], a[n], b[n], b[i]], [-.425, .318, .13]); }
    });
  },
};
