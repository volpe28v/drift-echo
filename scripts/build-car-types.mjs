// Shapes the car types of the 3D replay from a few curves each and writes src/replay-car-types.js.
// Usage: node scripts/build-car-types.mjs
// Coordinates are [along, up, across] in car lengths, with the nose at .5 and the ground at 0.
import { readFile, writeFile } from 'node:fs/promises';
import { createCarBody, curve, materials, pack, positionScale } from './car-mesh.mjs';

const { paint, trim, glass, plate, headlight, taillight } = materials;
const sedan = new Function(await readFile(new URL('../src/replay-car-model.js', import.meta.url), 'utf8') + '\nreturn replayCarModel;')();
const radius = sedan.wheelRadius, opening = radius * 1.17;

// Curves run from the tail to the nose: the middle of the deck, the tops of the fenders, half the
// width, its widest height, and the lower edge. The cabin adds its roof, foot, and roof edge.
const types = {
  corvette: {
    axles: { front: .300, rear: -.290 }, track: .190, beltline: .205,
    deck: [[-.5, .196], [-.44, .205], [-.36, .201], [-.2, .192], [.18, .180], [.27, .170], [.36, .143], [.44, .113], [.5, .086]],
    crest: [[-.5, .192], [-.42, .210], [-.30, .217], [-.16, .196], [0, .176], [.12, .176], [.24, .192], [.30, .190], [.38, .162], [.45, .122], [.5, .084]],
    breadth: [[-.5, .196], [-.44, .215], [-.3, .227], [-.16, .212], [0, .203], [.12, .205], [.28, .221], [.36, .215], [.42, .198], [.46, .172], [.485, .138], [.5, .095]],
    waist: [[-.5, .155], [-.3, .145], [0, .120], [.3, .125], [.45, .085], [.5, .068]],
    sill: [[-.5, .088], [-.42, .060], [-.3, .040], [0, .034], [.3, .034], [.44, .036], [.5, .046]],
    roof: [[-.41, .200], [-.33, .215], [-.24, .234], [-.14, .254], [-.06, .264], [0, .265], [.06, .257], [.13, .235], [.20, .205], [.262, .172]],
    foot: [[-.41, .115], [-.28, .145], [-.16, .170], [-.05, .180], [.1, .180], [.17, .168], [.22, .135], [.25, .085], [.262, .03]],
    edge: [[-.41, .085], [-.24, .104], [-.1, .116], [0, .122], [.1, .134], [.17, .140], [.22, .118], [.25, .075], [.262, .025]],
    windshield: .075, rearGlass: [-.315, -.118], sideGlass: [[-.10, .17]],
    details({ patch, addBox }) {
      // The intake sweeps back from the door and up behind the window.
      patch(trim, [.6, 1, 1.5, 2, 2.5, 3, 3.5], v => -.085 - .028 * v, v => -.195 - .002 * v);
      patch(headlight, [4.05, 4.5, 4.95], v => .385 - (v - 4) * .035, v => .452 - (v - 4) * .020);
      patch(trim, [3.7, 4.05], () => .375, () => .455);
      for (const side of [-1, 1]) {
        for (const across of [.160, .112]) addBox(taillight, [-.5, .168, side * across], [.012, .020, .034]);
        addBox(plate, [-.5, .098, side * .03], [.016, .014, .020]);
      }
    },
    plateHeight: .130, mirror: [.135, .199, .212], wing: { along: -.448, up: .294, breadth: .370 },
  },
  supra: {
    // Measured from a model of the car: the hood runs level to a cabin that starts well behind the front
    // wheels, the roof peaks behind the driver, and the tail lifts where the long rear glass ends.
    axles: { front: .279, rear: -.285 }, track: .190, beltline: .215,
    deck: [[-.5, .205], [-.478, .227], [-.45, .222], [-.42, .221], [-.38, .214], [-.3, .210], [.0, .208], [.125, .215], [.2, .212], [.25, .209], [.3, .205], [.35, .197], [.4, .183], [.45, .161], [.475, .145], [.5, .121]],
    crest: [[-.5, .170], [-.47, .186], [-.43, .198], [-.3, .201], [-.2, .210], [0, .206], [.12, .200], [.2, .196], [.3, .192], [.35, .176], [.4, .146], [.45, .122], [.475, .112], [.5, .095]],
    breadth: [[-.5, .162], [-.475, .173], [-.45, .182], [-.425, .189], [-.4, .197], [-.375, .208], [-.3, .214], [-.2, .210], [-.08, .197], [.08, .199], [.2, .212], [.3, .212], [.375, .206], [.4, .198], [.425, .185], [.45, .154], [.475, .110], [.5, .060]],
    waist: [[-.5, .150], [-.3, .155], [0, .125], [.3, .150], [.45, .090], [.5, .070]],
    sill: [[-.5, .082], [-.42, .058], [-.3, .040], [0, .034], [.3, .034], [.44, .038], [.5, .050]],
    roof: [[-.43, .222], [-.4, .231], [-.35, .248], [-.3, .265], [-.25, .277], [-.2, .285], [-.15, .291], [-.1, .292], [-.05, .289], [0, .281], [.025, .273], [.05, .260], [.075, .244], [.1, .228], [.125, .216]],
    foot: [[-.43, .125], [-.4, .125], [-.35, .132], [-.3, .145], [-.25, .172], [-.1, .172], [0, .173], [.05, .176], [.1, .169], [.125, .158]],
    edge: [[-.43, .100], [-.4, .105], [-.35, .110], [-.3, .118], [-.25, .127], [-.15, .137], [-.05, .138], [0, .130], [.05, .135], [.1, .150], [.125, .155]],
    windshield: 0, rearGlass: [-.415, -.277], sideGlass: [[-.23, .03]], bubble: .008, darkMirrors: true,
    details({ patch, addBox }) {
      // Each lamp starts on the front corner and runs to a point beside the nose.
      patch(headlight, [3, 3.7, 4.4, 5, 5.6, 6], v => .368 + Math.max(0, v - 3.8) * .045, v => .400 + (v - 3) * .028);
      // The dark lower nose and tail, the slim vent on the fender behind the front wheel, and the one in the door.
      patch(trim, [.2, 1, 1.9], () => .405, () => .497);
      patch(trim, [.2, 1, 1.9], () => -.497, () => -.462);
      patch(trim, [4.2, 4.8], () => .165, () => .212);
      patch(trim, [2.2, 2.9, 3.6], v => -.199 - (v - 2.2) * .004, v => -.134 - (v - 2.2) * .012);
      for (const side of [-1, 1]) {
        // A thin band of tail lamps that wraps onto the sides, and the reflectors under it.
        addBox(taillight, [-.5, .178, side * .106], [.012, .014, .086]);
        addBox(taillight, [-.478, .176, side * .168], [.052, .018, .016]);
        addBox(taillight, [-.502, .090, side * .109], [.008, .006, .036]);
      }
    },
    plateHeight: .125, mirror: [.03, .215, .208], wing: { along: -.450, up: .305, breadth: .365 },
  },
  silvia: {
    axles: { front: .288, rear: -.280 }, track: .183, beltline: .212,
    deck: [[-.5, .205], [-.47, .214], [-.38, .214], [-.28, .210], [.0, .196], [.16, .192], [.28, .183], [.38, .168], [.45, .150], [.485, .132], [.5, .112]],
    crest: [[-.5, .196], [-.47, .205], [-.36, .206], [-.26, .206], [-.1, .196], [.1, .188], [.24, .186], [.33, .178], [.42, .156], [.47, .134], [.5, .108]],
    breadth: [[-.5, .176], [-.485, .194], [-.44, .205], [-.3, .217], [-.18, .205], [0, .200], [.16, .203], [.29, .215], [.39, .208], [.45, .194], [.48, .172], [.5, .135]],
    waist: [[-.5, .150], [-.3, .145], [0, .138], [.3, .132], [.45, .105], [.5, .082]],
    sill: [[-.5, .066], [-.42, .052], [-.3, .040], [0, .034], [.3, .034], [.44, .034], [.5, .040]],
    roof: [[-.335, .212], [-.30, .228], [-.24, .256], [-.18, .278], [-.11, .287], [-.02, .288], [.03, .278], [.09, .248], [.145, .218], [.19, .190]],
    foot: [[-.335, .145], [-.30, .158], [-.20, .172], [-.05, .177], [.08, .176], [.14, .164], [.17, .135], [.19, .05]],
    edge: [[-.335, .125], [-.28, .130], [-.18, .130], [-.05, .132], [.03, .136], [.10, .146], [.145, .145], [.17, .120], [.19, .045]],
    windshield: .020, rearGlass: [-.318, -.175], sideGlass: [[-.205, -.115], [-.100, .115]],
    details({ patch, addBox }) {
      // Wide wedge lamps and a trunk line.
      patch(headlight, [3.9, 4.4, 4.95, 5.5], v => .412 - (v - 4) * .004, v => .472 - Math.abs(v - 4.4) * .006);
      patch(trim, [4.6, 5, 6, 7, 8], () => -.345, () => -.341, .0012);
      patch(trim, [5.5, 6, 7, 8], v => .474, v => .486);
      for (const side of [-1, 1]) {
        addBox(taillight, [-.5, .172, side * .135], [.012, .030, .070]);
        addBox(headlight, [-.506, .166, side * .118], [.004, .010, .018]);
      }
      addBox(plate, [-.5, .070, -.110], [.030, .022, .026]);
    },
    plateHeight: .165, mirror: [.085, .212, .206], wing: { along: -.452, up: .300, breadth: .350 },
  },
  yaris: {
    axles: { front: .318, rear: -.312 }, track: .196, beltline: .228,
    deck: [[-.5, .200], [-.40, .225], [.0, .222], [.20, .218], [.30, .208], [.38, .192], [.44, .172], [.48, .148], [.5, .122]],
    crest: [[-.5, .205], [-.44, .228], [-.33, .236], [-.2, .226], [0, .216], [.16, .214], [.28, .215], [.35, .203], [.42, .177], [.47, .146], [.5, .118]],
    breadth: [[-.5, .172], [-.48, .200], [-.43, .222], [-.32, .236], [-.18, .216], [0, .207], [.16, .211], [.31, .232], [.39, .222], [.44, .204], [.475, .176], [.5, .128]],
    waist: [[-.5, .155], [-.3, .155], [0, .145], [.3, .145], [.45, .100], [.5, .078]],
    sill: [[-.5, .070], [-.42, .052], [-.3, .042], [0, .036], [.3, .036], [.44, .036], [.5, .044]],
    roof: [[-.478, .215], [-.45, .262], [-.415, .312], [-.37, .338], [-.28, .349], [-.12, .354], [0, .350], [.06, .336], [.13, .298], [.20, .256], [.262, .216]],
    foot: [[-.478, .150], [-.44, .172], [-.34, .186], [-.15, .194], [.08, .194], [.18, .184], [.23, .150], [.25, .105], [.262, .045]],
    edge: [[-.478, .140], [-.42, .140], [-.33, .142], [-.15, .150], [.04, .154], [.12, .158], [.18, .152], [.23, .125], [.25, .090], [.262, .040]],
    windshield: .045, rearGlass: [-.462, -.385], sideGlass: [[-.315, -.130], [-.112, .165]],
    details({ patch, addBox, addSlab }) {
      patch(trim, [3.2, 3.6, 4, 4.5, 5, 5.3], v => .383 - (v - 4) * .020, v => .474 - Math.abs(v - 4.2) * .012, .0014);
      patch(headlight, [3.6, 4, 4.5, 4.9], v => .398 - (v - 4) * .020, v => .462 - Math.abs(v - 4.2) * .010, .0024);
      // A large lower grille and the spoiler at the end of the roof.
      addSlab(trim, [[-.375, .128], [-.452, .118], [-.452, -.118], [-.375, -.128]], .338, .347);
      for (const side of [-1, 1]) {
        addBox(taillight, [-.478, .205, side * .176], [.026, .050, .030]);
        addBox(plate, [-.5, .066, side * .115], [.026, .022, .030]);
      }
      addBox(trim, [-.484, .205, 0], [.010, .012, .300]);
    },
    plateHeight: .150, mirror: [.150, .245, .222],
  },
};

function shapeCar({ axles, track, beltline, details, plateHeight, mirror, wing, darkMirrors, ...shape }) {
  const { body, addBox, addSlab, face, loft, capEnd } = createCarBody();
  const [deck, crest, breadth, waist, sill, roof, foot, edge] =
    ['deck', 'crest', 'breadth', 'waist', 'sill', 'roof', 'foot', 'edge'].map(name => curve(...shape[name]));
  const arch = x => Math.max(...[axles.front, axles.rear].map(axle => Math.abs(x - axle) <= opening + 1e-9
    ? radius + Math.sqrt(Math.max(0, opening ** 2 - (x - axle) ** 2)) : 0));
  const shell = x => {
    const half = breadth(x), low = sill(x), mid = waist(x), top = crest(x), center = deck(x), wheel = arch(x);
    return [[.93, low], [.975, low + (mid - low) * .45], [1, mid], [.985, mid + (top - mid) * .55], [.93, top - .006],
      [.80, top + .001], [.60, top + (center - top) * .7], [.30, center], [0, center + .003]]
      .map(([across, up], level) => [x, Math.max(up, wheel ? wheel + Math.min(level, 4) * .004 : 0), across * half]);
  };
  const inside = x => deck(x) * .55;

  const stations = new Set([-.5, -.485, -.46, -.43, -.40, -.17, -.15, -.12, -.08, -.04, 0, .04, .08, .12, .16, .20,
    .395, .415, .435, .452, .468, .482, .492, .5]);
  for (const axle of [axles.front, axles.rear]) {
    for (const side of [-1, 1]) {
      stations.add(axle + side * (opening + .001));
      for (const angle of [0, 15, 30, 45, 60, 75]) stations.add(axle + side * opening * Math.cos(angle * Math.PI / 180));
    }
    stations.add(axle);
  }
  const rows = loft([...stations].sort((a, b) => a - b), shell, (x, level) =>
    (level === 0 && x > axles.rear + opening && x < axles.front - opening) || (x > .452 && level < 2) ? trim : paint, inside);
  capEnd(rows[0], level => level < 2 ? trim : paint, [0, inside(-.5), 0]);
  capEnd(rows.at(-1), level => level < 2 ? trim : paint, [0, inside(.5), 0]);

  const start = shape.roof[0][0], end = shape.roof.at(-1)[0];
  const borders = [shape.windshield, ...shape.rearGlass, ...shape.sideGlass.flat()];
  const ribs = [start, end, end - .012, end - .027, ...borders];
  for (let x = start + .03; x < end - .035; x += .03) if (borders.every(border => Math.abs(border - x) > .008)) ribs.push(x);
  const cabin = x => {
    const top = roof(x), low = Math.min(crest(x), deck(x)) - .012, lip = Math.max(low + .001, top - .013);
    const bottom = foot(x), rail = edge(x), bubble = shape.bubble ?? 0;
    return [[x, low, bottom], [x, low + (lip - low) * .3, bottom + (rail - bottom) * .22], [x, low + (lip - low) * .92, bottom + (rail - bottom) * .9],
      [x, lip, rail], [x, top - .003 + bubble * .4, rail * .6], [x, top - bubble * .6, 0]];
  };
  const within = (x, [from, to]) => x > from && x < to;
  loft([...new Set(ribs)].sort((a, b) => a - b), cabin, (x, level) => {
    if (level >= 3) return x > shape.windshield || within(x, shape.rearGlass) ? glass : paint;
    return level === 1 && shape.sideGlass.some(window => within(x, window)) ? glass : paint;
  }, x => Math.min(crest(x), deck(x)) * .8);

  // Lay a thin patch on the body. Levels count the points of the body section from the sill up.
  function patch(id, levels, from, to, lift = .0018) {
    const at = (x, level) => {
      const row = shell(x), first = Math.min(row.length - 2, Math.floor(level)), part = level - first;
      const point = row[first].map((value, i) => value + (row[first + 1][i] - value) * part);
      const up = row[first + 1][1] - row[first][1], across = row[first + 1][2] - row[first][2], size = Math.hypot(up, across) || 1;
      return [point[0], point[1] - across / size * lift, point[2] + up / size * lift];
    };
    const columns = 8;
    for (let j = 1; j < levels.length; j++) {
      for (let i = 0; i < columns; i++) {
        const corner = (step, level) => at(from(level) + (to(level) - from(level)) * step / columns, level);
        const quad = [corner(i, levels[j - 1]), corner(i + 1, levels[j - 1]), corner(i + 1, levels[j]), corner(i, levels[j])];
        for (const side of [1, -1]) face(id, quad.map(([along, up, across]) => [along, up, across * side]), [quad[0][0], inside(quad[0][0]), 0]);
      }
    }
  }
  details({ patch, addBox, addSlab });

  // The dark inside keeps the wheel openings from showing through.
  addBox(trim, [-.04, .080, 0], [.80, .088, .29]);
  for (const side of [-1, 1]) {
    const [along, up, across] = mirror;
    addBox(darkMirrors ? trim : paint, [along, up, side * across], [.026, .018, .030]);
    addBox(trim, [along + .015, up - .009, side * (across - .022)], [.012, .006, .030]);
    addBox(trim, [.005, .030, side * breadth(0)], [.40, .012, .034]);
  }
  addBox(plate, [-.5, plateHeight, 0], [.010, .030, .075]);
  if (wing) {
    const { along, up, breadth: span } = wing, strut = up - deck(along) + .012;
    addBox(trim, [along, up, 0], [.078, .009, span], { pitch: -.13, taper: .35 });
    for (const side of [-1, 1]) {
      addBox(trim, [along - .004, up - .004, side * (span / 2 + .001)], [.092, .040, .004]);
      addBox(trim, [along + .018, up - strut / 2, side * .095], [.024, strut, .006], { pitch: .12 });
    }
  }
  const lip = [.38, .43, .468, .492].map((along, i) => [along + i * .004, breadth(along) - [.004, .002, .002, .004][i]]);
  addSlab(trim, [...lip, [.508, .060], ...[...lip, [.508, .060]].map(([along, across]) => [along, -across]).reverse()], .026, .034);
  addBox(trim, [-.455, .050, 0], [.085, .009, .28], { pitch: -.3 });
  for (const across of [-.11, -.055, 0, .055, .11]) addBox(trim, [-.462, .052, across], [.066, .030, .004]);

  return { positionScale, wheelRadius: radius, axles, track, beltline, body: pack(body) };
}

const models = Object.entries(types).map(([name, type]) => `  ${name}: { ...${JSON.stringify(shapeCar(type))}, wheel: replayCarModel.wheel },`);
await writeFile(new URL('../src/replay-car-types.js', import.meta.url),
  `// Generated by scripts/build-car-types.mjs.\nconst replayCarTypes = {\n  sedan: replayCarModel,\n${models.join('\n')}\n};\n`);
