import { every, mix } from './common.mjs';
import { materials } from '../car-mesh.mjs';

const { paint, trim, dark, gear, plate, headlight, taillight, amber } = materials;

// A round lamp as the two lines of a band. The tail lamps are what the car is known by, so they have more corners than others.
const round = (z, up, r, sides = 8) => [1, -1].map(s => Array.from({ length: sides + 1 }, (_, i) => [z + Math.cos(i * Math.PI / sides) * r, up + s * Math.sin(i * Math.PI / sides) * r]));

// Between the lamps stands a painted frame around the grille, and under it the mouth of the cooler and a slot on either side.
const nose = { from: .405, soft: true, round: .58, lip: { reach: .014 }, turns: [0, .19, .437, .617, .78, .868, 1],
  middles: [[.488, .034], [.499, .046], [.505, .092], [.504, .114], [.494, .144], [.480, .165]],
  openings: [
    { levels: [1, 2], columns: [5, 6], deep: .026, kind: trim },
    { levels: [1, 2], columns: [2, 4], deep: .020, kind: trim },
    { levels: [3, 4], columns: [5, 6], deep: .016, kind: trim },
  ],
  lift: (level, k) => level === 2 ? [0, -.002, -.005, -.006, -.006, 0, 0][k] : level === 3 ? [0, 0, 0, 0, 0, .003, .003][k] : 0 };

// The Skyline GT-R of the R34: 4600, 1785, 1360 and 2665 mm. A square car with a high tail, four round lamps and a wing
// on two broad feet, and the bumper and the vents of the works.
export default {
  stock: { arches: { front: .220, rear: .222 }, slim: .95, skirt: 0, exhausts: [[[-.506, .052, -.096], .0155]],
    // The forged wheels of the works: six slim spokes that broaden where they meet the rim.
    wheel: { radius: .0748, rim: .775, breadth: .064, camber: { front: .02, rear: .015 }, dish: .010, hub: .25,
      spokes: every(6, at => ({ at, wide: [.27, .15, .25] })) },
    // The slots at the sides are narrow, and sit higher over a black lip.
    nose: { ...nose, lip: { reach: .007 }, middles: [[.488, .034], [.499, .051], [.505, .093], [.504, .114], [.494, .144], [.480, .165]],
      lift: (level, k) => level === 1 ? [0, .004, .010, .010, .010, 0, 0][k] : level === 2 ? [0, -.006, -.013, -.013, -.013, 0, 0][k] : nose.lift(level, k) } },
  axles: { front: .310, rear: -.269 }, track: .192, beltline: .222, door: -.140, skirt: .004,
  wheel: { radius: .0748, rim: .745, breadth: .064, camber: { front: .07, rear: .03 }, dish: .012, hub: .30,
    spokes: every(5, at => ({ at, wide: [.42, .22, .34] })) },
  arches: { front: .225, rear: .229, reach: .056, soft: true },
  top: { upper: .978, drop: .008, out: [.930, .85, .70, .52, .34, .17, 0], rise: [0, .50, .80, .93, .98, 1] },
  curves: {
    half: [[-.42, .201], [-.35, .212], [-.269, .218], [-.17, .206], [0, .199], [.14, .201], [.23, .212], [.31, .217], [.36, .212], [.405, .200]],
    crest: [[-.42, .216], [-.3, .220], [-.15, .215], [0, .210], [.14, .207], [.24, .202], [.32, .193], [.38, .1825], [.405, .1775]],
    deck: [[-.42, .223], [-.3, .225], [-.1, .217], [.12, .214], [.22, .213], [.32, .204], [.38, .1915], [.405, .186]],
    line: [[-.42, .152], [-.2, .150], [0, .142], [.3, .146], [.405, .130]],
    sill: [[-.42, .042], [-.3, .042], [0, .034], [.3, .034], [.405, .036]],
    stations: [-.15, -.07, .02, .11, .19],
  },
  nose,
  // The bumper is painted down to its feet at the corners, and cut away between them. The lid stands back over it.
  tail: { from: -.42, round: .50, turns: [0, .14, .30, .48, .68, .84, 1],
    middles: [[-.488, .046], [-.499, .078], [-.504, .122], [-.501, .139], [-.492, .196], [-.487, .221]],
    openings: [{ levels: [0, 1], columns: [4, 6], deep: .022, kind: trim }] },
  cabin: {
    belt: { at: [-.306, -.232, -.152, -.134, .01, .142, .186], up: [.221, .218, .215, .215, .212, .210, .210], out: [.150, .167, .176, .177, .178, .174, .163] },
    rail: { at: [-.172, -.152, -.124, -.106, -.045, .010, .028], up: [.271, .278, .285, .286, .287, .281, .274], out: [.121, .127, .132, .133, .134, .132, .128] },
    panes: { 1: [.226, .250] },
    screen: { bow: [.034, .016] }, rear: { bow: [-.024, -.010] }, crown: { front: .010, rear: .010, high: .002 }, glazed: [1, 3, 4],
  },
  mirror: { at: [.116, .229, .212] }, exhausts: [[[-.512, .056, -.100], .019]],
  lensed: true, bulbs: [.0255, .0145],
  lamps: [
    // The headlamp is flat below, cut off at a slant beside the grille, and rises toward the corner. Its inside is dark, with
    // two round lamps in bright rings and a clear indicator round the corner.
    { pitch: 0, scale: .001, at: { picture: [0, -130], along: .47, up: .130, across: 0 }, bands: [
      [trim, [
        [[-190, -148], [-184, -152.5], [-166, -153], [-146, -149.5], [-122, -144], [-101, -138]],
        [[-190, -132], [-187, -123], [-166, -119.5], [-146, -118], [-122, -117], [-91, -116.5]],
      ], 2, .0024],
      ...[[-149, -134.5, 12.5], [-118, -129.5, 10.5]].flatMap(([x, y, r]) => [[plate, round(x, y, r, 5), 1, .0032], [trim, round(x, y, r * .87, 5), 1, .0040], [headlight, round(x, y, r * .68, 5), 1, .0048]]),
      [plate, [[[-187, -146], [-181, -149.5], [-167, -150]], [[-187, -133], [-183, -127], [-170, -124]]], 1, .0036],
    ] },
  ],
  wing: { along: -.456, up: .282, breadth: .396, stand: .088, chord: .074, plates: 1.4, small: .68 },
  extras({ kit, asWing, addInlay, addBox, addMark, addRod, addSide, addTail, addTop, put, front, back, skin, deck }) {
    // The cooler shows in the mouth.
    for (const up of [.059, .070, .081]) addBox(plate, [.480, up, 0], [.004, .004, .146]);
    addBox(plate, [.483, .132, 0], [.003, .0016, .150]);
    // A clear lamp in a dark recess, under the lamp proper.
    addInlay(trim, front, 2, 2, [.10, .96], [.40, .86], .0016);
    addInlay(plate, front, 2, 2, [.20, .88], [.48, .78], .0026);
    // Two round lamps a side, the outer larger. Each sits in a dark ring.
    for (const [z, r] of [[.158, .0255], [.107, .0205]]) {
      addTail(trim, round(z, .172, r), 1, .0020);
      addTail(taillight, round(z, .172, r - .003), 2, .0036);
    }
    // The inner one is the indicator.
    addTail(amber, round(.107, .172, .0115), 1, .0050);
    // The gap between the lid and the bumper, and the plate between two clear lamps.
    addTail(trim, [.1412, .1392].map(up => [.187, .178, .166, .150, .130, .090, 0].map(z => [z, up])), 1, .0014);
    addTail(trim, [[[.0375, .1195], [0, .1195]], [[.0375, .0865], [0, .0865]]], 1, .0010);
    addBox(plate, [-.5025, .103, 0], [.005, .030, .072]);
    addTail(trim, [[[.074, .116], [.044, .116]], [[.074, .099], [.044, .099]]], 1, .0016);
    addTail(plate, [[[.072, .114], [.046, .114]], [[.072, .101], [.046, .101]]], 1, .0028);
    // The pillar between the windows is black.
    addSide(dark, [[[-.1253, .2790], [-.1466, .2150]], [[-.1087, .2790], [-.1292, .2150]]], 1, .0016);
    // The repeater in the wing.
    addSide(amber, [[[.176, .170], [.166, .170]], [[.176, .164], [.166, .164]]], 1, .0018);
    // The lid of the tank behind the wing, on the right only.
    addRod(trim, [[-.388, .197], [-.356, .198], [-.354, .168], [-.388, .167], [-.388, .197]].map(([x, up]) => [x, up, skin(x, up) + .0014]), .0011, 3);
    // The sill swells out under the door.
    const sill = [-.170, .03, .2115].map(x => { const z = skin(x, .056), out = z + (kit ? .007 : .003); return [[x, .060, z - .001], [x, .040, out], [x, .024, out - .003]]; });
    for (let i = 1; i < sill.length; i++) for (let k = 0; k < 2; k++) put(paint, [sill[i - 1][k], sill[i][k], sill[i][k + 1], sill[i - 1][k + 1]], [0, .05, 0], 50 + k);

    if (!kit) {
      // A black lip runs along the foot of the bumper.
      const lip = front[0].map((foot, k) => {
        const t = nose.turns[k] * Math.PI / 2, top = front[1][k], at = (up, more) => { const [x, , z] = mix(foot, top, Math.min(1, (up - foot[1]) / (top[1] - foot[1]))); return [x + more * Math.sin(t), up, z && z + more * [2.2, 1.8, .8, .5, .3, .2, 0][k]]; };
        return [at(.050, 0), at(.047, .005), at(.030, .006)];
      });
      for (let k = 1; k < lip.length; k++) for (let i = 0; i < 2; i++) put(gear, [lip[k - 1][i], lip[k][i], lip[k][i + 1], lip[k - 1][i + 1]], [.4, .05, 0], 52 + i);
      addBox(trim, [-.452, .043, 0], [.066, .006, .25], { pitch: -.18 });
      // The wing of the works: a blade with a black edge, that ends in broad drooping tips and stands on two feet.
      asWing(() => {
        const blade = [[0, 0, 0], [.160, 0, 0], [.170, .011, -.007], [.193, .006, -.006]].map(([z, more, drop]) =>
          [[-.030, .006], [.004, .0065], [.030 + more, -.003 + drop], [.022, -.006 + drop], [-.030, .000 + drop * 1.4]].map(([x, up]) => [-.452 + x, .270 + up, z]));
        for (let i = 1; i < blade.length; i++) for (let k = 0; k < 5; k++) put(i === 1 && k === 4 ? gear : paint, [blade[i - 1][k], blade[i][k], blade[i][(k + 1) % 5], blade[i - 1][(k + 1) % 5]], [-.452, .270, (blade[i][0][2] + blade[i - 1][0][2]) / 2], 54 + (k === 4 ? 1 : 0) + (i > 1 ? 2 : 0));
        put(paint, blade.at(-1), [-.452, .270, 0], 58);
        const foot = [[-.004, .030, .0125], [.052, .016, .0065]].map(([up, long, wide]) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, c]) => [-.446 - up * .15 + a * long, deck(-.446) + up, .108 + c * wide]));
        for (let i = 1; i < foot.length; i++) for (let k = 0; k < 4; k++) put(paint, [foot[i - 1][k], foot[i][k], foot[i][(k + 1) % 4], foot[i - 1][(k + 1) % 4]], [-.446, foot[i][0][1] - .01, .108], 60 + i);
      });
      return;
    }
    // A painted blade parts each slot of the bumper in two.
    const bar = [2, 3, 4].map(k => [.40, .60].map(t => mix(front[1][k], front[2][k], t)));
    for (let k = 1; k < bar.length; k++) {
      put(paint, [bar[k - 1][0], bar[k][0], bar[k][1], bar[k - 1][1]], [.4, .07, 0], 64);
      put(paint, [bar[k - 1][1], bar[k][1], [bar[k][1][0] - .012, bar[k][1][1], bar[k][1][2]], [bar[k - 1][1][0] - .012, bar[k - 1][1][1], bar[k - 1][1][2]]], [.47, 0, .1], 65);
    }
    // The corner of the bumper is open ahead of the wheel, with a vane in it, and the wing behind it.
    addMark([[[.424, .114], [.433, .101], [.4355, .082], [.432, .058]], [[.421, .114], [.4265, .101], [.4285, .082], [.426, .058]]]);
    addMark([[[.417, .114], [.4225, .101], [.4245, .082], [.422, .058]], [[.413, .114], [.412, .101], [.411, .082], [.413, .058]]]);
    addMark([[[.198, .152], [.192, .120], [.190, .086], [.194, .062]], [[.184, .152], [.176, .120], [.174, .086], [.180, .062]]]);
    // Louvres across the bonnet let the heat of the cooler out.
    for (const [x, half] of [[.336, .078], [.314, .074], [.292, .070], [.270, .066], [.248, .062]]) addTop(trim, [[[x, 0], [x, half * .5], [x - .002, half]], [[x - .011, 0], [x - .011, half * .5], [x - .009, half - .004]]], 1, .0020);
    // Feet that reach out under the corners of the rear bumper, with a black edge.
    const feet = back[0].slice(0, 5).map(([x, , z], k) => { const t = [0, .14, .30, .48, .68][k] * Math.PI / 2; return [[x, .062, z - .001], [x - .010 * Math.sin(t), .044, z + .010 * Math.cos(t)], [x - .009 * Math.sin(t), .036, z + .009 * Math.cos(t)]]; });
    for (let k = 1; k < feet.length; k++) for (let i = 0; i < 2; i++) put(i ? gear : paint, [feet[k - 1][i], feet[k][i], feet[k][i + 1], feet[k - 1][i + 1]], [-.4, .05, 0], 66 + i);
  },
};
