import { mix, radians, every, disc } from './common.mjs';
import { materials } from '../car-mesh.mjs';

const { paint, trim, dark, gear, plate, headlight, taillight, reflector, bare } = materials;

// One trapeze of a mouth over a painted chin. The kit cuts a square duct into each corner as well.
const nose = { from: .40, round: .76, turns: [0, .16, .38, .54, .68, .82, 1],
  middles: [[.499, .036], [.501, .055], [.505, .106], [.503, .121], [.492, .142], [.466, .158]],
  openings: [{ levels: [1, 2], columns: [3, 6], deep: .024, kind: trim }] };
// The lid ends in a lip that stands out over the lamps, and the black foot of the bumper climbs over each pipe.
const tail = { from: -.42, round: .62, turns: [0, .16, .34, .52, .68, .84, 1],
  middles: [[-.478, .046], [-.490, .078], [-.502, .140], [-.498, .160], [-.486, .211], [-.497, .239]],
  lift: (level, k) => level === 1 ? [0, .006, .016, .024, .021, .002, -.004][k] : 0,
  openings: [], cells: level => level === 0 ? dark : paint };
const wheel = { radius: .0765, rim: .75, breadth: .068, camber: { front: .10, rear: .035 }, dish: .018, hub: .29,
  spokes: every(5, at => ({ at, wide: [.38, .24, .31] })) };

// The GR86: 4265, 1775, 1310 and 2575 mm. High hips and a roof that falls to a short tail, with the kit it drifts in: wings
// that swell over the wheels, and a blade over the tail whose ends come down to the corners.
export default {
  // As it leaves the works it stands on ten thin spokes.
  stock: { arches: { front: .220, rear: .222, reach: .038 }, slim: .96, tail, nose: { ...nose, lip: { reach: .002 } },
    wheel: { ...wheel, camber: { front: .02, rear: .015 }, dish: .012, hub: .26, spokes: every(10, at => ({ at, wide: [.15, .10, .13] })) } },
  axles: { front: .312, rear: -.292 }, track: .196, beltline: .226, door: -.138, skirt: .010,
  wheel,
  // They swell out of the body in one piece with it, some 5 cm to a side.
  arches: { front: .230, rear: .235, reach: .050, soft: true },
  top: { upper: .970, drop: .012, out: [.905, .81, .67, .50, .32, .16, 0], rise: [0, .47, .92, .90, .97, 1] },
  curves: {
    half: [[-.42, .200], [-.35, .216], [-.292, .220], [-.2, .208], [-.05, .200], [.1, .203], [.2, .213], [.312, .218], [.37, .211], [.40, .198]],
    crest: [[-.42, .214], [-.34, .226], [-.27, .228], [-.16, .218], [0, .212], [.14, .212], [.24, .213], [.312, .207], [.36, .191], [.40, .172]],
    deck: [[-.42, .231], [-.32, .231], [-.1, .222], [.12, .220], [.22, .217], [.3, .208], [.36, .192], [.40, .175]],
    line: [[-.42, .164], [-.2, .156], [0, .140], [.3, .150], [.40, .132]],
    sill: [[-.42, .044], [-.3, .040], [0, .034], [.3, .034], [.40, .036]],
    stations: [-.16, -.07, .02, .11, .19],
  },
  nose: { ...nose, lip: { reach: .018, fins: .030 }, openings: [...nose.openings, { levels: [1, 2], columns: [1, 2], deep: .016, kind: trim }], canards: [.070, .092] },
  tail: { ...tail, openings: [{ levels: [1, 2], columns: [5, 6], deep: .010, kind: trim }] },
  cabin: {
    belt: { at: [-.385, -.325, -.150, -.132, .01, .152, .204], up: [.228, .226, .220, .219, .216, .215, .215], out: [.138, .158, .175, .176, .178, .174, .162] },
    rail: { at: [-.212, -.188, -.128, -.110, -.045, .012, .030], up: [.274, .282, .294, .295, .296, .290, .283], out: [.114, .121, .130, .131, .132, .130, .126] },
    panes: { 1: [.236, .245] },
    screen: { bow: [.040, .020] }, rear: { bow: [-.032, -.014] }, crown: { front: .011, rear: .010, high: .002 }, bubble: .0045, glazed: [1, 3, 4],
  },
  mirror: { at: [.128, .236, .218], dark: true }, exhausts: [[[-.496, .062, -.128], .0145], [[-.496, .062, .128], .0145]],
  lensed: true, bulbs: [0, -1],
  lamps: [
    // An eye that climbs steeply from beside the nose onto the wing. Two lenses lie in it, and a line of light runs down its
    // outer end and along its foot.
    { pitch: radians(14), scale: .001, at: { picture: [0, -140], along: .47, up: .140, across: 0 }, bands: [
      [trim, [[[-188, -203], [-178, -215], [-160, -208], [-140, -189], [-124, -168], [-113, -152]], [[-189, -186], [-181, -169], [-163, -154], [-143, -142], [-126, -135], [-115, -133]]], 3, .0032],
      [headlight, disc(-140, -163, 7.5), 2, .0044],
      [headlight, disc(-158, -177, 7.5), 2, .0044],
      [headlight, [[[-186, -201], [-184, -187], [-176, -173], [-160, -160.5], [-142, -150], [-119, -141.5]], [[-181, -203], [-179, -188], [-172, -177.5], [-158, -165], [-140, -153.5], [-119, -144.5]]], 2, .0044],
    ] },
  ],
  extras({ kit, asWing, addBox, addRod, addSide, addTail, addTop, put, front, section, skin, deck }) {
    // Painted corners make a trapeze of the mouth: broadest low down, and cut off under that.
    const edge = (level, t) => mix(front[level][3], front[level][4], t), wide = mix(edge(1, 0), edge(2, 0), .34);
    put(paint, [edge(2, 0), edge(2, .55), wide], [.3, .08, .1], 2);
    put(paint, [edge(1, 0), edge(1, .8), wide], [.3, .08, .1], 2);
    // The mesh of the grille: bent wires that close to a honeycomb with the ones above and below.
    if (!kit) for (let row = 0; row < 5; row++) for (let i = 0; i < 9; i++) {
      const at = (k, up) => [.4795 + .001 * Math.cos(k / 9 * 1.5), .064 + row * .0085 + ((k + row) % 2 ? .0030 : -.0030) + up, k * .0135];
      put(plate, [at(i, 0), at(i + 1, 0), at(i + 1, .0009), at(i, .0009)], [0, .08, 0], 27);
    }
    // The tail lamps rise from the lid to a point round the corner. In the dark of each a red bracket runs along the foot and
    // round the outer end, with a clear lens in it, and a thin dark line joins the two over the lid.
    addTail(trim, [[[.184, .2045], [.160, .205], [.136, .204], [.120, .2025]], [[.184, .171], [.160, .161], [.132, .153], [.108, .149]]], 3, .0032);
    addSide(trim, [[[-.462, .2045], [-.449, .2042], [-.432, .2025], [-.424, .2012]], [[-.462, .170], [-.449, .176], [-.432, .186], [-.424, .1925]]], 2, .0032);
    addTail(trim, [[[.121, .2030], [.080, .2045], [0, .2055]], [[.1195, .1975], [.080, .1995], [0, .2005]]], 1, .0026);
    addTail(taillight, [[[.183, .1945], [.170, .1825], [.140, .1715], [.1155, .1655]], [[.183, .1735], [.160, .1635], [.132, .1555], [.1115, .1520]]], 1, .0050);
    addSide(taillight, [[[-.4640, .1950], [-.449, .1950], [-.432, .1935]], [[-.4665, .1725], [-.449, .1785], [-.432, .1870]]], 1, .0050);
    addTail(taillight, [[[.183, .2025], [.160, .2028], [.136, .2018]], [[.183, .1995], [.160, .2000], [.136, .1992]]], 1, .0050);
    addTail(plate, [[[.160, .1935], [.140, .1925], [.1265, .1915]], [[.160, .1835], [.140, .1765], [.1235, .1725]]], 1, .0048);
    // The slit of the third brake lamp in the lip.
    addTail(trim, [[[.034, .2295], [0, .2300]], [[.034, .2245], [0, .2250]]], 1, .0022);
    if (!kit) addBox(trim, [-.4995, .113, 0], [.004, .033, .082]);
    addBox(plate, [kit ? -.4945 : -.5015, .113, 0], [.004, .028, .076]);
    // The duct behind the front wheel leans with the arch, narrow at both ends.
    addSide(trim, [[[.198, .146], [.207, .128], [.206, .110], [.198, .086], [.184, .058]], [[.194, .146], [.192, .128], [.189, .110], [.183, .086], [.176, .058]]], 1, .0018);
    // The sill stands out like a blade from the foot of the duct, and sinks back into the body before the rear wheel.
    const sill = [[.190, .050, .001], [.150, .060, .010], [.080, .057, .015], [-.020, .055, .015], [-.110, .058, .012], [-.176, .070, .002]].map(([x, up, out]) => [[x, up + .020, skin(x, up + .020) - .001], [x, up, skin(x, up) + out], [x, .032, skin(x, .034) + out * .6]]);
    for (let i = 1; i < sill.length; i++) for (let k = 0; k < 2; k++) put(paint, [sill[i - 1][k], sill[i][k], sill[i][k + 1], sill[i - 1][k + 1]], [0, .05, 0], 25 + k);
    // The fin on the roof that hides the aerial.
    put(paint, [[-.150, .297, 0], [-.196, .290, .0050], [-.194, .314, 0]], [-.17, .29, 0], 24);
    put(paint, [[-.196, .290, 0], [-.196, .290, .0050], [-.194, .314, 0]], [-.17, .29, 0], 28);
    if (!kit) {
      // A black hook rises along the outer corner of the bumper and turns in over the cheek.
      addSide(dark, [[[.432, .124], [.447, .122], [.461, .118], [.477, .111]], [[.434, .107], [.450, .108], [.462, .1085], [.477, .1075]]], 1, .0026);
      addSide(dark, [[[.434, .108], [.434, .085], [.438, .062], [.443, .042]], [[.453, .108], [.448, .085], [.448, .062], [.449, .042]]], 1, .0026);
      // The lamps for going back in the black foot.
      for (const s of [-1, 1]) addBox(plate, [-.4855, .060, s * .034], [.006, .010, .036]);
      put(reflector, [[-.4895, .053, 0], [-.4895, .053, .010], [-.4895, .066, .013], [-.4895, .066, 0]], [0, .06, 0], 29);
      return;
    }
    // The cooler behind the mouth, between its two tanks, and the loop to tow it by.
    for (const up of [.062, .071, .080, .089, .098]) put(plate, [[.483, up - .003, 0], [.481, up - .003, .076], [.479, up + .003, .076], [.481, up + .003, 0]], [.3, .08, 0], 27);
    for (const s of [-1, 1]) addBox(plate, [.480, .080, s * .083], [.006, .044, .014]);
    addRod(plate, [[.486, .066, .099], [.508, .066, .100], [.515, .066, .109], [.508, .066, .118], [.486, .066, .119]], .0030, 3);
    // Two slits in the bonnet let the heat out.
    for (const [x, out] of [[.372, .080], [.318, .066]]) addTop(trim, [[[x, 0], [x - .003, out * .55], [x - .010, out]], [[x - .011, 0], [x - .014, out * .55], [x - .015, out]]], 1, .0022);
    // Tall vents in the corners of the rear bumper.
    addTail(trim, [[[.188, .142], [.172, .140], [.158, .136]], [[.185, .106], [.174, .107], [.166, .108]]], 1, .0024);
    // The blade: level over the lid, and bent down at its ends.
    asWing(() => {
      const across = [0, .118, .160, .187, .201, .206], up = [.276, .275, .271, .260, .244, .222], chord = [.074, .074, .072, .066, .056, .044];
      for (let i = 1; i < across.length; i++) {
        const row = (k, lift, share) => [-.440 - .5 * chord[k] + share * chord[k] - (k > 3 ? 0 : .004), up[k] + lift - share * .014 + .010, across[k]];
        put(bare, [row(i - 1, 0, 0), row(i, 0, 0), row(i, 0, 1), row(i - 1, 0, 1)], [-.44, 0, 0], 20);
        put(bare, [row(i - 1, -.007, 0), row(i, -.007, 0), row(i, -.003, 1), row(i - 1, -.003, 1)], [-.44, .6, .05], 21);
        put(gear, [row(i - 1, 0, 0), row(i, 0, 0), row(i, -.007, 0), row(i - 1, -.007, 0)], [0, .26, 0], 22);
        put(bare, [row(i - 1, 0, 1), row(i, 0, 1), row(i, -.003, 1), row(i - 1, -.003, 1)], [-1, .26, 0], 23);
      }
      for (const s of [-1, 1]) addBox(gear, [-.438, .2495, s * .090], [.034, .045, .005], { pitch: .1 });
    });
  },
};
