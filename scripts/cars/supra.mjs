import { mix, radians, every } from './common.mjs';
import { materials } from '../car-mesh.mjs';

const { paint, trim, dark, plate, headlight, taillight, reflector } = materials;

// Length, breadth, height and wheelbase are close to 4380, 1865, 1290 and 2470 mm, on 19 inch wheels. Hardly a line
// of it is straight: the waist draws in at the doors, the wings swell over the wheels, and both ends are round.
// It wears the kit of a car of the D1: still wider wings with vents behind the wheels, a lip whose ends stand up, and a
// broad wing that hangs from two bowed necks over the edge of the lid.
export default {
  stock: { arches: { front: .218, rear: .226 }, slim: .985 },
  axles: { front: .279, rear: -.285 }, track: .200, beltline: .215, door: -.135,
  wheel: { radius: .0755, rim: .74, breadth: .064, camber: { front: .09, rear: .03 }, dish: .016, hub: .27,
    spokes: every(5, at => at).flatMap(at => [-1, 1].map(s => ({ at: at + s * .13, lean: s * .15, wide: [.17, .13, .15] }))) },
  arches: { front: .233, rear: .243, reach: .072, soft: true }, skirt: .012,
  top: { upper: .968, drop: .013, out: [.90, .80, .66, .49, .32, .16, 0], rise: [0, .42, .74, .91, .98, 1] },
  curves: {
    half: [[-.40, .192], [-.35, .211], [-.285, .219], [-.21, .211], [-.10, .194], [0, .189], [.10, .192], [.20, .205], [.28, .212], [.34, .208], [.385, .193]],
    crest: [[-.40, .203], [-.34, .213], [-.27, .217], [-.18, .210], [-.08, .203], [.04, .200], [.14, .201], [.24, .203], [.30, .198], [.35, .184], [.385, .167]],
    deck: [[-.40, .226], [-.34, .216], [-.2, .211], [0, .208], [.12, .213], [.22, .211], [.3, .205], [.35, .195], [.385, .183]],
    line: [[-.40, .170], [-.3, .166], [-.16, .150], [0, .138], [.15, .143], [.28, .148], [.35, .140], [.385, .130]],
    sill: [[-.40, .054], [-.3, .042], [0, .034], [.3, .034], [.385, .038]],
    stations: [-.16, -.09, .0, .09, .165],
  },
  // One wide mouth, that the slanted struts of `extras` part in three. Under its middle the bumper is black down to the ground,
  // and under its sides a painted lip rises toward the corners, where the mouth ends high and pointed.
  nose: { from: .385, round: .84, lip: { reach: .012, fins: .034 }, turns: [0, .20, .40, .60, .78, .86, 1],
    middles: [[.486, .034], [.497, .044], [.503, .092], [.504, .112], [.494, .134], [.470, .153]],
    openings: [{ levels: [1, 2], columns: [2, 6], deep: .030, kind: trim }],
    cells: (level, k) => level === 0 && k > 3 ? dark : paint,
    lift: (level, k) => level === 2 ? [0, .004, .010, .010, .004, .001, -.002][k] : level === 1 ? [0, .004, .018, .014, .003, 0, 0][k] : 0,
    canards: [.066] },
  // The lid bows up in the middle to the edge that the air leaves from. The foot of the bumper is black, high in the
  // middle and falling away at the corners.
  tail: { from: -.40, round: .80, turns: [0, .20, .40, .58, .74, .87, 1],
    middles: [[-.476, .044], [-.492, .106], [-.500, .150], [-.496, .172], [-.486, .196], [-.492, .236]],
    openings: [],
    cells: level => level === 0 ? dark : paint,
    lift: (level, k) => level === 1 ? [0, -.004, .006, .004, 0, 0, 0][k] : 0 },
  cabin: {
    belt: { at: [-.400, -.290, -.215, -.160, -.10, .0, .092, .132], up: [.216, .216, .214, .209, .206, .204, .202, .201], out: [.098, .134, .154, .164, .169, .170, .166, .152] },
    rail: { at: [-.255, -.225, -.190, -.155, -.115, -.06, -.008, .012], up: [.259, .266, .2715, .276, .2795, .281, .276, .268], out: [.098, .108, .116, .122, .126, .129, .128, .123] },
    // The side window narrows to a point behind the door. The pillar ahead of it is black, so that the glass runs round the front in one piece.
    panes: { 2: [.236, .240], 3: [.219, .263] },
    screen: { bow: [.042, .022] }, rear: { bow: [-.030, -.018] }, crown: { front: .013, rear: .012, high: .002 }, bubble: .0055, glazed: [2, 3, 4, 5, 6],
  },
  lensed: true, bulbs: [0, -1],
  lamps: [
    // The lamp of the A90: blunt and tall outside, and drawn down to a point beside the nose. In its dark housing three
    // pairs of lenses step down toward the middle, and a line of light runs down its outside and along its lower edge.
    { pitch: radians(20), scale: .000158, at: { picture: [110, 122], along: .37, up: .176, across: .188 }, bands: [
      [trim, [
        [[72, 170], [110, 122], [200, 142], [310, 192], [430, 250], [520, 350], [640, 530], [760, 578], [872, 662]],
        [[66, 260], [105, 372], [200, 424], [300, 474], [410, 524], [520, 564], [640, 604], [760, 640], [874, 668]],
      ], 3, .0022],
      [headlight, [[[104, 160], [92, 260], [116, 346], [200, 394], [300, 442], [410, 492], [520, 534], [650, 574]], [[134, 160], [124, 256], [142, 322], [212, 364], [308, 412], [416, 464], [524, 510], [650, 562]]], 1, .0032],
      ...[[172, 166], [272, 216], [366, 264]].flatMap(([x, y]) => [[x, y], [x + 6, y + 64]]).map(([x, y]) => [headlight, [[[x, y], [x + 74, y + 16]], [[x, y + 52], [x + 74, y + 66]]], 1, .0032]),
    ] },
    // The tail lamp is a leaf that lies round the corner and points at the middle, nearly black, with a loop of light in its
    // broad end and a line from there to its point.
    { end: -1, pitch: radians(6), scale: .000538, at: { picture: [1435, 838], along: -.49, up: .196, across: 0 }, bands: [
      [trim, [
        [[1080, 876], [1086, 860], [1093, 845], [1118, 832], [1170, 831], [1230, 834], [1302, 847]],
        [[1082, 902], [1092, 902], [1104, 901], [1142, 896], [1187, 887], [1242, 873], [1302, 854]],
      ], 3, .0024],
      [taillight, [[[1092, 858], [1103, 843], [1122, 837], [1168, 836], [1212, 840]], [[1101, 862], [1111, 853], [1126, 847], [1166, 846], [1198, 849]]], 1, .0060],
      [taillight, [[[1198, 849], [1180, 862], [1156, 871], [1122, 877], [1101, 878]], [[1212, 840], [1196, 868], [1162, 882], [1122, 889], [1091, 892]]], 1, .0060],
      [taillight, [[[1092, 858], [1088, 875], [1091, 892]], [[1101, 862], [1098, 870], [1101, 878]]], 1, .0060],
      [taillight, [[[1222, 841], [1256, 843], [1294, 849]], [[1220, 851], [1254, 852], [1290, 854]]], 1, .0060],
    ] },
  ],
  mirror: { at: [.060, .214, .200], dark: true }, exhausts: [[[-.487, .058, -.130], .0150], [[-.487, .058, .130], .0150]],
  mount: { broad: .85, lip: .74 },
  wing: { along: -.462, up: .272, breadth: .412, stand: .070, chord: .076, plates: 1.9, small: .60, swan: true },
  extras({ kit, addBox, addMark, addTop, addSide, front, put }) {
    // A place on the upper or the lower edge of the mouth, by how far out it is, and a little beyond that edge.
    const edge = (level, out) => {
      const row = front[level], k = row.findIndex(point => point[2] <= out), [a, b] = [row[k - 1], row[k]], [x, up] = mix(a, b, (a[2] - out) / (a[2] - b[2]));
      return [x + .002, up + (level > 1 ? .003 : -.003), out];
    };
    // The struts stand wide at the ground and lean in under the nose, so that the middle of the mouth is a trapeze.
    const strut = [edge(1, .077), edge(2, .054), edge(2, .080), edge(1, .106)], deep = strut.map(([x, up, out], i) => [x - .028, up, out + (i < 2 ? .004 : -.004)]);
    put(paint, strut, [.3, .07, .07], 50);
    put(paint, [strut[0], strut[1], deep[1], deep[0]], [.48, .07, .2], 51);
    put(paint, [strut[2], strut[3], deep[3], deep[2]], [.48, .07, 0], 52);
    if (kit) for (const up of [.058, .070, .082]) addBox(plate, [.474, up, 0], [.004, .006, .10]);
    // The slit under the headlamp, that lets the air out past the front wheel.
    addSide(trim, [[[.391, .134], [.395, .121], [.403, .109], [.415, .097]], [[.406, .134], [.411, .122], [.415, .110], [.418, .099]]], 1, .0026);
    // Another runs down the bumper from the corner of each tail lamp.
    addSide(trim, [[[-.409, .154], [-.412, .140], [-.419, .124], [-.430, .108]], [[-.416, .154], [-.420, .140], [-.426, .125], [-.433, .110]]], 1, .0024);
    // The plate, on the paint above the black foot, and in the middle of that the lamp for fog, under the one for reversing.
    addBox(plate, [-.5015, .132, 0], [.004, .026, .068]);
    for (const [wide, high, narrow, low] of [[.0225, .098, .0205, .091], [.0175, .087, .0115, .062]]) {
      const at = (out, up) => [-.4795 - (up - .044) * .26, up, out];
      put(high > .09 ? plate : reflector, [at(0, low), at(narrow, low), at(wide, high), at(0, high)], [0, .07, 0], 53);
    }
    // The dark slit that follows the back of the door, and the short one on the wing beside the bonnet.
    addMark([[[-.170, .180], [-.171, .160], [-.164, .136], [-.150, .114], [-.142, .106]], [[-.165, .180], [-.162, .160], [-.154, .138], [-.145, .118], [-.141, .107]]]);
    addTop(trim, [[[.198, .146], [.186, .164], [.168, .184]], [[.192, .143], [.177, .162], [.163, .183]]], 1, .0024);
    // Black corners at the feet of the bumpers, that rise toward the wheels.
    if (!kit) {
      addSide(dark, [[[.372, .076], [.392, .064], [.420, .046]], [[.372, .042], [.392, .042], [.420, .042]]]);
      addSide(dark, [[[-.378, .086], [-.399, .076]], [[-.378, .056], [-.399, .058]]], 2, .0040);
      return;
    }
    // The wings of the kit are cut open behind the wheels, and two dark grilles let the heat out of the bonnet.
    addMark([[[.184, .152], [.176, .124], [.174, .094], [.177, .062]], [[.160, .156], [.148, .124], [.146, .094], [.150, .062]]]);
    addMark([[[-.366, .152], [-.371, .134], [-.375, .108]], [[-.378, .148], [-.383, .132], [-.385, .112]]]);
    addTop(trim, [[[.322, .052], [.280, .066], [.240, .078], [.200, .088]], [[.318, .078], [.280, .094], [.240, .108], [.204, .118]]], 2, .0024);
  },
};
