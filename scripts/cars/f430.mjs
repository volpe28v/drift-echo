import { every, mix, disc } from './common.mjs';
import { materials } from '../car-mesh.mjs';

const { paint, trim, dark, glass, plate, headlight, taillight, amber, reflector, bare } = materials;

const hub = { radius: .0745, rim: .765, breadth: .064, camber: { front: .08, rear: .03 }, dish: .012, hub: .25 };

// Length, breadth, height and wheelbase of the F430 are 4512, 1923, 1214 and 2600 mm. The engine lies behind the seats under
// a long window. Two wide mouths in the corners of the nose, a scoop on each haunch, and four round lamps that stand out of
// the tail. Without its kit it is the one of the road; with it, it is dressed for the races of the grand tourers: a tall
// wing, small wings on the corners, slats ahead of the front wheels and vents in the bonnet.
export default {
  // Five pairs of slender spokes.
  stock: { arches: { front: .214, rear: .222 }, slim: .975, mirror: { at: [.150, .206, .200] },
    wheel: { ...hub, camber: { front: .02, rear: .015 },
      spokes: every(5, at => at).flatMap(at => [-1, 1].map(s => ({ at: at + s * .20, lean: s * -.07, wide: [.14, .10, .11] }))) } },
  axles: { front: .272, rear: -.302 }, track: .188, beltline: .205,
  // Spokes that fork on their way out.
  wheel: { ...hub, spokes: every(5, at => at).flatMap(at => [-1, 1].map(s => ({ at: at + s * .07, lean: s * .26, wide: [.20, .12, .11] }))) },
  arches: { front: .221, rear: .231, reach: .055, soft: true },
  top: { upper: .980, drop: .005, out: [.945, .86, .69, .50, .32, .16, 0], rise: [0, .45, .80, .93, .98, 1] },
  curves: {
    half: [[-.40, .203], [-.35, .213], [-.30, .216], [-.20, .208], [-.10, .197], [0, .194], [.10, .195], [.19, .202], [.272, .208], [.33, .203], [.385, .189]],
    crest: [[-.40, .200], [-.33, .210], [-.26, .211], [-.16, .202], [-.05, .189], [.08, .181], [.18, .182], [.25, .182], [.32, .171], [.385, .150]],
    deck: [[-.40, .204], [-.32, .206], [-.2, .201], [0, .190], [.15, .181], [.22, .1735], [.272, .1645], [.33, .152], [.385, .1385]],
    line: [[-.40, .140], [-.3, .140], [-.1, .132], [.05, .128], [.2, .126], [.32, .118], [.385, .106]],
    sill: [[-.40, .050], [-.3, .040], [0, .032], [.3, .032], [.385, .034]],
    stations: [-.13, -.03, .07, .15],
  },
  // A wide mouth round each corner, which narrows toward the middle, and a low slot between the two.
  nose: { from: .385, soft: true, round: .76, lip: { reach: .012, fins: .026 }, canards: [.070, .092], turns: [0, .20, .42, .63, .80, .87, 1],
    middles: [[.480, .031], [.493, .044], [.502, .091], [.501, .101], [.494, .109], [.478, .116]],
    openings: [
      { levels: [1, 2], columns: [1, 4], deep: .026, kind: trim },
      { levels: [0, 1], columns: [5, 6], deep: .020, kind: trim },
    ],
    lift: (level, k) => level === 2 ? [0, .004, .004, .001, -.009, -.008, 0][k] : level === 1 ? [0, .006, .001, 0, .003, .002, .002][k] : 0 },
  tail: { from: -.40, round: .60, turns: [0, .18, .36, .50, .64, .82, 1],
    middles: [[-.470, .046], [-.487, .080], [-.497, .118], [-.499, .142], [-.494, .182], [-.501, .208]],
    openings: [],
    // The black diffuser lies between two painted corners, which come down to the wheels.
    cells: (level, k) => level === 0 && k > 3 ? dark : paint },
  cabin: {
    belt: { at: [-.375, -.285, -.190, -.145, -.06, .02, .11, .182, .224], up: [.205, .207, .206, .203, .196, .191, .187, .182, .178], out: [.100, .128, .149, .157, .164, .166, .164, .155, .140] },
    rail: { at: [-.190, -.155, -.118, -.092, -.05, -.01, .030, .058, .076], up: [.2430, .2520, .2585, .2615, .2640, .2640, .2615, .2565, .2510], out: [.094, .104, .112, .115, .118, .120, .119, .115, .110] },
    panes: { 2: [.221, .225], 3: [.207, .247] },
    screen: { bow: [.050, .026] }, rear: { bow: [-.020, -.010] }, crown: { front: .0065, rear: .006, high: .001 }, glazed: [2, 3, 4, 5, 6],
  },
  lensed: true, bulbs: [0, -1],
  mirror: { at: [.150, .206, .200], dark: true },
  exhausts: [-1, 1].flatMap(s => [[[-.474, .0655, s * .173], .0118], [[-.482, .0655, s * .149], .0118]]),
  mount: { broad: .82 },
  wing: { along: -.446, up: .255, breadth: .374, stand: .078, plates: 1.5, small: .63 },
  extras({ kit, addBox, addTop, addTail, addSide, put, front, section, skin }) {
    // How high the top of the body is at a place.
    const top = (x, z) => {
      const rows = section(x).slice(5), i = Math.max(1, rows.findIndex(row => row[1] <= z)), [a, b] = [rows[i - 1], rows[i]];
      return a[0] + (b[0] - a[0]) * Math.max(0, Math.min(1, (z - a[1]) / (b[1] - a[1])));
    };
    // The scoop on the haunch behind the side window: a dark mouth under a painted hood that sinks back into the wing.
    const mouth = Array.from({ length: 6 }, (_, i) => {
      const t = i / 5, z = .152 + t * .044, high = Math.sin(Math.PI * (.10 + t * .80)) ** .6 * .021;
      return { z, foot: [-.194 - t * .006, top(-.196, z) - .003, z], lip: [-.206 - t * .012, top(-.21, z) + high, z + t * .002], end: [-.300 + t * .03, top(-.29, z) - .002, z + .002] };
    });
    for (let i = 1; i < mouth.length; i++) {
      const [a, b] = [mouth[i - 1], mouth[i]], lifted = (p, q) => mix(p, q, .45).map((v, k) => v + (k === 1 ? .0045 : 0));
      put(trim, [a.foot, b.foot, b.lip, a.lip], [-.4, .19, .17], 50);
      const [ma, mb] = [lifted(a.lip, a.end), lifted(b.lip, b.end)];
      put(bare, [a.lip, b.lip, mb, ma], [-.25, .10, .15], 51);
      put(bare, [ma, mb, b.end, a.end], [-.25, .10, .15], 51);
    }
    for (const [side, away] of [[mouth[0], .3], [mouth.at(-1), 0]]) put(bare, [side.foot, side.lip, side.end], [-.25, .19, away], 52);
    // The intake ahead of the rear wheel, over a sill that stands out under it.
    addSide(trim, [[[-.112, .0640], [-.142, .0730], [-.170, .0880], [-.196, .1080]], [[-.112, .0610], [-.142, .0580], [-.170, .0560], [-.196, .0560]]], 2, .0018);
    const sill = [[.150, 0], [.060, .006], [-.060, .010], [-.150, .013], [-.196, .010]].map(([x, out]) => [[x, .058, skin(x, .058) - .001], [x, .047, skin(x, .047) + out], [x, .031, skin(x, .034) + out * .7]]);
    for (let i = 1; i < sill.length; i++) for (let k = 0; k < 2; k++) put(bare, [sill[i - 1][k], sill[i][k], sill[i][k + 1], sill[i - 1][k + 1]], [0, .05, 0], 53 + k);
    // The corners of the wide mouths are round.
    const at = (k, t, up, off = .001) => mix(mix(front[1][k], front[1][k + 1], t), mix(front[2][k], front[2][k + 1], t), up).map((value, i) => value + (i ? 0 : off));
    for (const [a, b, c] of [[at(1, 0, 1), at(1, .55, 1), at(1, 0, .45)], [at(1, 0, 0), at(1, .4, 0), at(1, 0, .4)], [at(3, 1, 0), at(3, .45, 0), at(3, 1, .55)], [at(3, 1, 1), at(3, .5, 1), at(3, 1, .5)]]) put(paint, [a, b, c], [.3, .07, .1], 55);
    // The lamps: tall almonds that lean back along the wings, round behind and drawn out to a point at the nose.
    addTop(trim, [[[.318, .1660], [.324, .1755], [.340, .1815], [.362, .1815], [.386, .1765], [.408, .1660], [.428, .1500]], [[.318, .1600], [.324, .1520], [.340, .1465], [.362, .1440], [.386, .1420], [.408, .1405], [.428, .1400]]], 4, .0022);
    addTop(headlight, disc(.352, .1645, .0105), 1, .0036);
    addTop(headlight, disc(.380, .1588, .0082), 1, .0036);
    addTop(headlight, [[[.346, .1790], [.364, .1788], [.386, .1735], [.406, .1635], [.422, .1505]], [[.346, .1766], [.364, .1762], [.386, .1708], [.406, .1606], [.420, .1480]]], 1, .0036);
    addTop(amber, [[[.324, .1690], [.331, .1735]], [[.324, .1610], [.331, .1570]]], 2, .0034);
    // Four round lamps in dark rings, with a clear or an amber heart, and a wide mesh between them under the lip.
    for (const [z, heart] of [[.171, amber], [.134, plate]]) {
      addTail(trim, disc(z, .1800, .0182), 1, .0034);
      addTail(taillight, disc(z, .1800, .0155), 2, .0050);
      addTail(heart, disc(z, .1800, .0062), 1, .0064);
    }
    addTail(trim, [[[.105, .1790], [.092, .1860], [.050, .1880], [0, .1885]], [[.105, .1770], [.092, .1680], [.050, .1630], [0, .1615]]], 2, .0024);
    addTail(plate, [[[.094, .1800], [.050, .1810], [0, .1812]], [[.094, .1792], [.050, .1800], [0, .1802]]], 1, .0034);
    addTail(plate, [[[.094, .1735], [.050, .1722], [0, .1718]], [[.094, .1727], [.050, .1712], [0, .1708]]], 1, .0034);
    addTail(taillight, [[[.046, .2010], [0, .2020]], [[.046, .1975], [0, .1985]]], 1, .0022);
    addTail(reflector, [[[.172, .1195], [.158, .1200], [.143, .1205], [.128, .1205]], [[.172, .1135], [.158, .1140], [.143, .1145], [.128, .1145]]], 1, .0034);
    addBox(plate, [-.4990, .1040, 0], [.004, .026, .068]);
    // The pipes come out of a dark pocket in each corner.
    addTail(trim, [[[.187, .0790], [.165, .0815], [.146, .0800], [.138, .0740]], [[.187, .0530], [.165, .0510], [.146, .0525], [.138, .0590]]], 2, .0040);
    // The black of the diffuser rises between them, and has a mesh in its middle.
    addTail(trim, [[[.116, .0880], [.050, .0900], [0, .0900]], [[.126, .0800], [.050, .0810], [0, .0810]]], 1, .0022);
    // Slats beside the window over the engine let its heat out.
    const pane = (t, share, off) => { const bow = 1 - share * share; return [-.375 + .185 * t - bow * (.020 - .010 * t), .189 + .054 * t + bow * .006 * t + off, share * (.100 - .006 * t)]; };
    const under = [-.28, .05, 0];
    put(trim, [pane(.34, .70, .0032), pane(.34, .97, .0032), pane(.95, .97, .0032), pane(.95, .76, .0032)], under, 60);
    for (const t of [.38, .49, .60, .71, .82]) put(glass, [pane(t, .76, .0036), pane(t, .94, .0036), pane(t + .045, .94, .0062), pane(t + .045, .76, .0062)], under, 61);
    if (!kit) return;
    // Slats in the corner ahead of the front wheel, vents in the bonnet, and the pins that hold it.
    for (const up of [.064, .079, .094]) addSide(trim, [[[.412, up + .0065], [.392, up + .0080], [.376, up + .0090]], [[.412, up], [.392, up + .0010], [.376, up + .0020]]], 1, .0022);
    addTop(trim, [[[.318, .112], [.300, .114], [.282, .114]], [[.318, .104], [.300, .090], [.282, .078]]], 2, .0022);
    addTop(trim, [[[.292, .030], [.280, .034], [.268, .037]], [[.292, 0], [.280, 0], [.268, 0]]], 1, .0022);
    addTop(plate, disc(.384, .088, .0040), 1, .0026);
  },
};
