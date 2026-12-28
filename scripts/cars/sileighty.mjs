import { every, disc, mix } from './common.mjs';
import { materials } from '../car-mesh.mjs';
import { hatch, hatchRear, lampEdge, lensEdge, moulding, pillars, skirts, spoiler, towEye, wrapped } from './hatch.mjs';

const { paint, trim, plate, headlight, taillight, amber } = materials;

// What is drawn on the front of the car, by how far out and how high it is.
const seen = points => points.map(([z, up]) => [-z, -up]);
const drawn = bands => [{ pitch: 0, scale: 1, at: { picture: [0, 0], along: .4, up: 0, across: 0 }, bands: bands.map(([id, lines, rows, off]) => [id, lines.map(seen), rows, off]) }];
// The indicators in the bumper.
const blinkers = [
  [trim, [[[.156, .1105], [.136, .1115], [.112, .1120]], [[.156, .0965], [.136, .0970], [.112, .0975]]], 1, .0020],
  [amber, [[[.154, .1085], [.136, .1095], [.115, .1100]], [[.154, .0985], [.136, .0990], [.115, .0995]]], 1, .0032],
];
// The face of the S13: slim lamps from corner to corner with the grille between them, over a thick bumper.
const nose = {
  from: .40, soft: true, round: .66, lip: { reach: .008 }, turns: [0, .16, .42, .64, .80, .90, 1],
  middles: [[.507, .028], [.501, .048], [.504, .086], [.501, .119], [.494, .146], [.480, .157]],
  openings: [
    { levels: [1, 2], columns: [4, 6], deep: .034, kind: trim },
    { levels: [1, 2], columns: [2, 3], deep: .020, kind: trim },
    { levels: [3, 4], columns: [1, 6], deep: .006, kind: trim },
  ],
  lift: (level, k) => level === 2 ? [0, -.004, -.006, -.004, 0, 0, 0][k] : 0,
};

export default {
  // Without the kit it has the bumper of the works: one wide mouth, and a row of slats from one indicator to the other.
  stock: { arches: { front: .211, rear: .213 }, slim: .95,
    nose: { ...nose, lip: { reach: .002 }, openings: [{ levels: [1, 2], columns: [3, 6], deep: .026, kind: trim }, nose.openings[2]],
      lift: (level, k) => level === 1 ? [0, 0, .006, .012, .002, 0, 0][k] : level === 2 ? [0, -.004, -.004, -.004, -.004, -.004, -.004][k] : 0 },
    lamps: drawn([...blinkers,
      [trim, [[[.110, .1120], [.055, .1125], [0, .1125]], [[.110, .0975], [.055, .0980], [0, .0980]]], 1, .0020],
      ...[.1015, .1065].map(up => [plate, [[[.110, up + .0010], [.055, up + .0013], [0, up + .0013]], [[.110, up - .0010], [.055, up - .0007], [0, up - .0007]]], 1, .0028])]) },
  ...hatch, plain: true, bulbs: [0, -1], mirror: { ...hatch.mirror, dark: true },
  // Wheels of crossed spokes with a deep lip.
  wheel: { radius: .0715, rim: .735, breadth: .060, camber: { front: .10, rear: .035 }, dish: .014, hub: .30,
    spokes: every(6, at => [.42, -.42].map(lean => ({ at: at - lean / 2, wide: [.10, .085, .10], lean }))).flat() },
  curves: { ...hatch.curves,
    crest: [...hatch.curves.crest.slice(0, 7), [.30, .185], [.36, .1755], [.40, .1685]],
    deck: [...hatch.curves.deck.slice(0, 5), [.28, .193], [.35, .1825], [.40, .1735]],
    line: [[-.42, .150], [0, .142], [.3, .141], [.40, .124]] },
  nose, lamps: drawn(blinkers),
  exhausts: [[[-.505, .060, -.108], .0125]],
  lensed: true,
  mount: { lip: .87 },
  extras({ kit, asWing, addInlay, addBox, addRod, addSide, addTail, put, front, back, skin }) {
    if (kit) for (const up of [.056, .066, .076]) addBox(plate, [.478, up, 0], [.004, .005, .15]);
    else addBox(plate, [.509, .078, 0], [.004, .034, .072]);
    // Each lamp is an indicator that runs round the corner to a point, a clear pane, and three round lenses in the dark.
    const ahead = wrapped(put, front), behind = wrapped(put, back);
    ahead(trim, [[1.08, .1457], [.68, .1455], [.36, .1405]], [[1.08, .1220], [.68, .1245], [.36, .1355]], 1, .0020);
    ahead(plate, [[.96, .1430], [.70, .1430], [.46, .1395]], [[.96, .1248], [.70, .1268], [.46, .1362]], 1, .0032);
    addInlay(plate, front, 3, 1, [.02, .96], [.12, .88], -.003);
    addInlay(plate, front, 3, 2, [.02, .97], [.12, .30], -.003);
    addInlay(headlight, front, 3, 2, [.02, .97], [.38, .86], -.003);
    for (const at of [.18, .50, .82]) {
      const [a, b, c] = [front[3][3], front[3][4], front[4][3]], heart = a.map((value, i) => value + (b[i] - value) * at + (c[i] - value) * .5);
      const [upper, lower] = disc(0, 0, .0058);
      put(headlight, [...upper, ...lower.slice(1, -1).reverse()].map(([z, up]) => [heart[0] - .0032 - z * (b[0] - a[0]) / (a[2] - b[2]) - up * .22, heart[1] + up, heart[2] + z]), [.3, .12, .1]);
    }
    // The bars of the grille are in the color of the car.
    for (const k of [4, 5]) for (const up of [.20, .60]) addInlay(paint, front, 3, k, [0, 1], [up, up + .20], -.002);
    // The tail of the first cars: long lamps in two rows, and a dark panel from lamp to lamp with the two for driving backward in it.
    behind(trim, [...lampEdge[0], [5, .187], [6, .187]], [...lampEdge[1], [5, .137], [6, .137]], 2, .0024);
    const [upper, lower] = lensEdge.map(line => [...line, [4.62, line[4][1]]]);
    for (const [from, to] of [[0, .56], [.65, 1]]) behind(taillight, ...[from, to].map(t => upper.map((point, i) => mix(point, lower[i], t))), 1, .0040);
    addTail(plate, [[[.052, .169], [.030, .169]], [[.052, .158], [.030, .158]]], 1, .0036);
    addTail(trim, [[[.030, .200], [0, .200]], [[.030, .194], [0, .194]]], 1, .0020);
    pillars(put);
    hatchRear({ addBox, addTail, addRod });
    moulding(addSide, kit ? .0022 : .0055);
    if (!kit) return;
    skirts(put, skin);
    asWing(() => spoiler(put));
    towEye(addRod, [.508, .042, .070], trim);
  },
};
