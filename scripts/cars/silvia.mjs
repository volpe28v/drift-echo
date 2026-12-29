import { mix, radians, every } from './common.mjs';
import { materials } from '../car-mesh.mjs';

const { paint, trim, dark, gear, plate, headlight, taillight, amber } = materials;

// A round lens in the picture of a lamp, as the two lines of a band with eight corners between them.
const lens = (x, y, r) => [-1, 1].map(s => [[-1, .4], [-.4, 1], [.4, 1], [1, .4]].map(([a, b]) => [x + a * r, y + s * b * r]));
// The headlamps start as a low point beside the bonnet and rise toward the corners. Inside, in the dark, are the projector in
// its ring, a round reflector outside of it and the indicator in the narrow end. The edge of the bonnet runs from one point to the other.
const eyes = seam => [{ pitch: radians(14), scale: .001, at: { picture: [0, -140], along: .47, up: .140, across: 0 }, bands: [
  [trim, [[[-168, -155], [-160, -156], [-151, -154], [-138, -149.5], [-120, -142.5], [-104, -134], [-94, -126], [-88, -118.5]], [[-172, -136], [-164, -131.5], [-155, -127], [-140, -121.5], [-120, -117.5], [-104, -115.5], [-94, -115], [-88, -115.5]]], 3, .0026],
  [headlight, lens(-160.5, -143.5, 6.8), 1, .0040],
  [plate, lens(-137.5, -135.5, 9), 1, .0036],
  [headlight, lens(-137.5, -135.5, 6.8), 1, .0046],
  [plate, [[[-121, -138], [-110, -133], [-99, -126]], [[-121, -123], [-110, -120.5], [-99, -119]]], 1, .0040],
  ...seam ? [[trim, [-117.6, -116.2].map(y => [-90, -60, -30, 0].map(x => [x, y - (90 + x) * .012])), 1, .0014]] : [],
] }];

// The axles stand as on the Mini-Z body, 90 mm apart on a length of 165, which is closer together than on the real one.
const axles = { front: .279, rear: -.270 }, arches = { front: .223, rear: .229, reach: .014, kind: dark, own: true }, radius = .0726;
const wing = { along: -.462, up: .274, breadth: .410, stand: .072, chord: .074, plates: 2.6, small: .62 };
export default {
  stock: { arches: { front: .198, rear: .200, kind: paint, own: false },
    // The bumper of the works has a smaller mouth, and a round fog lamp in a pocket on either side of it.
    nose: { from: .41, round: .62, lip: { reach: .002 }, canards: [], turns: [0, .16, .40, .68, .80, 1],
      middles: [[.488, .034], [.498, .052], [.501, .090], [.500, .106], [.491, .127], [.474, .138]],
      openings: [
        { levels: [1, 2], columns: [4, 5], deep: .026, kind: trim },
        { levels: [1, 2], columns: [2, 3], deep: .012, kind: trim },
      ],
      lift: (level, k) => level === 1 ? [0, 0, .004, 0, .008, 0][k] : level === 2 ? [0, 0, -.004, 0, -.002, 0][k] : 0 },
    // Its tail is painted down to the bottom, and stands out in a shelf under the lamps.
    tail: { from: -.43, round: .55, turns: [0, .24, .46, .66, .92, 1],
      middles: [[-.484, .050], [-.497, .078], [-.501, .116], [-.501, .138], [-.492, .147], [-.480, .211]],
      openings: [{ levels: [1, 2], columns: [4, 5], deep: .008, kind: paint }] },
    exhausts: [-.086, -.108].map(z => [[-.503, .046, z], .0100]), lamps: eyes(true), bulbs: [0, -1] },
  axles, track: .190, beltline: .212,
  wheel: { radius, rim: .725, breadth: .060, camber: { front: .10, rear: .035 }, dish: .014,
    spokes: every(6, at => ({ at, wide: [.36, .25, .33] })) },
  arches, skirt: .008,
  curves: {
    half: [[-.43, .186], [-.34, .192], [-.2, .191], [0, .190], [.2, .191], [.33, .189], [.41, .180]],
    crest: [[-.43, .207], [-.36, .209], [-.2, .204], [0, .196], [.15, .189], [.27, .184], [.35, .175], [.41, .163]],
    deck: [[-.43, .215], [-.34, .213], [-.2, .208], [0, .198], [.17, .194], [.28, .188], [.36, .177], [.41, .166]],
    line: [[-.43, .163], [-.2, .160], [0, .152], [.2, .142], [.33, .130], [.41, .121]],
    sill: [[-.43, .052], [-.3, .042], [0, .034], [.3, .034], [.41, .036]],
    stations: [-.13, -.06, .02, .10, .165, .235],
  },
  nose: { from: .41, round: .62, lip: { reach: .017 }, turns: [0, .16, .40, .53, .80, 1],
    middles: [[.491, .036], [.499, .050], [.501, .088], [.500, .113], [.490, .125], [.474, .138]],
    openings: [
      { levels: [1, 2], columns: [3, 5], deep: .030, kind: trim },
      { levels: [1, 2], columns: [1, 2], deep: .020, kind: trim },
      { levels: [3, 4], columns: [4, 5], deep: .010, kind: trim },
    ],
    // The mouth is a trapeze, and the ducts beside it rise toward the corners.
    lift: (level, k) => level === 2 ? [0, .006, .004, -.002, 0, 0][k] : level === 3 ? [0, 0, 0, .006, .012, .012][k] : 0,
    canards: [.066, .088] },
  tail: { from: -.43, round: .55, turns: [0, .24, .46, .66, .84, 1],
    middles: [[-.482, .062], [-.494, .084], [-.499, .128], [-.497, .150], [-.491, .188], [-.480, .211]],
    openings: [
      { levels: [1, 2], columns: [4, 5], deep: .006, kind: trim },
    ],
    cells: level => level === 0 ? dark : paint },
  cabin: {
    belt: { at: [-.345, -.235, -.138, -.122, .02, .150, .188], up: [.206, .204, .200, .199, .194, .190, .189], out: [.146, .164, .170, .170, .171, .168, .158] },
    rail: { at: [-.190, -.158, -.122, -.108, -.045, .012, .030], up: [.263, .270, .275, .276, .277, .270, .264], out: [.122, .127, .130, .131, .131, .129, .125] },
    screen: { bow: [.030, .016] }, rear: { bow: [-.022, -.012] }, crown: { front: .012, rear: .010, high: .002 }, glazed: [1, 3, 4],
  },
  // The lid falls away behind this.
  mount: { along: -.450, broad: .91, lip: .765 },
  mirror: { at: [.118, .206, .200] }, exhausts: [[[-.507, .064, -.100], .0150]],
  lensed: true,
  lamps: eyes(false), bulbs: [.0125, .0075],
  wing,
  extras({ kit, asWing, addBox, addMark, addTail, addSide, addRod, face, put, section, skin, deck }) {
    // The tail lamps lie round the corners and run down to a point toward the middle: a bar over the red lamp, and the reversing lamp in the point.
    addTail(trim, [[[.170, .193], [.156, .192], [.138, .1885], [.120, .180], [.100, .167], [.085, .155], [.076, .148]], [[.177, .147], [.160, .146], [.140, .1455], [.120, .145], [.100, .145], [.085, .145], [.076, .1455]]], 3, .0026);
    addSide(trim, [[[-.468, .193], [-.4645, .193], [-.454, .191], [-.443, .185]], [[-.4725, .147], [-.4695, .147], [-.457, .148], [-.443, .152]]], 3, .0026);
    const upper = kit ? plate : amber;
    addTail(upper, [[[.170, .188], [.156, .187], [.140, .1835], [.126, .177]], [[.173, .173], [.158, .173], [.142, .173], [.126, .173]]], 1, .0042);
    addSide(upper, [[[-.471, .188], [-.4645, .188], [-.455, .186], [-.448, .182]], [[-.473, .173], [-.467, .173], [-.457, .173], [-.448, .173]]], 1, .0042);
    addTail(taillight, [[[.173, .169], [.158, .169], [.140, .169], [.114, .169]], [[.1755, .151], [.160, .150], [.140, .1495], [.114, .149]]], 2, .0042);
    addSide(taillight, [[[-.4735, .169], [-.467, .169], [-.457, .169], [-.448, .168]], [[-.4755, .151], [-.469, .151], [-.457, .152], [-.448, .155]]], 2, .0042);
    addTail(plate, [[[.110, .167], [.100, .1605], [.088, .152]], [[.110, .149], [.100, .149], [.088, .149]]], 1, .0042);
    // The headlamps run on along the wings to a point.
    addSide(trim, [[[.453, .146], [.448, .1475], [.430, .1520], [.410, .1562], [.398, .1575]], [[.454, .1315], [.448, .133], [.430, .1415], [.410, .150], [.398, .1545]]], 2, .0026);
    if (!kit) {
      addBox(plate, [-.4985, .098, 0], [.004, .034, .070]);
      addBox(plate, [.5035, .078, 0], [.003, .030, .068]);
      // The fog lamps, in their rings.
      for (const [id, r, x] of [[plate, .0145, .4745], [headlight, .0110, .4760]]) put(id, Array.from({ length: 10 }, (_, i) => [x - Math.cos(i * Math.PI / 5) * r * .42, .072 + Math.sin(i * Math.PI / 5) * r, .137 + Math.cos(i * Math.PI / 5) * r]), [0, .07, .1]);
      // The seams of the bumper and of the sill, and the indicator in the wing.
      addTail(trim, [.0008, -.0008].map(up => [.171, .163, .150, .130, .110, .085, .064].map(z => [z, .088 + up])), 1, .0022);
      addSide(trim, [[[-.180, .066], [-.09, .064], [.06, .064], [.180, .066]], [[-.180, .0645], [-.09, .0625], [.06, .0625], [.180, .0645]]], 1, .0014);
      addSide(amber, [[[.187, .124], [.171, .124]], [[.187, .115], [.171, .115]]], 1, .0024);
      return;
    }
    addBox(plate, [-.4955, .107, 0], [.004, .026, .066]);
    // The cooler behind the wide mouth of the bumper, and two ducts that let the heat out of the bonnet.
    for (const up of [.056, .064, .072, .080]) put(plate, [[.476, up, 0], [.476, up, .078], [.476, up + .0055, .078], [.476, up + .0055, 0]], [.4, up, 0]);
    for (const x of [.250, .268, .286]) {
      // Each slat rises toward the windscreen and is open there.
      const [low, high] = [x + .006, x - .005].map((at, k) => [.034, .090].map(z => [at, deck(at) + .0008 + k * .0030, z])), foot = high.map(([a, b, z]) => [a, b - .005, z]);
      put(trim, [low[0], low[1], high[1], high[0]], [x, .1, .06]);
      put(trim, [high[0], high[1], foot[1], foot[0]], [x + .1, .19, .06], 1);
    }
    // The arches are shells bolted over the wings: a flat face round the wheel that bends down to a flange, with a rubber
    // edge between it and the body.
    const opening = radius * 1.13;
    for (const [axle, wide] of [[axles.front, arches.front], [axles.rear, arches.rear]]) {
      const count = 13, ring = Array.from({ length: count + 1 }, (_, i) => {
        const angle = radians(-24 + 228 * i / count), sin = Math.max(0, Math.sin(angle)), at = (r, z) => [axle + Math.cos(angle) * r, radius + Math.sin(angle) * r, z];
        const top = section(at(opening, 0)[0])[5][0] - .002, reach = Math.min(.030 + .012 * sin, sin > .3 ? (top - radius) / Math.sin(angle) - opening : 1);
        const foot = at(opening + reach, 0), low = skin(foot[0], foot[1]), out = Math.max(wide - .010 * (1 - sin) ** 2, low + .003) + .0014, over = out - low;
        return [at(opening + .003, out), at(opening + reach * .36, out - .001), at(opening + reach * .66, low + over * .62), at(opening + reach * .78, low + .0055), at(opening + reach, low + .0030), at(opening + reach + .0022, low - .001)];
      });
      for (let i = 1; i <= count; i++) for (let k = 0; k < 5; k++) put(k < 4 ? paint : trim, [ring[i - 1][k], ring[i][k], ring[i][k + 1], ring[i - 1][k + 1]], [axle, radius * .4, 0], k < 4 ? 50 : 52);
      for (let i = 1; i < count; i += 3) {
        const [x, y, z] = mix(ring[i][3], ring[i][4], .5), [u, v] = [ring[i][4][0] - ring[i][3][0], ring[i][4][1] - ring[i][3][1]].map((value, _, both) => value / Math.hypot(...both));
        put(plate, Array.from({ length: 5 }, (_, k) => [x + Math.cos(k * Math.PI * .4) * .0030 * u - Math.sin(k * Math.PI * .4) * .0030 * v, y + Math.cos(k * Math.PI * .4) * .0030 * v + Math.sin(k * Math.PI * .4) * .0030 * u, z + .0022]), [x, y, 0], 53);
      }
    }
    // The wing stands on plates that spread toward the boot.
    const { along, up, stand } = wing;
    asWing(() => {
      for (const s of [-1, 1]) {
        const z = s * stand, plateOf = [[along + .046, deck(along + .046) - .002], [along - .012, deck(along) - .002], [along - .010, up - .004], [along + .016, up - .002]];
        for (const side of [-1, 1]) face(gear, plateOf.map(([x, y]) => [x, y, z + side * .003]), [along, up - .04, z]);
        addBox(plate, [along + .018, deck(along + .018) - .001, z], [.054, .005, .016], { pitch: .05 });
      }
    });
    // A ring to pull the car out of the gravel by.
    addRod(plate, [[.478, .068, .093], ...Array.from({ length: 7 }, (_, i) => [.500, .068 + Math.sin(i * Math.PI / 3) * .0105, .104 - Math.cos(i * Math.PI / 3) * .0105])], .0021, 3);
    // The wings are cut open behind the front wheels, and the corners behind the rear ones have slats.
    addMark([[[.161, .150], [.153, .118], [.151, .084], [.155, .060]], [[.141, .150], [.131, .118], [.129, .084], [.133, .060]]]);
    for (const x of [-.402, -.413, -.424]) addMark([[[x + .005, .116], [x + .005, .092], [x + .005, .070]], [[x - .004, .116], [x - .004, .092], [x - .004, .070]]]);
  },
};
