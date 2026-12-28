// Shapes the wings to choose from, each to every car that has a lid to stand it on. Everything is in car lengths, as in
// scripts/cars, and what stands on the car is cut to the height of its body at that place.
import { shapeCoupe, stockCoupe } from './car-coupes.mjs';
import { createCarBody, materials, pack, readFaces } from './car-mesh.mjs';

const { gear, bare } = materials;
// How far the feet go into the body. The page swells the panels a little as it loads them, so none may just touch.
const sink = .003;
// How far the ends of a wing on the lid may go down with the body.
const deep = .028;

// The height of a body under a place, and 0 beside it.
function skinOf(faces) {
  const tail = faces.filter(({ corners }) => corners.some(([x]) => x < -.30)).map(({ corners: [a, b, c] }) => ({ a, b, c, area: (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]) })).filter(({ area }) => Math.abs(area) > 1e-9);
  return (x, z) => {
    let top = 0;
    for (const { a, b, c, area } of tail) {
      const u = ((b[0] - x) * (c[2] - z) - (c[0] - x) * (b[2] - z)) / area, v = ((c[0] - x) * (a[2] - z) - (a[0] - x) * (c[2] - z)) / area, w = 1 - u - v;
      if (Math.min(u, v, w) > -.001) top = Math.max(top, u * a[1] + v * b[1] + w * c[1]);
    }
    return top;
  };
}

// How far a body reaches to a side over its rear wheels.
const bodyHalf = faces => Math.max(...faces.flatMap(({ corners }) => corners).filter(([x]) => x < -.2).map(([, , z]) => Math.abs(z)));

// Where a wing goes on a car: how far along, how wide one on stands and one that lies on the lid are, how far out the lid
// stays level, and how high the roof is. The breadths are shares of the car's own, as on the 1:28 bodies such wings are made
// for: `broad` of one on stands is .8 to .95 there, `lip` of one on the lid .7 to .9.
function mountOf(faces, { wing, mount = {} }) {
  const skin = skinOf(faces), along = mount.along ?? wing?.along ?? -.452, lid = skin(along, .05);
  let edge = .10;
  while (edge < .23 && [.040, 0].every(ahead => skin(along + ahead, edge) > skin(along + ahead, .05) - .020)) edge += .002;
  const roof = Math.max(...faces.flatMap(({ corners }) => corners).filter(([x]) => x > -.25 && x < .1).map(([, up]) => up));
  // `ground` is the part of the lid that may be stood on, where that is shorter than the feet.
  const [last, first] = mount.ground ?? [-1, 1], step = x => Math.max(last, Math.min(first, x));
  const side = bodyHalf(faces), { broad = .90, lip = .80 } = mount;
  // What lies on the lid ends where the body falls away to its sides.
  let out = side * lip;
  while (out > edge && skin(along + .010, out) < lid - deep) out -= .001;
  return { skin, step, along, lid, edge: Math.max(edge, side * .66), roof, half: side * broad - .0045, lip: out, legs: mount.legs ?? Math.max(edge * .94, out * .93) };
}

const wings = {
  // A blade with a broad level middle, whose ends turn up at the back and dip toward two deep plates.
  gt3d({ blade, cut, endPlate, stand }, { along, lid, half, roof }) {
    const up = Math.min(lid + .060, roof - .006), x = along - .006, y = up - .015;
    const cuts = [[0, 0, 0, .061, .004], [.42, 0, 0, .061, .004], [.62, .001, -.002, .062, .007], [.76, .002, -.006, .063, .013], [.90, .002, -.010, .063, .015], [1, .002, -.015, .063, .015]];
    blade(gear, cuts.map(([share, ahead, more, chord, rise]) => cut(share * half, x + ahead, up + more, chord, rise)));
    endPlate(half, [[x + .032, y - .005], [x + .028, y - .017], [x - .008, y - .024], [x - .032, y - .021], [x - .036, y + .013], [x - .008, y + .008]]);
    stand(half * .52, x, up - .001, { foot: .038, head: .025 });
  },
  // Straight from end to end, with small plates. Nothing stands up along its back: it would hide the feet of the logos.
  flat({ blade, cut, endPlate, stand }, { along, lid, half, roof }) {
    const up = Math.min(lid + .064, roof - .016), x = along - .008, chord = .061;
    blade(gear, [0, 1].map(share => cut(share * half, x, up, chord, .014)));
    endPlate(half, [[x + .032, up - .008], [x + .027, up - .018], [x - .032, up - .016], [x - .034, up + .014], [x + .003, up + .009]]);
    stand(half * .40, x, up - .002, { foot: .034, head: .027 });
  },
  // One painted bow, whose ends grow broad and stand on the lid.
  hoop({ blade }, { along, lid, legs, roof, skin, step }) {
    const top = Math.min(lid + .056, roof - .010), x = along + .018, out = legs, tall = top - skin(x + .010, out);
    // [share of the way out, share of the way down, front, back, turn of the section]
    const path = [[0, 0, .027, -.025, 0], [.45, .012, .027, -.025, .04], [.70, .06, .027, -.026, .20], [.83, .18, .028, -.027, .62], [.90, .40, .031, -.028, 1.02], [.95, .70, .037, -.027, 1.2], [1, 1, .046, -.026, 1.3]];
    blade(bare, path.map(([share, down, front, back, turn]) => {
      const tilt = .008 * (1 - down), on = (ahead, off, more = 0) => {
        const z = out * share + Math.sin(turn) * off;
        // Down on the lid the leg is as long as there is room, and no shorter above it than it has to be.
        let place = x + ahead + (step(x + ahead) - x - ahead) * Math.max(0, down - .4) / .6;
        // Nor does it reach past the edge over the tail lamps.
        while (down === 1 && place < x && skin(place, z) < skin(x, z) - .014) place += .002;
        return [place, down < 1 ? top - down * tall + more + Math.cos(turn) * off : skin(place, z) - sink * 2, z];
      };
      return [on(front, 0, -tilt * .6), on(front * .3, .005), on(back, 0, tilt), on(back * .4, -.005), on(front * .8, -.0035, -tilt * .6)];
    }));
  },
  // A broad painted lip, that lies on the lid and turns up at its back.
  duck({ blade }, { along, lid, lip, skin, step }) {
    blade(bare, [0, .2, .4, .6, .8, .92, 1].map(share => {
      const z = lip * share;
      // It bends forward with the tail, and as far as there is a body under its ends.
      let bow = .030 * share * share;
      while (bow < .040 && skin(step(along - .024 + bow), z) < lid - deep) bow += .002;
      const front = step(along + .034 + bow * .8), end = step(along - .024 + bow), back = end - .012;
      const low = skin(front, z), rim = lid + .027 - .006 * share * share, middle = front * .45 + back * .55;
      // The ends go deeper, for the body falls away under them.
      return [[front, low - sink * (share < 1 ? .3 : 2), z], [middle, Math.max(low, skin(middle, z)) + (rim - low) * .40 + .002, z], [back, rim, z], [back + .002, rim - .008, z], [end, skin(end, z) - sink * (share < 1 ? 1 : 2), z]];
    }), { open: true });
  },
};
export const wingNames = Object.keys(wings);

function shapeWing(name, mount) {
  const { body, face } = createCarBody(), { skin, step } = mount;
  // Both sides at once. `group` parts the light at a crease.
  function both(id, points, inside, group = 0) {
    for (const s of [1, -1]) {
      const from = body.length;
      face(id, points.map(([x, y, z]) => [x, y, z * s]), [inside[0], inside[1], inside[2] * s]);
      for (let i = from; i < body.length; i++) body[i].group = group;
    }
  }
  // The skin of a blade from the middle to its end, by cuts of five points: front, over, back, under, and under the front.
  // An `open` one lies on the car with its underside, which nobody sees.
  function blade(id, cuts, { open = false } = {}) {
    for (let i = 1; i < cuts.length; i++) {
      const heart = [0, 1, 2].map(k => [...cuts[i], ...cuts[i - 1]].reduce((sum, point) => sum + point[k], 0) / 10);
      for (let k = 0; k < (open ? 4 : 5); k++) {
        const n = (k + 1) % 5;
        both(id, [cuts[i - 1][k], cuts[i][k], cuts[i][n], cuts[i - 1][n]], heart, k < 2 ? 1 : 2);
      }
    }
    const end = cuts.at(-1);
    both(id, end, [end[0][0], end[0][1], 0], 3);
  }
  // Across the blade at z: its middle, its chord, and how far the back stands over the front.
  const cut = (z, x, up, chord, rise, thick = .0085) => [[x + chord * .5, up - rise * .5, z], [x + chord * .14, up - rise * .05 + thick * .5, z], [x - chord * .5, up + rise * .5, z], [x - chord * .1, up - thick * .4, z], [x + chord * .36, up - rise * .5 - thick * .35, z]];
  function endPlate(z, outline, thick = .0045) {
    const middle = [0, 1].map(k => outline.reduce((sum, point) => sum + point[k], 0) / outline.length), at = ([x, y], out) => [x, y, z + out];
    both(gear, outline.map(point => at(point, thick)), [...middle, z], 5);
    both(gear, outline.map(point => at(point, 0)), [...middle, z + thick], 6);
    outline.forEach((point, i) => {
      const next = outline[(i + 1) % outline.length];
      both(gear, [at(point, 0), at(next, 0), at(next, thick), at(point, thick)], [...middle, z + thick / 2], 7 + i);
    });
  }
  // A stand from the body up into the blade, a little ahead of it at its foot.
  function stand(z, x, up, { foot, head, lean = .012, thick = .0055 }) {
    const outline = [...[-foot / 2, foot / 2].map(ahead => step(x + lean + ahead)).map(place => [place, skin(place, z) - sink]), [x + head / 2, up], [x - head / 2, up]];
    const at = ([x, y], side) => [x, y, z + side * thick / 2], heart = [x, up - .03, z];
    for (const side of [-1, 1]) both(gear, outline.map(point => at(point, side)), heart, 20 + side);
    for (const [i, n] of [[1, 2], [3, 0]]) both(gear, [at(outline[i], -1), at(outline[n], -1), at(outline[n], 1), at(outline[i], 1)], heart, 22 + i);
  }
  wings[name]({ blade, cut, endPlate, stand }, mount);
  return pack(body);
}

// The wings of a car, made for it with its kit. A car whose roof runs on to its tail has none. Without the kit it is slimmer,
// and so are they: what lies on the lid as much as that is (`slim`), and what stands over it as much as the whole car is
// between its arches (`narrow`).
export function shapeWings(spec) {
  if (spec.mount === null) return null;
  const facesOf = model => readFaces(model).slice(0, model.wing?.from), stock = stockCoupe(spec);
  const faces = facesOf(shapeCoupe(spec)), mount = mountOf(faces, spec);
  return { slim: stock.slim, narrow: Number((bodyHalf(facesOf(shapeCoupe(stock))) / bodyHalf(faces)).toFixed(3)),
    ...Object.fromEntries(wingNames.map(name => [name, shapeWing(name, mount)])) };
}
