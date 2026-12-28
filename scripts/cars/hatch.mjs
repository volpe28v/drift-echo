import { mix } from './common.mjs';
import { materials } from '../car-mesh.mjs';

const { paint, trim, dark, plate, taillight } = materials;

// The 180SX: 4540, 1690, 1290 and 2475 mm. A long hatch, whose glass meets that of the sides at thin pillars. The
// Sileighty is the same car with the face of the Silvia S13 on it, so what lies behind the front wheels is said once.
export const hatch = {
  axles: { front: .303, rear: -.242 }, track: .184, beltline: .212, door: -.116, skirt: 0,
  arches: { front: .217, rear: .222, reach: .058, soft: true },
  top: { upper: .972, drop: .010, out: [.915, .83, .68, .50, .32, .16, 0], rise: [0, .45, .78, .92, .98, 1] },
  curves: {
    half: [[-.42, .188], [-.34, .201], [-.242, .209], [-.15, .200], [0, .193], [.12, .194], [.22, .203], [.303, .208], [.36, .201], [.40, .187]],
    crest: [[-.42, .201], [-.34, .206], [-.24, .207], [-.1, .202], [0, .199], [.12, .197], [.22, .193], [.30, .182], [.36, .1675], [.40, .157]],
    deck: [[-.42, .213], [-.3, .212], [-.1, .206], [.1, .204], [.2, .201], [.28, .191], [.35, .1745], [.40, .161]],
    line: [[-.42, .150], [0, .142], [.3, .141], [.40, .118]],
    sill: [[-.42, .042], [-.3, .042], [0, .034], [.3, .034], [.40, .036]],
    stations: [-.16, -.08, .02, .11, .19],
  },
  // The bumper stands out under the lamps like a shelf, and the number plate sits low in a recess of it.
  tail: { from: -.42, round: .62, turns: [0, .16, .34, .52, .72, .93, 1],
    middles: [[-.488, .046], [-.500, .060], [-.504, .108], [-.497, .134], [-.491, .186], [-.482, .208]],
    openings: [{ levels: [1, 2], columns: [5, 6], deep: .008, kind: trim }],
    cells: (level, k) => level === 0 && k > 3 ? dark : paint },
  cabin: {
    belt: { at: [-.392, -.362, -.128, -.112, .03, .160, .203], up: [.210, .206, .203, .203, .201, .199, .199], out: [.135, .157, .171, .172, .172, .168, .157] },
    rail: { at: [-.200, -.178, -.122, -.104, -.040, .018, .036], up: [.253, .260, .272, .273, .274, .268, .262], out: [.112, .119, .127, .128, .129, .127, .123] },
    panes: { 1: [.210, .217] },
    screen: { bow: [.040, .020] }, rear: { bow: [-.034, -.014] }, crown: { front: .010, rear: .010, high: .002 },
    // The pillars are black, so that the glass seems to run round the back in one piece.
    glazed: [0, 1, 2, 3, 4],
  },
  mirror: { at: [.132, .216, .203] },
  // Two round lamps in a long lens on either side, whose inner end leans.
  bulbs: [.0285, .0160],
};
// Bands on a bumper that run round its corner in one piece. Their points are given by the column of its grid, where 0 is
// the side of the car, and by how high they are.
export const wrapped = (put, grid) => {
  const middle = grid[0].length - 1, onColumn = (k, up) => {
    const level = Math.max(1, grid.findIndex((row, i) => i > 0 && (row[k][1] >= up || i === grid.length - 1)));
    const [a, b] = [grid[level - 1][k], grid[level][k]];
    return mix(a, b, (up - a[1]) / (b[1] - a[1]));
  };
  const at = (column, up) => { const k = Math.min(middle - 1, Math.floor(column)); return mix(onColumn(k, up), onColumn(k + 1, up), column - k); };
  return (id, upper, lower, rows, off) => {
    const way = Math.sign(grid[0][middle][0]), points = upper.map((point, i) => Array.from({ length: rows + 1 }, (_, row) => {
      const [column, up] = mix(point, lower[i], row / rows), [a, b] = [-.3, .3].map(step => at(Math.max(0, Math.min(middle, column + step)), up)), [x, y, z] = at(column, up);
      const [along, across] = [b[0] - a[0], b[2] - a[2]], long = Math.hypot(along, across);
      return [x - way * across / long * off, y, z + way * along / long * off];
    }));
    for (let i = 1; i < points.length; i++) for (let row = 0; row < rows; row++) put(id, [points[i - 1][row], points[i][row], points[i][row + 1], points[i - 1][row + 1]], [way * .279, .08, .05], 15 + id);
  };
};
// The outline of the tail lamps, from their round end beside the car to the leaning one, and the lens in it.
export const lampEdge = [[[.80, .172], [1, .180], [1.5, .1835], [2, .1855], [3, .187], [4, .187]], [[.80, .149], [1, .1425], [1.5, .1395], [2, .138], [3, .137], [4, .137]]];
export const lensEdge = [[[.88, .1705], [1, .1770], [1.5, .1805], [2, .1825], [3, .184], [4, .184]], [[.88, .151], [1, .1455], [1.5, .1425], [2, .141], [3, .140], [4, .140]]];
export const hatchLamps = (put, back) => {
  const band = wrapped(put, back);
  for (const [id, [upper, lower], ends, off] of [[trim, lampEdge, [[4.86, .186], [4.60, .138]], .0024], [taillight, lensEdge, [[4.76, .183], [4.57, .141]], .0040]]) band(id, [...upper, ends[0]], [...lower, ends[1]], 2, off);
};

// The pillars behind the doors and beside the hatch are matt, and part the windows.
export function pillars(put) {
  const { belt, rail } = hatch.cabin;
  for (const [i, from, to] of [[0, .15, .95], [2, 0, 1]]) {
    const rows = [.18, .45, .72, .90].map(t => [from, to].map(share => {
      const at = ({ at: x, up, out }, drop) => [x, up, out].map((list, k) => list[i] + (list[i + 1] - list[i]) * share - (k === 1 ? drop : 0));
      const low = at(belt, .016), high = at(rail, 0);
      return low.map((value, k) => value + (high[k] - value) * t + (k === 2 ? .006 * Math.sin(t * Math.PI) + .0016 : k === 0 && !i ? -.0012 : 0));
    }));
    for (let k = 1; k < rows.length; k++) put(dark, [rows[k - 1][0], rows[k - 1][1], rows[k][1], rows[k][0]], [rows[k][0][0], .15, 0], 60);
  }
}

// The plate low in the bumper, a groove that runs across it, and the eye for the tow rope under it.
export function hatchRear({ addBox, addTail, addRod }) {
  addBox(plate, [-.5005, .084, 0], [.004, .034, .072]);
  const round = [.178, .170, .160, .145, .125, .105, .085, .060, .030, 0];
  addTail(trim, [.1165, .1143].map(up => round.map(z => [z, up])), 1, .0016);
  towEye(addRod, [-.492, .040, .098]);
}
export const towEye = (addRod, [x, up, out], id = plate) => addRod(id, Array.from({ length: 7 }, (_, i) => [x, up + Math.cos(i * Math.PI / 3) * .0085, out + Math.sin(i * Math.PI / 3) * .0075]), .0018);

// The groove along the doors, or the black rubber that lay in it on the first cars.
export const moulding = (addSide, tall) => addSide(dark, [.088 + tall / 2, .088 - tall / 2].map(up => [[.208, up], [.12, up], [.02, up], [-.07, up], [-.148, up]]), 1, .0016);

// Skirts in the color of the car, that come out of the doors in a hollow and reach further toward the rear wheel.
export function skirts(put, skin) {
  const rows = [[.212, .009, .026], [.120, .0150, .021], [-.150, .0195, .020]].map(([x, out, low]) => {
    const wide = skin(x, .135);
    return [[x, .070, skin(x, .070) + .0010], [x, .047, wide + out - .007], [x, .036, wide + out], [x, low, wide + out - .001]];
  });
  for (let i = 1; i < rows.length; i++) for (let k = 1; k < rows[0].length; k++) put(paint, [rows[i - 1][k - 1], rows[i][k - 1], rows[i][k], rows[i - 1][k]], [rows[i][0][0], .045, .12], 51);
  for (const [row, x] of [[rows[0], .1], [rows.at(-1), 0]]) put(paint, row, [x, .045, .15], 52);
}

// The spoiler of the last 180SX: a thin blade between two broad feet that rise out of the wings, with its ends drawn out
// and back beyond them.
export function spoiler(put) {
  const blade = [[0, -.440, -.480, .2385, .2425, .0035], [.104, -.440, -.480, .2385, .2425, .0035], [.122, -.420, -.483, .2370, .2450, .0060], [.150, -.416, -.487, .2370, .2490, .0055], [.183, -.446, -.493, .2430, .2525, .0020]]
    .map(([z, front, back, low, high, thick]) => [[front, low], [front + (back - front) * .35, (low * .6 + high * .4) + thick], [back, high]].map(([x, up]) => [x, up, z]));
  for (let i = 1; i < blade.length; i++) for (let k = 0; k < 3; k++) {
    const n = (k + 1) % 3;
    put(paint, [blade[i - 1][k], blade[i][k], blade[i][n], blade[i - 1][n]], [0, 1, 2].map(a => (blade[i - 1][0][a] + blade[i][1][a] + blade[i][2][a]) / 3), k < 2 ? 53 : 54);
  }
  const base = [[-.358, .200, .144], [-.406, .198, .112], [-.474, .198, .112], [-.474, .188, .160], [-.396, .190, .160]];
  const top = [[-.420, .238, .132], [-.430, .238, .119], [-.480, .243, .119], [-.482, .246, .150], [-.426, .238, .150]];
  for (let k = 0; k < 5; k++) put(paint, [base[k], base[(k + 1) % 5], top[(k + 1) % 5], top[k]], [-.44, .22, .134], 55 + (k === 1 ? 1 : k === 2 ? 2 : 0));
}
