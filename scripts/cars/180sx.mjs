import { every } from './common.mjs';
import { materials } from '../car-mesh.mjs';
import { hatch, hatchLamps, hatchRear, moulding, pillars, skirts, spoiler, towEye } from './hatch.mjs';

const { paint, trim, gear, plate, headlight, amber, bare } = materials;

export default {
  stock: { arches: { front: .211, rear: .213 }, slim: .95 },
  ...hatch,
  wheel: { radius: .0715, rim: .735, breadth: .060, camber: { front: .10, rear: .035 }, dish: .016, hub: .28,
    spokes: every(9, at => ({ at, wide: [.20, .13, .17] })) },
  // A low nose like a wedge, with the bumper of the Type X: the mouth is in three parts over a chin in the color of the car.
  nose: { from: .40, soft: true, round: .74, lip: { reach: .008, fins: .022 }, turns: [0, .16, .40, .62, .83, .89, 1],
    middles: [[.507, .028], [.501, .047], [.503, .080], [.502, .097], [.492, .122], [.468, .137]],
    openings: [
      { levels: [1, 2], columns: [5, 6], deep: .034, kind: trim },
      { levels: [1, 2], columns: [2, 4], deep: .022, kind: trim },
    ],
    lift: (level, k) => level === 1 ? [0, .004, .008, .004, .002, -.003, -.003][k] : level === 2 ? [0, 0, -.002, .001, .001, -.002, -.002][k] : 0,
    canards: [.070] },
  exhausts: [[[-.505, .060, -.108], .0145]],
  lensed: true,
  mount: { lip: .87 },
  wing: { along: -.452, up: .269, breadth: .388, stand: .088, chord: .066, plates: 1.7, small: .65 },
  extras({ kit, asWing, addInlay, addBox, addMark, addRod, addSide, addTail, addTop, put, front, back, skin }) {
    if (kit) for (const up of [.052, .061, .070]) addBox(plate, [.476, up, 0], [.004, .005, .096]);
    else addBox(plate, [.507, .083, 0], [.004, .034, .072]);
    // Clear indicators, round fog lamps at the outer ends of the mouth, a slot at the corner and a small lamp on the wing.
    addInlay(trim, front, 3, 2, [.22, .84], [.14, .82], .0014);
    addInlay(plate, front, 3, 2, [.28, .78], [.24, .72], .0024);
    put(plate, Array.from({ length: 8 }, (_, i) => [.473, .066 + Math.cos(i * Math.PI / 4) * .0085, .139 + Math.sin(i * Math.PI / 4) * .0085]), [.4, .066, .139]);
    addSide(trim, [[[.452, .080], [.436, .078]], [[.450, .066], [.440, .066]]], 1);
    addSide(amber, [[[.440, .1125], [.422, .1125]], [[.440, .1055], [.422, .1055]]], 1, .0022);
    hatchLamps(put, back);
    pillars(put);
    hatchRear({ addBox, addTail, addRod });
    // The panel between the lamps, with a clear lamp for driving backward at each end of it, and a slit of a brake lamp above.
    addTail(trim, [[[.052, .1420], [0, .1420]], [[.052, .1402], [0, .1402]]], 1, .0014);
    addTail(trim, [[[.050, .172], [.026, .172]], [[.054, .157], [.030, .157]]], 1, .0020);
    addTail(plate, [[[.048, .170], [.028, .170]], [[.051, .159], [.031, .159]]], 1, .0030);
    addTail(trim, [[[.030, .200], [0, .200]], [[.030, .194], [0, .194]]], 1, .0020);
    moulding(addSide, .0022);
    skirts(put, skin);
    // The lamps are up. The lid hangs at its rear edge and carries the lamp under its front one, over the dark well it left.
    addTop(trim, [[[.455, .082], [.430, .080], [.400, .079], [.376, .079]], [[.450, .150], [.430, .155], [.400, .157], [.376, .157]]], 3, .0016);
    const lid = (x, up) => [[x, up, .0825], [x, up, .1535]], [hinge, edge, lip] = [lid(.374, .1665), lid(.434, .1895), lid(.4345, .1850)], heart = [.40, .16, .118];
    put(bare, [...hinge, edge[1], edge[0]], heart, 41);
    put(bare, [...edge, lip[1], lip[0]], heart, 42);
    for (const i of [0, 1]) put(gear, [hinge[i], edge[i], [.431, .140, edge[i][2]], [.374, .140, edge[i][2]]], heart);
    put(gear, [...lid(.431, .187), ...lid(.431, .140).reverse()], heart);
    put(headlight, [[.4325, .1820, .0885], [.4325, .1820, .1475], [.4325, .1570, .1475], [.4325, .1570, .0885]], heart);
    if (!kit) return asWing(() => spoiler(put));
    towEye(addRod, [.508, .042, .062], trim);
    addTop(trim, [[[.262, .030], [.260, .052], [.256, .074]], [[.246, .030], [.244, .052], [.240, .074]]], 1, .0022);
    addTop(trim, [[[.236, .030], [.234, .052], [.230, .074]], [[.220, .030], [.218, .052], [.214, .074]]], 1, .0022);
    addMark([[[.196, .148], [.190, .118], [.188, .096]], [[.178, .148], [.170, .118], [.168, .096]]]);
  },
};
